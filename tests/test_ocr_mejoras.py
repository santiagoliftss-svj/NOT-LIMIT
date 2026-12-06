"""Pruebas de las mejoras de OCR: escala adaptativa, respaldo con Tesseract, graficas de color y
mas detalle en las preguntas con imagen. Todo con OCR de mentiras (salvo la prueba final, que usa el
OCR de verdad y se salta si no hay Tesseract)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from PIL import Image, ImageDraw  # noqa: E402

from clw import motor, rutas  # noqa: E402

_COLUMNAS = ["level", "page_num", "block_num", "par_num", "line_num", "word_num",
             "left", "top", "width", "height", "conf", "text"]


def _d(palabras, alto=10):
    """Columnas como las de Tesseract a partir de [(texto, x, y, ancho, alto), ...]."""
    d = {c: [] for c in _COLUMNAS}
    for i, (texto, x, y, w, h) in enumerate(palabras):
        for c, v in (("level", 5), ("page_num", 1), ("block_num", 0), ("par_num", 0), ("line_num", i),
                      ("word_num", 0), ("left", x), ("top", y), ("width", w), ("height", h or alto),
                      ("conf", 100.0), ("text", texto)):
            d[c].append(v)
    return d


class OCRFalso:
    """OCR nativo de mentiras: devuelve lo que se le diga y apunta cuantas veces se llamo."""

    motor = "nativo"
    rapido = True
    lado_max = 10000
    modos = (11,)

    def __init__(self, base, respaldo=None, por_tamano=None, otra=None):
        self.base, self.respaldo, self.por_tamano, self.otra = base, respaldo, por_tamano or {}, otra
        self.llamadas, self.respaldos = [], 0
        self.tesseract = type("T", (), {"disponible": respaldo is not None})()

    def datos(self, imagen, psm=11, solo=None):
        self.llamadas.append(imagen.size)
        if imagen.size in self.por_tamano:
            return self.por_tamano[imagen.size]
        if self.otra is not None and len(self.llamadas) > 1:
            return self.otra
        return self.base

    def datos_respaldo(self, imagen, psm=11, solo=None):
        self.respaldos += 1
        return self.respaldo


def _textos(cajas):
    return [c["texto"] for c in cajas]


def prueba_escala_adaptativa():
    # captura chica: 2x; captura grande o con zoom alto: 1x
    assert motor.escala_para_ocr(Image.new("RGB", (480, 480)), 1.0) == 2
    assert motor.escala_para_ocr(Image.new("RGB", (1920, 1080)), 1.0) == 1
    assert motor.escala_para_ocr(Image.new("RGB", (480, 480)), 1.5) == 1
    # no se pasa del tope del OCR nativo (por lado)
    assert motor.escala_para_ocr(Image.new("RGB", (700, 500)), 1.0, lado_max=1000) == 1
    assert motor.escala_para_ocr(Image.new("RGB", (400, 300)), 1.0, lado_max=1000) == 2


def prueba_respaldo_cuando_hay_pocas_cajas():
    img = Image.new("RGB", (500, 400), "white")
    pocas = OCRFalso(_d([("Hola", 20, 20, 60, 12)]),
                     respaldo=_d([("O A) 2x+3", 20, 100, 120, 18), ("O B) -2x+3", 20, 160, 130, 18)]))
    cajas = motor.detectar_cajas(img, 250, 200, 1.0, pocas)
    assert pocas.respaldos == 1, pocas.respaldos
    assert any("2x+3" in t for t in _textos(cajas)), _textos(cajas)
    assert any("-2x+3" in t for t in _textos(cajas)), _textos(cajas)


def prueba_no_gasta_respaldo_en_el_camino_rapido():
    img = Image.new("RGB", (500, 400), "white")
    bien = OCRFalso(_d([("Pregunta completa", 20, 10, 300, 18),
                        ("A) primera", 20, 80, 120, 18), ("B) segunda", 20, 120, 120, 18),
                        ("C) tercera", 20, 160, 120, 18), ("D) cuarta", 20, 200, 120, 18)]))
    motor.detectar_cajas(img, 250, 200, 1.0, bien)
    assert bien.respaldos == 0, bien.respaldos


def prueba_respaldo_si_los_controles_quedaron_sin_texto():
    img = Image.new("RGB", (500, 400), "white")
    lejos = OCRFalso(_d([("Una pregunta larga sin opciones leidas", 20, 10, 380, 18),
                         ("otra linea larga de texto", 20, 40, 300, 18),
                         ("y otra mas para pasar de cuatro", 20, 70, 320, 18),
                         ("una cuarta linea de relleno", 20, 100, 300, 18)]),
                     respaldo=_d([("O Opcion uno", 40, 200, 150, 18), ("O Opcion dos", 40, 260, 150, 18)]))
    controles = [{"tipo": "circulo", "caja": (20, 200, 34, 214)},
                 {"tipo": "circulo", "caja": (20, 260, 34, 274)}]
    cajas = motor.detectar_cajas(img, 250, 200, 1.0, lejos, controles)
    assert lejos.respaldos == 1, lejos.respaldos
    assert any("Opcion uno" in t for t in _textos(cajas)), _textos(cajas)


def prueba_respaldo_si_hay_opciones_de_formula_sin_etiqueta():
    """ALEKS: opciones chiquitas en cursiva; el nativo lee 3 de 4. Tiene que pedir el respaldo."""
    img = Image.new("RGB", (600, 400), "white")
    nativo = OCRFalso(_d([("Parte 1: calcular b2", 20, 10, 300, 18),
                          ("062=x2+17", 30, 80, 120, 16), ("067=a7-2", 300, 80, 110, 16),
                          ("0 62=a2-x2", 30, 130, 130, 16)]),
                       respaldo=_d([("O 62=(a-x)2+h2", 300, 130, 150, 16)]))
    cajas = motor.detectar_cajas(img, 300, 200, 1.0, nativo)
    assert nativo.respaldos == 1, nativo.respaldos
    assert any("(a-x)2+h2" in t for t in _textos(cajas)), _textos(cajas)


def prueba_segunda_pasada_si_el_texto_es_chico():
    img = Image.new("RGB", (1920, 1080), "white")   # grande: la primera va a 1x
    ocr = OCRFalso(_d([("chico", 50, 50, 30, 8)]), por_tamano={(3840, 2160): _d([("chico", 100, 100, 60, 16)])})
    motor.detectar_cajas(img, 900, 500, 1.0, ocr)
    assert (1920, 1080) in ocr.llamadas and (3840, 2160) in ocr.llamadas, ocr.llamadas


def prueba_grafica_de_color_sin_invertir_y_desplazada():
    img = Image.new("RGB", (600, 400), "white")
    d = ImageDraw.Draw(img)
    d.line((350, 300, 550, 120), fill=(0, 80, 255), width=4)     # grafica azul
    nativo = OCRFalso(_d([("pregunta", 20, 20, 100, 18)]),
                       otra=_d([("eje 5", 10, 40, 60, 16)]))
    cajas = motor.detectar_cajas(img, 300, 200, 1.0, nativo)
    # la lectura de color se recorta desde (346,116) (mas/menos 4) y se recorre a su lugar
    eje = next(c for c in cajas if "eje 5" in c["texto"])
    assert 330 <= eje["caja"][0] <= 360 and 100 <= eje["caja"][1] <= 140, eje["caja"]


def prueba_imagen_con_color_se_manda_con_mas_detalle():
    from clw import cerebro
    blanca = Image.new("RGB", (2000, 1600), "white")
    color = blanca.copy()
    ImageDraw.Draw(color).rectangle((200, 200, 1800, 1400), fill=(30, 120, 220))
    _, _, s_blanca, tam_blanca = cerebro.preparar_imagen(blanca)
    _, _, s_color, tam_color = cerebro.preparar_imagen(color)
    assert tam_color[0] >= tam_blanca[0] and s_color >= s_blanca, (tam_blanca, tam_color)


def prueba_nativo_de_verdad_encuentra_las_opciones():
    """La que motivo todo: una pregunta con opciones cortas junto a circulos, donde Windows.Media.Ocr
    se salta renglones. Con el respaldo tienen que salir las cuatro opciones con su caja."""
    from clw.ocr import OCR
    ocr = OCR()
    if not ocr.disponible or not ocr.tesseract.disponible:
        print("    (sin los dos OCR en esta maquina: se salta)")
        return
    img = Image.new("RGB", (700, 520), "white")
    d = ImageDraw.Draw(img)
    fuente = _fuente(18)
    d.text((24, 20), "Question 3: Which equation is the line?", font=_fuente(19), fill="black")
    opciones = ["A) y = 2x + 3", "B) y = -2x + 3", "C) y = 3x + 2", "D) y = 1/2 x - 3"]
    for i, op in enumerate(opciones):
        y = 90 + i * 70
        d.ellipse((24, y + 4, 40, y + 20), outline="black", width=2)
        d.text((56, y), op, font=fuente, fill="black")
    textos = _textos(motor.detectar_cajas(img, 350, 260, 1.0, ocr))
    plano = " ".join(textos).replace(" ", "").upper()
    for op in ("2X+3", "-2X+3", "3X+2", "1/2X-3"):
        assert op in plano, (op, textos)


def _fuente(tam):
    from PIL import ImageFont
    try:
        return ImageFont.truetype(rutas.asset("fuentes", "Archivo.ttf"), tam)
    except Exception:
        return ImageFont.load_default(size=tam)
