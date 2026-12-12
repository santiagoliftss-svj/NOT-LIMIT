"""Claude, Gemini y ChatGPT por HTTPS directo (sin librerias extra).

Cada modelo acepta parametros distintos para "pensar poco". Se prueban variantes en orden
y se recuerda la que funciono para cada modelo.
"""

import http.client
import json
import os
import socket
import ssl
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass

from . import sabor


@dataclass(frozen=True)
class Proveedor:
    id: str
    nombre: str
    prefijo: str          # como empiezan sus claves
    url_clave: str        # donde se saca la clave
    texto_clave: str      # texto del enlace


PROVEEDORES = {
    "claude": Proveedor("claude", "Claude", "sk-ant-", "https://console.anthropic.com/settings/keys",
                        "¿No tienes una? Sácala en la Console de Anthropic"),
    "gemini": Proveedor("gemini", "Gemini", "AIza", "https://aistudio.google.com/apikey",
                        "¿No tienes una? Sácala gratis en Google AI Studio"),
    "openai": Proveedor("openai", "ChatGPT", "sk-", "https://platform.openai.com/api-keys",
                        "¿No tienes una? Sácala en la plataforma de OpenAI"),
}


@dataclass(frozen=True)
class Modelo:
    proveedor: str
    id: str
    nombre: str
    nota: str
    corto: str = ""


MODELOS = [
    Modelo("claude", "claude-haiku-5-5", "Claude Haiku 5.5", "Rápido", "Haiku 5.5"),
    Modelo("claude", "claude-sonnet-5-5", "Claude Sonnet 5.5", "Equilibrado", "Sonnet 5.5"),
    Modelo("claude", "claude-opus-5-5", "Claude Opus 5.5", "El más listo", "Opus 5.5"),
    Modelo("gemini", "gemini-flash-lite-latest", "Gemini Flash Lite", "Rápida", "Flash Lite"),
    Modelo("gemini", "gemini-flash-latest", "Gemini Flash", "Clave gratis", "Flash"),
    Modelo("gemini", "gemini-pro-latest", "Gemini Pro", "Con saldo", "Pro"),
    Modelo("openai", "gpt-6-luna", "GPT-6 Luna", "Rápido", "GPT-6 Luna"),
    Modelo("openai", "gpt-6.1-terra", "GPT-6.1 Terra", "Visión", "GPT-6.1 Terra"),
]


def buscar_modelo(id_modelo):
    for m in MODELOS:
        if m.id == id_modelo:
            return m
    return MODELOS[0]


# ---------------------------------------------------------------- errores

class ErrorIA(Exception):
    """Error con mensaje listo para mostrar."""

    def __init__(self, mensaje, tipo="otro", detalle=""):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.tipo = tipo          # clave, saldo, limite, modelo, red, servidor, peticion, otro
        self.detalle = detalle


def _texto_error(cuerpo):
    try:
        j = json.loads(cuerpo)
    except ValueError:
        return cuerpo[:300]
    e = j.get("error", j) if isinstance(j, dict) else j
    if isinstance(e, dict):
        return str(e.get("message") or e.get("status") or e)[:400]
    if isinstance(e, list) and e:
        return _texto_error(json.dumps(e[0]))
    return str(e)[:400]


def _traducir_servidor(proveedor, estado, cuerpo):
    """Errores del servidor de NO LIMIT (ya vienen con mensaje para el cliente)."""
    try:
        e = json.loads(cuerpo).get("error") or {}
    except (ValueError, AttributeError):
        e = {}
    tipo, msg = str(e.get("tipo") or ""), str(e.get("message") or "")
    if estado == 400 and not tipo:
        return _traducir(proveedor, estado, cuerpo)         # la IA no acepto la variante: se prueba otra
    if tipo in ("codigo", "bloqueado", "vencido", "sin_activar", "equipo"):
        return ErrorIA(msg or "Revisa tu código de NO LIMIT.", "licencia", tipo)
    if tipo == "plan":
        return ErrorIA(msg or "Esa IA no viene en tu plan.", "plan", tipo)
    if tipo in ("ia", "modelo"):
        return ErrorIA(msg or "Esa IA no está disponible ahorita. Elige otra.", "modelo", tipo)
    if tipo in ("cupo", "dia"):
        return ErrorIA(msg or "Ya usaste tus preguntas del plan.", "saldo", tipo)
    if estado == 429 or tipo == "limite":
        return ErrorIA(msg or "La IA está saturada ahorita. Espera un momento.", "limite", tipo)
    if estado == 404:
        return ErrorIA("Actualiza NO LIMIT a la versión nueva.", "modelo", cuerpo[:200])
    return ErrorIA(msg or "El servidor de NO LIMIT no contestó. Intenta en un momento.", "servidor", cuerpo[:200])


def _traducir(proveedor, estado, cuerpo):
    msg = _texto_error(cuerpo)
    bajo = msg.lower()
    nombre = PROVEEDORES[proveedor].nombre
    if estado in (401,) or "api key not valid" in bajo or "invalid api key" in bajo or "incorrect api key" in bajo \
            or "invalid x-api-key" in bajo or "api_key_invalid" in bajo:
        return ErrorIA(f"Tu clave de {nombre} no sirve. Revisa que esté completa.", "clave", msg)
    if "credit balance" in bajo or "insufficient_quota" in bajo or "exceeded your current quota" in bajo \
            or "billing" in bajo or "insufficient balance" in bajo:
        return ErrorIA(f"Tu cuenta de {nombre} no tiene saldo.", "saldo", msg)
    if estado == 429 or "resource_exhausted" in bajo or "rate limit" in bajo:
        return ErrorIA(f"Se acabó el cupo de {nombre} por ahora (muchas preguntas seguidas). Espera un minuto.",
                       "limite", msg)
    if estado == 404 or "not found" in bajo and "model" in bajo:
        return ErrorIA("Ese modelo no está disponible para tu cuenta. Elige otro.", "modelo", msg)
    if estado == 403:
        return ErrorIA(f"{nombre} no deja usar esa clave aquí. Revisa los permisos de tu cuenta.", "clave", msg)
    if estado >= 500 or estado == 529:
        return ErrorIA(f"{nombre} está saturado ahorita. Intenta en un momento o elige otro modelo.", "servidor", msg)
    return ErrorIA(f"{nombre} rechazó la pregunta: {msg[:140]}", "peticion", msg)


# ---------------------------------------------------------------- HTTP

try:  # evasión de detección (como NoLock): si está curl_cffi, el tráfico de la IA sale con la huella
    from curl_cffi import requests as _CURL   # TLS, cabeceras y orden exactos de Chrome: en la red no se
except Exception:                             # distingue de un navegador de verdad. Si no está, urllib.
    _CURL = None


def _contexto_ssl():
    ctx = ssl.create_default_context()
    try:  # usa tambien los certificados de Windows
        ctx.load_default_certs()
    except Exception:
        pass
    try:  # Mac: el Python de la app no ve los certificados del sistema; vienen con certifi
        import certifi
        ctx.load_verify_locations(certifi.where())
    except Exception:
        pass
    return ctx


_CTX = _contexto_ssl()

# (Mac EXCLUSIVE) reusar la conexion TLS entre la llamada de ubicar y la de contestar. En Mac no esta
# curl_cffi y urllib abre una conexion nueva cada vez (handshake de ~50-100 ms por llamada).
_REUSO_MAC = {}
_REUSO_CANDADO = threading.Lock()


def _reuso_mac():
    return sabor.es_exclusive() and sys.platform == "darwin"


def _http_reuso(url, cabeceras, datos, timeout, respuesta):
    """Igual que urllib, pero con una conexion HTTPS persistente por host (solo Mac EXCLUSIVE)."""
    p = urllib.parse.urlsplit(url)
    llave = (p.hostname, p.port or 443)
    with _REUSO_CANDADO:
        conn = _REUSO_MAC.get(llave)
        for intento in range(2):
            try:
                if conn is None or conn.sock is None:
                    conn = http.client.HTTPSConnection(llave[0], llave[1], timeout=timeout, context=_CTX)
                    _REUSO_MAC[llave] = conn
                else:
                    conn.sock.settimeout(timeout)
                cab = dict(cabeceras or {})
                if datos is not None:
                    cab.setdefault("content-type", "application/json")
                cab.setdefault("user-agent", "clw-gang")
                cab.setdefault("connection", "keep-alive")
                conn.request("POST", p.path + (("?" + p.query) if p.query else ""), body=datos, headers=cab)
                r = conn.getresponse()
                texto = r.read().decode("utf-8", errors="replace")
                if respuesta is not None:
                    respuesta.update({str(k).lower(): v for k, v in r.getheaders()})
                if r.will_close or conn.sock is None:
                    conn.close()
                    _REUSO_MAC.pop(llave, None)
                return r.status, texto
            except (http.client.HTTPException, OSError) as e:
                try:
                    conn.close()
                except Exception:
                    pass
                conn = None
                _REUSO_MAC.pop(llave, None)
                if intento:
                    raise ErrorIA("No hay conexión a internet (o tardó demasiado).", "red", str(e))
    raise ErrorIA("No hay conexión a internet (o tardó demasiado).", "red", "sin conexion")


def _http(metodo, url, cabeceras, cuerpo=None, timeout=60, respuesta=None):
    """(estado, texto). Si 'respuesta' es un dict, ahi deja las cabeceras de la respuesta.
    Con curl_cffi instalada, sale con la huella de Chrome (evasión de detección); si algo falla, urllib."""
    datos = json.dumps(cuerpo).encode("utf-8") if cuerpo is not None else None
    if metodo == "POST" and _CURL is None and _reuso_mac() and str(url).startswith("https://"):
        return _http_reuso(url, cabeceras, datos, timeout, respuesta)
    if _CURL is not None:
        try:
            cab = dict(cabeceras)
            if datos is not None:
                cab.setdefault("content-type", "application/json")
            r = _CURL.request(metodo, url, headers=cab, data=datos, timeout=timeout, impersonate="chrome")
            if respuesta is not None:
                respuesta.update({str(k).lower(): v for k, v in (r.headers or {}).items()})
            return r.status_code, r.text
        except Exception:
            pass                                    # se prueba con urllib, como siempre
    req = urllib.request.Request(url, data=datos, method=metodo, headers=dict(cabeceras))
    if datos is not None:
        req.add_header("content-type", "application/json")
    req.add_header("user-agent", "clw-gang")
    contexto = _CTX if url.startswith("https") else None
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=contexto) as r:
            if respuesta is not None:
                respuesta.update({k.lower(): v for k, v in r.headers.items()})
            return r.status, r.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        try:
            texto = e.read().decode("utf-8", errors="replace")
        except Exception:
            texto = ""
        return e.code, texto
    except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError, OSError) as e:
        raise ErrorIA("No hay conexión a internet (o tardó demasiado).", "red", str(e))


def _base(proveedor, predeterminada):
    return os.environ.get(f"CLW_API_{proveedor.upper()}", predeterminada).rstrip("/")


# ---------------------------------------------------------------- variantes por proveedor

def _variantes(proveedor, preciso):
    """preciso: False (rapido), True (piensa) o "alto" (piensa mas: problemas de calcular)."""
    if preciso == "alto":
        if proveedor == "claude":
            return [{"output_config": {"effort": "high"}}, {"output_config": {"effort": "medium"}},
                    {"output_config": {"effort": "low"}}, {}]
        if proveedor == "gemini":
            return [{"thinkingConfig": {"thinkingLevel": "high"}}, {"thinkingConfig": {"thinkingLevel": "medium"}},
                    {"thinkingConfig": {"thinkingLevel": "low"}}, {}]
        if proveedor == "openai":
            return [{"reasoning_effort": "high"}, {"reasoning_effort": "medium"}, {"reasoning_effort": "low"}, {}]
    if proveedor == "claude":
        if preciso:
            return [{"output_config": {"effort": "medium"}}, {"output_config": {"effort": "low"}}, {}]
        return [{"thinking": {"type": "disabled"}},
                {"thinking": {"type": "between_tools"}},
                {"output_config": {"effort": "low"}},
                {}]
    if proveedor == "gemini":
        if preciso:
            return [{"thinkingConfig": {"thinkingLevel": "medium"}}, {"thinkingConfig": {"thinkingLevel": "low"}}, {}]
        return [{"thinkingConfig": {"thinkingLevel": "minimal"}},
                {"thinkingConfig": {"thinkingLevel": "low"}},
                {"thinkingConfig": {"thinkingBudget": 0}},
                {}]
    if proveedor == "openai":
        if preciso:
            return [{"reasoning_effort": "medium"}, {"reasoning_effort": "low"}, {}]
        return [{"reasoning_effort": "none"}, {"reasoning_effort": "minimal"}, {"reasoning_effort": "low"}, {}]
    return [{}]


def _al_servidor(proveedor, clave, url, cab):
    """Con la IA incluida (clave = dict del servidor de NO LIMIT): misma peticion, pero al servidor y sin clave."""
    if not isinstance(clave, dict):
        return url, cab
    ruta = url.split("://", 1)[-1]
    ruta = ruta[ruta.index("/"):] if "/" in ruta else "/"
    nuevas = {"x-nl-codigo": clave.get("codigo", ""), "x-nl-equipo": clave.get("equipo", ""),
              "x-nl-pregunta": clave.get("pregunta", ""), "x-nl-version": clave.get("version", ""),
              "x-nl-peso": str(clave.get("peso", 1))}
    if "anthropic-version" in cab:
        nuevas["anthropic-version"] = cab["anthropic-version"]
    return clave.get("servidor", "").rstrip("/") + ruta, nuevas


def _peticion(proveedor, modelo, clave, sistema, b64, mime, texto, variante):
    """Devuelve (url, cabeceras, cuerpo) para una variante."""
    url, cab, cuerpo = _peticion_ia(proveedor, modelo, clave, sistema, b64, mime, texto, variante)
    url, cab = _al_servidor(proveedor, clave, url, cab)
    return url, cab, cuerpo


def _peticion_ia(proveedor, modelo, clave, sistema, b64, mime, texto, variante):
    if proveedor == "claude":
        cuerpo = {
            "model": modelo,
            "max_tokens": 2000 if variante.get("thinking", {}).get("type") == "disabled" else 16000,
            "system": sistema,
            "messages": [{"role": "user", "content": [
                {"type": "image", "source": {"type": "base64", "media_type": mime, "data": b64}},
                {"type": "text", "text": texto},
            ]}],
        }
        cuerpo.update(variante)
        cab = {"x-api-key": "" if isinstance(clave, dict) else clave, "anthropic-version": "2023-06-01"}
        return _base("claude", "https://api.anthropic.com") + "/v1/messages", cab, cuerpo

    if proveedor == "gemini":
        config = {}
        config.update(variante)
        cuerpo = {
            "systemInstruction": {"parts": [{"text": sistema}]},
            "contents": [{"role": "user", "parts": [
                {"inlineData": {"mimeType": mime, "data": b64}},
                {"text": texto},
            ]}],
        }
        if config:
            cuerpo["generationConfig"] = config
        cab = {"x-goog-api-key": "" if isinstance(clave, dict) else clave}
        url = _base("gemini", "https://generativelanguage.googleapis.com") + f"/v1beta/models/{modelo}:generateContent"
        return url, cab, cuerpo

    if proveedor == "openai":
        cuerpo = {
            "model": modelo,
            "messages": [
                {"role": "system", "content": sistema},
                {"role": "user", "content": [
                    {"type": "text", "text": texto},
                    {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}", "detail": "high"}},
                ]},
            ],
            "max_completion_tokens": 3000 if variante.get("reasoning_effort") in ("none", "minimal") else 16000,
        }
        cuerpo.update(variante)
        cab = {"authorization": "" if isinstance(clave, dict) else f"Bearer {clave}"}
        return _base("openai", "https://api.openai.com") + "/v1/chat/completions", cab, cuerpo

    raise ErrorIA("Proveedor desconocido", "otro")


def _extraer(proveedor, cuerpo_txt):
    """Devuelve (texto, se_corto)."""
    j = json.loads(cuerpo_txt)
    if proveedor == "claude":
        texto = "".join(b.get("text", "") for b in j.get("content", []) if b.get("type") == "text")
        return texto.strip(), j.get("stop_reason") == "max_tokens"
    if proveedor == "gemini":
        cands = j.get("candidates") or []
        if not cands:
            razon = (j.get("promptFeedback") or {}).get("blockReason")
            raise ErrorIA("Gemini no quiso contestar esa pregunta." if razon else "Gemini no devolvió respuesta.",
                          "peticion", cuerpo_txt[:300])
        partes = (cands[0].get("content") or {}).get("parts") or []
        texto = "".join(p.get("text", "") for p in partes if not p.get("thought"))
        return texto.strip(), cands[0].get("finishReason") == "MAX_TOKENS"
    if proveedor == "openai":
        ch = (j.get("choices") or [{}])[0]
        contenido = (ch.get("message") or {}).get("content") or ""
        if isinstance(contenido, list):
            contenido = "".join(p.get("text", "") for p in contenido if isinstance(p, dict))
        return contenido.strip(), ch.get("finish_reason") == "length"
    return "", False


# ---------------------------------------------------------------- cliente

# Si un modelo esta saturado (o sin cupo, como Gemini gratis), se prueba otro del mismo proveedor con la misma clave
ALTERNOS = {
    "gemini": ["gemini-flash-latest", "gemini-flash-lite-latest", "gemini-pro-latest"],
    "claude": ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"],
    "openai": ["gpt-6-luna", "gpt-6.1-terra"],
}
TIEMPO_MAX = 45          # segundos maximos intentando antes de rendirse
TIEMPO_MAX_LENTO = 150   # si los modelos tardan (Gemini gratis a veces se queda pensando), se prueba otro hasta aqui
RECORDAR_ALTERNO = 180   # si el elegido estaba saturado, se usa el que si contesto por 3 minutos
# EXCLUSIVE va contra reloj (2 a 4 s en Canvas): si una llamada se tarda, se corta antes y se responde con
# lo que haya, en vez de esperar los 40-120 s del flujo general.
TIEMPO_EXCLUSIVE = 18
TIEMPO_EXCLUSIVE_ALTO = 28


def tiempo_de_espera(preciso):
    """Segundos maximos de una llamada a la IA segun el sabor y el modo (rapido, preciso o 'alto')."""
    if sabor.es_exclusive():
        return TIEMPO_EXCLUSIVE_ALTO if preciso == "alto" else TIEMPO_EXCLUSIVE
    return 120 if preciso == "alto" else 90 if preciso else 40


class ClienteIA:
    def __init__(self):
        self._recordado = {}           # (proveedor, modelo, preciso) -> indice de variante
        self._alterno = {}             # (proveedor, modelo) -> (modelo que si contesto, hasta cuando)
        self._candado = threading.Lock()
        self.pausa = 1.0               # (las pruebas la bajan)
        self.restantes = None          # preguntas que le quedan (lo dice el servidor de NO LIMIT)

    def modelos_a_probar(self, proveedor, modelo, permitidos=None):
        # (con la IA incluida solo se prueban las que trae el plan)
        orden = [modelo] + [m for m in ALTERNOS.get(proveedor, []) if m != modelo
                            and (permitidos is None or m in permitidos)]
        alterno = self._alterno.get((proveedor, modelo))
        if alterno and alterno[1] > time.time() and alterno[0] in orden:
            orden.remove(alterno[0])
            orden.insert(0, alterno[0])
        return orden

    def preguntar(self, proveedor, modelo, clave, sistema, b64, mime, texto, preciso=False, reintentos=1):
        servidor = isinstance(clave, dict)
        if servidor and not clave.get("codigo"):
            raise ErrorIA("Pega tu código de NO LIMIT para empezar.", "licencia")
        if not clave:
            raise ErrorIA(f"Falta tu clave de {PROVEEDORES[proveedor].nombre}.", "clave")
        inicio = time.time()
        primero = None
        for m in self.modelos_a_probar(proveedor, modelo, clave.get("permitidos") if servidor else None):
            lento = False
            for intento in range(2):
                try:
                    res = self._una(proveedor, m, clave, sistema, b64, mime, texto, preciso)
                except ErrorIA as e:
                    if e.tipo in ("clave", "saldo", "peticion", "licencia", "plan"):
                        raise
                    primero = primero or e
                    if e.tipo == "modelo":
                        break                   # ese modelo no esta para esta cuenta: el siguiente
                    if e.tipo == "red" and "timed out" in (e.detalle or "").lower():
                        if time.time() - inicio > TIEMPO_MAX_LENTO:
                            raise e
                        lento = True
                        break                   # ese modelo se tardo demasiado (saturado): el siguiente
                    if time.time() - inicio > TIEMPO_MAX or (e.tipo == "red" and intento):
                        raise primero
                    if intento == 0:
                        time.sleep(self.pausa * (1.5 if e.tipo == "limite" else 1.0))
                    continue
                with self._candado:
                    if m != modelo:
                        self._alterno[(proveedor, modelo)] = (m, time.time() + RECORDAR_ALTERNO)
                    else:
                        self._alterno.pop((proveedor, modelo), None)
                return res
            if primero is not None and primero.tipo == "red" and not lento:
                raise primero
        raise primero or ErrorIA("No se pudo hablar con la IA.", "otro")

    def _una(self, proveedor, modelo, clave, sistema, b64, mime, texto, preciso):
        """Una pregunta a un modelo (probando las variantes que acepte). Lanza ErrorIA."""
        variantes = _variantes(proveedor, preciso)
        llave = (proveedor, modelo, preciso)
        i = self._recordado.get(llave, 0)
        ultimo = None
        while i < len(variantes):
            url, cab, cuerpo = _peticion(proveedor, modelo, clave, sistema, b64, mime, texto, variantes[i])
            info = {}
            estado, resp = _http("POST", url, cab, cuerpo, timeout=tiempo_de_espera(preciso), respuesta=info)
            if info.get("x-nl-restantes", "").isdigit():
                self.restantes = int(info["x-nl-restantes"])
            if estado == 200:
                with self._candado:
                    self._recordado[llave] = i
                return _extraer(proveedor, resp)
            error = (_traducir_servidor(proveedor, estado, resp) if isinstance(clave, dict)
                     else _traducir(proveedor, estado, resp))
            if estado == 400 and error.tipo == "peticion" and i + 1 < len(variantes):
                ultimo = error
                i += 1          # este modelo no acepta esta variante: se prueba la siguiente
                continue
            raise error
        raise ultimo or ErrorIA("No se pudo hablar con la IA.", "otro")


def validar_clave(proveedor, clave, timeout=20):
    """Revisa la clave con una consulta gratis (lista de modelos). Devuelve None si sirve o ErrorIA."""
    clave = (clave or "").strip()
    if not clave:
        return ErrorIA("Pega tu clave primero.", "clave")
    if proveedor == "claude":
        url = _base("claude", "https://api.anthropic.com") + "/v1/models?limit=1"
        cab = {"x-api-key": clave, "anthropic-version": "2023-06-01"}
    elif proveedor == "gemini":
        url = _base("gemini", "https://generativelanguage.googleapis.com") + "/v1beta/models?pageSize=1"
        cab = {"x-goog-api-key": clave}
    else:
        url = _base("openai", "https://api.openai.com") + "/v1/models"
        cab = {"authorization": f"Bearer {clave}"}
    try:
        estado, resp = _http("GET", url, cab, timeout=timeout)
    except ErrorIA as e:
        return e
    if estado == 200:
        return None
    return _traducir(proveedor, estado, resp)


def clave_parece_de(clave):
    """Adivina de que proveedor es una clave por como empieza."""
    clave = (clave or "").strip()
    if clave.startswith("sk-ant-"):
        return "claude"
    if clave.startswith("AIza"):
        return "gemini"
    if clave.startswith("sk-"):
        return "openai"
    return None
