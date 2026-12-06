"""Pruebas del OCR nativo de Mac (Vision): mismo formato TSV que Windows/Tesseract.

Con un Vision de mentiras corren en cualquier sistema; al final, en una Mac de verdad, se comprueba
que Vision existe y lee una pantalla de muestra. Si no hay Vision, se salta.
"""

import os
import sys
import types
import unicodedata

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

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
