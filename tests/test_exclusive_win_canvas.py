"""Regresiones de EXCLUSIVE en Windows dentro de Respondus LockDown Browser + Canvas LMS.

Cubren el encabezado de Canvas mas tolerante (desfase vertical, espanol "n.º"/"ptje.", margen de la
franja, respaldo de pantalla y respaldo por el punto del clic via UIA), la lectura UIA cuando el
HWND no entrega la pagina, y el flujo completo con controles UIA y cajas sin cx/cy."""

import json
import os
import queue
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from PIL import Image  # noqa: E402

from clw import cerebro, config, licencia, motor, plataforma, sabor, uia  # noqa: E402
from clw.bot import Bot  # noqa: E402


def prueba_encabezado_win_exclusive_tolera_desfase_vertical_y_espanol():
    viejo_sabor, viejo_win = sabor.SABOR, plataforma.WINDOWS
    try:
        sabor.SABOR, plataforma.WINDOWS = "exclusive", True
        desfase = [{"texto": "Question 1", "caja": (100, 300, 190, 324)},
                   {"texto": "1 pts", "caja": (300, 332, 350, 356)}]
        assert uia._es_encabezado(desfase, 325, 0, 1000)
        sabor.SABOR = "general"
        assert not uia._es_encabezado(desfase, 325, 0, 1000)      # el general queda estricto como antes
        sabor.SABOR = "exclusive"
        assert uia._es_encabezado([{"texto": "Pregunta n.º 4", "caja": (100, 300, 250, 324)},
                                   {"texto": "4 ptje.", "caja": (800, 300, 860, 324)}], 310, 0, 1000)
        encabezado = [{"texto": "Pregunta 4", "caja": (100, 300, 250, 320)},
                      {"texto": "4 puntos", "caja": (800, 300, 860, 320)}]
        assert uia._es_encabezado(encabezado, 344, 0, 1000)       # margen de 24 px (antes 18)
        assert not uia._es_encabezado(encabezado, 362, 0, 1000)
    finally:
        sabor.SABOR, plataforma.WINDOWS = viejo_sabor, viejo_win


def prueba_encabezado_win_exclusive_usa_pantalla_y_respaldo_de_punto():
    viejo_sabor, viejo_win = sabor.SABOR, plataforma.WINDOWS
    viejos = (uia._uia, uia._rect_ventana, uia._pantalla_rect, uia.texto_en, uia._textos_desde_punto)
    try:
        sabor.SABOR, plataforma.WINDOWS = "exclusive", True
        lineas = [{"texto": "Question 2", "caja": (100, 300, 200, 324)},
                  {"texto": "2 pts", "caja": (900, 330, 950, 354)}]
        uia._uia = lambda: 1
        uia._pantalla_rect = lambda: (0, 0, 1920, 1080)
        uia._rect_ventana = lambda h: None
        uia.texto_en = lambda *a, **k: lineas
        assert uia.encabezado_pregunta_canvas(55, 500, 326)
        # si el arbol colgado de la ventana no trae texto, se lee desde el punto del clic
        uia._rect_ventana = lambda h: (0, 0, 1920, 1080)
        uia.texto_en = lambda *a, **k: []
        uia._textos_desde_punto = lambda punto, region: lineas
        assert uia.encabezado_pregunta_canvas(55, 500, 326)
        uia._textos_desde_punto = lambda punto, region: []
        assert not uia.encabezado_pregunta_canvas(55, 500, 326)
    finally:
        sabor.SABOR, plataforma.WINDOWS = viejo_sabor, viejo_win
        uia._uia, uia._rect_ventana, uia._pantalla_rect, uia.texto_en, uia._textos_desde_punto = viejos


def prueba_uia_pagina_usa_punto_si_falla_ventana_en_win_exclusive():
    viejo_sabor, viejo_win = sabor.SABOR, plataforma.WINDOWS
    viejos = (uia._uia, uia._ventana_pagina, uia._metodo, uia.preparar, uia._desde_punto)
    try:
        sabor.SABOR, plataforma.WINDOWS = "exclusive", True
        uia._uia = lambda: 1
        uia._ventana_pagina = lambda hwnd: 77
        uia._metodo = lambda *a, **k: (lambda *args: 1)          # ElementFromHandle falla
        uia.preparar = lambda x, y: True
        uia._desde_punto = lambda u, punto, region: [
            {"clase": "texto", "texto": "Pregunta 1", "caja": (10, 20, 100, 40)},
            {"clase": "control", "tipo": "circulo", "etiqueta": "A", "valor": "",
             "estado": "sin marcar", "caja": (10, 60, 30, 80)}]
        datos = uia.pagina(55, (0, 0, 500, 500), (50, 50))
        assert datos and datos["lineas"] and datos["controles"], datos
        sabor.SABOR = "general"
        assert uia.pagina(55, (0, 0, 500, 500), (50, 50)) is None
    finally:
        sabor.SABOR, plataforma.WINDOWS = viejo_sabor, viejo_win
        uia._uia, uia._ventana_pagina, uia._metodo, uia.preparar, uia._desde_punto = viejos


class _Acciones:
    VK_ESCAPE = 0x1B

    def __init__(self):
        self.log = []
        self.controles = [{"tipo": "circulo", "etiqueta": "a) París", "valor": "0",
                           "estado": "sin marcar", "caja": (120.0, 420.0, 150.0, 450.0)}]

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
        return [{"tipo": c["tipo"], "etiqueta": c["etiqueta"], "valor": c["valor"],
                 "estado": c["estado"],
                 "caja": (left + c["caja"][0], top + c["caja"][1],
                          left + c["caja"][2], top + c["caja"][3])}
                for c in self.controles]

    def texto_pagina(self, left, top, w, h, punto=None):
        return [{"texto": "¿Cuál es la capital de Francia?",
                 "caja": (left + 120.0, top + 160.0, left + 520.0, top + 184.0)}]

    def examen_en_lockdown(self):
        return True

    def menus_por_accesibilidad(self):
        return True


class _Cliente:
    def __init__(self):
        self.textos = []

    def preguntar(self, prov, modelo, clave, sistema, b64, mime, texto, preciso=False):
        self.textos.append(texto)
        if texto.startswith("FASE: UBICAR"):
            return json.dumps({"hay_pregunta": True, "caja": [60, 40, 900, 330],
                               "tipo": "opcion_unica"}), False
        for linea in texto.splitlines():
            if "París" in linea and linea.startswith("["):
                return json.dumps({"tipo": "opcion_unica", "ids": [int(linea[1:linea.index("]")])]}), False
        return json.dumps({"tipo": "opcion_unica", "ids": [0]}), False


class _OCR:
    disponible = True


def prueba_flujo_exclusive_win_controles_y_cajas_sin_cx_no_revienta():
    viejo_sabor, viejo_win, viejo_estado = sabor.SABOR, plataforma.WINDOWS, licencia.estado
    viejo_leer = cerebro.leer
    visto = []
    try:
        sabor.SABOR, plataforma.WINDOWS = "exclusive", True
        licencia.estado = lambda _c: licencia.Estado(True, "ok", plan="exclusive")
        d = tempfile.mkdtemp()
        os.environ["CLW_DATOS"] = d
        c = config.Config(os.path.join(d, "a.json"))
        c.poner_clave("claude", "sk-ant-x")
        c["guardar_capturas"] = False
        acc = _Acciones()
        cl = _Cliente()

        def leer_falso(im, px, py, zoom, ocr, controles=()):
            visto.append([("cx" in x and "cy" in x) for x in controles])
            return ([{"texto": "a) París", "caja": (60.0, 300.0, 240.0, 330.0)}], [])

        cerebro.leer = leer_falso
        b = Bot(c, queue.Queue(), ocr=_OCR(), cliente=cl, acciones=acc)
        img = Image.new("RGB", (1800, 1200), (250, 250, 250))
        plan, ej = b.contestar(img, 0, 0, 120, 80)
        assert plan is not None and ej is not None
        assert ej.hecho.get("clic") == 1, ej.hecho
        assert any(a[0] == "clic" for a in acc.log), acc.log
        assert visto and visto[0] and all(visto[0]), visto     # los controles UIA ya traen cx/cy
        assert len(cl.textos) == 2, cl.textos
    finally:
        cerebro.leer = viejo_leer
        sabor.SABOR, plataforma.WINDOWS, licencia.estado = viejo_sabor, viejo_win, viejo_estado
