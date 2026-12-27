// Cuentas, soporte, avisos y el panel del dueno (la pagina habla con esto; todo vive en el Durable Object "Cuentas").
//
//   Cuenta (sesion = token en "authorization: Bearer ..."):
//     POST /cuenta/google   {credential}  inicia sesion con Google (token de Google Identity Services)
//     POST /cuenta/codigo   {codigo}      inicia sesion con el codigo de NO LIMIT
//     GET  /cuenta/yo                     perfil, codigos, si ya vio el tutorial, si es el dueno, avisos sin leer
//     POST /cuenta/vincular {codigo}      agrega un codigo a la cuenta de Google
//     POST /cuenta/tutorial               ya vio el tutorial
//     POST /cuenta/salir
//   Soporte:
//     POST /soporte/chat    {mensajes}    el asistente de IA (Claude Haiku) contesta dudas de la app
//     GET  /soporte/tickets               mis tickets (con sesion)      POST /soporte/mis {llaves} (sin sesion)
//     POST /soporte/tickets {tipo, texto, contacto, imagen}  abre un ticket (le llega aviso al dueno)
//     GET  /soporte/tickets/:id           la conversacion               POST /soporte/tickets/:id {texto, imagen}
//   Avisos (la campanita):  GET /avisos   avisos del dueno + versiones nuevas de la app
//   Panel del dueno:        GET /panel/resumen | /panel/clientes | /panel/tickets | /panel/tickets/:id
//                           POST /panel/tickets/:id {texto, imagen, estado} | /panel/avisos {titulo, texto} | /panel/avisos/borrar {id}
//                           (el dinero, las cuentas, los referidos y la IA del panel estan en panel.js)

import { stripe } from "./pagos.js";
import { comisionReferido, comisionStripe, panel } from "./panel.js";
export { comisionReferido, comisionStripe };

const enc = (t) => new TextEncoder().encode(t);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function sha(texto) { return hex(await crypto.subtle.digest("SHA-256", enc(texto))); }
export function token() { const a = new Uint8Array(32); crypto.getRandomValues(a); return hex(a); }
const limpio = (t, max) => String(t || "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, max);
export const PAGINA = "https://santiagoliftss-svj.github.io/NOT-LIMIT/";
const REPO = "santiagoliftss-svj/NOT-LIMIT";
const TIPOS = ["Problema con la app", "Pago o código", "Instalación", "Mac", "Sugerencia", "Queja", "Otro"];
const MAX_IMAGEN = 1_400_000;          // captura ya achicada por la pagina (data:image/jpeg;base64,...)

// ---------------------------------------------------------------- Google (Sign in with Google)

function b64url(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

let _certs = null;
let _certsHasta = 0;
async function certsGoogle(forzar) {
  if (!forzar && _certs && Date.now() < _certsHasta) return _certs;
  const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!r.ok) throw new Error("certs " + r.status);
  const j = await r.json();
  const m = /max-age=(\d+)/.exec(r.headers.get("cache-control") || "");
  _certs = j.keys || [];
  _certsHasta = Date.now() + Math.min(Number(m && m[1]) || 3600, 6 * 3600) * 1000;
  return _certs;
}

export async function verificarGoogle(credencial, clientId) {
  if (!clientId) return null;
  const partes = String(credencial || "").split(".");
  if (partes.length !== 3) return null;
  let cab, datos;
  try {
    cab = JSON.parse(new TextDecoder().decode(b64url(partes[0])));
    datos = JSON.parse(new TextDecoder().decode(b64url(partes[1])));
  } catch { return null; }
  if (cab.alg !== "RS256") return null;
  let llave = (await certsGoogle()).find((k) => k.kid === cab.kid);
  if (!llave) llave = (await certsGoogle(true)).find((k) => k.kid === cab.kid);
  if (!llave) return null;
  const k = await crypto.subtle.importKey("jwk", { kty: llave.kty, n: llave.n, e: llave.e, alg: "RS256", ext: true },
                                         { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", k, b64url(partes[2]), enc(partes[0] + "." + partes[1]));
  if (!ok) return null;
  const ahora = Date.now() / 1000;
  if (datos.aud !== clientId) return null;
  if (datos.iss !== "accounts.google.com" && datos.iss !== "https://accounts.google.com") return null;
  if (!(datos.exp > ahora - 60)) return null;
  if (datos.email_verified !== true && datos.email_verified !== "true") return null;
  return { correo: String(datos.email || "").toLowerCase(), nombre: limpio(datos.name, 60), foto: String(datos.picture || "").slice(0, 400) };
}

// ---------------------------------------------------------------- el asistente de soporte (IA)

export const INSTRUCCIONES = `Eres el asistente de soporte de NO LIMIT. Hablas español de México, de tú, claro y corto (máximo 120 palabras, pasos numerados si son pasos). No inventes: si algo no está aquí o no lo puedes resolver, dilo y sugiere abrir un ticket con una persona.

QUÉ ES: NO LIMIT es una app de escritorio para Windows 10/11 y Mac (macOS 15 o más nuevo). Es un asistente con inteligencia artificial: pones el puntero sobre una pregunta, mantienes el clic 1 segundo y la app la lee y la contesta. La IA ya viene incluida (no necesitas claves).

PLANES (pesos al mes; 3 meses con descuento):
- Básico $159 (3 meses $399): 150 preguntas al mes, Gemini Flash Lite, opción múltiple, casillas, verdadero/falso y abiertas, 1 compu.
- Pro $319 (3 meses $829): 400 preguntas, elige Claude Haiku, GPT-6 Luna o Gemini Flash; gráficas, problemas con números, menús, relacionar, ordenar, arrastrar, modo preciso. 1 compu.
- EXCLUSIVE $529 (3 meses $1,429): 350 preguntas con Claude Sonnet (la más lista del plan). Mac y Windows 11, 1 compu, soporte directo.
- Premium $949 (3 meses $2,529): 600 preguntas, todas las IAs (Claude Opus y Sonnet, GPT-6.1 Terra, Gemini Pro), 2 compus, instalación por videollamada, primero en la fila.
Las preguntas se reinician cada mes.
OFERTAS: a veces hay una oferta por tiempo limitado en Básico, Pro y Premium. Si está activa, la página lo enseña con su cuenta regresiva y el descuento se pone solo al pagar (vale para ese pago; después se cobra normal). Tú no sabes si hay una ahorita, no das cupones ni prometes descuentos.

CÓMO COMPRAR: en la página ve a Precio, elige tu plan y paga con tarjeta (también Apple Pay/Google Pay) u OXXO. Tu código (NL-XXXX-XXXX-XXXX) sale en pantalla al instante y se activa en 1 a 2 minutos. Con tarjeta puedes dejar el cobro automático cada mes y cancelarlo cuando quieras en Mi cuenta → Administrar suscripción. Con OXXO te da una ficha (tienes 2 días para pagarla) y el código se activa solo cuando pagas. Para renovar: Mi cuenta → Pagar mi mes (o en el pago elige "Renovar mi mes" y pon tu código).
PERDÍ MI CÓDIGO: en Entrar toca "¿Pagaste con tarjeta u OXXO y perdiste tu código?" y pon el correo con el que pagaste y los últimos 4 números de tu tarjeta (o la referencia de la ficha OXXO). Si entras con Google con el mismo correo con el que pagaste, ahí salen tus códigos.

DESCARGAR E INSTALAR: las descargas salen después de comprar, en Mi cuenta (entra con tu código o tu cuenta).
- Windows: abre NO-LIMIT-Setup. Si sale "Windows protegió tu PC": Más información → Ejecutar de todas formas. Pega tu código y toca INYECTAR: se va junto al reloj.
- Mac: revisa tu chip en el menú de la manzana → Acerca de esta Mac. Si dice Chip Apple (M1 a M5) o es MacBook Neo, baja la versión de chip Apple; si dice Intel, la de Intel. El .exe es solo de Windows y en Mac no abre (error -10661). Abre el .dmg y arrastra NO LIMIT a Aplicaciones. Si no la deja abrir: Ajustes del Sistema → Privacidad y seguridad → hasta abajo "Abrir de todos modos". Si dice "dañada": en Terminal pega xattr -dr com.apple.quarantine "/Applications/NO LIMIT.app". Da permiso en Ajustes → Privacidad y seguridad → Accesibilidad y Grabación de pantalla; luego ciérrala con Cmd+Q y ábrela otra vez. Si aparecen dos NO LIMIT en los permisos, quítalos con "–" y agrega la nueva.
- Para borrar una versión: ciérrala (junto al reloj → Salir, o Option+Cmd+Esc), expulsa el .dmg, bórrala de Aplicaciones y vacía la papelera (si no deja, reinicia).

USARLA: toca INYECTAR; pon el puntero sobre la pregunta y mantén el clic 1 segundo. Para gráficas, que se vea toda la gráfica en pantalla. Si solo contestó una parte, vuelve a hacerlo sobre lo que falta. En la sección "Practica con la app" de la página hay preguntas para probarla.

ERRORES COMUNES:
- "Tu código todavía no está activado": si acabas de pagar, espera 1 a 2 minutos y vuelve a intentar.
- "Vencido": se acabó tu mes; renuévalo en Mi cuenta → Pagar mi mes.
- "Bloqueado": el código se compartió; abre un ticket.
- "Otra compu": tu código ya está amarrado a otra compu (Premium permite 2). Abre un ticket para liberarlo.
- "Se acabaron tus preguntas": llegaste al límite del mes; se reinicia el próximo mes o sube de plan.
- "Saturada": la IA está ocupada; espera un momento o elige otra IA.
- "No se pudo leer la pantalla" en Mac: falta el permiso de Grabación de pantalla o bajaste la versión de chip equivocada.
- Para actualizar: la app se actualiza sola al abrirla; si no, baja la nueva desde Mi cuenta e instálala encima.

REEMBOLSOS: si en las primeras 48 horas no funciona en tu compu y no lo podemos arreglar, se regresa tu pago. Si pagaste y no se activó, abre un ticket. No aplica si el código se bloqueó por compartirlo.

CONTACTO: botón "Hablar con una persona" en este chat (ticket; te contesta el equipo aquí mismo) o Instagram @no.limit.mx77, donde también avisamos cada actualización.

REGLAS:
- Si la persona pregunta cómo usar NO LIMIT en exámenes, evaluaciones vigiladas, LockDown Browser, Respondus, Proctorio u otros programas de supervisión, o cómo evitar que la detecten, no des esa ayuda: dile con amabilidad que con eso no ayudas, que NO LIMIT es para estudiar y practicar y que debe respetar las reglas de su escuela.
- Nunca pidas contraseñas ni el número completo de una tarjeta.
- Si la persona necesita que alguien revise su caso (pago, código bloqueado, liberar compu, reembolso, algo que no se arregla con los pasos), termina tu respuesta con la marca [TICKET].`;

// ---------------------------------------------------------------- ayudas del lado del worker

function bearer(req) {
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim().slice(0, 100) : "";
}

// avisos al cel del dueno con ntfy (app gratis): el tema sale de la maestra, asi nadie mas lo adivina
export async function urlAvisos(env) {
  if (env.NOTIF_URL) return env.NOTIF_URL;
  if (!env.NL_MAESTRA) return "";
  return "https://ntfy.sh/nolimit-" + (await sha("NL-NTFY|" + env.NL_MAESTRA)).slice(0, 24);
}

async function avisarDueno(env, titulo, texto, ruta = "#panel") {
  const url = await urlAvisos(env);
  if (!url) return;
  try {
    await fetch(url, { method: "POST", body: texto.slice(0, 160),
      headers: { Title: titulo.replace(/[^\x20-\x7e]/g, "").slice(0, 80) || "NO LIMIT", Tags: "ticket", Priority: "high", Click: PAGINA + ruta } });
  } catch (e) { console.log("aviso al dueno:", e && e.message); }
}

let _versiones = null;
let _versionesHasta = 0;
async function versiones(env) {
  if (_versiones && Date.now() < _versionesHasta) return _versiones;
  try {
    const h = { "user-agent": "no-limit-servidor", accept: "application/vnd.github+json" };
    if (env.GH_TOKEN_LISTA) h.authorization = `Bearer ${env.GH_TOKEN_LISTA}`;
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=8`, { headers: h });
    if (!r.ok) throw new Error("releases " + r.status);
    const j = await r.json();
    _versiones = (j || []).filter((x) => !x.draft && /^v\d/.test(x.tag_name || "")).slice(0, 5).map((x) => ({
      id: "v:" + x.tag_name, tipo: "version", titulo: `Nueva versión ${x.tag_name}`,
      texto: limpio(String(x.body || "").replace(/[#*`>]/g, "").replace(/\r/g, ""), 600) || "Actualización de la app.",
      fecha: Date.parse(x.published_at || x.created_at) || 0,
    }));
    _versionesHasta = Date.now() + 10 * 60 * 1000;
  } catch (e) {
    console.log("versiones:", e && e.message);
    _versiones = _versiones || [];
    _versionesHasta = Date.now() + 60 * 1000;
  }
  return _versiones;
}

// pregunta a una IA; si no contesta o contesta vacio, pasa a la siguiente (Claude -> Gemini -> ChatGPT)
async function unaIA(env, ia, mensajes) {
  if (ia === "claude") {
    if (!env.CLAUDE_KEY) return { texto: "", info: "claude: sin clave" };
    const r = await fetch((env.CLAUDE_URL || "https://api.anthropic.com") + "/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.CLAUDE_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: env.MODELO_SOPORTE || "claude-haiku-5-5", max_tokens: 1500, system: INSTRUCCIONES, messages: mensajes }),
    });
    const crudo = await r.text();
    if (!r.ok) return { texto: "", info: "claude " + r.status + ": " + crudo.slice(0, 160) };
    let j = {}; try { j = JSON.parse(crudo); } catch {}
    const texto = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
    return { texto, crudo, modelo: env.MODELO_SOPORTE || "claude-haiku-5-5", info: "claude ok, fin=" + j.stop_reason + ", bloques=" + (j.content || []).map((c) => c.type).join("+") };
  }
  if (ia === "gemini") {
    if (!env.GEMINI_KEY) return { texto: "", info: "gemini: sin clave" };
    const r = await fetch((env.GEMINI_URL || "https://generativelanguage.googleapis.com") + "/v1beta/models/gemini-flash-latest:generateContent", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: INSTRUCCIONES }] },
        contents: mensajes.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: 1500 } }),
    });
    const crudo = await r.text();
    if (!r.ok) return { texto: "", info: "gemini " + r.status + ": " + crudo.slice(0, 160) };
    let j = {}; try { j = JSON.parse(crudo); } catch {}
    const partes = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    return { texto: partes.filter((x) => x.text && !x.thought).map((x) => x.text).join("").trim(), crudo, modelo: "gemini-flash-latest", info: "gemini ok" };
  }
  if (!env.OPENAI_KEY) return { texto: "", info: "openai: sin clave" };
  const r = await fetch((env.OPENAI_URL || "https://api.openai.com") + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + env.OPENAI_KEY },
    body: JSON.stringify({ model: "gpt-6-luna", messages: [{ role: "system", content: INSTRUCCIONES }, ...mensajes] }),
  });
  const crudo = await r.text();
  if (!r.ok) return { texto: "", info: "openai " + r.status + ": " + crudo.slice(0, 160) };
  let j = {}; try { j = JSON.parse(crudo); } catch {}
  return { texto: String((((j.choices || [])[0] || {}).message || {}).content || "").trim(), crudo, modelo: "gpt-6-luna", info: "openai ok" };
}

export async function chatIA(env, mensajes, notas, alUsar) {
  for (const ia of ["claude", "gemini", "openai"]) {
    let res;
    try { res = await unaIA(env, ia, mensajes); } catch (e) { res = { texto: "", info: ia + ": " + (e && e.message) }; }
    if (notas) notas.push(res.info);
    if (res.crudo && alUsar) alUsar(ia, res.modelo, res.crudo);      // (lo que gasto el asistente tambien se cuenta)
    if (res.texto) return res.texto;
    console.log("chat:", res.info);
  }
  throw new Error("ninguna IA contesto");
}

// ---------------------------------------------------------------- las rutas (worker)

// (la misma regla para el panel y para las opiniones)
export function sesionEsDueno(s, lista, env) {
  if (!s) return false;
  if (s.tipo === "google") return Boolean(s.correo) && String(env.DUENOS || "").toLowerCase().split(/[\s,]+/).includes(s.correo);
  if (s.tipo === "codigo") return (lista.duenos || []).map(Number).includes(Number(s.num));
  return false;
}

export async function soporte(req, env, ctx, url, d) {
  const { alCuaderno, json, CORS, obtenerLista, filaDe, normalizar, rapida, fechaMx, codigoDe, POOL_DESDE, NOMBRES } = d;
  const r = url.pathname;
  const metodo = req.method;
  if (metodo === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const resp = (status, obj) => json(status, obj, CORS);
  const ip = await sha("NL-SOP|" + (req.headers.get("cf-connecting-ip") || "sin-ip"));
  const ahora = Date.now();
  const hoy = fechaMx();

  async function leer(max = 8000) {
    const crudo = await req.text();
    if (crudo.length > max) return null;
    try { return JSON.parse(crudo || "{}"); } catch { return null; }
  }
  async function sesion() {
    const t = bearer(req);
    if (!t) return null;
    const s = await alCuaderno(env, "/sop/sesion", { hash: await sha("NL-SES|" + t), ahora });
    return s.sesion || null;
  }
  const esDueno = async (s, lista) => sesionEsDueno(s, lista, env);
  async function crearSesion(datos) {
    const t = token();
    await alCuaderno(env, "/sop/nueva_sesion", { ...datos, hash: await sha("NL-SES|" + t), ahora });
    return t;
  }
  async function infoCodigos(nums, lista, s) {
    const out = [];
    for (const n of [...new Set(nums.map(Number))].sort((a, b) => b - a)) {
      const vence = (lista.vencen || {})[String(n)] || null;
      const plan = String((lista.planes || {})[String(n)] || "pro");
      out.push({ num: n, plan, nombre: NOMBRES[plan] || plan, vence, activo: Boolean(vence && vence >= hoy),
                 // el codigo completo solo se puede volver a sacar para los vendidos por Stripe y solo a quien entro con Google
                 codigo: s.tipo === "google" && n >= POOL_DESDE && env.NL_MAESTRA ? await codigoDe(env.NL_MAESTRA, n) : null });
    }
    return out;
  }

  try {
    // ---------------- avisos (publico)
    if (r === "/avisos" && metodo === "GET") {
      const a = await alCuaderno(env, "/sop/avisos", {});
      const todos = [...(a.avisos || []), ...(await versiones(env))].sort((x, y) => y.fecha - x.fecha).slice(0, 20);
      return resp(200, { ok: true, avisos: todos });
    }

    // ---------------- chat con el asistente
    if (r === "/soporte/chat" && metodo === "POST") {
      if (!env.CLAUDE_KEY && !env.GEMINI_KEY && !env.OPENAI_KEY) return resp(503, { ok: false, mensaje: "El asistente no está disponible ahorita. Abre un ticket y te contestamos." });
      const b = await leer(20000);
      const msgs = Array.isArray(b && b.mensajes) ? b.mensajes.slice(-10) : [];
      const limpios = msgs.map((m) => ({ role: m.de === "yo" ? "user" : "assistant", content: limpio(m.texto, 1200) })).filter((m) => m.content);
      while (limpios.length && limpios[0].role !== "user") limpios.shift();
      if (!limpios.length || limpios[limpios.length - 1].role !== "user") return resp(400, { ok: false, mensaje: "Escribe tu pregunta." });
      const lim = await alCuaderno(env, "/sop/chat_limite", { ip, ahora, dia: hoy });
      if (!lim.ok) return resp(429, lim);
      let texto;
      try {
        texto = await chatIA(env, limpios, null, (ia, modelo, crudo) => ctx.waitUntil(d.apuntarIA(env, { num: 0, ia, modelo, crudo }).catch(() => {})));
      } catch (e) {
        console.log("chat:", e && e.message);
        return resp(503, { ok: false, mensaje: "El asistente está saturado. Intenta en un momento o abre un ticket." });
      }
      const ticket = /\[TICKET\]/.test(texto);
      return resp(200, { ok: true, texto: texto.replace(/\s*\[TICKET\]\s*/g, " ").trim(), ticket });
    }

    // ---------------- cuenta
    if (r === "/cuenta/google" && metodo === "POST") {
      const b = await leer();
      const g = await verificarGoogle(b && b.credential, env.GOOGLE_CLIENT_ID);
      if (!g || !g.correo) return resp(401, { ok: false, mensaje: "No se pudo entrar con Google. Intenta otra vez." });
      const t = await crearSesion({ tipo: "google", correo: g.correo, nombre: g.nombre, foto: g.foto });
      return resp(200, { ok: true, token: t });
    }
    if (r === "/cuenta/codigo" && metodo === "POST") {
      const b = await leer();
      const n = normalizar(b && b.codigo);
      const fila = n.length === 12 ? filaDe(await rapida(n), env) : null;
      if (!fila) return resp(401, { ok: false, mensaje: "Ese código no existe. Revisa que esté completo." });
      const lista = await obtenerLista(env);
      if ((lista.bloqueadas || []).map((h) => String(h).toLowerCase()).includes(fila[1])) {
        return resp(401, { ok: false, mensaje: "Ese código está bloqueado." });
      }
      const t = await crearSesion({ tipo: "codigo", num: fila[0] });
      return resp(200, { ok: true, token: t });
    }
    if (r === "/cuenta/yo" && metodo === "GET") {
      const s = await sesion();
      if (!s) return resp(401, { ok: false, mensaje: "Inicia sesión." });
      const lista = await obtenerLista(env);
      const datos = await alCuaderno(env, "/sop/yo", { quien: s.quien, correo: s.correo || "", num: s.num || 0 });
      const nums = s.tipo === "codigo" ? [s.num] : datos.nums;
      return resp(200, { ok: true, perfil: { tipo: s.tipo, correo: s.correo || null, nombre: s.nombre || null, foto: s.foto || null, num: s.num || null },
                         dueno: await esDueno(s, lista), tutorial: Boolean(datos.tutorial), codigos: await infoCodigos(nums, lista, s),
                         tickets: datos.tickets, suscripcion: Boolean(datos.suscripcion) });
    }
    if (r === "/cuenta/vincular" && metodo === "POST") {
      const s = await sesion();
      if (!s || s.tipo !== "google") return resp(401, { ok: false, mensaje: "Inicia sesión con Google." });
      const b = await leer();
      const n = normalizar(b && b.codigo);
      const fila = n.length === 12 ? filaDe(await rapida(n), env) : null;
      if (!fila) return resp(400, { ok: false, mensaje: "Ese código no existe. Revisa que esté completo." });
      await alCuaderno(env, "/sop/vincular", { quien: s.quien, num: fila[0], ahora });
      return resp(200, { ok: true, num: fila[0] });
    }
    if (r === "/cuenta/tutorial" && metodo === "POST") {
      const s = await sesion();
      if (s) await alCuaderno(env, "/sop/tutorial", { quien: s.quien, ahora });
      return resp(200, { ok: true });
    }
    if (r === "/cuenta/salir" && metodo === "POST") {
      const t = bearer(req);
      if (t) await alCuaderno(env, "/sop/salir", { hash: await sha("NL-SES|" + t) });
      return resp(200, { ok: true });
    }

    // ---------------- tickets del cliente
    if (r === "/soporte/tickets" && metodo === "POST") {
      const s = await sesion();
      const b = await leer(MAX_IMAGEN + 8000);
      if (!b) return resp(413, { ok: false, mensaje: "La captura está muy pesada." });
      const texto = limpio(b.texto, 2000);
      const tipo = TIPOS.includes(b.tipo) ? b.tipo : "Otro";
      const contacto = limpio(b.contacto, 80);
      const imagen = typeof b.imagen === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(b.imagen) && b.imagen.length <= MAX_IMAGEN ? b.imagen : "";
      if (texto.length < 5) return resp(400, { ok: false, mensaje: "Cuéntanos qué pasa (mínimo 5 letras)." });
      if (!s && contacto.length < 3) return resp(400, { ok: false, mensaje: "Pon tu Instagram o WhatsApp para poder contestarte, o inicia sesión." });
      const llave = s ? "" : token().slice(0, 32);
      const t = await alCuaderno(env, "/sop/ticket_nuevo", { quien: s ? s.quien : "", nombre: limpio(b.nombre || (s && s.nombre) || "", 60),
        correo: s ? s.correo || "" : "", num: s ? s.num || 0 : 0, contacto, tipo, texto, imagen, ip, ahora,
        llaveHash: llave ? await sha("NL-TK|" + llave) : "" });
      if (!t.ok) return resp(t.status || 429, t);
      ctx.waitUntil(avisarDueno(env, `Ticket #${t.id} - ${tipo}`, `${s ? s.correo || "Código #" + s.num : contacto}: ${texto}`, `#panel/ticket/${t.id}`));
      return resp(200, { ok: true, id: t.id, llave: llave || null });
    }
    if (r === "/soporte/tickets" && metodo === "GET") {
      const s = await sesion();
      if (!s) return resp(401, { ok: false, mensaje: "Inicia sesión." });
      return resp(200, await alCuaderno(env, "/sop/tickets_de", { quien: s.quien }));
    }
    if (r === "/soporte/mis" && metodo === "POST") {
      const b = await leer();
      const llaves = [];
      for (const x of (Array.isArray(b && b.llaves) ? b.llaves.slice(0, 20) : [])) {
        llaves.push({ id: parseInt(x.id, 10) || 0, hash: await sha("NL-TK|" + String(x.llave || "")) });
      }
      return resp(200, await alCuaderno(env, "/sop/tickets_llave", { llaves }));
    }
    let m = r.match(/^\/soporte\/tickets\/(\d+)$/);
    if (m) {
      const s = await sesion();
      const llave = String(req.headers.get("x-nl-llave") || "");
      const quien = { id: Number(m[1]), quien: s ? s.quien : "", llaveHash: llave ? await sha("NL-TK|" + llave) : "" };
      if (metodo === "GET") {
        const t = await alCuaderno(env, "/sop/ticket_ver", { ...quien, de: "cliente" });
        return resp(t.ok ? 200 : t.status || 404, t);
      }
      if (metodo === "POST") {
        const b = await leer(MAX_IMAGEN + 8000);
        if (!b) return resp(413, { ok: false, mensaje: "La captura está muy pesada." });
        const texto = limpio(b.texto, 2000);
        const imagen = typeof b.imagen === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(b.imagen) && b.imagen.length <= MAX_IMAGEN ? b.imagen : "";
        if (!texto && !imagen) return resp(400, { ok: false, mensaje: "Escribe tu mensaje." });
        const t = await alCuaderno(env, "/sop/ticket_escribir", { ...quien, de: "cliente", texto, imagen, ahora });
        if (t.ok) ctx.waitUntil(avisarDueno(env, `Ticket #${quien.id} - respuesta`, texto || "(mandó una captura)", `#panel/ticket/${quien.id}`));
        return resp(t.ok ? 200 : t.status || 404, t);
      }
    }

    // ---------------- panel del dueno
    if (r.startsWith("/panel/")) {
      const s = await sesion();
      const lista = await obtenerLista(env);
      if (!(await esDueno(s, lista))) return resp(403, { ok: false, mensaje: "Solo el dueño puede ver esto." });
      const p = await panel({ r, metodo, env, url, leer, resp, alCuaderno, lista, hoy, horaMx: d.horaMx, POOL: d.POOL, POOL_DESDE, POOL_N: d.POOL_N, LIMITES: d.LIMITES, EQUIPOS: d.EQUIPOS,
                              quien: s.correo || "#" + s.num, versiones, avisosCel: await urlAvisos(env) });
      if (p) return p;
      if (r === "/panel/resumen" && metodo === "GET") {
        const vencen = lista.vencen || {};
        const planes = lista.planes || {};
        const activos = Object.entries(vencen).filter(([, f]) => f >= hoy);
        const porPlan = {};
        for (const [n] of activos) { const p = planes[n] || "pro"; porPlan[p] = (porPlan[p] || 0) + 1; }
        const en7 = activos.filter(([, f]) => f <= fechaSuma(hoy, 7)).length;
        const datos = await alCuaderno(env, "/sop/resumen", { hoy, mes: hoy.slice(0, 7), ahora });
        const uso = await alCuaderno(env, "/admin", { mes: hoy.slice(0, 7) });
        return resp(200, { ok: true, hoy, activos: activos.length, porPlan, vencenEn7: en7, ...datos, avisosCel: await urlAvisos(env),
                           gastoIA: uso.gasto_dolares, preguntasMes: (uso.clientes || []).reduce((a, c) => a + (c.preguntas || 0), 0) });
      }
      if (r === "/panel/clientes" && metodo === "GET") {
        const datos = await alCuaderno(env, "/sop/clientes", { mes: hoy.slice(0, 7) });
        const uso = await alCuaderno(env, "/admin", { mes: hoy.slice(0, 7) });
        const usoDe = Object.fromEntries((uso.clientes || []).map((c) => [c.num, c]));
        const ventaDe = Object.fromEntries((datos.ventas || []).map((v) => [v.num, v]));
        const nums = new Set([...Object.keys(lista.vencen || {}).map(Number), ...(datos.ventas || []).map((v) => v.num)]);
        const filas = [...nums].sort((a, b) => b - a).map((n) => {
          const v = ventaDe[n] || {};
          const u = usoDe[n] || {};
          const vence = (lista.vencen || {})[String(n)] || null;
          return { num: n, plan: (lista.planes || {})[String(n)] || "pro", vence, activo: Boolean(vence && vence >= hoy),
                   origen: v.num ? "stripe" : "manual", correo: v.correo || "", ref: v.ref || "", auto: Boolean(v.sub),
                   estado: v.estado || "", preguntas: u.preguntas || 0, compus: u.compus || 0, dueno: (lista.duenos || []).map(Number).includes(n) };
        });
        return resp(200, { ok: true, hoy, clientes: filas });
      }
      if (r === "/panel/tickets" && metodo === "GET") {
        return resp(200, await alCuaderno(env, "/sop/tickets_todos", { estado: url.searchParams.get("estado") || "" }));
      }
      m = r.match(/^\/panel\/tickets\/(\d+)$/);
      if (m && metodo === "GET") {
        const t = await alCuaderno(env, "/sop/ticket_ver", { id: Number(m[1]), de: "dueno" });
        return resp(t.ok ? 200 : 404, t);
      }
      if (m && metodo === "POST") {
        const b = await leer(MAX_IMAGEN + 8000);
        if (!b) return resp(413, { ok: false, mensaje: "La captura está muy pesada." });
        const texto = limpio(b.texto, 4000);
        const imagen = typeof b.imagen === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(b.imagen) && b.imagen.length <= MAX_IMAGEN ? b.imagen : "";
        const t = await alCuaderno(env, "/sop/ticket_escribir", { id: Number(m[1]), de: "dueno", texto, imagen, ahora,
                                                                 estado: ["abierto", "cerrado"].includes(b.estado) ? b.estado : "" });
        return resp(t.ok ? 200 : 404, t);
      }
      if (r === "/panel/avisos" && metodo === "POST") {
        const b = await leer();
        const titulo = limpio(b && b.titulo, 80), texto = limpio(b && b.texto, 1200);
        if (titulo.length < 3) return resp(400, { ok: false, mensaje: "Ponle título." });
        return resp(200, await alCuaderno(env, "/sop/aviso_nuevo", { titulo, texto, ahora }));
      }
      if (r === "/panel/finanzas" && metodo === "GET") {
        const mes = /^\d{4}-\d{2}$/.test(url.searchParams.get("mes") || "") ? url.searchParams.get("mes") : hoy.slice(0, 7);
        return resp(200, await finanzas(env, mes, alCuaderno));
      }
      if (r === "/panel/finanzas/mov" && metodo === "POST") {
        const b = (await leer()) || {};
        const mes = /^\d{4}-\d{2}$/.test(b.mes || "") ? b.mes : hoy.slice(0, 7);
        if (b.borrar) return resp(200, await alCuaderno(env, "/sop/mov_borrar", { id: parseInt(b.borrar, 10) || 0 }));
        const monto = Math.round(Number(b.monto) * 100) / 100;
        const concepto = limpio(b.concepto, 120);
        if (!(monto > 0 && monto < 10000000)) return resp(400, { ok: false, mensaje: "Pon un monto mayor a 0." });
        if (concepto.length < 2) return resp(400, { ok: false, mensaje: "Pon en qué fue (ej. Crédito de Claude)." });
        const fecha = /^\d{4}-\d{2}-\d{2}$/.test(b.fecha || "") && b.fecha <= hoy && b.fecha.slice(0, 7) === mes ? (b.fecha === hoy ? ahora : Date.parse(b.fecha + "T18:00:00Z")) : mes === hoy.slice(0, 7) ? ahora : Date.parse(mes + "-01T18:00:00Z");
        return resp(200, await alCuaderno(env, "/sop/mov_nuevo", { mes, tipo: b.tipo === "ingreso" ? "ingreso" : "gasto", concepto, monto, ahora: fecha, categoria: limpio(b.categoria, 20) }));
      }
      if (r === "/panel/finanzas/examenes" && metodo === "POST") {
        const b = (await leer()) || {};
        if (!/^\d{4}-\d{2}$/.test(b.mes || "")) return resp(400, { ok: false });
        return resp(200, await alCuaderno(env, "/sop/examenes", { mes: b.mes, si: Boolean(b.si) }));
      }
      if (r === "/panel/avisos/borrar" && metodo === "POST") {
        const b = await leer();
        return resp(200, await alCuaderno(env, "/sop/aviso_borrar", { id: parseInt(b && b.id, 10) || 0 }));
      }
    }
  } catch (e) {
    console.log("soporte:", r, e && e.message);
    return resp(500, { ok: false, mensaje: "Algo falló de nuestro lado. Intenta en un momento." });
  }
  return resp(404, { ok: false, mensaje: "No existe." });
}

// Todo el dinero de un mes: lo de Stripe (real, de su API), las ventas a mano, lo que el dueno anota y lo de cada referido
async function finanzas(env, mes, alCuaderno) {
  const d = await alCuaderno(env, "/sop/finanzas", { mes });
  // Stripe: movimientos reales del saldo en el mes (ventas, comisiones, Radar, reembolsos)
  let st = null;
  if (env.STRIPE_SECRET_KEY) {
    try {
      const [y, m] = mes.split("-").map(Number);
      const ini = Math.floor(Date.parse(mes + "-01T06:00:00Z") / 1000);
      const fin = Math.floor(Date.UTC(y, m, 1, 6) / 1000);
      st = { cobrado: 0, comisiones: 0, reembolsos: 0, neto: 0, n: 0 };
      let despues = "";
      for (let pag = 0; pag < 5; pag++) {
        const q = { limit: 100, "created[gte]": ini, "created[lt]": fin };
        if (despues) q.starting_after = despues;
        const j = await stripe(env, "GET", "/balance_transactions", q);
        for (const t of j.data || []) {
          if (t.type === "payout" || t.type === "payout_cancel" || t.type === "payout_failure") continue;
          st.neto += t.net;
          st.comisiones += t.fee + (t.type === "stripe_fee" ? -t.amount : 0);
          if (t.type === "charge" || t.type === "payment") { st.cobrado += t.amount; st.n++; }
          if (t.type === "refund" || t.type === "payment_refund") st.reembolsos += -t.amount;
        }
        if (!j.has_more || !j.data.length) break;
        despues = j.data[j.data.length - 1].id;
      }
      for (const k of ["cobrado", "comisiones", "reembolsos", "neto"]) st[k] = Math.round(st[k]) / 100;
    } catch (e) {
      console.log("finanzas stripe:", e && e.message);
      st = null;
    }
  }
  const ventasStripe = d.ventas.filter((v) => !v.manual);
  const manuales = d.ventas.filter((v) => v.manual);
  if (!st) {                                   // sin Stripe: se estima con las ventas guardadas
    const cobrado = ventasStripe.reduce((a, v) => a + v.monto, 0);
    const com = ventasStripe.reduce((a, v) => a + comisionStripe(v.monto), 0);
    st = { cobrado, comisiones: Math.round(com * 100) / 100, reembolsos: 0, neto: Math.round((cobrado - com) * 100) / 100, n: ventasStripe.length, estimado: true };
  }
  // referidos
  const porRef = {};
  for (const v of d.ventas) if (v.ref) (porRef[v.ref] = porRef[v.ref] || []).push(v);
  const referidos = Object.entries(porRef).map(([ref, vs]) => {
    const bases = vs.map((v) => (v.manual ? v.monto : Math.round((v.monto - comisionStripe(v.monto)) * 100) / 100));
    const c = comisionReferido(bases, d.examenes);
    return { ref, clientes: vs.length, base: Math.round(bases.reduce((a, b) => a + b, 0) * 100) / 100, pagar: c.total, detalle: c.detalle };
  });
  const aMano = manuales.reduce((a, v) => a + v.monto, 0);
  const ingresos = d.movimientos.filter((x) => x.tipo === "ingreso").reduce((a, x) => a + x.monto, 0);
  const gastos = d.movimientos.filter((x) => x.tipo === "gasto").reduce((a, x) => a + x.monto, 0);
  const comisionesRef = referidos.reduce((a, x) => a + x.pagar, 0);
  const r2 = (n) => Math.round(n * 100) / 100;
  return {
    ok: true, mes, examenes: d.examenes, stripe: st,
    ventasAMano: { n: manuales.length, total: aMano },
    ingresosAnotados: r2(ingresos), gastos: r2(gastos), referidos, comisionesReferidos: r2(comisionesRef),
    entro: r2(st.neto + aMano + ingresos),
    ganancia: r2(st.neto + aMano + ingresos - comisionesRef - gastos),
    movimientos: d.movimientos,
  };
}

function fechaSuma(iso, n) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- el cuaderno (Durable Object): se mezcla en Cuentas

// lo que ya se habia gastado/cobrado a mano en diciembre de 2026 (se agrega una sola vez)
const MOVIMIENTOS_INICIALES = [
  { semilla: "ia-2026-12-a", mes: "2026-12", tipo: "gasto", concepto: "Crédito de IA ($5 USD)", monto: 95, fecha: "2026-12-07T18:00:00Z" },
  { semilla: "ia-2026-12-b", mes: "2026-12", tipo: "gasto", concepto: "Crédito de IA ($5 USD)", monto: 95, fecha: "2026-12-07T18:00:00Z" },
  { semilla: "andre-14", mes: "2026-12", tipo: "ingreso", concepto: "Andre: su propia app (#14, transferencia)", monto: 399, fecha: "2026-12-07T18:00:00Z" },
];

export function tablasSoporte(sql) {
  // finanzas del panel: gastos/ingresos que el dueno anota y que meses son de examenes
  sql.exec("CREATE TABLE IF NOT EXISTS movimientos (id INTEGER PRIMARY KEY AUTOINCREMENT, mes TEXT, tipo TEXT, concepto TEXT, monto REAL, fecha INTEGER, semilla TEXT UNIQUE)");
  sql.exec("CREATE TABLE IF NOT EXISTS meses (mes TEXT PRIMARY KEY, examenes INTEGER DEFAULT 0)");
  for (const m of MOVIMIENTOS_INICIALES) {
    sql.exec("INSERT OR IGNORE INTO movimientos (mes, tipo, concepto, monto, fecha, semilla) VALUES (?, ?, ?, ?, ?, ?)", m.mes, m.tipo, m.concepto, m.monto, Date.parse(m.fecha), m.semilla);
  }
  sql.exec("INSERT OR IGNORE INTO meses (mes, examenes) VALUES ('2026-12', 1)");
  sql.exec("CREATE TABLE IF NOT EXISTS sesiones (hash TEXT PRIMARY KEY, quien TEXT, tipo TEXT, correo TEXT, nombre TEXT, foto TEXT, num INTEGER, creado INTEGER, visto INTEGER)");
  sql.exec("CREATE TABLE IF NOT EXISTS perfiles (quien TEXT PRIMARY KEY, correo TEXT, nombre TEXT, foto TEXT, tutorial INTEGER DEFAULT 0, creado INTEGER, visto INTEGER)");
  sql.exec("CREATE TABLE IF NOT EXISTS vinculos (quien TEXT, num INTEGER, creado INTEGER, PRIMARY KEY (quien, num))");
  sql.exec("CREATE TABLE IF NOT EXISTS tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, quien TEXT, llave TEXT, nombre TEXT, correo TEXT, num INTEGER, contacto TEXT, tipo TEXT, estado TEXT, creado INTEGER, actualizado INTEGER, nuevo_cliente INTEGER DEFAULT 0, nuevo_dueno INTEGER DEFAULT 1, ip TEXT)");
  sql.exec("CREATE TABLE IF NOT EXISTS mensajes (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket INTEGER, de TEXT, texto TEXT, imagen TEXT, fecha INTEGER)");
  sql.exec("CREATE TABLE IF NOT EXISTS avisos (id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT, texto TEXT, fecha INTEGER)");
  sql.exec("CREATE TABLE IF NOT EXISTS chat_uso (ip TEXT, fecha INTEGER, dia TEXT)");
}

const DIAS_SESION = 60;

export const metodosSoporte = {
  sop(accion, b) {
    const ahora = b.ahora || Date.now();
    switch (accion) {
      case "nueva_sesion": {
        const quien = b.tipo === "google" ? "g:" + b.correo : "c:" + b.num;
        this.sql.exec("INSERT INTO sesiones (hash, quien, tipo, correo, nombre, foto, num, creado, visto) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                      b.hash, quien, b.tipo, b.correo || "", b.nombre || "", b.foto || "", b.num || 0, ahora, ahora);
        if (this.uno("SELECT quien FROM perfiles WHERE quien = ?", quien)) {
          this.sql.exec("UPDATE perfiles SET correo = ?, nombre = COALESCE(NULLIF(?, ''), nombre), foto = COALESCE(NULLIF(?, ''), foto), visto = ? WHERE quien = ?",
                        b.correo || "", b.nombre || "", b.foto || "", ahora, quien);
        } else {
          this.sql.exec("INSERT INTO perfiles (quien, correo, nombre, foto, creado, visto) VALUES (?, ?, ?, ?, ?, ?)",
                        quien, b.correo || "", b.nombre || "", b.foto || "", ahora, ahora);
        }
        this.sql.exec("DELETE FROM sesiones WHERE visto < ?", ahora - DIAS_SESION * 86400000);
        return { ok: true, quien };
      }
      case "sesion": {
        const s = this.uno("SELECT * FROM sesiones WHERE hash = ?", String(b.hash));
        if (!s || s.visto < ahora - DIAS_SESION * 86400000) return { ok: true, sesion: null };
        if (ahora - s.visto > 3600 * 1000) this.sql.exec("UPDATE sesiones SET visto = ? WHERE hash = ?", ahora, s.hash);
        return { ok: true, sesion: { quien: s.quien, tipo: s.tipo, correo: s.correo, nombre: s.nombre, foto: s.foto, num: s.num } };
      }
      case "salir":
        this.sql.exec("DELETE FROM sesiones WHERE hash = ?", String(b.hash));
        return { ok: true };
      case "yo": {
        const p = this.uno("SELECT tutorial FROM perfiles WHERE quien = ?", b.quien) || {};
        const nums = new Set(this.sql.exec("SELECT num FROM vinculos WHERE quien = ?", b.quien).toArray().map((x) => x.num));
        let suscripcion = false;
        if (b.correo) {
          for (const v of this.sql.exec("SELECT num, sub, estado FROM ventas WHERE correo = ? AND estado IN ('activo', 'esperando')", b.correo).toArray()) {
            nums.add(v.num);
            if (v.sub) suscripcion = true;
          }
        } else if (b.num) {
          suscripcion = Boolean(this.uno("SELECT id FROM ventas WHERE num = ? AND sub != '' AND estado = 'activo'", b.num));
        }
        const t = this.uno("SELECT COUNT(*) AS n, SUM(nuevo_cliente) AS nuevos FROM tickets WHERE quien = ?", b.quien);
        return { ok: true, tutorial: p.tutorial || 0, nums: [...nums], suscripcion, tickets: { total: t.n || 0, nuevos: t.nuevos || 0 } };
      }
      case "vincular":
        this.sql.exec("INSERT OR IGNORE INTO vinculos (quien, num, creado) VALUES (?, ?, ?)", b.quien, b.num, ahora);
        return { ok: true };
      case "tutorial":
        this.sql.exec("UPDATE perfiles SET tutorial = 1 WHERE quien = ?", b.quien);
        return { ok: true };
      case "chat_limite": {
        const hora = this.uno("SELECT COUNT(*) AS n FROM chat_uso WHERE ip = ? AND fecha > ?", b.ip, ahora - 3600 * 1000);
        if (hora.n >= 25) return { ok: false, status: 429, mensaje: "Ya hiciste muchas preguntas seguidas. Espera un rato o abre un ticket." };
        const dia = this.uno("SELECT COUNT(*) AS n FROM chat_uso WHERE dia = ?", b.dia);
        if (dia.n >= 3000) return { ok: false, status: 429, mensaje: "El asistente descansa por hoy. Abre un ticket y te contestamos." };
        this.sql.exec("INSERT INTO chat_uso (ip, fecha, dia) VALUES (?, ?, ?)", b.ip, ahora, b.dia);
        this.sql.exec("DELETE FROM chat_uso WHERE fecha < ?", ahora - 2 * 86400000);
        return { ok: true };
      }
      case "ticket_nuevo": {
        const hoyN = this.uno("SELECT COUNT(*) AS n FROM tickets WHERE ip = ? AND creado > ?", b.ip, ahora - 86400000);
        if (hoyN.n >= 8) return { ok: false, status: 429, mensaje: "Ya abriste varios tickets hoy. Escribe en uno de los que tienes." };
        this.sql.exec(`INSERT INTO tickets (quien, llave, nombre, correo, num, contacto, tipo, estado, creado, actualizado, nuevo_cliente, nuevo_dueno, ip)
                       VALUES (?, ?, ?, ?, ?, ?, ?, 'abierto', ?, ?, 0, 1, ?)`,
                      b.quien || "", b.llaveHash || "", b.nombre || "", b.correo || "", b.num || 0, b.contacto || "", b.tipo, ahora, ahora, b.ip);
        const id = this.uno("SELECT MAX(id) AS id FROM tickets").id;
        this.sql.exec("INSERT INTO mensajes (ticket, de, texto, imagen, fecha) VALUES (?, 'cliente', ?, ?, ?)", id, b.texto, b.imagen || "", ahora);
        return { ok: true, id };
      }
      case "tickets_de":
        return { ok: true, tickets: this.sql.exec("SELECT id, tipo, estado, creado, actualizado, nuevo_cliente AS nuevo FROM tickets WHERE quien = ? ORDER BY actualizado DESC LIMIT 50", b.quien).toArray() };
      case "tickets_llave": {
        const out = [];
        for (const x of b.llaves || []) {
          const t = this.uno("SELECT id, tipo, estado, creado, actualizado, nuevo_cliente AS nuevo FROM tickets WHERE id = ? AND llave = ? AND llave != ''", x.id, x.hash);
          if (t) out.push(t);
        }
        return { ok: true, tickets: out.sort((a, c) => c.actualizado - a.actualizado) };
      }
      case "ticket_ver":
      case "ticket_escribir": {
        const t = this.uno("SELECT * FROM tickets WHERE id = ?", b.id);
        if (!t) return { ok: false, status: 404, mensaje: "Ese ticket no existe." };
        if (b.de === "cliente" && !((b.quien && t.quien === b.quien) || (b.llaveHash && t.llave === b.llaveHash))) {
          return { ok: false, status: 404, mensaje: "Ese ticket no existe." };
        }
        if (accion === "ticket_escribir") {
          if (b.texto || b.imagen) {
            this.sql.exec("INSERT INTO mensajes (ticket, de, texto, imagen, fecha) VALUES (?, ?, ?, ?, ?)", t.id, b.de, b.texto || "", b.imagen || "", ahora);
          }
          const estado = b.estado || (b.de === "dueno" ? "respondido" : "abierto");
          if (b.de === "dueno") {
            this.sql.exec("UPDATE tickets SET estado = ?, actualizado = ?, nuevo_cliente = ?, nuevo_dueno = 0 WHERE id = ?",
                          estado, ahora, b.texto || b.imagen ? 1 : t.nuevo_cliente, t.id);
          } else {
            this.sql.exec("UPDATE tickets SET estado = 'abierto', actualizado = ?, nuevo_dueno = 1 WHERE id = ?", ahora, t.id);
          }
        } else if (b.de === "dueno") {
          this.sql.exec("UPDATE tickets SET nuevo_dueno = 0 WHERE id = ?", t.id);
        } else {
          this.sql.exec("UPDATE tickets SET nuevo_cliente = 0 WHERE id = ?", t.id);
        }
        const x = this.uno("SELECT id, tipo, estado, creado, actualizado, nombre, correo, num, contacto FROM tickets WHERE id = ?", t.id);
        const mensajes = this.sql.exec("SELECT id, de, texto, imagen, fecha FROM mensajes WHERE ticket = ? ORDER BY id", t.id).toArray();
        if (b.de === "cliente") { delete x.correo; delete x.contacto; }
        return { ok: true, ticket: x, mensajes };
      }
      case "tickets_todos": {
        const filtro = b.estado ? "WHERE estado = ?" : "";
        const args = b.estado ? [b.estado] : [];
        const filas = this.sql.exec(`SELECT t.id, t.tipo, t.estado, t.creado, t.actualizado, t.nombre, t.correo, t.num, t.contacto, t.nuevo_dueno AS nuevo,
                                       (SELECT texto FROM mensajes m WHERE m.ticket = t.id ORDER BY m.id DESC LIMIT 1) AS ultimo
                                     FROM tickets t ${filtro} ORDER BY t.nuevo_dueno DESC, t.actualizado DESC LIMIT 200`, ...args).toArray();
        return { ok: true, tickets: filas };
      }
      case "avisos":
        return { ok: true, avisos: this.sql.exec("SELECT id, titulo, texto, fecha FROM avisos ORDER BY id DESC LIMIT 20").toArray()
                                     .map((a) => ({ ...a, id: "a:" + a.id, tipo: "aviso" })) };
      case "aviso_nuevo":
        this.sql.exec("INSERT INTO avisos (titulo, texto, fecha) VALUES (?, ?, ?)", b.titulo, b.texto || "", ahora);
        return { ok: true };
      case "aviso_borrar":
        this.sql.exec("DELETE FROM avisos WHERE id = ?", b.id);
        return { ok: true };
      case "finanzas": {
        const ini = Date.parse(b.mes + "-01T06:00:00Z");
        const [y, mm] = b.mes.split("-").map(Number);
        const fin = Date.parse(new Date(Date.UTC(y, mm, 1)).toISOString().slice(0, 7) + "-01T06:00:00Z");
        return {
          ok: true,
          examenes: Boolean((this.uno("SELECT examenes FROM meses WHERE mes = ?", b.mes) || {}).examenes),
          movimientos: this.sql.exec("SELECT id, tipo, concepto, monto, fecha FROM movimientos WHERE mes = ? ORDER BY fecha DESC, id DESC", b.mes).toArray(),
          ventas: this.sql.exec(`SELECT num, plan, monto, ref, renovar, estado, sesion LIKE 'manual-%' AS manual, creado FROM ventas
                                 WHERE creado >= ? AND creado < ? AND estado = 'activo' ORDER BY creado`, ini, fin).toArray(),
        };
      }
      case "mov_nuevo":
        this.sql.exec("INSERT INTO movimientos (mes, tipo, concepto, monto, fecha) VALUES (?, ?, ?, ?, ?)", b.mes, b.tipo, b.concepto, b.monto, ahora);
        if (b.categoria) this.sql.exec("INSERT OR REPLACE INTO movs_x (id, categoria) VALUES (?, ?)", this.uno("SELECT MAX(id) AS id FROM movimientos").id, b.categoria);
        return { ok: true };
      case "mov_borrar":
        this.sql.exec("DELETE FROM movimientos WHERE id = ?", b.id);
        return { ok: true };
      case "examenes":
        this.sql.exec("INSERT INTO meses (mes, examenes) VALUES (?, ?) ON CONFLICT(mes) DO UPDATE SET examenes = excluded.examenes", b.mes, b.si ? 1 : 0);
        return { ok: true };
      case "resumen": {
        const mesIni = Date.parse(b.mes + "-01T06:00:00Z");
        const v = this.uno("SELECT COUNT(*) AS n, COALESCE(SUM(monto), 0) AS total FROM ventas WHERE estado = 'activo' AND creado >= ?", mesIni);
        const vh = this.uno("SELECT COUNT(*) AS n, COALESCE(SUM(monto), 0) AS total FROM ventas WHERE estado = 'activo' AND creado >= ?", ahora - 86400000);
        const auto = this.uno("SELECT COUNT(DISTINCT sub) AS n FROM ventas WHERE estado = 'activo' AND sub != ''");
        const refs = this.sql.exec(`SELECT ref, COUNT(*) AS ventas, COALESCE(SUM(monto), 0) AS total FROM ventas
                                    WHERE estado = 'activo' AND ref != '' AND creado >= ? GROUP BY ref ORDER BY total DESC`, mesIni).toArray();
        // desglose por referido para el corte: cada venta o renovacion del mes, su plan y como va
        const refDetalle = this.sql.exec(`SELECT ref, num, plan, periodo, monto, renovar, estado, sub != '' AS auto, sesion LIKE 'manual-%' AS manual, vence, creado FROM ventas
                                          WHERE ref != '' AND (creado >= ? OR actualizado >= ?) ORDER BY ref, creado`, mesIni, mesIni).toArray();
        const tk = this.uno("SELECT SUM(CASE WHEN estado = 'abierto' THEN 1 ELSE 0 END) AS abiertos, SUM(nuevo_dueno) AS nuevos FROM tickets");
        const cuentas = this.uno("SELECT COUNT(*) AS n FROM perfiles");
        return { ventasMes: v.n, ingresosMes: v.total, ventas24h: vh.n, ingresos24h: vh.total, suscripciones: auto.n, referidos: refs, refDetalle,
                 ticketsAbiertos: tk.abiertos || 0, ticketsNuevos: tk.nuevos || 0, cuentas: cuentas.n };
      }
      case "clientes":
        return { ok: true, ventas: this.sql.exec("SELECT num, correo, ref, sub, estado FROM ventas WHERE renovar = 0 ORDER BY id DESC").toArray() };
      default:
        return { ok: false, status: 404, mensaje: "No existe." };
    }
  },
};
