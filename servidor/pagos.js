// Pagos con Stripe: el cliente paga en la pagina y su codigo sale solo, sin escribirle a nadie.
//
//   POST /pago/crear      {plan, periodo, auto, ref, renovar}  -> {url} de la pantalla de pago de Stripe
//   POST /stripe/webhook  avisos de Stripe (firmados): pago listo, OXXO pagado, renovacion, reembolso, contracargo
//   GET  /pago/codigo?s=  la pagina de "pago listo" pregunta por su codigo (s = id de la sesion de Stripe)
//   POST /pago/recuperar  {correo, dato}  dato = ultimos 4 de la tarjeta o el numero de referencia del OXXO
//
// Los codigos nuevos salen de NL_MAESTRA (ver generar_pool.py). Cuando una venta se paga, el Durable Object la
// apunta y sube la activacion a licencias.json de la pagina (GitHub, con GH_TOKEN_LISTA), que es lo que leen la app
// y el servidor. Secretos: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, NL_MAESTRA, GH_TOKEN_LISTA.

export const PAGINA = "https://santiagoliftss-svj.github.io/NOT-LIMIT/";
export const REPO = "santiagoliftss-svj/NOT-LIMIT";
export const ARCHIVO = "docs/licencias.json";
const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const NOMBRES = { basico: "Básico", pro: "Pro", exclusive: "EXCLUSIVE", premium: "Premium" };
// pesos mexicanos (los mismos de la pagina). El de 1 mes con cobro automatico sale del precio de Stripe.
export const PRECIO = { 1: { basico: 159, pro: 319, exclusive: 529, premium: 949 },
                        3: { basico: 399, pro: 829, exclusive: 1429, premium: 2529 } };

const enc = (t) => new TextEncoder().encode(t);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

// ---------------------------------------------------------------- codigos

export async function codigoDe(maestra, num) {
  const k = await crypto.subtle.importKey("raw", enc(maestra), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const d = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc(`NL-POOL|${num}`)));
  let t = "";
  for (let i = 0; i < 12; i++) t += ALFABETO[d[i] & 31];
  return `NL-${t.slice(0, 4)}-${t.slice(4, 8)}-${t.slice(8, 12)}`;
}

// ---------------------------------------------------------------- fechas (hora de Mexico)

export function sumarMeses(iso, n) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const ultimo = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  const f = new Date(Date.UTC(y, m - 1 + n, Math.min(d, ultimo)));
  return f.toISOString().slice(0, 10);
}

export function sumarDias(iso, n) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- Stripe

export function formulario(obj, prefijo = "", out = []) {
  for (const [k, v] of Object.entries(obj || {})) {
    const llave = prefijo ? `${prefijo}[${k}]` : k;
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      v.forEach((x, i) => (x && typeof x === "object" ? formulario(x, `${llave}[${i}]`, out) : out.push([`${llave}[${i}]`, String(x)])));
    } else if (typeof v === "object") {
      formulario(v, llave, out);
    } else {
      out.push([llave, String(v)]);
    }
  }
  return out;
}

export async function stripe(env, metodo, ruta, datos) {
  const params = new URLSearchParams(formulario(datos || {}));
  const url = "https://api.stripe.com/v1" + ruta + (metodo === "GET" && datos ? "?" + params : "");
  const r = await fetch(url, {
    method: metodo,
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
    body: metodo === "GET" ? undefined : params,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`stripe ${r.status}: ${(j.error && j.error.message) || "error"}`);
  return j;
}

export async function firmaValida(payload, cabecera, secreto, ahoraMs = Date.now()) {
  if (!cabecera || !secreto) return false;
  let t = 0;
  const v1 = [];
  for (const parte of String(cabecera).split(",")) {
    const [k, v] = parte.split("=");
    if (k === "t") t = Number(v);
    if (k === "v1" && v) v1.push(v.trim());
  }
  if (!t || !v1.length || Math.abs(ahoraMs / 1000 - t) > 300) return false;
  const k = await crypto.subtle.importKey("raw", enc(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const esperado = hex(await crypto.subtle.sign("HMAC", k, enc(`${t}.${payload}`)));
  return v1.some((v) => v.length === esperado.length && [...v].every((c, i) => c === esperado[i]));
}

function planDeNombre(nombre) {
  const t = String(nombre || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!t.includes("no limit")) return null;
  if (t.includes("exclusive")) return "exclusive";
  if (t.includes("premium")) return "premium";
  if (t.includes("basico")) return "basico";
  if (/\bpro\b/.test(t)) return "pro";
  return null;
}

// los 4 productos de Stripe ("NO LIMIT Básico", ...) y su precio mensual activo
let _catalogo = null;
let _catalogoHasta = 0;
export function olvidarCatalogo() { _catalogo = null; _catalogoHasta = 0; }

export async function catalogo(env) {
  if (_catalogo && Date.now() < _catalogoHasta) return _catalogo;
  const r = await stripe(env, "GET", "/prices", { active: "true", limit: 100, expand: ["data.product"] });
  const c = {};
  for (const p of r.data || []) {
    const prod = p.product || {};
    const plan = planDeNombre(prod.name);
    if (!plan || prod.active === false) continue;
    c[plan] = c[plan] || { producto: prod.id, precio: null, monto: null };
    const mensual = p.recurring && p.recurring.interval === "month" && (p.recurring.interval_count || 1) === 1 && p.currency === "mxn";
    if (mensual && (!c[plan].precio || prod.default_price === p.id)) {
      c[plan].precio = p.id;
      c[plan].monto = Math.round((p.unit_amount || 0) / 100);
    }
  }
  _catalogo = c;
  _catalogoHasta = Date.now() + 10 * 60 * 1000;
  return c;
}

export function planDePrecio(cat, precio) {
  const id = typeof precio === "string" ? precio : precio && precio.id;
  const prod = precio && typeof precio === "object" ? (typeof precio.product === "string" ? precio.product : precio.product && precio.product.id) : null;
  for (const [plan, v] of Object.entries(cat || {})) if (v.precio === id || (prod && v.producto === prod)) return plan;
  return null;
}

export const listos = (env) => Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.NL_MAESTRA);

// ---------------------------------------------------------------- oferta relampago (el dueno la prende y la apaga en su panel)

// los planes que bajan de precio en la oferta (EXCLUSIVE se queda siempre en su precio)
export const PLANES_OFERTA = ["basico", "pro", "premium"];

// el cupon de Stripe de ese porcentaje: si no existe lo crea. Baja solo el primer cobro (duration once).
export async function cuponDe(env, pct) {
  const id = `NL-OFERTA-${String(pct).replace(".", "_")}`;
  const datos = { percent_off: pct, duration: "once", name: `Oferta NO LIMIT ${pct}%` };
  let c = null;
  try { c = await stripe(env, "GET", `/coupons/${id}`); } catch (e) { if (!/stripe 404/.test(e.message)) throw e; }
  if (c && c.valid !== false && Number(c.percent_off) === pct && c.duration === "once") return c.id;
  return (await stripe(env, "POST", "/coupons", c ? datos : { id, ...datos })).id;
}

// ---------------------------------------------------------------- crear la sesion de pago

export async function crearPago(env, b, renovarNum, oferta) {
  const plan = String(b.plan || "").toLowerCase();
  const periodo = Number(b.periodo) === 3 ? 3 : 1;
  const auto = periodo === 1 && b.auto !== false;
  if (!NOMBRES[plan]) return { ok: false, status: 400, mensaje: "Elige un plan." };
  const ref = String(b.ref || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
  const cat = await catalogo(env);
  const p = cat[plan];
  if (!p || (auto && !p.precio)) return { ok: false, status: 503, mensaje: "Ese plan no está disponible ahorita. Intenta en un momento." };
  const rebaja = oferta && PLANES_OFERTA.includes(plan) ? oferta : null;
  // si la pagina le ensenaba el precio de oferta y ya se acabo, no se le cobra otro precio sin avisarle
  if (b.oferta && !rebaja && PLANES_OFERTA.includes(plan)) {
    return { ok: false, status: 409, terminada: true, mensaje: "La oferta acaba de terminar. Ya te pusimos el precio normal: si quieres seguir, pícale otra vez." };
  }
  const meta = { plan, periodo: String(periodo), ref, renovar: renovarNum ? String(renovarNum) : "", oferta: rebaja ? String(rebaja.id) : "" };
  const nombre = `NO LIMIT ${NOMBRES[plan]}`;
  const comun = {
    success_url: `${PAGINA}?pago={CHECKOUT_SESSION_ID}`,
    cancel_url: `${PAGINA}#precio`,
    locale: "es-419",
    allow_promotion_codes: "true",
    metadata: meta,
  };
  if (rebaja) {                                            // (Stripe no deja las dos cosas: cupon puesto y campo para cupones)
    delete comun.allow_promotion_codes;
    comun.discounts = [{ coupon: rebaja.cupon }];
    comun.expires_at = Math.floor(Date.now() / 1000) + 31 * 60;       // el precio se le guarda media hora (lo minimo de Stripe)
  }
  if (b.correo && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.correo)) comun.customer_email = b.correo;   // (entro con Google)
  let datos;
  if (auto) {
    datos = { ...comun, mode: "subscription", line_items: [{ price: p.precio, quantity: 1 }], subscription_data: { metadata: meta } };
  } else {
    datos = {
      ...comun,
      mode: "payment",
      customer_creation: "always",
      line_items: [{ quantity: 1, price_data: { currency: "mxn", product: p.producto, unit_amount: PRECIO[periodo][plan] * 100 } }],
      allowed_payment_method_types: ["card", "oxxo"],     // (desde 2026-09 Stripe ya no acepta payment_method_types)
      payment_method_options: { oxxo: { expires_after_days: 2 } },
      payment_intent_data: { metadata: meta, description: `${nombre} · ${periodo === 3 ? "3 meses" : "1 mes"}` },
    };
  }
  const s = await stripe(env, "POST", "/checkout/sessions", datos);
  return { ok: true, url: s.url, id: s.id };
}

// ---------------------------------------------------------------- leer una sesion pagada (webhook o la pagina)

export const idDe = (x) => (x && typeof x === "object" ? x.id : x) || "";

export function finDePeriodo(sub) {
  const item = sub && sub.items && sub.items.data && sub.items.data[0];
  return (item && item.current_period_end) || (sub && sub.current_period_end) || 0;
}

// lo que se manda al cuaderno para apuntar (o activar) la venta
export async function datosDeSesion(env, id, { hoy, fechaDe, venceDe }) {
  const s = await stripe(env, "GET", `/checkout/sessions/${encodeURIComponent(id)}`,
                         { expand: ["payment_intent.payment_method", "subscription.default_payment_method"] });
  if (s.status !== "complete") return null;
  const meta = s.metadata || {};
  const pi = typeof s.payment_intent === "object" ? s.payment_intent : null;
  const sub = typeof s.subscription === "object" ? s.subscription : null;
  const plan = NOMBRES[meta.plan] ? meta.plan : "pro";
  const periodo = Number(meta.periodo) === 3 ? 3 : 1;
  const renovar = parseInt(meta.renovar, 10) || 0;
  const pagado = s.payment_status === "paid" || s.payment_status === "no_payment_required";
  const oxxo = pi && pi.next_action && pi.next_action.oxxo_display_details;
  const tarjeta = (pi && pi.payment_method && pi.payment_method.card) || (sub && sub.default_payment_method && sub.default_payment_method.card);
  let vence = null;
  if (pagado) {
    if (sub && finDePeriodo(sub)) {
      vence = sumarDias(fechaDe(finDePeriodo(sub) * 1000), 1);          // 1 dia de gracia por si el cobro se tarda
    } else {
      const actual = renovar ? await venceDe(renovar) : null;
      vence = sumarMeses(actual && actual >= hoy ? actual : hoy, periodo);
    }
  }
  return {
    sesion: s.id, cliente: idDe(s.customer), sub: idDe(s.subscription), pi: idDe(s.payment_intent),
    correo: String((s.customer_details && s.customer_details.email) || "").toLowerCase(),
    ultimos4: (tarjeta && tarjeta.last4) || "",
    oxxo: (oxxo && String(oxxo.number || "").replace(/\s/g, "")) || "",
    ficha: (oxxo && oxxo.hosted_voucher_url) || "",
    plan, periodo, monto: Math.round(s.amount_total || 0) / 100, ref: String(meta.ref || ""), renovar, pagado, vence, oferta: parseInt(meta.oferta, 10) || 0,
  };
}

// ---------------------------------------------------------------- subir la activacion a licencias.json (GitHub)

function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// lo que el dueno hace desde su panel con una cuenta (pausar, bloquear, liberar compu...)
function accionDueno(lista, c, fila) {
  const n = String(c.num);
  const suyas = Object.entries(lista.codigos).filter(([, x]) => String(x) === n).map(([h]) => h);
  if (fila && !suyas.includes(fila[1])) suyas.push(fila[1]);
  if (c.accion === "pausar" && lista.vencen[n]) {
    lista.pausados = lista.pausados || {}; lista.pausados[n] = lista.vencen[n]; delete lista.vencen[n];
  } else if (c.accion === "reactivar" && c.valor) {
    lista.vencen[n] = c.valor; if (lista.pausados) delete lista.pausados[n];
  } else if (c.accion === "bloquear") {
    lista.bloqueadas = [...new Set([...(lista.bloqueadas || []), ...suyas])];
  } else if (c.accion === "desbloquear") {
    lista.bloqueadas = (lista.bloqueadas || []).filter((h) => !suyas.includes(h));
  } else if (c.accion === "compu" && c.valor) {
    lista.reiniciar_equipos = lista.reiniciar_equipos || {}; lista.reiniciar_equipos[n] = c.valor;
  }
}

export function aplicarCambios(lista, cambios, pool) {
  lista.vencen = lista.vencen || {};
  lista.planes = lista.planes || {};
  lista.codigos = lista.codigos || {};
  for (const c of cambios) {
    const n = String(c.num);
    const fila = pool[n];
    if (fila && !Object.values(lista.codigos).map(String).includes(n)) lista.codigos[fila[1]] = c.num;
    if (c.accion && c.accion !== "fecha" && c.accion !== "plan") { accionDueno(lista, c, fila); continue; }
    if (c.vence) { lista.vencen[n] = c.vence; if (lista.pausados) delete lista.pausados[n]; }
    if (c.plan && NOMBRES[c.plan]) lista.planes[n] = c.plan;
  }
  return lista;
}

export async function subirLista(env, cambios, pool, mensaje) {
  const api = `https://api.github.com/repos/${REPO}/contents/${ARCHIVO}`;
  const h = { authorization: `Bearer ${env.GH_TOKEN_LISTA}`, accept: "application/vnd.github+json",
              "user-agent": "no-limit-servidor", "x-github-api-version": "2022-11-28" };
  const r = await fetch(`${api}?ref=main`, { headers: h });
  if (!r.ok) throw new Error(`github leer ${r.status}`);
  const j = await r.json();
  const crudo = Uint8Array.from(atob(String(j.content || "").replace(/\s/g, "")), (c) => c.charCodeAt(0));
  const lista = aplicarCambios(JSON.parse(new TextDecoder().decode(crudo)), cambios, pool);
  const texto = JSON.stringify(lista, null, 1) + "\n";
  const w = await fetch(api, {
    method: "PUT", headers: { ...h, "content-type": "application/json" },
    body: JSON.stringify({ message: mensaje, content: base64(enc(texto)), sha: j.sha, branch: "main",
                           committer: { name: "NO LIMIT (pagos)", email: "noreply@github.com" } }),
  });
  if (!w.ok) throw new Error(`github escribir ${w.status}`);
  return true;
}
