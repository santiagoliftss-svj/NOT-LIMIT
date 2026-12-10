"""LockDown Browser protege su ventana: las capturas salen negras. La accesibilidad (UIA) si entrega el
texto; con eso el motor arma una imagen. Estas pruebas no necesitan Windows ni el navegador: solo la logica
de juntar renglones y de dibujar la pagina."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw import motor, uia  # noqa: E402
from clw.mac import ax  # noqa: E402


def prueba_encabezado_de_canvas_reconoce_la_franja():
    """Solo la franja del encabezado de Canvas (Question/Pregunta N y sus pts) vale para disparar."""
    encabezado = [{"texto": "Question 3", "caja": (100, 300, 180, 320)},
                  {"texto": "2 pts", "caja": (800, 300, 850, 320)}]
    assert uia._es_encabezado(encabezado, 310, 0, 1000)
    assert not uia._es_encabezado(encabezado, 360, 0, 1000)          # fuera de la franja
    # una barra lateral que solo dice "Question 3" (sin puntos) no es el encabezado
    assert not uia._es_encabezado([encabezado[0]], 310, 0, 1000)
    # en español
    assert uia._es_encabezado([{"texto": "Pregunta 4", "caja": (100, 300, 250, 320)},
                                {"texto": "4 puntos", "caja": (900, 300, 980, 320)}], 312, 0, 1000)
    # New Quizzes: solo los puntos, a la derecha
    assert uia._es_encabezado([{"texto": "1 pt", "caja": (900, 300, 960, 320)}], 310, 0, 1000)
    assert not uia._es_encabezado([{"texto": "10 puntos", "caja": (10, 300, 90, 320)}], 310, 0, 1000)
    # Mac: la misma regla por accesibilidad
    assert ax._es_encabezado(encabezado, 310, 0, 1000)
    assert not ax._es_encabezado(encabezado, 370, 0, 1000)
    assert ax._es_encabezado([{"texto": "1 pt", "caja": (900, 300, 960, 320)}], 310, 0, 1000)
    assert not ax._es_encabezado([{"texto": "10 puntos", "caja": (10, 300, 90, 320)}], 310, 0, 1000)


def prueba_agrupar_renglones():
    """Los pedacitos de una misma linea se juntan; dos columnas y dos renglones no."""
    elementos = [
        {"texto": "¿Cuál es", "caja": (600, 300, 700, 320)},
        {"texto": "la capital?", "caja": (702, 300, 820, 320)},
        {"texto": "Ayuda", "caja": (50, 300, 120, 320)},          # otra columna, mismo renglon
        {"texto": "a) Lima", "caja": (600, 340, 700, 360)},
        {"texto": "b) Quito", "caja": (600, 380, 700, 400)},
    ]
    lineas = uia._agrupar(elementos)
    textos = [l["texto"] for l in lineas]
    assert "¿Cuál es la capital?" in textos, textos
    assert "Ayuda" in textos, textos
    assert "a) Lima" in textos and "b) Quito" in textos, textos
    assert all("Ayuda" not in t or "capital" not in t for t in textos), textos


def prueba_agrupar_quita_duplicados():
    """Chromium a veces entrega el mismo texto dos veces (Texto dentro de Texto)."""
    elementos = [
        {"texto": "Misma opción", "caja": (100, 200, 250, 220)},
        {"texto": "Misma opción", "caja": (100, 200, 250, 220)},
    ]
    lineas = uia._agrupar(elementos)
    assert len(lineas) == 1 and lineas[0]["texto"] == "Misma opción", lineas


def prueba_envolver_texto():
    """Un parrafo largo se parte en renglones que caben en el ancho."""
    from PIL import Image, ImageDraw

    dib = ImageDraw.Draw(Image.new("RGB", (400, 200), "white"))
    fuente = motor._fuente_pagina(14)
    renglones = motor._envolver(dib, "palabra " * 40, fuente, 220)
    assert len(renglones) > 1, renglones
    assert all(dib.textlength(r, font=fuente) <= 220 for r in renglones), renglones


def prueba_texto_de_la_pagina_para_la_ia():
    """El texto real de la pagina (con sus coordenadas escaladas) llega en el mensaje a la IA."""
    from clw.bot import Bot

    class Acciones:
        def texto_pagina(self, left, top, w, h, punto):
            return [{"texto": "¿Cuánto es 2+2?", "caja": (10, 20, 200, 40)},
                    {"texto": "a) 4", "caja": (10, 60, 100, 80)}]

    class Falso:
        acciones = Acciones()

    clase = type("B", (), {"_texto_pagina": Bot._texto_pagina})
    b = clase()
    b.acciones = Acciones()
    texto = b._texto_pagina(0, 0, (0, 0, 300, 200), (50, 50), 1.5)
    assert "TEXTO REAL DE LA PANTALLA" in texto, texto
    assert "(157,45) ¿Cuánto es 2+2?" in texto, texto
    assert "(82,105) a) 4" in texto, texto


def prueba_dibujar_pagina():
    """La imagen reconstruida conserva tamano, texto, controles y el circulo rojo del puntero."""
    datos = {
        "lineas": [{"texto": "Pregunta de prueba", "caja": (20, 20, 300, 42)}],
        "controles": [{"tipo": "circulo", "etiqueta": "Sí", "valor": "", "caja": (20, 60, 40, 80)},
                       {"tipo": "campo", "etiqueta": "", "valor": "", "caja": (20, 100, 300, 130)}],
        "imagenes": [{"etiqueta": "grafica", "caja": (20, 150, 180, 240)}],
    }
    im = motor._dibujar_pagina(datos, 0, 0, 400, 300, 200, 100)
    assert im.size == (400, 300) and im.mode == "RGB"
    # el puntero rojo esta donde se le dijo
    r, g, b = im.getpixel((214, 100))
    assert r > 180 and g < 80 and b < 80, (r, g, b)
    # hay tinta oscura donde va el texto
    zona = im.crop((18, 18, 310, 48)).convert("L")
    assert zona.getextrema()[0] < 90, zona.getextrema()
    # el campo y la imagen se dibujaron (no todo quedo blanco)
    assert im.crop((20, 100, 300, 130)).convert("L").getextrema()[0] < 240
    assert im.crop((20, 150, 180, 240)).convert("L").getextrema()[0] < 245


def prueba_valor_del_campo_en_la_imagen():
    """Lo que ya tiene escrito el campo (el valor real de la accesibilidad) tambien se dibuja: asi la revision
    ve lo que quedo y se detecta si el texto cayo en la casilla."""
    datos = {"lineas": [], "imagenes": [],
             "controles": [{"tipo": "campo", "etiqueta": "", "valor": "26.93", "caja": (20, 100, 300, 140)}]}
    im = motor._dibujar_pagina(datos, 0, 0, 400, 200, 0, 0, marcar=False)
    dentro = im.crop((22, 102, 298, 138)).convert("L")
    assert dentro.getextrema()[0] < 90, dentro.getextrema()


def prueba_escribe_por_accesibilidad_en_lockdown():
    """Dentro de LockDown se escribe por el patron de valor (sin teclas) y se cuenta como escrito."""
    from clw import cerebro

    class Acciones:
        VK_ESCAPE = 0x1B
        vistos = []

        def __init__(self):
            self.escritos = []

        def examen_en_lockdown(self):
            return True

        def escribir_en(self, x, y, texto):
            self.escritos.append((x, y, texto))
            return True

        def escribir(self, texto, cancelar=None):
            raise AssertionError("no debio escribir con teclas")

        def tecla_abajo(self, vk):
            return False

        def clic(self, x, y, lento=False):
            pass

    a = Acciones()
    ej = cerebro.Ejecutor(a, 100, 200, (10, 20, 400, 300), foto=lambda: None)
    ej._que_hay = lambda X, Y: {"campo": True, "enlace": False, "rol": "campo", "caja": (0, 0, 10, 10)}
    ej._foco_en = lambda caja, punto: True
    paso = {"hacer": "escribir", "texto": "26.93", "p": (50, 60), "caja": (40, 50, 200, 80),
            "seguro_campo": True}
    ej._escribir(paso, None)
    assert a.escritos and a.escritos[0][2] == "26.93", a.escritos
    # pantalla(): left + region[0] + x, top + region[1] + y
    assert a.escritos[0][:2] == (160, 280), a.escritos
    assert ej.hecho["escribir"] == 1 and ej.escritos == ["26.93"], ej.hecho
