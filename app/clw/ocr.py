"""Lectura de texto en pantalla: OCR nativo (Windows.Media.Ocr en Windows, Vision en Mac) y, si no hay,
tesseract.exe (viene dentro de la app).

Las tres formas devuelven lo mismo (las columnas del TSV de Tesseract) y comparten la lista de 'modos' de
lectura que usa el motor. Con CLW_OCR=tesseract (o =nativo) se puede forzar una para comparar.
"""

import os
import subprocess
import tempfile
import threading

from . import plataforma, rutas

_SIN_VENTANA = (0x08000000 | 0x00004000) if rutas.WINDOWS else 0  # CREATE_NO_WINDOW + prioridad baja

_COLUMNAS = ["level", "page_num", "block_num", "par_num", "line_num", "word_num",
             "left", "top", "width", "height", "conf", "text"]


class _Tesseract:
    modos = (11, 3)

    def __init__(self, idioma="spa"):
        self.exe, self.tessdata = rutas.tesseract()
        self.idioma = idioma
        self._idiomas = None
        self._candado = threading.Lock()

    @property
    def disponible(self):
        return bool(self.exe)

    def _entorno(self):
        env = dict(os.environ)
        if self.tessdata:
            env["TESSDATA_PREFIX"] = self.tessdata
        return env

    def idiomas(self):
        if self._idiomas is None and self.exe:
            try:
                p = subprocess.run([self.exe, "--list-langs"], capture_output=True, env=self._entorno(),
                                   timeout=20, creationflags=_SIN_VENTANA)
                texto = (p.stdout or b"").decode("utf-8", "ignore") + (p.stderr or b"").decode("utf-8", "ignore")
                self._idiomas = [l.strip() for l in texto.splitlines()[1:] if l.strip() and " " not in l.strip()]
            except Exception:
                self._idiomas = []
        return self._idiomas or []

    def idioma_usable(self):
        lista = self.idiomas()
        if self.idioma in lista:
            return self.idioma
        if "eng" in lista:
            return "eng"
        return self.idioma

    def datos(self, imagen, psm=11, solo=None):
        """solo: caracteres permitidos (por ejemplo "-0123456789" para leer los numeros de un eje)."""
        if not self.exe:
            raise RuntimeError("No hay OCR instalado")
        fd, entrada = tempfile.mkstemp(suffix=".png", prefix="clw_")
        os.close(fd)
        salida = entrada[:-4] + "_out"
        try:
            imagen.save(entrada, format="PNG")
            cmd = [self.exe, entrada, salida, "--psm", str(psm), "-l", self.idioma_usable(),
                   "-c", "tessedit_create_tsv=1"]
            if solo:
                cmd += ["-c", "tessedit_char_whitelist=" + solo]
            p = subprocess.run(cmd, capture_output=True, env=self._entorno(), timeout=40,
                               creationflags=_SIN_VENTANA)
            if p.returncode != 0:
                raise RuntimeError((p.stderr or b"").decode("utf-8", "ignore")[:300] or "tesseract fallo")
            with open(salida + ".tsv", "r", encoding="utf-8", errors="replace") as f:
                return _parsear_tsv(f.read())
        finally:
            for ruta in (entrada, salida + ".tsv"):
                try:
                    os.remove(ruta)
                except OSError:
                    pass


class OCR:
    """El OCR que usa toda la app: nativo en Windows (rapido, sin binarios) y Tesseract como respaldo."""

    def __init__(self, idioma="spa"):
        self.idioma = idioma
        self.tesseract = _Tesseract(idioma)     # respaldo, y el que lee los numeros de los ejes
        self.nativo = None
        elegido = (os.environ.get("CLW_OCR") or "").strip().lower()
        if elegido != "tesseract":
            nativo = None
            try:
                if plataforma.WINDOWS:
                    from .ocr_nativo import OCRNativo
                    nativo = OCRNativo(idioma)
                elif plataforma.MAC:
                    from .ocr_mac import OCRVision
                    nativo = OCRVision(idioma)
            except Exception:
                nativo = None
            # sin el paquete de idioma nativo se usa Tesseract (que si lo trae); si tampoco hay
            # Tesseract, el nativo con el idioma que tenga es mejor que nada
            if nativo is not None and nativo.disponible and (idioma in nativo.idiomas() or not self.tesseract.disponible):
                self.nativo = nativo
        self.es_mac = bool(plataforma.MAC)
        self.motor = "nativo" if self.nativo is not None else "tesseract"
        self.rapido = bool(self.nativo is not None and getattr(self.nativo, "rapido", True))
        self.lado_max = getattr(self.nativo, "lado_max", 10000) if self.nativo is not None else 10000
        self.modos = self.nativo.modos if self.nativo is not None else self.tesseract.modos

    @property
    def disponible(self):
        return self.nativo is not None or self.tesseract.disponible

    @property
    def exe(self):
        return self.tesseract.exe

    @property
    def tessdata(self):
        return self.tesseract.tessdata

    def idiomas(self):
        if self.nativo is not None:
            return self.nativo.idiomas()
        return self.tesseract.idiomas()

    def idioma_usable(self):
        if self.nativo is not None:
            return self.nativo.idioma_usable()
        return self.tesseract.idioma_usable()

    def datos(self, imagen, psm=11, solo=None):
        # los numeros de los ejes ('solo') van mejor con Tesseract: el OCR de Windows tira los numeros
        # sueltos que no forman un renglon. Para el texto de las preguntas si se usa el nativo.
        if solo and self.tesseract.disponible:
            return self.tesseract.datos(imagen, psm, solo)
        if self.nativo is not None:
            return self.nativo.datos(imagen, psm, solo)
        return self.tesseract.datos(imagen, psm, solo)

    def datos_respaldo(self, imagen, psm=11, solo=None):
        """Una segunda lectura con Tesseract, para cuando el OCR nativo se salta renglones cortos
        (por ejemplo, las opciones de una pregunta). Devuelve None si no hay nativo o no hay Tesseract."""
        if self.nativo is None or not self.tesseract.disponible:
            return None
        try:
            return self.tesseract.datos(imagen, psm, solo)
        except Exception:
            return None


def _parsear_tsv(texto):
    d = {c: [] for c in _COLUMNAS}
    lineas = texto.splitlines()
    for linea in lineas[1:]:
        partes = linea.split("\t")
        if len(partes) < 11:
            continue
        if len(partes) == 11:
            partes.append("")
        try:
            numeros = [int(v) for v in partes[:10]]
            conf = float(partes[10])
        except ValueError:
            continue
        for c, v in zip(_COLUMNAS[:10], numeros):
            d[c].append(v)
        d["conf"].append(conf)
        d["text"].append("\t".join(partes[11:]))
    return d
