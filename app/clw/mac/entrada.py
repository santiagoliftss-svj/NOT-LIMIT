"""Mouse y teclado en Mac (Quartz): clics, escribir texto y leer teclas. Misma interfaz que clw.entrada.

Coordenadas: el motor trabaja en pixeles de la captura. En Mac la captura sale en pixeles reales (Retina = 2x)
y el sistema trabaja en puntos, asi que aqui se guarda la escala de la pantalla donde se dio el Option + clic
y todo se convierte con ella (puntos x escala = pixeles).
"""

import os
import threading
import time

try:
    import Quartz as Q
except ImportError:          # en Linux (pruebas) se pone uno falso
    Q = None

U32 = None                   # (solo existe en Windows)

VK_LBUTTON, VK_RBUTTON, VK_CONTROL, VK_ESCAPE = 0x01, 0x02, 0x11, 0x1B
VK_MENU = 0x12               # Alt de Windows = Option de Mac
VK_ATAJO = VK_MENU           # la tecla que va con el clic: Option + clic
MARCA = 0x4E4F4C4D           # eventos que manda NO LIMIT (la escucha los deja pasar)
K_ESC, K_A = 53, 0           # codigos de tecla de Mac


class Cancelado(Exception):
    pass


# ---------------------------------------------------------------- escala (puntos <-> pixeles)

_escala = 2.0


def escala_actual():
    return _escala


def poner_escala(s):
    global _escala
    try:
        s = float(s)
    except (TypeError, ValueError):
        s = 1.0
    _escala = s if s > 0 else 1.0


def pantalla_en(x, y):
    """((x, y, w, h) en puntos, escala) de la pantalla donde esta ese punto."""
    try:
        err, ids, n = Q.CGGetDisplaysWithPoint(Q.CGPointMake(x, y), 1, None, None)
        d = ids[0] if (not err and n) else Q.CGMainDisplayID()
    except Exception:
        d = Q.CGMainDisplayID()
    b = Q.CGDisplayBounds(d)
    escala = 1.0
    try:
        modo = Q.CGDisplayCopyDisplayMode(d)
        ancho, ancho_px = Q.CGDisplayModeGetWidth(modo), Q.CGDisplayModeGetPixelWidth(modo)
        if ancho:
            escala = ancho_px / ancho
    except Exception:
        pass
    return (b.origin.x, b.origin.y, b.size.width, b.size.height), max(1.0, escala)


# ---------------------------------------------------------------- teclas y mouse

_esc = {"abajo": False, "t": 0.0}
_propia_esc = {"t": 0.0}     # cuando NO LIMIT mismo mando Escape (no cuenta como si lo presionaran)
PROPIA_SEG = 0.4              # ... y por cuanto tiempo no se confunde con un Esc de la persona


def nota_esc(abajo):
    """La escucha avisa cuando se presiona o suelta Esc (asi no hace falta el permiso de 'monitoreo')."""
    _esc["abajo"] = bool(abajo)
    if abajo:
        _esc["t"] = time.time()


def _banderas():
    try:
        return int(Q.CGEventSourceFlagsState(Q.kCGEventSourceStateCombinedSessionState))
    except Exception:
        return 0


def tecla_abajo(vk):
    try:
        if vk == VK_ESCAPE:
            if time.time() - _propia_esc["t"] < PROPIA_SEG:
                return False                 # lo mando NO LIMIT para cerrar un menu: no es un cancelar
            if _esc["abajo"] or time.time() - _esc["t"] < 0.25:
                return True
            return bool(Q.CGEventSourceKeyState(Q.kCGEventSourceStateCombinedSessionState, K_ESC))
        if vk == VK_MENU:
            return bool(_banderas() & Q.kCGEventFlagMaskAlternate)
        if vk == VK_CONTROL:
            return bool(_banderas() & Q.kCGEventFlagMaskControl)
        if vk in (VK_LBUTTON, VK_RBUTTON):
            boton = Q.kCGMouseButtonLeft if vk == VK_LBUTTON else Q.kCGMouseButtonRight
            return bool(Q.CGEventSourceButtonState(Q.kCGEventSourceStateCombinedSessionState, boton))
    except Exception:
        return False
    return False


def boton_izquierdo():
    return VK_LBUTTON


def posicion_puntos():
    p = Q.CGEventGetLocation(Q.CGEventCreate(None))
    return p.x, p.y


def posicion_mouse():
    x, y = posicion_puntos()
    return x * _escala, y * _escala


def bajar_prioridad_hilo():
    pass


def forma_cursor():
    """'texto', 'mano', 'flecha', 'otra' o None. Sirve para que el clic sostenido solo dispare sobre texto
    (las preguntas), no sobre botones o enlaces. Mejor esfuerzo: si algo falla, None (no se sabe)."""
    try:
        from AppKit import NSCursor
        c = NSCursor.currentSystemCursor()
        if c is None:
            return None
        if c is NSCursor.IBeamCursor():
            return "texto"
        if c is NSCursor.pointingHandCursor():
            return "mano"
        if c is NSCursor.arrowCursor():
            return "flecha"
        return "otra"
    except Exception:
        return None


def juego_en_pantalla_completa():
    return False


def soltar_ctrl_si_hace_falta():
    pass


def ventana_al_frente():
    return None


def proceso_al_frente():
    """Nombre y bundle de la app al frente, en minusculas ('' si no se sabe). Sirve para reconocer
    Respondus LockDown Browser en Mac y no mandarle clics."""
    try:
        from AppKit import NSWorkspace
        app = NSWorkspace.sharedWorkspace().frontmostApplication()
        if app is None:
            return ""
        return f"{app.localizedName() or ''} {app.bundleIdentifier() or ''}".lower()
    except Exception:
        return ""


def examen_en_lockdown():
    """True si al frente esta Respondus LockDown Browser (o la version de la escuela)."""
    nombre = proceso_al_frente()
    return "lockdown" in nombre or "respondus" in nombre


def clase_ventana(h):
    return ""


# ---------------------------------------------------------------- ventanas en pantalla

_lista = {"t": 0.0, "ventanas": []}
_candado = threading.Lock()


def ventanas(fresca=False):
    """[(numero, pid, capa, (x, y, w, h) en puntos)] de adelante hacia atras (solo ventanas normales)."""
    with _candado:
        if not fresca and time.time() - _lista["t"] < 0.4:
            return _lista["ventanas"]
        out = []
        try:
            info = Q.CGWindowListCopyWindowInfo(Q.kCGWindowListOptionOnScreenOnly | Q.kCGWindowListExcludeDesktopElements,
                                                Q.kCGNullWindowID) or []
            for w in info:
                capa = int(w.get("kCGWindowLayer", 0))
                if capa < 0 or capa > 19 or float(w.get("kCGWindowAlpha", 1.0)) < 0.02:
                    continue
                b = w.get("kCGWindowBounds") or {}
                caja = (float(b.get("X", 0)), float(b.get("Y", 0)), float(b.get("Width", 0)), float(b.get("Height", 0)))
                if caja[2] < 4 or caja[3] < 4:
                    continue
                out.append((int(w.get("kCGWindowNumber", 0)), int(w.get("kCGWindowOwnerPID", 0)), capa, caja))
        except Exception:
            out = []
        _lista["t"], _lista["ventanas"] = time.time(), out
        return out


def ventana_raiz_en(x, y):
    """Numero de la ventana que se ve en ese punto (pixeles)."""
    px, py = x / _escala, y / _escala
    for numero, pid, capa, (wx, wy, ww, wh) in ventanas():
        if wx <= px < wx + ww and wy <= py < wy + wh:
            return numero
    return None


def rect_ventana(numero):
    """(x0, y0, x1, y1) en pixeles de una ventana visible, o None."""
    for n, pid, capa, (wx, wy, ww, wh) in ventanas(fresca=True):
        if n == numero:
            s = _escala
            return int(wx * s), int(wy * s), int((wx + ww) * s), int((wy + wh) * s)
    return None


def es_de_esta_app(numero):
    for n, pid, capa, caja in ventanas():
        if n == numero:
            return pid == os.getpid()
    return False


# ---------------------------------------------------------------- mandar eventos (necesita Accesibilidad)

def _mandar(evento, banderas=0):
    Q.CGEventSetFlags(evento, banderas)
    Q.CGEventSetIntegerValueField(evento, Q.kCGEventSourceUserData, MARCA)
    Q.CGEventPost(Q.kCGHIDEventTap, evento)


def clic(x, y, lento=False):
    p = Q.CGPointMake(x / _escala, y / _escala)
    _mandar(Q.CGEventCreateMouseEvent(None, Q.kCGEventMouseMoved, p, Q.kCGMouseButtonLeft))
    time.sleep(0.14 if lento else 0.05)
    abajo = Q.CGEventCreateMouseEvent(None, Q.kCGEventLeftMouseDown, p, Q.kCGMouseButtonLeft)
    Q.CGEventSetIntegerValueField(abajo, Q.kCGMouseEventClickState, 1)
    _mandar(abajo)
    time.sleep(0.09 if lento else 0.03)
    arriba = Q.CGEventCreateMouseEvent(None, Q.kCGEventLeftMouseUp, p, Q.kCGMouseButtonLeft)
    Q.CGEventSetIntegerValueField(arriba, Q.kCGMouseEventClickState, 1)
    _mandar(arriba)


def _tecla(codigo, banderas=0):
    _mandar(Q.CGEventCreateKeyboardEvent(None, codigo, True), banderas)
    _mandar(Q.CGEventCreateKeyboardEvent(None, codigo, False), banderas)


def seleccionar_todo():
    _tecla(K_A, Q.kCGEventFlagMaskCommand)


K_Z = 6


def deshacer():
    """Cmd + Z: quita lo que se acaba de escribir (cuando cayo en la casilla equivocada)."""
    _tecla(K_Z, Q.kCGEventFlagMaskCommand)


TECLAS = {"derecha": 124, "izquierda": 123, "arriba": 126, "abajo": 125, "retroceso": 51, "escape": 53, "enter": 36}


def tecla(nombre, veces=1):
    """Presiona una tecla especial (derecha, izquierda, arriba, abajo, retroceso, escape, enter)."""
    codigo = TECLAS[nombre]
    for _ in range(max(1, int(veces))):
        if codigo == K_ESC:
            # Se marca ANTES de mandar el Escape: el event tap avisa al instante y el vigilante de Esc
            # podria confundirlo con un Esc de la persona (y cancelar el menu que se esta cerrando).
            _propia_esc["t"] = time.time()
        _tecla(codigo)
        if codigo == K_ESC:
            _propia_esc["t"] = time.time()   # (para cerrar un menu sin que parezca que cancelaron)
        time.sleep(0.03)


def mover(x, y):
    """Solo pone el mouse encima (sin clic). Pixeles."""
    p = Q.CGPointMake(x / _escala, y / _escala)
    _mandar(Q.CGEventCreateMouseEvent(None, Q.kCGEventMouseMoved, p, Q.kCGMouseButtonLeft))


def arrastrar(x0, y0, x1, y1, pasos=24, cancelar=None, lento=False):
    """Presiona en (x0, y0), se mueve poco a poco (eventos de 'arrastrar') y suelta en (x1, y1). Pixeles.
    lento: se detiene un rato al presionar y antes de soltar (listas que piden "mantener presionado")."""
    s = _escala
    a = Q.CGPointMake(x0 / s, y0 / s)
    _mandar(Q.CGEventCreateMouseEvent(None, Q.kCGEventMouseMoved, a, Q.kCGMouseButtonLeft))
    time.sleep(0.25 if lento else 0.08)
    abajo = Q.CGEventCreateMouseEvent(None, Q.kCGEventLeftMouseDown, a, Q.kCGMouseButtonLeft)
    Q.CGEventSetIntegerValueField(abajo, Q.kCGMouseEventClickState, 1)
    _mandar(abajo)
    time.sleep(0.45 if lento else 0.15)
    ultimo = a
    try:
        puntos = [(x0 + d, y0 + d // 3) for d in (3, 6, 9)]
        for i in range(1, pasos + 1):
            if cancelar and cancelar():
                break
            t = i / pasos
            t = t * t * (3 - 2 * t)
            puntos.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))
        puntos += [(x1, y1), (x1 + 1, y1), (x1, y1)]
        for k, (x, y) in enumerate(puntos):
            ultimo = Q.CGPointMake(x / s, y / s)
            _mandar(Q.CGEventCreateMouseEvent(None, Q.kCGEventLeftMouseDragged, ultimo, Q.kCGMouseButtonLeft))
            time.sleep((0.06 if k < 3 else 0.025) if lento else 0.016)
        time.sleep(0.35 if lento else 0.12)
    finally:
        arriba = Q.CGEventCreateMouseEvent(None, Q.kCGEventLeftMouseUp, ultimo, Q.kCGMouseButtonLeft)
        Q.CGEventSetIntegerValueField(arriba, Q.kCGMouseEventClickState, 1)
        _mandar(arriba)


def trozos(texto):
    """Cada caracter por separado (un emoji o una letra con acento combinado van juntos en UTF-16)."""
    out = []
    for ch in texto:
        out.append(ch)
    return out


def _largo16(t):
    return len(t.encode("utf-16-le")) // 2


def eventos_texto(texto):
    return [(c, _largo16(c)) for c in trozos(texto)]


def escribir(texto, cancelar=None):
    """Teclea el texto como caracteres Unicode (acentos, ñ, ¿ y √ salen bien con cualquier teclado).
    Si 'cancelar()' devuelve True (o se presiona Esc) se detiene."""
    enviados = 0
    eventos = eventos_texto(texto)
    largo = len(eventos) > 120
    for i, (c, n) in enumerate(eventos):
        if i % 8 == 0 and ((cancelar and cancelar()) or tecla_abajo(VK_ESCAPE)):
            raise Cancelado()
        for abajo in (True, False):
            ev = Q.CGEventCreateKeyboardEvent(None, 0, abajo)
            Q.CGEventKeyboardSetUnicodeString(ev, n, c)
            _mandar(ev)
        enviados += 1
        time.sleep(0.008 if largo else 0.018)     # con calma: las paginas pesadas se comen letras si llegan de golpe
    return enviados == len(trozos(texto))


# ---------------------------------------------------------------- accesibilidad (que dice la pagina de si misma)

def preparar_accesibilidad(x, y):
    """Prende la accesibilidad web de la app que esta en ese punto (pixeles). Ver mac/ax.py."""
    try:
        from . import ax
        return ax.preparar(x / _escala, y / _escala)
    except Exception:
        return False


def foco_editable():
    """True si el cursor del teclado esta en un campo para escribir; False si no; None si no se sabe."""
    try:
        from . import ax
        return ax.foco_editable()
    except Exception:
        return None


def foco_caja():
    """Donde esta el cursor del teclado: {'editable': True/False/None, 'caja': (x0, y0, x1, y1) pixeles} o None."""
    try:
        from . import ax
        f = ax.foco()
        if f is None or not f.get("rol"):
            return None
        editable = True if f["editable"] else (None if f["rol"] in ax.AMBIGUOS else False)
        caja = None
        if f.get("marco"):
            x, y, w, h = f["marco"]
            s = _escala
            caja = (x * s, y * s, (x + w) * s, (y + h) * s)
        return {"rol": f["rol"], "editable": editable, "caja": caja}
    except Exception:
        return None


def que_hay_en(x, y):
    """Que hay en ese punto (pixeles): {'rol', 'campo': True/False/None, 'enlace': bool} o None."""
    try:
        from . import ax
        return ax.que_hay_en(x / _escala, y / _escala)
    except Exception:
        return None


def controles_en(left, top, w, h, punto=None):
    """Controles de la pagina dentro de ese rectangulo (pixeles): [{'rol','tipo','etiqueta','valor','caja'}]."""
    try:
        from . import ax
        s = _escala
        pts = (left / s, top / s, w / s, h / s)
        pp = (punto[0] / s, punto[1] / s) if punto else None
        out = []
        for c in ax.controles(pts, pp):
            try:
                d = dict(c)
                marco = d.pop("marco", None)
                if marco is not None:
                    x, y, ww, hh = marco
                    caja = (x * s, y * s, (x + ww) * s, (y + hh) * s)
                else:
                    caja0 = d.get("caja")
                    if caja0 is None:
                        continue
                    x0, y0, x1, y1 = caja0
                    caja = (x0 * s, y0 * s, x1 * s, y1 * s)
                d["caja"] = caja
                out.append(d)
            except Exception:
                continue                      # un control mal formado no tira los demas
        return out
    except Exception:
        return []


def _a_pixeles(datos, s):
    """Las cajas que da mac/ax.py (puntos) a pixeles de la captura, sin tocar el texto.
    's' se pasa desde el llamador para que toda la respuesta use la misma escala."""
    out = {}
    for clave in ("lineas", "controles", "imagenes"):
        lista = []
        for c in datos.get(clave, ()) or ():
            c = dict(c)
            marco = c.pop("marco", None)
            if marco is not None:                 # (controles e imagenes: x, y, ancho, alto)
                x, y, w, h = marco
                c["caja"] = (x * s, y * s, (x + w) * s, (y + h) * s)
            else:                                 # (renglones: ya vienen x0, y0, x1, y1)
                c["caja"] = tuple(v * s for v in c["caja"])
            lista.append(c)
        out[clave] = lista
    return out


def pagina(left, top, w, h, punto=None):
    """Lo que la pagina dice y donde (pixeles): {'lineas', 'controles', 'imagenes'} o None.

    Dentro de LockDown Browser la captura puede salir negra; la accesibilidad de macOS (AX) sigue
    entregando el enunciado y las opciones de Canvas. Si no hay permiso de Accesibilidad, None."""
    try:
        from . import ax
        s = _escala
        punto = punto or (left + w / 2, top + h / 2)
        datos = ax.pagina((left / s, top / s, w / s, h / s), (punto[0] / s, punto[1] / s))
        return _a_pixeles(datos, s) if datos else None
    except Exception:
        return None


def texto_pagina(left, top, w, h, punto=None):
    """Renglones reales de la pagina dentro de la zona (pixeles). Incluye el texto alternativo de las
    imagenes (en Canvas las formulas suelen ser imagenes con descripcion). [] si no se puede leer.

    Como en Windows, se usa dentro de LockDown Browser (la captura puede salir negra); fuera de el
    la vista de siempre ya trae el texto y no se toca el comportamiento de las demas paginas."""
    try:
        if not examen_en_lockdown():
            return []
    except Exception:
        return []
    datos = pagina(left, top, w, h, punto)
    if not datos:
        return []
    lineas = list(datos.get("lineas", ()))
    for im in datos.get("imagenes", ()):
        etiqueta = " ".join(str(im.get("etiqueta") or "").split())
        if etiqueta:
            lineas.append({"texto": "imagen: " + etiqueta, "caja": im["caja"]})
    lineas.sort(key=lambda l: (l["caja"][1], l["caja"][0]))
    return lineas


def encabezado_pregunta_canvas(x, y):
    """True si (x, y) (pixeles) esta en la franja gris del encabezado de una pregunta de Canvas LMS
    ('Question N ... pts' / 'Pregunta N') DENTRO de Respondus LockDown Browser. Fuera de Respondus o de
    Canvas es False (y no se cae al flujo general)."""
    try:
        if not examen_en_lockdown():
            return False
        from . import ax
        return ax.encabezado_pregunta_canvas(x / _escala, y / _escala)
    except Exception:
        return False


def valor_en(x, y):
    """Lo que muestra el menu o campo que esta en ese punto (pixeles), o None."""
    try:
        from . import ax
        return ax.valor_en(x / _escala, y / _escala)
    except Exception:
        return None


def escribir_en(x, y, texto):
    """Dentro de LockDown: pone el texto por accesibilidad (AXValue), sin teclas. Pixeles."""
    try:
        from . import ax
        return ax.escribir_en(x / _escala, y / _escala, texto)
    except Exception:
        return False


def opciones_en(x, y, abrir=True):
    """Opciones (texto y caja en pixeles) del menu desplegable que esta en ese punto, ya abierto o por abrir."""
    try:
        from . import ax
        s = _escala
        out = []
        for c in ax.opciones_en(x / s, y / s, abrir=abrir):
            x0, y0, x1, y1 = c["marco"]
            out.append({"texto": c["texto"], "caja": (x0 * s, y0 * s, x1 * s, y1 * s)})
        return out
    except Exception:
        return []


def menus_por_accesibilidad():
    """True: en Mac los menus se eligen con la accesibilidad (las opciones y su lugar exacto).
    Sin el permiso de Accesibilidad, AX no ve la pagina: se usa la vista de siempre sin abrir nada."""
    try:
        from . import ax
        return bool(ax.disponible() and ax.confiable())
    except Exception:
        return False



def forma_cursor():
    """En Mac la accesibilidad ya dice si hay un campo (que_hay_en / foco_editable)."""
    return None


__all__ = ["Cancelado", "tecla_abajo", "boton_izquierdo", "posicion_mouse", "ventana_raiz_en", "clic", "tecla",
           "arrastrar", "mover", "TECLAS", "preparar_accesibilidad", "foco_editable", "controles_en", "que_hay_en",
           "deshacer", "foco_caja", "valor_en", "opciones_en", "menus_por_accesibilidad", "escribir_en",
           "pagina", "texto_pagina", "forma_cursor", "encabezado_pregunta_canvas",
           "eventos_texto", "seleccionar_todo", "escribir", "soltar_ctrl_si_hace_falta", "juego_en_pantalla_completa",
           "bajar_prioridad_hilo", "rect_ventana", "clase_ventana", "ventana_al_frente", "proceso_al_frente",
           "examen_en_lockdown", "U32", "VK_LBUTTON", "VK_RBUTTON", "VK_CONTROL", "VK_ESCAPE", "VK_MENU", "VK_ATAJO"]
