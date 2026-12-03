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
    def AXValueGetValue(v, tipo, _):
        if tipo == K_PUNTO:
            return True, type("P", (), {"x": v.a, "y": v.b})()
        return True, type("T", (), {"width": v.a, "height": v.b})()

    @staticmethod
    def AXUIElementPerformAction(el, accion):
        _AXFalso.llamadas.append((accion, el))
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
    viejo = (ax.AX, ax.elemento_en, ax.time)
    ax.AX = _AXFalso
    ax.time = type("T", (), {"time": staticmethod(lambda: 0.0), "sleep": staticmethod(lambda s: None)})()
    try:
        return fn()
    finally:
        ax.AX, ax.elemento_en, ax.time = viejo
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
