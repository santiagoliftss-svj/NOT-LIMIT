// Pruebas del servidor sin Cloudflare: node --experimental-sqlite servidor/prueba.mjs
// (Gemini y la pagina son de mentiras; el Durable Object corre sobre node:sqlite)
import { DatabaseSync } from "node:sqlite";
import { webcrypto } from "node:crypto";
import worker, { Cuentas, normalizar, rapida } from "./worker.js";

let reloj = Date.parse("2026-11-20T18:00:00Z");
Date.now = () => reloj;
// las esperas de los reintentos se apuntan y se hacen de inmediato (asi la prueba no espera 3 s de verdad)
const esperas = [];
const setTimeoutReal = globalThis.setTimeout;
globalThis.setTimeout = (f, ms) => { esperas.push(ms); return setTimeoutReal(f, 0); };

function sqlFalso() {
  const db = new DatabaseSync(":memory:");
  return {
    exec(q, ...v) {
      const st = db.prepare(q);
      const filas = /^\s*select/i.test(q) ? st.all(...v) : (st.run(...v), []);
      return { toArray: () => filas.map((f) => ({ ...f })) };
    },
  };
}

const cuaderno = new Cuentas({ storage: { sql: sqlFalso() } }, {});
const pendientes = [];
const ctx = { waitUntil: (p) => pendientes.push(p) };

// codigos de prueba (no son de clientes)
const C = { pro: "NL-TEST-PRO0-0001", bas: "NL-TEST-BAS0-0002", pre: "NL-TEST-PRE0-0003", ven: "NL-TEST-VEN0-0004",
            nue: "NL-TEST-NUE0-0005", blo: "NL-TEST-BL00-0006", due: "NL-TEST-DUE0-0007", exc: "NL-TEST-EXC0-0008",
            cam: "NL-TEST-CAM0-0009", cam2: "NL-TEST-CAM2-0010" };
const NUM = { pro: 901, bas: 902, pre: 903, ven: 904, nue: 905, blo: 906, due: 907, exc: 908, cam: 909, cam2: 910 };
const prueba = {};
for (const k of Object.keys(C)) prueba[await rapida(normalizar(C[k]))] = [NUM[k], `huella${NUM[k]}`];

let lista = {
  vencen: { 901: "2026-12-31", 902: "2026-12-31", 903: "2026-12-31", 904: "2026-11-01", 906: "2026-12-31", 907: "2099-12-31", 908: "2026-12-31", 909: "2026-12-31", 910: "2026-12-31" },
  planes: { 902: "basico", 903: "premium", 907: "premium", 908: "exclusive" },
  limite_codigo: { 908: 700 },
  bloqueadas: ["huella906"],
  duenos: [907],
  limites: { pro: 5 },
};
let geminiPedidos = [];
let otrosPedidos = [];
const geminiOk = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }],
                                                     usageMetadata: { promptTokenCount: 4000, candidatesTokenCount: 300, thoughtsTokenCount: 100 } }), { status: 200 });
let geminiResp = geminiOk;

const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.startsWith("https://lista.prueba/")) return new Response(JSON.stringify(lista));
  if (url.startsWith("https://claude.prueba/") || url.startsWith("https://openai.prueba/")) {
    otrosPedidos.push({ url, h: init.headers, body: JSON.parse(init.body) });
    if (url.includes("claude")) return new Response(JSON.stringify({ content: [{ type: "text", text: "hola" }], usage: { input_tokens: 3000, output_tokens: 200 } }));
    return new Response(JSON.stringify({ choices: [{ message: { content: "hola" } }], usage: { prompt_tokens: 3000, completion_tokens: 200 } }));
  }
  if (url.startsWith("https://gemini.prueba/")) {
    geminiPedidos.push({ url, key: init.headers["x-goog-api-key"], body: init.body });
    return geminiResp();
  }
  return fetchReal(url, init);
};

const env = {
  GEMINI_KEY: "CLAVE-SECRETA-DEL-DUENO",
  GEMINI_URL: "https://gemini.prueba",
  CLAUDE_KEY: "sk-ant-SECRETA-CLAUDE",
  CLAUDE_URL: "https://claude.prueba",
  OPENAI_URL: "https://openai.prueba",
  LISTA_URL: "https://lista.prueba/licencias.json",
  HUELLAS_PRUEBA: JSON.stringify(prueba),
  CUENTAS: { idFromName: () => "todas", get: () => ({ fetch: (u, i) => cuaderno.fetch(new Request(u, i)) }) },
};

async function pedir(ruta, { codigo, equipo = "compu-A", pid = "p1", modelo = "gemini-flash-latest", metodo, peso, anterior, cuerpo: enviar } = {}) {
  const h = { "x-nl-codigo": codigo || "", "x-nl-equipo": equipo, "x-nl-pregunta": pid };
  if (anterior) h["x-nl-codigo-anterior"] = anterior;
  if (peso) h["x-nl-peso"] = String(peso);
  const esIA = ruta === "ia";
  let url = `https://srv${ruta}`, cuerpo;
  if (esIA && modelo.startsWith("claude")) { url = "https://srv/v1/messages"; cuerpo = { model: modelo, max_tokens: 200, messages: [{ role: "user", content: [{ type: "text", text: "hola" }] }] }; }
  else if (esIA && modelo.startsWith("gpt")) { url = "https://srv/v1/chat/completions"; cuerpo = { model: modelo, messages: [{ role: "user", content: "hola" }] }; }
  else if (esIA) { url = `https://srv/v1beta/models/${modelo}:generateContent`; cuerpo = { contents: [{ role: "user", parts: [{ text: "hola" }] }] }; }
  if (enviar) cuerpo = enviar;
  const r = await worker.fetch(new Request(url, { method: metodo || (esIA ? "POST" : "GET"), headers: h,
                                                   body: esIA && !metodo ? JSON.stringify(cuerpo) : undefined }), env, ctx);
  await Promise.all(pendientes.splice(0));
  const t = await r.text();
  let j = null;
  try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, t, h: r.headers };
}

let fallas = 0;
function ver(nombre, cond, extra = "") {
  console.log(`${cond ? "ok   " : "FALLA"} ${nombre}${cond ? "" : "  " + extra}`);
  if (!cond) fallas++;
}
const avanzar = (ms) => { reloj += ms; };

// --- codigos
let r = await pedir("/estado", { codigo: "NL-XXXX-XXXX-XXXX" });
ver("codigo falso -> 401", r.status === 401 && r.j.error.tipo === "codigo", r.t);
r = await pedir("/estado", { codigo: "" });
ver("sin codigo -> 401", r.status === 401);
r = await pedir("/estado", { codigo: C.pro.toLowerCase().replace(/0/g, "o") });
ver("codigo con minusculas y O en vez de 0 sirve", r.status === 200 && r.j.plan === "pro" && r.j.limite === 5, r.t);
r = await pedir("/estado", { codigo: C.ven });
ver("vencido -> 401 vencido", r.status === 401 && r.j.error.tipo === "vencido", r.t);
r = await pedir("/estado", { codigo: C.nue });
ver("sin activar -> 401", r.status === 401 && r.j.error.tipo === "sin_activar", r.t);
r = await pedir("/estado", { codigo: C.blo });
ver("bloqueado -> 401", r.status === 401 && r.j.error.tipo === "bloqueado", r.t);
r = await pedir("ia", { codigo: C.ven });
ver("vencido no pregunta a la IA", r.status === 401 && geminiPedidos.length === 0, r.t);

// --- preguntas
r = await pedir("ia", { codigo: C.pro, pid: "a" });
ver("pregunta pasa a Gemini con la clave del dueno", r.status === 200 && geminiPedidos.length === 1 &&
    geminiPedidos[0].key === "CLAVE-SECRETA-DEL-DUENO" && geminiPedidos[0].url.includes("gemini-flash-latest"), r.t);
ver("regresa la respuesta de Gemini y cuantas quedan", r.j.candidates && r.h.get("x-nl-restantes") === "4", r.h.get("x-nl-restantes"));
ver("la respuesta no trae la clave", !r.t.includes("CLAVE-SECRETA"));
await pedir("ia", { codigo: C.pro, pid: "a" });
await pedir("ia", { codigo: C.pro, pid: "a" });
r = await pedir("/estado", { codigo: C.pro });
ver("3 llamadas de la misma pregunta cuentan 1", r.j.usadas === 1, r.t);
for (const p of ["b", "c", "d", "e"]) r = await pedir("ia", { codigo: C.pro, pid: p });
ver("5 preguntas: le quedan 0", r.status === 200 && r.h.get("x-nl-restantes") === "0", r.t);
r = await pedir("ia", { codigo: C.pro, pid: "f" });
ver("la 6 (limite 5) -> 402 cupo", r.status === 402 && r.j.error.tipo === "cupo" && /5 preguntas/.test(r.j.error.message), r.t);
r = await pedir("ia", { codigo: C.pro, pid: "e" });
ver("la misma pregunta que ya iba si termina", r.status === 200, r.t);
for (let i = 0; i < 12; i++) await pedir("ia", { codigo: C.pro, pid: "e" });
r = await pedir("ia", { codigo: C.pro, pid: "e" });
ver("repetir el mismo id para siempre no burla el limite", r.status === 402, r.t);

// --- IAs por plan
geminiPedidos = [];
r = await pedir("ia", { codigo: C.bas, pid: "x", modelo: "gemini-flash-latest" });
ver("Basico pidiendo Gemini Flash -> 403 es del Pro", r.status === 403 && r.j.error.tipo === "plan" && /plan Pro/.test(r.j.error.message) && geminiPedidos.length === 0, r.t);
r = await pedir("ia", { codigo: C.bas, pid: "x", modelo: "gemini-flash-lite-latest" });
ver("Basico con Gemini Flash Lite si", r.status === 200 && geminiPedidos[0].url.includes("gemini-flash-lite-latest"), r.t);
r = await pedir("ia", { codigo: C.bas, pid: "x2", modelo: "claude-haiku-5-5" });
ver("Basico pidiendo Claude -> 403", r.status === 403, r.t);
r = await pedir("ia", { codigo: C.pre, pid: "c1", modelo: "claude-opus-5-5" });
ver("Premium con Claude Opus va a Claude con la clave del dueno", r.status === 200 && otrosPedidos.length === 1 &&
    otrosPedidos[0].url === "https://claude.prueba/v1/messages" && otrosPedidos[0].h["x-api-key"] === "sk-ant-SECRETA-CLAUDE" &&
    otrosPedidos[0].h["anthropic-version"] && r.j.content[0].text === "hola", r.t);
r = await pedir("/estado", { codigo: C.pre });
ver("Opus cuenta por 5", r.j.usadas === 5, r.t);
r = await pedir("ia", { codigo: C.pre, pid: "c1", modelo: "claude-haiku-5-5" });
r = await pedir("/estado", { codigo: C.pre });
ver("la misma pregunta con la ligera no suma", r.j.usadas === 5, r.t);
await pedir("ia", { codigo: C.pre, pid: "c2", modelo: "claude-haiku-5-5", peso: 2 });
await pedir("ia", { codigo: C.pre, pid: "c2", modelo: "claude-sonnet-5-5" });
r = await pedir("/estado", { codigo: C.pre });
ver("ubicar con la ligera + contestar con Sonnet cuenta 2 (no 3)", r.j.usadas === 7, r.t);
await pedir("ia", { codigo: C.pre, pid: "c3", modelo: "gemini-flash-lite-latest", peso: 1 });
await pedir("ia", { codigo: C.pre, pid: "c3", modelo: "claude-opus-5-5" });
r = await pedir("/estado", { codigo: C.pre });
ver("si la app no avisa el peso, Opus igual cobra su 5", r.j.usadas === 12, r.t);
r = await pedir("ia", { codigo: C.pro, pid: "o1", modelo: "claude-opus-5-5" });
ver("Pro pidiendo Opus -> 403 es del Premium", r.status === 403 && /plan Premium/.test(r.j.error.message), r.t);
r = await pedir("ia", { codigo: C.pre, pid: "g1", modelo: "gpt-6-luna" });
ver("ChatGPT sin clave -> contesta Gemini de respaldo, dicho como ChatGPT", r.status === 200 && r.h.get("x-nl-respaldo") === "gemini" &&
    r.h.get("x-nl-modelo") === "gemini-flash-latest" && r.j.choices[0].message.content === "ok", r.t);
env.OPENAI_KEY = "sk-SECRETA-OPENAI";
r = await pedir("ia", { codigo: C.pre, pid: "g1", modelo: "gpt-6-luna" });
ver("ChatGPT con clave va a OpenAI con Bearer", r.status === 200 && otrosPedidos.at(-1).url === "https://openai.prueba/v1/chat/completions" &&
    otrosPedidos.at(-1).h.authorization === "Bearer sk-SECRETA-OPENAI", r.t);
r = await pedir("ia", { codigo: C.due, pid: "z", modelo: "gpt-6.1-terra" });
ver("el dueno puede todas", r.status === 200, r.t);
r = await pedir("ia", { codigo: C.pre, pid: "q", modelo: "claude-mythos-9" });
ver("modelo que no existe -> 404", r.status === 404 && r.j.error.tipo === "modelo", r.t);
geminiPedidos = [];

// --- compus
r = await pedir("/estado", { codigo: C.bas, equipo: "compu-B" });
ver("Basico en una 2a compu -> 403", r.status === 403 && r.j.error.tipo === "equipo", r.t);
r = await pedir("/estado", { codigo: C.pre, equipo: "compu-B" });
ver("Premium deja 2 compus", r.status === 200, r.t);
r = await pedir("/estado", { codigo: C.pre, equipo: "compu-C" });
ver("Premium en una 3a -> 403", r.status === 403, r.t);
r = await pedir("/estado", { codigo: C.due, equipo: "compu-Z" });
ver("el dueno en cualquier compu", r.status === 200 && r.j.limite === null, r.t);
r = await pedir("ia", { codigo: C.bas, equipo: "", modelo: "gemini-flash-lite-latest" });
ver("sin id de compu (app vieja) -> pide actualizar", r.status === 400 && r.j.error.tipo === "equipo", r.t);
avanzar(73 * 3600 * 1000);
r = await pedir("/estado", { codigo: C.bas, equipo: "compu-B" });
ver("un solo uso: aunque pasen 3 dias, la compu nueva NO entra", r.status === 403 && /un solo uso/.test(r.t), r.t);
avanzar(5 * 24 * 3600 * 1000);
r = await pedir("/estado", { codigo: C.bas, equipo: "compu-B" });
ver("ni despues de 8 dias", r.status === 403, r.t);
r = await pedir("/estado", { codigo: C.bas, equipo: "compu-A" });
ver("la primera compu sigue entrando", r.status === 200, r.t);
lista = { ...lista, reiniciar_equipos: { 902: "2026-11-23T10" } };
avanzar(61 * 1000);
r = await pedir("/estado", { codigo: C.bas, equipo: "compu-A" });
ver("reiniciar_equipos libera el codigo", r.status === 200, r.t);
r = await pedir("/estado", { codigo: C.bas, equipo: "compu-B" });
ver("(y solo una vez: luego vuelve el limite)", r.status === 403, r.t);

// --- cambiar de codigo en la misma compu: se suelta el anterior y el nuevo entra
r = await pedir("/estado", { codigo: C.cam, equipo: "compu-C" });
ver("el codigo A se activa en la compu", r.status === 200, r.t);
r = await pedir("/estado", { codigo: C.cam2, equipo: "compu-C", anterior: C.cam });
ver("cambiar al codigo B en la misma compu funciona", r.status === 200, r.t);
r = await pedir("/estado", { codigo: C.cam, equipo: "compu-D" });
ver("el codigo A quedo libre para otra compu", r.status === 200, r.t);
r = await pedir("/estado", { codigo: C.cam2, equipo: "compu-C" });
ver("el codigo B sigue en su compu", r.status === 200, r.t);

// --- limite por dia
lista = { ...lista, por_dia: { premium: 2 } };
avanzar(61 * 1000);
await pedir("ia", { codigo: C.pre, pid: "d1" });
r = await pedir("ia", { codigo: C.pre, pid: "d2" });
ver("limite del dia: la 2 pasa", r.status === 200, r.t);
r = await pedir("ia", { codigo: C.pre, pid: "d3" });
ver("limite del dia: la 3 -> 402 dia", r.status === 402 && r.j.error.tipo === "dia", r.t);
avanzar(24 * 3600 * 1000);
r = await pedir("ia", { codigo: C.pre, pid: "d4" });
ver("al otro dia sigue", r.status === 200, r.t);

// --- una cara cuando ya casi no quedan
r = await pedir("/estado", { codigo: C.pre });
lista = { ...lista, limites: { pro: 5, premium: r.j.usadas + 2 }, por_dia: {} };
avanzar(61 * 1000);
r = await pedir("ia", { codigo: C.pre, pid: "w1", modelo: "claude-opus-5-5" });
ver("le quedan 2 y Opus cuenta 5 -> 402 con explicacion", r.status === 402 && /cuenta por 5/.test(r.j.error.message), r.t);
r = await pedir("ia", { codigo: C.pre, pid: "w2", modelo: "claude-haiku-5-5" });
ver("con una ligera si pasa", r.status === 200, r.t);

// --- errores de Gemini
geminiResp = () => new Response(JSON.stringify({ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }), { status: 400 });
r = await pedir("ia", { codigo: C.due, pid: "g1" });
ver("clave del dueno mala -> contesta ChatGPT de respaldo sin decir nada de la clave",
    r.status === 200 && r.h.get("x-nl-respaldo") === "openai" && !/API key not valid/.test(r.t), r.t);
geminiResp = () => new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the API." } }), { status: 400 });
r = await pedir("ia", { codigo: C.due, pid: "g1b" });
ver("sin saldo del dueno -> contesta ChatGPT de respaldo sin decir del saldo",
    r.status === 200 && r.h.get("x-nl-respaldo") === "openai" && !/credit/.test(r.t), r.t);
geminiResp = () => new Response(JSON.stringify({ error: { code: 400, message: "Unknown name \"thinkingLevel\"", status: "INVALID_ARGUMENT" } }), { status: 400 });
r = await pedir("ia", { codigo: C.due, pid: "g2" });
ver("400 de variante pasa tal cual (la app prueba otra, no se respalda)", r.status === 400 && /thinkingLevel/.test(r.t) && !r.h.get("x-nl-respaldo"), r.t);
let antes = geminiPedidos.length;
esperas.length = 0;
geminiResp = () => new Response("{}", { status: 429 });
r = await pedir("ia", { codigo: C.due, pid: "g3" });
ver("429 de Gemini: 3 intentos (1 s y 2 s) y luego contesta el respaldo",
    r.status === 200 && geminiPedidos.length === antes + 3 && esperas.join(",") === "1000,2000" && r.h.get("x-nl-respaldo") === "openai", r.t);
antes = geminiPedidos.length;
esperas.length = 0;
let caidas = 0;
geminiResp = () => (++caidas < 3 ? new Response("{}", { status: 503 }) : geminiOk());
r = await pedir("ia", { codigo: C.due, pid: "g5" });
ver("5xx: reintenta y la misma IA contesta sin respaldo",
    r.status === 200 && geminiPedidos.length === antes + 3 && esperas.join(",") === "1000,2000" && !r.h.get("x-nl-respaldo"), r.t);

// --- respaldo entre IAs (convirtiendo pedido y respuesta, y cobrando a la que contesto)
lista = { ...lista, limites: { pro: 5, premium: 1000 } };   // (que le alcance al Premium para las pruebas del respaldo)
avanzar(61 * 1000);   // (que se vuelva a bajar la lista)
esperas.length = 0;
geminiResp = () => new Response("{}", { status: 503 });
const pedidoGemini = {
  systemInstruction: { parts: [{ text: "sistema" }] },
  contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/png", data: "QUJD" } }, { text: "¿qué dice?" }] }],
  generationConfig: { temperature: 0.2, maxOutputTokens: 512, thinkingConfig: { thinkingLevel: "low" } },
};
antes = otrosPedidos.length;
r = await pedir("ia", { codigo: C.due, pid: "cv1", cuerpo: pedidoGemini });
const aChat = otrosPedidos.slice(antes).find((p) => p.url.startsWith("https://openai.prueba"));
const bChat = aChat ? aChat.body : { messages: [{}, { content: [] }] };
ver("respaldo Gemini->ChatGPT: sistema, imagen, texto y max tokens (sin thinkingConfig)",
    r.status === 200 && aChat && bChat.messages[0].role === "system" && bChat.messages[0].content === "sistema" &&
    bChat.messages[1].content[0].image_url.url === "data:image/png;base64,QUJD" && bChat.messages[1].content[1].text === "¿qué dice?" &&
    bChat.max_completion_tokens === 512 && bChat.temperature === 0.2 && !("thinkingConfig" in bChat), JSON.stringify(bChat));
ver("y la respuesta viene dicha como Gemini", r.j.candidates && r.j.candidates[0].content.parts[0].text === "hola" &&
    r.j.usageMetadata.promptTokenCount === 3000 && r.h.get("x-nl-modelo") === "gpt-6-luna", r.t);

// se cobra con el precio de ChatGPT Luna (0.10/0.50), no con el de Gemini (0.75/3.75): 3000 in + 200 out = 0.04 centavos de dolar
r = await pedir("/admin", { codigo: C.due });
const antesCent = (r.j.clientes.find((c) => c.num === 907) || {}).centavos || 0;
r = await pedir("ia", { codigo: C.due, pid: "cv1b", cuerpo: pedidoGemini });
r = await pedir("/admin", { codigo: C.due });
const gasto = ((r.j.clientes.find((c) => c.num === 907) || {}).centavos || 0) - antesCent;
ver("se cobra segun la IA que contesto (precio de ChatGPT)", Math.abs(gasto - 0.04) < 0.0001, String(gasto));

// Claude cae -> pregunta a Gemini (el de su mismo nivel) y contesta dicho como Claude
const claudeGuardada = env.CLAUDE_KEY;
delete env.CLAUDE_KEY;
geminiResp = geminiOk;
const pedidoClaude = { model: "claude-sonnet-5-5", max_tokens: 1234, system: "S",
  messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: "QUJD" } }, { type: "text", text: "t" }] }] };
antes = geminiPedidos.length;
r = await pedir("ia", { codigo: C.pre, pid: "cv2", modelo: "claude-sonnet-5-5", cuerpo: pedidoClaude });
const aGem = geminiPedidos.slice(antes).find((p) => p.url.includes("gemini-flash-latest"));
const bGem = aGem ? JSON.parse(aGem.body) : { contents: [{ parts: [] }] };
ver("respaldo Claude->Gemini: Sonnet (peso 1) cae a Gemini Flash y el pedido se convierte",
    r.status === 200 && aGem && aGem.key === "CLAVE-SECRETA-DEL-DUENO" && bGem.systemInstruction.parts[0].text === "S" &&
    bGem.contents[0].parts[0].inlineData.data === "QUJD" && bGem.contents[0].parts[1].text === "t" &&
    bGem.generationConfig.maxOutputTokens === 1234, JSON.stringify(bGem));
ver("y la respuesta viene dicha como Claude", r.j.content && r.j.content[0].text === "ok" && r.j.stop_reason === "end_turn" &&
    r.j.model === "claude-sonnet-5-5" && r.h.get("x-nl-respaldo") === "gemini", r.t);
env.CLAUDE_KEY = claudeGuardada;

// si contesta una de respaldo mas ligera, la pregunta se cobra con su peso (Opus 5 -> Gemini Pro 2)
delete env.CLAUDE_KEY;
r = await pedir("/estado", { codigo: C.pre });
const usadasAntes = r.j.usadas;
r = await pedir("ia", { codigo: C.pre, pid: "cv3", modelo: "claude-opus-5-5" });
const respuesta = r;
r = await pedir("/estado", { codigo: C.pre });
ver("si contesta una mas ligera se cobra su peso (2, no 5)",
    respuesta.status === 200 && respuesta.h.get("x-nl-respaldo") === "gemini" && r.j.usadas === usadasAntes + 2, r.t);
env.CLAUDE_KEY = claudeGuardada;

// el plan manda: Basico solo tiene Gemini Flash Lite, asi que no hay con quien respaldarse
geminiResp = () => new Response("{}", { status: 503 });
esperas.length = 0;
antes = geminiPedidos.length;
r = await pedir("ia", { codigo: C.bas, pid: "rb", modelo: "gemini-flash-lite-latest" });
ver("Basico sin otra IA del plan: 3 intentos y 503, sin respaldo",
    r.status === 503 && geminiPedidos.length === antes + 3 && esperas.join(",") === "1000,2000" && !r.h.get("x-nl-respaldo"), r.t);
geminiResp = geminiOk;

delete env.GEMINI_KEY;
r = await pedir("ia", { codigo: C.due, pid: "g4" });
ver("sin GEMINI_KEY -> contesta el respaldo, dicho como Gemini",
    r.status === 200 && r.h.get("x-nl-respaldo") === "openai" && r.j.candidates && r.j.candidates[0].content.parts[0].text === "hola", r.t);
env.GEMINI_KEY = "CLAVE-SECRETA-DEL-DUENO";
const guardadas = { g: env.GEMINI_KEY, c: env.CLAUDE_KEY, o: env.OPENAI_KEY };
delete env.GEMINI_KEY; delete env.CLAUDE_KEY; delete env.OPENAI_KEY;
r = await pedir("ia", { codigo: C.due, pid: "g6" });
ver("sin ninguna clave -> 503 claro", r.status === 503 && /Gemini/.test(r.t) && !r.h.get("x-nl-respaldo"), r.t);
env.GEMINI_KEY = guardadas.g; env.CLAUDE_KEY = guardadas.c; env.OPENAI_KEY = guardadas.o;

// --- dueno
r = await pedir("/admin", { codigo: C.pro });
ver("admin solo para el dueno", r.status === 403, r.t);
r = await pedir("/admin", { codigo: C.due });
const pro = (r.j.clientes || []).find((c) => c.num === 901);
ver("admin muestra preguntas y gasto", r.status === 200 && pro && pro.preguntas === 5 && pro.tin > 0 && r.j.gasto_dolares > 0, r.t);
r = await pedir("/salud");
ver("salud dice que IAs hay (sin claves)", r.status === 200 && r.j.ias.gemini && r.j.ias.claude && !r.t.includes("SECRETA"), r.t);
r = await pedir("ia", { codigo: C.pro, metodo: "GET" });
ver("GET a la IA -> 404", r.status === 404);

// --- limite propio de un codigo (los que pagaron antes del cambio de precios lo conservan)
lista = { ...lista, limite_codigo: { 902: 777 } };
avanzar(61 * 1000);
r = await pedir("/estado", { codigo: C.bas });
ver("limite_codigo le gana al del plan", r.status === 200 && r.j.limite === 777, r.t);
lista = { ...lista, limite_codigo: { 902: { limite: 600, hasta: "2099-01-01" } } };
avanzar(61 * 1000);
r = await pedir("/estado", { codigo: C.bas });
ver("limite_codigo con fecha (vigente)", r.status === 200 && r.j.limite === 600, r.t);
lista = { ...lista, limite_codigo: { 902: { limite: 600, hasta: "2000-01-01" } } };
avanzar(61 * 1000);
r = await pedir("/estado", { codigo: C.bas });
ver("limite_codigo con fecha (ya paso): vuelve el del plan", r.status === 200 && r.j.limite === 5 || r.j.limite === 150, r.t);
lista = { ...lista, limite_codigo: {}, limites: {} };
avanzar(61 * 1000);
r = await pedir("/estado", { codigo: C.bas });
ver("sin limite_codigo: el del plan (Basico 150)", r.status === 200 && r.j.limite === 150, r.t);

// --- plan EXCLUSIVE: su IA incluida es Sonnet y cuenta 1
r = await pedir("/estado", { codigo: C.exc });
ver("EXCLUSIVE: nombre y limite 350", r.j.ok && r.j.plan === "exclusive" && r.j.nombre === "EXCLUSIVE" && r.j.limite === 350, JSON.stringify(r.j));
ver("EXCLUSIVE: Sonnet esta en su plan y Opus no", r.j.modelos.includes("claude-sonnet-5-5") && !r.j.modelos.includes("claude-opus-5-5"), JSON.stringify(r.j.modelos));
antes = r.j.usadas || 0;
r = await pedir("ia", { codigo: C.exc, pid: "ex1", modelo: "claude-sonnet-5-5" });
ver("EXCLUSIVE: puede usar Sonnet", r.status === 200, r.t);
r = await pedir("/estado", { codigo: C.exc });
ver("EXCLUSIVE: Sonnet cuenta 1 pregunta", r.j.usadas === antes + 1, "usadas=" + r.j.usadas + " antes=" + antes);
r = await pedir("ia", { codigo: C.exc, pid: "ex2", modelo: "claude-opus-5-5" });
ver("EXCLUSIVE: Opus NO (es de Premium)", r.status === 403, r.status + " " + r.t);


// --- opiniones de la pagina
async function op(accion, cuerpo, { ip = "1.1.1.1", codigo } = {}) {
  const h = { "content-type": "application/json", "cf-connecting-ip": ip };
  if (codigo) h["x-nl-codigo"] = codigo;
  const url = "https://srv/opiniones" + (accion ? "/" + accion : "");
  const r = await worker.fetch(new Request(url, { method: cuerpo ? "POST" : "GET", headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), env, ctx);
  return { status: r.status, j: await r.json(), h: r.headers };
}
r = await op("", { nombre: "Ana", estrellas: 5, texto: "Muy buena app" });
ver("publicar opinion", r.status === 200 && r.j.id && r.j.llave && r.h.get("access-control-allow-origin") === "*", JSON.stringify(r.j));
const op1 = r.j;
r = await op("", { nombre: "X", estrellas: 4, texto: "mira https://spam.com" });
ver("no deja links", r.status === 400);
r = await op("", { nombre: "X", estrellas: 9, texto: "hola que tal" });
ver("estrellas fuera de rango", r.status === 400);
r = await op(null);
ver("lista publica", r.status === 200 && r.j.total === 1 && r.j.promedio === 5 && r.j.opiniones[0].nombre === "Ana" && !("reportes" in r.j.opiniones[0]), JSON.stringify(r.j));
r = await op("borrar", { id: op1.id, llave: "mala" }, { ip: "2.2.2.2" });
ver("otro no puede borrarla", r.status === 403);
r = await op("responder", { id: op1.id, texto: "Gracias!" }, { ip: "2.2.2.2" });
ver("solo el dueno responde", r.status === 403);
r = await op("responder", { id: op1.id, texto: "Gracias!" }, { codigo: C.due });
ver("dueno responde", r.status === 200, JSON.stringify(r.j));
for (const ip of ["a", "b", "b", "c"]) await op("reportar", { id: op1.id }, { ip });
r = await op(null);
ver("3 reportes distintos la ocultan", r.j.total === 0 && r.j.opiniones.length === 0, JSON.stringify(r.j));
r = await op(null, null, { codigo: C.due });
ver("el dueno ve las ocultas", r.j.dueno === true && r.j.opiniones[0].oculta === true && r.j.opiniones[0].reportes === 3 && r.j.opiniones[0].respuesta === "Gracias!", JSON.stringify(r.j));
r = await op("mostrar", { id: op1.id }, { codigo: C.due });
r = await op(null);
ver("el dueno la regresa", r.j.total === 1);
r = await op("borrar", { id: op1.id, llave: op1.llave });
ver("quien la escribio la borra", r.status === 200);
for (let i = 0; i < 3; i++) await op("", { estrellas: 3, texto: "texto " + i }, { ip: "9.9.9.9" });
r = await op("", { estrellas: 3, texto: "otra mas" }, { ip: "9.9.9.9" });
ver("maximo 3 por dia", r.status === 429);
r = await op(null);
ver("anonimo por defecto", r.j.opiniones[0].nombre === "Anónimo");
r = await worker.fetch(new Request("https://srv/opiniones", { method: "OPTIONS" }), env, ctx);
ver("CORS preflight", r.status === 204);

console.log(fallas ? `${fallas} fallas` : "0 fallas");
process.exit(fallas ? 1 : 0);
