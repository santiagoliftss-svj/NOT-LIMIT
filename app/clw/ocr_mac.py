"""OCR nativo de macOS (Vision: VNRecognizeTextRequest): rapido y sin cargar Tesseract.

Devuelve lo mismo que el OCR de Tesseract y el de Windows (las columnas de su TSV), asi el resto
de la app (motor, cerebro) no sabe ni le importa cual de los tres leyo la pantalla.
"""

import io

# codigos que ya usa la app (los de Tesseract) <- idioma de Vision
_TAGS = {"spa": ("es-MX", "es-ES"), "eng": ("en-US", "en-GB"), "por": ("pt-BR", "pt-PT"),
         "fra": ("fr-FR", "fr-CA"), "deu": ("de-DE",), "ita": ("it-IT",),
         "jpn": ("ja-JP",), "kor": ("ko-KR",), "chi_sim": ("zh-Hans", "zh-CN")}

_COLUMNAS = ["level", "page_num", "block_num", "par_num", "line_num", "word_num",
             "left", "top", "width", "height", "conf", "text"]


def _caja(rect):
    """CGRect de Vision -> (x, y, ancho, alto) en su forma normalizada (origen abajo a la izquierda)."""
    try:
        x, y = float(rect.origin.x), float(rect.origin.y)
        w, h = float(rect.size.width), float(rect.size.height)
    except AttributeError:
        (x, y), (w, h) = rect[0], rect[1]
    return x, y, w, h


class OCRVision:
    modos = (11,)          # Vision no tiene modos de pagina: una sola lectura basta
    rapido = True
    es_mac = True           # (el motor ajusta el contraste de la captura para Canvas en Mac)
    lado_max = 10000        # (Vision no tiene un tope publicado; se usa el mismo de Windows)

    def __init__(self, idioma="spa"):
        self.idioma = idioma
        self._vision = self._quartz = self._data = self._rango = None
        self._soportados = []
        try:
            import Vision
            import Quartz
            from Foundation import NSData, NSMakeRange
            if not hasattr(Vision, "VNRecognizeTextRequest") or not hasattr(Quartz, "CGImageSourceCreateWithData"):
                raise RuntimeError("Vision no esta completo")
            self._vision, self._quartz, self._data, self._rango = Vision, Quartz, NSData, NSMakeRange
            # (si macOS no dice la lista de idiomas, igual se intenta: Vision usa los del sistema)
            self._soportados = self._idiomas_de_vision() or ["es-MX", "en-US"]
        except Exception:    # sin pyobjc-framework-Vision o sin Vision: no hay OCR nativo
            self._vision = None

    def _idiomas_de_vision(self):
        """Los idiomas que Vision puede leer en esta Mac, como ['es-MX', 'en-US', ...]."""
        try:
            req = self._vision.VNRecognizeTextRequest.alloc().init()
            salida = req.supportedRecognitionLanguagesAndReturnError_(None)
            if isinstance(salida, tuple):
                salida = salida[0]
            return [str(t) for t in (salida or ())]
        except Exception:
            return []

    @property
    def disponible(self):
        return self._vision is not None

    def idiomas(self):
        """Los codigos de la app ('spa', 'eng', ...) que Vision puede leer aqui."""
        codigos = []
        for tag in self._soportados:
            base = tag.split("-")[0].lower()
            codigo = next((c for c, tags in _TAGS.items()
                           if any(t.split("-")[0].lower() == base for t in tags)), base)
            if codigo not in codigos:
                codigos.append(codigo)
        return codigos

    def idioma_usable(self):
        if self.idioma in self.idiomas():
            return self.idioma
        if "eng" in self.idiomas():
            return "eng"
        return next(iter(self.idiomas()), self.idioma)

    def _tags_para(self, idioma):
        for tag in _TAGS.get(idioma, ()):        # el orden importa: primero el de la region
            if tag in self._soportados:
                return [tag]
        base = _TAGS.get(idioma, (idioma,))[0].split("-")[0].lower()
        for tag in self._soportados:
            if tag.split("-")[0].lower() == base:
                return [tag]
        return None

    def datos(self, imagen, psm=11, solo=None):
        """solo: caracteres permitidos (por ejemplo "-0123456789" para leer los numeros de un eje).
        Vision no tiene lista blanca: se lee todo y se tiran los caracteres que no van."""
        if self._vision is None:
            raise RuntimeError("No hay OCR nativo")
        rgb = imagen.convert("RGB")
        W, H = rgb.size
        buf = io.BytesIO()
        rgb.save(buf, format="PNG")
        crudo = buf.getvalue()
        datos = self._data.dataWithBytes_length_(crudo, len(crudo))
        fuente = self._quartz.CGImageSourceCreateWithData(datos, None)
        cg = self._quartz.CGImageSourceCreateImageAtIndex(fuente, 0, None)
        if cg is None:
            raise RuntimeError("Vision no pudo abrir la imagen")

        req = self._vision.VNRecognizeTextRequest.alloc().init()
        req.setRecognitionLevel_(0)                  # 0 = preciso (1 = rapido)
        req.setUsesLanguageCorrection_(solo is None)
        tags = self._tags_para(self.idioma_usable())
        if tags:
            try:
                req.setRecognitionLanguages_(tags)
            except Exception:
                pass
        handler = self._vision.VNImageRequestHandler.alloc().initWithCGImage_options_(cg, None)
        salida = handler.performRequests_error_([req], None)
        ok = salida[0] if isinstance(salida, tuple) else salida
        if not ok:
            error = salida[1] if isinstance(salida, tuple) and len(salida) > 1 else ""
            raise RuntimeError("Vision fallo: %s" % (error or "sin detalle"))

        d = {c: [] for c in _COLUMNAS}

        def agregar(x, y, w, h, texto, linea, palabra, conf):
            for columna, valor in (("level", 5), ("page_num", 1), ("block_num", 0), ("par_num", 0),
                                    ("line_num", linea), ("word_num", palabra),
                                    ("left", int(round(x))), ("top", int(round(y))),
                                    ("width", max(1, int(round(w)))), ("height", max(1, int(round(h)))),
                                    ("conf", float(conf)), ("text", texto)):
                d[columna].append(valor)

        for i, obs in enumerate(req.results() or ()):
            candidatos = obs.topCandidates_(1)
            if not candidatos:
                continue
            cand = candidatos[0]
            texto = str(cand.string() or "")
            if not texto.strip():
                continue
            conf = float(cand.confidence() or 0.0) * 100.0
            if solo:
                limpio = "".join(ch for ch in texto if ch in solo).strip()
                if not limpio:
                    continue
                bx, by, bw, bh = _caja(obs.boundingBox())
                # Vision da el origen abajo a la izquierda: se pasa a pixeles desde arriba
                agregar(bx * W, (1.0 - by - bh) * H, bw * W, bh * H, limpio, i, 0, conf)
                continue
            # palabra por palabra, con su caja exacta (como el TSV de Tesseract)
            puestas, j = 0, 0
            for palabra in texto.split():
                inicio = texto.find(palabra)
                if inicio < 0:
                    continue
                # (NSRange cuenta unidades UTF-16, no caracteres de Python)
                desde = len(texto[:inicio].encode("utf-16-le")) // 2
                largo = len(palabra.encode("utf-16-le")) // 2
                rect = None
                try:
                    salida = cand.boundingBoxForRange_error_(self._rango(desde, largo), None)
                    rect = salida[0] if isinstance(salida, tuple) else salida
                except Exception:
                    rect = None
                if rect is None:
                    continue
                bx, by, bw, bh = _caja(rect.boundingBox())
                agregar(bx * W, (1.0 - by - bh) * H, bw * W, bh * H, palabra, i, j, conf)
                puestas += 1
                j += 1
                texto = texto[:inicio] + " " * len(palabra) + texto[inicio + len(palabra):]
            if not puestas:      # (sin cajas por palabra: se usa la del renglon completo)
                bx, by, bw, bh = _caja(obs.boundingBox())
                agregar(bx * W, (1.0 - by - bh) * H, bw * W, bh * H, " ".join(texto.split()), i, 0, conf)
        return d
