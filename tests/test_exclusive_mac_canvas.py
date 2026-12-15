"""Regresiones de EXCLUSIVE en Mac dentro de Respondus LockDown Browser + Canvas LMS.

Cubren: estructuras mixtas (cajas OCR con cx/cy + controles AX que solo traen caja), el flujo
completo de lectura y respuesta con captura Retina reducida para OCR, la deteccion del encabezado
de Canvas en espanol e ingles con escala Retina, y la lectura tolerante cuando el OCR reducido
queda vacio. Todo se prueba sin capturas de pantalla reales (imagenes sinteticas y AX de mentiras).
"""

import json
import os
import queue
import sys
import tempfile
import types

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from PIL import Image  # noqa: E402

from clw import cerebro, config, entrada, licencia, motor, plataforma, sabor  # noqa: E402
from clw.bot import Bot, _completar_estructuras, _escalar_cajas, _lectura_pobre  # noqa: E402
from clw.mac import ax  # noqa: E402
from clw.mac import entrada as ME  # noqa: E402


class _AX:
    """AX de mentiras para encabezado_pregunta_canvas."""

    @staticmethod
    def AXUIElementCopyAttributeValue(el, nombre, _):
        if nombre == "AXWindow" and el.rol == "AXWindow":
            return 0, el
        return (0, el.attrs[nombre]) if nombre in el.attrs else (-25202, None)

    @staticmethod
    def AXUIElementSetMessagingTimeout(el, seg):
        pass

    @staticmethod
    def AXUIElementSetAttributeValue(el, nombre, valor):
        el.attrs[nombre] = valor
        return 0

    @staticmethod
    def AXValueGetValue(v, tipo, _):
        if tipo == 1:
            return True, types.SimpleNamespace(x=v.a, y=v.b)
        return True, types.SimpleNamespace(width=v.a, height=v.b)

    @staticmethod
    def AXUIElementCopyElementAtPosition(sistema, x, y, _):
        return 0, _ULTIMO_EL[0]

    @staticmethod
    def AXUIElementCreateSystemWide():
        return _N("AXSystemWide")

    @staticmethod
    def AXUIElementGetPid(el, _):
        return 0, 4242

    @staticmethod
    def AXUIElementCreateApplication(pid):
        return _N("AXApplication")

    @staticmethod
    def AXIsProcessTrusted():
        return True


class _V:
    def __init__(self, a, b):
        self.a, self.b = a, b


class _N:
    def __init__(self, rol, attrs=None):
        self.rol = rol
        self.attrs = {"AXRole": rol}
        self.attrs.update(attrs or {})

    def __getattr__(self, nombre):
        # (_attr usa AXUIElementCopyAttributeValue, no atributos directos; se deja por si acaso)
        raise AttributeError(nombre)


_ULTIMO_EL = [None]


def _texto(texto, x, y, w, h=22):
    return _N("AXStaticText", {"AXValue": texto, "AXPosition": _V(x, y), "AXSize": _V(w, h)})


def _arbol_encabezado(label, puntos, izquierda=20, y=60, ancho=1400):
    a = _texto(label, izquierda, y, 110, 24)
    b = _texto(puntos, ancho - 120, y, 90, 24)
    web = _N("AXWebArea", {"AXPosition": _V(0, 0), "AXSize": _V(ancho, 900),
                            "AXChildren": [a, b]})
    return _N("AXWindow", {"AXPosition": _V(0, 0), "AXSize": _V(ancho, 900), "AXChildren": [web]})


def prueba_escalar_cajas_mixtas_y_controles_sin_cx():
    """Estructuras reales mezcladas: OCR con cx/cy/palabras + controles AX solo con caja (o marco).
    Escalar y completar nunca deben lanzar KeyError 'cx'."""
    cajas = [{"texto": "a) Paris", "caja": (10.0, 20.0, 50.0, 40.0), "cx": 30.0, "cy": 30.0,
              "palabras": [("Paris", 20.0, 22.0, 20.0, 10.0)]}]
    controles = [{"caja": (10.0, 20.0, 30.0, 40.0), "rol": "AXRadioButton", "tipo": "circulo",
                  "etiqueta": "a) Paris", "valor": "0", "estado": "sin marcar"},
                 {"marco": (100.0, 50.0, 20.0, 20.0), "rol": "AXCheckBox", "tipo": "casilla",
                  "etiqueta": "b", "valor": "1", "estado": "marcado"}]
    mezcla = cajas + controles
    esc = _escalar_cajas(mezcla, 0.5)
    assert esc[0]["caja"] == (5.0, 10.0, 25.0, 20.0), esc[0]
    assert (esc[0]["cx"], esc[0]["cy"]) == (15.0, 15.0), esc[0]
    assert esc[0]["palabras"] == [("Paris", 10.0, 11.0, 10.0, 5.0)], esc[0]["palabras"]
    assert "cx" not in esc[1] and "cy" not in esc[1], esc[1]
    assert esc[1]["caja"] == (5.0, 10.0, 15.0, 20.0), esc[1]
    assert esc[2]["marco"] == (50.0, 25.0, 10.0, 10.0), esc[2]

    llenas = _completar_estructuras(mezcla)
    for d in llenas:
        assert "caja" in d and "cx" in d and "cy" in d, d
    assert (llenas[1]["cx"], llenas[1]["cy"]) == (20.0, 30.0), llenas[1]
    assert llenas[2]["caja"] == (100.0, 50.0, 120.0, 70.0), llenas[2]
    assert (llenas[2]["cx"], llenas[2]["cy"]) == (110.0, 60.0), llenas[2]
    # no toca la lista original
    assert "cx" not in controles[0] and "caja" not in controles[1], controles


def prueba_texto_cajas_tolera_mezcla_en_exclusive_mac():
    """cerebro.texto_cajas con una caja sin cx (formato de control AX) no debe lanzar KeyError en
    EXCLUSIVE + Mac; el sabor general conserva el acceso de siempre."""
    viejo_sabor, viejo_mac = sabor.SABOR, plataforma.MAC
    try:
        sabor.SABOR, plataforma.MAC = "exclusive", True
        cajas = [{"texto": "a) Paris", "caja": (10.0, 20.0, 50.0, 40.0)}]   # sin cx/cy
        texto = cerebro.texto_cajas(cajas, [], 1.0, (100, 100), None,
                                    [{"tipo": "circulo", "etiqueta": "a) Paris", "valor": "0",
                                      "estado": "sin marcar", "caja": (8.0, 18.0, 24.0, 34.0)}])
        assert "a) Paris" in texto and "[A0]" in texto, texto
        assert "30,30" in texto, texto     # centro derivado de la caja
        assert motor._cx(cajas[0]) == 30.0 and motor._cy(cajas[0]) == 30.0
    finally:
        sabor.SABOR, plataforma.MAC = viejo_sabor, viejo_mac


class _Acciones:
    VK_ESCAPE = 0x1B

    def __init__(self, controles):
        self.controles = controles
        self.log = []
        self.texto = [{"texto": "¿Cuál es la capital de Francia?", "caja": (120.0, 160.0, 520.0, 184.0)}]

    def tecla_abajo(self, vk):
        return False

    def clic(self, x, y):
        self.log.append(("clic", x, y))

    def seleccionar_todo(self):
        pass

    def escribir(self, texto, cancelar=None):
        self.log.append(("escribe", texto))
        return True

    def preparar_accesibilidad(self, x, y):
        return True

    def controles_en(self, left, top, w, h, punto=None):
        # controles con la forma real de la accesibilidad de macOS: solo 'caja', sin cx/cy
        return [{"rol": "AXRadioButton", "tipo": "circulo", "etiqueta": c["etiqueta"],
                 "valor": "0", "estado": "sin marcar",
                 "caja": (left + c["caja"][0], top + c["caja"][1],
                          left + c["caja"][2], top + c["caja"][3])}
                for c in self.controles]

    def texto_pagina(self, left, top, w, h, punto=None):
        return [{"texto": l["texto"], "caja": (left + l["caja"][0], top + l["caja"][1],
                                               left + l["caja"][2], top + l["caja"][3])}
                for l in self.texto]

    def examen_en_lockdown(self):
        return True

    def menus_por_accesibilidad(self):
        return True


class _OCR:
    """OCR nativo falso: devuelve TSV con el texto de la pregunta y dos opciones, en la imagen que recibe."""

    disponible = True
    motor = "nativo"
    es_mac = True
    rapido = True
    lado_max = 10000
    modos = (11,)

    def datos(self, imagen, psm=11, solo=None):
        W, H = imagen.size
        textos = ["Pregunta 1  1 pts", "¿Cuál es la capital de Francia?", "a) París", "b) Madrid"]
        lefts = [int(W * 0.06), int(W * 0.06), int(W * 0.08), int(W * 0.08)]
        tops = [int(H * 0.04), int(H * 0.14), int(H * 0.45), int(H * 0.62)]
        widths = [int(W * 0.20), int(W * 0.34), int(W * 0.16), int(W * 0.16)]
        heights = [int(H * 0.04)] * 4
        return {"text": textos, "conf": [92] * 4, "block_num": [1] * 4, "par_num": [1] * 4,
                "line_num": [0, 1, 2, 3], "left": lefts, "top": tops,
                "width": widths, "height": heights}

    def datos_respaldo(self, imagen, psm=11, solo=None):
        return self.datos(imagen, psm)


class _Cliente:
    def __init__(self):
        self.textos = []

    def preguntar(self, prov, modelo, clave, sistema, b64, mime, texto, preciso=False):
        self.textos.append(texto)
        if texto.startswith("FASE: UBICAR"):
            return json.dumps({"hay_pregunta": True, "caja": [50, 40, 1750, 1000],
                               "tipo": "opcion_unica"}), False
        for linea in texto.splitlines():
            if "París" in linea and linea.startswith("["):
                return json.dumps({"tipo": "opcion_unica", "ids": [int(linea[1:linea.index("]")])]}), False
        return json.dumps({"tipo": "opcion_unica", "ids": [2]}), False


def _bot_mac_exclusive(acciones, cliente, ocr):
    d = tempfile.mkdtemp()
    os.environ["CLW_DATOS"] = d
    c = config.Config(os.path.join(d, "a.json"))
    c.poner_clave("claude", "sk-ant-x")
    c["guardar_capturas"] = False
    return Bot(c, queue.Queue(), ocr=ocr, cliente=cliente, acciones=acciones)


def prueba_flujo_completo_exclusive_mac_con_controles_ax_sin_cx():
    """Clic sostenido -> captura Retina grande -> OCR reducido -> controles AX -> IA -> clic.
    Debe leer y contestar sin KeyError 'cx' (estructuras mezcladas OCR/AX)."""
    viejo_sabor, viejo_mac, viejo_estado = sabor.SABOR, plataforma.MAC, licencia.estado
    try:
        sabor.SABOR, plataforma.MAC = "exclusive", True
        licencia.estado = lambda _c: licencia.Estado(True, "ok", plan="exclusive")
        controles = [{"etiqueta": "a) París", "caja": (100.0, 420.0, 130.0, 450.0)},
                     {"etiqueta": "b) Madrid", "caja": (100.0, 590.0, 130.0, 620.0)}]
        acc = _Acciones(controles)
        cl = _Cliente()
        b = _bot_mac_exclusive(acc, cl, _OCR())
        img = Image.new("RGB", (1800, 1200), (250, 250, 250))
        plan, ej = b.contestar(img, 0, 0, 120, 80)
        assert plan is not None and ej is not None
        assert ej.hecho.get("clic") == 1, ej.hecho
        assert any(a[0] == "clic" for a in acc.log), acc.log
        assert len(cl.textos) == 2, cl.textos
        assert "TEXTO REAL DE LA PANTALLA" in cl.textos[1], cl.textos[1][:300]
        _, x, y = next(a for a in acc.log if a[0] == "clic")
        assert 50 <= x <= 1750 and 40 <= y <= 1000, (x, y)
    finally:
        sabor.SABOR, plataforma.MAC, licencia.estado = viejo_sabor, viejo_mac, viejo_estado


def prueba_lectura_pobre_relee_resolucion_real():
    """Si la copia reducida del OCR no deja texto, EXCLUSIVE Mac relee la region a resolucion real."""
    viejo_sabor, viejo_mac, viejo_estado = sabor.SABOR, plataforma.MAC, licencia.estado
    viejo_leer = cerebro.leer
    llamadas = []
    try:
        sabor.SABOR, plataforma.MAC = "exclusive", True
        licencia.estado = lambda _c: licencia.Estado(True, "ok", plan="exclusive")

        def leer_falso(im, px, py, zoom, ocr, controles=()):
            llamadas.append((im.size, len(controles)))
            if im.size[0] <= 1600:
                return [], []                         # copia reducida sin lectura util
            return ([{"texto": "a) París", "caja": (60.0, 300.0, 240.0, 330.0),
                      "cx": 150.0, "cy": 315.0, "palabras": [("París", 90.0, 302.0, 60.0, 24.0)]}], [])

        cerebro.leer = leer_falso
        acc = _Acciones([{"etiqueta": "a) París", "caja": (100.0, 420.0, 130.0, 450.0)}])
        cl = _Cliente()
        b = _bot_mac_exclusive(acc, cl, _OCR())
        img = Image.new("RGB", (1800, 1200), (250, 250, 250))
        plan, ej = b.contestar(img, 0, 0, 120, 80)
        assert len(llamadas) == 2, llamadas           # copia reducida y reintento a resolucion real
        assert llamadas[0][0][0] <= 1600, llamadas
        assert llamadas[1][0][0] > 1600, llamadas
        assert plan is not None and ej is not None
        assert _lectura_pobre([], []) and not _lectura_pobre([{"texto": "Pregunta completa"}], [])
    finally:
        cerebro.leer = viejo_leer
        sabor.SABOR, plataforma.MAC, licencia.estado = viejo_sabor, viejo_mac, viejo_estado


def prueba_encabezado_canvas_mac_es_en_y_retina():
    """El encabezado gris de Canvas se reconoce en espanol e ingles y con pixeles Retina (escala 2x),
    y solo dispara dentro de la franja del encabezado."""
    viejo = (ax.AX, ax.elemento_en, ax.preparar, ME._escala, ME.examen_en_lockdown, sabor.SABOR)
    try:
        sabor.SABOR = "exclusive"
        ax.AX = _AX
        ax.preparar = lambda *a: True
        ME._escala = 2.0
        ME.examen_en_lockdown = lambda: True
        for label, puntos in (("Question 1", "1 pts"), ("Pregunta 1", "1 punto"),
                              ("Pregunta n.º 1", "1 ptos"), ("QUESTION 2", "2 POINTS")):
            raiz = _arbol_encabezado(label, puntos, y=60)
            _ULTIMO_EL[0] = raiz.attrs["AXChildren"][0]
            ax.elemento_en = lambda x, y: raiz
            # el clic en puntos cae en la franja (y=72 pt -> 144 px con Retina 2x)
            assert ME.encabezado_pregunta_canvas(400 * 2, 72 * 2), (label, puntos)
            # y=260 pt queda lejos del encabezado
            assert not ME.encabezado_pregunta_canvas(400 * 2, 260 * 2), (label, puntos)
    finally:
        (ax.AX, ax.elemento_en, ax.preparar, ME._escala, ME.examen_en_lockdown, sabor.SABOR) = viejo


def prueba_controles_en_salta_control_malformado_sin_perder_los_demas():
    """Un control AX sin marco/caja no debe tirar toda la lista de controles de la pregunta."""
    viejo = (ax.controles, ME._escala)
    try:
        ME._escala = 2.0
        ax.controles = lambda zona, punto=None: [
            {"rol": "AXRadioButton", "tipo": "circulo", "etiqueta": "a", "valor": "0",
             "marco": (10.0, 20.0, 8.0, 8.0)},
            {"rol": "AXCheckBox", "tipo": "casilla", "etiqueta": "roto", "valor": "0"},
        ]
        out = ME.controles_en(0, 0, 400, 300, (50, 50))
        assert len(out) == 1 and out[0]["etiqueta"] == "a", out
        assert out[0]["caja"] == (20.0, 40.0, 36.0, 56.0), out
        assert "marco" not in out[0], out
    finally:
        ax.controles, ME._escala = viejo
