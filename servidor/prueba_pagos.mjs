// Pruebas de los pagos con Stripe, sin Stripe ni GitHub de verdad:
//   NL_MAESTRA=prueba-maestra NL_POOL_N=30 python servidor/generar_pool.py && node --experimental-sqlite servidor/prueba_pagos.mjs
import { DatabaseSync } from "node:sqlite";
import worker, { Cuentas, normalizar, olvidarOferta, rapida } from "./worker.js";
import { POOL } from "./pool.js";
import { codigoDe, cuponDe, olvidarCatalogo, sumarMeses } from "./pagos.js";

let reloj = Date.parse("2026-12-07T20:00:00Z");          // 14:00 en Mexico
Date.now = () => reloj;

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

let alarma = null;
const MAESTRA = "prueba-maestra";
const SECRETO = "whsec_prueba123";
const envDO = { GH_TOKEN_LISTA: "ghp_prueba" };
const cuaderno = new Cuentas({ storage: { sql: sqlFalso(), setAlarm: (t) => { alarma = t; } } }, envDO);
const ctx = { waitUntil: () => {} };
const env = {
  LISTA_URL: "https://lista.prueba/licencias.json",
  STRIPE_SECRET_KEY: "sk_test_prueba",
  STRIPE_WEBHOOK_SECRET: SECRETO,
  NL_MAESTRA: MAESTRA,
  GH_TOKEN_LISTA: "ghp_prueba",
  CUENTAS: { idFromName: () => "todas", get: () => ({ fetch: (u, i) => cuaderno.fetch(new Request(u, i)) }) },
};

// ---------------------------------------------------------------- Stripe y GitHub de mentiras
let lista = { vencen: { 13: "2027-01-06" }, planes: { 13: "exclusive" }, codigos: {}, bloqueadas: [], duenos: [] };
let shaGit = "sha1";
const commits = [];
const sesiones = {};
const subs = {};
const creadas = [];
const borradas = [];
const cupones = {};
let sinCupones = false;
let ultimaSesion = 0;
const precio = (id, prod, nombre, monto) => ({ id, currency: "mxn", unit_amount: monto * 100, recurring: { interval: "month", interval_count: 1 },
                                               product: { id: prod, name: nombre, active: true, default_price: id } });
const PRECIOS = [precio("price_b", "prod_b", "NO LIMIT Básico", 159), precio("price_p", "prod_p", "NO LIMIT Pro", 319),
                 precio("price_e", "prod_e", "NO LIMIT EXCLUSIVE", 529), precio("price_m", "prod_m", "NO LIMIT Premium", 949),
                 { id: "price_viejo", currency: "mxn", unit_amount: 49900, recurring: { interval: "month" },
                   product: { id: "prod_e", name: "NO LIMIT EXCLUSIVE", active: true, default_price: "price_e" } }];

const respuesta = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  const metodo = init.method || "GET";
  if (url.startsWith("https://lista.prueba/")) return respuesta(lista);
  if (url.startsWith("https://api.github.com/")) {
    if (init.headers.authorization !== "Bearer ghp_prueba") return respuesta({}, 401);
    if (metodo === "GET") return respuesta({ sha: shaGit, content: Buffer.from(JSON.stringify(lista, null, 1) + "\n").toString("base64").replace(/(.{60})/g, "$1\n") });
    const b = JSON.parse(init.body);
    if (b.sha !== shaGit) return respuesta({}, 409);
    commits.push(b);
    lista = JSON.parse(Buffer.from(b.content, "base64").toString("utf8"));
    shaGit = "sha" + (commits.length + 1);
    return respuesta({ ok: true });
  }
  if (url.startsWith("https://api.stripe.com/v1/")) {
    if (init.headers.authorization !== "Bearer sk_test_prueba") return respuesta({ error: { message: "clave" } }, 401);
    const ruta = url.slice("https://api.stripe.com/v1".length).split("?")[0];
    if (ruta === "/prices") return respuesta({ data: PRECIOS });
    if (ruta === "/checkout/sessions" && metodo === "POST") {
      const p = Object.fromEntries(new URLSearchParams(String(init.body)));
      const id = `cs_test_a${String(++ultimaSesion).padStart(10, "0")}`;
      creadas.push(p);
      sesiones[id] = { id, status: "open", payment_status: "unpaid", metadata: {} };
      for (const [k, v] of Object.entries(p)) { const m = k.match(/^metadata\[(\w+)\]$/); if (m) sesiones[id].metadata[m[1]] = v; }
      return respuesta({ id, url: `https://checkout.stripe.com/c/pay/${id}` });
    }
    if (ruta === "/coupons" && metodo === "POST") {
      if (sinCupones) return respuesta({ error: { message: "The provided key does not have the required permissions for this endpoint" } }, 403);
      const c = Object.fromEntries(new URLSearchParams(String(init.body)));
      c.id = c.id || "cupon_" + Object.keys(cupones).length;
      cupones[c.id] = { id: c.id, percent_off: Number(c.percent_off), duration: c.duration, valid: true, name: c.name };
      return respuesta(cupones[c.id]);
    }
    const cu = ruta.match(/^\/coupons\/(.+)$/);
    if (cu) return cupones[cu[1]] ? respuesta(cupones[cu[1]]) : respuesta({ error: { message: "No such coupon" } }, 404);
    let m = ruta.match(/^\/checkout\/sessions\/(.+)$/);
    if (m) return sesiones[m[1]] ? respuesta(sesiones[m[1]]) : respuesta({ error: { message: "no" } }, 404);
    m = ruta.match(/^\/subscriptions\/(.+)$/);
    if (m && metodo === "DELETE") { borradas.push(m[1]); return respuesta({ id: m[1], status: "canceled" }); }
    if (m) return respuesta(subs[m[1]]);
    m = ruta.match(/^\/charges\/(.+)$/);
    if (m) return respuesta({ id: m[1], customer: "cus_disputa", payment_intent: "pi_disputa" });
  }
  throw new Error("fetch inesperado " + url);
};

// ---------------------------------------------------------------- utilidades
let fallas = 0;
function ver(nombre, cond, extra = "") {
  console.log(`${cond ? "ok   " : "FALLA"} ${nombre}${cond ? "" : "  " + extra}`);
  if (!cond) fallas++;
}
async function pedir(ruta, { metodo = "GET", cuerpo, h = {} } = {}) {
  const r = await worker.fetch(new Request(`https://srv${ruta}`, { method: metodo, headers: { "content-type": "application/json", ...h },
                                                                    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }), env, ctx);
  const t = await r.text();
  let j = null;
  try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, t, h: r.headers };
}
async function firmar(payload, secreto = SECRETO, t = Math.floor(Date.now() / 1000)) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = Buffer.from(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${payload}`))).toString("hex");
  return `t=${t},v1=${s}`;
}
let nEvento = 0;
async function aviso(tipo, objeto, { secreto, id } = {}) {
  const payload = JSON.stringify({ id: id || `evt_${++nEvento}`, type: tipo, data: { object: objeto } });
  const r = await worker.fetch(new Request("https://srv/stripe/webhook", { method: "POST", body: payload,
                                                                         headers: { "stripe-signature": await firmar(payload, secreto) } }), env, ctx);
  return { status: r.status, j: await r.json() };
}
async function subir() {          // lo que hace la alarma del Durable Object
  alarma = null;
  await cuaderno.alarm();
}

// ---------------------------------------------------------------- el codigo sale igual en Python y en JS
const c1001 = await codigoDe(MAESTRA, 1001);
ver("codigo con forma NL-XXXX-XXXX-XXXX", /^NL-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/.test(c1001), c1001);
ver("el codigo de JS es el mismo que armo Python (pool.js)", (await rapida(normalizar(c1001))) === POOL["1001"][0]);
ver("cada numero da otro codigo", c1001 !== (await codigoDe(MAESTRA, 1002)));

// ---------------------------------------------------------------- crear el pago
let r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "exclusive", periodo: 1, auto: true, ref: "andre-qro" } });
ver("crear pago automatico regresa la URL de Stripe", r.status === 200 && r.j.url.startsWith("https://checkout.stripe.com/"), r.t);
let p = creadas.at(-1);
ver("suscripcion con el precio mensual del EXCLUSIVE (529)", p.mode === "subscription" && p["line_items[0][price]"] === "price_e", JSON.stringify(p));
ver("el codigo de referido va en metadata (limpio)", p["metadata[ref]"] === "ANDRE-QRO" && p["subscription_data[metadata][ref]"] === "ANDRE-QRO");
ver("regresa a la pagina con el id de la sesion", p.success_url === "https://santiagoliftss-svj.github.io/NOT-LIMIT/?pago={CHECKOUT_SESSION_ID}");
const sAuto = r.j.id;

r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "pro", periodo: 3 } });
p = creadas.at(-1);
ver("3 meses: pago unico de 829 con tarjeta u OXXO", p.mode === "payment" && p["line_items[0][price_data][unit_amount]"] === "82900"
    && p["allowed_payment_method_types[0]"] === "card" && p["allowed_payment_method_types[1]"] === "oxxo", JSON.stringify(p));
const sOxxo = r.j.id;

r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "nada" } });
ver("plan que no existe -> 400", r.status === 400);
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "pro", renovar: "NL-XXXX-XXXX-XXXX" } });
ver("renovar un codigo que no existe -> 400", r.status === 400 && /no existe/.test(r.j.mensaje));
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "basico", periodo: 1, auto: false, renovar: c1001 } });
ver("renovar un codigo de Stripe se puede (aunque no este activo)", r.status === 200 && creadas.at(-1)["metadata[renovar]"] === "1001", r.t);
const sRenovarSinUsar = r.j.id;
r = await worker.fetch(new Request("https://srv/pago/crear", { method: "OPTIONS" }), env, ctx);
ver("CORS para la pagina", r.status === 204 && r.headers.get("access-control-allow-origin") === "*");

// ---------------------------------------------------------------- pagar con tarjeta (suscripcion)
r = await pedir(`/pago/codigo?s=${sAuto}`);
ver("antes de pagar: procesando", r.status === 200 && r.j.estado === "procesando", r.t);

const finPeriodo = Math.floor(Date.parse("2027-01-07T20:00:00Z") / 1000);
subs.sub_1 = { id: "sub_1", items: { data: [{ current_period_end: finPeriodo, price: { id: "price_e", product: "prod_e" } }] } };
Object.assign(sesiones[sAuto], { status: "complete", payment_status: "paid", customer: "cus_1", amount_total: 52900,
  customer_details: { email: "Cliente@Correo.com" }, payment_intent: null,
  subscription: { id: "sub_1", items: subs.sub_1.items, default_payment_method: { card: { last4: "4242" } } } });

r = await aviso("checkout.session.completed", { id: sAuto }, { secreto: "whsec_otro" });
ver("aviso con firma falsa -> 400", r.status === 400);
r = await aviso("checkout.session.completed", { id: sAuto }, { id: "evt_pago1" });
ver("aviso de pago -> 200", r.status === 200, JSON.stringify(r.j));
ver("se programa subir la lista", alarma !== null);
r = await aviso("checkout.session.completed", { id: sAuto }, { id: "evt_pago1" });
ver("el mismo aviso 2 veces no hace nada", r.j.repetido === true);

r = await pedir(`/pago/codigo?s=${sAuto}`);
ver("pagado: le da su codigo (activando mientras se sube)", r.j.estado === "activando" && r.j.codigo === c1001 && r.j.numero === 1001 && r.j.plan === "exclusive", r.t);
ver("vence 1 dia despues del fin del periodo", r.j.vence === "2027-01-08", r.j.vence);

await subir();
ver("subio a licencias.json", commits.length === 1 && lista.vencen["1001"] === "2027-01-08" && lista.planes["1001"] === "exclusive", JSON.stringify(lista));
ver("y la huella del codigo nuevo (para la app)", lista.codigos[POOL["1001"][1]] === 1001);
ver("sin tocar a los demas", lista.vencen["13"] === "2027-01-06" && lista.planes["13"] === "exclusive");
r = await pedir(`/pago/codigo?s=${sAuto}`);
ver("ya publicado: activo", r.j.estado === "activo", r.t);
{
  const v = cuaderno.sql.exec("SELECT ref, plan, monto FROM ventas WHERE num = 1001 AND renovar = 0").toArray()[0];
  ver("la venta pagada queda guardada con el link de Andre (ANDRE-QRO)", v && v.ref === "ANDRE-QRO" && v.plan === "exclusive" && v.monto === 529, JSON.stringify(v));
}

// el codigo nuevo ya sirve en el servidor
reloj += 61 * 1000;                                    // (el servidor guarda la lista 1 minuto)
r = await worker.fetch(new Request("https://srv/estado", { headers: { "x-nl-codigo": c1001, "x-nl-equipo": "compu" } }), env, ctx);
let j = await r.json();
ver("el codigo vendido entra al servidor (EXCLUSIVE)", r.status === 200 && j.numero === 1001 && j.plan === "exclusive", JSON.stringify(j));

// ---------------------------------------------------------------- OXXO: se paga despues
Object.assign(sesiones[sOxxo], { status: "complete", payment_status: "unpaid", customer: "cus_2", amount_total: 82900,
  customer_details: { email: "oxxo@correo.com" }, subscription: null,
  payment_intent: { id: "pi_2", payment_method: { type: "oxxo" },
                    next_action: { oxxo_display_details: { number: "1234 5678 9012 34", hosted_voucher_url: "https://ficha" } } } });
await aviso("checkout.session.completed", { id: sOxxo });
r = await pedir(`/pago/codigo?s=${sOxxo}`);
ver("OXXO sin pagar: codigo reservado y su ficha", r.j.estado === "esperando_pago" && r.j.numero === 1002 && r.j.ficha === "https://ficha", r.t);
const commitsAntes = commits.length;
await subir();
ver("sin pagar no se activa nada", commits.length === commitsAntes && !lista.vencen["1002"]);
sesiones[sOxxo].payment_status = "paid";
await aviso("checkout.session.async_payment_succeeded", { id: sOxxo });
r = await pedir(`/pago/codigo?s=${sOxxo}`);
ver("OXXO pagado: activo por 3 meses", r.j.estado === "activando" && r.j.vence === sumarMeses("2026-12-07", 3), r.t);
await subir();
ver("3 meses del Pro en la lista", lista.vencen["1002"] === "2027-03-07" && lista.planes["1002"] === "pro");

// si el aviso no llega, la pagina igual lo saca preguntandole a Stripe
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "basico", periodo: 1, auto: false } });
const sSinAviso = r.j.id;
Object.assign(sesiones[sSinAviso], { status: "complete", payment_status: "paid", customer: "cus_3", amount_total: 15900,
  customer_details: { email: "sinaviso@correo.com" }, subscription: null,
  payment_intent: { id: "pi_3", payment_method: { card: { last4: "1111" } } } });
r = await pedir(`/pago/codigo?s=${sSinAviso}`);
ver("sin aviso de Stripe: la pagina igual saca su codigo", r.j.estado === "activando" && r.j.numero === 1003 && r.j.vence === "2027-01-07", r.t);

// ---------------------------------------------------------------- renovar un codigo que ya tenia (el 13)
const c13prueba = "NL-TEST-TRCE-0013";
env.HUELLAS_PRUEBA = JSON.stringify({ [await rapida(normalizar(c13prueba))]: [13, "huella13"] });
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "exclusive", periodo: 3, renovar: c13prueba } });
const sRenovar = r.j.id;
ver("renovar el 13", r.status === 200 && creadas.at(-1)["metadata[renovar]"] === "13", r.t);
Object.assign(sesiones[sRenovar], { status: "complete", payment_status: "paid", customer: "cus_13", amount_total: 142900,
  customer_details: { email: "trece@correo.com" }, subscription: null, payment_intent: { id: "pi_13", payment_method: { card: { last4: "1313" } } } });
await aviso("checkout.session.completed", { id: sRenovar });
r = await pedir(`/pago/codigo?s=${sRenovar}`);
ver("renovacion: suma 3 meses a lo que ya tenia (6 ene -> 6 abr) y no da codigo nuevo",
    r.j.renovado === true && r.j.codigo === null && r.j.numero === 13 && r.j.vence === "2027-04-06", r.t);
await subir();
ver("el 13 queda hasta el 6 de abril", lista.vencen["13"] === "2027-04-06");

// ---------------------------------------------------------------- cobro de cada mes (suscripcion)
subs.sub_1.items.data[0].current_period_end = Math.floor(Date.parse("2027-02-07T20:00:00Z") / 1000);
subs.sub_1.items.data[0].price = { id: "price_m", product: "prod_m" };
await aviso("invoice.paid", { billing_reason: "subscription_create", parent: { subscription_details: { subscription: "sub_1" } } });
ver("la 1a factura no cambia nada (ya la vio checkout)", lista.vencen["1001"] === "2027-01-08");
await aviso("invoice.paid", { billing_reason: "subscription_cycle", parent: { subscription_details: { subscription: "sub_1" } } });
await subir();
ver("cobro del mes: se extiende y cambia a Premium", lista.vencen["1001"] === "2027-02-08" && lista.planes["1001"] === "premium", JSON.stringify(lista.vencen));

// ---------------------------------------------------------------- recuperar codigo
r = await pedir("/pago/recuperar", { metodo: "POST", cuerpo: { correo: "cliente@correo.com", dato: "4242" } });
ver("recuperar con correo + ultimos 4", r.status === 200 && r.j.codigos[0].codigo === c1001, r.t);
r = await pedir("/pago/recuperar", { metodo: "POST", cuerpo: { correo: "OXXO@correo.com ", dato: "1234 5678 9012 34" } });
ver("recuperar con la referencia de OXXO", r.status === 200 && r.j.codigos[0].codigo === (await codigoDe(MAESTRA, 1002)), r.t);
r = await pedir("/pago/recuperar", { metodo: "POST", cuerpo: { correo: "cliente@correo.com", dato: "9999" } });
ver("datos que no cuadran -> 404", r.status === 404);
r = await pedir("/pago/recuperar", { metodo: "POST", cuerpo: { correo: "trece@correo.com", dato: "1313" } });
ver("una renovacion no regresa codigos (no lo sabemos)", r.status === 404);
for (let i = 0; i < 4; i++) r = await pedir("/pago/recuperar", { metodo: "POST", cuerpo: { correo: "x@x.com", dato: "0000" } });
ver("muchos intentos -> 429", r.status === 429, r.t);

// ---------------------------------------------------------------- reembolso y contracargo
await aviso("charge.refunded", { refunded: false, customer: "cus_3", payment_intent: "pi_3" });
ver("reembolso parcial no apaga", lista.vencen["1003"] === undefined || lista.vencen["1003"] >= "2026-12-07");
await subir();
await aviso("charge.refunded", { refunded: true, customer: "cus_3", payment_intent: "pi_3" });
await subir();
ver("reembolso completo: el codigo vence ayer", lista.vencen["1003"] === "2026-12-06", JSON.stringify(lista.vencen));
r = await pedir(`/pago/codigo?s=${sSinAviso}`);
ver("y la pagina lo dice", r.j.estado === "reembolsado", r.t);
Object.assign(sesiones[sAuto], { customer: "cus_disputa" });
cuaderno.sql.exec("UPDATE ventas SET cliente = 'cus_disputa' WHERE num = 1001");
await aviso("charge.dispute.created", { charge: "ch_1" });
await subir();
ver("contracargo: apaga el codigo y cancela la suscripcion", lista.vencen["1001"] === "2026-12-06" && borradas.includes("sub_1"), JSON.stringify(borradas));
await aviso("invoice.paid", { billing_reason: "subscription_cycle", parent: { subscription_details: { subscription: "sub_1" } } });
await subir();
ver("despues del contracargo ya no se reactiva", lista.vencen["1001"] === "2026-12-06");

// ---------------------------------------------------------------- GitHub caido: se reintenta
const antes = envDO.GH_TOKEN_LISTA;
envDO.GH_TOKEN_LISTA = "malo";
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "pro", periodo: 1, auto: false } });
const sReintento = r.j.id;
Object.assign(sesiones[sReintento], { status: "complete", payment_status: "paid", customer: "cus_5", amount_total: 31900,
  customer_details: { email: "r@r.com" }, subscription: null, payment_intent: { id: "pi_5", payment_method: { card: { last4: "5555" } } } });
await aviso("checkout.session.completed", { id: sReintento });
await subir();
ver("si GitHub falla, se vuelve a intentar en un minuto", alarma && alarma - Date.now() >= 59000 && !lista.vencen["1004"]);
envDO.GH_TOKEN_LISTA = antes;
await subir();
ver("y a la siguiente sube", lista.vencen["1004"] === "2027-01-07");

// ---------------------------------------------------------------- oferta relampago
const pan = async (accion, b = {}) => (await cuaderno.fetch(new Request("https://do/pan/" + accion, { method: "POST", body: JSON.stringify(b) }))).json();
r = await pedir("/oferta");
ver("sin oferta: la pagina recibe null (con CORS)", r.status === 200 && r.j.oferta === null && r.h.get("access-control-allow-origin") === "*", r.t);
sinCupones = true;
let sinPermiso = ""; try { await cuponDe(env, 12); } catch (e) { sinPermiso = e.message; }
ver("si Stripe no deja crear cupones, truena (y el panel no la prende)", /stripe 403/.test(sinPermiso), sinPermiso);
sinCupones = false;
const cup = await cuponDe(env, 9.45);
ver("crea el cupon de 9.45% solo para el primer cobro", cup === "NL-OFERTA-9_45" && cupones[cup].percent_off === 9.45 && cupones[cup].duration === "once", JSON.stringify(cupones));
await cuponDe(env, 9.45);
ver("si ya existe usa el mismo", Object.keys(cupones).length === 1);
await pan("oferta_nueva", { pct: 9.45, minutos: 10, cupon: cup, quien: "dueno" });
r = await pedir("/oferta");
ver("(recien preguntado: la respuesta se guarda 5 s)", r.j.oferta === null);
reloj += 6000;
r = await pedir("/oferta");
const oferta = r.j.oferta;
ver("oferta prendida: porcentaje, fin y planes (con EXCLUSIVE)", oferta && oferta.pct === 9.45 && oferta.fin - oferta.inicio === 600000 && ["basico", "pro", "exclusive", "premium"].every((k) => oferta.planes.includes(k)) && !("cupon" in oferta), r.t);
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "pro", periodo: 1, auto: true, oferta: oferta.id } });
p = creadas.at(-1);
const sOferta = r.j.id;
ver("suscripcion con el cupon puesto (y sin campo de cupones)", r.status === 200 && p["discounts[0][coupon]"] === cup && !("allow_promotion_codes" in p) && p["line_items[0][price]"] === "price_p", JSON.stringify(p));
ver("se le guarda el precio 31 min y queda apuntada la oferta", Number(p.expires_at) === Math.floor(reloj / 1000) + 31 * 60 && p["metadata[oferta]"] === String(oferta.id));
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "premium", periodo: 3 } });
ver("pago unico de 3 meses: tambien, aunque la pagina no lo pida", creadas.at(-1)["discounts[0][coupon]"] === cup && creadas.at(-1)["line_items[0][price_data][unit_amount]"] === "252900");
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "exclusive", periodo: 1 } });
ver("EXCLUSIVE tambien recibe el cupon (sin campo de cupones)", r.status === 200 && creadas.at(-1)["discounts[0][coupon]"] === cup && !("allow_promotion_codes" in creadas.at(-1)) && creadas.at(-1)["line_items[0][price]"] === "price_e", JSON.stringify(creadas.at(-1)));
subs.sub_of = { id: "sub_of", items: { data: [{ current_period_end: Math.floor(reloj / 1000) + 31 * 86400, price: { id: "price_p", product: "prod_p" } }] } };
Object.assign(sesiones[sOferta], { status: "complete", payment_status: "paid", customer: "cus_of", amount_total: 28885, customer_details: { email: "oferta@correo.com" }, payment_intent: null,
  subscription: { id: "sub_of", items: subs.sub_of.items, default_payment_method: { card: { last4: "9045" } } } });
await aviso("checkout.session.completed", { id: sOferta });
r = await pan("ofertas");
ver("la venta cuenta para la oferta con lo que de verdad pago", r.ofertas[0].ventas === 1 && r.ofertas[0].monto === 288.85, JSON.stringify(r));
reloj = oferta.fin + 10000;
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "pro", periodo: 1, oferta: oferta.id } });
ver("picarle en el ultimo segundo todavia alcanza (15 s de gracia)", r.status === 200 && creadas.at(-1)["discounts[0][coupon]"] === cup);
reloj = oferta.fin + 20000;
const cuantas = creadas.length;
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "pro", periodo: 1, oferta: oferta.id } });
ver("si ya se acabo avisa y no cobra el precio completo a escondidas", r.status === 409 && r.j.terminada === true && creadas.length === cuantas, r.t);
r = await pedir("/pago/crear", { metodo: "POST", cuerpo: { plan: "pro", periodo: 1 } });
ver("y despues se paga normal", r.status === 200 && !("discounts[0][coupon]" in creadas.at(-1)) && creadas.at(-1)["metadata[oferta]"] === undefined);
r = await pedir("/oferta");
ver("terminada: la pagina ya no la ve", r.j.oferta === null);
await pan("oferta_nueva", { pct: 10, minutos: 5, cupon: "x" }); await pan("oferta_nueva", { pct: 20, minutos: 5, cupon: "y" });
olvidarOferta();
r = await pedir("/oferta");
ver("solo corre una a la vez (la ultima)", r.j.oferta.pct === 20);
await pan("oferta_fin"); olvidarOferta();
r = await pedir("/oferta");
ver("apagarla la quita", r.j.oferta === null);

// ---------------------------------------------------------------- la lista queda con el mismo formato
const texto = Buffer.from(commits.at(-1).content, "base64").toString("utf8");
ver("formato JSON con 1 espacio y salto al final", texto === JSON.stringify(JSON.parse(texto), null, 1) + "\n");

// ---------------------------------------------------------------- sin claves: apagado
olvidarCatalogo();
r = await worker.fetch(new Request("https://srv/pago/crear", { method: "POST", body: "{}" }), { ...env, STRIPE_SECRET_KEY: "" }, ctx);
ver("sin claves de Stripe: 503 con mensaje", r.status === 503);
r = await worker.fetch(new Request("https://srv/salud"), env, ctx);
j = await r.json();
ver("salud dice si los pagos estan listos", j.pagos.stripe === true && j.pagos.codigos === 30, JSON.stringify(j));
ver("salud se puede leer desde la pagina (CORS)", r.headers.get("access-control-allow-origin") === "*");

// ---------------------------------------------------------------- renovar a mano sin el link: sigue siendo de Andre
Object.assign(sesiones[sRenovarSinUsar], { status: "complete", payment_status: "paid", customer: "cus_r", amount_total: 15900,
  customer_details: { email: "cliente@gmail.com" }, subscription: null,
  payment_intent: { id: "pi_r", payment_method: { type: "card", card: { last4: "4242" } } } });
r = await aviso("checkout.session.completed", { id: sRenovarSinUsar }, { id: "evt_renovar_ref" });
{
  const v = cuaderno.sql.exec("SELECT ref FROM ventas WHERE sesion = ?", sRenovarSinUsar).toArray()[0];
  ver("la renovacion hecha sin el link hereda la referencia de Andre", v && v.ref === "ANDRE-QRO", JSON.stringify(v) + " " + JSON.stringify(r.j));
}
console.log(fallas ? `${fallas} fallas` : "0 fallas");
process.exit(fallas ? 1 : 0);
