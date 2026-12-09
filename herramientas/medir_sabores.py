"""Mide la ruta de respuesta de los dos sabores con una IA simulada.

Uso: python herramientas/medir_sabores.py

No hay claves de IA en esta maquina: cada llamada simulada tarda un poco mas mientras mas tokens (prompt) lleva,
que es lo que cambia entre el prompt corto de EXCLUSIVE y el general. Cuenta tambien las llamadas a la IA y las
capturas de pantalla, que es lo que de verdad se recorta en la ruta enfocada.
"""

import json
import os
import queue
import statistics
import sys
import tempfile
import time

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(RAIZ, "app"))

from clw import config, cerebro, licencia, motor, muestras, sabor  # noqa: E402
from clw.bot import Bot  # noqa: E402
from clw.ocr import OCR  # noqa: E402


class Pantalla:
    def __init__(self):
        from PIL import ImageDraw
        self._dib = ImageDraw
        self.img, self.tarjetas, self.puntero = muestras.quiz_oscuro()
        self.log = []

    def clic(self, x, y, lento=False):
        # (la pantalla SI cambia al dar clic: asi el flujo general no repite ni revisa de mas)
        self._dib.Draw(self.img).ellipse((x - 8, y - 8, x + 8, y + 8), outline=(255, 255, 255), width=2)
        self.log.append(("clic", x, y))

    def seleccionar_todo(self):
        pass

    def escribir(self, texto, cancelar=None):
        self._dib.Draw(self.img).text((120, 180), str(texto), fill=(20, 20, 20))
        self.log.append(("escribe", texto))
        return True

    def tecla_abajo(self, vk):
        return False

    VK_ESCAPE = 0x1B
    Cancelado = type("Cancelado", (Exception,), {})


def _caja(x0, y0, x1, y1, t):
    return {"texto": t, "caja": (x0, y0, x1, y1), "cx": (x0 + x1) / 2, "cy": (y0 + y1) / 2}


def _campo(x0, y0, x1, y1):
    return {"caja": (x0, y0, x1, y1), "cx": (x0 + x1) / 2, "cy": (y0 + y1) / 2}


class Cliente:
    def __init__(self, escenario):
        self.escenario = escenario
        self.llamadas = 0
        self.caracteres = 0

    def preguntar(self, prov, modelo, clave, sistema, b64, mime, texto, preciso=False):
        self.llamadas += 1
        self.caracteres += len(sistema) + len(texto)
        # red + tokens: una llamada tarda mas si el prompt es mas grande
        time.sleep(0.55 + 0.00004 * (len(sistema) + len(texto)))
        if texto.startswith("FASE: UBICAR"):
            tipo = self.escenario
            return json.dumps({"hay_pregunta": True, "caja": [40, 20, 920, 620], "tipo": tipo}), False
        if texto.startswith("FASE: REVISAR") or texto.startswith("FASE: COMPROBAR") or texto.startswith("FASE: DESEMPATE"):
            if texto.startswith("FASE: REVISAR"):
                return json.dumps({"ok": True}), False
            return json.dumps({"tipo": "numerica", "respuesta": "75",
                               "acciones": [{"hacer": "escribir", "en": "C0", "texto": "75"}]}), False
        if self.escenario == "opcion_unica":
            return json.dumps({"tipo": "opcion_unica", "respuesta": "París",
                               "acciones": [{"hacer": "clic", "en": 1, "texto": "París"}]}), False
        if self.escenario == "abierta":
            return json.dumps({"tipo": "abierta", "respuesta": "1910",
                               "acciones": [{"hacer": "escribir", "en": "C0", "texto": "1910"}]}), False
        return json.dumps({"tipo": "numerica", "respuesta": "75", "calculo": "150/2",
                           "acciones": [{"hacer": "escribir", "en": "C0", "texto": "75"}]}), False


def _datos(escenario):
    if escenario == "opcion_unica":
        return ([_caja(100, 140, 460, 200, "Madrid"), _caja(490, 140, 850, 200, "París"),
                 _caja(100, 220, 460, 280, "Roma"), _caja(490, 220, 850, 280, "Berlín")], [])
    return ([_caja(100, 80, 850, 110, "Pregunta de prueba")], [_campo(100, 160, 600, 210)])


def _una_medicion(sabor_valor, escenario):
    viejo_sabor = sabor.SABOR
    sabor.SABOR = sabor_valor
    p = Pantalla()
    d = tempfile.mkdtemp()
    os.environ["CLW_DATOS"] = d
    c = config.Config(os.path.join(d, "a.json"))
    c.poner_clave("claude", "sk-ant-x")
    c["guardar_capturas"] = False
    c["comprobar"] = True
    cli = Cliente(escenario)
    b = Bot(c, queue.Queue(), ocr=OCR(), cliente=cli, acciones=p)
    b.ocr = object()                       # (sin OCR real: se le da la lista ya hecha)
    cajas, campos = _datos(escenario)
    capturas = {"todo": 0, "zona": 0}
    viejo_capturar, viejo_zona = motor.capturar, motor.capturar_zona
    viejo_leer, viejo_plano, viejo_estado = cerebro.leer, cerebro.plano_de, licencia.estado

    def leer(*a, **k):
        time.sleep(0.18)                   # leer de cerca cuesta un poco (OCR + campos)
        return cajas, campos

    def plano(*a, **k):
        time.sleep(0.25)                   # buscar el plano cartesiano es extra
        return {"x": None, "y": None, "rango": {}, "lineas": {}}

    try:
        licencia.estado = lambda _c: licencia.Estado(True, "ok", plan="exclusive" if sabor_valor == "exclusive" else "pro")
        motor.capturar = lambda x, y: (capturas.__setitem__("todo", capturas["todo"] + 1) or p.img, 0, 0)
        motor.capturar_zona = lambda *a: (capturas.__setitem__("zona", capturas["zona"] + 1) or p.img)
        cerebro.leer, cerebro.plano_de = leer, plano
        img, left, top = motor.capturar(*p.puntero)
        t0 = time.perf_counter()
        plan, ej = b.contestar(img, left, top, p.puntero[0], p.puntero[1], 1.0)
        total = time.perf_counter() - t0
        return {"segundos": total, "llamadas": cli.llamadas, "capturas": capturas["todo"] + capturas["zona"],
                "caracteres": cli.caracteres, "hecho": dict(ej.hecho) if ej else {}}
    finally:
        sabor.SABOR = viejo_sabor
        motor.capturar, motor.capturar_zona = viejo_capturar, viejo_zona
        cerebro.leer, cerebro.plano_de = viejo_leer, viejo_plano
        licencia.estado = viejo_estado


def main():
    print("Medicion de la ruta (IA simulada; 3 corridas, se muestra el promedio)\n")
    print(f"{'sabor':10} {'escenario':14} {'llamadas':>8} {'capturas':>8} {'caracteres':>10} {'segundos':>9}")
    for escenario in ("opcion_unica", "abierta", "numerica"):
        for s in ("general", "exclusive"):
            corridas = [_una_medicion(s, escenario) for _ in range(3)]
            seg = statistics.mean(r["segundos"] for r in corridas)
            print(f"{s:10} {escenario:14} {corridas[-1]['llamadas']:8d} {corridas[-1]['capturas']:8d} "
                  f"{corridas[-1]['caracteres']:10d} {seg:9.2f}")
    print("\nObjetivo de EXCLUSIVE en Canvas: 2 a 4 s. La latencia real depende de la red y del proveedor de IA.")


if __name__ == "__main__":
    main()
