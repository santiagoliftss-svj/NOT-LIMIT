"""La ventana que LockDown Browser ignora (clase TransparentOCROverlay) y la salida en voz alta.

No abre ningun navegador ni toma capturas: solo crea la ventana, pregunta su clase y su tamano,
y la cierra. En Mac/Linux se salta (la ventana es de Windows)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw import overlay  # noqa: E402


def prueba_overlay_clase_permitida():
    if sys.platform != "win32":
        return
    o = overlay.Overlay()
    if not o.disponible:              # sesion sin escritorio (algun runner): no es una falla
        return
    try:
        assert o.mostrar("Respuesta: B) Quito") is True
        assert o.visible and o.visible_ahora()
        assert o.clase() in (overlay.CLASE, "#32770"), o.clase()
        r = o.rect()
        assert r is not None and r[2] - r[0] >= 120 and r[3] - r[1] >= 30, r
        o.esconder()
        assert not o.visible_ahora()
    finally:
        o.cerrar()
    assert not o.disponible


def prueba_overlay_texto_largo_cabe():
    if sys.platform != "win32":
        return
    o = overlay.Overlay()
    if not o.disponible:
        return
    try:
        assert o.mostrar("x " * 400)
        r = o.rect()
        assert r[2] - r[0] == overlay.ANCHO_MAX, r
        assert r[3] - r[1] >= overlay.ALTO_MIN, r
    finally:
        o.cerrar()


def prueba_voz_no_truena():
    """Solo comprueba que se puede encolar y detener; no exige tarjeta de sonido."""
    from clw import voz
    v = voz.Voz()
    v.decir("prueba")
    v.decir("")
    v.detener()
