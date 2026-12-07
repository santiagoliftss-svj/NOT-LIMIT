"""Leer la pantalla en Mac. Primero ScreenCaptureKit (la API nueva de Apple, la que funciona en las Mac con chip
Apple como la MacBook Neo), luego 'screencapture' y al final Core Graphics. Todo sale en pixeles reales
(Retina = 2x) y en la misma escala que usan los clics. Se recuerda el metodo que funciono para usarlo primero."""

import logging
import os
import subprocess
import tempfile
import threading
import time

from PIL import Image

from . import entrada

log = logging.getLogger("clw.captura")

_metodo = None               # el ultimo metodo que funciono: "sck", "screencapture" o "cg"
_pedido = False              # (el permiso de Grabacion de pantalla se pide una sola vez por sesion)


def factor_zoom():
    return entrada.escala_actual()


def pantalla_virtual():
    x, y = entrada.posicion_puntos()
    (bx, by, bw, bh), s = entrada.pantalla_en(x, y)
    return int(bx * s), int(by * s), int(bw * s), int(bh * s)


def zona(x, y, pantalla, tam, arriba):
    """Rectangulo a capturar (puntos) alrededor de (x, y), sin salirse de la pantalla."""
    bx, by, bw, bh = pantalla
    w, h = min(tam[0], bw), min(tam[1], bh)
    left = min(max(x - w / 2, bx), bx + bw - w)
    top = min(max(y - arriba, by), by + bh - h)
    return int(left), int(top), int(w), int(h)


# ---------------------------------------------------------------- rectangulo valido

def _pantalla_de(x, y):
    """(x, y, ancho, alto) en puntos de la pantalla donde cae (x, y)."""
    try:
        (bx, by, bw, bh), _ = entrada.pantalla_en(x, y)
        if bw > 0 and bh > 0:
            return bx, by, bw, bh
    except Exception:
        pass
    Q = entrada.Q
    try:
        b = Q.CGDisplayBounds(Q.CGMainDisplayID())
        return b.origin.x, b.origin.y, b.size.width, b.size.height
    except Exception:
        return 0, 0, 1920, 1080


def rect(x, y, w, h):
    """Rectangulo en puntos SIEMPRE dentro de la pantalla, con ancho y alto de al menos 1 punto.
    (macOS puede dar 2408x1506 pixeles = 1204x753 puntos en una MacBook Neo.)"""
    bx, by, bw, bh = _pantalla_de(x, y)
    bw, bh = max(1, int(round(bw))), max(1, int(round(bh)))
    w, h = min(max(1, int(round(w))), bw), min(max(1, int(round(h))), bh)
    x = min(max(int(round(x)), int(round(bx))), int(round(bx)) + bw - w)
    y = min(max(int(round(y)), int(round(by))), int(round(by)) + bh - h)
    return x, y, w, h


# ---------------------------------------------------------------- permiso de Grabacion de pantalla

def permiso_pantalla(preguntar=True):
    """True si macOS deja leer la pantalla. Si no, pide el permiso (una vez) y deja el aviso en el registro."""
    global _pedido
    Q = getattr(entrada, "Q", None)
    if Q is None:
        return True
    try:
        if Q.CGPreflightScreenCaptureAccess():
            return True
    except Exception:
        return True                       # (macOS viejo: no existe la revision)
    log.warning("Grabacion de pantalla sin permiso: en Ajustes del Sistema > Privacidad y seguridad activa "
                "NO LIMIT en Accesibilidad y en Grabacion de pantalla, y reinicia NO LIMIT")
    if preguntar and not _pedido:
        _pedido = True
        try:
            Q.CGRequestScreenCaptureAccess()
            log.warning("se le pidio el permiso de Grabacion de pantalla a macOS")
        except Exception as ex:
            log.warning("no se pudo pedir el permiso de Grabacion de pantalla: %s", ex)
    return False


# ---------------------------------------------------------------- metodos de captura

def _display_en(x, y):
    """CGDirectDisplayID de la pantalla donde cae (x, y) en puntos."""
    Q = entrada.Q
    try:
        err, ids, n = Q.CGGetDisplaysWithPoint(Q.CGPointMake(x, y), 1, None, None)
        if not err and n:
            return ids[0]
    except Exception:
        pass
    return Q.CGMainDisplayID()


def _wait(caja, seg):
    fin = time.time() + seg
    while time.time() < fin:
        if caja["ok"].wait(0.02):
            return
    raise RuntimeError("ScreenCaptureKit no respondio en %.0f s" % seg)


def _pil_de_cg(cg):
    """CGImage -> PIL (RGBA) dibujandolo en un mapa de bits propio (sin depender del formato de Apple)."""
    Q = entrada.Q
    w, h = int(Q.CGImageGetWidth(cg)), int(Q.CGImageGetHeight(cg))
    if w < 1 or h < 1:
        raise RuntimeError("imagen vacia")
    ctx = Q.CGBitmapContextCreate(None, w, h, 8, w * 4, Q.CGColorSpaceCreateDeviceRGB(),
                                   Q.kCGImageAlphaPremultipliedLast | Q.kCGBitmapByteOrder32Big)
    if ctx is None:
        raise RuntimeError("no se pudo crear el mapa de bits")
    Q.CGContextDrawImage(ctx, Q.CGRectMake(0, 0, w, h), cg)
    datos = Q.CGBitmapContextGetData(ctx)
    if not datos:
        raise RuntimeError("Core Graphics no entrego pixeles")
    datos = bytes(datos.as_buffer(w * h * 4))       # (PyObjC: el mapa de bits se copia a bytes)
    return Image.frombuffer("RGBA", (w, h), datos, "raw", "RGBA", 0, 1).convert("RGB")


def _sck(x, y, w, h):
    """ScreenCaptureKit: SCScreenshotManager sobre la pantalla y el rectangulo pedidos."""
    try:
        import ScreenCaptureKit as SCK
    except ImportError as ex:
        raise RuntimeError("ScreenCaptureKit no instalado (%s)" % ex)
    Q = entrada.Q
    disp_id = _display_en(x, y)

    caja = {"ok": threading.Event(), "contenido": None, "error": None}

    def con_contenido(contenido, error):
        caja["contenido"], caja["error"] = contenido, error
        caja["ok"].set()

    SCK.SCShareableContent.getShareableContentWithCompletionHandler_(con_contenido)
    _wait(caja, 4)
    if caja["error"] is not None or caja["contenido"] is None:
        raise RuntimeError("SCShareableContent: %s" % caja["error"])
    pantalla = None
    for d in caja["contenido"].displays() or ():
        try:
            if int(d.displayID()) == int(disp_id):
                pantalla = d
                break
        except Exception:
            continue
    if pantalla is None:
        raise RuntimeError("la pantalla %s no esta en SCShareableContent" % disp_id)

    marco = pantalla.frame()
    lx, ly = x - marco.origin.x, y - marco.origin.y
    s = max(1.0, entrada.escala_actual())
    config = SCK.SCStreamConfiguration.alloc().init()
    config.setWidth_(max(1, int(round(w * s))))
    config.setHeight_(max(1, int(round(h * s))))
    config.setShowsCursor_(False)
    config.setSourceRect_(Q.CGRectMake(lx, ly, w, h))
    filtro = SCK.SCContentFilter.alloc().initWithDisplay_excludingWindows_(pantalla, [])

    caja = {"ok": threading.Event(), "imagen": None, "error": None}

    def con_imagen(imagen, error):
        caja["imagen"], caja["error"] = imagen, error
        caja["ok"].set()

    SCK.SCScreenshotManager.captureImageWithFilter_configuration_completionHandler_(filtro, config, con_imagen)
    _wait(caja, 5)
    if caja["error"] is not None or caja["imagen"] is None:
        raise RuntimeError("SCScreenshotManager: %s" % caja["error"])
    return _pil_de_cg(caja["imagen"])


def _screencapture(x, y, w, h):
    """La herramienta de Apple ('screencapture'); necesita el permiso de Grabacion de pantalla."""
    fd, ruta = tempfile.mkstemp(suffix=".png", prefix="nolimit_")
    os.close(fd)
    try:
        p = subprocess.run(["/usr/sbin/screencapture", "-x", "-R", f"{x},{y},{w},{h}", "-t", "png", ruta],
                           capture_output=True, timeout=15)
        error = (p.stderr or b"").decode("utf-8", "ignore").strip()[:300]
        if p.returncode != 0 or not os.path.getsize(ruta):
            raise RuntimeError("screencapture salio con %s%s" %
                               (p.returncode, (": " + error) if error else " sin mensaje"))
        img = Image.open(ruta)
        img.load()
        return img.convert("RGB")
    finally:
        try:
            os.remove(ruta)
        except OSError:
            pass


def _cg(x, y, w, h):
    """Core Graphics: la ultima opcion (CGDisplayCreateImageForRect / CGWindowListCreateImage)."""
    Q = entrada.Q
    if Q is None:
        raise RuntimeError("Quartz no disponible")
    disp = _display_en(x, y)
    cg = None
    if hasattr(Q, "CGDisplayCreateImageForRect"):
        b = Q.CGDisplayBounds(disp)
        cg = Q.CGDisplayCreateImageForRect(disp, Q.CGRectMake(x - b.origin.x, y - b.origin.y, w, h))
    if cg is None and hasattr(Q, "CGWindowListCreateImage"):
        cg = Q.CGWindowListCreateImage(Q.CGRectMake(x, y, w, h), Q.kCGWindowListOptionOnScreenOnly, 0,
                                       Q.kCGWindowImageDefault)
    if cg is None:
        raise RuntimeError("Core Graphics no entrego la imagen")
    return _pil_de_cg(cg)


def _corto(ex):
    texto = str(ex).strip().replace("\n", " ")
    return texto[:220] or ex.__class__.__name__


def _todo_negro(img):
    """True si la foto quedo en negro puro (ScreenCaptureKit sin permiso da asi; no son las paginas oscuras)."""
    try:
        return all(maximo == 0 for _, maximo in img.convert("RGB").getextrema())
    except Exception:
        return False


def foto(x, y, w, h):
    """Foto de un rectangulo en puntos. Prueba SCK, luego 'screencapture' y al final Core Graphics; se
    recuerda el que funciono. Si todos fallan, el error dice cual fallo y que dijo cada uno."""
    global _metodo
    x, y, w, h = rect(x, y, w, h)
    permiso_pantalla()
    errores = []
    metodos = (("sck", _sck), ("screencapture", _screencapture), ("cg", _cg))
    orden = [m for m in metodos if m[0] == _metodo] + [m for m in metodos if m[0] != _metodo]
    for nombre, fn in orden:
        try:
            img = fn(x, y, w, h)
            if img is None or img.width < 1 or img.height < 1:
                raise RuntimeError("imagen vacia")
            if nombre == "sck" and _todo_negro(img):
                # (SCK sin el permiso nuevo de macOS 15 entrega negro: se sigue con 'screencapture', como 2.17.3)
                raise RuntimeError("imagen negra (ScreenCaptureKit no leyo las ventanas)")
            _metodo = nombre
            return img if img.mode == "RGB" else img.convert("RGB")
        except Exception as ex:
            errores.append("%s: %s" % (nombre, _corto(ex)))
            log.warning("captura %s fallo en %dx%d+%d+%d: %s", nombre, w, h, x, y, _corto(ex))
    detalle = "; ".join(errores)
    if not permiso_pantalla(preguntar=False):
        detalle = ("sin permiso de Grabacion de pantalla (activala en Ajustes del Sistema > Privacidad y "
                   "seguridad > Accesibilidad y Grabacion de pantalla, y reinicia NO LIMIT); " + detalle)
    raise RuntimeError("no se pudo leer la pantalla: " + detalle)


def capturar_zona(left, top, w, h):
    """Foto de un rectangulo en pixeles (como lo maneja el motor)."""
    import math
    s = entrada.escala_actual()
    x, y = int(math.floor(left / s)), int(math.floor(top / s))
    ww, hh = int(math.ceil((left + w) / s)) - x, int(math.ceil((top + h) / s)) - y
    x, y, ww, hh = rect(x, y, max(1, ww), max(1, hh))
    img = foto(x, y, ww, hh)
    W, H = max(1, round(ww * s)), max(1, round(hh * s))
    if img.size != (W, H):
        img = img.resize((W, H), Image.LANCZOS)
    dx, dy = int(round(left - x * s)), int(round(top - y * s))
    return img.crop((dx, dy, dx + int(w), dy + int(h)))


def zona_de(px, py, tam, arriba):
    """(left, top, w, h) en pixeles de la zona que se captura, sin sacar la foto.

    Sirve cuando no se puede leer la pantalla (sin permiso de Grabacion de pantalla): la accesibilidad
    de macOS arma la pagina en ese mismo rectangulo."""
    s = entrada.escala_actual()
    x, y = px / s, py / s
    pantalla, _ = entrada.pantalla_en(x, y)
    left, top, w, h = zona(x, y, pantalla, tam, arriba)
    return int(round(left * s)), int(round(top * s)), int(round(w * s)), int(round(h * s))


def capturar(px, py, tam, arriba):
    """(imagen, left, top) en pixeles, como en Windows."""
    s = entrada.escala_actual()
    x, y = px / s, py / s
    pantalla, _ = entrada.pantalla_en(x, y)
    left, top, w, h = zona(x, y, pantalla, tam, arriba)
    left, top, w, h = rect(left, top, w, h)
    img = foto(left, top, w, h)
    W, H = max(1, round(w * s)), max(1, round(h * s))
    if img.size != (W, H):
        img = img.resize((W, H), Image.LANCZOS)
    return img, round(left * s), round(top * s)
