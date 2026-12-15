"""Accesibilidad de Mac (AX): lo que la pagina SI dice que es cada cosa.

Con la vista (captura + IA) a veces no se sabe si un recuadro es un campo o un adorno. La accesibilidad de macOS
dice exactamente donde estan los campos para escribir, las casillas, los circulos y los menus, con su texto y si
estan marcados. Y antes de Cmd+A / escribir se pregunta aqui si el cursor de verdad quedo dentro de un campo:
si no, NO se escribe (asi nunca se selecciona toda la pagina ni se mandan teclas a lo loco).

Todo en puntos de pantalla (los mismos que usa Quartz). Si algo falla, se devuelve None / [] y se sigue sin esto.
"""

import logging
import re
import sys
import time

try:
    import HIServices as AX
except Exception:            # (Linux en pruebas)
    AX = None

log = logging.getLogger("clw.ax")


def _exclusive():
    """True solo en el sabor EXCLUSIVE de Mac (las mejoras de tolerancia no tocan al general)."""
    try:
        from .. import sabor
        return sys.platform == "darwin" and sabor.es_exclusive()
    except Exception:
        return False

TIEMPO = 0.6                  # segundos maximo por cada pregunta a otra app (si la app esta trabada no nos traba)
EDITABLES = {"AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"}
NO_EDITABLES = {"AXWebArea", "AXWindow", "AXApplication", "AXScrollArea", "AXButton", "AXLink", "AXRadioButton",
                "AXCheckBox", "AXStaticText", "AXImage", "AXPopUpButton", "AXMenuButton", "AXList", "AXRow",
                "AXCell", "AXTable", "AXToolbar", "AXTabGroup", "AXSplitGroup", "AXMenuBar", "AXMenuItem"}
INTERACTIVOS = {"AXTextField": "campo", "AXTextArea": "campo", "AXSearchField": "campo", "AXComboBox": "menu",
                "AXPopUpButton": "menu", "AXMenuButton": "menu", "AXRadioButton": "circulo", "AXCheckBox": "casilla",
                "AXButton": "boton", "AXSlider": "deslizador", "AXIncrementor": "numero"}
# (texto de la pagina: es lo que un lector de pantalla leeria de un quiz de Canvas)
ROLES_TEXTO = {"AXStaticText", "AXHeading", "AXLink"}
_activadas = {}


def disponible():
    return AX is not None


def _attr(el, nombre):
    try:
        err, val = AX.AXUIElementCopyAttributeValue(el, nombre, None)
    except Exception:
        return None
    return val if err == 0 else None


def _numeros(v):
    """De un AXValue (punto o tamano) saca los numeros. Se intenta con la funcion y si no, leyendo su texto."""
    for tipo in (getattr(AX, "kAXValueCGPointType", 1), getattr(AX, "kAXValueCGSizeType", 2)):
        try:
            r = AX.AXValueGetValue(v, tipo, None)
        except Exception:
            continue
        if isinstance(r, tuple) and len(r) >= 2 and r[0]:
            p = r[1]
            if hasattr(p, "x"):
                return float(p.x), float(p.y)
            if hasattr(p, "width"):
                return float(p.width), float(p.height)
    texto = str(v)
    m = re.search(r"x:\s*(-?[\d.]+)\s+y:\s*(-?[\d.]+)", texto)
    if m:
        return float(m.group(1)), float(m.group(2))
    m = re.search(r"w:\s*(-?[\d.]+)\s+h:\s*(-?[\d.]+)", texto)
    if m:
        return float(m.group(1)), float(m.group(2))
    return None


def _marco(el):
    """(x, y, w, h) en puntos, o None."""
    p, t = _attr(el, "AXPosition"), _attr(el, "AXSize")
    if p is None or t is None:
        return None
    a, b = _numeros(p), _numeros(t)
    if not a or not b or b[0] <= 0 or b[1] <= 0:
        return None
    return a[0], a[1], b[0], b[1]


def _texto(v, largo=60):
    if v is None:
        return ""
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return str(int(v)) if float(v).is_integer() else str(v)
    try:
        t = str(v)
    except Exception:
        return ""
    if t.startswith("<") and "AXUIElement" in t:
        return ""
    return " ".join(t.split())[:largo]


def _etiqueta(el):
    for nombre in ("AXTitle", "AXDescription", "AXPlaceholderValue", "AXHelp"):
        t = _texto(_attr(el, nombre))
        if t:
            return t
    titulo = _attr(el, "AXTitleUIElement")
    if titulo is not None:
        t = _texto(_attr(titulo, "AXValue")) or _texto(_attr(titulo, "AXTitle"))
        if t:
            return t
    return ""


def _pid(el):
    try:
        err, pid = AX.AXUIElementGetPid(el, None)
        return int(pid) if err == 0 else None
    except Exception:
        return None


def _con_tiempo(el):
    try:
        AX.AXUIElementSetMessagingTimeout(el, TIEMPO)
    except Exception:
        pass
    return el


def elemento_en(x, y):
    """El elemento que esta en ese punto (puntos de pantalla), o None."""
    if AX is None:
        return None
    try:
        sistema = _con_tiempo(AX.AXUIElementCreateSystemWide())
        err, el = AX.AXUIElementCopyElementAtPosition(sistema, float(x), float(y), None)
        return el if err == 0 else None
    except Exception:
        return None


def preparar(x, y):
    """Le pide a la app que esta en ese punto que prenda su accesibilidad web (Chrome, Edge, Brave, Opera, Arc...).
    Sin esto Chrome no dice que hay adentro de la pagina. Se hace una vez por app."""
    if AX is None:
        return False
    el = elemento_en(x, y)
    pid = _pid(el) if el is not None else None
    if not pid:
        return False
    if _activadas.get(pid, 0) > time.time() - 600:
        return True
    try:
        app = _con_tiempo(AX.AXUIElementCreateApplication(pid))
        # Chromium/CEF (Chrome, Edge, Respondus LockDown Browser) prende su arbol con
        # AXManualAccessibility; WebKit (Safari) y varias apps nativas con AXEnhancedUserInterface.
        for atributo in ("AXManualAccessibility", "AXEnhancedUserInterface"):
            try:
                AX.AXUIElementSetAttributeValue(app, atributo, True)
            except Exception:
                pass
    except Exception:
        pass
    _activadas[pid] = time.time()
    return True


def foco():
    """Lo que tiene el cursor del teclado: {'rol', 'editable', 'marco'} o None si no se puede saber."""
    if AX is None:
        return None
    try:
        sistema = _con_tiempo(AX.AXUIElementCreateSystemWide())
    except Exception:
        return None
    el = _attr(sistema, "AXFocusedUIElement")
    if el is None:
        app = _attr(sistema, "AXFocusedApplication")
        el = _attr(app, "AXFocusedUIElement") if app is not None else None
    if el is None:
        return None
    _con_tiempo(el)
    rol = _texto(_attr(el, "AXRole"))
    editable = rol in EDITABLES
    if not editable and rol not in NO_EDITABLES:
        try:
            err, se_puede = AX.AXUIElementIsAttributeSettable(el, "AXValue", None)
            editable = bool(err == 0 and se_puede)
        except Exception:
            editable = False
    if not editable and _attr(el, "AXEditableAncestor") is not None and rol not in ("AXWebArea", "AXWindow"):
        editable = True                      # texto dentro de un editor (contenteditable)
    return {"rol": rol, "editable": editable, "marco": _marco(el)}


AMBIGUOS = {"AXGroup", "AXWebArea", "AXUnknown", "AXScrollArea", "AXLayoutArea", "AXLayoutItem", "AXSplitGroup",
            "AXWindow", "AXApplication", ""}


def que_hay_en(x, y):
    """Que hay en ese punto (puntos): {'rol', 'campo': True/False/None, 'enlace': bool} o None si no se sabe.
    campo=True: ahi se puede escribir. False: seguro que no (texto, boton, imagen...). None: no se sabe."""
    el = elemento_en(x, y)
    if el is None:
        return None
    _con_tiempo(el)
    rol0 = _texto(_attr(el, "AXRole"))
    enlace = False
    actual, campo = el, None
    for nivel in range(5):
        rol = _texto(_attr(actual, "AXRole"))
        if rol == "AXLink":
            enlace = True
        if rol in EDITABLES:
            campo = True
            break
        if nivel == 0 and _attr(actual, "AXEditableAncestor") is not None and rol not in ("AXWebArea", "AXWindow"):
            campo = True
            break
        if rol in ("AXWebArea", "AXWindow", "AXApplication"):
            break
        actual = _attr(actual, "AXParent")
        if actual is None:
            break
    if campo is None and rol0 not in AMBIGUOS:
        campo = False                        # texto, imagen, boton, casilla, enlace...: ahi no se escribe
    return {"rol": rol0, "campo": campo, "enlace": enlace}


def foco_editable():
    """True si el cursor esta en un campo para escribir, False si seguro que no, None si no se puede saber."""
    f = foco()
    if f is None or not f["rol"]:
        return None
    if f["editable"]:
        return True
    if f["rol"] in AMBIGUOS:
        return None                          # (Chrome sin su arbol de accesibilidad: no se sabe)
    return False


def _ventana_de(el):
    w = _attr(el, "AXWindow")
    if w is not None:
        return w
    actual = el
    for _ in range(40):
        rol = _texto(_attr(actual, "AXRole"))
        if rol == "AXWindow":
            return actual
        padre = _attr(actual, "AXParent")
        if padre is None:
            return actual
        actual = padre
    return actual


def _se_tocan(a, b, margen=0):
    return not (a[0] + a[2] < b[0] - margen or b[0] + b[2] < a[0] - margen or
                a[1] + a[3] < b[1] - margen or b[1] + b[3] < a[1] - margen)


def _unicos_controles(lista, tol=3.0):
    """Quita los controles repetidos: Chromium en modo de accesibilidad completa (AXEnhancedUserInterface)
    a veces entrega el MISMO campo o circulo dos veces, en el mismo lugar. Si no se quitan, una pagina
    con 7 casillas parece tener 10, la IA ve ids de mas y se escribe en la casilla equivocada."""
    out = []
    for c in lista:
        x, y, w, h = c["marco"]
        if any(o["rol"] == c["rol"]
               and abs(o["marco"][0] - x) <= tol and abs(o["marco"][1] - y) <= tol
               and abs(o["marco"][2] - w) <= tol and abs(o["marco"][3] - h) <= tol for o in out):
            continue
        out.append(c)
    return out


def controles(zona, punto=None, limite_nodos=4000, limite_seg=1.6):
    """Controles (campos, casillas, circulos, menus, botones) que caen en 'zona' (x, y, w, h en puntos).
    Devuelve [{'rol', 'tipo', 'etiqueta', 'valor', 'marco'}]."""
    if AX is None:
        return []
    x, y, w, h = zona
    punto = punto or (x + w / 2, y + h / 2)
    el = elemento_en(*punto)
    if el is None and _exclusive():
        # (Mac EXCLUSIVE) el arbol de Chromium/CEF puede tardar unos milisegundos en existir tras
        # prenderlo: se reintenta una vez, igual que pagina(), para no perder los controles reales.
        try:
            preparar(*punto)
        except Exception:
            pass
        el = elemento_en(*punto)
    if el is None:
        return []
    raiz = _con_tiempo(_ventana_de(el))
    inicio = time.time()
    out, pila, vistos = [], [raiz], 0
    while pila and vistos < limite_nodos and time.time() - inicio < limite_seg:
        nodo = pila.pop()
        vistos += 1
        rol = _texto(_attr(nodo, "AXRole"))
        marco = _marco(nodo)
        if marco is not None and not _se_tocan(marco, zona, 4) and rol not in ("AXWindow", "AXScrollArea", "AXWebArea"):
            continue                         # fuera de la pregunta (y todo lo de adentro tambien)
        if rol in INTERACTIVOS and marco is not None and _se_tocan(marco, zona):
            habilitado = _attr(nodo, "AXEnabled")
            if habilitado is not False:
                out.append({"rol": rol, "tipo": INTERACTIVOS[rol], "etiqueta": _etiqueta(nodo),
                            "valor": _texto(_attr(nodo, "AXValue"), 50), "marco": marco})
            if rol not in ("AXComboBox", "AXGroup"):
                continue                     # (no hace falta ver lo de adentro de un boton o casilla)
        hijos = _attr(nodo, "AXChildren")
        if hijos:
            try:
                pila.extend(reversed(list(hijos)))
            except TypeError:
                pass
    out = _unicos_controles(out)
    log.info("ax: %d controles en %d nodos (%.2fs)", len(out), vistos, time.time() - inicio)
    return out[:80]


def _estado(nodo):
    """'marcado' / 'sin marcar' de un circulo o casilla, leido de su AXValue (1/0 en los navegadores)."""
    v = _attr(nodo, "AXValue")
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return "marcado" if int(v) else "sin marcar"
    texto = _texto(v, 20).lower()
    if texto in ("1", "true", "yes", "si", "sí", "on", "marcado"):
        return "marcado"
    if texto in ("0", "false", "no", "off", "sin marcar"):
        return "sin marcar"
    return ""


def _adentro(caja, otra, margen=2):
    return (caja[0] >= otra[0] - margen and caja[1] >= otra[1] - margen
            and caja[2] <= otra[2] + margen and caja[3] <= otra[3] + margen)


def _agrupar_textos(elementos):
    """Renglones de texto (sin repetidos) a partir de los AXStaticText de la pagina.

    Chromium a veces entrega el mismo texto anidado (Texto dentro de Texto) o parte un renglon en
    pedacitos; se quitan los repetidos y se juntan los pedacitos de la misma linea, igual que en Windows."""
    items = sorted(elementos, key=lambda e: (e["caja"][1], e["caja"][0]))
    limpios = []
    for e in items:
        x0, y0, x1, y1 = e["caja"]
        repetido = False
        quitar = []
        for o in limpios[-200:]:
            if o["texto"] == e["texto"] and abs(o["caja"][1] - y0) <= 2 and abs(o["caja"][0] - x0) <= 2:
                repetido = True
            elif not o["texto"] or not e["texto"]:
                continue
            elif e["texto"] in o["texto"] and _adentro(e["caja"], o["caja"]):
                repetido = True                 # (el hijo esta dentro del padre: mismo texto)
            elif o["texto"] in e["texto"] and _adentro(o["caja"], e["caja"]):
                quitar.append(o)                # (el padre trae el texto completo)
        for o in quitar:
            try:
                limpios.remove(o)
            except ValueError:
                pass
        if not repetido:
            limpios.append(e)
    lineas = []
    for e in limpios:
        x0, y0, x1, y1 = e["caja"]
        alto = max(1, y1 - y0)
        for linea in reversed(lineas[-120:]):
            lx0, ly0, lx1, ly1 = linea["caja"]
            lalto = max(1, ly1 - ly0)
            if min(y1, ly1) - max(y0, ly0) <= 0.45 * min(alto, lalto):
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


def _raiz_pagina(el):
    """La parte de la ventana que es la pagina (AXWebArea/AXScrollArea), para no leer las pestañas ni
    la barra del navegador. Si no se encuentra, se usa la ventana completa (como en Windows)."""
    actual, web = el, None
    for _ in range(14):
        if actual is None:
            break
        rol = _texto(_attr(actual, "AXRole"))
        if rol in ("AXWebArea", "AXScrollArea"):
            web = actual
        if rol in ("AXWindow", "AXApplication"):
            break
        actual = _attr(actual, "AXParent")
    return _con_tiempo(web if web is not None else _ventana_de(el))


def _recorrer_pagina(raiz, zona, limite_nodos, limite_seg):
    """Recorre el arbol y devuelve (textos, controles, imagenes, nodos vistos) dentro de 'zona'."""
    inicio = time.time()
    textos, controles, imagenes = [], [], []
    pila, vistos = [raiz], 0
    while pila and vistos < limite_nodos and time.time() - inicio < limite_seg:
        nodo = pila.pop()
        vistos += 1
        rol = _texto(_attr(nodo, "AXRole"))
        marco = _marco(nodo)
        if (marco is not None and not _se_tocan(marco, zona, 4)
                and rol not in ("AXWindow", "AXScrollArea", "AXWebArea")):
            continue                             # fuera de la pregunta (y todo lo de adentro tambien)
        if marco is not None and _se_tocan(marco, zona):
            if rol in ROLES_TEXTO:
                texto = " ".join(_texto(_attr(nodo, "AXValue"), 500).split()) or _etiqueta(nodo)
                if texto:
                    # (_marco da (x, y, ancho, alto); los renglones usan (x0, y0, x1, y1))
                    textos.append({"texto": texto, "caja": (marco[0], marco[1],
                                                             marco[0] + marco[2], marco[1] + marco[3])})
            elif rol in INTERACTIVOS:
                if _attr(nodo, "AXEnabled") is not False:
                    controles.append({"rol": rol, "tipo": INTERACTIVOS[rol], "etiqueta": _etiqueta(nodo),
                                       "valor": _texto(_attr(nodo, "AXValue"), 60),
                                       "estado": _estado(nodo) if rol in ("AXRadioButton", "AXCheckBox") else "",
                                       "marco": marco})
            elif rol == "AXImage" and marco[2] >= 40 and marco[3] >= 30:
                imagenes.append({"etiqueta": _etiqueta(nodo), "marco": marco})
        hijos = _attr(nodo, "AXChildren")
        if hijos:
            try:
                pila.extend(reversed(list(hijos)))
            except TypeError:
                pass
    return textos, _unicos_controles(controles), imagenes, vistos


def pagina(zona, punto=None, limite_nodos=None, limite_seg=None):
    """Lo que la pagina dice y donde, sin mirar los pixeles (Canvas dentro de LockDown Browser).

    Devuelve {'lineas', 'controles', 'imagenes'} con las mismas formas que uia.pagina en Windows, en
    puntos de pantalla. Las lineas son el texto del enunciado/opciones (AXStaticText) y las imagenes
    llevan su texto alternativo (las formulas de Canvas suelen ser imagenes con descripcion)."""
    if AX is None:
        return None
    if limite_nodos is None:
        limite_nodos = 9000 if _exclusive() else 6000
    if limite_seg is None:
        limite_seg = 2.5 if _exclusive() else 2.0
    x, y, w, h = zona
    punto = punto or (x + w / 2, y + h / 2)
    textos, controles, imagenes, vistos = [], [], [], 0
    inicio = time.time()
    # el arbol de Chromium/CEF no existe hasta que se pide: en la primera pregunta tras prenderlo
    # puede tardar unos milisegundos. Se reintenta una vez, como en Windows (uia.pagina).
    for intento in (0, 1):
        try:
            preparar(*punto)
        except Exception:
            pass
        el = elemento_en(*punto)                # (despues de prenderlo, para que el arbol ya exista)
        if el is not None:
            textos, controles, imagenes, vistos = _recorrer_pagina(
                _raiz_pagina(el), zona, limite_nodos, limite_seg)
            if textos or controles or imagenes:
                break
        elif not confiable():
            break                              # (sin permiso de Accesibilidad no hay arbol que esperar)
        if intento == 0:
            time.sleep(0.08)
    lineas = _agrupar_textos(textos)
    log.info("ax pagina: %d lineas, %d controles, %d imagenes (%d nodos, %.2fs)",
             len(lineas), len(controles), len(imagenes), vistos, time.time() - inicio)
    if not lineas and not controles and not imagenes:
        return None
    return {"lineas": lineas, "controles": controles[:80], "imagenes": imagenes[:40]}


# ---------------------------------------------------------------- encabezado de la pregunta de Canvas

_PREGUNTA_CANVAS = re.compile(r"\b(?:question|pregunta)\s*(?:n\s*[°º.]*\s*|#\s*)?\d+\b", re.I)
_PUNTOS_CANVAS = re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:pts?|ptos?|ptje\.?|points?|puntos?)\b", re.I)
MARGEN_ENCABEZADO = 24        # la franja gris es corta; este margen cubre su relleno (arriba y abajo)


def _en_la_franja(caja, y):
    return caja[1] - MARGEN_ENCABEZADO <= y <= caja[3] + MARGEN_ENCABEZADO


def _es_encabezado(lineas, y, izquierda, derecha):
    """True si en esos renglones hay un encabezado de pregunta de Canvas ('Question N' / 'Pregunta N'
    + 'N pts' / 'N puntos'), con la misma regla que en Windows (uia._es_encabezado)."""
    preguntas = [l for l in lineas if _PREGUNTA_CANVAS.search(l["texto"])]
    puntos = [l for l in lineas if _PUNTOS_CANVAS.search(l["texto"])]
    for a in preguntas:
        for b in puntos:
            # misma franja (la etiqueta a la izquierda y los puntos a la derecha, o todo en un renglon).
            # En Mac se tolera que los dos renglones queden un poco desplazados en vertical (fuentes
            # distintas o Retina/escales): siguen siendo el mismo encabezado si ambos caen en la franja.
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


def encabezado_pregunta_canvas(x, y):
    """True si (x, y) en puntos cae en la franja gris del encabezado de una pregunta de Canvas LMS.
    Se lee por accesibilidad: dentro de LockDown Browser la captura sale negra. La franja se busca a lo
    ancho de toda la ventana para que valga cualquier punto horizontal (de izquierda a derecha)."""
    if AX is None:
        return False
    el = elemento_en(x, y)
    if el is None:
        return False
    marco = _marco(_ventana_de(el))
    if marco is None and _exclusive():
        # (Mac EXCLUSIVE) si la ventana no expone su marco por AX, se usa la pantalla en ese punto
        try:
            from . import entrada as _entrada
            (bx, by, bw, bh), _s = _entrada.pantalla_en(x, y)
            marco = (bx, by, bw, bh)
        except Exception:
            marco = None
    if marco is None:
        return False
    izquierda, _arriba, ancho, _alto = marco
    if ancho <= 0:
        return False
    lim_n = 4500 if _exclusive() else 3000
    lim_s = 1.5 if _exclusive() else 1.2
    datos = pagina((izquierda, y - 40, ancho, 80), (x, y), limite_nodos=lim_n, limite_seg=lim_s)
    if not datos:
        return False
    lineas = datos.get("lineas") or []
    return bool(lineas) and _es_encabezado(lineas, y, izquierda, izquierda + ancho)


def _foco_crudo():
    try:
        return _attr(AX.AXUIElementCreateSystemWide(), "AXFocusedUIElement")
    except Exception:
        return None


def escribir_en(x, y, texto):
    """Pone el texto en el campo con el valor de la accesibilidad (AXValue), sin mandar teclas.

    Dentro de LockDown Browser en Mac las teclas simuladas pueden no llegar a la pagina. True solo si el
    campo quedo de verdad con ese texto; si no, el ejecutor sigue con las teclas de siempre."""
    if AX is None or not texto:
        return False
    objetivo, actual = None, elemento_en(x, y)
    for _ in range(8):
        if actual is None:
            break
        if _texto(_attr(actual, "AXRole")) in EDITABLES:
            objetivo = actual
            break
        actual = _attr(actual, "AXParent")
    if objetivo is None:
        foco = _foco_crudo()
        if foco is not None and _texto(_attr(foco, "AXRole")) in EDITABLES:
            marco = _marco(foco)
            if marco is not None:
                cerca = (marco[0] - 30 <= x <= marco[0] + marco[2] + 30
                         and marco[1] - 30 <= y <= marco[1] + marco[3] + 30)
                if cerca:
                    objetivo = foco
    if objetivo is None:
        return False
    try:
        err = AX.AXUIElementSetAttributeValue(objetivo, "AXValue", texto)
        if err != 0:
            return False
        leido = _texto(_attr(objetivo, "AXValue"), 2000)
        esperado = " ".join(str(texto).split())
        return bool(leido) and (leido == esperado or leido[:60] == esperado[:60])
    except Exception:
        return False


def confiable():
    """True si macOS ya dio el permiso de Accesibilidad (sin el, AX no ve la pagina)."""
    if AX is None:
        return False
    try:
        return bool(AX.AXIsProcessTrusted())
    except Exception:
        return False


def valor_en(x, y):
    """Valor del control que esta en ese punto (para ver si una casilla quedo marcada): texto o None."""
    el = elemento_en(x, y)
    if el is None:
        return None
    for _ in range(8):
        rol = _texto(_attr(el, "AXRole"))
        if rol in INTERACTIVOS:
            return _texto(_attr(el, "AXValue"), 50)
        el = _attr(el, "AXParent")
        if el is None:
            break
    return None


# ---------------------------------------------------------------- menus desplegables ("Elige...")

ROLES_MENU = {"AXPopUpButton", "AXComboBox", "AXMenuButton"}


def _menu_de(el):
    """El menu (popup/combo) que contiene ese elemento, subiendo por sus padres."""
    actual = el
    for _ in range(6):
        if actual is None:
            return None
        if _texto(_attr(actual, "AXRole")) in ROLES_MENU:
            return actual
        actual = _attr(actual, "AXParent")
    return None


def _foco_sistema():
    try:
        return _attr(AX.AXUIElementCreateSystemWide(), "AXFocusedUIElement")
    except Exception:
        return None


def _menu_de_zona(el):
    """El menu (AXMenu/AXPopUpButton) del que cuelga ese elemento, subiendo por sus padres."""
    actual = el
    for _ in range(8):
        if actual is None:
            return None
        if _texto(_attr(actual, "AXRole")) in ROLES_MENU | {"AXMenu"}:
            return actual
        actual = _attr(actual, "AXParent")
    return None


def _ventanas_de(el):
    """Las ventanas de la app de ese elemento (ahi cuelga el menu abierto en varios navegadores)."""
    pid = _pid(el)
    if not pid:
        return []
    try:
        app = _con_tiempo(AX.AXUIElementCreateApplication(pid))
        try:
            return list(_attr(app, "AXWindows") or [])
        except TypeError:
            return []
    except Exception:
        return []


def _items_de_menu(menu, limite_nodos=160):
    """[(texto, marco)] de las opciones del menu (AXMenuItem). Vacio si aun no esta abierto o no se ve.

    Chrome/Safari a veces NO cuelgan las opciones del AXPopUpButton: el menu abierto es otra ventana de la
    app (AXMenu) o lo que tiene el foco. Se buscan esas raices antes de rendirse, para que "Elige..." de
    Canvas (Multiple Dropdowns y Matching) se pueda marcar de verdad y no solo abrir."""
    def recorrer(raiz, tope=160):
        out, pila, vistos = [], [raiz], 0
        while pila and vistos < tope:
            nodo = pila.pop()
            vistos += 1
            rol = _texto(_attr(nodo, "AXRole"))
            marco = _marco(nodo)
            if rol == "AXMenuItem" and marco is not None:
                texto = (_texto(_attr(nodo, "AXTitle"), 80) or _texto(_attr(nodo, "AXDescription"), 80)
                         or _texto(_attr(nodo, "AXValue"), 80))
                if texto:
                    out.append((texto, marco))
            hijos = _attr(nodo, "AXChildren")
            if hijos:
                try:
                    pila.extend(reversed(list(hijos)))
                except TypeError:
                    pass
        return out

    items = recorrer(menu)
    if items:
        return items
    # 1) lo que tiene el foco (o su menu padre): asi abre Chrome el <select>
    foco = _menu_de_zona(_foco_sistema())
    if foco is not None and foco is not menu:
        items = recorrer(foco)
        if items:
            return items
    # 2) una ventana aparte de la misma app con rol AXMenu
    ventanas = _ventanas_de(menu)
    for v in ventanas:
        if _texto(_attr(v, "AXRole")) == "AXMenu":
            items = recorrer(v)
            if items:
                return items
        try:
            hijos = list(_attr(v, "AXChildren") or [])[:60]
        except TypeError:
            hijos = []
        for h in hijos:
            if _texto(_attr(h, "AXRole")) == "AXMenu":
                items = recorrer(h)
                if items:
                    return items
    # 3) ultimo recurso: barrer las ventanas (el menu puede ser una subventana sin rol AXMenu)
    for v in ventanas:
        items = recorrer(v, 1200)
        if items:
            return items
    return []


def opciones_en(x, y, abrir=True):
    """Opciones del menu desplegable que esta en ese punto: [{'texto', 'marco'}].

    Primero lee el menu si ya esta abierto (AXPress en un menu abierto lo CERRARIA). Si esta cerrado y
    'abrir' es True, lo abre con AXPress (o AXShowMenu) y vuelve a leer. [] si no es un menu que la
    pagina exponga, o si aun asi no se pueden leer sus opciones."""
    menu = _menu_de(elemento_en(x, y))
    if menu is None:
        return []
    items = _items_de_menu(menu)
    if items:
        return [{"texto": t, "marco": m} for t, m in items]
    if not abrir:
        return []
    for accion, espera in (("AXPress", 0.45), ("AXShowMenu", 0.3)):
        try:
            AX.AXUIElementPerformAction(menu, accion)
        except Exception:
            pass
        time.sleep(espera)
        items = _items_de_menu(menu)
        if items:
            break
    return [{"texto": t, "marco": m} for t, m in items]
