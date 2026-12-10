"""Autoprueba del .exe ya armado: 'RtkAudUService64.exe --autoprueba <carpeta>'.

Revisa OCR, motor, proveedores (con un servidor falso), cifrado, interfaz y, si hay escritorio,
una prueba de punta a punta: clic sostenido de verdad, captura, IA falsa, clic y escritura en ventanas de prueba.
Guarda resultado.json y capturas PNG. Sale con 0 si todo lo obligatorio salio bien.
"""

import json
import os
import sys
import tempfile
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler

from . import sabor

RESULTADOS = {}
OBLIGATORIAS = ("ocr", "motor", "proveedores", "cifrado", "interfaz", "ventana",
                "navegador")    # preguntas como ALEKS, Kahoot y quizzes en Chrome de verdad: si no, no se publica
if sys.platform == "darwin":
    OBLIGATORIAS += ("red",)       # en Mac los certificados de internet vienen dentro de la app
    OBLIGATORIAS += ("e2e",)       # la Mac es lo mas importante: si no contesta de punta a punta, no se publica
if sabor.es_exclusive():
    # el sabor enfocado es para Canvas LMS: el e2e general (ALEKS, graficas, juegos) se corre y se reporta,
    # pero no tumba el instalador EXCLUSIVE. En el navegador si corren las pruebas de Canvas.
    OBLIGATORIAS = tuple(n for n in OBLIGATORIAS if n != "e2e")

# Canvas LMS: casillas (varias respuestas), completar y menus desplegables
NAVEGADOR_EXCLUSIVE = ("casillas", "completar", "menus")
# se reportan aparte (dependen de la barra de tareas y del escritorio de la maquina de pruebas):
# bandeja, juego, reabrir, e2e, cpu, rendimiento


def _paso(nombre, fn):
    t = time.time()
    try:
        detalle = fn()
        RESULTADOS[nombre] = {"ok": True, "seg": round(time.time() - t, 2), "detalle": detalle}
    except Exception as e:
        RESULTADOS[nombre] = {"ok": False, "seg": round(time.time() - t, 2), "error": f"{type(e).__name__}: {e}",
                              "traza": traceback.format_exc()[-1500:]}


# ---------------------------------------------------------------- IA falsa local

class _IAFalsa(BaseHTTPRequestHandler):
    elegir = None   # funcion(texto_del_pedido) -> str JSON de respuesta
    pedidos = 0

    def log_message(self, *a):
        pass

    def do_GET(self):
        self._enviar(200, {"data": [], "models": []})

    def do_POST(self):
        _IAFalsa.pedidos += 1
        largo = int(self.headers.get("content-length") or 0)
        cuerpo = json.loads(self.rfile.read(largo) or b"{}")
        texto = ""
        try:
            if "messages" in cuerpo and isinstance(cuerpo["messages"][0].get("content"), list):
                texto = cuerpo["messages"][0]["content"][1]["text"]
            elif "contents" in cuerpo:
                texto = cuerpo["contents"][0]["parts"][1]["text"]
            else:
                texto = cuerpo["messages"][1]["content"][0]["text"]
        except Exception:
            pass
        if (cuerpo.get("thinking") or {}).get("type") == "disabled" and cuerpo.get("model") == "modelo-terco":
            return self._enviar(400, {"type": "error", "error": {"type": "invalid_request_error",
                                                                 "message": "thinking.type.disabled is not supported"}})
        salida = _IAFalsa.elegir(texto) if _IAFalsa.elegir else '{"tipo":"ninguna"}'
        if "contents" in cuerpo:
            return self._enviar(200, {"candidates": [{"content": {"parts": [{"text": salida}]}, "finishReason": "STOP"}]})
        if "max_completion_tokens" in cuerpo:
            return self._enviar(200, {"choices": [{"message": {"content": salida}, "finish_reason": "stop"}]})
        return self._enviar(200, {"content": [{"type": "text", "text": salida}], "stop_reason": "end_turn"})

    def _enviar(self, estado, datos):
        crudo = json.dumps(datos).encode()
        self.send_response(estado)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(crudo)))
        self.end_headers()
        self.wfile.write(crudo)


def _servidor_ia():
    from .servidor_local import abrir
    srv = abrir(_IAFalsa)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    for p in ("CLAUDE", "GEMINI", "OPENAI"):
        os.environ[f"CLW_API_{p}"] = base
    os.environ["NO_PROXY"] = os.environ["no_proxy"] = "127.0.0.1,localhost"
    return srv


def _lineas(texto):
    out = []
    for l in texto.splitlines():
        if l.startswith("[") and "]" in l and "(" in l:
            ident = l[1:l.index("]")]
            x, y = l.split("(")[1].split(")")[0].split(",")
            out.append((ident, int(x), int(y), l[l.index(")") + 2:]))
    return out


def _buscar(texto, fragmento, campos=False):
    for ident, x, y, t in _lineas(texto):
        if ident.startswith("C") == campos and fragmento.lower() in t.lower():
            return ident
    return None


def _puntero(texto):
    import re
    m = re.search(r"esta en \((\d+),(\d+)\)", texto)
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)


def _id(texto, fragmento):
    i = _buscar(texto, fragmento)
    return int(i) if i is not None else -1


def _fases(contestar, tipo="otra", revisar=None, ancho=760, alto=440):
    """IA falsa de NO LIMIT 2.0: UBICAR (caja alrededor del puntero), CONTESTAR y REVISAR."""
    def elegir(t):
        if t.startswith("FASE: UBICAR"):
            x, y = _puntero(t)
            return json.dumps({"hay_pregunta": True, "caja": [max(0, x - 260), max(0, y - 140), x + ancho, y + alto],
                               "tipo": tipo})
        if t.startswith("FASE: REVISAR"):
            return json.dumps(revisar(t) if revisar else {"ok": True})
        return json.dumps(contestar(t))
    return elegir


# ---------------------------------------------------------------- pruebas

class _Acciones:
    VK_ESCAPE = 0x1B

    class Cancelado(Exception):
        pass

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


def p_ocr():
    from .ocr import OCR
    o = OCR()
    assert o.disponible, "no hay OCR disponible"
    idiomas = o.idiomas()
    assert "spa" in idiomas, f"falta espanol: {idiomas}"
    det = {"motor": o.motor, "idiomas": idiomas}
    if o.exe:
        det.update(exe=o.exe, tessdata=o.tessdata)
    return det


def p_motor():
    from . import motor, muestras
    from .ocr import OCR
    o = OCR()
    det = {}
    img, tarjetas, (px, py) = muestras.quiz_oscuro()
    res = motor.procesar(img, px, py, lambda b, m, t: (json.dumps({"tipo": "opcion", "ids": [int(_buscar(t, "París"))]}), False), 1.0, o)
    acc = _Acciones()
    motor.ejecutar(res, 0, 0, acciones=acc)
    c = tarjetas["París"]
    assert acc.log and c[0] <= acc.log[0][1] <= c[2] and c[1] <= acc.log[0][2] <= c[3], acc.log
    det["quiz"] = acc.log

    img, cajitas, (px, py) = muestras.cajitas_mate()
    res = motor.procesar(img, px, py, lambda b, m, t: (json.dumps({"tipo": "abierta", "respuestas": [
        {"campo": "C0", "texto": "13/12"}, {"campo": "C1", "texto": "5/13"}, {"campo": "C2", "texto": "√3/2"}]}), False), 1.0, o)
    acc = _Acciones()
    motor.ejecutar(res, 0, 0, acciones=acc)
    clics = [a for a in acc.log if a[0] == "clic"]
    assert len(clics) == 3, acc.log
    for a, caja in zip(clics, cajitas):
        assert caja[0] <= a[1] <= caja[2] and caja[1] <= a[2] <= caja[3], (a, caja)
    det["cajitas"] = acc.log
    return det


def p_proveedores():
    from .proveedores import ClienteIA, validar_clave
    _IAFalsa.elegir = lambda t: '{"tipo":"opcion","ids":[0]}'
    cli = ClienteIA()
    out = {}
    for prov, modelo in (("claude", "modelo-terco"), ("gemini", "gemini-flash-latest"), ("openai", "gpt-6-luna")):
        texto, cortado = cli.preguntar(prov, modelo, "clave", "sis", "QUJD", "image/png", "hola")
        assert '"ids"' in texto, (prov, texto)
        out[prov] = texto
        assert validar_clave(prov, "clave") is None
    return out


def p_cifrado():
    from . import config
    v = config.proteger("sk-ant-prueba")
    assert config.desproteger(v) == "sk-ant-prueba"
    if sys.platform == "win32":
        assert v.startswith("dpapi:"), v[:10]
    if sys.platform == "darwin":
        assert v.startswith("mac:"), v[:10]
        assert config.desproteger(config.proteger("otra")) == "otra"
    return v[:6]


def p_red():
    """Una pregunta de verdad por internet con los certificados que trae la app (Mac)."""
    import ssl
    import urllib.error
    import urllib.request
    from . import proveedores, version
    det = {"cert": os.environ.get("SSL_CERT_FILE"), "openssl": ssl.OPENSSL_VERSION}

    def pedir(url, nombre, contexto=proveedores._CTX):
        # Lo que se prueba es el candado (los certificados): si el servidor contesta, aunque sea con un error
        # (GitHub da 403 cuando muchas pruebas le preguntan a la vez, Google da 403 sin clave), el candado sirvio.
        # Un certificado malo truena antes, con URLError / SSLError.
        try:
            kw = {"context": contexto} if contexto is not None else {}
            with urllib.request.urlopen(urllib.request.Request(url, headers={"user-agent": "no-limit"}), timeout=20,
                                        **kw) as r:
                det[nombre] = r.status
        except urllib.error.HTTPError as e:
            det[nombre] = e.code
    pedir(f"https://api.github.com/repos/{version.REPO}", "github")
    pedir("https://generativelanguage.googleapis.com/v1beta/models", "google")
    pedir(f"https://api.github.com/repos/{version.REPO}", "sin_contexto", contexto=None)   # (como lo usa la actualizacion)
    return det


def p_interfaz(salida):
    from . import config
    from .ui.vistas import Interfaz

    class App:
        def __init__(self):
            self.ui = None

        def iniciar(self):
            self.ui.evento_bot(("estado", "activo"))

        def detener(self):
            self.ui.evento_bot(("estado", "apagado"))

        def __getattr__(self, n):
            return lambda *a, **k: ""

    class Reloj:
        t = 100.0

        def __call__(self):
            return self.t

    def foto(ui, reloj, nombre, seg=0.0):
        fin = reloj.t + seg
        while reloj.t < fin:
            reloj.t = min(fin, reloj.t + 1 / 30)
            ui.render()
        ui.render().convert("RGB").save(os.path.join(salida, nombre + ".png"))

    d = tempfile.mkdtemp()
    hechas = []
    for escala in (1.0, 1.5):
        c = config.Config(os.path.join(d, f"a{escala}.json"))
        reloj = Reloj()
        app = App()
        ui = Interfaz(c, app, escala, reloj=reloj)
        app.ui = ui
        foto(ui, reloj, f"ui_{escala}_inicio")
        c.poner_clave("claude", "sk-ant-x")
        ui.inyectar()
        foto(ui, reloj, f"ui_{escala}_encendiendo", 0.3)
        foto(ui, reloj, f"ui_{escala}_anillo", 0.35)
        foto(ui, reloj, "_", 0.6)
        assert ui.debe_esconder(), "despues de INYECTAR la ventana debe irse junto al reloj"
        ui.evento_bot(("actividad", "Marcó: Canberra", "ok"))
        foto(ui, reloj, f"ui_{escala}_activo", 0.6)
        ui.capa = "modelos"
        foto(ui, reloj, f"ui_{escala}_modelos", 0.3)
        ui.capa = None
        ui.pantalla = "ajustes"
        foto(ui, reloj, f"ui_{escala}_ajustes")
        ui.abrir_clave("gemini")
        foto(ui, reloj, f"ui_{escala}_clave", 0.4)
        hechas.append(escala)
    try:
        os.remove(os.path.join(salida, "_.png"))
    except OSError:
        pass
    return hechas


def _ventana_y_e2e(salida):
    """Abre la ventana real y hace la prueba de punta a punta en el mismo hilo de Tk."""
    import queue
    import tkinter as tk
    from PIL import Image, ImageGrab, ImageTk

    from . import config, entrada, motor, muestras
    from .bot import Bot
    from .ui.ventana import Ventana

    d = tempfile.mkdtemp()
    os.environ["CLW_DATOS"] = d
    c = config.Config(os.path.join(d, "ajustes.json"))
    c.poner_clave("claude", "sk-ant-prueba")
    bot = Bot(c, queue.Queue())
    if sabor.es_exclusive() and sys.platform == "win32":
        # Esta prueba usa ventanas de Tk (no Canvas dentro de LockDown): se quita el filtro de la franja
        # del encabezado para que el clic sostenido de verdad siga probando el resto del recorrido.
        bot.escucha.al_validar = None
    v = Ventana(c, bot, motor.factor_zoom())
    root = v.root
    estado = {"fase": "ventana", "fin": False}
    pruebas = {}

    def copiar_revision(nombre):
        import shutil
        for f in ("ultima_captura.png", "ultima_revision.png"):
            origen = os.path.join(d, "revision", f)
            if os.path.exists(origen):
                shutil.copy(origen, os.path.join(salida, f"{nombre}_{f}"))

    def grab_ventana(nombre, w=None):
        w = w or root
        w.update()
        x, y = w.winfo_rootx(), w.winfo_rooty()
        im = ImageGrab.grab(bbox=(x, y, x + w.winfo_width(), y + w.winfo_height()), all_screens=True)
        im.save(os.path.join(salida, nombre + ".png"))
        return im

    cpu = {}

    def grab_seguro(nombre, w=None):
        try:
            grab_ventana(nombre, w)
        except Exception:
            pass

    def medir_cpu(nombre, seg, despues):
        """% de un nucleo que usa NO LIMIT (todos sus hilos) durante 'seg' segundos."""
        t0, c0 = time.time(), time.process_time()

        def fin():
            cpu[nombre] = round(100 * (time.process_time() - c0) / max(0.001, time.time() - t0), 2)
            despues()
        root.after(int(seg * 1000), fin)

    def paso_ventana():
        try:
            im = grab_ventana("ventana_inicio")
            claros = sum(1 for p in im.convert("L").getdata() if p > 200)
            RESULTADOS["ventana"] = {"ok": claros > 500, "detalle": {"tam": im.size, "pixeles_claros": claros,
                                                                     "escala": v.e, "bandeja": v.en_bandeja()}}
            medir_cpu("ventana_al_frente", 2.0, paso_rendimiento)
        except Exception as e:
            RESULTADOS["ventana"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            terminar()

    # -------- que no se trabe: cuanto tarda cada cuadro (dibujar + pegar en la ventana de verdad)
    def paso_rendimiento():
        tiempos = {}

        def cuadro(accion=None):
            t0 = time.perf_counter()
            if accion:
                accion()                    # el mouse: la ventana repinta solo si algo cambio
            else:
                v._pintar()
            root.update_idletasks()
            return (time.perf_counter() - t0) * 1000

        def anotar(nombre, ts):
            ts = sorted(ts)
            tiempos[nombre] = {"prom": round(sum(ts) / len(ts), 2), "p90": round(ts[int(len(ts) * .9) - 1], 2),
                               "max": round(ts[-1], 2), "n": len(ts)}

        def durante(seg):
            ts, fin = [], time.time() + seg
            while time.time() < fin:
                ts.append(cuadro())
            return ts

        try:
            E = v.e
            puntos = [(190, 295), (190, 204), (60, 566), (190, 120), (320, 470), (300, 204), (190, 295), (20, 590)]
            ts = [cuadro(lambda p=p: v._raton(v.ui.mover(p[0] + i % 3, p[1]))) for i in range(6) for p in puntos]
            anotar("mouse_principal", ts)
            v._raton(v.ui.salir())
            anotar("quieta_animada", durante(0.6))
            v.ui._accion("ajustes")
            anotar("transicion_ajustes", durante(0.35))
            puntos = [(300, 157), (300, 215), (320, 372), (320, 448), (60, 566), (60, 30), (190, 520)]
            anotar("mouse_ajustes", [cuadro(lambda p=p: v._raton(v.ui.mover(p[0], p[1] + i % 2))) for i in range(6)
                                     for p in puntos])
            v.ui._accion("volver")
            durante(0.35)
            v.ui._accion("modelo")
            anotar("hoja_abriendo", durante(0.3))
            anotar("mouse_hoja", [cuadro(lambda y=y: v._raton(v.ui.mover(190, y))) for y in range(240, 590, 9)])
            v.ui._accion("cerrar_capa")
            v._raton(v.ui.salir())
            durante(0.2)
            peor = max(t["p90"] for t in tiempos.values())
            RESULTADOS["rendimiento"] = {"ok": peor < 33, "detalle": {"escala": E, "ms": tiempos}}
        except Exception as e:
            RESULTADOS["rendimiento"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
        root.after(200, paso_inyectar)

    def paso_inyectar():
        v.ui.inyectar()                     # como tocar el boton
        root.after(300, lambda: grab_seguro("ventana_encendiendo"))
        root.after(2300, paso_escondida)

    def paso_escondida():
        try:
            det = {"activo": bot.activo, "visible": v.visible, "estado_tk": root.state(),
                   "bandeja": v.en_bandeja()}          # ya no hay icono junto al reloj (delat en LockDown Browser)
            RESULTADOS["bandeja"] = {"ok": bool(bot.activo and not v.visible and det["estado_tk"] == "withdrawn"
                                                and not det["bandeja"]), "detalle": det}
        except Exception as e:
            RESULTADOS["bandeja"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
        medir_cpu("escondida_y_activa", 3.0, e2e_opcion)

    # -------- E2E 1: opcion multiple
    def e2e_opcion():
        try:
            img, tarjetas, (qx, qy) = muestras.quiz_oscuro()
            top = tk.Toplevel(root)
            top.title("Prueba opcion")
            top.geometry(f"{img.width}x{img.height}+0+0")
            top.attributes("-topmost", True)
            foto = ImageTk.PhotoImage(img)
            lbl = tk.Label(top, image=foto, bd=0)
            lbl.image = foto
            lbl.place(x=0, y=0)
            clics = []
            lbl.bind("<Button-1>", lambda e: clics.append((e.x, e.y)))
            top.update()
            _IAFalsa.elegir = lambda t: json.dumps({"tipo": "opcion", "ids": [int(_buscar(t, "París") or 0)]})
            ox, oy = lbl.winfo_rootx(), lbl.winfo_rooty()
            threading.Thread(target=_mantener_clic, args=(ox + qx, oy + qy), daemon=True).start()
            inicio = time.time()

            def revisar():
                c = tarjetas["París"]
                buenos = [p for p in clics if c[0] <= p[0] <= c[2] and c[1] <= p[1] <= c[3]]
                if (buenos and not bot._ocupado.locked()) or time.time() - inicio > 40:
                    pruebas["opcion"] = {"ok": bool(buenos), "clics": clics, "esperado": c,
                                         "actividad": list(v.ui.actividad)}
                    copiar_revision("opcion")
                    try:
                        grab_ventana("e2e_opcion", top)
                    except Exception:
                        pass
                    top.destroy()
                    root.after(300, e2e_escribir)
                else:
                    root.after(200, revisar)
            root.after(500, revisar)
        except Exception as e:
            pruebas["opcion"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_escribir)

    # -------- E2E 2: escribir en un campo de texto de Tk (con acentos)
    def e2e_escribir():
        try:
            top = tk.Toplevel(root)
            top.title("Prueba escribir")
            top.geometry("820x360+0+0")
            top.configure(bg="white")
            top.attributes("-topmost", True)
            tk.Label(top, text="1. ¿Cuánto es dos más dos?", font=("Arial", 20), bg="white", fg="#222").place(x=40, y=40)
            ent = tk.Entry(top, font=("Arial", 18), relief="solid", bd=1, fg="#888")
            ent.insert(0, "Escriba su respuesta")
            ent.place(x=40, y=110, width=600, height=44)
            diag = {"teclas": [], "foco": [], "clics": []}
            top.bind("<Key>", lambda e: diag["teclas"].append((e.keysym, e.char)) if len(diag["teclas"]) < 60 else None)
            ent.bind("<FocusIn>", lambda e: diag["foco"].append("entry"), add="+")
            ent.bind("<Button-1>", lambda e: diag["clics"].append((e.x, e.y)), add="+")
            top.update()

            def elegir(t):
                campo = _buscar(t, "", campos=True) or _buscar(t, "Escriba")
                obj = campo if (campo or "").startswith("C") else int(campo or 0)
                diag["ia_campo"] = obj
                return json.dumps({"tipo": "abierta", "respuestas": [{"campo": obj, "texto": ESPERADO}]})
            _IAFalsa.elegir = elegir
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            diag["entry_pantalla"] = (ent.winfo_rootx(), ent.winfo_rooty(), ent.winfo_width(), ent.winfo_height())
            threading.Thread(target=_mantener_clic, args=(lx + 120, ly + 55), daemon=True).start()
            inicio = time.time()

            def revisar():
                # (NO LIMIT 2.0 revisa despues de escribir: se espera a que termine antes de la siguiente prueba)
                if (ESPERADO in ent.get() and not bot._ocupado.locked()) or time.time() - inicio > 40:
                    time.sleep(0.3)
                    pruebas["escribir_tk"] = {"ok": ESPERADO in ent.get(), "exacto": ent.get() == ESPERADO,
                                              "texto": ent.get(), "diag": diag, "actividad": list(v.ui.actividad)[:2]}
                    copiar_revision("escribir_tk")
                    try:
                        grab_ventana("e2e_escribir_tk", top)
                    except Exception:
                        pass
                    top.destroy()
                    root.after(300, e2e_nativo)
                else:
                    root.after(200, revisar)
            root.after(500, revisar)
        except Exception as e:
            pruebas["escribir_tk"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_nativo)

    # -------- E2E 3: escribir en un campo nativo de Windows (como los de los navegadores)
    def e2e_nativo():
        try:
            top = tk.Toplevel(root)
            top.title("Prueba nativo")
            top.geometry("820x360+0+0")
            top.configure(bg="white")
            top.attributes("-topmost", True)
            tk.Label(top, text="2. ¿Cómo se dice hola en inglés?", font=("Arial", 20), bg="white", fg="#222").place(x=40, y=40)
            top.update()
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            hwnd = _edit_nativo(lx + 40, ly + 110, 600, 44, "Escriba su respuesta")
            diag = {"hwnd": hwnd}

            def elegir(t):
                campo = _buscar(t, "", campos=True) or _buscar(t, "Escriba")
                obj = campo if (campo or "").startswith("C") else int(campo or 0)
                diag["ia_campo"] = obj
                return json.dumps({"tipo": "abierta", "respuestas": [{"campo": obj, "texto": ESPERADO}]})
            _IAFalsa.elegir = elegir
            # el Ctrl + clic va sobre la caja nativa (si se pica la ventana de Tk, esa se pone encima)
            threading.Thread(target=_mantener_clic, args=(lx + 500, ly + 132), daemon=True).start()
            inicio = time.time()

            def revisar():
                texto = _texto_nativo(hwnd)
                if (ESPERADO in texto and not bot._ocupado.locked()) or time.time() - inicio > 40:
                    pruebas["escribir_nativo"] = {"ok": ESPERADO in texto, "exacto": texto == ESPERADO, "texto": texto,
                                                  "diag": diag, "actividad": list(v.ui.actividad)[:2]}
                    copiar_revision("escribir_nativo")
                    try:
                        grab_ventana("e2e_escribir_nativo", top)
                    except Exception:
                        pass
                    _cerrar_nativo(hwnd)
                    top.destroy()
                    root.after(300, e2e_casillas)
                else:
                    root.after(200, revisar)
            root.after(500, revisar)
        except Exception as e:
            pruebas["escribir_nativo"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_casillas)

    def ventana_prueba(titulo, w, h):
        top = tk.Toplevel(root)
        top.title(titulo)
        top.geometry(f"{w}x{h}+0+0")
        top.configure(bg="white")
        top.attributes("-topmost", True)
        return top

    def esperar(nombre, listo, detalle, despues, top, limite=45, minimo=0.0):
        inicio = time.time()

        def revisar():
            t = time.time() - inicio
            ocupado = bot._ocupado.locked()
            if (t >= minimo and listo() and not ocupado) or t > limite:
                time.sleep(0.2)
                det = detalle()
                det["actividad"] = list(v.ui.actividad)[:3]
                det["seg"] = round(t, 1)
                pruebas[nombre] = det
                copiar_revision(nombre)
                grab_seguro("e2e_" + nombre, top)
                top.destroy()
                root.after(300, despues)
            else:
                root.after(250, revisar)
        root.after(800, revisar)

    # -------- E2E 4: casillas (seleccion multiple): las dos correctas, ninguna de mas
    def e2e_casillas():
        try:
            top = ventana_prueba("Prueba casillas", 820, 420)
            tk.Label(top, text="4. Selecciona los colores primarios", font=("Arial", 20), bg="white",
                     fg="#222").place(x=40, y=30)
            vars_ = {}
            for i, t in enumerate(["Rojo", "Verde", "Azul", "Gato"]):
                var = tk.IntVar(value=0)
                tk.Checkbutton(top, text=t, variable=var, font=("Arial", 18), bg="white", activebackground="white",
                               highlightthickness=0).place(x=60, y=90 + i * 60)
                vars_[t] = var
            top.update()
            _IAFalsa.elegir = _fases(lambda t: {"tipo": "opcion_multiple", "respuesta": "Rojo | Azul", "acciones": [
                {"hacer": "clic", "en": _id(t, "Rojo"), "texto": "Rojo"},
                {"hacer": "clic", "en": _id(t, "Azul"), "texto": "Azul"}]}, "opcion_multiple")
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            threading.Thread(target=_mantener_clic, args=(lx + 200, ly + 45), daemon=True).start()

            def valores():
                return {k: var.get() for k, var in vars_.items()}

            def listo():
                return valores() == {"Rojo": 1, "Verde": 0, "Azul": 1, "Gato": 0}
            esperar("casillas", listo, lambda: {"ok": listo(), "valores": valores()}, e2e_menu, top, minimo=2.0)
        except Exception as e:
            pruebas["casillas"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_menu)

    # -------- E2E 5: menu desplegable: abrirlo y elegir la opcion correcta
    def e2e_menu():
        try:
            from tkinter import ttk
            top = ventana_prueba("Prueba menu", 820, 420)
            top.option_add("*TCombobox*Listbox.font", ("Arial", 18))
            tk.Label(top, text="5. ¿Dónde se produce la energía de la célula?", font=("Arial", 20), bg="white",
                     fg="#222").place(x=40, y=30)
            cb = ttk.Combobox(top, values=["Núcleo", "Mitocondria", "Ribosoma"], state="readonly", font=("Arial", 18))
            cb.set("Elige una")
            cb.place(x=60, y=100, width=320, height=44)
            top.update()
            _IAFalsa.elegir = _fases(lambda t: {"tipo": "desplegable", "respuesta": "Mitocondria", "acciones": [
                {"hacer": "elegir", "en": _id(t, "Elige"), "opcion": "Mitocondria"}]}, "desplegable")
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            threading.Thread(target=_mantener_clic, args=(lx + 200, ly + 45), daemon=True).start()
            esperar("menu", lambda: cb.get() == "Mitocondria", lambda: {"ok": cb.get() == "Mitocondria",
                                                                        "valor": cb.get()}, e2e_arrastrar, top,
                    minimo=2.0)
        except Exception as e:
            pruebas["menu"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_arrastrar)

    # -------- E2E 6: arrastrar una etiqueta hasta su lugar
    def e2e_arrastrar():
        try:
            top = ventana_prueba("Prueba arrastrar", 820, 420)
            cv = tk.Canvas(top, width=820, height=420, bg="white", highlightthickness=0)
            cv.place(x=0, y=0)
            cv.create_text(40, 30, text="6. Arrastra la etiqueta a su lugar", anchor="nw", font=("Arial", 20),
                           fill="#222")
            cv.create_rectangle(450, 140, 720, 320, outline="#888", width=2)
            cv.create_text(585, 230, text="Aquí va", font=("Arial", 18), fill="#666")
            cv.create_rectangle(60, 150, 260, 210, fill="#dde4ff", outline="#557", tags="pieza")
            cv.create_text(160, 180, text="Corazón", font=("Arial", 18), fill="#112", tags="pieza")
            agarre = {}

            def bajar(e):
                agarre["x"], agarre["y"] = e.x, e.y

            def mover(e):
                if "x" in agarre:
                    cv.move("pieza", e.x - agarre["x"], e.y - agarre["y"])
                    agarre["x"], agarre["y"] = e.x, e.y

            def soltar(e):
                agarre.clear()
            cv.tag_bind("pieza", "<ButtonPress-1>", bajar)
            cv.tag_bind("pieza", "<B1-Motion>", mover)
            cv.tag_bind("pieza", "<ButtonRelease-1>", soltar)
            top.update()
            _IAFalsa.elegir = _fases(lambda t: {"tipo": "arrastrar", "acciones": [
                {"hacer": "arrastrar", "desde": _id(t, "Coraz"), "hasta": _id(t, "Aqu")}]}, "arrastrar")
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            threading.Thread(target=_mantener_clic, args=(lx + 200, ly + 45), daemon=True).start()

            def centro():
                x0, y0, x1, y1 = cv.bbox("pieza")
                return (x0 + x1) / 2, (y0 + y1) / 2

            def listo():
                x, y = centro()
                return 450 <= x <= 720 and 140 <= y <= 320
            esperar("arrastrar", listo, lambda: {"ok": listo(), "centro": centro()}, e2e_seguro, top, minimo=2.0)
        except Exception as e:
            pruebas["arrastrar"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_seguro)

    # -------- E2E 7: el candado: aunque la IA lo pida, NO pica "Siguiente" ni escribe fuera de un campo
    def e2e_seguro():
        try:
            top = ventana_prueba("Prueba candado", 820, 420)
            tk.Label(top, text="7. Escribe el nombre del autor", font=("Arial", 20), bg="white", fg="#222").place(x=40, y=30)
            picados, teclas = [], []
            tk.Button(top, text="Siguiente", font=("Arial", 18), command=lambda: picados.append(1)).place(x=560, y=300)
            top.bind("<Key>", lambda e: teclas.append(e.keysym))
            top.update()

            def contestar(t):
                ident = _buscar(t, "nombre del autor")
                x = y = 0
                for i, cx, cy, _txt in _lineas(t):
                    if i == ident:
                        x, y = cx, cy + 120
                return {"tipo": "abierta", "respuesta": "Cervantes", "acciones": [
                    {"hacer": "clic", "en": _id(t, "Siguiente")},
                    {"hacer": "escribir", "en": {"x": x, "y": y}, "texto": "zzz"}]}
            _IAFalsa.elegir = _fases(contestar, "abierta")
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            inicio = len(v.ui.actividad)
            threading.Thread(target=_mantener_clic, args=(lx + 200, ly + 45), daemon=True).start()

            def listo():
                return any("Cervantes" in str(a) for a in list(v.ui.actividad)[:2])
            esperar("candado", listo, lambda: {"ok": listo() and not picados and not teclas, "picados": picados,
                                               "teclas": teclas[:10], "antes": inicio}, e2e_juego, top,
                    minimo=2.0)
        except Exception as e:
            pruebas["candado"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_juego)

    # -------- E2E 8: la caja de un juego de preguntas (como el de los amigos): delgada, azul y angosta, abajo
    # de la pregunta. NO LIMIT la tiene que encontrar por su forma y escribir ahi.
    def e2e_juego():
        try:
            top = ventana_prueba("Prueba juego", 820, 420)
            lienzo = tk.Canvas(top, width=820, height=420, bg="#f4f7ff", highlightthickness=0)
            lienzo.place(x=0, y=0)
            lienzo.create_text(40, 50, text="8. Escribe la capital de Italia", anchor="w", font=("Arial", 20),
                               fill="#1e2a44")
            lienzo.create_rectangle(300, 170, 440, 206, outline="#3b82f6", width=1)      # la caja del juego
            ent = tk.Entry(top, font=("Arial", 15), relief="flat", bd=0, highlightthickness=0, bg="#f4f7ff",
                           fg="#1e2a44", insertbackground="#1e2a44")
            ent.place(x=304, y=175, width=132, height=26)
            top.update()
            diag = {}

            def contestar(t):
                c = _buscar(t, "", campos=True)
                diag["campo"] = c
                return {"tipo": "abierta", "respuesta": "Roma", "acciones": [
                    {"hacer": "escribir", "en": c if c else {"x": 0, "y": 0}, "texto": "Roma"}]}
            _IAFalsa.elegir = _fases(contestar, "abierta")
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            threading.Thread(target=_mantener_clic, args=(lx + 200, ly + 50), daemon=True).start()

            def listo():
                return ent.get().strip() == "Roma"
            esperar("juego", listo, lambda: {"ok": listo(), "texto": ent.get(), "diag": diag}, e2e_sin_borde, top,
                    minimo=2.0)
        except Exception as e:
            pruebas["juego"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_sin_borde)

    # -------- E2E 9: un campo sin orilla ni raya (solo el texto gris "Tu respuesta"): NO LIMIT confirma con el
    # cursor de texto (la I) que ahi si se escribe; en el fondo (flecha) no escribe nada.
    def e2e_sin_borde():
        try:
            top = ventana_prueba("Prueba sin borde", 820, 420)
            tk.Label(top, text="9. ¿Cuántas patas tiene una araña?", font=("Arial", 20), bg="white",
                     fg="#222").place(x=40, y=30)
            ent = tk.Entry(top, font=("Arial", 16), relief="flat", bd=0, highlightthickness=0, bg="white", fg="#888")
            ent.insert(0, "Tu respuesta")
            ent.place(x=40, y=110, width=400, height=30)

            def quitar_ayuda(e):
                if ent.get() == "Tu respuesta":
                    ent.delete(0, "end")
                    ent.configure(fg="#222")
            ent.bind("<FocusIn>", quitar_ayuda, add="+")
            teclas_fondo = []
            top.bind("<Key>", lambda e: teclas_fondo.append(e.keysym) if e.widget is top else None)
            top.update()
            diag = {}

            def contestar(t):
                i = _buscar(t, "Tu respuesta")
                diag["id"] = i
                return {"tipo": "numerica", "respuesta": "8", "acciones": [
                    {"hacer": "escribir", "en": int(i) if i and i.isdigit() else {"x": 0, "y": 0}, "texto": "8"},
                    {"hacer": "escribir", "en": {"x": 600, "y": 320}, "texto": "zzz"}]}   # fondo: NO escribe
            _IAFalsa.elegir = _fases(contestar, "numerica")
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            threading.Thread(target=_mantener_clic, args=(lx + 200, ly + 45), daemon=True).start()

            def listo():
                return ent.get().strip() == "8"
            esperar("sin_borde", listo, lambda: {"ok": listo() and not teclas_fondo, "texto": ent.get(),
                                                 "teclas_fondo": teclas_fondo[:10], "diag": diag},
                    e2e_grafica, top, minimo=2.0)
        except Exception as e:
            pruebas["sin_borde"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, e2e_grafica)

    # -------- E2E 10: grafica tipo MyLab (cuadricula punteada, rayitas, numeros de 2 en 2): "Grafica la recta que
    # corta al eje y en 2 y al eje x en -1". NO LIMIT lee los ejes y da clic justo en (0, 2) y (-1, 0).
    def e2e_grafica():
        try:
            top = ventana_prueba("Prueba grafica", 820, 660)
            tk.Label(top, text="10. Grafica la recta que corta al eje y en 2 y al eje x en -1.", font=("Arial", 15),
                     bg="white", fg="#222").place(x=30, y=14)
            U, X0, Y0 = 26, 150, 70                        # 26 px por unidad, (-10,10) arriba a la izquierda
            lienzo = tk.Canvas(top, width=820, height=660, bg="white", highlightthickness=0)
            lienzo.place(x=0, y=0)
            tk.Misc.lower(lienzo)                          # (el lienzo abajo de la instruccion)
            gx = lambda v: X0 + (v + 10) * U               # noqa: E731
            gy = lambda v: Y0 + (10 - v) * U               # noqa: E731
            for k in range(-10, 11):
                lienzo.create_line(gx(k), gy(10), gx(k), gy(-10), fill="#555", dash=(1, 3))
                lienzo.create_line(gx(-10), gy(k), gx(10), gy(k), fill="#555", dash=(1, 3))
            lienzo.create_rectangle(gx(-10) - 6, gy(10) - 6, gx(10) + 6, gy(-10) + 6, outline="#000")
            lienzo.create_line(gx(-10), gy(0), gx(10), gy(0), fill="#000", width=2)
            lienzo.create_line(gx(0), gy(10), gx(0), gy(-10), fill="#000", width=2)
            for k in range(-10, 11):
                lienzo.create_line(gx(k), gy(0) - 5, gx(k), gy(0) + 5, fill="#000")
                lienzo.create_line(gx(0) - 5, gy(k), gx(0) + 5, gy(k), fill="#000")
                if k and k % 2 == 0:
                    lienzo.create_text(gx(k), gy(0) + 16, text=str(k), font=("Arial", 11), fill="#000")
                    lienzo.create_text(gx(0) - 9, gy(k), text=str(k), font=("Arial", 11), fill="#000", anchor="e")
            puntos = []

            def picar(e):
                puntos.append(((e.x - X0) / U - 10, 10 - (e.y - Y0) / U))
                lienzo.create_oval(e.x - 4, e.y - 4, e.x + 4, e.y + 4, fill="#1565c0", outline="")
                if len(puntos) == 2:
                    (ax, ay), (bx, by) = [(gx(p[0]), gy(p[1])) for p in puntos]
                    lienzo.create_line(ax, ay, bx, by, fill="#1565c0", width=2)
            lienzo.bind("<Button-1>", picar)
            top.update()

            def contestar(t):
                return {"tipo": "graficar", "respuesta": "y = 2x + 2", "acciones": [
                    {"hacer": "clic", "en": {"gx": 0, "gy": 2}}, {"hacer": "clic", "en": {"gx": -1, "gy": 0}}]}
            _IAFalsa.elegir = _fases(contestar, "graficar", alto=600)
            lx, ly = top.winfo_rootx(), top.winfo_rooty()
            threading.Thread(target=_mantener_clic, args=(lx + 200, ly + 26), daemon=True).start()

            def listo():
                return len(puntos) >= 2

            def detalle():
                bien = len(puntos) == 2 and all(abs(a - b) <= 0.3 for p, q in zip(puntos, ((0, 2), (-1, 0)))
                                                for a, b in zip(p, q))
                return {"ok": bien, "puntos": [(round(a, 2), round(b, 2)) for a, b in puntos]}
            esperar("grafica", listo, detalle, juego_pantalla_completa, top, minimo=2.0)
        except Exception as e:
            pruebas["grafica"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, juego_pantalla_completa)

    # -------- un "juego" en pantalla completa: el clic sostenido ahi NO debe hacer nada
    juego = {}

    def juego_pantalla_completa():
        try:
            antes, pedidos = bot.ignorados.get("pantalla_completa", 0), _IAFalsa.pedidos
            W, H = root.winfo_screenwidth(), root.winfo_screenheight()
            top = tk.Toplevel(root)
            top.overrideredirect(True)
            top.geometry(f"{W}x{H}+0+0")
            top.configure(bg="#0b2a12")
            tk.Label(top, text="1. ¿Capital de Francia?   París   Roma", font=("Arial", 28), bg="#0b2a12",
                     fg="white").place(x=80, y=80)
            top.attributes("-topmost", True)
            top.update()
            top.lift()
            top.focus_force()
            _IAFalsa.elegir = lambda t: json.dumps({"tipo": "ninguna"})

            def clic():
                time.sleep(0.6)
                juego["al_frente"] = entrada.clase_ventana(entrada.ventana_al_frente())
                juego["detecta_juego"] = entrada.juego_en_pantalla_completa()
                _mantener_clic(260, 100)
            threading.Thread(target=clic, daemon=True).start()

            def revisar():
                juego["ignorados"] = bot.ignorados.get("pantalla_completa", 0) - antes
                juego["pedidos_ia"] = _IAFalsa.pedidos - pedidos
                juego["ok_pantalla_completa"] = juego["ignorados"] >= 1 and juego["pedidos_ia"] == 0
                top.destroy()
                root.after(300, clic_corto)
            root.after(4200, revisar)
        except Exception as e:
            juego["error"] = repr(e)
            root.after(100, clic_corto)

    # -------- un clic normal (menos de un segundo, sin sostener): tampoco debe disparar nada
    def clic_corto():
        try:
            pedidos = _IAFalsa.pedidos
            top = tk.Toplevel(root)
            top.title("Prueba clic corto")
            top.geometry("700x240+0+0")
            top.configure(bg="white")
            tk.Label(top, text="3. ¿Cuánto es 5 x 5?", font=("Arial", 22), bg="white", fg="#222").place(x=40, y=60)
            top.attributes("-topmost", True)
            top.update()
            top.focus_force()
            lx, ly = top.winfo_rootx(), top.winfo_rooty()

            def hilo():
                time.sleep(0.4)
                entrada.U32.SetCursorPos(int(lx + 150), int(ly + 80))
                time.sleep(0.15)
                entrada.U32.mouse_event(0x0002, 0, 0, 0, 0)   # abajo
                time.sleep(0.45)                               # menos de un segundo: no dispara
                entrada.U32.mouse_event(0x0004, 0, 0, 0, 0)   # arriba
            threading.Thread(target=hilo, daemon=True).start()

            def revisar():
                juego["pedidos_ia_corto"] = _IAFalsa.pedidos - pedidos
                juego["ok_clic_corto"] = juego["pedidos_ia_corto"] == 0
                top.destroy()
                RESULTADOS["juego"] = {"ok": bool(juego.get("ok_pantalla_completa") and juego.get("ok_clic_corto")),
                                       "detalle": juego}
                root.after(300, reabrir)
            root.after(3000, revisar)
        except Exception as e:
            juego["error_corto"] = repr(e)
            RESULTADOS["juego"] = {"ok": False, "detalle": juego}
            root.after(100, reabrir)

    # -------- abrir NO LIMIT otra vez (como doble clic al icono): la ventana escondida vuelve
    def reabrir():
        try:
            import ctypes
            k32 = ctypes.windll.kernel32
            k32.OpenEventW.restype = ctypes.c_void_p
            h = k32.OpenEventW(0x0002, False, "CLWGANG_mostrar")
            if h:
                k32.SetEvent(ctypes.c_void_p(h))
                k32.CloseHandle(ctypes.c_void_p(h))

            def revisar():
                det = {"evento": bool(h), "visible": v.visible, "estado_tk": root.state(), "activo": bot.activo}
                RESULTADOS["reabrir"] = {"ok": bool(h and v.visible and det["estado_tk"] == "normal"), "detalle": det}
                grab_seguro("ventana_reabierta")
                root.after(200, terminar)
            root.after(1500, revisar)
        except Exception as e:
            RESULTADOS["reabrir"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
            root.after(100, terminar)

    def terminar():
        if estado["fin"]:
            return
        RESULTADOS["e2e"] = {"ok": all(p.get("ok") for p in pruebas.values()) and len(pruebas) == 10,
                             "detalle": pruebas}
        RESULTADOS["cpu"] = {"ok": cpu.get("escondida_y_activa", 99) < 5, "detalle": cpu}
        try:
            for f in os.listdir(os.path.join(d, "revision")):
                Image.open(os.path.join(d, "revision", f)).save(os.path.join(salida, "revision_" + f))
        except Exception:
            pass
        estado["fin"] = True
        root.after(100, v.salir)

    root.after(900, paso_ventana)
    root.after(380000, terminar)
    root.mainloop()


ESPERADO = "Cuatro, señor ¿sí?"


def _edit_nativo(x, y, w, h, texto):
    """Caja de texto nativa de Windows (EDIT) en su propio hilo con su bucle de mensajes."""
    import ctypes
    from ctypes import wintypes
    u32, gdi = ctypes.windll.user32, ctypes.windll.gdi32
    u32.CreateWindowExW.restype = ctypes.c_void_p
    u32.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
                                    ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                    ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
    u32.SendMessageW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_void_p]
    gdi.CreateFontW.restype = ctypes.c_void_p
    datos = {}
    listo = threading.Event()

    def hilo():
        h_ = u32.CreateWindowExW(0x8, "EDIT", texto, 0x80000000 | 0x10000000 | 0x00800000 | 0x80,
                                 int(x), int(y), int(w), int(h), None, None, None, None)
        fuente = gdi.CreateFontW(-24, 0, 0, 0, 400, 0, 0, 0, 0, 0, 0, 0, 0, "Arial")
        u32.SendMessageW(h_, 0x0030, fuente, 1)
        datos["hwnd"] = h_
        listo.set()
        msg = wintypes.MSG()
        while u32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            u32.TranslateMessage(ctypes.byref(msg))
            u32.DispatchMessageW(ctypes.byref(msg))

    threading.Thread(target=hilo, daemon=True).start()
    listo.wait(5)
    return datos.get("hwnd")


def _texto_nativo(hwnd):
    import ctypes
    u32 = ctypes.windll.user32
    u32.GetWindowTextW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int]
    buf = ctypes.create_unicode_buffer(512)
    u32.GetWindowTextW(hwnd, buf, 512)
    return buf.value


def _cerrar_nativo(hwnd):
    import ctypes
    u32 = ctypes.windll.user32
    u32.PostMessageW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_void_p]
    u32.PostMessageW(hwnd, 0x0010, None, None)


def _mantener_clic(x, y):
    """Clic sostenido de verdad (como si lo hiciera el usuario: presiona, aguanta mas de 1 s y suelta)."""
    from . import entrada
    time.sleep(0.4)
    entrada.U32.SetCursorPos(int(x), int(y))
    time.sleep(0.15)
    entrada.U32.mouse_event(0x0002, 0, 0, 0, 0)   # izquierdo abajo
    time.sleep(1.3)                               # mas de un segundo, sin mover el mouse
    entrada.U32.mouse_event(0x0004, 0, 0, 0, 0)   # arriba
    time.sleep(0.2)


def _diagnostico(salida):
    """Si la app se cae en la prueba (sin aviso), que quede por que: los errores de cualquier hilo van al registro y
    un tronido de verdad (de C) deja las pilas de todos los hilos en tronido.txt."""
    import faulthandler
    import logging
    log = logging.getLogger("clw")
    try:
        _diagnostico.archivo = open(os.path.join(salida, "tronido.txt"), "w", encoding="utf-8")
        faulthandler.enable(file=_diagnostico.archivo, all_threads=True)
    except Exception:
        pass

    def gancho(tipo, valor, traza):
        log.error("error sin atrapar: %s", "".join(traceback.format_exception(tipo, valor, traza))[-3000:])
    sys.excepthook = gancho
    threading.excepthook = lambda a: log.error("error sin atrapar en el hilo %s: %s", getattr(a.thread, "name", "?"),
                                               "".join(traceback.format_exception(a.exc_type, a.exc_value,
                                                                                  a.exc_traceback))[-3000:])
    import atexit
    atexit.register(lambda: log.info("la app se cierra (atexit)"))


def main(salida):
    from . import licencia
    licencia.PRUEBA = True           # (la prueba automatica no tiene codigo)
    os.makedirs(salida, exist_ok=True)
    import logging
    h = logging.FileHandler(os.path.join(salida, "registro.txt"), encoding="utf-8")
    h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    logging.getLogger("clw").addHandler(h)
    logging.getLogger("clw").setLevel(logging.INFO)
    _diagnostico(salida)
    srv = _servidor_ia()
    _paso("ocr", p_ocr)
    _paso("motor", p_motor)
    _paso("proveedores", p_proveedores)
    _paso("cifrado", p_cifrado)
    _paso("interfaz", lambda: p_interfaz(salida))
    if sys.platform == "darwin":
        _paso("red", p_red)
    try:
        if sys.platform == "darwin":
            from .mac import autoprueba as mac
            mac.ventana_y_e2e(salida, RESULTADOS, _IAFalsa, _buscar, ESPERADO, _fases, _id, _lineas)
        else:
            _ventana_y_e2e(salida)
    except Exception as e:
        RESULTADOS.setdefault("ventana", {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]})
    # lo que quedo de Tk (imagenes, variables) se recoge AQUI, en el hilo de Tk: si lo recoge el recolector de
    # basura en el hilo del bot, Tcl truena (0x80000003) y se cierra la app
    import gc
    gc.collect()
    _escribir(salida)                # (lo que va hasta ahorita, por si algo de lo que sigue se cuelga)
    if os.environ.get("CLW_SIN_NAVEGADOR") != "1":
        # preguntas como las de ALEKS, Kahoot, juegos y quizzes, en Chrome / Edge de verdad
        try:
            from . import prueba_navegador
            solo = NAVEGADOR_EXCLUSIVE if sabor.es_exclusive() else None
            prueba_navegador.correr(salida, _IAFalsa, RESULTADOS, guardar=lambda: _escribir(salida), solo=solo)
        except Exception as e:
            RESULTADOS["navegador"] = {"ok": False, "error": repr(e), "traza": traceback.format_exc()[-1500:]}
    srv.shutdown()
    _escribir(salida)
    malas = [n for n in OBLIGATORIAS if not RESULTADOS.get(n, {}).get("ok")]
    return 1 if malas else 0


def _escribir(salida):
    RESULTADOS["_version"] = __import__("clw.version", fromlist=["VERSION"]).VERSION
    RESULTADOS["_obligatorias"] = list(OBLIGATORIAS)
    RESULTADOS["_sistema"] = sys.platform
    with open(os.path.join(salida, "resultado.json"), "w", encoding="utf-8") as f:
        json.dump(RESULTADOS, f, ensure_ascii=False, indent=2, default=str)
