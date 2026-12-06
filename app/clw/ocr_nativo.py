"""OCR nativo de Windows (Windows.Media.Ocr con winocr): rapido, sin instalar ni cargar Tesseract.

Devuelve lo mismo que el OCR de Tesseract (las columnas de su TSV), asi el resto de la app
(motor, cerebro) no sabe ni le importa cual de los dos leyo la pantalla.
"""

# codigos que ya usa la app (los de Tesseract) <- idioma de Windows
_CODIGOS = {"es": "spa", "en": "eng", "pt": "por", "fr": "fra", "de": "deu", "it": "ita",
            "ja": "jpn", "ko": "kor", "zh": "chi_sim"}

_COLUMNAS = ["level", "page_num", "block_num", "par_num", "line_num", "word_num",
             "left", "top", "width", "height", "conf", "text"]


class OCRNativo:
    modos = (11,)          # Windows OCR no tiene modos de pagina: una sola lectura basta
    rapido = True
    lado_max = 10000        # (OcrEngine.max_image_dimension; se vuelve a leer del API si se puede)

    def __init__(self, idioma="spa"):
        self.idioma = idioma
        self._winocr = None
        self._tags = {}      # "spa" -> "es-MX" (el idioma real de Windows)
        try:
            import winocr
            for lang in winocr.OcrEngine.available_recognizer_languages:
                tag = lang.language_tag
                codigo = _CODIGOS.get(tag.split("-")[0].lower(), tag.split("-")[0].lower())
                self._tags.setdefault(codigo, tag)
            if self._tags:
                self._winocr = winocr
                self.lado_max = int(getattr(winocr.OcrEngine, "max_image_dimension", 10000) or 10000)
        except Exception:    # sin winocr, sin winrt o sin paquetes de idioma: no hay OCR nativo
            pass

    @property
    def disponible(self):
        return self._winocr is not None

    def idiomas(self):
        return list(self._tags)

    def idioma_usable(self):
        if self.idioma in self._tags:
            return self.idioma
        if "eng" in self._tags:
            return "eng"
        return next(iter(self._tags), self.idioma)

    def datos(self, imagen, psm=11, solo=None):
        """solo: caracteres permitidos (por ejemplo "-0123456789" para leer los numeros de un eje).
        Windows OCR no tiene lista blanca: se lee todo y se tiran los caracteres que no van."""
        if self._winocr is None:
            raise RuntimeError("No hay OCR nativo")
        resultado = self._winocr.recognize_pil_sync(imagen, self._tags[self.idioma_usable()])
        d = {c: [] for c in _COLUMNAS}
        for i, linea in enumerate(resultado.get("lines") or ()):
            for j, palabra in enumerate(linea.get("words") or ()):
                texto = (palabra.get("text") or "").strip()
                if solo:
                    texto = "".join(ch for ch in texto if ch in solo)
                if not texto:
                    continue
                caja = palabra.get("bounding_rect") or {}
                try:
                    x, y = int(round(float(caja["x"]))), int(round(float(caja["y"])))
                    ancho, alto = int(round(float(caja["width"]))), int(round(float(caja["height"])))
                except (KeyError, TypeError, ValueError):
                    continue
                for columna, valor in (("level", 5), ("page_num", 1), ("block_num", 0), ("par_num", 0),
                                        ("line_num", i), ("word_num", j), ("left", x), ("top", y),
                                        ("width", ancho), ("height", alto), ("conf", 100.0), ("text", texto)):
                    d[columna].append(valor)
        return d
