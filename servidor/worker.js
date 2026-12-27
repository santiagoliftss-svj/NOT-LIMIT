// Servidor de NO LIMIT (Cloudflare Worker).
//
// La app ya no lleva clave de IA: manda la captura y el codigo NO LIMIT aqui. El servidor:
//   1. revisa que el codigo exista, este pagado y no este bloqueado (licencias.json de la pagina),
//   2. revisa que no se use en mas compus de las del plan (asi no se comparte),
//   3. cuenta las preguntas del mes (y del dia) contra el limite del plan,
//   4. revisa que la IA que eligio venga en su plan (las caras cuentan por mas de una pregunta),
//   5. llama a esa IA (Gemini, Claude o ChatGPT) con la clave del dueno (secretos GEMINI_KEY, CLAUDE_KEY y
//      OPENAI_KEY: nunca salen de aqui) y regresa la respuesta tal cual,
//   6. si esa IA responde 429 o 5xx, reintenta (a 1 s y a 2 s); si sigue caida o ya no tiene saldo, le
//      pregunta a otra IA del plan (Gemini -> ChatGPT -> Claude), convirtiendo el pedido y la respuesta, y
//      cobra segun la IA que contesto.
//
// Todo lo que se guarda (uso, compus) vive en un Durable Object con SQLite ("Cuentas").

import { HUELLAS } from "./huellas.js";
import { POOL, POOL_DESDE, POOL_N } from "./pool.js";
import { metodosSoporte, sesionEsDueno, soporte, tablasSoporte } from "./soporte.js";
import { metodosPanel, tablasPanel } from "./panel.js";
import { NOMBRES as NOMBRES_PAGO, PLANES_OFERTA, catalogo, codigoDe, crearPago, datosDeSesion, finDePeriodo, firmaValida, idDe, listos,
         planDePrecio, stripe, subirLista, sumarDias, sumarMeses } from "./pagos.js";

const LISTA = "https://santiagoliftss-svj.github.io/NOT-LIMIT/licencias.json";
const URLS = { gemini: "https://generativelanguage.googleapis.com", claude: "https://api.anthropic.com", openai: "https://api.openai.com" };
const NOMBRE_IA = { gemini: "Gemini", claude: "Claude", openai: "ChatGPT" };
const SAL_RAPIDA = "NO-LIMIT-SRV-1";
const VUELTAS_RAPIDA = 2000;

// Lo que trae cada plan (licencias.json puede cambiarlo con "limites", "por_dia" y "equipos")
const LIMITES = { basico: 150, pro: 400, exclusive: 350, premium: 600 };
const POR_DIA = { basico: 60, pro: 120, exclusive: 150, premium: 250 };
const EQUIPOS = { basico: 1, pro: 1, exclusive: 1, premium: 2 };
const PLAN_NORMAL = "pro";
const NOMBRES = { basico: "Básico", pro: "Pro", exclusive: "EXCLUSIVE", premium: "Premium" };

const LLAMADAS_POR_PREGUNTA = 12;      // una pregunta son ~3 llamadas (ubicar, contestar, revisar); mas que esto cuenta otra
// Codigo de un solo uso: se queda amarrado a la(s) primera(s) compu(s) donde se activa. Ya NO se suelta solo con el
// tiempo; solo el dueno lo libera con reiniciar_equipos en licencias.json.
const MAX_CUERPO = 8 * 1024 * 1024;

// Las IAs de cada plan (las ligeras de cada una van incluidas: con ellas se ubica y se revisa la pregunta)
const BASICO = ["gemini-flash-lite-latest"];
const PRO = [...BASICO, "gemini-flash-latest", "claude-haiku-5-5", "gpt-6-luna"];
// EXCLUSIVE = Pro pero con Claude Sonnet (su IA estrella); Haiku se queda como respaldo si Sonnet se cae
const EXCLUSIVE = [...PRO, "claude-sonnet-5-5"];
const PREMIUM = [...EXCLUSIVE, "gemini-pro-latest", "claude-opus-5-5", "gpt-6.1-terra"];
export const PLAN_MODELOS = { basico: BASICO, pro: PRO, exclusive: EXCLUSIVE, premium: PREMIUM };
// Las caras cuentan por mas preguntas (asi un cliente no te cuesta mas de lo que paga)
export const PESOS = { "gemini-pro-latest": 2, "gpt-6.1-terra": 2, "claude-opus-5-5": 5 };
const NOMBRE_MODELO = {
  "gemini-flash-lite-latest": "Gemini Flash Lite", "gemini-flash-latest": "Gemini Flash", "gemini-pro-latest": "Gemini Pro",
  "claude-haiku-5-5": "Claude Haiku", "claude-sonnet-5-5": "Claude Sonnet", "claude-opus-5-5": "Claude Opus",
  "gpt-6-luna": "GPT-6 Luna", "gpt-6.1-terra": "GPT-6.1 Terra",
};
// Precios oficiales en dolares por millon de tokens: [entrada, salida, entrada que ya estaba en cache].
// Revisados el 26 dic 2026 en platform.claude.com, developers.openai.com y aistudio.google.com. Son los de lista: el
// recibo de cada IA manda, pero con esto se ve cuanto cuesta cada cliente y cada modelo.
const PRECIOS = {
  "gemini-flash-lite-latest": [0.30, 2.50, 0.03], "gemini-flash-latest": [0.75, 3.75, 0.075], "gemini-pro-latest": [2, 12, 0.20],
  "claude-haiku-5-5": [0.10, 0.50, 0.01], "claude-sonnet-5-5": [2, 10, 0.10], "claude-opus-5-5": [4, 20, 0.20],
  "gpt-6-luna": [0.10, 0.50, 0.01], "gpt-6.1-terra": [1, 5, 0.05],
};
// los "latest" de Gemini cambian de modelo solos: si contesta otro, se cobra con el precio de ese
const PRECIOS_VERSION = { "gemini-3.5-flash-lite": [0.30, 2.50, 0.03], "gemini-3.8-flash": [0.75, 3.75, 0.075], "gemini-3.1-pro-preview": [2, 12, 0.20],
                          "gemini-4-carbon": [4, 20, 0.20], "gemini-4-neon": [3, 15, 0.15], "gemini-4-hydrogen": [1.50, 7.50, 0.075] };

// lo que dice cada IA que gasto, separando lo que salio de cache (es mas barato) y que version contesto
export function detalleUso(ia, texto) {
  const u = usoDe(ia, texto);
  let cache = 0, escritura = 0, version = "";
  try {
    const j = JSON.parse(texto);
    if (ia === "claude") { cache = (j.usage || {}).cache_read_input_tokens || 0; escritura = (j.usage || {}).cache_creation_input_tokens || 0; version = String(j.model || ""); }
    else if (ia === "openai") { cache = (((j.usage || {}).prompt_tokens_details) || {}).cached_tokens || 0; version = String(j.model || ""); }
    else { cache = (j.usageMetadata || {}).cachedContentTokenCount || 0; version = String(j.modelVersion || "").replace(/^models\//, ""); }
  } catch {}
  return { ...u, cache: Math.min(cache, u.tin), escritura, version: version.slice(0, 60) };
}
// cuantos centavos de dolar costo una respuesta
export function costoIA(modelo, u, dia) {
  let p = PRECIOS_VERSION[u.version] || PRECIOS[modelo] || [2, 10, 0.2];
  if ((u.version === "gemini-3.8-flash" || (modelo === "gemini-flash-latest" && !PRECIOS_VERSION[u.version])) && dia >= "2027-01-01") p = [1.50, 7.50, 0.15];   // (precio de lanzamiento hasta el 31 dic 2026)
  if (modelo === "claude-haiku-5-5" && u.tin + u.escritura > 100000) p = [0.50, 2.50, 0.05];
  if (modelo === "gemini-pro-latest" && u.tin > 200000 && p[0] === 2) p = [4, 18, 0.40];
  return ((u.tin - u.cache) * p[0] + u.cache * p[2] + u.escritura * p[0] * 1.25 + u.tout * p[1]) / 1e4;
}
// apunta lo que gasto una respuesta (num 0 = el asistente de soporte de la pagina)
export async function apuntarIA(env, { num, ia, modelo, crudo }) {
  const u = detalleUso(ia, crudo), dia = fechaMx();
  return alCuaderno(env, "/gasto", { num, mes: dia.slice(0, 7), dia, modelo, version: u.version, tin: u.tin + u.escritura, tout: u.tout, tcache: u.cache, centavos: costoIA(modelo, u, dia) });
}

// ---------------------------------------------------------------- utilidades

function json(status, obj, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

function error(status, tipo, mensaje) {
  return json(status, { error: { tipo, message: mensaje } });
}

export function normalizar(texto) {
  let t = String(texto || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (t.startsWith("NL") && t.length === 14) t = t.slice(2);
  return t.replace(/O/g, "0").replace(/I/g, "1").replace(/L/g, "1");
}

const _rapidas = new Map();
export async function rapida(normal) {
  if (_rapidas.has(normal)) return _rapidas.get(normal);
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(normal), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(SAL_RAPIDA), iterations: VUELTAS_RAPIDA },
    llave, 256);
  const hex = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (_rapidas.size < 2000) _rapidas.set(normal, hex);
  return hex;
}

export function horaMx(ms = Date.now()) {
  // AAAA-MM-DDTHH:MM en la hora de Mexico
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export function fechaMx(ms = Date.now()) {
  // AAAA-MM-DD en la hora de Mexico
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(ms));
}

// ---------------------------------------------------------------- la lista de la pagina (licencias.json)

let _lista = null;
let _listaHasta = 0;

async function obtenerLista(env) {
  const ahora = Date.now();
  if (_lista && ahora < _listaHasta) return _lista;
  try {
    const r = await fetch(`${env.LISTA_URL || LISTA}?t=${Math.floor(ahora / 60000)}`, { headers: { "user-agent": "no-limit-servidor" } });
    if (!r.ok) throw new Error(`lista ${r.status}`);
    const datos = await r.json();
    if (!datos || typeof datos !== "object") throw new Error("lista rara");
    _lista = datos;
    _listaHasta = ahora + 60 * 1000;
  } catch (e) {
    if (!_lista) throw e;
    _listaHasta = ahora + 15 * 1000;   // se usa la ultima que si bajo
  }
  return _lista;
}

function deLista(lista, campo, plan, normal) {
  const v = (lista[campo] || {})[plan];
  return Number.isFinite(v) ? v : normal[plan];
}

// limite_codigo: { "2": 600 } o { "2": { "limite": 600, "hasta": "2026-12-13" } } (despues de esa fecha ya no cuenta)
export function limitePropio(v, hoy) {
  if (Number.isFinite(v)) return v;
  if (v && Number.isFinite(v.limite) && (!v.hasta || String(hoy) <= String(v.hasta))) return v.limite;
  return null;
}

export function estadoDe(num, huella, lista, hoy, ahora = horaMx()) {
  const plan = String((lista.planes || {})[String(num)] || PLAN_NORMAL).toLowerCase();
  const p = NOMBRES[plan] ? plan : PLAN_NORMAL;
  const duenos = (lista.duenos || []).map(Number);
  const sinLimite = duenos.includes(num) || (lista.sin_limite || []).map(Number).includes(num);
  const base = {
    num, plan: p, nombre: NOMBRES[p], dueno: duenos.includes(num), sinLimite,
    // (un codigo puede traer su propio limite: los que pagaron antes del cambio de precios lo conservan hasta renovar)
    limite: limitePropio((lista.limite_codigo || {})[String(num)], hoy) ?? deLista(lista, "limites", p, LIMITES),
    porDia: deLista(lista, "por_dia", p, POR_DIA),
    equipos: deLista(lista, "equipos", p, EQUIPOS),
    reinicio: String((lista.reiniciar_equipos || {})[String(num)] || ""),
    vence: (lista.vencen || {})[String(num)] || null,
  };
  if ((lista.bloqueadas || []).map((h) => String(h).toLowerCase()).includes(huella)) {
    return { ...base, activa: false, motivo: "bloqueado", mensaje: "Ese código está bloqueado. Pídele uno nuevo a quien te vendió NO LIMIT." };
  }
  if (!base.vence) {
    return { ...base, activa: false, motivo: "sin_activar", mensaje: "Tu código todavía no está activado. Paga tu plan y pídele a tu vendedor que lo active." };
  }
  if (String(base.vence) < hoy) {
    return { ...base, activa: false, motivo: "vencido", mensaje: `Tu plan venció el ${base.vence}. Renuévalo para seguir.` };
  }
  // vencen_hora: {"2": "2026-11-20T13:55"} -> se acaba a esa hora exacta (hora de Mexico): pruebas de unos minutos
  const hora = String((lista.vencen_hora || {})[String(num)] || "");
  if (hora && hora <= ahora) {
    return { ...base, activa: false, motivo: "vencido", mensaje: "Se acabó tu prueba. Paga tu plan para seguir." };
  }
  return { ...base, activa: true, motivo: "ok" };
}

export function permitido(modelo, estado) {
  if (!NOMBRE_MODELO[modelo]) return false;
  return estado.dueno || (PLAN_MODELOS[estado.plan] || PRO).includes(modelo);
}

function planDe(modelo) {
  if (BASICO.includes(modelo)) return "Básico";
  if (PRO.includes(modelo)) return "Pro";
  if (EXCLUSIVE.includes(modelo)) return "EXCLUSIVE";
  return "Premium";
}

// que IA y que modelo pide la app (habla igual que cada IA: el servidor solo pone la clave)
export function queIA(ruta, cuerpo) {
  const g = ruta.match(/^\/v1beta\/models\/([\w.\-]+):generateContent$/);
  if (g) return { ia: "gemini", modelo: g[1], destino: `/v1beta/models/${g[1]}:generateContent` };
  if (ruta === "/v1/messages" || ruta === "/v1/chat/completions") {
    let modelo = "";
    try { modelo = String(JSON.parse(cuerpo).model || ""); } catch {}
    return { ia: ruta === "/v1/messages" ? "claude" : "openai", modelo, destino: ruta };
  }
  return null;
}

export function usoDe(ia, texto) {
  try {
    const j = JSON.parse(texto);
    if (ia === "claude") {
      const u = j.usage || {};
      return { tin: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0), tout: u.output_tokens || 0 };
    }
    if (ia === "openai") {
      const u = j.usage || {};
      return { tin: u.prompt_tokens || 0, tout: u.completion_tokens || 0 };
    }
    const u = j.usageMetadata || {};
    return { tin: u.promptTokenCount || 0, tout: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
  } catch {
    return { tin: 0, tout: 0 };
  }
}

const SIN_SALDO = /credit balance|insufficient_quota|exceeded your current quota|billing|payment/i;
const CLAVE_MALA = /api key|api_key|x-api-key|authentication|permission|incorrect api key/i;

// ---------------------------------------------------------------- reintentos y respaldo entre IAs

const ESPERAS = [1000, 2000];   // 429 o 5xx: se reintenta a 1 s y a 2 s
const ORDEN_RESPALDO = ["gemini", "openai", "claude"];
// de que IA es cada modelo y que tan caro es (solo se respalda con una del mismo nivel o mas ligera)
const IA_DE = {
  "gemini-flash-lite-latest": "gemini", "gemini-flash-latest": "gemini", "gemini-pro-latest": "gemini",
  "claude-haiku-5-5": "claude", "claude-sonnet-5-5": "claude", "claude-opus-5-5": "claude",
  "gpt-6-luna": "openai", "gpt-6.1-terra": "openai",
};
const NIVEL_IA = { "gemini-flash-lite-latest": 0, "gemini-flash-latest": 1, "claude-haiku-5-5": 1, "gpt-6-luna": 1,
                    "gemini-pro-latest": 2, "claude-sonnet-5-5": 2, "gpt-6.1-terra": 2, "claude-opus-5-5": 3 };

function dormir(ms) {
  return new Promise((listo) => setTimeout(listo, ms));
}

function destinoDe(ia, modelo) {
  if (ia === "gemini") return `/v1beta/models/${modelo}:generateContent`;
  return ia === "claude" ? "/v1/messages" : "/v1/chat/completions";
}

function cabeceras(ia, clave, req) {
  const cab = { "content-type": "application/json" };
  if (ia === "gemini") cab["x-goog-api-key"] = clave;
  if (ia === "claude") {
    cab["x-api-key"] = clave;
    cab["anthropic-version"] = req.headers.get("anthropic-version") || "2023-06-01";
  }
  if (ia === "openai") cab.authorization = `Bearer ${clave}`;
  return cab;
}

function reintentar(r) {
  return !r || r.status === 429 || r.status >= 500;   // (ni contesto, o esta saturada)
}

function caida(status, texto) {
  return status === 401 || status === 403 || status === 404 || status === 429 || status >= 500 ||
         SIN_SALDO.test(texto) || CLAVE_MALA.test(texto);
}

async function conReintentos(url, cab, cuerpo) {
  for (let i = 0; ; i++) {
    let r = null, texto = "";
    try {
      r = await fetch(url, { method: "POST", headers: cab, body: cuerpo });
      texto = await r.text();
    } catch {
      r = null;
    }
    if (r && r.ok) return { r, texto };
    if (!reintentar(r) || i >= ESPERAS.length) return { r, texto };
    await dormir(ESPERAS[i]);
  }
}

// a que IAs se le puede preguntar si se cae la que pidio la app (sin salirse del plan: misma IA de su plan y
// que no cueste mas preguntas que la que fallo)
export function respaldosDe(modelo, estado) {
  const peso = PESOS[modelo] || 1;
  const disponibles = Object.keys(NOMBRE_MODELO)
    .filter((m) => m !== modelo && permitido(m, estado) && (PESOS[m] || 1) <= peso);
  const orden = [];
  for (const ia of ORDEN_RESPALDO) {
    if (IA_DE[modelo] === ia) continue;
    const suyos = disponibles.filter((m) => IA_DE[m] === ia).sort((a, b) => (NIVEL_IA[b] ?? 1) - (NIVEL_IA[a] ?? 1));
    if (suyos.length) orden.push(suyos[0]);   // (el mas parecido al que fallo)
  }
  return orden;
}

// el pedido en una forma comun (sistema, mensajes, imagenes) para poder decirlo como otra IA
function aNeutro(ia, j) {
  const n = { sistema: "", mensajes: [], max: 0, temperatura: null };
  const bloques = (c) => {
    if (typeof c === "string") return c ? [{ t: c }] : [];
    if (!Array.isArray(c)) return [];
    const fuera = [];
    for (const b of c) {
      if (!b || typeof b !== "object") continue;
      if (typeof b.text === "string") fuera.push({ t: b.text });
      else if (b.inlineData || b.inline_data) {
        const d = b.inlineData || b.inline_data;
        if (d && d.data) fuera.push({ img: d.mimeType || d.mime_type || "image/png", b64: d.data });
      } else if (b.source && b.source.data) {
        fuera.push({ img: b.source.media_type || "image/png", b64: b.source.data });
      } else if (b.image_url) {
        const u = String((b.image_url && b.image_url.url) || b.image_url);
        const m = u.match(/^data:([^;]+);base64,(.+)$/s);
        if (m) fuera.push({ img: m[1], b64: m[2] });
      }
    }
    return fuera;
  };
  const mete = (rol, contenido) => {
    const bs = bloques(contenido);
    if (bs.length) n.mensajes.push({ rol, bloques: bs });
  };
  if (ia === "gemini") {
    const s = j.systemInstruction || j.system_instruction || j.system;
    n.sistema = bloques((s && s.parts) || s).map((b) => b.t || "").filter(Boolean).join("\n");
    for (const c of j.contents || []) mete(c.role === "model" ? "assistant" : "user", c.parts);
    const g = j.generationConfig || {};
    n.max = g.maxOutputTokens || 0;
    n.temperatura = Number.isFinite(g.temperature) ? g.temperature : null;
  } else if (ia === "claude") {
    n.sistema = bloques(j.system).map((b) => b.t || "").filter(Boolean).join("\n");
    for (const m of j.messages || []) mete(m.role === "assistant" ? "assistant" : "user", m.content);
    n.max = j.max_tokens || 0;
    n.temperatura = Number.isFinite(j.temperature) ? j.temperature : null;
  } else {
    for (const m of j.messages || []) {
      if (m.role === "system") {
        const s = bloques(m.content).map((b) => b.t || "").filter(Boolean).join("\n");
        if (s) n.sistema = n.sistema ? n.sistema + "\n" + s : s;
        continue;
      }
      mete(m.role === "assistant" ? "assistant" : "user", m.content);
    }
    n.max = j.max_completion_tokens || j.max_tokens || 0;
    n.temperatura = Number.isFinite(j.temperature) ? j.temperature : null;
  }
  return n;
}

// ese pedido, dicho como la IA de respaldo (sin las variantes de "pensar" que no entiende)
function deNeutro(ia, modelo, n) {
  if (ia === "gemini") {
    const cfg = {};
    if (n.max) cfg.maxOutputTokens = n.max;
    if (n.temperatura !== null) cfg.temperature = n.temperatura;
    return { ...(n.sistema ? { systemInstruction: { parts: [{ text: n.sistema }] } } : {}),
             contents: n.mensajes.map((m) => ({ role: m.rol === "assistant" ? "model" : "user",
               parts: m.bloques.map((b) => (b.t !== undefined ? { text: b.t } : { inlineData: { mimeType: b.img, data: b.b64 } })) })),
             ...(Object.keys(cfg).length ? { generationConfig: cfg } : {}) };
  }
  if (ia === "claude") {
    return { model: modelo, max_tokens: n.max || 4096,
             ...(n.sistema ? { system: n.sistema } : {}),
             messages: n.mensajes.map((m) => ({ role: m.rol, content: m.bloques.map((b) =>
               (b.t !== undefined ? { type: "text", text: b.t } : { type: "image", source: { type: "base64", media_type: b.img, data: b.b64 } })) })),
             ...(n.temperatura !== null ? { temperature: n.temperatura } : {}) };
  }
  return { model: modelo,
           messages: [...(n.sistema ? [{ role: "system", content: n.sistema }] : []),
                      ...n.mensajes.map((m) => ({ role: m.rol, content: m.bloques.map((b) =>
                        (b.t !== undefined ? { type: "text", text: b.t } : { type: "image_url", image_url: { url: `data:${b.img};base64,${b.b64}` } })) }))],
           ...(n.max ? { max_completion_tokens: n.max } : {}),
           ...(n.temperatura !== null ? { temperature: n.temperatura } : {}) };
}

export function convertirPedido(iaOrigen, cuerpo, iaDestino, modeloDestino) {
  let j;
  try { j = typeof cuerpo === "string" ? JSON.parse(cuerpo) : cuerpo; } catch { return null; }
  if (!j || typeof j !== "object") return null;
  const n = aNeutro(iaOrigen, j);
  if (!n.mensajes.length) return null;
  return JSON.stringify(deNeutro(iaDestino, modeloDestino, n));
}

function textoYFinal(ia, j) {
  try {
    if (ia === "claude") {
      const t = (j.content || []).filter((b) => b && b.type === "text").map((b) => b.text || "").join("");
      return { texto: t, final: String(j.stop_reason || "") };
    }
    if (ia === "openai") {
      const ch = (j.choices || [])[0] || {};
      let c = (ch.message || {}).content || "";
      if (Array.isArray(c)) c = c.map((p) => (p && p.text) || "").join("");
      return { texto: String(c || ""), final: String(ch.finish_reason || "") };
    }
    const c = (j.candidates || [])[0] || {};
    const t = ((c.content || {}).parts || []).filter((p) => p && !p.thought).map((p) => p.text || "").join("");
    return { texto: t, final: String(c.finishReason || "") };
  } catch {
    return { texto: "", final: "" };
  }
}

// la respuesta de la IA que contesto, dicha como la IA que pidio la app
export function convertirRespuesta(iaOriginal, modelo, iaQueContesto, crudo) {
  let j;
  try { j = JSON.parse(crudo); } catch { return null; }
  const { texto, final } = textoYFinal(iaQueContesto, j);
  const u = usoDe(iaQueContesto, crudo);
  const corto = /max|length/i.test(final);
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  if (iaOriginal === "gemini") return { tin: u.tin, tout: u.tout, json: {
    candidates: [{ content: { role: "model", parts: [{ text: texto }] }, finishReason: corto ? "MAX_TOKENS" : "STOP" }],
    usageMetadata: { promptTokenCount: u.tin, candidatesTokenCount: u.tout, totalTokenCount: u.tin + u.tout } } };
  if (iaOriginal === "claude") return { tin: u.tin, tout: u.tout, json: {
    id: "msg_nl_" + id, type: "message", role: "assistant", model: modelo,
    content: [{ type: "text", text: texto }], stop_reason: corto ? "max_tokens" : "end_turn",
    usage: { input_tokens: u.tin, output_tokens: u.tout } } };
  return { tin: u.tin, tout: u.tout, json: {
    id: "chatcmpl-nl-" + id, object: "chat.completion", model: modelo,
    choices: [{ index: 0, message: { role: "assistant", content: texto }, finish_reason: corto ? "length" : "stop" }],
    usage: { prompt_tokens: u.tin, completion_tokens: u.tout, total_tokens: u.tin + u.tout } } };
}

async function alCuaderno(env, ruta, datos) {
  const stub = env.CUENTAS.get(env.CUENTAS.idFromName("todas"));
  const r = await stub.fetch(`https://cuentas${ruta}`, { method: "POST", body: JSON.stringify(datos) });
  return r.json();
}

// ---------------------------------------------------------------- opiniones de la pagina (publicas)
//   GET  /opiniones            -> las que se ven (el dueno, con su codigo, ve tambien las ocultas)
//   POST /opiniones            -> {nombre, estrellas, texto} publica; regresa {id, llave} (la llave sirve para borrarla)
//   POST /opiniones/borrar     -> {id, llave} (o el dueno con su codigo)
//   POST /opiniones/reportar   -> {id}: con 3 reportes de gente distinta se oculta sola
//   POST /opiniones/responder  -> {id, texto} solo el dueno
//   POST /opiniones/mostrar    -> {id} solo el dueno (la regresa si la ocultaron los reportes)
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS",
               "access-control-allow-headers": "content-type, x-nl-codigo, authorization, x-nl-llave", "access-control-max-age": "86400" };

async function sha(texto) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// los codigos que vende Stripe (pool.js): huella rapida -> [numero, huella de la app]
const POOL_R = {};
for (const [n, [r, h]] of Object.entries(POOL)) POOL_R[r] = [Number(n), h];

function filaDe(r0, env) {
  return HUELLAS[r0] || POOL_R[r0] || (env.HUELLAS_PRUEBA ? JSON.parse(env.HUELLAS_PRUEBA)[r0] : undefined);   // (prueba: solo pruebas)
}

async function esDueno(req, env) {
  const normal = normalizar(req.headers.get("x-nl-codigo"));
  if (normal.length !== 12) return false;
  const fila = filaDe(await rapida(normal), env);
  if (!fila) return false;
  try {
    const lista = await obtenerLista(env);
    return Boolean(estadoDe(fila[0], fila[1], lista, fechaMx()).dueno);
  } catch {
    return false;
  }
}

// el dueno que entro con Google (o con su codigo) en la pagina: vale su sesion, como en el panel
async function sesionDueno(req, env) {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer /, "").trim().slice(0, 100);
  if (!t) return false;
  try {
    const s = await alCuaderno(env, "/sop/sesion", { hash: await sha("NL-SES|" + t), ahora: Date.now() });
    return s.sesion ? sesionEsDueno(s.sesion, await obtenerLista(env), env) : false;
  } catch {
    return false;
  }
}

async function opiniones(req, env, url) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const accion = url.pathname.slice("/opiniones".length).replace(/^\//, "") || (req.method === "POST" ? "nueva" : "lista");
  let b = {};
  if (req.method === "POST") {
    const crudo = await req.text();
    if (crudo.length > 4000) return json(413, { ok: false, mensaje: "Muy largo." }, CORS);
    try { b = JSON.parse(crudo || "{}"); } catch { return json(400, { ok: false, mensaje: "Pedido raro." }, CORS); }
  } else if (accion !== "lista") {
    return json(405, { ok: false, mensaje: "No existe." }, CORS);
  }
  const ip = await sha("NL-OP|" + (req.headers.get("cf-connecting-ip") || "sin-ip"));
  const dueno = (await sesionDueno(req, env)) || (await esDueno(req, env));
  const datos = { ...b, ip, dueno, ahora: Date.now(), dia: fechaMx() };
  if (accion === "nueva") datos.llaveNueva = crypto.randomUUID().replace(/-/g, "");
  if (accion === "borrar" && b.llave) datos.llaveHash = await sha(String(b.llave));
  if (accion === "nueva") datos.llaveHash = await sha(datos.llaveNueva);
  const r = await alCuaderno(env, "/op/" + accion, datos);
  if (r.ok && accion === "nueva") r.llave = datos.llaveNueva;
  return json(r.ok ? 200 : (r.status || 400), r, CORS);
}

// ---------------------------------------------------------------- pagos con Stripe (ver pagos.js)

async function leerJson(req, max = 4000) {
  const crudo = await req.text();
  if (crudo.length > max) return null;
  try { return JSON.parse(crudo || "{}"); } catch { return null; }
}

function ayudas(env) {
  return {
    hoy: fechaMx(),
    fechaDe: (ms) => fechaMx(ms),
    venceDe: async (num) => ((await obtenerLista(env)).vencen || {})[String(num)] || null,
  };
}

async function respuestaVenta(env, r) {
  const v = r.venta;
  const estado = v.estado === "activo" ? (r.publicado ? "activo" : "activando")
               : v.estado === "esperando" ? "esperando_pago" : v.estado;
  return { ok: true, estado, numero: v.num, plan: v.plan, nombre: NOMBRES_PAGO[v.plan] || v.plan, vence: v.vence || null,
           renovado: Boolean(v.renovar), codigo: v.renovar ? null : await codigoDe(env.NL_MAESTRA, v.num),
           ficha: v.estado === "esperando" ? v.ficha || null : null, auto: Boolean(v.sub) };
}

// la oferta que esta corriendo (o null). La pagina pregunta seguido, asi que se guarda unos segundos
let _oferta = null, _ofertaHasta = 0;
export function olvidarOferta() { _oferta = null; _ofertaHasta = 0; }
async function ofertaActiva(env) {
  if (Date.now() >= _ofertaHasta) {
    _oferta = (await alCuaderno(env, "/pan/oferta_activa", { ahora: Date.now() })).oferta || null;
    _ofertaHasta = Date.now() + 5000;
  }
  return _oferta && _oferta.fin > Date.now() ? _oferta : null;
}

// al pagar se pregunta fresco y con 15 s de gracia (lo que tarda en llegar el clic). Si falla, se cobra normal: nunca tumba el pago
async function ofertaAlPagar(env) {
  try { return (await alCuaderno(env, "/pan/oferta_activa", { ahora: Date.now(), gracia: 15000 })).oferta || null; } catch { return null; }
}

async function verOferta(req, env) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const o = listos(env) ? await ofertaActiva(env) : null;
  return json(200, { ok: true, ahora: Date.now(), oferta: o ? { id: o.id, pct: o.pct, inicio: o.inicio, fin: o.fin, planes: PLANES_OFERTA } : null }, CORS);
}

async function pagos(req, env, url) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const ruta = url.pathname;
  if (!listos(env)) return json(503, { ok: false, mensaje: "El pago con tarjeta todavía no está listo. Paga por transferencia." }, CORS);
  try {
    if (ruta === "/pago/crear" && req.method === "POST") {
      const b = await leerJson(req);
      if (!b) return json(400, { ok: false, mensaje: "Pedido raro." }, CORS);
      let renovarNum = 0;
      if (b.renovar) {
        const normal = normalizar(b.renovar);
        const fila = normal.length === 12 ? filaDe(await rapida(normal), env) : null;
        if (!fila) return json(400, { ok: false, mensaje: "Ese código no existe. Revisa que esté completo." }, CORS);
        const lista = await obtenerLista(env);
        if ((lista.bloqueadas || []).map((h) => String(h).toLowerCase()).includes(fila[1])) {
          return json(400, { ok: false, mensaje: "Ese código está bloqueado. Escríbenos para ver tu caso." }, CORS);
        }
        renovarNum = fila[0];
      }
      const t = (req.headers.get("authorization") || "").replace(/^Bearer /, "").trim();
      if (t) {
        const s = await alCuaderno(env, "/sop/sesion", { hash: await sha("NL-SES|" + t), ahora: Date.now() });
        if (s.sesion && s.sesion.tipo === "google") b.correo = s.sesion.correo;
      }
      const r = await crearPago(env, b, renovarNum, await ofertaAlPagar(env));
      return json(r.ok ? 200 : r.status, r, CORS);
    }
    if (ruta === "/pago/codigo" && req.method === "GET") {
      const s = String(url.searchParams.get("s") || "");
      if (!/^cs_(test|live)_[A-Za-z0-9]{8,200}$/.test(s)) return json(400, { ok: false, mensaje: "Ese pago no existe." }, CORS);
      let r = await alCuaderno(env, "/venta/sesion", { sesion: s });
      if (!r.venta || r.venta.estado === "esperando") {
        // (si el aviso de Stripe todavia no llega, se le pregunta directo)
        const d = await datosDeSesion(env, s, ayudas(env));
        if (d) r = await alCuaderno(env, "/venta/registrar", { ...d, hoy: fechaMx(), ahora: Date.now() });
      }
      if (r.ok === false) return json(r.status || 503, r, CORS);
      if (!r.venta) return json(200, { ok: true, estado: "procesando" }, CORS);
      return json(200, await respuestaVenta(env, r), CORS);
    }
    if (ruta === "/pago/recuperar" && req.method === "POST") {
      const b = await leerJson(req);
      const correo = String((b && b.correo) || "").trim().toLowerCase();
      const dato = String((b && b.dato) || "").replace(/[\s-]/g, "");
      if (!correo.includes("@") || !/^\d{4,30}$/.test(dato)) {
        return json(400, { ok: false, mensaje: "Pon el correo con el que pagaste y los últimos 4 números de tu tarjeta (o la referencia de tu ficha OXXO)." }, CORS);
      }
      const ip = await sha("NL-REC|" + (req.headers.get("cf-connecting-ip") || "sin-ip"));
      const r = await alCuaderno(env, "/venta/recuperar", { correo, dato, ip, ahora: Date.now() });
      if (!r.ok) return json(r.status || 429, r, CORS);
      const codigos = [];
      for (const v of r.ventas) {
        if (v.renovar || v.num < POOL_DESDE) continue;
        codigos.push({ codigo: await codigoDe(env.NL_MAESTRA, v.num), plan: NOMBRES_PAGO[v.plan] || v.plan, vence: v.vence,
                       estado: v.estado === "activo" ? "activo" : "esperando_pago" });
      }
      if (!codigos.length) return json(404, { ok: false, mensaje: "No encontramos una compra con esos datos. Revisa el correo con el que pagaste." }, CORS);
      return json(200, { ok: true, codigos }, CORS);
    }
  } catch (e) {
    console.log("pagos:", e && e.message);
    return json(502, { ok: false, mensaje: "No pude hablar con el banco ahorita. Intenta en un momento." }, CORS);
  }
  return json(404, { ok: false, mensaje: "No existe." }, CORS);
}

const datosCargo = (ch) => ({ cliente: idDe(ch.customer), pi: idDe(ch.payment_intent), cargo: ch.id || "", factura: idDe(ch.invoice), monto: (ch.amount || 0) / 100,
                              devuelto: (ch.amount_refunded || 0) / 100, fecha: (ch.created || 0) * 1000 });

async function cancelarDe(env, ch, todo) {
  const r = await alCuaderno(env, "/venta/cancelar", { ...datosCargo(ch), todo: Boolean(todo), ayer: fechaMx(Date.now() - 86400000), hoy: fechaMx(), ahora: Date.now() });
  for (const s of r.subs || []) {
    try { await stripe(env, "DELETE", `/subscriptions/${s}`); } catch (e) { console.log("cancelar sub:", e && e.message); }
  }
}

export async function procesarEvento(env, ev) {
  const o = (ev.data && ev.data.object) || {};
  if (ev.type.startsWith("checkout.session.")) {
    const d = await datosDeSesion(env, o.id, ayudas(env));
    if (d) await alCuaderno(env, "/venta/registrar", { ...d, fallo: ev.type === "checkout.session.async_payment_failed",
                                                       hoy: fechaMx(), ahora: Date.now() });
    return;
  }
  if (ev.type === "invoice.paid") {
    if (o.billing_reason !== "subscription_cycle" && o.billing_reason !== "subscription_update") return;   // la 1a la ve checkout
    const subId = idDe(o.subscription) || idDe(o.parent && o.parent.subscription_details && o.parent.subscription_details.subscription);
    if (!subId) return;
    const sub = await stripe(env, "GET", `/subscriptions/${subId}`);
    const fin = finDePeriodo(sub);
    if (!fin) return;
    const item = sub.items && sub.items.data && sub.items.data[0];
    const plan = item ? planDePrecio(await catalogo(env), item.price) : null;
    const pagado = ((o.status_transitions && o.status_transitions.paid_at) || 0) * 1000;
    await alCuaderno(env, "/venta/renovacion", { sub: subId, vence: sumarDias(fechaMx(fin * 1000), 1), plan, hoy: fechaMx(), ahora: Date.now(),
                                                 factura: o.id || "", monto: Math.round(o.amount_paid || 0) / 100, cliente: idDe(o.customer), pi: idDe(o.payment_intent), pagado });
    return;
  }
  if (ev.type === "charge.refunded") {
    if (o.refunded) await cancelarDe(env, o);                                  // se regreso todo: se apaga ese periodo
    else await alCuaderno(env, "/venta/parcial", { ...datosCargo(o), ahora: Date.now() });
    return;
  }
  if (ev.type === "charge.dispute.created") {
    const ch = await stripe(env, "GET", `/charges/${idDe(o.charge)}`);
    await cancelarDe(env, ch, true);
  }
}

async function webhook(req, env) {
  const payload = await req.text();
  if (!(await firmaValida(payload, req.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET))) {
    return json(400, { ok: false, mensaje: "firma" });
  }
  let ev;
  try { ev = JSON.parse(payload); } catch { return json(400, { ok: false }); }
  const r = await alCuaderno(env, "/venta/evento", { id: ev.id, ahora: Date.now() });
  if (!r.nuevo) return json(200, { ok: true, repetido: true });
  try {
    await procesarEvento(env, ev);
  } catch (e) {
    console.log("webhook:", ev.type, e && e.message);
    await alCuaderno(env, "/venta/olvidar", { id: ev.id });          // Stripe lo vuelve a mandar
    return json(500, { ok: false });
  }
  return json(200, { ok: true });
}

// ---------------------------------------------------------------- el worker

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/opiniones" || url.pathname.startsWith("/opiniones/")) return opiniones(req, env, url);
    if (url.pathname === "/stripe/webhook" && req.method === "POST") return webhook(req, env);
    if (url.pathname.startsWith("/pago/")) return pagos(req, env, url);
    if (url.pathname === "/oferta") return verOferta(req, env);
    if (/^\/(cuenta|soporte|panel)\//.test(url.pathname) || url.pathname === "/avisos") {
      return soporte(req, env, ctx, url, { alCuaderno, json, CORS, obtenerLista, filaDe, normalizar, rapida, fechaMx, horaMx, codigoDe,
                                           POOL, POOL_DESDE, POOL_N, LIMITES, EQUIPOS, apuntarIA, NOMBRES: NOMBRES_PAGO });
    }
    if (url.pathname === "/" || url.pathname === "/salud") {
      return json(200, { ok: true, servicio: "NO LIMIT",
                         ias: { gemini: Boolean(env.GEMINI_KEY), claude: Boolean(env.CLAUDE_KEY), openai: Boolean(env.OPENAI_KEY) },
                         pagos: { stripe: listos(env), lista: Boolean(env.GH_TOKEN_LISTA), codigos: POOL_N } }, CORS);   // (la pagina lo lee)
    }

    // 1) el codigo
    const normal = normalizar(req.headers.get("x-nl-codigo"));
    if (normal.length !== 12) return error(401, "codigo", "Pega tu código de NO LIMIT (NL-XXXX-XXXX-XXXX).");
    const r0 = await rapida(normal);
    const fila = filaDe(r0, env);
    if (!fila) return error(401, "codigo", "Ese código no sirve. Revisa que esté completo o pídele uno a quien te vendió NO LIMIT.");
    const [num, huella] = fila;

    let lista;
    try {
      lista = await obtenerLista(env);
    } catch {
      return error(503, "servidor", "No pude revisar tu plan ahorita. Intenta en un momento.");
    }
    const hoy = fechaMx();
    const estado = estadoDe(num, huella, lista, hoy);
    const equipo = String(req.headers.get("x-nl-equipo") || "").slice(0, 80);
    // Al cambiar de codigo en la misma compu, la app manda el anterior para que el servidor lo suelte.
    const anterior = normalizar(req.headers.get("x-nl-codigo-anterior"));
    let numAntes = null;
    if (anterior.length === 12 && anterior !== normal) {
      try {
        const fa = filaDe(await rapida(anterior), env);
        if (fa) numAntes = fa[0];
      } catch {}
    }
    const base = { num, equipo, anterior: numAntes, mes: hoy.slice(0, 7), dia: hoy, ahora: Date.now(),
                   limite: estado.limite, porDia: estado.porDia, maxEquipos: estado.equipos,
                   reinicio: estado.reinicio, sinLimite: estado.sinLimite };

    // 2) consultas sin IA
    if (url.pathname === "/estado") {
      if (!estado.activa) return error(401, estado.motivo, estado.mensaje);
      const r = await alCuaderno(env, "/estado", base);
      if (!r.ok) return error(r.status, r.tipo, r.mensaje);
      const modelos = estado.dueno ? Object.keys(NOMBRE_MODELO) : PLAN_MODELOS[estado.plan];
      return json(200, { ok: true, numero: num, plan: estado.plan, nombre: estado.nombre, vence: estado.vence, modelos, pesos: PESOS,
                         limite: estado.sinLimite ? null : estado.limite, usadas: r.usadas,
                         restantes: estado.sinLimite ? null : Math.max(0, estado.limite - r.usadas) });
    }
    if (url.pathname === "/admin") {
      if (!estado.dueno) return error(403, "codigo", "Solo el dueño puede ver esto.");
      return json(200, await alCuaderno(env, "/admin", base));
    }

    // 3) la pregunta a la IA
    if (req.method !== "POST") return error(404, "otro", "No existe.");
    const cuerpo = await req.text();
    const pedido = queIA(url.pathname, cuerpo);
    if (!pedido) return error(404, "otro", "No existe.");
    if (!estado.activa) return error(401, estado.motivo, estado.mensaje);
    if (cuerpo.length > MAX_CUERPO) return error(413, "peticion", "La captura está demasiado grande.");
    const { ia, modelo, destino } = pedido;
    if (!NOMBRE_MODELO[modelo]) return error(404, "modelo", "Esa IA no está en NO LIMIT. Actualiza la app.");
    if (!permitido(modelo, estado)) {
      return error(403, "plan", `${NOMBRE_MODELO[modelo]} es del plan ${planDe(modelo)}. Elige otra IA o sube de plan.`);
    }
    const pid = String(req.headers.get("x-nl-pregunta") || crypto.randomUUID()).slice(0, 64);
    // la app manda el peso de la IA que va a contestar desde la 1a llamada (ubicar va con la ligera): solo puede subirlo
    const pesoApp = Math.min(5, Math.max(1, parseInt(req.headers.get("x-nl-peso"), 10) || 1));
    const peso = Math.max(PESOS[modelo] || 1, pesoApp);
    const permiso = await alCuaderno(env, "/permiso", { ...base, pid, peso });
    if (!permiso.ok) return error(permiso.status, permiso.tipo, permiso.mensaje);

    const extra = { "x-nl-modelo": modelo };
    if (permiso.restantes !== null && permiso.restantes !== undefined) extra["x-nl-restantes"] = String(permiso.restantes);

    // 4) la IA que se pidió; si se cae o no tiene saldo, se reintenta y al final se prueba otra del plan
    const intentos = [{ ia, modelo, cuerpo, peso, destino }];
    for (const otro of respaldosDe(modelo, estado)) {
      const cuerpoOtro = convertirPedido(ia, cuerpo, IA_DE[otro], otro);
      if (cuerpoOtro) intentos.push({ ia: IA_DE[otro], modelo: otro, cuerpo: cuerpoOtro, peso: PESOS[otro] || 1,
                                       destino: destinoDe(IA_DE[otro], otro) });
    }

    let ultimo = null;   // lo último que dijo una IA, para el error final
    for (let i = 0; i < intentos.length; i++) {
      const paso = intentos[i];
      const clave = env[`${paso.ia.toUpperCase()}_KEY`];
      if (!clave) continue;
      if (i > 0) {
        // el respaldo tambien tiene que caber en el plan: se le avisa al cuaderno el peso de la IA que va a contestar
        const p = await alCuaderno(env, "/permiso", { ...base, pid, peso: paso.peso });
        if (!p.ok) { ultimo = { status: p.status, tipo: p.tipo, mensaje: p.mensaje, texto: "" }; continue; }
        if (p.restantes !== null && p.restantes !== undefined) extra["x-nl-restantes"] = String(p.restantes);
      }
      const { r, texto } = await conReintentos((env[`${paso.ia.toUpperCase()}_URL`] || URLS[paso.ia]) + paso.destino,
                                                cabeceras(paso.ia, clave, req), paso.cuerpo);
      if (r && r.ok) {
        // se cobra y se cuenta segun la IA que contesto
        ctx.waitUntil(apuntarIA(env, { num, ia: paso.ia, modelo: paso.modelo, crudo: texto }).catch(() => {}));
        let salida = texto;
        if (paso.ia !== ia) {
          const conv = convertirRespuesta(ia, modelo, paso.ia, texto);
          if (conv) salida = JSON.stringify(conv.json);
          extra["x-nl-modelo"] = paso.modelo;
          extra["x-nl-respaldo"] = paso.ia;
          // si contesto una mas ligera, se cobra su peso (se devuelve la diferencia de la pregunta)
          if (paso.peso < peso) ctx.waitUntil(alCuaderno(env, "/ajuste", { ...base, pid, peso: paso.peso }).catch(() => {}));
        }
        return new Response(salida, { status: 200, headers: { "content-type": "application/json; charset=utf-8", ...extra } });
      }
      ultimo = { status: r ? r.status : 502, texto };
      if (r && !caida(r.status, texto)) break;   // 400 y demas: se pasa tal cual (la app prueba otra variante de "pensar")
    }

    // nadie contesto: errores de la IA, nunca se pasa nada de las claves ni del saldo del dueno
    const texto = ultimo ? ultimo.texto : "";
    const codigo = ultimo ? ultimo.status : 0;
    if (!(ultimo && ultimo.mensaje)) ctx.waitUntil(alCuaderno(env, "/pan/falla", { dia: hoy, modelo, status: codigo }).catch(() => {}));      // (sale en el panel)
    if (ultimo && ultimo.mensaje) return error(ultimo.status, ultimo.tipo, ultimo.mensaje);
    if (codigo === 0) return error(503, "ia", `${NOMBRE_IA[ia]} no está disponible ahorita. Elige otra IA.`);
    if (codigo === 502) return error(502, "servidor", "La IA no contestó. Intenta otra vez.");
    if (SIN_SALDO.test(texto)) return error(503, "ia", `${NOMBRE_IA[ia]} no está disponible ahorita. Elige otra IA.`);
    if (codigo === 401 || codigo === 403 || CLAVE_MALA.test(texto)) {
      return error(503, "ia", `${NOMBRE_IA[ia]} no está disponible ahorita. Elige otra IA.`);
    }
    if (codigo === 404) return error(404, "modelo", `${NOMBRE_MODELO[modelo]} no está disponible ahorita. Elige otra IA.`);
    if (codigo === 429) return error(429, "limite", "La IA está saturada ahorita. Intenta en un momento.");
    if (codigo >= 500) return error(503, "servidor", "La IA está saturada ahorita. Intenta en un momento.");
    return new Response(texto, { status: codigo, headers: { "content-type": "application/json; charset=utf-8", ...extra } });
  },
};

// ---------------------------------------------------------------- el cuaderno (Durable Object con SQLite)

// Ventas que se cobraron a mano antes de Stripe pero que trajo un referido (para su corte en el panel).
const VENTAS_MANUALES = [
  { num: 15, plan: "exclusive", monto: 499, ref: "ANDRE", vence: "2027-01-07", fecha: "2026-12-07T15:00:00Z" },
  { num: 16, plan: "exclusive", monto: 499, ref: "ANDRE", vence: "2027-01-07", fecha: "2026-12-07T15:00:00Z" },
];

export class Cuentas {
  constructor(state, env) {
    this.state = state;
    this.env = env || {};
    this.sql = state.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS uso (num INTEGER, mes TEXT, preguntas INTEGER DEFAULT 0, llamadas INTEGER DEFAULT 0, tin INTEGER DEFAULT 0, tout INTEGER DEFAULT 0, centavos REAL DEFAULT 0, PRIMARY KEY (num, mes))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS dia (num INTEGER, dia TEXT, preguntas INTEGER DEFAULT 0, PRIMARY KEY (num, dia))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS preguntas (num INTEGER, mes TEXT, pid TEXT, llamadas INTEGER DEFAULT 0, peso INTEGER DEFAULT 1, PRIMARY KEY (num, mes, pid))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS equipos (num INTEGER, equipo TEXT, primero INTEGER, ultimo INTEGER, PRIMARY KEY (num, equipo))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS reinicios (num INTEGER PRIMARY KEY, marca TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS opiniones (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT, estrellas INTEGER, texto TEXT, fecha INTEGER, ip TEXT, llave TEXT, oculta INTEGER DEFAULT 0, reportes INTEGER DEFAULT 0, respuesta TEXT, respuesta_fecha INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS op_reportes (id INTEGER, ip TEXT, PRIMARY KEY (id, ip))");
    // ventas con Stripe: una fila por pago (sesion). renovar=1: pago de un codigo que ya existia (num es ese)
    this.sql.exec("CREATE TABLE IF NOT EXISTS ventas (id INTEGER PRIMARY KEY AUTOINCREMENT, sesion TEXT UNIQUE, num INTEGER, renovar INTEGER DEFAULT 0, cliente TEXT, sub TEXT, pi TEXT, correo TEXT, ultimos4 TEXT, oxxo TEXT, ficha TEXT, plan TEXT, periodo INTEGER, monto INTEGER, ref TEXT, estado TEXT, vence TEXT, creado INTEGER, actualizado INTEGER)");
    // lo que falta subir a licencias.json (lo sube alarm())
    this.sql.exec("CREATE TABLE IF NOT EXISTS cambios (id INTEGER PRIMARY KEY AUTOINCREMENT, num INTEGER, vence TEXT, plan TEXT, hecho INTEGER DEFAULT 0, creado INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS eventos (id TEXT PRIMARY KEY, fecha INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS recuperos (ip TEXT, fecha INTEGER)");
    tablasSoporte(this.sql);
    tablasPanel(this.sql);
    // ventas pagadas a mano (transferencia) que cuentan para un referido; se agregan una sola vez
    for (const m of VENTAS_MANUALES) {
      this.sql.exec(`INSERT OR IGNORE INTO ventas (sesion, num, renovar, cliente, sub, pi, correo, ultimos4, oxxo, ficha, plan, periodo, monto, ref, estado, vence, creado, actualizado)
                     VALUES (?, ?, 0, '', '', '', '', '', '', '', ?, 1, ?, ?, 'activo', ?, ?, ?)`,
                    "manual-" + m.num, m.num, m.plan, m.monto, m.ref, m.vence, Date.parse(m.fecha), Date.parse(m.fecha));
    }
  }

  uno(q, ...v) {
    const filas = this.sql.exec(q, ...v).toArray();
    return filas.length ? filas[0] : null;
  }

  async fetch(req) {
    const ruta = new URL(req.url).pathname;
    const b = await req.json();
    if (ruta === "/permiso") return Response.json(this.permiso(b));
    if (ruta === "/estado") return Response.json(this.estado(b));
    if (ruta === "/gasto") return Response.json(this.gasto(b));
    if (ruta === "/ajuste") return Response.json(this.ajuste(b));
    if (ruta === "/admin") return Response.json(this.admin(b));
    if (ruta.startsWith("/op/")) return Response.json(this.opinion(ruta.slice(4), b));
    if (ruta.startsWith("/venta/")) return Response.json(await this.venta(ruta.slice(7), b));
    if (ruta.startsWith("/sop/")) return Response.json(this.sop(ruta.slice(5), b));
    if (ruta.startsWith("/pan/")) return Response.json(this.pan(ruta.slice(5), b));
    return Response.json({ ok: false, status: 404, tipo: "otro", mensaje: "No existe." });
  }

  opinion(accion, b) {
    const limpio = (t, max) => String(t || "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
    const id = parseInt(b.id, 10) || 0;
    if (accion === "lista") {
      const filas = this.sql.exec(
        `SELECT id, nombre, estrellas, texto, fecha, oculta, reportes, respuesta, respuesta_fecha FROM opiniones ${b.dueno ? "" : "WHERE oculta = 0"} ORDER BY id DESC LIMIT 200`).toArray();
      const tot = this.uno("SELECT COUNT(*) AS n, AVG(estrellas) AS prom FROM opiniones WHERE oculta = 0");
      return { ok: true, dueno: Boolean(b.dueno), total: tot.n || 0, promedio: tot.prom ? Math.round(tot.prom * 10) / 10 : null,
               opiniones: filas.map((f) => ({ id: f.id, nombre: f.nombre, estrellas: f.estrellas, texto: f.texto, fecha: f.fecha,
                                              respuesta: f.respuesta || null, respuestaFecha: f.respuesta_fecha || null,
                                              ...(b.dueno ? { oculta: Boolean(f.oculta), reportes: f.reportes } : {}) })) };
    }
    if (accion === "nueva") {
      const estrellas = parseInt(b.estrellas, 10);
      const texto = limpio(b.texto, 500), nombre = limpio(b.nombre, 40).replace(/\n/g, " ") || "Anónimo";
      if (!(estrellas >= 1 && estrellas <= 5)) return { ok: false, status: 400, mensaje: "Elige de 1 a 5 estrellas." };
      if (texto.length < 3) return { ok: false, status: 400, mensaje: "Escribe tu opinión (mínimo 3 letras)." };
      if (/https?:\/\/|www\./i.test(texto + " " + nombre)) return { ok: false, status: 400, mensaje: "No se permiten links en las opiniones." };
      const hoy = this.uno("SELECT COUNT(*) AS n FROM opiniones WHERE ip = ? AND fecha > ?", b.ip, b.ahora - 24 * 3600 * 1000);
      if (!b.dueno && hoy.n >= 3) return { ok: false, status: 429, mensaje: "Ya publicaste 3 opiniones hoy. Intenta mañana." };
      this.sql.exec("INSERT INTO opiniones (nombre, estrellas, texto, fecha, ip, llave) VALUES (?, ?, ?, ?, ?, ?)",
                    nombre, estrellas, texto, b.ahora, b.ip, b.llaveHash);
      const n = this.uno("SELECT MAX(id) AS id FROM opiniones");
      return { ok: true, id: n.id };
    }
    const op = this.uno("SELECT id, llave FROM opiniones WHERE id = ?", id);
    if (!op) return { ok: false, status: 404, mensaje: "Esa opinión ya no existe." };
    if (accion === "borrar") {
      if (!b.dueno && (!b.llaveHash || b.llaveHash !== op.llave)) return { ok: false, status: 403, mensaje: "Solo quien la escribió puede borrarla." };
      this.sql.exec("DELETE FROM opiniones WHERE id = ?", id);
      this.sql.exec("DELETE FROM op_reportes WHERE id = ?", id);
      return { ok: true };
    }
    if (accion === "reportar") {
      const ya = this.uno("SELECT 1 AS si FROM op_reportes WHERE id = ? AND ip = ?", id, b.ip);
      if (!ya) {
        this.sql.exec("INSERT INTO op_reportes (id, ip) VALUES (?, ?)", id, b.ip);
        this.sql.exec("UPDATE opiniones SET reportes = reportes + 1, oculta = CASE WHEN reportes + 1 >= 3 THEN 1 ELSE oculta END WHERE id = ?", id);
      }
      return { ok: true };
    }
    if (!b.dueno) return { ok: false, status: 403, mensaje: "Solo el dueño puede hacer eso." };
    if (accion === "responder") {
      const t = limpio(b.texto, 500);
      this.sql.exec("UPDATE opiniones SET respuesta = ?, respuesta_fecha = ? WHERE id = ?", t || null, t ? b.ahora : null, id);
      return { ok: true };
    }
    if (accion === "mostrar") {
      this.sql.exec("UPDATE opiniones SET oculta = 0, reportes = 0 WHERE id = ?", id);
      this.sql.exec("DELETE FROM op_reportes WHERE id = ?", id);
      return { ok: true };
    }
    return { ok: false, status: 404, mensaje: "No existe." };
  }

  suelta(b) {
    // Solo suelta el codigo anterior si de verdad estaba en ESTA compu: no toca el de otra maquina.
    if (b.anterior && b.anterior !== b.num && b.equipo) {
      this.sql.exec("DELETE FROM equipos WHERE num = ? AND equipo = ?", b.anterior, b.equipo);
    }
  }

  equipo(b) {
    if (b.sinLimite) {
      this.suelta(b);
      return null;
    }
    if (b.reinicio) {
      const r = this.uno("SELECT marca FROM reinicios WHERE num = ?", b.num);
      if (!r || r.marca < b.reinicio) {
        this.sql.exec("DELETE FROM equipos WHERE num = ?", b.num);
        this.sql.exec("INSERT OR REPLACE INTO reinicios (num, marca) VALUES (?, ?)", b.num, b.reinicio);
      }
    }
    if (!b.equipo) return { ok: false, status: 400, tipo: "equipo", mensaje: "Actualiza NO LIMIT a la versión nueva." };
    const ya = this.uno("SELECT ultimo FROM equipos WHERE num = ? AND equipo = ?", b.num, b.equipo);
    if (ya) {
      this.sql.exec("UPDATE equipos SET ultimo = ? WHERE num = ? AND equipo = ?", b.ahora, b.num, b.equipo);
      this.suelta(b);
      return null;
    }
    const otros = this.sql.exec("SELECT equipo, ultimo FROM equipos WHERE num = ? ORDER BY ultimo ASC", b.num).toArray();
    if (otros.length >= b.maxEquipos) {
      const n = b.maxEquipos === 1 ? "otra compu" : `otras ${b.maxEquipos} compus`;
      return { ok: false, status: 403, tipo: "equipo",
               mensaje: `Este código ya se activó en ${n}. Es de un solo uso: solo funciona donde se puso primero. Si cambiaste de compu, pídele a tu vendedor que la libere.` };
    }
    this.sql.exec("INSERT INTO equipos (num, equipo, primero, ultimo) VALUES (?, ?, ?, ?)", b.num, b.equipo, b.ahora, b.ahora);
    this.suelta(b);
    return null;
  }

  usadas(b) {
    const u = this.uno("SELECT preguntas FROM uso WHERE num = ? AND mes = ?", b.num, b.mes);
    return u ? u.preguntas : 0;
  }

  estado(b) {
    const malo = this.equipo(b);
    if (malo) return malo;
    return { ok: true, usadas: this.usadas(b) };
  }

  permiso(b) {
    // Cuenta "preguntas": cada clic es una, y si la contesta una IA cara cuenta por su peso (Opus x5).
    const malo = this.equipo(b);
    if (malo) return malo;
    const peso = Math.max(1, Math.floor(b.peso || 1));
    let usadas = this.usadas(b);
    const p = this.uno("SELECT llamadas, peso FROM preguntas WHERE num = ? AND mes = ? AND pid = ?", b.num, b.mes, b.pid);
    const nueva = !p || p.llamadas >= LLAMADAS_POR_PREGUNTA;
    const suma = nueva ? peso : Math.max(0, peso - p.peso);       // (ubico con la ligera y contesta con una cara)
    if (nueva && !b.sinLimite) {           // (una pregunta que ya iba siempre termina)
      if (usadas >= b.limite) {
        return { ok: false, status: 402, tipo: "cupo", restantes: 0,
                 mensaje: `Ya usaste tus ${b.limite} preguntas de este mes. Sube de plan o espera al próximo mes.` };
      }
      if (usadas + peso > b.limite) {
        const quedan = b.limite - usadas;
        return { ok: false, status: 402, tipo: "cupo", restantes: quedan,
                 mensaje: `Te quedan ${quedan} preguntas y esa IA cuenta por ${peso}. Elige una más ligera o sube de plan.` };
      }
      const d = this.uno("SELECT preguntas FROM dia WHERE num = ? AND dia = ?", b.num, b.dia);
      if (d && d.preguntas >= b.porDia) {
        return { ok: false, status: 402, tipo: "dia", mensaje: `Llegaste al máximo de ${b.porDia} preguntas por hoy. Mañana sigues.` };
      }
    }
    if (nueva) {
      this.sql.exec("INSERT OR REPLACE INTO preguntas (num, mes, pid, llamadas, peso) VALUES (?, ?, ?, 1, ?)", b.num, b.mes, b.pid, peso);
      if (Math.random() < 0.01) this.limpiar(b);
    } else {
      this.sql.exec("UPDATE preguntas SET llamadas = llamadas + 1, peso = MAX(peso, ?) WHERE num = ? AND mes = ? AND pid = ?", peso, b.num, b.mes, b.pid);
    }
    if (suma > 0) {
      this.sql.exec("INSERT INTO dia (num, dia, preguntas) VALUES (?, ?, ?) ON CONFLICT (num, dia) DO UPDATE SET preguntas = preguntas + excluded.preguntas", b.num, b.dia, suma);
      usadas += suma;
    }
    this.sql.exec("INSERT INTO uso (num, mes, preguntas, llamadas) VALUES (?, ?, ?, 1) ON CONFLICT (num, mes) DO UPDATE SET preguntas = preguntas + excluded.preguntas, llamadas = llamadas + 1", b.num, b.mes, suma);
    return { ok: true, usadas, restantes: b.sinLimite ? null : Math.max(0, b.limite - usadas) };
  }

  ajuste(b) {
    // contesto una IA de respaldo mas ligera: se cobra su peso (se le devuelve la diferencia a la pregunta)
    const p = this.uno("SELECT peso FROM preguntas WHERE num = ? AND mes = ? AND pid = ?", b.num, b.mes, b.pid);
    const reservado = p ? (p.peso || 0) : 0;
    const peso = Math.max(1, Math.floor(b.peso || 1));
    if (reservado <= peso) return { ok: true };
    const menos = reservado - peso;
    this.sql.exec("UPDATE preguntas SET peso = ? WHERE num = ? AND mes = ? AND pid = ?", peso, b.num, b.mes, b.pid);
    this.sql.exec("UPDATE uso SET preguntas = MAX(0, preguntas - ?) WHERE num = ? AND mes = ?", menos, b.num, b.mes);
    this.sql.exec("UPDATE dia SET preguntas = MAX(0, preguntas - ?) WHERE num = ? AND dia = ?", menos, b.num, b.dia);
    return { ok: true };
  }

  gasto(b) {
    this.sql.exec("INSERT INTO uso (num, mes, tin, tout, centavos) VALUES (?, ?, ?, ?, ?) ON CONFLICT (num, mes) DO UPDATE SET tin = tin + excluded.tin, tout = tout + excluded.tout, centavos = centavos + excluded.centavos",
                  b.num, b.mes, b.tin, b.tout, b.centavos);
    if (b.dia && b.modelo) {                 // y por dia y modelo, para las graficas del panel
      this.sql.exec("INSERT INTO ia_dia (dia, modelo, version, llamadas, tin, tout, tcache, centavos) VALUES (?, ?, ?, 1, ?, ?, ?, ?) ON CONFLICT (dia, modelo, version) DO UPDATE SET llamadas = llamadas + 1, tin = tin + excluded.tin, tout = tout + excluded.tout, tcache = tcache + excluded.tcache, centavos = centavos + excluded.centavos",
                    b.dia, b.modelo, b.version || "", b.tin, b.tout, b.tcache || 0, b.centavos);
    }
    return { ok: true };
  }

  limpiar(b) {
    this.sql.exec("DELETE FROM preguntas WHERE mes < ?", b.mes);
    this.sql.exec("DELETE FROM dia WHERE dia < ?", sumarDias(b.mes + "-01", -400));      // (el panel ensena la historia)
  }

  // ---------------------------------------------------------------- ventas (Stripe)

  pendiente(num, vence, plan, ahora) {
    this.sql.exec("INSERT INTO cambios (num, vence, plan, creado) VALUES (?, ?, ?, ?)", num, vence, plan || null, ahora || Date.now());
    if (this.state.storage.setAlarm) this.state.storage.setAlarm(Date.now() + 1000);
  }

  conPublicado(v) {
    if (!v) return { ok: true, venta: null };
    const p = this.uno("SELECT COUNT(*) AS n FROM cambios WHERE num = ? AND hecho = 0", v.num);
    return { ok: true, venta: v, publicado: !p.n };
  }

  // que venta corresponde a un cobro de Stripe: por su pago, su cargo o su factura; si no, la de ese cliente mas parecida
  cualVenta(b) {
    const filas = this.sql.exec("SELECT v.*, x.cargo AS cargo, COALESCE(x.pagado, v.creado) AS fecha FROM ventas v LEFT JOIN ventas_x x ON x.id = v.id WHERE ((v.cliente = ? AND v.cliente != '') OR (v.pi = ? AND v.pi != '') OR (x.cargo = ? AND x.cargo != '')) AND v.estado IN ('activo', 'esperando') ORDER BY v.id DESC",
                                String(b.cliente || ""), String(b.pi || ""), String(b.cargo || "")).toArray();
    const exacta = filas.find((v) => (b.pi && v.pi === b.pi) || (b.cargo && v.cargo === b.cargo) || (b.factura && v.sesion === "inv_" + b.factura));
    if (exacta || !filas.length) return exacta || null;
    if (!b.fecha) return filas[0];
    const iguales = b.monto ? filas.filter((v) => Math.round(v.monto) === Math.round(b.monto)) : [];
    return (iguales.length ? iguales : filas).sort((x, y) => Math.abs(x.fecha - b.fecha) - Math.abs(y.fecha - b.fecha))[0];
  }

  async venta(accion, b) {
    const ahora = b.ahora || Date.now();
    if (accion === "evento") {
      if (this.uno("SELECT id FROM eventos WHERE id = ?", String(b.id))) return { ok: true, nuevo: false };
      this.sql.exec("INSERT INTO eventos (id, fecha) VALUES (?, ?)", String(b.id), ahora);
      this.sql.exec("DELETE FROM eventos WHERE fecha < ?", ahora - 60 * 86400000);
      return { ok: true, nuevo: true };
    }
    if (accion === "olvidar") {
      this.sql.exec("DELETE FROM eventos WHERE id = ?", String(b.id));
      return { ok: true };
    }
    if (accion === "sesion") return this.conPublicado(this.uno("SELECT * FROM ventas WHERE sesion = ?", String(b.sesion)));
    if (accion === "registrar") {
      let v = this.uno("SELECT * FROM ventas WHERE sesion = ?", b.sesion);
      if (!v) {
        let num = b.renovar || 0;
        if (!num) {
          const m = this.uno("SELECT MAX(num) AS n FROM ventas WHERE renovar = 0");
          num = Math.max((m && m.n) || 0, POOL_DESDE - 1) + 1;
          if (num >= POOL_DESDE + POOL_N) return { ok: false, status: 503, mensaje: "Se acabaron los códigos automáticos. Escríbenos y te lo activamos." };
        }
        // una renovacion se queda con quien trajo al cliente la primera vez (la referencia de la venta original)
        let ref = b.ref || "";
        if (b.renovar) {
          const orig = this.uno("SELECT ref FROM ventas WHERE num = ? AND renovar = 0 AND ref != '' ORDER BY id LIMIT 1", b.renovar);
          if (orig && orig.ref) ref = orig.ref;
        }
        this.sql.exec(`INSERT INTO ventas (sesion, num, renovar, cliente, sub, pi, correo, ultimos4, oxxo, ficha, plan, periodo, monto, ref, estado, creado, actualizado)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'esperando', ?, ?)`,
                      b.sesion, num, b.renovar ? 1 : 0, b.cliente || "", b.sub || "", b.pi || "", b.correo || "", b.ultimos4 || "",
                      b.oxxo || "", b.ficha || "", b.plan, b.periodo || 1, b.monto || 0, ref, ahora, ahora);
        v = this.uno("SELECT * FROM ventas WHERE sesion = ?", b.sesion);
        if (b.oferta) this.sql.exec("INSERT OR IGNORE INTO ventas_oferta (sesion, oferta) VALUES (?, ?)", b.sesion, b.oferta);
      } else {
        this.sql.exec("UPDATE ventas SET correo = COALESCE(NULLIF(?, ''), correo), ultimos4 = COALESCE(NULLIF(?, ''), ultimos4), oxxo = COALESCE(NULLIF(?, ''), oxxo), ficha = COALESCE(NULLIF(?, ''), ficha), actualizado = ? WHERE id = ?",
                      b.correo || "", b.ultimos4 || "", b.oxxo || "", b.ficha || "", ahora, v.id);
      }
      if (b.pagado && b.vence && v.estado === "esperando") {
        this.sql.exec("UPDATE ventas SET estado = 'activo', vence = ?, actualizado = ? WHERE id = ?", b.vence, ahora, v.id);
        this.extra(v.id, { pagado: ahora, metodo: v.oxxo ? "oxxo" : "card" });        // (una ficha de OXXO cuenta el dia que se paga, no el que se saco)
        this.pendiente(v.num, b.vence, v.plan, ahora);
      } else if (b.fallo && v.estado === "esperando") {
        this.sql.exec("UPDATE ventas SET estado = 'sin_pagar', actualizado = ? WHERE id = ?", ahora, v.id);
      }
      return this.conPublicado(this.uno("SELECT * FROM ventas WHERE id = ?", v.id));
    }
    if (accion === "renovacion") {
      const v = this.uno("SELECT * FROM ventas WHERE sub = ? AND sub != '' ORDER BY id DESC LIMIT 1", String(b.sub || ""));
      if (!v || v.estado === "reembolsado" || this.uno("SELECT v FROM ajustes WHERE k = ?", "sub_fuera:" + b.sub)) return { ok: true, cambio: false };
      const plan = b.plan || v.plan, vence = b.vence > (v.vence || "") ? b.vence : v.vence;
      const cambio = vence !== v.vence || plan !== v.plan;
      if (b.factura && b.monto > 0) {        // cada cobro automatico es una venta (renovacion) con su propio renglon
        const sesion = "inv_" + b.factura;
        if (this.uno("SELECT id FROM ventas WHERE sesion = ?", sesion)) return { ok: true, cambio: false };
        this.sql.exec(`INSERT INTO ventas (sesion, num, renovar, cliente, sub, pi, correo, ultimos4, oxxo, ficha, plan, periodo, monto, ref, estado, vence, creado, actualizado)
                       VALUES (?, ?, 1, ?, ?, ?, ?, ?, '', '', ?, 1, ?, ?, 'activo', ?, ?, ?)`,
                      sesion, v.num, v.cliente || b.cliente || "", v.sub, b.pi || "", v.correo || "", v.ultimos4 || "", plan, b.monto, v.ref || "", vence, b.pagado || ahora, ahora);
        this.extra(this.uno("SELECT id FROM ventas WHERE sesion = ?", sesion).id, { pagado: b.pagado || ahora, metodo: "card" });
      } else if (cambio) {
        this.sql.exec("UPDATE ventas SET estado = 'activo', vence = ?, plan = ?, actualizado = ? WHERE id = ?", vence, plan, ahora, v.id);
      }
      if (cambio) this.pendiente(v.num, vence, plan, ahora);
      return { ok: true, cambio, num: v.num, vence };
    }
    if (accion === "parcial") {              // Stripe regreso solo una parte: la cuenta sigue, pero el dinero ya no esta completo
      const v = this.cualVenta(b);
      if (v) this.extra(v.id, { devuelto: b.devuelto || 0, devuelto_fecha: ahora });
      return { ok: true, num: v ? v.num : null };
    }
    if (accion === "cancelar") {
      // solo se marca el pago que se regreso (los meses anteriores si se cobraron). Si a la cuenta le queda otro periodo
      // pagado, conserva ese; con un contracargo (todo) se apaga completa.
      const v = this.cualVenta(b);
      if (!v) return { ok: true, cancelados: [], subs: [] };
      const antes = !b.todo && v.renovar && v.vence ? sumarMeses(v.vence, -(v.periodo || 1)) : "";
      const otra = b.todo ? "" : ((this.uno("SELECT MAX(vence) AS f FROM ventas WHERE num = ? AND id != ? AND estado = 'activo'", v.num, v.id) || {}).f || "");
      const queda = [antes, otra].filter((f) => f && f >= b.hoy).sort().pop() || b.ayer;
      this.sql.exec("UPDATE ventas SET estado = 'reembolsado', vence = ?, actualizado = ? WHERE id = ?", b.ayer, ahora, v.id);
      this.extra(v.id, { devuelto: b.devuelto || v.monto, devuelto_fecha: ahora });
      this.pendiente(v.num, queda, null, ahora);
      const subs = [...new Set([v.sub, ...(b.todo ? this.sql.exec("SELECT DISTINCT sub FROM ventas WHERE num = ? AND sub != ''", v.num).toArray().map((x) => x.sub) : [])].filter(Boolean))];
      for (const s of subs) this.sql.exec("INSERT OR REPLACE INTO ajustes (k, v) VALUES (?, '1')", "sub_fuera:" + s);
      return { ok: true, cancelados: [v.num], subs, vence: queda };
    }
    if (accion === "recuperar") {
      const n = this.uno("SELECT COUNT(*) AS n FROM recuperos WHERE ip = ? AND fecha > ?", b.ip, ahora - 3600 * 1000);
      if (n.n >= 6) return { ok: false, status: 429, mensaje: "Muchos intentos. Espera una hora e intenta otra vez." };
      this.sql.exec("INSERT INTO recuperos (ip, fecha) VALUES (?, ?)", b.ip, ahora);
      this.sql.exec("DELETE FROM recuperos WHERE fecha < ?", ahora - 86400000);
      const ventas = this.sql.exec(`SELECT num, renovar, estado, COALESCE((SELECT w.plan FROM ventas w WHERE w.num = ventas.num AND w.estado = 'activo' ORDER BY w.id DESC LIMIT 1), plan) AS plan,
                                    COALESCE((SELECT MAX(w.vence) FROM ventas w WHERE w.num = ventas.num AND w.estado = 'activo'), vence) AS vence FROM ventas
                                    WHERE correo = ? AND (ultimos4 = ? OR oxxo = ?) AND estado IN ('activo', 'esperando') ORDER BY id DESC LIMIT 10`,
                                   String(b.correo), String(b.dato), String(b.dato)).toArray();
      return { ok: true, ventas };
    }
    if (accion === "lista") {
      const ventas = this.sql.exec("SELECT num, renovar, plan, periodo, monto, ref, estado, vence, creado, sub != '' AS auto FROM ventas ORDER BY id DESC LIMIT 500").toArray();
      return { ok: true, ventas };
    }
    return { ok: false, status: 404, mensaje: "No existe." };
  }

  // sube a licencias.json lo que falte (se reintenta solo si GitHub falla)
  async alarm() {
    const pend = this.cambiosPendientes();
    if (!pend.length) return;
    if (!this.env.GH_TOKEN_LISTA) {
      console.log("cambios sin subir: falta GH_TOKEN_LISTA");
      return;
    }
    try {
      const nums = [...new Set(pend.map((c) => c.num))].join(", #");
      await subirLista(this.env, pend, POOL, pend.every((c) => c.accion) ? `Panel: actualiza #${nums}` : `Pagos: actualiza #${nums} (Stripe)`);
      this.sql.exec("UPDATE cambios SET hecho = 1 WHERE id <= ? AND hecho = 0", pend[pend.length - 1].id);
    } catch (e) {
      console.log("subir lista:", e && e.message);
      if (this.state.storage.setAlarm) this.state.storage.setAlarm(Date.now() + 60 * 1000);
    }
  }

  admin(b) {
    const filas = this.sql.exec("SELECT num, preguntas, llamadas, tin, tout, centavos FROM uso WHERE mes = ? ORDER BY num", b.mes).toArray();
    const compus = {};
    for (const e of this.sql.exec("SELECT num, COUNT(*) AS n FROM equipos GROUP BY num").toArray()) compus[e.num] = e.n;
    const dolares = filas.reduce((s, f) => s + f.centavos, 0) / 100;
    return { ok: true, mes: b.mes, gasto_dolares: Math.round(dolares * 100) / 100,
             clientes: filas.map((f) => ({ ...f, dolares: Math.round(f.centavos) / 100, compus: compus[f.num] || 0 })) };
  }
}

Object.assign(Cuentas.prototype, metodosSoporte, metodosPanel);
