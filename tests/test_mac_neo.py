"""MacBook Neo (chip Apple, 2408x1506) y la version nativa arm64. Todo con codigo: sin capturas de pantalla."""

import io
import json
import os
import sys
import tempfile

from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
sys.path.insert(0, os.path.join(RAIZ, "app"))

from clw.mac import actualizar_mac as A  # noqa: E402
from clw.mac import captura as C  # noqa: E402


def _pantalla(puntos=(0, 0, 1204, 753), escala=2.0):
    C.entrada.pantalla_en = lambda x, y: (puntos, escala)


def prueba_rectangulo_siempre_dentro_de_la_pantalla():
    """2408x1506 pixeles = 1204x753 puntos: nada negativo, nada en cero y nada fuera."""
    viejo = C.entrada.pantalla_en
    try:
        _pantalla()
        assert C.rect(-40, -30, 5000, 0) == (0, 0, 1204, 1)
        x, y, w, h = C.rect(1100, 700, 300, 300)
        assert (x, y, w, h) == (904, 453, 300, 300)
        assert (x, y, w, h) == tuple(max(0, v) for v in (x, y, w, h))
        assert C.rect(10.4, 20.6, 0.2, 0.2) == (10, 21, 1, 1)
        left, top, w, h = C.zona(1200, 750, (0, 0, 1204, 753), (1920, 1080), 300)
        assert (left, top, w, h) == (0, 0, 1204, 753)
        assert left >= 0 and top >= 0 and left + w <= 1204 and top + h <= 753
    finally:
        C.entrada.pantalla_en = viejo


def prueba_recuerda_el_metodo_que_funciono():
    """En Mac Neo: si ScreenCaptureKit falla se usa 'screencapture'; la proxima vez va primero el que sirvio."""
    img = Image.new("RGB", (4, 6), "white")
    llamadas = []
    viejo = (C._metodo, C._sck, C._screencapture, C._cg, C.permiso_pantalla, C.entrada.pantalla_en)
    try:
        _pantalla()
        C._metodo = None
        C.permiso_pantalla = lambda preguntar=True: True

        def sck(x, y, w, h):
            llamadas.append("sck")
            raise RuntimeError("SCK roto")

        def screencapture(x, y, w, h):
            llamadas.append("screencapture")
            return img.copy()

        def cg(x, y, w, h):
            llamadas.append("cg")
            return img.copy()

        C._sck, C._screencapture, C._cg = sck, screencapture, cg
        foto = C.foto(10, 20, 30, 40)
        assert foto.size == (4, 6) and C._metodo == "screencapture"
        assert llamadas == ["sck", "screencapture"]
        llamadas.clear()
        C.foto(10, 20, 30, 40)
        assert llamadas == ["screencapture"], "el metodo que funciono va primero"
    finally:
        C._metodo, C._sck, C._screencapture, C._cg, C.permiso_pantalla, C.entrada.pantalla_en = viejo


def prueba_sck_en_negro_se_cambia_a_screencapture():
    """Si ScreenCaptureKit no tiene permiso entrega negro puro: se usa 'screencapture', como en 2.17.3."""
    blanco, negro = Image.new("RGB", (4, 6), "white"), Image.new("RGB", (4, 6), "black")
    viejo = (C._metodo, C._sck, C._screencapture, C._cg, C.permiso_pantalla, C.entrada.pantalla_en)
    try:
        _pantalla()
        C._metodo = None
        C.permiso_pantalla = lambda preguntar=True: True
        C._sck = lambda x, y, w, h: negro.copy()
        C._screencapture = lambda x, y, w, h: blanco.copy()
        C._cg = lambda x, y, w, h: negro.copy()
        assert C.foto(1, 2, 3, 4).getpixel((0, 0)) == (255, 255, 255)
        assert C._metodo == "screencapture"
    finally:
        C._metodo, C._sck, C._screencapture, C._cg, C.permiso_pantalla, C.entrada.pantalla_en = viejo


def prueba_el_error_dice_que_metodo_fallo_y_por_que():
    """Si fallan los tres, se ven los tres y su error real; nunca un 'sin permiso' generico."""
    viejo = (C._metodo, C._sck, C._screencapture, C._cg, C.permiso_pantalla, C.entrada.pantalla_en)
    try:
        _pantalla()
        C._metodo = None
        C.permiso_pantalla = lambda preguntar=True: True

        def falla(texto):
            def f(x, y, w, h):
                raise RuntimeError(texto)
            return f

        C._sck, C._screencapture, C._cg = falla("SCK timeout"), falla("screencapture rc 1"), falla("CG sin imagen")
        try:
            C.foto(10, 20, 30, 40)
            assert False, "debia fallar"
        except RuntimeError as ex:
            msg = str(ex)
        for trozo in ("sck: SCK timeout", "screencapture: screencapture rc 1", "cg: CG sin imagen"):
            assert trozo in msg, msg
        assert "sin permiso" not in msg
        # sin permiso del sistema: lo dice en espanol y ademas muestra los metodos
        C.permiso_pantalla = lambda preguntar=True: False
        try:
            C.foto(10, 20, 30, 40)
            assert False, "debia fallar"
        except RuntimeError as ex:
            msg = str(ex)
        assert "Accesibilidad y Grabacion de pantalla" in msg and "reinicia" in msg, msg
        assert "SCK timeout" in msg and "CG sin imagen" in msg, msg
    finally:
        C._metodo, C._sck, C._screencapture, C._cg, C.permiso_pantalla, C.entrada.pantalla_en = viejo


def prueba_screencapturekit_se_instala_en_el_workflow_de_mac():
    req = open(os.path.join(RAIZ, "requirements-mac.txt"), encoding="utf-8").read()
    assert "pyobjc-framework-ScreenCaptureKit" in req
    flujo = open(os.path.join(RAIZ, ".github", "workflows", "mac.yml"), encoding="utf-8").read()
    assert "pip install -r requirements-mac.txt" in flujo
    codigo = open(os.path.join(RAIZ, "app", "clw", "mac", "captura.py"), encoding="utf-8").read()
    for trozo in ("import ScreenCaptureKit", "SCShareableContent", "SCScreenshotManager",
                  "captureImageWithFilter_configuration_completionHandler_", "CGDisplayCreateImageForRect",
                  "CGPreflightScreenCaptureAccess", "CGRequestScreenCaptureAccess"):
        assert trozo in codigo, trozo


def prueba_rosetta_avisa_y_prefiere_la_nativa():
    viejo = (A.platform.machine, A._traducida)
    try:
        A.platform.machine = lambda: "x86_64"
        A._traducida = lambda: True
        assert A.rosetta() and A.preferidos() == [A.NATIVA, A.INTEL]
        assert A.NATIVA_URL.endswith("/" + A.NATIVA) and "chip Apple" in A.AVISO_ROSETTA
        A.platform.machine = lambda: "arm64"
        A._traducida = lambda: False
        assert not A.rosetta() and A.preferidos() == [A.NATIVA]
        A.platform.machine = lambda: "x86_64"
        assert not A.rosetta() and A.preferidos() == [A.INTEL]
    finally:
        A.platform.machine, A._traducida = viejo


class _Respuesta(io.BytesIO):
    def __init__(self, datos):
        super().__init__(datos)
        self.headers = {"content-length": str(len(datos))}

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()


def prueba_actualizacion_baja_e_instala_la_nativa_arm64():
    cuerpo = json.dumps({"tag_name": "mac-beta", "body": "NO LIMIT 99.0.0 para Mac", "assets": [
        {"name": A.NATIVA, "browser_download_url": "https://x/" + A.NATIVA, "size": 100},
        {"name": A.INTEL, "browser_download_url": "https://x/" + A.INTEL, "size": 90}]}).encode()
    datos = b"dmg-arm64-nativo"
    viejo = (A.platform.machine, A._traducida, A.urllib.request.urlopen, A.subprocess.Popen, os.environ.get("CLW_DATOS"))
    carpeta = tempfile.mkdtemp()
    llamadas = []
    try:
        A.platform.machine = lambda: "x86_64"
        A._traducida = lambda: True          # (la de Intel corriendo en chip Apple)
        A.urllib.request.urlopen = lambda req, timeout=None: _Respuesta(cuerpo if req.full_url == A.API else datos)
        v, url, tam = A.buscar()
        assert (v, tam) == ("99.0.0", 100) and url.endswith(A.NATIVA), (v, url, tam)
        os.environ["CLW_DATOS"] = carpeta
        ruta = A.descargar(v, url, len(datos))
        base = "NO-LIMIT-EXCLUSIVE" if A.sabor.es_exclusive() else "NO-LIMIT"
        assert ruta and ruta.endswith(f"{base}-99.0.0.dmg") and open(ruta, "rb").read() == datos
        A.subprocess.Popen = lambda args, **k: llamadas.append(args)
        destino = os.path.join(carpeta, "NO LIMIT.app")
        assert A.instalar(ruta, relanzar=True, destino=destino)
        assert llamadas and llamadas[0][3] == ruta and llamadas[0][4] == destino and llamadas[0][5] == "1"
    finally:
        A.platform.machine, A._traducida, A.urllib.request.urlopen, A.subprocess.Popen = viejo[:4]
        if viejo[4] is None:
            os.environ.pop("CLW_DATOS", None)
        else:
            os.environ["CLW_DATOS"] = viejo[4]


def prueba_pagina_detecta_chip_apple_y_si_no_esta_segura_muestra_las_dos():
    pagina = open(os.path.join(RAIZ, "docs", "index.html"), encoding="utf-8").read()
    assert "WEBGL_debug_renderer_info" in pagina
    assert "/Apple/i" in pagina and "Apple GPU" in pagina          # (Safari dice "Apple GPU")
    assert "Descargar para Mac con chip Apple" in pagina and "Descargar para Mac con Intel" in pagina
    assert "astc" in pagina                                          # chip Apple confirmado por ASTC
    assert 'html.es-mac .js-bajar-win { display: none; }' in pagina
    # los cuatro instaladores: general y EXCLUSIVE, y cada uno con su chip
    for nombre in ("NO-LIMIT-Setup.exe", "NO-LIMIT-EXCLUSIVE-Setup.exe",
                   "NO-LIMIT.dmg", "NO-LIMIT-Intel.dmg",
                   "NO-LIMIT-EXCLUSIVE.dmg", "NO-LIMIT-EXCLUSIVE-Intel.dmg"):
        assert nombre in pagina, nombre
    assert "function aplicarDescargas" in pagina and "j.plan" in pagina
    assert "saborDePlan" in pagina
    # el plan comprado elige el instalador: /pago/codigo y "Mi cuenta" (licencias.json)
    assert "aplicarDescargas(j.plan || j.nombre)" in pagina
    assert "aplicarDescargas(e.plan)" in pagina
    assert "var plan = (datos.planes || {})[String(num)]" in pagina
