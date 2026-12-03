"""Menus desplegables de Mac por accesibilidad (AX), sin depender de una Mac: con un AX de mentiras.

Es el arreglo de los "Elige..." de Canvas: se leen las opciones y su lugar exacto, y NO LIMIT pica la
opcion correcta sin depender del OCR ni de la captura."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw.mac import ax  # noqa: E402

K_PUNTO, K_TAM = 1, 2


class _Valor:
    def __init__(self, tipo, a, b=0):
        self.tipo, self.a, self.b = tipo, a, b


class _Nodo:
    def __init__(self, rol, attrs=None):
        self.attrs = {"AXRole": rol}
        self.attrs.update(attrs or {})


_FOCO, _VENTANAS, _ABRE = None, [], True


class _AXFalso:
    llamadas = []

    @staticmethod
    def AXUIElementCopyAttributeValue(el, nombre, _):
        if el is None:
            return 1, None
        v = el.attrs.get(nombre)
        return (0, v) if v is not None else (1, None)

    @staticmethod
    def AXUIElementSetMessagingTimeout(el, seg):
        pass

    @staticmethod
    def AXUIElementSetAttributeValue(el, nombre, valor):
        el.attrs[nombre] = valor
        return 0

    @staticmethod
    def AXValueGetValue(v, tipo, _):
        if tipo == K_PUNTO:
            return True, type("P", (), {"x": v.a, "y": v.b})()
        return True, type("T", (), {"width": v.a, "height": v.b})()

    @staticmethod
    def AXUIElementCreateSystemWide():
        return _Nodo("AXSystemWide", {"AXFocusedUIElement": _FOCO})

    @staticmethod
    def AXUIElementGetPid(el, _):
        return 0, 4242

    @staticmethod
    def AXUIElementCreateApplication(pid):
        return _Nodo("AXApplication", {"AXWindows": list(_VENTANAS)})

    @staticmethod
    def AXUIElementPerformAction(el, accion):
        _AXFalso.llamadas.append((accion, el))
        if _ABRE:
            el.attrs["AXChildren"] = [_Nodo("AXMenuItem", {"AXTitle": "Núcleo",
                                                            "AXPosition": _Valor(K_PUNTO, 300, 330),
                                                            "AXSize": _Valor(K_TAM, 120, 30)}),
                                       _Nodo("AXMenuItem", {"AXTitle": "Mitocondria",
                                                             "AXPosition": _Valor(K_PUNTO, 300, 370),
                                                             "AXSize": _Valor(K_TAM, 140, 30)})]
        return 0


def _menu(abierto=False, valor=None):
    m = _Nodo("AXPopUpButton", {"AXTitle": "Elige...", "AXValue": valor or "Elige una",
                                "AXPosition": _Valor(K_PUNTO, 340, 300),
                                "AXSize": _Valor(K_TAM, 200, 36)})
    if abierto:
        m.attrs["AXChildren"] = [_Nodo("AXMenuItem", {"AXTitle": "Núcleo",
                                                       "AXPosition": _Valor(K_PUNTO, 300, 330),
                                                       "AXSize": _Valor(K_TAM, 120, 30)}),
                                  _Nodo("AXMenuItem", {"AXTitle": "Mitocondria",
                                                        "AXPosition": _Valor(K_PUNTO, 300, 370),
                                                        "AXSize": _Valor(K_TAM, 140, 30)})]
    return m


def _con(fn):
    global _FOCO, _VENTANAS, _ABRE
    viejo = (ax.AX, ax.elemento_en, ax.time, _FOCO, _VENTANAS, _ABRE)
    ax.AX = _AXFalso
    ax.time = type("T", (), {"time": staticmethod(lambda: 0.0), "sleep": staticmethod(lambda s: None)})()
    _FOCO, _VENTANAS, _ABRE = None, [], True
    try:
        return fn()
    finally:
        ax.AX, ax.elemento_en, ax.time, _FOCO, _VENTANAS, _ABRE = viejo
        _AXFalso.llamadas = []


def prueba_ax_lee_las_opciones_del_menu_ya_abierto():
    menu = _menu(abierto=True)
    ax.elemento_en = lambda x, y: menu
    ops = _con(lambda: ax.opciones_en(340, 300))
    assert [o["texto"] for o in ops] == ["Núcleo", "Mitocondria"], ops
    assert ops[1]["marco"] == (300.0, 370.0, 140.0, 30.0), ops


def prueba_ax_abre_el_menu_y_lee_las_opciones():
    menu = _menu()
    ax.elemento_en = lambda x, y: menu
    ops, llamadas = _con(lambda: (ax.opciones_en(340, 300), list(_AXFalso.llamadas)))
    assert [o["texto"] for o in ops] == ["Núcleo", "Mitocondria"], ops
    assert llamadas and llamadas[0][0] == "AXPress", llamadas


def prueba_ax_lee_el_valor_elegido():
    menu = _menu(valor="Mitocondria")
    ax.elemento_en = lambda x, y: menu
    assert _con(lambda: ax.valor_en(340, 300)) == "Mitocondria"


def prueba_ax_sin_accesibilidad_no_truena():
    ax.elemento_en = lambda x, y: None
    assert _con(lambda: ax.opciones_en(340, 300)) == []
    assert _con(lambda: ax.valor_en(340, 300)) is None


def prueba_ax_lee_opciones_desde_el_foco():
    """Chrome abre el <select> en un AXMenu aparte y el foco queda en un AXMenuItem: se sube al menu y se
    leen sus opciones (antes se rendia y el "Elige..." de Canvas se quedaba sin marcar)."""
    menu = _menu()
    abierto = _Nodo("AXMenu", {"AXChildren": [
        _Nodo("AXMenuItem", {"AXTitle": "Núcleo", "AXPosition": _Valor(K_PUNTO, 300, 330),
                              "AXSize": _Valor(K_TAM, 120, 30)}),
        _Nodo("AXMenuItem", {"AXTitle": "Mitocondria", "AXPosition": _Valor(K_PUNTO, 300, 370),
                              "AXSize": _Valor(K_TAM, 140, 30)})]})
    ax.elemento_en = lambda x, y: menu

    def leer():
        global _FOCO, _ABRE
        _FOCO = _Nodo("AXMenuItem", {"AXTitle": "Mitocondria", "AXParent": abierto})
        _ABRE = False
        return ax.opciones_en(340, 300)
    ops = _con(leer)
    assert [o["texto"] for o in ops] == ["Núcleo", "Mitocondria"], ops


def prueba_ax_lee_opciones_de_una_ventana_aparte():
    """El menu abierto es una ventana de la app con rol AXMenu (no cuelga del popup)."""
    menu = _menu()
    ax.elemento_en = lambda x, y: menu

    def leer():
        global _VENTANAS, _ABRE
        _VENTANAS = [_Nodo("AXMenu", {"AXChildren": [
            _Nodo("AXMenuItem", {"AXTitle": "Núcleo", "AXPosition": _Valor(K_PUNTO, 300, 330),
                                  "AXSize": _Valor(K_TAM, 120, 30)}),
            _Nodo("AXMenuItem", {"AXTitle": "Mitocondria", "AXPosition": _Valor(K_PUNTO, 300, 370),
                                  "AXSize": _Valor(K_TAM, 140, 30)})]})]
        _ABRE = False
        return ax.opciones_en(340, 300)
    ops = _con(leer)
    assert [o["texto"] for o in ops] == ["Núcleo", "Mitocondria"], ops


def prueba_ax_no_vuelve_a_presionar_un_menu_ya_abierto():
    """AXPress en un menu abierto lo cerraria: primero se lee; si ya tiene opciones, no se toca."""
    menu = _menu(abierto=True)
    ax.elemento_en = lambda x, y: menu
    ops, llamadas = _con(lambda: (ax.opciones_en(340, 300), list(_AXFalso.llamadas)))
    assert [o["texto"] for o in ops] == ["Núcleo", "Mitocondria"], ops
    assert llamadas == [], llamadas


def prueba_ax_leer_sin_abrir_no_presiona():
    menu = _menu()
    ax.elemento_en = lambda x, y: menu
    ops, llamadas = _con(lambda: (ax.opciones_en(340, 300, abrir=False), list(_AXFalso.llamadas)))
    assert ops == [] and llamadas == [], (ops, llamadas)


def prueba_ax_escribe_por_valor_sin_teclas():
    """En Mac, dentro de LockDown, el texto se pone con AXValue y se comprueba que quedo."""
    campo = _Nodo("AXTextField", {"AXValue": "", "AXPosition": _Valor(K_PUNTO, 200, 200),
                                   "AXSize": _Valor(K_TAM, 300, 30)})
    ax.elemento_en = lambda x, y: campo
    assert _con(lambda: ax.escribir_en(220, 215, "Mitocondria")) is True
    assert campo.attrs["AXValue"] == "Mitocondria"
