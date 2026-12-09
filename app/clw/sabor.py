"""Sabor de compilacion de NO LIMIT: "exclusive" o "general".

- "exclusive": la variante enfocada y rapida para Canvas LMS dentro de Respondus LockDown Browser. Lleva la
  ruta corta, los prompts cortos y el mecanismo de ocultamiento/discrecion de la v2.12.0 (ventana
  Read&Write / TransparentOCROverlay, fuera de capturas).
- "general": el flujo amplio de siempre (ALEKS, graficas, quizzes variados, modo preciso), SIN el mecanismo
  de ocultamiento/discrecion ni la ruta enfocada de EXCLUSIVE.

El valor se hornea al compilar: build/preparar.py escribe app/clw/sabor_horneado.py con el valor de
NL_SABOR. En el paquete final no depende de variables de entorno del usuario.
"""

import os
import sys

VALIDOS = ("exclusive", "general")
PREDETERMINADO = "general"


def _de_entorno():
    v = os.environ.get("NL_SABOR", "").strip().lower()
    return v if v in VALIDOS else ""


def _horneado():
    try:
        from . import sabor_horneado
        v = str(getattr(sabor_horneado, "SABOR", "")).strip().lower()
        return v if v in VALIDOS else ""
    except Exception:
        return ""


def _leer():
    horneado = _horneado()
    # Ya empaquetada (PyInstaller) manda lo que se horneo; en desarrollo/pruebas, NL_SABOR permite probar
    # los dos sabores sin recompilar.
    if getattr(sys, "frozen", False) and horneado:
        return horneado
    return _de_entorno() or horneado or PREDETERMINADO


SABOR = _leer()


def es_exclusive():
    return SABOR == "exclusive"


def es_general():
    return not es_exclusive()


# ---------------------------------------------------------------- el mecanismo de la v2.12.0 (solo EXCLUSIVE)

CLASE_DISFRAZ = "TransparentOCROverlay"      # la ventana que LockDown tiene en su lista (Texthelp)


def clase_ventana():
    """Clase de la ventana en Windows. En EXCLUSIVE es la que LockDown ya tiene permitida."""
    return CLASE_DISFRAZ if es_exclusive() else ""


def titulo_ventana():
    """Titulo de la ventana. El disfraz Read&Write solo va en EXCLUSIVE."""
    return "Read&Write" if es_exclusive() else "NO LIMIT"


def excluir_de_capturas():
    """True si la ventana debe salir fuera de capturas/grabaciones (WDA_EXCLUDEFROMCAPTURE, NSWindowSharingNone)."""
    return es_exclusive()


def fantasma():
    """True si la ventana pasa desapercibida (WS_EX_TOOLWINDOW, sin Dock/Cmd-Tab). Solo EXCLUSIVE."""
    return es_exclusive()
