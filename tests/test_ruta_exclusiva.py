"""Ruta enfocada de EXCLUSIVE: una captura, prompts cortos, sin segunda opinion ni revision; el general si
usa su flujo amplio. Tambien comprueba que el candado por plan frena el instalador equivocado."""

import json
import os
import queue
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw import config, cerebro, entrada, licencia, motor, muestras, plataforma, sabor  # noqa: E402
from clw.bot import Bot  # noqa: E402
from clw.ocr import OCR  # noqa: E402


class Acciones:
    VK_ESCAPE = 0x1B
    Cancelado = type("Cancelado", (Exception,), {})

    def __init__(self):
        self.log = []

    def tecla_abajo(self, vk):
        return False

    def clic(self, x, y):
        self.log.append(("clic", round(x), round(y)))

    def seleccionar_todo(self):
        pass

    def escribir(self, texto, cancelar=None):
        self.log.append(("escribe", texto))
        return True


class Cliente:
    def __init__(self, fn):
        self.fn = fn
        self.sistemas = []

    def preguntar(self, prov, modelo, clave, sistema, b64, mime, texto, preciso=False):
        self.sistemas.append(sistema)
        return self.fn(texto)


class EscuchaFalsa:
    def iniciar(self):
        return True

    def detener(self):
        pass


def _bot(plan, fn):
    d = tempfile.mkdtemp()
    os.environ["CLW_DATOS"] = d
    c = config.Config(os.path.join(d, "a.json"))
    c.poner_clave("claude", "sk-ant-x")
    c["guardar_capturas"] = False
    cliente = Cliente(fn)
    b = Bot(c, queue.Queue(), ocr=OCR(), cliente=cliente, acciones=Acciones())
    b.escucha = EscuchaFalsa()

    def estado(_config):
        return licencia.Estado(True, "ok", plan=plan)
    return b, cliente, estado


def _ia(texto):
    if texto.startswith("FASE: UBICAR"):
        return json.dumps({"hay_pregunta": True, "caja": [60, 40, 900, 330], "tipo": "opcion_unica"}), False
    if texto.startswith("FASE: REVISAR"):
        return json.dumps({"ok": True}), False
    for linea in texto.splitlines():
        if "París" in linea and linea.startswith("["):
            return json.dumps({"tipo": "opcion", "ids": [int(linea[1:linea.index("]")])]}), False
    raise AssertionError(texto)


def _medir(plan, sabor_valor):
    viejo_sabor = sabor.SABOR
    viejo_estado = licencia.estado
    sabor.SABOR = sabor_valor
    img, _, (px, py) = muestras.quiz_oscuro()
    capturas = {"todo": 0, "zona": 0, "revisar": 0, "segunda": 0}
    viejo_capturar, viejo_zona = motor.capturar, motor.capturar_zona
    viejo_revisar, viejo_segunda = cerebro.revisar, cerebro.segunda_opinion
    viejo_necesita = cerebro.necesita_revision
    viejo_bot_segunda = Bot._segunda_opinion
    b, cliente, estado = _bot(plan, _ia)
    try:
        licencia.estado = estado
        motor.capturar = lambda x, y: (capturas.__setitem__("todo", capturas["todo"] + 1) or img, 0, 0)
        motor.capturar_zona = lambda *a: (capturas.__setitem__("zona", capturas["zona"] + 1) or img)
        cerebro.revisar = lambda *a, **k: (capturas.__setitem__("revisar", capturas["revisar"] + 1) or cerebro.Plan(), "")
        cerebro.segunda_opinion = lambda *a, **k: (capturas.__setitem__("segunda", capturas["segunda"] + 1) or a[4], "ok")
        cerebro.necesita_revision = lambda plan, ej: True
        Bot._segunda_opinion = lambda self, tipo, datos: True
        # la primera captura la hace _trabajo antes de llamar a contestar; se reproduce aqui igual
        img, left, top = motor.capturar(px, py)
        plan_hecho, ej = b.contestar(img, left, top, px - left, py - top)
        return plan_hecho, ej, cliente, capturas
    finally:
        sabor.SABOR = viejo_sabor
        licencia.estado = viejo_estado
        motor.capturar, motor.capturar_zona = viejo_capturar, viejo_zona
        cerebro.revisar, cerebro.segunda_opinion = viejo_revisar, viejo_segunda
        cerebro.necesita_revision = viejo_necesita
        Bot._segunda_opinion = viejo_bot_segunda


def prueba_exclusive_una_captura_y_dos_llamadas_cortas():
    plan, ej, cliente, capturas = _medir("exclusive", "exclusive")
    assert ej.hecho["clic"] == 1, ej.hecho
    assert capturas["todo"] == 1, capturas
    assert capturas["zona"] == 0 and capturas["revisar"] == 0 and capturas["segunda"] == 0, capturas
    assert cliente.sistemas[0] is cerebro.SISTEMA_UBICAR_EXCLUSIVE, cliente.sistemas[0][:40]
    assert cliente.sistemas[1] is cerebro.SISTEMA_EXCLUSIVE, cliente.sistemas[1][:40]
    assert len(cliente.sistemas) == 2, len(cliente.sistemas)


def prueba_general_si_usa_revision_segunda_opinion_y_plano():
    plan, ej, cliente, capturas = _medir("pro", "general")
    assert ej.hecho["clic"] == 1, ej.hecho
    assert capturas["todo"] == 1 and capturas["zona"] >= 1, capturas   # la revision pide otra foto
    assert capturas["revisar"] >= 1 and capturas["segunda"] >= 1, capturas
    assert cliente.sistemas[0] is cerebro.SISTEMA_UBICAR
    assert cliente.sistemas[1] is cerebro.SISTEMA_CONTESTAR
    assert len(cerebro.SISTEMA_CONTESTAR) > len(cerebro.SISTEMA_EXCLUSIVE) * 1.8


def prueba_lo_complejo_cae_al_respaldo_y_lo_simple_no():
    """Canvas de opción múltiple/abierta va por la ruta corta; ALEKS, gráficas, etc. al respaldo. Los
    menús y el matching de Canvas (Windows, dentro de LockDown) también van por la ruta corta."""
    b = object.__new__(Bot)
    viejo = entrada.menus_por_accesibilidad
    try:
        entrada.menus_por_accesibilidad = lambda: False          # (navegador normal: hace falta la vista)
        for tipo in ("opcion_unica", "opcion_multiple", "verdadero_falso", "abierta", "completar", "numerica",
                     "audio_video", "otra"):
            assert not b._complejo_exclusive(cerebro.Ubicacion((0, 0, 10, 10), tipo)), tipo
        for tipo in ("graficar", "estadistica", "desplegable", "relacionar", "arrastrar", "ordenar", "matriz",
                     "juego"):
            assert b._complejo_exclusive(cerebro.Ubicacion((0, 0, 10, 10), tipo)), tipo
        assert b._complejo_exclusive(cerebro.Ubicacion((0, 0, 10, 10), "opcion_unica", respaldo=True))
        entrada.menus_por_accesibilidad = lambda: True           # (dentro de LockDown: accesibilidad)
        for tipo in ("desplegable", "relacionar"):
            esperado = False                                    # Windows y Mac, por la ruta corta
            assert b._complejo_exclusive(cerebro.Ubicacion((0, 0, 10, 10), tipo)) is esperado, tipo
    finally:
        entrada.menus_por_accesibilidad = viejo


def prueba_solo_el_encabezado_de_canvas_dispara():
    """EXCLUSIVE Windows: el filtro del clic sostenido solo acepta la franja del encabezado de Canvas."""
    viejo = entrada.encabezado_pregunta_canvas
    try:
        entrada.encabezado_pregunta_canvas = lambda x, y: (x, y) == (111, 222)
        b = object.__new__(Bot)
        assert b._solo_encabezado_canvas(111, 222)
        assert not b._solo_encabezado_canvas(5, 6)
    finally:
        entrada.encabezado_pregunta_canvas = viejo


def prueba_escucha_exclusive_filtra_y_general_no():
    """El filtro de la franja solo se activa en EXCLUSIVE (Windows y Mac); el general no cambia."""
    viejo_sabor = sabor.SABOR
    try:
        sabor.SABOR = "exclusive"
        d = tempfile.mkdtemp()
        os.environ["CLW_DATOS"] = d
        c = config.Config(os.path.join(d, "b.json"))
        c.poner_clave("claude", "sk-ant-x")
        real = Bot(c, queue.Queue(), ocr=OCR(), cliente=Cliente(_ia), acciones=Acciones())
        tiene = getattr(real.escucha, "al_validar", None)
        assert tiene is not None, "EXCLUSIVE filtra el clic sostenido en Windows y en Mac"
        sabor.SABOR = "general"
        general = Bot(c, queue.Queue(), ocr=OCR(), cliente=Cliente(_ia), acciones=Acciones())
        assert getattr(general.escucha, "al_validar", None) is None
    finally:
        sabor.SABOR = viejo_sabor


def _eventos(b):
    salida = []
    while True:
        try:
            salida.append(b.eventos.get_nowait())
        except queue.Empty:
            return salida


def prueba_candado_exclusive_bloquea_plan_pro():
    viejo_sabor, viejo_estado = sabor.SABOR, licencia.estado
    try:
        sabor.SABOR = "exclusive"
        b, _, estado = _bot("pro", _ia)
        licencia.estado = estado
        assert b.iniciar() is False and not b.activo
        ev = _eventos(b)
        assert ("actividad", licencia.MENSAJE_SABOR_EXCLUSIVE, "error") in ev, ev
    finally:
        sabor.SABOR, licencia.estado = viejo_sabor, viejo_estado


def prueba_candado_general_bloquea_plan_exclusive():
    viejo_sabor, viejo_estado = sabor.SABOR, licencia.estado
    try:
        sabor.SABOR = "general"
        b, _, estado = _bot("exclusive", _ia)
        licencia.estado = estado
        assert b.iniciar() is False and not b.activo
        ev = _eventos(b)
        assert ("actividad", licencia.MENSAJE_SABOR_GENERAL, "error") in ev, ev
    finally:
        sabor.SABOR, licencia.estado = viejo_sabor, viejo_estado


def prueba_candado_correcto_si_arranca():
    viejo_sabor, viejo_estado = sabor.SABOR, licencia.estado
    try:
        sabor.SABOR = "exclusive"
        b, _, estado = _bot("exclusive", _ia)
        licencia.estado = estado
        assert b.iniciar() is True and b.activo
        b.detener()
    finally:
        sabor.SABOR, licencia.estado = viejo_sabor, viejo_estado
