"""Prueba el servidor en el motor real de Cloudflare (wrangler dev, en la maquina) con Gemini y la pagina de mentiras.

    cd servidor && python prueba_real.py        (necesita wrangler: npm i -g wrangler)
"""
import hashlib
import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))
PUERTO = 8787
CLAVE = "CLAVE-SECRETA-DE-PRUEBA"

CODIGOS = {"pro": ("NL-TEST-PRO0-0001", 901), "bas": ("NL-TEST-BAS0-0002", 902), "ven": ("NL-TEST-VEN0-0004", 904), "due": ("NL-TEST-DUE0-0007", 300)}
LISTA = {"vencen": {"901": "2099-12-31", "902": "2099-12-31", "904": "2020-01-01", "300": "2099-12-31"},
         "planes": {"902": "basico"}, "limites": {"pro": 3}, "bloqueadas": [], "duenos": [300],
         "codigos": {"huella901": 901, "huella902": 902, "huella904": 904, "huella300": 300}}
GEMINI = []


def rapida(codigo):
    n = "".join(ch for ch in codigo.upper() if ch.isalnum())
    n = n[2:] if n.startswith("NL") and len(n) == 14 else n
    n = n.replace("O", "0").replace("I", "1").replace("L", "1")
    return hashlib.pbkdf2_hmac("sha256", n.encode(), b"NO-LIMIT-SRV-1", 2000).hex()


class Falso(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _mandar(self, estado, datos):
        crudo = json.dumps(datos).encode()
        self.send_response(estado)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(crudo)))
        self.end_headers()
        self.wfile.write(crudo)

    def do_GET(self):
        if self.path.startswith("/licencias.json"):
            return self._mandar(200, LISTA)
        self._mandar(404, {})

    def do_POST(self):
        largo = int(self.headers.get("content-length") or 0)
        cuerpo = self.rfile.read(largo)
        GEMINI.append((self.path, self.headers.get("x-goog-api-key") or self.headers.get("x-api-key"), cuerpo))
        if self.path == "/v1/messages":
            return self._mandar(200, {"content": [{"type": "text", "text": "hola"}], "usage": {"input_tokens": 3000, "output_tokens": 200}})
        self._mandar(200, {"candidates": [{"content": {"parts": [{"text": "hola"}]}}],
                           "usageMetadata": {"promptTokenCount": 3000, "candidatesTokenCount": 200}})


def pedir(ruta, codigo, equipo="compu-A", pid="p1", metodo="GET", cuerpo=None, sesion=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    cab = {"x-nl-codigo": codigo, "x-nl-equipo": equipo, "x-nl-pregunta": pid, "content-type": "application/json"}
    if sesion:
        cab["authorization"] = "Bearer " + sesion
    req = urllib.request.Request(f"http://127.0.0.1:{PUERTO}{ruta}", data=datos, method=metodo, headers=cab)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(), dict(e.headers)


def main():
    falso = ThreadingHTTPServer(("127.0.0.1", 0), Falso)
    threading.Thread(target=falso.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{falso.server_address[1]}"
    huellas = {rapida(c): [n, f"huella{n}"] for c, n in CODIGOS.values()}
    with open(os.path.join(AQUI, ".dev.vars"), "w") as f:
        f.write(f"GEMINI_KEY={CLAVE}\nGEMINI_URL={base}\nLISTA_URL={base}/licencias.json\n")
        f.write(f"CLAUDE_KEY={CLAVE}-claude\nCLAUDE_URL={base}\n")
        f.write(f"HUELLAS_PRUEBA='{json.dumps(huellas)}'\n")
    wr = subprocess.Popen(["wrangler", "dev", "--port", str(PUERTO), "--ip", "127.0.0.1"], cwd=AQUI,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    salida = []
    threading.Thread(target=lambda: [salida.append(l) for l in wr.stdout], daemon=True).start()
    try:
        for _ in range(120):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PUERTO}/salud", timeout=2)
                break
            except Exception:
                time.sleep(1)
        else:
            print("".join(salida)[-3000:])
            raise SystemExit("wrangler dev no arranco")

        fallas = []

        def ver(nombre, cond, extra=""):
            print(("ok    " if cond else "FALLA ") + nombre + ("" if cond else f"  {extra}"))
            if not cond:
                fallas.append(nombre)

        pro, bas, ven = CODIGOS["pro"][0], CODIGOS["bas"][0], CODIGOS["ven"][0]
        e, t, _ = pedir("/salud", "")
        ver("salud", e == 200 and json.loads(t)["ias"]["claude"] is True and CLAVE not in t, t)
        e, t, _ = pedir("/estado", "NL-XXXX-XXXX-XXXX")
        ver("codigo falso -> 401", e == 401, t)
        e, t, _ = pedir("/estado", ven)
        ver("vencido -> 401", e == 401 and "venció" in t, t)
        e, t, _ = pedir("/estado", pro)
        ver("estado del Pro", e == 200 and json.loads(t)["limite"] == 3, t)
        url = "/v1beta/models/gemini-flash-latest:generateContent"
        e, t, h = pedir(url, pro, pid="a", metodo="POST", cuerpo={"contents": []})
        ver("pregunta llega a Gemini con la clave del dueno", e == 200 and GEMINI and GEMINI[-1][1] == CLAVE
            and "gemini-flash-latest" in GEMINI[-1][0], (e, t, GEMINI[-1:]))
        ver("responde y dice cuantas quedan", json.loads(t)["candidates"] and h.get("x-nl-restantes") == "2", h)
        pedir(url, pro, pid="a", metodo="POST", cuerpo={"contents": []})
        pedir(url, pro, pid="b", metodo="POST", cuerpo={"contents": []})
        e, t, h = pedir(url, pro, pid="c", metodo="POST", cuerpo={"contents": []})
        ver("cuenta preguntas (no llamadas) y guarda entre pedidos", e == 200 and h.get("x-nl-restantes") == "0", (e, h))
        e, t, _ = pedir(url, pro, pid="d", metodo="POST", cuerpo={"contents": []})
        ver("se acaba el cupo -> 402", e == 402 and "3 preguntas" in t, t)
        e, t, _ = pedir("/estado", pro, equipo="compu-B")
        ver("otra compu -> 403", e == 403 and "otra compu" in t, t)
        e, t, _ = pedir(url, bas, pid="x", metodo="POST", cuerpo={"contents": []})
        ver("Basico con Gemini Flash -> 403 (es del Pro)", e == 403 and "plan Pro" in t, t)
        e, t, _ = pedir("/v1beta/models/gemini-flash-lite-latest:generateContent", bas, pid="x", metodo="POST", cuerpo={"contents": []})
        ver("Basico con Flash Lite si", e == 200 and "gemini-flash-lite-latest" in GEMINI[-1][0], (e, t))
        e, t, _ = pedir("/v1/messages", bas, pid="y", metodo="POST", cuerpo={"model": "claude-haiku-5-5", "messages": []})
        ver("Basico con Claude -> 403", e == 403, t)
        LISTA["planes"]["901"] = "premium"
        LISTA["limites"]["premium"] = 50
        time.sleep(61)                                  # (el servidor guarda la lista 1 minuto)
        e, t, _ = pedir("/v1/messages", pro, pid="z", metodo="POST", cuerpo={"model": "claude-opus-5-5", "messages": []})
        ver("Premium con Claude Opus llega a Claude con su clave", e == 200 and GEMINI[-1][0] == "/v1/messages"
            and GEMINI[-1][1] == CLAVE + "-claude" and json.loads(t)["content"][0]["text"] == "hola", (e, t))
        e, t, _ = pedir("/estado", pro)
        ver("Opus cuenta 5 (3 de antes + 5)", json.loads(t)["usadas"] == 8, t)
        e, t, _ = pedir("/admin", pro)
        ver("admin solo dueno", e == 403, t)
        # el panel del dueno en el motor de verdad (que todas las consultas a la base le gusten a Cloudflare)
        _, t, _ = pedir("/cuenta/codigo", "", metodo="POST", cuerpo={"codigo": CODIGOS["due"][0]})
        s = json.loads(t).get("token")
        ver("el dueno entra con su codigo", bool(s), t)
        for ruta in ("/panel/tablero", "/panel/cuentas", "/panel/cuenta?num=901", "/panel/referidos", "/panel/tickets", "/panel/resumen", "/panel/finanzas"):
            e, t, _ = pedir(ruta, "", sesion=s)
            ver("panel " + ruta, e == 200 and json.loads(t).get("ok") is True, (e, t[:300]))
        e, t, _ = pedir("/panel/tablero", "", sesion=s)
        ia = json.loads(t)["ia"]
        ver("la IA se guardo por modelo", {m["modelo"] for m in ia["porModelo"]} >= {"gemini-flash-latest", "claude-opus-5-5"}, ia)
        for ruta, cuerpo in (("/panel/cuenta/info", {"num": 901, "nombre": "Prueba"}), ("/panel/cuenta", {"num": 901, "accion": "plan", "valor": "pro"}),
                             ("/panel/venta", {"num": 902, "monto": 159.5, "plan": "basico", "extender": True}), ("/panel/fijos", {"concepto": "Dominio", "monto": 10, "dia": 1}),
                             ("/panel/referidos/pago", {"ref": "ANDRE", "mes": "2026-12", "monto": 1}), ("/panel/finanzas/mov", {"concepto": "x de prueba", "monto": 5, "categoria": "otros"})):
            e, t, _ = pedir(ruta, "", metodo="POST", cuerpo=cuerpo, sesion=s)
            ver("panel guarda " + ruta, e == 200 and json.loads(t).get("ok") is True, (e, t[:300]))
        e, t, _ = pedir("/panel/cuenta?num=901", "", sesion=s)
        c = json.loads(t)
        ver("se ve lo guardado", c["cuenta"]["nombre"] == "Prueba" and c["historial"] and c["cuenta"]["publicando"], t[:400])
        e, t, _ = pedir("/panel/tablero", "")
        ver("sin sesion de dueno no se ve nada", e == 403, t)
        print(f"{len(fallas)} fallas")
        return 1 if fallas else 0
    finally:
        wr.terminate()
        try:
            wr.wait(10)
        except Exception:
            wr.kill()
        try:
            os.remove(os.path.join(AQUI, ".dev.vars"))
        except OSError:
            pass


if __name__ == "__main__":
    sys.exit(main())
