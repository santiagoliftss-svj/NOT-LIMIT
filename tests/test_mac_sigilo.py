"""Sigilo y overlay discretos de Mac, sin depender de una Mac: misma política que Windows, NSPanel
de AppKit (probado con un AppKit de mentiras) y el panel real cuando corre en macOS."""

import os
import sys
import types

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw.mac import overlay, sigilo  # noqa: E402


def prueba_sigilo_mac_misma_politica_que_windows():
    hechos = []
    visible = {"v": True}

    def mostrar(t):
        hechos.append(("mostrar", t))
        return visible["v"]

    def decir(t):
        hechos.append(("decir", t))

    def esconder():
        hechos.append(("esconder",))

    c = {"overlay": True, "voz": False}

    # dentro de LockDown con Overlay: dibuja y habla (doble canal, igual que Windows)
    assert sigilo.decidir(c, "Respuesta: B", True, mostrar, decir, esconder) == "overlay"
    assert hechos == [("mostrar", "Respuesta: B"), ("decir", "Respuesta: B")]

    # Overlay apagado en caliente: esconde y solo se oye
    hechos.clear()
    c["overlay"] = False
    assert sigilo.decidir(c, "Respuesta: C", True, mostrar, decir, esconder) == "voz"
    assert hechos == [("esconder",), ("decir", "Respuesta: C")]

    # Overlay prendido pero sin panel disponible: voz de respaldo
    hechos.clear()
    c["overlay"] = True
    visible["v"] = False
    assert sigilo.decidir(c, "Respuesta: D", True, mostrar, decir, esconder) == "voz"
    assert hechos == [("mostrar", "Respuesta: D"), ("decir", "Respuesta: D")]

    # el aviso de encendido no dibuja ni habla
    hechos.clear()
    assert sigilo.decidir(c, "Activo. Mantén presionado", True, mostrar, decir, esconder) == "nada"
    assert hechos == []

    # fuera de LockDown: ventanita siempre; voz solo si el interruptor está prendido
    hechos.clear()
    visible["v"] = True
    assert sigilo.decidir(c, "Respuesta: E", False, mostrar, decir, esconder) == "overlay"
    assert hechos == [("mostrar", "Respuesta: E")]
    hechos.clear()
    c["voz"] = True
    assert sigilo.decidir(c, "Respuesta: F", False, mostrar, decir, esconder) == "overlay"
    assert hechos == [("mostrar", "Respuesta: F"), ("decir", "Respuesta: F")]
    hechos.clear()
    visible["v"] = False
    c["voz"] = False
    assert sigilo.decidir(c, "Respuesta: G", False, mostrar, decir, esconder) == "nada"
    assert hechos == [("mostrar", "Respuesta: G")]


def prueba_overlay_mac_no_truena():
    """En Mac real prueba el NSPanel; en otros sistemas solo que quede no disponible."""
    o = overlay.Overlay()
    try:
        if not o.disponible:            # runner sin sesión de ventanas: no es una falla
            return
        assert o.titulo() == overlay.TITULO
        assert o.mostrar("Respuesta: B) Quito") is True
        assert o.visible and o.visible_ahora()
        r = o.rect()
        assert r is not None and r[2] >= 120 and r[3] >= 30, r
        o.esconder()
        assert not o.visible_ahora()
    finally:
        o.cerrar()
    assert not o.disponible


# ---------------------------------------------------------------- AppKit de mentiras

class _Nodo:
    def __init__(self):
        object.__setattr__(self, "llamadas", [])

    def __getattr__(self, nombre):
        if nombre.startswith("__"):
            raise AttributeError(nombre)

        def metodo(*a, **k):
            self.llamadas.append((nombre,) + a)
            return self
        return metodo


class _Rect:
    def __init__(self, x, y, w, h):
        self.origin = types.SimpleNamespace(x=x, y=y)
        self.size = types.SimpleNamespace(width=w, height=h)


class _Tam:
    def __init__(self, alto):
        self.height = alto


class _Celda(_Nodo):
    def cellSizeForBounds_(self, r):
        self.llamadas.append(("cellSizeForBounds_", r))
        return _Tam(64)


class _Capa(_Nodo):
    pass


class _Vista(_Nodo):
    def __init__(self):
        super().__init__()
        object.__setattr__(self, "_capa", _Capa())

    def layer(self):
        return self._capa


class _Campo(_Nodo):
    def __init__(self):
        super().__init__()
        object.__setattr__(self, "valor", "")
        object.__setattr__(self, "_celda", _Celda())
        object.__setattr__(self, "marco", None)

    def setStringValue_(self, t):
        object.__setattr__(self, "valor", t)
        self.llamadas.append(("setStringValue_", t))

    def setFrame_(self, r):
        object.__setattr__(self, "marco", r)
        self.llamadas.append(("setFrame_", r))

    def cell(self):
        return self._celda


class _Panel(_Nodo):
    def __init__(self):
        super().__init__()
        object.__setattr__(self, "_titulo", "")
        object.__setattr__(self, "_visible", False)
        object.__setattr__(self, "marco", _Rect(0, 0, 0, 0))

    def setTitle_(self, t):
        object.__setattr__(self, "_titulo", t)
        self.llamadas.append(("setTitle_", t))

    def title(self):
        return self._titulo

    def setFrame_display_(self, r, d):
        object.__setattr__(self, "marco", r)
        self.llamadas.append(("setFrame_display_", r, d))

    def frame(self):
        return self.marco

    def orderFrontRegardless(self):
        object.__setattr__(self, "_visible", True)
        self.llamadas.append(("orderFrontRegardless",))

    def orderOut_(self, x):
        object.__setattr__(self, "_visible", False)
        self.llamadas.append(("orderOut_", x))

    def close(self):
        self.llamadas.append(("close",))

    def isVisible(self):
        return self._visible


class _Fabrica:
    def __init__(self, creador):
        self.creador = creador

    def alloc(self):
        return self

    def __getattr__(self, nombre):
        if nombre.startswith("init"):
            return lambda *a, **k: self.creador()
        raise AttributeError(nombre)


class _Color:
    def CGColor(self):
        return "cgcolor"


def prueba_overlay_mac_con_appkit_de_mentiras():
    """Prueba el camino de AppKit del overlay sin Mac: posición, camuflaje y esconder/cerrar."""
    appkit = types.ModuleType("AppKit")
    for nombre, valor in {
        "NSApplication": types.SimpleNamespace(sharedApplication=lambda: object()),
        "NSPanel": _Fabrica(_Panel),
        "NSView": _Fabrica(_Vista),
        "NSTextField": _Fabrica(_Campo),
        "NSColor": types.SimpleNamespace(whiteColor=lambda: _Color(), clearColor=lambda: _Color(),
                                         colorWithCalibratedWhite_alpha_=lambda *a: _Color()),
        "NSFont": types.SimpleNamespace(systemFontOfSize_=lambda tam: object()),
        "NSScreen": types.SimpleNamespace(mainScreen=lambda: types.SimpleNamespace(
            visibleFrame=lambda: _Rect(0, 0, 1440, 900))),
        "NSBackingStoreBuffered": 2, "NSFloatingWindowLevel": 3, "NSLineBreakByWordWrapping": 0,
        "NSTextAlignmentLeft": 0, "NSViewHeightSizable": 16, "NSViewWidthSizable": 2,
        "NSWindowCollectionBehaviorCanJoinAllSpaces": 1, "NSWindowCollectionBehaviorStationary": 16,
        "NSWindowCollectionBehaviorFullScreenAuxiliary": 256, "NSWindowCollectionBehaviorIgnoresCycle": 64,
        "NSWindowSharingNone": 0, "NSWindowStyleMaskBorderless": 0, "NSWindowStyleMaskNonactivatingPanel": 128,
    }.items():
        setattr(appkit, nombre, valor)
    foundation = types.ModuleType("Foundation")
    foundation.NSMakeRect = _Rect
    viejos = {k: sys.modules.get(k) for k in ("AppKit", "Foundation")}
    viejo_mac = overlay.MAC
    sys.modules["AppKit"], sys.modules["Foundation"] = appkit, foundation
    overlay.MAC = True
    try:
        o = overlay.Overlay()
        assert o.disponible
        assert o.titulo() == overlay.TITULO == "Read&Write"
        texto = "x " * 400
        assert o.mostrar(texto) is True
        assert o.visible and o.visible_ahora()
        assert o._campo.valor == " ".join(texto.split())[:overlay.MAX_TEXTO]
        r = o.rect()
        assert r[2] == overlay.ANCHO_MAX and overlay.ALTO_MIN <= r[3] <= overlay.ALTO_MAX, r
        assert r[0] + r[2] <= 1440 and r[1] >= 0, r       # abajo a la derecha, dentro de la pantalla
        puesta = [c[0] for c in o._panel.llamadas]
        for camuflaje in ("setIgnoresMouseEvents_", "setSharingType_", "setHidesOnDeactivate_",
                           "setCollectionBehavior_", "setTitle_"):
            assert camuflaje in puesta, camuflaje
        assert ("setLevel_", 3) in o._panel.llamadas
        o.esconder()
        assert not o.visible and not o.visible_ahora()
        o.cerrar()
        assert not o.disponible and o.rect() is None
    finally:
        overlay.MAC = viejo_mac
        for k, v in viejos.items():
            if v is None:
                sys.modules.pop(k, None)
            else:
                sys.modules[k] = v
