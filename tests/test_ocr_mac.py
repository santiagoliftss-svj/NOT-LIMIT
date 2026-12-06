"""Pruebas del OCR nativo de Mac (Vision): mismo formato TSV que Windows/Tesseract.

Con un Vision de mentiras corren en cualquier sistema; al final, en una Mac de verdad, se comprueba
que Vision existe y lee una pantalla de muestra. Si no hay Vision, se salta.
"""

import os
import sys
import types
import unicodedata

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw.mac import ax  # noqa: E402

_COLUMNAS = {"level", "page_num", "block_num", "par_num", "line_num", "word_num",
             "left", "top", "width", "height", "conf", "text"}


class _Rect:
    def __init__(self, x, y, w, h):
        self.origin, self.size = types.SimpleNamespace(x=x, y=y), types.SimpleNamespace(width=w, height=h)


class _Caja:
    """Lo que devuelve boundingBoxForRange: una observacion con su rectangulo."""

    def __init__(self, rect):
        self.rect = rect

    def boundingBox(self):
        return self.rect


class _Candidato:
    def __init__(self, texto, falla=False):
        self.texto, self.falla = texto, falla

    def string(self):
        return self.texto

    def confidence(self):
        return 0.98

    def boundingBoxForRange_error_(self, rango, error):
        if self.falla:
            raise RuntimeError("sin caja por palabra")
        inicio, largo = rango
        return (_Caja(_Rect(inicio / 100.0, 0.8, largo / 100.0, 0.1)), None)


class _Observacion:
    def __init__(self, texto, falla=False):
        self.cand = _Candidato(texto, falla)

    def topCandidates_(self, cuantos):
        return [self.cand]

    def boundingBox(self):
        return _Rect(0.1, 0.8, len(self.cand.texto) / 100.0, 0.1)


class _Peticion:
    def __init__(self, observaciones):
        self.observaciones = observaciones
        self.idiomas = None

    def setRecognitionLevel_(self, nivel):
        self.nivel = nivel

    def setUsesLanguageCorrection_(self, si):
        self.correccion = si

    def setRecognitionLanguages_(self, idiomas):
        self.idiomas = list(idiomas)

    def results(self):
        return self.observaciones

    def supportedRecognitionLanguagesAndReturnError_(self, error):
        return (["es-MX", "es-ES", "en-US"], None)


class _Manejador:
    def __init__(self):
        self.peticiones = None

    def initWithCGImage_options_(self, cg, opciones):
        return self

    def performRequests_error_(self, peticiones, error):
        self.peticiones = peticiones
        return (True, None)


def _modulos_falsos(observaciones):
    vision = types.SimpleNamespace()
    vision.VNRecognizeTextRequest = types.SimpleNamespace(
        alloc=lambda: types.SimpleNamespace(init=lambda: _Peticion(observaciones)))
    vision.VNImageRequestHandler = types.SimpleNamespace(alloc=lambda: _Manejador())
    quartz = types.SimpleNamespace(
        CGImageSourceCreateWithData=lambda datos, opciones: object(),
        CGImageSourceCreateImageAtIndex=lambda fuente, i, opciones: object())
    foundation = types.SimpleNamespace(
        NSData=types.SimpleNamespace(dataWithBytes_length_=lambda datos, n: datos),
        NSMakeRange=lambda inicio, largo: (inicio, largo))
    return {"Vision": vision, "Quartz": quartz, "Foundation": foundation}


class con_vision_falsa:
    def __init__(self, observaciones):
        self.modulos = _modulos_falsos(observaciones)
        self.viejos = {}

    def __enter__(self):
        for nombre, modulo in self.modulos.items():
            self.viejos[nombre] = sys.modules.get(nombre)
            sys.modules[nombre] = modulo
        return self

    def __exit__(self, *exc):
        for nombre, viejo in self.viejos.items():
            if viejo is None:
                sys.modules.pop(nombre, None)
            else:
                sys.modules[nombre] = viejo


def _ocr(observaciones):
    from clw.ocr_mac import OCRVision
    with con_vision_falsa(observaciones):
        return OCRVision("spa")


def prueba_vision_devuelve_palabras_con_caja():
    o = _ocr([_Observacion("París es la capital")])
    from PIL import Image
    d = o.datos(Image.new("RGB", (1000, 500), "white"))
    assert set(d) == _COLUMNAS, sorted(d)
    assert all(len(v) == len(d["text"]) for v in d.values())
    assert "París" in d["text"] and "capital" in d["text"], d["text"]
    i = d["text"].index("París")
    assert d["left"][i] == 0 and d["top"][i] == 50, (d["left"][i], d["top"][i])
    assert d["width"][i] == 50 and d["height"][i] == 50, (d["width"][i], d["height"][i])
    assert d["conf"][i] >= 90


def prueba_vision_solo_numeros():
    o = _ocr([_Observacion("12 x 34")])
    from PIL import Image
    d = o.datos(Image.new("RGB", (1000, 500), "white"), solo="-0123456789")
    texto = "".join(d["text"])
    assert texto == "1234", texto
    assert not any(ch.isalpha() for ch in texto)


def prueba_vision_sin_caja_por_palabra_usa_el_renglon():
    o = _ocr([_Observacion("una linea entera", falla=True)])
    from PIL import Image
    d = o.datos(Image.new("RGB", (1000, 500), "white"))
    assert " ".join(d["text"]) == "una linea entera", d["text"]
    assert all(v > 0 for v in d["width"])


def prueba_vision_idiomas():
    o = _ocr([])
    assert o.disponible
    assert "spa" in o.idiomas() and "eng" in o.idiomas(), o.idiomas()
    assert o.idioma_usable() == "spa"
    assert o._tags_para("spa") == ["es-MX"], o._tags_para("spa")


def prueba_fachada_usa_vision_en_mac():
    from clw import plataforma
    from clw.ocr import OCR
    viejo = (plataforma.MAC, plataforma.WINDOWS)
    elegido = os.environ.pop("CLW_OCR", None)
    plataforma.MAC, plataforma.WINDOWS = True, False
    try:
        with con_vision_falsa([_Observacion("hola mundo")]):
            o = OCR("spa")
            assert o.motor == "nativo", o.motor
            assert o.rapido and o.lado_max == 10000, (o.rapido, o.lado_max)
            assert o.modos == (11,), o.modos
    finally:
        plataforma.MAC, plataforma.WINDOWS = viejo
        if elegido is not None:
            os.environ["CLW_OCR"] = elegido


def prueba_vision_disponible_en_mac():
    """En una Mac de verdad, Vision tiene que estar (si falta pyobjc-framework-Vision, la app queda
    con Tesseract, pero las pruebas de Mac lo avisan)."""
    if sys.platform != "darwin":
        print("    (en esta maquina no hay Mac: se salta)")
        return
    from clw.ocr_mac import OCRVision
    o = OCRVision("spa")
    assert o.disponible, "Vision no esta disponible (revisa pyobjc-framework-Vision)"
    assert o.idiomas(), o.idiomas()


def prueba_vision_de_verdad_en_mac():
    if sys.platform != "darwin":
        print("    (en esta maquina no hay Mac: se salta)")
        return
    from clw import muestras
    from clw.ocr_mac import OCRVision
    o = OCRVision("spa")
    if not o.disponible:
        print("    (sin Vision en esta Mac: se salta)")
        return
    img, _, _ = muestras.formulario_claro()      # (claro: Vision lee tal cual, sin la inversion del motor)
    d = o.datos(img)
    texto = " ".join(d["text"])
    plano = "".join(c for c in unicodedata.normalize("NFD", texto.lower()) if unicodedata.category(c) != "Mn")
    assert "revolucion" in plano or "independencia" in plano, texto
    assert all(len(v) == len(d["text"]) for v in d.values())


# ================================================================ Canvas LMS: pagina por accesibilidad (AX)

class _V:
    def __init__(self, a, b=0):
        self.a, self.b = a, b


class _N:
    def __init__(self, rol, attrs=None):
        self.attrs = {"AXRole": rol}
        self.attrs.update(attrs or {})


class _AXCanvas:
    """AX de mentiras con la forma de un quiz de Canvas: enunciado, opciones e imagen con descripcion."""

    ultima_app = None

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
        if tipo == 1:
            return True, types.SimpleNamespace(x=v.a, y=v.b)
        return True, types.SimpleNamespace(width=v.a, height=v.b)

    @staticmethod
    def AXUIElementCreateSystemWide():
        return _N("AXSystemWide")

    @staticmethod
    def AXUIElementGetPid(el, _):
        return 0, 4242

    @staticmethod
    def AXUIElementCreateApplication(pid):
        _AXCanvas.ultima_app = _N("AXApplication")
        return _AXCanvas.ultima_app


def _texto_canvas(texto, x, y, w, h=22):
    return _N("AXStaticText", {"AXValue": texto, "AXPosition": _V(x, y), "AXSize": _V(w, h)})


def _opcion_canvas(texto, x, y, marcada=False):
    return _N("AXRadioButton", {"AXTitle": texto, "AXValue": 1 if marcada else 0,
                                 "AXPosition": _V(x, y), "AXSize": _V(16, 16)})


def _arbol_canvas():
    pregunta = _texto_canvas("3. ¿Cuál afirmación sobre la Independencia de México es correcta?", 40, 80, 700)
    # (Chromium a veces entrega el mismo texto dos veces, anidado)
    pregunta_anidada = _texto_canvas("3. ¿Cuál afirmación sobre la Independencia de México es correcta?", 40, 80, 700)
    grupo = _N("AXGroup", {"AXPosition": _V(40, 80), "AXSize": _V(700, 22), "AXChildren": [pregunta_anidada]})
    # (una opcion partida en dos pedacitos, como la manda Chromium)
    a1 = _texto_canvas("a) Miguel Hidalgo", 100, 150, 130)
    a2 = _texto_canvas("inició la lucha en 1810.", 236, 150, 170)
    b = _texto_canvas("b) La independencia se consumó en 1821.", 100, 200, 320)
    c = _texto_canvas("c) Iturbide fue el primer presidente.", 100, 250, 300)
    imagen = _N("AXImage", {"AXDescription": "Gráfica de temperatura contra horas",
                             "AXPosition": _V(700, 150), "AXSize": _V(320, 240)})
    fuera = _texto_canvas("Siguiente", 40, 900, 80)
    opciones = [_opcion_canvas("a) Miguel Hidalgo inició la lucha en 1810.", 40, 150),
                _opcion_canvas("b) La independencia se consumó en 1821.", 40, 200),
                _opcion_canvas("c) Iturbide fue el primer presidente.", 40, 250),
                _opcion_canvas("d) Morelos nació en España.", 40, 300)]
    web = _N("AXWebArea", {"AXPosition": _V(0, 0), "AXSize": _V(1100, 800),
                            "AXChildren": [grupo, pregunta, a1, a2, b, c] + opciones + [imagen, fuera]})
    return _N("AXWindow", {"AXPosition": _V(0, 0), "AXSize": _V(1200, 900), "AXChildren": [web]})


class con_ax_canvas:
    def __init__(self, raiz):
        self.raiz = raiz
        self.viejos = (ax.AX, ax.elemento_en, ax.preparar)

    def __enter__(self):
        ax.AX = _AXCanvas
        ax.elemento_en = lambda x, y: self.raiz
        ax.preparar = lambda *a: True
        return self

    def __exit__(self, *exc):
        ax.AX, ax.elemento_en, ax.preparar = self.viejos


def prueba_ax_pagina_canvas_en_lockdown():
    """Canvas dentro de LockDown: el enunciado, las opciones y la imagen salen de la accesibilidad,
    sin repetidos y sin lo que esta fuera de la pregunta."""
    with con_ax_canvas(_arbol_canvas()):
        datos = ax.pagina((0, 0, 1060, 700), (400, 100))
    textos = [l["texto"] for l in datos["lineas"]]
    assert sum("Independencia de México" in t for t in textos) == 1, textos
    assert any("Miguel Hidalgo inició la lucha en 1810." in t for t in textos), textos
    assert any("consumó en 1821" in t for t in textos), textos
    assert any("Iturbide fue el primer presidente" in t for t in textos), textos
    assert not any("Siguiente" in t for t in textos), textos
    assert len(datos["controles"]) == 4, datos["controles"]
    assert datos["controles"][0]["tipo"] == "circulo" and datos["controles"][0]["estado"] == "sin marcar"
    assert "Miguel Hidalgo" in datos["controles"][0]["etiqueta"], datos["controles"][0]
    assert datos["imagenes"][0]["etiqueta"] == "Gráfica de temperatura contra horas", datos["imagenes"]


def prueba_ax_pagina_reintenta_si_el_arbol_apenas_se_prende():
    """La primera vez que se prende el arbol de Chromium/CEF tarda unos milisegundos: se reintenta
    una vez, como en Windows, para no perder la primera pregunta dentro de LockDown."""
    raiz = _N("AXWindow", {"AXPosition": _V(0, 0), "AXSize": _V(1000, 700)})
    web = _N("AXWebArea", {"AXPosition": _V(0, 0), "AXSize": _V(1000, 700),
                            "AXChildren": [_texto_canvas("Pregunta de Canvas", 40, 80, 220)]})
    llamadas = []

    def elemento(x, y):
        llamadas.append(1)
        if len(llamadas) >= 2:
            raiz.attrs["AXChildren"] = [web]
        return raiz

    with con_ax_canvas(raiz):
        ax.elemento_en = elemento
        datos = ax.pagina((0, 0, 1000, 700), (400, 100))
    assert len(llamadas) >= 2, llamadas
    assert datos and any("Pregunta de Canvas" in l["texto"] for l in datos["lineas"]), datos


def prueba_ax_preparar_prende_las_dos_accesibilidades():
    """Chromium/CEF (LockDown Browser) y WebKit/Safari: se piden las dos formas de prender el arbol,
    para que Canvas entregue su texto dentro del examen."""
    viejo = (ax.AX, ax.elemento_en)
    ax.AX, ax.elemento_en = _AXCanvas, lambda x, y: _arbol_canvas()
    try:
        ax._activadas.clear()
        assert ax.preparar(400, 100)
    finally:
        ax.AX, ax.elemento_en = viejo
    app = _AXCanvas.ultima_app
    assert app.attrs.get("AXManualAccessibility") is True, app.attrs
    assert app.attrs.get("AXEnhancedUserInterface") is True, app.attrs


def prueba_texto_pagina_en_pixeles_y_con_imagen():
    """Lo que se le manda a la IA va en pixeles de la captura y las imagenes llevan su descripcion
    (en Canvas una formula suele ser una imagen con texto alternativo)."""
    from clw.mac import entrada as ME
    viejo = (ax.pagina, ME._escala, ME.examen_en_lockdown)
    ax.pagina = lambda zona, punto=None: {
        "lineas": [{"texto": "Resuelve 2x + 5 = 17", "caja": (10.0, 20.0, 210.0, 42.0)}],
        "controles": [{"rol": "AXTextField", "tipo": "campo", "etiqueta": "", "valor": "", "estado": "",
                        "marco": (10.0, 50.0, 110.0, 80.0)}],
        "imagenes": [{"etiqueta": "fórmula 2x+5=17", "marco": (10.0, 90.0, 60.0, 120.0)}]}
    ME._escala = 2.0
    ME.examen_en_lockdown = lambda: True
    try:
        lineas = ME.texto_pagina(0, 0, 400, 300, (100, 100))
        pagina = ME.pagina(0, 0, 400, 300, (100, 100))
        ME.examen_en_lockdown = lambda: False
        assert ME.texto_pagina(0, 0, 400, 300, (100, 100)) == []   # (fuera de LockDown, como Windows)
    finally:
        ax.pagina, ME._escala, ME.examen_en_lockdown = viejo
    assert lineas[0]["caja"] == (20.0, 40.0, 420.0, 84.0), lineas
    assert any(l["texto"] == "imagen: fórmula 2x+5=17" for l in lineas), lineas
    assert lineas[-1]["caja"] == (20.0, 180.0, 140.0, 420.0), lineas
    # (el control viene con x, y, ancho, alto en puntos: se pasa a x0, y0, x1, y1 en pixeles)
    assert pagina["controles"][0]["caja"] == (20.0, 100.0, 240.0, 260.0), pagina["controles"]


def prueba_captura_mac_por_accesibilidad_si_lockdown_sale_negra():
    """Con la captura negra dentro de LockDown, NO LIMIT arma la imagen con el texto de AX: el
    enunciado y las opciones siguen llegando a la IA y los clics caen donde deben."""
    if sys.platform != "darwin":
        print("    (en esta maquina no hay Mac: se salta)")
        return
    from clw import motor
    from PIL import Image as _Im
    negra = _Im.new("RGB", (400, 300), (0, 0, 0))
    viejos = (motor._captura_mac.capturar, motor.entrada.pagina, motor.entrada.examen_en_lockdown)
    motor._captura_mac.capturar = lambda px, py, tam, arriba: (negra.copy(), 10, 20)
    motor.entrada.pagina = lambda left, top, w, h, punto=None: {
        "lineas": [{"texto": "¿Cuál es la capital de Francia?", "caja": (30, 60, 330, 84)},
                   {"texto": "a) París", "caja": (30, 120, 140, 144)}],
        "controles": [{"rol": "AXRadioButton", "tipo": "circulo", "etiqueta": "a) París", "valor": "0",
                        "estado": "sin marcar", "caja": (30, 120, 46, 136)}],
        "imagenes": []}
    motor.entrada.examen_en_lockdown = lambda: True
    try:
        img, left, top = motor.capturar(200, 150)
    finally:
        (motor._captura_mac.capturar, motor.entrada.pagina,
         motor.entrada.examen_en_lockdown) = viejos
    assert (left, top) == (10, 20), (left, top)
    assert img.size == (400, 300) and not motor._casi_negro(img), img.getextrema()
    # el texto quedo dibujado dentro de la imagen (coordenadas de pantalla menos el origen)
    zona = img.crop((20, 40, 320, 64)).convert("L")
    assert zona.getextrema()[0] < 90, zona.getextrema()


def _canvas_quiz(escala=2):
    """Un quiz clasico de Canvas dibujado a mano (sin capturas): enunciado, incisos, formula y grafica."""
    from PIL import Image as _Im
    from PIL import ImageDraw as _D
    from PIL import ImageFont as _F
    from clw import rutas
    s = escala
    img = _Im.new("RGB", (1024 * s, 900 * s), (255, 255, 255))
    d = _D.Draw(img)

    def f(tam, peso=500):
        ft = _F.truetype(rutas.asset("fuentes", "Archivo.ttf"), tam)
        try:
            ft.set_variation_by_axes([peso, 100])
        except Exception:
            pass
        return ft

    d.rectangle((0, 0, img.width, 56 * s), fill=(51, 51, 51))
    d.text((20 * s, 14 * s), "Quiz: Historia de México - Pregunta 3 de 10", font=f(18 * s), fill=(255, 255, 255))
    d.text((40 * s, 90 * s), "3. ¿Cuál de las siguientes afirmaciones sobre la Independencia",
           font=f(17 * s), fill=(34, 34, 34))
    d.text((40 * s, 120 * s), "de México es correcta?", font=f(17 * s), fill=(34, 34, 34))
    opciones = ["a) Miguel Hidalgo inició la lucha en 1810.", "b) La independencia se consumó en 1821.",
                "c) Iturbide fue el primer presidente.", "d) Morelos nació en España."]
    for i, txt in enumerate(opciones):
        y = 180 + i * 44
        d.ellipse((44 * s, y * s + 4 * s, 58 * s, y * s + 18 * s), outline=(80, 80, 80), width=2 * s)
        d.text((72 * s, y * s), txt, font=f(16 * s), fill=(34, 34, 34))
    d.text((40 * s, 380 * s), "4. Resuelve: 2x + 5 = 17", font=f(17 * s), fill=(34, 34, 34))
    d.rectangle((40 * s, 415 * s, 300 * s, 450 * s), outline=(180, 180, 180), width=s)
    d.rectangle((520 * s, 380 * s, 760 * s, 560 * s), fill=(250, 252, 255), outline=(200, 210, 230))
    d.line((560 * s, 530 * s, 730 * s, 530 * s), fill=(90, 90, 90), width=2)
    d.line((560 * s, 530 * s, 560 * s, 410 * s), fill=(90, 90, 90), width=2)
    for i in range(5):
        x = (560 + 34 * i) * s
        d.text((x - 4 * s, 536 * s), str(i * 2), font=f(11 * s), fill=(60, 60, 60))
        y = (530 - 28 * i) * s
        d.text((540 * s, y - 6 * s), str(i * 10), font=f(11 * s), fill=(60, 60, 60))
    d.line((560 * s, 530 * s, 690 * s, 420 * s), fill=(220, 40, 40), width=3 * s)
    return img


def _revisar_canvas(cajas):
    import re

    def plano(t):
        return "".join(c for c in unicodedata.normalize("NFD", t.lower()) if unicodedata.category(c) != "Mn")

    todo = plano(" ".join(c["texto"] for c in cajas))
    for clave in ("independencia", "miguel hidalgo", "1810", "consumo en 1821", "iturbide",
                  "morelos", "2x + 5 = 17"):
        assert clave in todo, (clave, [c["texto"] for c in cajas])
    # cada inciso, con su caja (no se pierde ni se pega con el de abajo)
    incisos = [c for c in cajas if re.search(r"(?:^|\s)[a-d]\)", c["texto"].strip().lower())]
    assert len(incisos) == 4, [c["texto"] for c in cajas]
    for caja in incisos:
        assert caja["caja"][2] - caja["caja"][0] > 60 and caja["caja"][3] - caja["caja"][1] > 10, caja
    # las rayitas de los ejes (Vision las lee todas en M1; en Intel se tolera una por el motor)
    numeros = {c["texto"].strip() for c in cajas}
    assert len({"10", "20", "30", "40"} & numeros) >= 3, sorted(numeros)


def prueba_vision_canvas_lee_enunciado_incisos_y_grafica():
    """Vision en una Mac de verdad: el enunciado, los cuatro incisos, la formula y las rayitas de la
    grafica de un quiz de Canvas salen completos y cada opcion queda en su propia caja. Se prueba la
    captura Retina (2x) y una de 1x, que el motor tiene que ampliar solo."""
    if sys.platform != "darwin":
        print("    (en esta maquina no hay Mac: se salta)")
        return
    from clw import motor
    from clw.ocr_mac import OCRVision
    o = OCRVision("spa")
    if not o.disponible:
        print("    (sin Vision en esta Mac: se salta)")
        return
    for escala in (2, 1):
        img = _canvas_quiz(escala)
        cajas = motor.detectar_cajas(img, img.width // 2, img.height // 2, float(escala), o)
        _revisar_canvas(cajas)


def prueba_canvas_1x_se_amplia_sin_inflar_la_retina():
    """Una captura de Canvas de 1x (texto chico) se lee al doble; una Retina de 2x se deja tal cual
    (no se infla ni se pasa del tope de Vision)."""
    if sys.platform != "darwin":
        print("    (en esta maquina no hay Mac: se salta)")
        return
    from clw import motor
    from clw.ocr_mac import OCRVision
    real = OCRVision("spa")
    if not real.disponible:
        print("    (sin Vision en esta Mac: se salta)")
        return
    tamanos = []

    class Graba:
        motor = "nativo"
        rapido = True
        lado_max = 10000
        modos = (11,)

        def __init__(self):
            self.tesseract = type("T", (), {"disponible": False})()

        def datos(self, imagen, psm=11, solo=None):
            tamanos.append(imagen.size)
            return real.datos(imagen, psm, solo)

        def datos_respaldo(self, imagen, psm=11, solo=None):
            return None

    img1 = _canvas_quiz(1)
    motor.detectar_cajas(img1, img1.width // 2, img1.height // 2, 1.0, Graba())
    assert (img1.width * 2, img1.height * 2) in tamanos, tamanos
    tamanos[:] = []
    img2 = _canvas_quiz(2)
    motor.detectar_cajas(img2, img2.width // 2, img2.height // 2, 2.0, Graba())
    assert max(tamanos) == img2.size, tamanos


def prueba_mac_usa_menos_recorte_al_normalizar_el_contraste():
    """En Mac la captura se normaliza con menos recorte (0.1%): en Canvas las opciones van en
    tarjetas oscuras y el texto fino es menos del 1% de la pantalla; con 1% se volvia negro."""
    from PIL import Image as _Im
    from clw import motor
    visto = {}
    original = motor._gris_para_ocr

    def graba(img, zoom=1.0, cutoff=1):
        visto["cutoff"] = cutoff
        return original(img, zoom, cutoff)

    class _Vacio:
        motor = "nativo"
        rapido = False
        lado_max = 10000
        modos = (11,)
        es_mac = True

        def __init__(self):
            self.tesseract = type("T", (), {"disponible": False})()

        def datos(self, imagen, psm=11, solo=None):
            return {c: [] for c in ("level", "page_num", "block_num", "par_num", "line_num", "word_num",
                                     "left", "top", "width", "height", "conf", "text")}

        def datos_respaldo(self, imagen, psm=11, solo=None):
            return None

    motor._gris_para_ocr = graba
    try:
        oscura = _Im.new("RGB", (100, 100), (18, 24, 38))
        motor.detectar_cajas(oscura, 50, 50, 1.0, _Vacio())
        assert visto["cutoff"] == 0.1, visto
        clara = _Im.new("RGB", (100, 100), "white")
        motor.detectar_cajas(clara, 50, 50, 1.0, _Vacio())
        assert visto["cutoff"] == 1, visto
        # el quiz oscuro de siempre (texto claro suficiente) conserva el recorte de 1%
        from clw import muestras
        quiz, _, _ = muestras.quiz_oscuro()
        motor.detectar_cajas(quiz, 200, 92, 1.0, _Vacio())
        assert visto["cutoff"] == 1, visto
        _Vacio.es_mac = False
        motor.detectar_cajas(oscura, 50, 50, 1.0, _Vacio())
        assert visto["cutoff"] == 1, visto
    finally:
        motor._gris_para_ocr = original


def _plano_ocr(texto):
    """Texto OCR en minusculas, sin espacios y con los parecidos que a veces devuelve Vision
    (guion largo y letras cirilicas que se ven iguales), para comparar contenido."""
    import re
    t = re.sub(r"\s+", "", texto.lower()).replace("−", "-").replace("–", "-").replace("—", "-")
    return t.translate(str.maketrans({"в": "b", "с": "c", "а": "a", "е": "e", "о": "o", "р": "p",
                                       "х": "x", "у": "y", "к": "k", "м": "m", "т": "t", "н": "h",
                                       "і": "i", "ѕ": "s", "ј": "j"}))


def prueba_vision_canvas_tema_oscuro_no_pierde_los_incisos():
    """Canvas con tarjetas oscuras (texto claro sobre fondo oscuro): las cuatro opciones se leen
    completas. Antes la normalizacion con recorte 1% las dejaba en negro."""
    if sys.platform != "darwin":
        print("    (en esta maquina no hay Mac: se salta)")
        return
    from PIL import Image as _Im
    from PIL import ImageDraw as _D
    from PIL import ImageFont as _F
    from clw import motor, rutas
    from clw.ocr_mac import OCRVision
    o = OCRVision("spa")
    if not o.disponible:
        print("    (sin Vision en esta Mac: se salta)")
        return
    s = 2
    fuente = _F.truetype(rutas.asset("fuentes", "Archivo.ttf"), 16 * s)
    for seleccion in (False, True):
        img = _Im.new("RGB", (1000 * s, 700 * s), (18, 24, 38))
        d = _D.Draw(img)
        d.text((40 * s, 40 * s), "Question 5: Which solution is correct?", font=fuente, fill=(235, 238, 242))
        opciones = ["A) x = 3", "B) x = -3", "C) x = 9", "D) x = 1/3"]
        for i, txt in enumerate(opciones):
            y = (120 + i * 80) * s
            if seleccion and i == 1:          # (Canvas resalta la opcion elegida en azul)
                d.rectangle((40 * s, y - 8 * s, 420 * s, y + 40 * s), fill=(3, 116, 181))
                color = (255, 255, 255)
            else:
                d.rectangle((40 * s, y - 8 * s, 420 * s, y + 40 * s), fill=(31, 41, 55), outline=(75, 85, 99))
                color = (229, 231, 235)
            d.ellipse((60 * s, y, 78 * s, y + 18 * s), outline=color, width=2 * s)
            d.text((100 * s, y), txt, font=fuente, fill=color)
        cajas = motor.detectar_cajas(img, img.width // 2, img.height // 2, 2.0, o)
        texto = _plano_ocr(" ".join(c["texto"] for c in cajas))
        for clave in ("a)x=3", "b)x=-3", "c)x=9", "d)x=1/3"):
            assert clave in texto, (clave, seleccion, texto)


def prueba_captura_mac_por_accesibilidad_si_no_hay_permiso_de_pantalla():
    """Sin permiso de Grabacion de pantalla, 'screencapture' falla; dentro de LockDown la
    accesibilidad sigue armando la pagina. Fuera de LockDown se conserva el error de siempre."""
    if sys.platform != "darwin":
        print("    (en esta maquina no hay Mac: se salta)")
        return
    from clw import motor

    def falla(px, py, tam, arriba):
        raise RuntimeError("sin permiso de grabacion")

    viejos = (motor._captura_mac.capturar, motor._captura_mac.zona_de,
              motor.entrada.pagina, motor.entrada.examen_en_lockdown)
    motor._captura_mac.capturar = falla
    motor._captura_mac.zona_de = lambda px, py, tam, arriba: (100, 200, 320, 240)
    motor.entrada.pagina = lambda left, top, w, h, punto=None: {
        "lineas": [{"texto": "2. ¿Cuánto es 7 + 5?", "caja": (120, 220, 380, 244)}],
        "controles": [], "imagenes": []}
    try:
        motor.entrada.examen_en_lockdown = lambda: True
        img, left, top = motor.capturar(300, 300)
        assert (left, top) == (100, 200) and img.size == (320, 240), (left, top, img.size)
        assert not motor._casi_negro(img)
        motor.entrada.examen_en_lockdown = lambda: False
        try:
            motor.capturar(300, 300)
        except RuntimeError as e:
            assert "grabacion" in str(e)
        else:
            raise AssertionError("fuera de LockDown tenia que fallar la captura")
    finally:
        (motor._captura_mac.capturar, motor._captura_mac.zona_de,
         motor.entrada.pagina, motor.entrada.examen_en_lockdown) = viejos


def prueba_etiquetas_de_canvas_que_solo_vienen_en_el_control():
    """En Canvas a veces el texto de la opcion solo esta en la etiqueta del circulo (no como texto
    aparte). Al armar la imagen en LockDown se dibuja como renglon completo, no apretado en el circulito."""
    if sys.platform != "darwin":
        print("    (en esta maquina no hay Mac: se salta)")
        return
    from clw import motor
    datos = {"lineas": [{"texto": "a) Miguel Hidalgo inició la lucha en 1810.", "caja": (200, 300, 700, 344)}],
             "controles": [{"tipo": "circulo", "etiqueta": "a) Miguel Hidalgo inició la lucha en 1810.",
                             "caja": (80, 300, 112, 332)},
                            {"tipo": "circulo", "etiqueta": "d) Morelos nació en España.",
                             "caja": (80, 600, 112, 632)}],
             "imagenes": []}
    motor._etiquetas_a_renglones(datos, 2000)
    textos = [l["texto"] for l in datos["lineas"]]
    assert sum("Miguel Hidalgo" in t for t in textos) == 1, textos
    nueva = next((l for l in datos["lineas"] if l["texto"] == "d) Morelos nació en España."), None)
    assert nueva is not None and nueva["caja"][0] >= 112 and nueva["caja"][2] == 2000.0, datos["lineas"]
    assert all(c["etiqueta"] == "" for c in datos["controles"]), datos["controles"]
    # dos columnas: el texto de la otra columna no se toma como si fuera la etiqueta del control
    otras = {"lineas": [{"texto": "Opción de la otra columna", "caja": (500, 300, 900, 344)}],
             "controles": [{"tipo": "circulo", "etiqueta": "d) Morelos nació en España.",
                             "caja": (80, 300, 112, 332)}], "imagenes": []}
    motor._etiquetas_a_renglones(otras, 2000)
    assert any(l["texto"] == "d) Morelos nació en España." for l in otras["lineas"]), otras["lineas"]
    # verdadero/falso: la palabra de la opcion tambien esta dentro del enunciado, pero en otro renglon
    tf = {"lineas": [{"texto": "¿Verdadero o falso?", "caja": (40, 100, 400, 130)}],
          "controles": [{"tipo": "circulo", "etiqueta": "Verdadero", "caja": (40, 200, 72, 232)},
                         {"tipo": "circulo", "etiqueta": "Falso", "caja": (40, 300, 72, 332)}],
          "imagenes": []}
    motor._etiquetas_a_renglones(tf, 2000)
    textos = [l["texto"] for l in tf["lineas"]]
    assert "Verdadero" in textos and "Falso" in textos, textos


def prueba_pagina_usa_la_misma_escala_si_cambia_la_pantalla():
    """Si el usuario suelta el clic en otra pantalla de distinta escala mientras se lee la pagina,
    toda la respuesta se convierte con la escala con la que empezo (no mitad y mitad)."""
    from clw.mac import entrada as ME
    viejo = (ax.pagina, ME._escala)

    def cambia(zona, punto=None):
        ME._escala = 4.0                       # (la escucha cambio de pantalla a mitad de la lectura)
        return {"lineas": [{"texto": "x", "caja": (10.0, 10.0, 20.0, 20.0)}],
                "controles": [], "imagenes": []}

    ax.pagina = cambia
    ME._escala = 2.0
    try:
        datos = ME.pagina(0, 0, 400, 300, (50, 50))
    finally:
        ax.pagina, ME._escala = viejo
    assert datos["lineas"][0]["caja"] == (20.0, 20.0, 40.0, 40.0), datos
