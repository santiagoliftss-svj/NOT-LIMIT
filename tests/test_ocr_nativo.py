"""Pruebas del OCR nativo de Windows (winocr): mismo formato que Tesseract y lista de caracteres.
En Mac/Linux, o si Windows no tiene paquete de OCR en espanol, se saltan."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw import muestras, plataforma  # noqa: E402

_COLUMNAS = {"level", "page_num", "block_num", "par_num", "line_num", "word_num",
             "left", "top", "width", "height", "conf", "text"}


def _nativo():
    if not plataforma.WINDOWS:
        return None
    from clw.ocr_nativo import OCRNativo
    o = OCRNativo()
    if not o.disponible or "spa" not in o.idiomas():
        return None
    return o


def prueba_nativo_lee_pantalla():
    o = _nativo()
    if o is None:
        print("    (sin OCR nativo en esta maquina: se salta)")
        return
    img, _, _ = muestras.quiz_oscuro()
    d = o.datos(img)
    assert set(d) == _COLUMNAS, sorted(d)
    assert all(len(v) == len(d["text"]) for v in d.values())
    texto = " ".join(d["text"])
    assert "capital de Francia" in texto, texto
    assert "París" in texto, texto
    for caja in zip(d["left"], d["top"], d["width"], d["height"]):
        assert all(isinstance(v, int) for v in caja), caja


def prueba_nativo_lista_de_caracteres():
    o = _nativo()
    if o is None:
        print("    (sin OCR nativo en esta maquina: se salta)")
        return
    from PIL import Image, ImageDraw, ImageFont

    from clw import rutas
    img = Image.new("RGB", (420, 140), "white")
    fuente = ImageFont.truetype(rutas.asset("fuentes", "Archivo.ttf"), 44)
    ImageDraw.Draw(img).text((20, 35), "12 x 34", font=fuente, fill=(0, 0, 0))
    d = o.datos(img, solo="-0123456789")
    texto = "".join(d["text"])
    assert "12" in texto and "34" in texto, texto
    assert not any(ch.isalpha() for ch in texto), texto


def prueba_fachada_prefiere_el_nativo():
    if _nativo() is None or (os.environ.get("CLW_OCR") or "").strip().lower() == "tesseract":
        print("    (sin OCR nativo en esta maquina: se salta)")
        return
    from clw.ocr import OCR
    o = OCR()
    assert o.motor == "nativo", o.motor
    assert o.modos == (11,), o.modos
    assert o.disponible
