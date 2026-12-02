"""Ventana de respuesta discreta para Mac (NSPanel de AppKit).

En Mac no existe la clase de ventana que LockDown Browser tolera en Windows. Lo mas parecido es un
NSPanel sin borde, que no activa la app, no sale en el Dock ni en Cmd-Tab, deja pasar los clics al
examen, se queda encima al entrar a pantalla completa y se excluye de las capturas con
``NSWindowSharingNone``. Ademas lleva el titulo ``Read&Write`` (Texthelp), como el disfraz de Windows.

No es indetectable: si LockDown enumera ventanas de otros procesos, aun puede verla. Por eso el
interruptor Overlay de Ajustes permite apagarla y quedarse solo con la voz.

AppKit se importa dentro de ``_crear`` para que el modulo se pueda cargar (y probar) en cualquier
sistema; fuera de Mac ``Overlay()`` simplemente queda no disponible.
"""

import logging
import sys

log = logging.getLogger("clw")

MAC = sys.platform == "darwin"

TITULO = "Read&Write"            # mismo disfraz que la ventana permitida de Windows
ANCHO_MAX = 320
ALTO_MIN = 38
ALTO_MAX = 240
PAD = 12
MARGEN = 14                      # separacion de la esquina inferior derecha
MAX_TEXTO = 280


class Overlay:
    """Panel flotante con la respuesta, con la mejor discrecion que da AppKit."""

    def __init__(self):
        self._panel = None
        self._vista = None
        self._campo = None
        self.visible = False
        self._crear()

    @property
    def disponible(self):
        return self._panel is not None

    # ---------------------------------------------------------------- creacion

    def _crear(self):
        if not MAC:
            return
        try:
            from AppKit import (NSApplication, NSBackingStoreBuffered, NSColor, NSFont, NSFloatingWindowLevel,
                                NSLineBreakByWordWrapping, NSPanel, NSTextAlignmentLeft, NSTextField, NSView,
                                NSViewHeightSizable, NSViewWidthSizable, NSWindowCollectionBehaviorCanJoinAllSpaces,
                                NSWindowCollectionBehaviorFullScreenAuxiliary,
                                NSWindowCollectionBehaviorIgnoresCycle, NSWindowCollectionBehaviorStationary,
                                NSWindowSharingNone, NSWindowStyleMaskBorderless,
                                NSWindowStyleMaskNonactivatingPanel)
            from Foundation import NSMakeRect
        except Exception as ex:
            log.info("overlay mac sin AppKit: %s", ex)
            return
        try:
            NSApplication.sharedApplication()          # asegura el proceso de ventanas de macOS
            panel = NSPanel.alloc().initWithContentRect_styleMask_backing_defer_(
                NSMakeRect(0, 0, ANCHO_MAX, ALTO_MIN),
                NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel,
                NSBackingStoreBuffered, False)
            if panel is None:
                return
            panel.setTitle_(TITULO)                    # camuflaje: se reporta como Read&Write
            panel.setLevel_(NSFloatingWindowLevel)     # encima de ventanas normales, sin robar foco
            panel.setFloatingPanel_(True)
            panel.setBecomesKeyOnlyIfNeeded_(True)
            panel.setHidesOnDeactivate_(False)
            panel.setReleasedWhenClosed_(False)
            panel.setIgnoresMouseEvents_(True)         # los clics pasan al examen
            panel.setOpaque_(False)
            panel.setAlphaValue_(0.94)
            panel.setBackgroundColor_(NSColor.clearColor())
            panel.setHasShadow_(True)
            panel.setCollectionBehavior_(NSWindowCollectionBehaviorCanJoinAllSpaces |
                                         NSWindowCollectionBehaviorStationary |
                                         NSWindowCollectionBehaviorFullScreenAuxiliary |
                                         NSWindowCollectionBehaviorIgnoresCycle)
            try:
                panel.setSharingType_(NSWindowSharingNone)   # fuera de capturas/grabaciones
            except Exception:
                pass

            vista = NSView.alloc().initWithFrame_(NSMakeRect(0, 0, ANCHO_MAX, ALTO_MIN))
            vista.setWantsLayer_(True)
            try:
                capa = vista.layer()
                if capa is not None:
                    capa.setCornerRadius_(10)
                    capa.setMasksToBounds_(True)
                    capa.setBackgroundColor_(NSColor.colorWithCalibratedWhite_alpha_(0.03, 0.86).CGColor())
            except Exception:
                pass
            panel.setContentView_(vista)

            campo = NSTextField.alloc().initWithFrame_(NSMakeRect(PAD, PAD, ANCHO_MAX - 2 * PAD, ALTO_MIN - 2 * PAD))
            campo.setEditable_(False)
            campo.setSelectable_(False)
            campo.setBezeled_(False)
            campo.setDrawsBackground_(False)
            campo.setFont_(NSFont.systemFontOfSize_(13))
            campo.setTextColor_(NSColor.whiteColor())
            campo.setAlignment_(NSTextAlignmentLeft)
            campo.setAutoresizingMask_(NSViewWidthSizable | NSViewHeightSizable)
            celda = campo.cell()
            if celda is not None:
                celda.setLineBreakMode_(NSLineBreakByWordWrapping)
                celda.setWraps_(True)
                try:
                    celda.setUsesSingleLineMode_(False)
                except Exception:
                    pass
            vista.addSubview_(campo)

            self._panel, self._vista, self._campo = panel, vista, campo
        except Exception as ex:
            log.info("overlay mac: %s", ex)
            self._panel = self._vista = self._campo = None

    # ---------------------------------------------------------------- mostrar / esconder

    def mostrar(self, texto):
        """Pone el texto y lo muestra abajo a la derecha. True si de verdad se pudo."""
        if self._panel is None:
            return False
        texto = " ".join(str(texto or "").split())[:MAX_TEXTO]
        if not texto:
            return False
        try:
            from Foundation import NSMakeRect
            self._campo.setStringValue_(texto)
            alto = self._medir()
            x, y, w, h = self._pantalla()
            x = max(x, x + w - ANCHO_MAX - MARGEN)
            y = y + MARGEN
            self._panel.setFrame_display_(NSMakeRect(x, y, ANCHO_MAX, alto), True)
            self._vista.setFrame_(NSMakeRect(0, 0, ANCHO_MAX, alto))
            self._campo.setFrame_(NSMakeRect(PAD, PAD, ANCHO_MAX - 2 * PAD, alto - 2 * PAD))
            self._panel.orderFrontRegardless()      # se ve sin activar NO LIMIT
            self.visible = True
            return True
        except Exception as ex:
            log.info("overlay mac al mostrar: %s", ex)
            return False

    def esconder(self):
        if self._panel is not None:
            try:
                self._panel.orderOut_(None)
            except Exception:
                pass
        self.visible = False

    def cerrar(self):
        if self._panel is not None:
            try:
                self._panel.orderOut_(None)
                self._panel.close()
            except Exception:
                pass
        self._panel = self._vista = self._campo = None
        self.visible = False

    # ---------------------------------------------------------------- medidas / diagnostico

    def _medir(self):
        try:
            from Foundation import NSMakeRect
            tam = self._campo.cell().cellSizeForBounds_(NSMakeRect(0, 0, ANCHO_MAX - 2 * PAD, 10000))
            alto = int(round(tam.height)) + 2 * PAD
            return max(ALTO_MIN, min(ALTO_MAX, alto))
        except Exception:
            return ALTO_MIN

    def _pantalla(self):
        try:
            from AppKit import NSScreen
            marco = NSScreen.mainScreen().visibleFrame()
            return (float(marco.origin.x), float(marco.origin.y),
                    float(marco.size.width), float(marco.size.height))
        except Exception:
            return 0.0, 0.0, 1440.0, 900.0

    def titulo(self):
        try:
            return str(self._panel.title()) if self._panel is not None else ""
        except Exception:
            return ""

    def rect(self):
        if self._panel is None:
            return None
        try:
            f = self._panel.frame()
            return float(f.origin.x), float(f.origin.y), float(f.size.width), float(f.size.height)
        except Exception:
            return None

    def visible_ahora(self):
        try:
            return bool(self._panel is not None and self._panel.isVisible())
        except Exception:
            return False


__all__ = ["Overlay", "TITULO"]
