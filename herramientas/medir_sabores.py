"""Mide la ruta de respuesta de los dos sabores.

Uso: python herramientas/medir_sabores.py            (IA simulada, como antes)
     python herramientas/medir_sabores.py --real     (captura y OCR reales en esta Mac)

Sin --real no hay claves de IA en esta maquina: cada llamada simulada tarda un poco mas mientras mas tokens
(prompt) lleva, que es lo que cambia entre el prompt corto de EXCLUSIVE y el general.

Con --real se mide lo local de verdad: captura de pantalla, OCR (Vision/Tesseract), preparacion de la imagen,
revision del plan y el tiempo de mostrar la respuesta. Si hay una clave de IA configurada se usa la real; si no,
se reporta la IA como 0 s y el total es solo lo local. No guarda ninguna imagen.
"""

import argparse
import json
import os
import queue
import statistics
import sys
import tempfile
import time

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(RAIZ, "app"))

from clw import config, cerebro, licencia, motor, muestras, plataforma, sabor  # noqa: E402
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


class AccionesMedida:
    """Clics/teclas con los mismos tiempos que la entrada real de Mac, sin mover el mouse."""

    VK_ESCAPE = 0x1B
    Cancelado = type("Cancelado", (Exception,), {})

    def clic(self, x, y, lento=False):
        time.sleep(0.23 if lento else 0.08)

    def seleccionar_todo(self):
        pass

    def escribir(self, texto, cancelar=None):
        time.sleep(0.018 * len(str(texto)))
        return True

    def tecla_abajo(self, vk):
        return False


def _imagen_escenario(escenario):
    """Imagen tipo Canvas al tamaño de una region Retina (lado mayor ~2400 px), sin guardar nada."""
    from PIL import Image
    if escenario == "opcion_unica":
        img, _, puntero = muestras.quiz_oscuro()
    else:
        img, _, puntero = muestras.formulario_claro()
    k = 2400.0 / max(img.size)
    if k > 1:
        img = img.resize((max(1, int(img.width * k)), max(1, int(img.height * k))), Image.LANCZOS)
    return img, (puntero[0] * k, puntero[1] * k), k


def _datos_para(escenario, cajas, campos):
    if escenario == "opcion_unica" and cajas:
        i = next((j for j, c in enumerate(cajas) if 0 < len(c["texto"]) <= 60), 0)
        return {"tipo": "opcion_unica", "respuesta": cajas[i]["texto"],
                "acciones": [{"hacer": "clic", "en": i, "texto": cajas[i]["texto"]}]}
    texto = "75" if escenario == "numerica" else "1910"
    return {"tipo": escenario if escenario != "abierta" else "abierta", "respuesta": texto,
            "acciones": [{"hacer": "escribir", "en": "C0", "texto": texto}]}


def _ocr_real(escenario, sabor_valor, ocr):
    """(captura, ocr_antes, ocr_despues, preparar, plan, mostrar) en segundos."""
    img, (px, py), zoom = _imagen_escenario(escenario)
    recorte = img
    # captura real (solo el tiempo; el examen de Canvas no esta abierto en esta Mac)
    try:
        t = time.perf_counter()
        if plataforma.MAC:
            motor.capturar(img.width // zoom, img.height // zoom)
        else:
            motor.capturar(px / zoom, py / zoom)
        captura = time.perf_counter() - t
    except Exception:
        captura = 0.0

    # OCR "antes": la captura Retina completa, como hacia 2.18.5
    t = time.perf_counter()
    cajas, campos = cerebro.leer(recorte, px, py, zoom, ocr, ())
    antes = time.perf_counter() - t
    if not cajas:
        cajas = _datos(escenario)[0]
        campos = _datos(escenario)[1]

    # OCR "despues": copia reducida, como la ruta EXCLUSIVE en Mac
    despues, cajas2, campos2 = antes, cajas, campos
    if sabor_valor == "exclusive" and plataforma.MAC:
        from clw.bot import LADO_OCR_MAC, _escalar_cajas
        from PIL import Image
        lado = max(recorte.width, recorte.height)
        if lado > LADO_OCR_MAC:
            f = LADO_OCR_MAC / lado
            reducida = recorte.resize((max(1, int(recorte.width * f)), max(1, int(recorte.height * f))),
                                      Image.LANCZOS)
            t = time.perf_counter()
            cajas2, campos2 = cerebro.leer(reducida, px * f, py * f, zoom * f, ocr, ())
            despues = time.perf_counter() - t
            cajas2, campos2 = _escalar_cajas(cajas2, 1 / f), _escalar_cajas(campos2, 1 / f)

    t = time.perf_counter()
    b64, mime, s, tam = cerebro.preparar_imagen(recorte, campos2, puntero=(px, py), cajas=cajas2,
                                                 controles=(), lado=1280, tokens=1280)
    preparar = time.perf_counter() - t

    t = time.perf_counter()
    datos = _datos_para(escenario, cajas2, campos2)
    plan = cerebro.planear(datos, cajas2, campos2, s, recorte, zoom, (), ocr, None)
    planear = time.perf_counter() - t
    t = time.perf_counter()
    ej = cerebro.Ejecutor(AccionesMedida(), 0, 0, (0, 0, recorte.width, recorte.height),
                          foto=lambda: None, foto_todo=lambda: None, ocr=ocr, zoom=zoom)
    if plan.pasos:
        ej.correr(plan.pasos)
    mostrar = time.perf_counter() - t
    return {"captura": captura, "antes": antes, "despues": despues, "preparar": preparar,
            "planear": planear, "mostrar": mostrar, "pasos": len(plan.pasos), "hecho": dict(ej.hecho)}


def _hay_clave():
    try:
        c = config.Config()
        return any(bool(c.clave(p)) for p in ("claude", "gemini", "openai"))
    except Exception:
        return False


def _real():
    from clw import plataforma
    o = OCR()
    print("Modo REAL en esta Mac: captura real + OCR real (%s)." % getattr(o, "motor", "?"))
    print("IA: %s\n" % ("clave configurada" if _hay_clave() else "sin clave -> 0 s (solo se mide lo local)"))
    print(f"{'sabor':10} {'escenario':14} {'captura':>8} {'OCR antes':>9} {'OCR ahora':>9} "
          f"{'preparar':>9} {'planear':>8} {'mostrar':>8} {'TOTAL':>8}")
    for escenario in ("opcion_unica", "abierta", "numerica"):
        for s in ("general", "exclusive"):
            viejo = sabor.SABOR
            sabor.SABOR = s
            try:
                corridas = [_ocr_real(escenario, s, o) for _ in range(5)]
            finally:
                sabor.SABOR = viejo
            m = {k: statistics.mean(r[k] for r in corridas) for k in ("captura", "antes", "despues",
                                                                      "preparar", "planear", "mostrar")}
            # el total usa la etapa de OCR que de verdad corre en ese sabor
            total = m["captura"] + (m["despues"] if s == "exclusive" else m["antes"]) + m["preparar"] \
                + m["planear"] + m["mostrar"]
            print(f"{s:10} {escenario:14} {m['captura']:8.2f} {m['antes']:9.2f} {m['despues']:9.2f} "
                  f"{m['preparar']:9.2f} {m['planear']:8.2f} {m['mostrar']:8.2f} {total:8.2f}")
    print("\nSin clave de IA el TOTAL es solo lo local (no incluye ubicar ni contestar con la IA).")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--real", action="store_true", help="captura y OCR reales en esta Mac")
    args = ap.parse_args()
    if args.real:
        _real()
        return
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
