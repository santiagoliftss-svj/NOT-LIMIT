"""Windows UI Automation (lo mismo que usan los lectores de pantalla), con ctypes y sin librerias extra.

Sirve para saber, como en la Mac:
  - que hay en un punto de la pantalla (un campo para escribir, un enlace, un boton, texto...),
  - donde esta el cursor del teclado (el elemento con el foco) y si ahi se puede escribir.

Asi NO LIMIT solo escribe cuando de verdad el cursor quedo en la casilla correcta (y nunca hace Ctrl + A en la pagina).
Si algo no cuadra (Windows viejo, una app sin accesibilidad), todo regresa None = "no se sabe" y se usa la vista.
"""

import ctypes
import logging
import re
import threading
import time

from . import plataforma, sabor

log = logging.getLogger("clw.uia")


def _exclusive():
    """True solo en el sabor EXCLUSIVE de Windows (las mejoras de tolerancia no tocan al general)."""
    try:
        return plataforma.WINDOWS and sabor.es_exclusive()
    except Exception:
        return False

# tipos de control (UIA_*ControlTypeId)
BOTON, CALENDARIO, CASILLA, COMBO, EDITAR, ENLACE, IMAGEN = 50000, 50001, 50002, 50003, 50004, 50005, 50006
ELEMENTO_LISTA, LISTA, MENU, BARRA_MENU, ELEMENTO_MENU, PROGRESO, CIRCULO = 50007, 50008, 50009, 50010, 50011, 50012, 50013
TEXTO, DOCUMENTO, GRUPO, PERSONALIZADO, PANEL, VENTANA = 50020, 50030, 50026, 50025, 50033, 50032

NOMBRES = {BOTON: "boton", CASILLA: "casilla", COMBO: "menu", EDITAR: "campo", ENLACE: "enlace", IMAGEN: "imagen",
           ELEMENTO_LISTA: "elemento", LISTA: "lista", CIRCULO: "circulo", TEXTO: "texto", DOCUMENTO: "documento",
           GRUPO: "grupo", PERSONALIZADO: "otro", PANEL: "panel", VENTANA: "ventana", ELEMENTO_MENU: "opcion"}
NO_SE_ESCRIBE = {BOTON, CASILLA, ENLACE, IMAGEN, CIRCULO, TEXTO, ELEMENTO_LISTA, ELEMENTO_MENU}
# (el documento de la pagina tampoco se sabe: los juegos en canvas reciben las teclas en la pagina misma)
NO_SE_SABE = {GRUPO, PERSONALIZADO, PANEL, VENTANA, LISTA, MENU, DOCUMENTO}


class _GUID(ctypes.Structure):
    _fields_ = [("a", ctypes.c_uint32), ("b", ctypes.c_uint16), ("c", ctypes.c_uint16), ("d", ctypes.c_ubyte * 8)]


def _guid(texto):
    import uuid
    u = uuid.UUID(texto)
    g = _GUID()
    g.a, g.b, g.c = u.fields[0], u.fields[1], u.fields[2]
    for i, v in enumerate(u.bytes[8:]):
        g.d[i] = v
    return g


class _PUNTO(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


_CLSID = "ff48dba4-60ef-4201-aa87-54103eef594e"     # CUIAutomation
_IID = "30cbe57d-d9d0-452a-ab13-7ac5ac4825ee"       # IUIAutomation

# posiciones en la tabla de metodos (UIAutomationClient.h)
_U_RAIZ, _U_EN_PUNTO, _U_FOCO, _U_CAMINANTE = 5, 7, 8, 14
_E_TIPO, _E_TIENE_FOCO, _E_ENFOCABLE, _E_HABILITADO, _E_CAJA = 21, 26, 27, 28, 43
_E_NOMBRE = 23
_C_PADRE, _C_PRIMERO, _C_SIGUIENTE = 3, 4, 6

_local = threading.local()
_apagado = [False]          # si algo no cuadro una vez, ya no se usa (nunca arriesgarse)


def _metodo(ptr, indice, *tipos):
    tabla = ctypes.cast(ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    fn = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, *tipos)(tabla[indice])
    return lambda *args: fn(ptr, *args)


def _soltar(ptr):
    if ptr:
        try:
            _metodo(ptr, 2)()
        except Exception:
            pass


def _uia():
    """El objeto de UI Automation de este hilo (o None)."""
    if _apagado[0]:
        return None
    u = getattr(_local, "uia", None)
    if u is not None:
        return u or None
    _local.uia = False
    try:
        ole = ctypes.windll.ole32
        ole.CoInitializeEx(None, 0x0)                       # COINIT_MULTITHREADED (si ya estaba iniciado, da igual)
        p = ctypes.c_void_p()
        hr = ole.CoCreateInstance(ctypes.byref(_guid(_CLSID)), None, 1, ctypes.byref(_guid(_IID)), ctypes.byref(p))
        if hr != 0 or not p.value:
            return None
        if not _revisar(p.value):
            log.info("uia: la raiz no cuadra, no se usa")
            _apagado[0] = True
            return None
        _local.uia = p.value
        return p.value
    except Exception as e:
        log.info("uia no disponible: %s", e)
        return None


def _revisar(uia):
    """Que la tabla de metodos sea la que creemos: la raiz del escritorio es un panel del tamano de la pantalla."""
    raiz = ctypes.c_void_p()
    if _metodo(uia, _U_RAIZ, ctypes.POINTER(ctypes.c_void_p))(ctypes.byref(raiz)) != 0 or not raiz.value:
        return False
    try:
        tipo = _tipo(raiz.value)
        caja = _caja(raiz.value)
        return tipo == PANEL and caja is not None and caja[2] - caja[0] > 200 and caja[3] - caja[1] > 200
    finally:
        _soltar(raiz.value)


def _tipo(el):
    v = ctypes.c_longlong(0)                                # (8 bytes: aunque la tabla estuviera mal, no se rompe)
    if _metodo(el, _E_TIPO, ctypes.POINTER(ctypes.c_longlong))(ctypes.byref(v)) != 0:
        return None
    return int(v.value & 0xFFFFFFFF)


def _bool(el, indice):
    v = ctypes.c_longlong(0)
    if _metodo(el, indice, ctypes.POINTER(ctypes.c_longlong))(ctypes.byref(v)) != 0:
        return None
    return bool(v.value & 0xFFFFFFFF)


class _RECTL(ctypes.Structure):
    _fields_ = [("izq", ctypes.c_long), ("arriba", ctypes.c_long), ("der", ctypes.c_long), ("abajo", ctypes.c_long),
                ("_extra", ctypes.c_long * 4)]


def _caja(el):
    """(x0, y0, x1, y1) en pixeles de pantalla."""
    r = _RECTL()
    if _metodo(el, _E_CAJA, ctypes.POINTER(_RECTL))(ctypes.byref(r)) != 0:
        return None
    if r.der <= r.izq or r.abajo <= r.arriba:
        return None
    return (r.izq, r.arriba, r.der, r.abajo)


def _padre(uia, el):
    cam = ctypes.c_void_p()
    if _metodo(uia, _U_CAMINANTE, ctypes.POINTER(ctypes.c_void_p))(ctypes.byref(cam)) != 0 or not cam.value:
        return None
    try:
        p = ctypes.c_void_p()
        if _metodo(cam.value, _C_PADRE, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p))(el, ctypes.byref(p)) != 0:
            return None
        return p.value or None
    finally:
        _soltar(cam.value)


def _en_punto(uia, x, y):
    el = ctypes.c_void_p()
    if _metodo(uia, _U_EN_PUNTO, _PUNTO, ctypes.POINTER(ctypes.c_void_p))(_PUNTO(int(x), int(y)), ctypes.byref(el)) != 0:
        return None
    return el.value or None


def preparar(x, y):
    """Le pregunta una vez al navegador que hay en ese punto: Chrome y Edge prenden su accesibilidad al recibirla."""
    uia = _uia()
    if not uia:
        return False
    try:
        el = _en_punto(uia, x, y)
        _soltar(el)
        return bool(el)
    except Exception:
        return False


def que_hay_en(x, y):
    """{'rol', 'campo': True/False/None, 'enlace': bool, 'caja'} del elemento en ese punto, o None si no se sabe."""
    uia = _uia()
    if not uia:
        return None
    try:
        el = _en_punto(uia, x, y)
        if not el:
            return None
        tipo0 = _tipo(el)
        caja0 = _caja(el)
        campo, enlace, actual = None, False, el
        for nivel in range(4):
            t = _tipo(actual) if nivel else tipo0
            if t == ENLACE:
                enlace = True
            if t == EDITAR:
                campo = True
                break
            if t in (DOCUMENTO, VENTANA, PANEL):
                break
            padre = _padre(uia, actual)
            if actual is not el:
                _soltar(actual)
            if not padre:
                actual = None
                break
            actual = padre
        if actual is not None and actual is not el:
            _soltar(actual)
        _soltar(el)
        if campo is None and tipo0 in NO_SE_ESCRIBE:
            campo = False
        return {"rol": NOMBRES.get(tipo0, str(tipo0)), "campo": campo, "enlace": enlace, "caja": caja0}
    except Exception as e:
        log.info("uia que_hay_en: %s", e)
        return None


def foco():
    """El elemento con el cursor del teclado: {'rol', 'editable': True/False/None, 'caja'} o None si no se sabe."""
    uia = _uia()
    if not uia:
        return None
    try:
        el = ctypes.c_void_p()
        if _metodo(uia, _U_FOCO, ctypes.POINTER(ctypes.c_void_p))(ctypes.byref(el)) != 0 or not el.value:
            return None
        try:
            tipo = _tipo(el.value)
            caja = _caja(el.value)
        finally:
            _soltar(el.value)
        if tipo == EDITAR:
            editable = True
        elif tipo in NO_SE_SABE or tipo is None:
            editable = None
        else:
            editable = False                 # la pagina (documento), un boton, una casilla...: ahi no se escribe
        return {"rol": NOMBRES.get(tipo, str(tipo)), "editable": editable, "caja": caja}
    except Exception as e:
        log.info("uia foco: %s", e)
        return None


def _editable_en(uia, x, y):
    """El campo para escribir que hay en ese punto (o uno de sus padres), o None."""
    actual = _en_punto(uia, x, y)
    if not actual:
        return None
    for _ in range(6):
        if _tipo(actual) == EDITAR:
            return actual
        padre = _padre(uia, actual)
        _soltar(actual)
        actual = padre
        if not actual:
            return None
    _soltar(actual)
    return None


def _enfocado(uia):
    el = ctypes.c_void_p()
    try:
        if _metodo(uia, _U_FOCO, ctypes.POINTER(ctypes.c_void_p))(ctypes.byref(el)) == 0 and el.value:
            return el.value
    except Exception:
        pass
    return None


def escribir_en(x, y, texto):
    """Escribe en el campo que hay en (x, y) con el patron de valor de la accesibilidad, sin mandar teclas.
    Dentro de LockDown Browser las teclas de SendInput a veces no llegan a la pagina (el puntero si se mueve),
    y el campo se queda vacio aunque la app crea que escribio. True solo si el campo quedo con el texto."""
    uia = _uia()
    if not uia or not texto:
        return False
    objetivo = _editable_en(uia, x, y)
    if not objetivo:
        foco_el = _enfocado(uia)
        if foco_el:
            caja = _caja(foco_el)
            cerca = bool(caja) and caja[0] - 24 <= x <= caja[2] + 24 and caja[1] - 24 <= y <= caja[3] + 24
            if _tipo(foco_el) == EDITAR and cerca:
                objetivo = foco_el
            else:
                _soltar(foco_el)
    if not objetivo:
        return False
    try:
        return _poner_valor(objetivo, texto)
    finally:
        _soltar(objetivo)


# ---------------------------------------------------------------- menus desplegables (Canvas: "Elige...")

_EXPANDIR = 10005              # UIA_ExpandCollapsePatternId


def _combo_en(uia, x, y):
    """El menu desplegable (COMBO) que hay en ese punto, o None. Se sueltan los padres que no sirven."""
    actual = _en_punto(uia, x, y)
    if not actual:
        return None
    for _ in range(6):
        if _tipo(actual) == COMBO:
            return actual
        padre = _padre(uia, actual)
        _soltar(actual)
        actual = padre
        if not actual:
            return None
    _soltar(actual)
    return None


def valor_en(x, y):
    """Lo que muestra el menu o campo que esta en ese punto (el valor real de la pagina), o None."""
    uia = _uia()
    if not uia:
        return None
    el = _combo_en(uia, x, y)
    if el is None:
        el = _editable_en(uia, x, y)
    if el is None:
        return None
    try:
        return _texto_valor(el)
    finally:
        _soltar(el)


def _opciones_de(uia, raiz, tope=1200):
    """Opciones (texto y caja en pantalla) que cuelgan de ese elemento. Suelta 'raiz' al terminar."""
    cam = ctypes.c_void_p()
    if _metodo(uia, _U_CAMINANTE, ctypes.POINTER(ctypes.c_void_p))(ctypes.byref(cam)) != 0 or not cam.value:
        _soltar(raiz)
        return []
    out, pila, vistos = [], [raiz], 0
    try:
        while pila and vistos < tope:
            el = pila.pop()
            vistos += 1
            tipo = _tipo(el)
            if tipo in (ELEMENTO_MENU, ELEMENTO_LISTA):
                caja = _caja(el)
                texto = " ".join(_nombre(el).split())
                if caja and caja[2] - caja[0] >= 4 and caja[3] - caja[1] >= 4 and texto:
                    out.append({"texto": texto, "caja": caja})
            hijo = ctypes.c_void_p()
            hr = _metodo(cam.value, _C_PRIMERO, ctypes.c_void_p,
                         ctypes.POINTER(ctypes.c_void_p))(el, ctypes.byref(hijo))
            while hr == 0 and hijo.value:
                pila.append(hijo.value)
                siguiente = ctypes.c_void_p()
                hr = _metodo(cam.value, _C_SIGUIENTE, ctypes.c_void_p,
                             ctypes.POINTER(ctypes.c_void_p))(hijo.value, ctypes.byref(siguiente))
                hijo = siguiente
            _soltar(el)
    finally:
        _soltar(cam.value)
    return out


def opciones_en(x, y):
    """Opciones del menu desplegable que esta en ese punto: [{'texto', 'caja'}]. Si cerrado no las expone,
    se abre con el patron de expandir y se vuelven a leer. [] si no se puede (se sigue por la vista)."""
    uia = _uia()
    if not uia:
        return []
    combo = _combo_en(uia, x, y)
    if combo is None:
        return []
    opciones = _opciones_de(uia, combo)          # (lo suelta)
    if not opciones:
        combo = _combo_en(uia, x, y)
        if combo is None:
            return []
        p = _patron(combo, _EXPANDIR)
        if p:
            try:
                _metodo(p, 4)()                    # Expand
            except Exception:
                pass
            _soltar(p)
        _soltar(combo)
        time.sleep(0.45)
        combo = _combo_en(uia, x, y)
        if combo is not None:
            opciones = _opciones_de(uia, combo)
    return opciones[:80]



# ================================================================ la pagina entera
# LockDown Browser protege su ventana con SetWindowDisplayAffinity(WDA_MONITOR): en las capturas de pantalla
# (BitBlt, PrintWindow, grabaciones) el area del examen sale NEGRA. Pero la accesibilidad de Chromium (UIA) si
# entrega el texto y la posicion de cada cosa. Con eso se arma una imagen de la pagina sin tocar los pixeles.

_ROLES_TEXTO = {TEXTO, ENLACE, ELEMENTO_LISTA, ELEMENTO_MENU}
_ROLES_CONTROL = {EDITAR: "campo", CASILLA: "casilla", CIRCULO: "circulo", COMBO: "menu", BOTON: "boton"}
_SELECCION = 10010            # UIA_SelectionItemPatternId
_TOGGLE = 10015               # UIA_TogglePatternId
_VALOR = 10002                # UIA_ValuePatternId
# (PATTERNID es un int, no un GUID: por eso antes los patrones nunca abrian)


def _patron(el, patron):
    """Un patron de UIA (seleccion, casilla, valor) o None. 'patron' es su numero (PATTERNID), no un GUID."""
    p = ctypes.c_void_p()
    try:
        if _metodo(el, 16, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p))(int(patron), ctypes.byref(p)) == 0 and p.value:
            return p.value
    except Exception:
        pass
    return None


def _estado(el, tipo):
    """'marcado', 'sin marcar' o 'no se sabe' para un circulo o una casilla (el estado real de la pagina)."""
    try:
        if tipo == "circulo":
            p = _patron(el, _SELECCION)
            if p:
                v = ctypes.c_short(0)                  # (get_IsSelected devuelve VARIANT_BOOL)
                ok = _metodo(p, 6, ctypes.POINTER(ctypes.c_short))(ctypes.byref(v)) == 0
                _soltar(p)
                return ("marcado" if v.value else "sin marcar") if ok else "no se sabe"
        elif tipo == "casilla":
            p = _patron(el, _TOGGLE)
            if p:
                v = ctypes.c_long(0)
                ok = _metodo(p, 3, ctypes.POINTER(ctypes.c_long))(ctypes.byref(v)) == 0
                _soltar(p)
                return {0: "sin marcar", 1: "marcado", 2: "no se sabe"}.get(v.value, "no se sabe") if ok else "no se sabe"
    except Exception:
        pass
    return "no se sabe"


def _texto_valor(el):
    """El texto que tiene adentro un campo (patron de valor), o None si no lo tiene."""
    p = _patron(el, _VALOR)
    if not p:
        return None
    try:
        b = ctypes.c_void_p()
        if _metodo(p, 4, ctypes.POINTER(ctypes.c_void_p))(ctypes.byref(b)) != 0 or not b.value:
            return ""
        texto = ctypes.wstring_at(b.value)
        try:
            ole = ctypes.windll.oleaut32
            ole.SysFreeString.argtypes = [ctypes.c_void_p]
            ole.SysFreeString(ctypes.c_void_p(b.value))
        except Exception:
            pass
        return texto or ""
    except Exception:
        return None
    finally:
        _soltar(p)


def _poner_valor(el, texto):
    """Pone el texto en un campo con el patron de valor (sin teclas). True si lo acepto y se lee de vuelta."""
    p = _patron(el, _VALOR)
    if not p:
        return False
    try:
        if _metodo(p, 3, ctypes.c_wchar_p)(texto) != 0:
            return False
    except Exception:
        return False
    finally:
        _soltar(p)
    leido = _texto_valor(el)
    if leido is None:
        return True                   # (acepto el valor; algunos campos no lo dejan leer de vuelta)
    a, b = " ".join(leido.split()), " ".join(texto.split())
    if bool(b) and (b in a or a[:len(b)] == b):
        return True
    try:                              # (la pagina a veces tarda un instante en reflejar el valor)
        import time
        time.sleep(0.12)
        a = " ".join((_texto_valor(el) or "").split())
    except Exception:
        pass
    return bool(b) and (b in a or a[:len(b)] == b)


def _nombre(el):
    """El nombre (texto) de un elemento de UIA, o ''."""
    p = ctypes.c_void_p()
    try:
        if _metodo(el, _E_NOMBRE, ctypes.POINTER(ctypes.c_void_p))(ctypes.byref(p)) != 0 or not p.value:
            return ""
        texto = ctypes.wstring_at(p.value)
        try:
            ole = ctypes.windll.oleaut32
            ole.SysFreeString.argtypes = [ctypes.c_void_p]     # (sin esto, el puntero de 64 bits se corta)
            ole.SysFreeString(ctypes.c_void_p(p.value))
        except Exception:
            pass
        return texto or ""
    except Exception:
        return ""


def _clase(hwnd):
    buf = ctypes.create_unicode_buffer(256)
    try:
        ctypes.windll.user32.GetClassNameW(ctypes.c_void_p(hwnd), buf, 256)
    except Exception:
        return ""
    return buf.value


def _ventana_pagina(hwnd):
    """El HWND donde Chromium dibuja la pagina (Chrome_RenderWidgetHostHWND). Si no esta, la ventana tal cual."""
    hallado = [None]

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def revisar(h, _):
        if hallado[0] is None and "Chrome_RenderWidgetHostHWND" in _clase(h):
            hallado[0] = h
        return True

    try:
        ctypes.windll.user32.EnumChildWindows(ctypes.c_void_p(hwnd), revisar, 0)
    except Exception:
        pass
    return hallado[0] or hwnd


def ventana_pagina(hwnd):
    """El HWND de Chromium que dibuja la pagina (o la ventana tal cual si no se encuentra)."""
    return _ventana_pagina(hwnd)


def _en_region(caja, region):
    return (caja[0] < region[2] and caja[2] > region[0]
            and caja[1] < region[3] and caja[3] > region[1])


def _recorrer(uia, raiz, region):
    """Recorre el arbol de accesibilidad y devuelve textos, controles e imagenes dentro de 'region'."""
    cam = ctypes.c_void_p()
    if _metodo(uia, _U_CAMINANTE, ctypes.POINTER(ctypes.c_void_p))(ctypes.byref(cam)) != 0 or not cam.value:
        _soltar(raiz)
        return []
    salida, pendientes, vistos = [], [raiz], 0
    tope = 20000 if _exclusive() else 8000
    try:
        while pendientes and vistos < tope:
            el = pendientes.pop()
            vistos += 1
            tipo = _tipo(el)
            if tipo in _ROLES_TEXTO or tipo in _ROLES_CONTROL or tipo == IMAGEN:
                caja = _caja(el)
                if caja and _en_region(caja, region):
                    texto = " ".join(_nombre(el).split())
                    if tipo in _ROLES_TEXTO and texto:
                        salida.append({"clase": "texto", "texto": texto, "caja": caja})
                    elif tipo in _ROLES_CONTROL:
                        rol = _ROLES_CONTROL[tipo]
                        estado = _estado(el, rol) if tipo in (CASILLA, CIRCULO) else (
                            "no se sabe" if tipo in (EDITAR, COMBO) else "")
                        valor = _texto_valor(el) if tipo in (EDITAR, COMBO) else None
                        salida.append({"clase": "control", "tipo": rol, "etiqueta": texto,
                                       "valor": valor or "", "estado": estado, "caja": caja})
                    elif tipo == IMAGEN and caja[2] - caja[0] >= 40 and caja[3] - caja[1] >= 30:
                        salida.append({"clase": "imagen", "etiqueta": texto, "caja": caja})
            hijo = ctypes.c_void_p()
            hr = _metodo(cam.value, _C_PRIMERO, ctypes.c_void_p,
                          ctypes.POINTER(ctypes.c_void_p))(el, ctypes.byref(hijo))
            while hr == 0 and hijo.value:
                pendientes.append(hijo.value)
                siguiente = ctypes.c_void_p()
                hr = _metodo(cam.value, _C_SIGUIENTE, ctypes.c_void_p,
                              ctypes.POINTER(ctypes.c_void_p))(hijo.value, ctypes.byref(siguiente))
                hijo = siguiente
            _soltar(el)
    finally:
        _soltar(cam.value)
    return salida


def _agrupar(elementos):
    """Junta los trozos de texto de una misma renglon (Chromium los parte en pedacitos)."""
    items = sorted(elementos, key=lambda e: (e["caja"][1], e["caja"][0]))
    lineas, vistos = [], set()
    for e in items:
        clave = (e["texto"],) + tuple(int(v // 2) for v in e["caja"])
        if clave in vistos:
            continue
        vistos.add(clave)
        x0, y0, x1, y1 = e["caja"]
        alto = max(1, y1 - y0)
        for linea in reversed(lineas[-120:]):
            lx0, ly0, lx1, ly1 = linea["caja"]
            lalto = max(1, ly1 - ly0)
            encima = min(y1, ly1) - max(y0, ly0)
            if encima <= 0.45 * min(alto, lalto):
                continue
            hueco = max(0, max(lx0, x0) - min(lx1, x1))
            if hueco <= max(24, 2 * max(alto, lalto)):
                linea["piezas"].append(e)
                linea["caja"] = (min(lx0, x0), min(ly0, y0), max(lx1, x1), max(ly1, y1))
                break
        else:
            lineas.append({"piezas": [e], "caja": e["caja"]})
    for linea in lineas:
        linea["piezas"].sort(key=lambda e: e["caja"][0])
        linea["texto"] = " ".join(p["texto"] for p in linea["piezas"])
    lineas.sort(key=lambda l: (l["caja"][1], l["caja"][0]))
    return [{"texto": l["texto"], "caja": l["caja"]} for l in lineas if l["texto"]]


def _desde_punto(uia, punto, region):
    """Recorre el arbol desde el elemento del punto hasta el documento (algunos CEF no cuelgan la
    pagina de la ventana). Devuelve las piezas dentro de 'region'."""
    actual = _en_punto(uia, *punto)
    documento = None
    for _ in range(24):
        if not actual:
            break
        if _tipo(actual) == DOCUMENTO:
            documento = actual
            break
        padre = _padre(uia, actual)
        _soltar(actual)
        actual = padre
    if documento:
        return _recorrer(uia, documento, region)
    if actual:
        _soltar(actual)
    return []


def _hay_texto(crudos):
    return any(e.get("clase") == "texto" for e in (crudos or ()))


def _textos_desde_punto(punto, region):
    """Renglones leidos por accesibilidad empezando en el punto (respaldo de CEF en Windows EXCLUSIVE)."""
    uia = _uia()
    if not uia or not punto:
        return []
    try:
        crudos = _desde_punto(uia, punto, region)
        return _agrupar([e for e in crudos if e.get("clase") == "texto"])
    except Exception as e:
        log.info("uia textos desde punto: %s", e)
        return []


def pagina(hwnd, region, punto=None):
    """Lo que la pagina dice y donde, sin mirar los pixeles (para LockDown Browser).
    'region' es (x0, y0, x1, y1) en pixeles de pantalla; 'punto' (x, y) prende la accesibilidad de Chromium.
    Devuelve {'lineas': [...], 'controles': [...], 'imagenes': [...]} o None."""
    uia = _uia()
    if not uia or not hwnd:
        return None
    try:
        excl = _exclusive()
        if punto:
            preparar(*punto)                   # Chromium prende su accesibilidad al recibir la consulta
        h = _ventana_pagina(hwnd)
        raiz = ctypes.c_void_p()
        crudos = []
        ok = (_metodo(uia, 6, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p))(
                ctypes.c_void_p(h), ctypes.byref(raiz)) == 0 and bool(raiz.value))
        if ok:
            crudos = _recorrer(uia, raiz.value, region)      # (_recorrer suelta la raiz)
        elif not excl:
            return None
        # en EXCLUSIVE (Windows) tambien se reintenta si el arbol trajo controles pero ningun texto
        falta = (not crudos) or (excl and not _hay_texto(crudos))
        if falta and punto:
            time.sleep(0.08)
            preparar(*punto)
            if (_metodo(uia, 6, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p))(
                    ctypes.c_void_p(h), ctypes.byref(raiz)) == 0 and raiz.value):
                crudos = _recorrer(uia, raiz.value, region)
        falta = (not crudos) or (excl and not _hay_texto(crudos))
        if falta and punto:
            # Algunos CEF no cuelgan la pagina de la ventana: se llega por el elemento del punto y se
            # sube hasta el documento (el arbol de accesibilidad completo).
            otros = _desde_punto(uia, punto, region)
            if otros and (not crudos or (excl and (not _hay_texto(crudos) or
                    sum(e.get("clase") == "texto" for e in otros) >
                    sum(e.get("clase") == "texto" for e in crudos)))):
                crudos = otros
        textos = [e for e in crudos if e.get("clase") == "texto"]
        controles = [e for e in crudos if e.get("clase") == "control"]
        imagenes = [e for e in crudos if e.get("clase") == "imagen"]
        lineas = _agrupar(textos)
        if not lineas and not controles and not imagenes:
            return None
        return {"lineas": lineas, "controles": controles, "imagenes": imagenes}
    except Exception as e:
        log.info("uia pagina: %s", e)
        return None


def controles_en(hwnd, left, top, w, h, punto=None):
    """Controles reales de la pagina dentro de un rectangulo (campo, casilla, circulo, menu, boton)."""
    datos = pagina(hwnd, (left, top, left + w, top + h), punto)
    return datos["controles"] if datos else []


def texto_en(hwnd, left, top, w, h, punto=None):
    """Renglones reales de la pagina dentro de un rectangulo (para no depender de la captura)."""
    datos = pagina(hwnd, (left, top, left + w, top + h), punto)
    return datos["lineas"] if datos else []


# ---------------------------------------------------------------- encabezado de la pregunta de Canvas

_PREGUNTA_CANVAS = re.compile(r"\b(?:question|pregunta)\s*(?:n\s*[°º.]*\s*|#\s*)?\d+\b", re.I)
_PUNTOS_CANVAS = re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:pts?|ptos?|ptje\.?|points?|puntos?)\b", re.I)
MARGEN_ENCABEZADO = 24        # el texto queda centrado en la franja; este margen cubre su relleno


def _rect_ventana(hwnd):
    """(x0, y0, x1, y1) de la ventana en pixeles de pantalla, o None."""
    r = _RECTL()
    try:
        if not ctypes.windll.user32.GetWindowRect(ctypes.c_void_p(hwnd), ctypes.byref(r)):
            return None
    except Exception:
        return None
    if r.der <= r.izq or r.abajo <= r.arriba:
        return None
    return r.izq, r.arriba, r.der, r.abajo


def _en_la_franja(caja, y):
    return caja[1] - MARGEN_ENCABEZADO <= y <= caja[3] + MARGEN_ENCABEZADO


def _es_encabezado(lineas, y, izquierda, derecha):
    """True si en esos renglones hay un encabezado de pregunta de Canvas ('Question N' + 'N pts')."""
    preguntas = [l for l in lineas if _PREGUNTA_CANVAS.search(l["texto"])]
    puntos = [l for l in lineas if _PUNTOS_CANVAS.search(l["texto"])]
    for a in preguntas:
        for b in puntos:
            # misma franja (la etiqueta a la izquierda y los puntos a la derecha, o todo en un renglon).
            # En Windows EXCLUSIVE se tolera un pequeno desfase vertical entre etiqueta y puntos (DPI,
            # renglones distintos de Chromium): siguen siendo el mismo encabezado si ambos caen en la franja.
            ha = max(1.0, a["caja"][3] - a["caja"][1])
            hb = max(1.0, b["caja"][3] - b["caja"][1])
            juntos = (min(a["caja"][3], b["caja"][3]) - max(a["caja"][1], b["caja"][1])
                      >= -0.35 * min(ha, hb))
            if (_en_la_franja(a["caja"], y) and _en_la_franja(b["caja"], y)
                    and (juntos if _exclusive() else
                         min(a["caja"][3], b["caja"][3]) - max(a["caja"][1], b["caja"][1]) > 0)):
                return True
    # New Quizzes: el encabezado puede traer solo los puntos, a la derecha de la pregunta
    mitad = (izquierda + derecha) / 2.0
    return any(_en_la_franja(p["caja"], y) and p["caja"][0] >= mitad for p in puntos)


def _pantalla_rect():
    """(x0, y0, x1, y1) de la pantalla virtual en pixeles fisicos, o None."""
    try:
        u = ctypes.windll.user32
        vx, vy = u.GetSystemMetrics(76), u.GetSystemMetrics(77)
        vw, vh = u.GetSystemMetrics(78), u.GetSystemMetrics(79)
        if vw > 0 and vh > 0:
            return vx, vy, vx + vw, vy + vh
    except Exception:
        pass
    return None


def encabezado_pregunta_canvas(hwnd, x, y):
    """True si (x, y) cae en la franja gris del encabezado de una pregunta de Canvas LMS.
    Se lee por accesibilidad porque dentro de LockDown Browser la captura sale negra."""
    uia = _uia()
    if not uia:
        return False
    try:
        excl = _exclusive()
        rect = _rect_ventana(hwnd) if hwnd else None
        if excl and (not rect or not (rect[0] <= x <= rect[2] and rect[1] <= y <= rect[3])):
            rect = _pantalla_rect() or rect
        if not rect:
            return False
        izquierda, _arriba, derecha, _abajo = rect
        # se buscan los renglones de TODA la franja horizontal a la altura del clic (el texto del
        # encabezado esta a la izquierda o a la derecha, y el clic puede caer en medio de la franja)
        margen = 60 if excl else 40
        lineas = texto_en(hwnd, izquierda, int(y) - margen, derecha - izquierda, 2 * margen, punto=(x, y))
        if bool(lineas) and _es_encabezado(lineas, y, izquierda, derecha):
            return True
        if excl:
            # (Windows EXCLUSIVE) si el arbol colgado de la ventana no trajo el texto (CEF), se lee
            # desde el punto del clic hasta el documento.
            otras = _textos_desde_punto((x, y), (izquierda, int(y) - margen, derecha, int(y) + margen))
            return bool(otras) and _es_encabezado(otras, y, izquierda, derecha)
        return False
    except Exception as e:
        log.info("uia encabezado: %s", e)
        return False
