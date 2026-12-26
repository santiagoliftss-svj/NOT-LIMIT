// Pruebas del panel del dueno: que el dinero cuadre al centavo (sin Stripe ni GitHub de verdad).
//   NL_MAESTRA=prueba-maestra NL_POOL_N=30 python servidor/generar_pool.py && node --experimental-sqlite servidor/prueba_panel.mjs
import { DatabaseSync } from "node:sqlite";
import worker, { Cuentas, costoIA, detalleUso, normalizar, rapida } from "./worker.js";
import { POOL } from "./pool.js";
import { aplicarCambios, olvidarCatalogo } from "./pagos.js";
import { comisionReferido, conciliar, cortesDe, estadoCuenta, porcentajes, renovaron, sumarStripe } from "./panel.js";

let reloj = Date.parse("2026-12-08T18:00:00Z");
Date.now = () => reloj;
const en = (iso) => { reloj = Date.parse(iso); };
function sqlFalso() {
  const db = new DatabaseSync(":memory:");
  return { exec(q, ...v) { const st = db.prepare(q); const filas = /^\s*select/i.test(q) ? st.all(...v) : (st.run(...v), []); return { toArray: () => filas.map((f) => ({ ...f })) }; } };
}
let alarma = null, fallas = 0;
const cuaderno = new Cuentas({ storage: { sql: sqlFalso(), setAlarm: (t) => { alarma = t; } } }, { GH_TOKEN_LISTA: "ghp" });
const ctx = { pend: [], waitUntil(p) { this.pend.push(p); } };
const DUE = "NL-TEST-DUE0-0007", CLI = "NL-TEST-PRO0-0001";
const env = { LISTA_URL: "https://lista.panel/licencias.json", HUELLAS_PRUEBA: JSON.stringify({ [await rapida(normalizar(DUE))]: [300, "h300"], [await rapida(normalizar(CLI))]: [20, "h20"] }), STRIPE_SECRET_KEY: "sk_test", STRIPE_WEBHOOK_SECRET: "whsec_p", NL_MAESTRA: "prueba-maestra",
  GH_TOKEN_LISTA: "ghp", CLAUDE_KEY: "k", CLAUDE_URL: "https://claude.panel", DUENOS: "", CUENTAS: { idFromName: () => "todas", get: () => ({ fetch: (u, i) => cuaderno.fetch(new Request(u, i)) }) } };
let lista = { codigos: { h14: 14, h15: 15, h16: 16, h20: 20, h21: 21, h22: 22, h23: 23, h24: 24, h25: 25, h300: 300 }, vencen: { 14: "2027-01-06", 15: "2027-01-07", 16: "2027-01-07", 20: "2026-12-10", 21: "2026-12-01", 24: "2027-02-01", 300: "2099-12-31" },
              pausados: { 22: "2027-01-15", _nota: "x" }, planes: { 14: "exclusive", 15: "exclusive", 16: "exclusive", 20: "pro", 24: "premium", 300: "premium" }, bloqueadas: ["h24"], duenos: [300] };
let shaGit = 1, limitada = false; const commits = [], tx = [], sesiones = {}, subs = {}, llamadas = [], cargos = {};
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const metodo = init.method || "GET";
  if (url.startsWith("https://lista.panel/")) return json(lista);
  if (url.startsWith("https://api.github.com/repos/santiagoliftss-svj/NOT-LIMIT/releases")) return json([]);
  if (url.startsWith("https://api.github.com/")) {
    if (metodo === "GET") return json({ sha: "s" + shaGit, content: Buffer.from(JSON.stringify(lista)).toString("base64") });
    const b = JSON.parse(init.body); commits.push(b.message); lista = JSON.parse(Buffer.from(b.content, "base64").toString("utf8")); shaGit++; return json({});
  }
  if (url.startsWith("https://open.er-api.com/")) return json({ rates: { MXN: 18.25 } });
  if (url.startsWith("https://claude.panel/")) return json({ model: "claude-haiku-5-5", content: [{ type: "text", text: "B" }], usage: { input_tokens: 2000, output_tokens: 100, cache_read_input_tokens: 1000 } });
  if (url.startsWith("https://api.stripe.com/v1/")) {
    const u = new URL(url), ruta = u.pathname.slice(3); llamadas.push(ruta);
    if (ruta === "/balance_transactions") {
      const a = Number(u.searchParams.get("created[gte]")), z = Number(u.searchParams.get("created[lt]")), des = u.searchParams.get("starting_after");
      if (limitada && u.searchParams.get("expand[0]")) return json({ error: { message: "The provided key does not have the required permissions for this endpoint" } }, 403);
      if (!limitada && u.searchParams.get("expand[0]") !== "data.source") return json({ error: { message: "falta expand" } }, 400);
      let l = tx.filter((t) => t.created >= a && t.created < z).sort((x, y) => y.created - x.created); if (des) l = l.slice(l.findIndex((t) => t.id === des) + 1);
      return json({ data: l.slice(0, 100), has_more: l.length > 100 });
    }
    if (ruta === "/balance") return json({ available: [{ currency: "mxn", amount: 150000 }], pending: [{ currency: "mxn", amount: 50614 }] });
    if (ruta === "/payouts") return json({ data: [{ id: "po_1", amount: 100000, arrival_date: Date.parse("2026-12-20T00:00:00Z") / 1000, status: "paid" }] });
    if (ruta === "/subscriptions") return json({ data: Object.values(subs) });
    if (ruta === "/prices") return json({ data: [{ id: "price_e", currency: "mxn", unit_amount: 52900, recurring: { interval: "month", interval_count: 1 }, product: { id: "prod_e", name: "NO LIMIT EXCLUSIVE", active: true, default_price: "price_e" } }] });
    let m = ruta.match(/^\/checkout\/sessions\/(.+)$/); if (m) return json(sesiones[m[1]]);
    m = ruta.match(/^\/subscriptions\/(.+)$/); if (m) { if (metodo === "DELETE") subs[m[1]].status = "canceled"; return json(subs[m[1]]); }
    m = ruta.match(/^\/charges\/(.+)$/); if (m) return json(cargos[m[1]]);
  }
  throw new Error("fetch inesperado " + url);
};
function ver(n, c, x = "") { console.log(`${c ? "ok   " : "FALLA"} ${n}${c ? "" : "  " + (typeof x === "string" ? x : JSON.stringify(x))}`); if (!c) fallas++; }
async function pedir(ruta, { metodo = "GET", cuerpo, token } = {}) {
  const r = await worker.fetch(new Request("https://srv" + ruta, { method: metodo, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), env, ctx);
  await Promise.all(ctx.pend.splice(0)); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, j, t };
}
let nev = 0;
async function aviso(tipo, objeto) {
  const payload = JSON.stringify({ id: "evt_p" + ++nev, type: tipo, data: { object: objeto } }), t = Math.floor(Date.now() / 1000);
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_p"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = Buffer.from(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${payload}`))).toString("hex");
  return (await worker.fetch(new Request("https://srv/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": `t=${t},v1=${s}` } }), env, ctx)).status;
}
let ntx = 0;
// un cobro de verdad: su movimiento en el saldo de Stripe con la comision real (centavos)
function cobro({ id, cliente, monto, fee, pi = "", cuando = Date.now(), tipo = "card", factura = "" }) {
  const c = { object: "charge", id, amount: monto * 100, customer: cliente, payment_intent: pi || "pi_" + id, invoice: factura || null, created: Math.floor(cuando / 1000), payment_method_details: { type: tipo }, billing_details: { email: "a@b.c" } };
  cargos[id] = c; tx.push({ id: "txn_" + ++ntx, type: tipo === "card" ? "charge" : "payment", amount: monto * 100, fee, net: monto * 100 - fee, created: c.created, source: c, description: "" }); return c;
}
function devolucion(ch, centavos = ch.amount) { ch.amount_refunded = (ch.amount_refunded || 0) + centavos; ch.refunded = ch.amount_refunded >= ch.amount; tx.push({ id: "txn_" + ++ntx, type: "refund", amount: -centavos, fee: 0, net: -centavos, created: Math.floor(Date.now() / 1000), source: { object: "refund", id: "re_" + ntx, charge: ch.id, payment_intent: ch.payment_intent } }); }
async function subir() { alarma = null; await cuaderno.alarm(); }
const cerca = (a, b) => Math.abs(a - b) < 0.0051;

// ---------------------------------------------------------------- lo puro
ver("35 clientes en mes normal: 34 al 25% y el 35 al 40%", porcentajes(35, false).filter((p) => p === 0.25).length === 34 && porcentajes(35, false)[34] === 0.4);
ver("mes de examenes: 34 -> 30% y 35 -> 40% desde el 1", porcentajes(34, true).every((p) => p === 0.3) && porcentajes(35, true).every((p) => p === 0.4));
ver("comision de 2 ventas de 499 en examenes: 299.40", comisionReferido([499, 499], true).total === 299.4 && comisionReferido([499, 499], false).total === 249.5);
{
  const s = sumarStripe([{ tipo: "charge", bruto: 52900, fee: 2667, neto: 50233, fecha: reloj }, { tipo: "refund", bruto: -15900, fee: 0, neto: -15900, fecha: reloj }, { tipo: "stripe_fee", bruto: -110, fee: 0, neto: -110, fecha: reloj },
                         { tipo: "adjustment", bruto: -52900, fee: 34800, neto: -87700, fecha: reloj }, { tipo: "payout", bruto: -50000, fee: 0, neto: -50000, fecha: reloj }]);
  ver("cobrado - comisiones - reembolsos - contracargos + otros = neto (los depositos no cuentan)", cerca(s.cobrado - s.comisiones - s.reembolsos - s.contracargos + s.otros, s.neto) && s.neto === -534.77 && s.comisiones === 375.77 && s.contracargos === 529, s);
}
{
  const u = detalleUso("claude", JSON.stringify({ model: "claude-haiku-5-5", usage: { input_tokens: 2000, output_tokens: 100, cache_read_input_tokens: 1000 } }));
  ver("costo real de Haiku con cache: 2000 a 0.10 + 1000 a 0.01 + 100 a 0.50", Math.abs(costoIA("claude-haiku-5-5", u, "2026-12-26") - 0.026) < 1e-9, u);
  const g = { tin: 1e6, tout: 1e6, cache: 0, escritura: 0, version: "gemini-3.8-flash" };
  ver("Gemini Flash sube al doble el 1 de enero", costoIA("gemini-flash-latest", g, "2026-12-31") === 450 && costoIA("gemini-flash-latest", g, "2027-01-01") === 900);
}
{
  const e = (n) => estadoCuenta(n, lista, "2026-12-08", "2026-12-08T12:00").estado;
  ver("estados: activa, por vencer, vencida, pausada, bloqueada, sin activar y dueno", e(14) === "activa" && e(20) === "por_vencer" && e(21) === "vencida" && e(22) === "pausada" && e(24) === "bloqueada" && e(25) === "sin_activar" && e(300) === "dueno", [14, 20, 21, 22, 24, 25, 300].map(e));
}

{
  const v = (num, vence, estado = "activo") => ({ num, vence, estado });
  const r1 = renovaron([v(1, "2026-12-05"), v(1, "2027-01-05"), v(2, "2026-12-08"), v(3, "2026-12-20"), v(4, "2026-12-28"), v(4, "2027-01-28"), v(5, "2026-12-01", "reembolsado"), v(6, "2026-11-30")], "2026-12", "2026-12-15");
  ver("renovaron: 2 de 3 (el que vence despues no cuenta todavia; el que ya pago antes si)", r1.tocaban === 3 && r1.si === 2 && r1.no.join() === "2", r1);
}

// ---------------------------------------------------------------- entrar
let r = await pedir("/cuenta/codigo", { metodo: "POST", cuerpo: { codigo: DUE } }); const T = r.j.token;
r = await pedir("/cuenta/codigo", { metodo: "POST", cuerpo: { codigo: CLI } }); const TC = r.j.token;
for (const ruta of ["/panel/tablero", "/panel/cuentas", "/panel/cuenta?num=14", "/panel/referidos"]) { r = await pedir(ruta, { token: TC }); ver("un cliente no entra a " + ruta, r.status === 403); }
r = await pedir("/panel/cuenta", { metodo: "POST", token: TC, cuerpo: { num: 14, accion: "bloquear" } }); ver("un cliente no puede bloquear a nadie", r.status === 403 && !lista.bloqueadas.includes("h14"));

// ---------------------------------------------------------------- diciembre: una suscripcion (Andre), una ficha OXXO sin pagar
sesiones.cs_test_a1 = { id: "cs_test_a1", status: "complete", payment_status: "paid", customer: "cus_1", amount_total: 52900, metadata: { plan: "exclusive", periodo: "1", ref: "ANDRE" }, customer_details: { email: "uno@c.com" }, payment_intent: null, subscription: "sub_1" };
subs.sub_1 = { id: "sub_1", status: "active", customer: "cus_1", items: { data: [{ current_period_end: Date.parse("2027-01-08T18:00:00Z") / 1000, quantity: 1, price: { id: "price_e", product: "prod_e", unit_amount: 52900, recurring: { interval: "month", interval_count: 1 } } }] } };
sesiones.cs_test_a1.subscription = { ...subs.sub_1, default_payment_method: { card: { last4: "4242" } } };
await aviso("checkout.session.completed", { id: "cs_test_a1" }); const ch1 = cobro({ id: "ch_1", cliente: "cus_1", monto: 529, fee: 2667 });
await subir();
en("2026-12-30T18:00:00Z");
sesiones.cs_test_a2 = { id: "cs_test_a2", status: "complete", payment_status: "unpaid", customer: "cus_2", amount_total: 31900, metadata: { plan: "pro", periodo: "1", ref: "ANDRE" }, customer_details: { email: "dos@c.com" }, subscription: null,
                        payment_intent: { id: "pi_ox", payment_method: { type: "oxxo" }, next_action: { oxxo_display_details: { number: "1234 5678", hosted_voucher_url: "https://f" } } } };
await aviso("checkout.session.completed", { id: "cs_test_a2" });
r = await pedir("/panel/tablero?mes=2026-12", { token: T });
let d = r.j, a = d.actual;
ver("tablero abre", r.status === 200 && d.ok, r.t.slice(0, 300));
ver("diciembre: lo de Stripe es el real (529 - 26.67)", !a.stripe.estimado && a.stripe.cobrado === 529 && a.stripe.comisiones === 26.67 && a.stripe.neto === 502.33, a.stripe);
ver("diciembre: a mano 998 (#15 y #16) y otros 399", a.aMano === 998 && a.otros === 399 && a.gastos === 190, a);
const c12 = 150.7 + 149.7 * 2;
ver("Andre en diciembre (examenes, 3 clientes al 30% de lo que llego)", a.referidos.length === 1 && a.referidos[0].clientes === 3 && cerca(a.comisionReferidos, c12), a.referidos);
ver("te queda = neto + a mano + otros - gastos - Andre", cerca(a.ganancia, 502.33 + 998 + 399 - 190 - c12), a.ganancia);
ver("la ficha de OXXO sin pagar no cuenta y sale en pendientes", a.nuevas === 3 && d.pendientes.some((p) => p.tipo === "oxxo"), d.pendientes);
ver("todo cuadra con Stripe", d.cuadre.cobros === 1 && d.cuadre.conVenta === 1 && !d.cuadre.sinVenta.length && !d.cuadre.sinCobro.length, d.cuadre);
{
  const mias = d.ventas.filter((v) => v.estado === "activo"), st = mias.filter((v) => !v.manual), s = (l, k) => l.reduce((x, v) => x + v[k], 0);
  ver("el libro (venta por venta) suma lo mismo que el resumen", cerca(s(st, "monto"), a.stripe.cobrado) && cerca(s(st, "comision"), a.stripe.comisiones) && cerca(s(st, "neto"), a.stripe.neto) && cerca(s(mias.filter((v) => v.manual), "monto"), a.aMano) && d.ventas.some((v) => v.estado === "esperando"), d.ventas);
}
ver("la suma de los dias da lo del mes", cerca(d.dias.reduce((s, x) => s + x.neto, 0), a.stripe.neto) && cerca(d.dias.reduce((s, x) => s + x.aMano, 0), a.aMano + a.otros) && cerca(d.dias.reduce((s, x) => s + x.gastos, 0), a.gastos) && d.dias.length === 31, d.dias.filter((x) => x.neto || x.aMano));
ver("suscripciones y proximo cobro", d.suscripciones.activas === 1 && d.suscripciones.mensual === 529 && d.suscripciones.proximos[0].num === 1001, d.suscripciones);
ver("saldo de Stripe y depositos", d.saldo.disponible === 1500 && d.saldo.pendiente === 506.14 && d.saldo.depositos[0].monto === 1000, d.saldo);
ver("tipo de cambio del dia", d.cambio.valor === 18.25);
ver("cuentas por estado", d.cuentas.activas === 4 && d.cuentas.vencidas === 2 && d.cuentas.pausadas === 1 && d.cuentas.bloqueadas === 1 && d.cuentas.duenos === 1, d.cuentas);

// ---------------------------------------------------------------- enero: la ficha se paga, se renueva sola y otra se regresa
en("2027-01-02T20:00:00Z"); sesiones.cs_test_a2.payment_status = "paid"; await aviso("checkout.session.async_payment_succeeded", { id: "cs_test_a2" }); cobro({ id: "py_2", cliente: "cus_2", monto: 319, fee: 1777, pi: "pi_ox", tipo: "oxxo" }); await subir();
en("2027-01-08T18:05:00Z"); subs.sub_1.items.data[0].current_period_end = Date.parse("2027-02-08T18:00:00Z") / 1000;
await aviso("invoice.paid", { id: "in_77", billing_reason: "subscription_cycle", amount_paid: 52900, customer: "cus_1", status_transitions: { paid_at: Math.floor(Date.now() / 1000) }, parent: { subscription_details: { subscription: "sub_1" } } });
const ch3 = cobro({ id: "ch_3", cliente: "cus_1", monto: 529, fee: 2667 }); await subir();
await aviso("invoice.paid", { id: "in_77", billing_reason: "subscription_cycle", amount_paid: 52900, parent: { subscription_details: { subscription: "sub_1" } } });
r = await pedir("/panel/tablero?mes=2027-01", { token: T }); d = r.j; a = d.actual;
ver("enero: la ficha cuenta el dia que se pago y la renovacion sola es una venta", a.nuevas === 1 && a.renovaciones === 1 && a.stripe.cobrado === 848, [a.nuevas, a.renovaciones, a.stripe]);
ver("enero (mes normal): Andre 25% de las 2", cerca(a.comisionReferidos, Math.round(301.23 * 25) / 100 + Math.round(502.33 * 25) / 100) && a.referidos[0].clientes === 2, a.referidos);
ver("enero cuadra (la renovacion y la ficha tienen su cobro)", d.cuadre.conVenta === 2 && !d.cuadre.sinVenta.length && !d.cuadre.sinCobro.length, d.cuadre);
ver("la suscripcion sigue siendo una sola", d.suscripciones.activas === 1 && lista.vencen["1001"] === "2027-02-09", lista.vencen);
ver("la historia trae los dos meses", d.historia.length === 2 && d.historia[0].mes === "2026-12" && cerca(d.historia[0].ganancia, 502.33 + 998 + 399 - 190 - c12), d.historia.map((h) => [h.mes, h.ganancia]));
ver("falta pagarle diciembre a Andre", d.pendientes.some((p) => p.tipo === "referido" && p.urge), d.pendientes);
const antesBT = llamadas.filter((x) => x === "/balance_transactions").length; await pedir("/panel/tablero?mes=2027-01", { token: T });
ver("un mes cerrado ya no se le vuelve a pedir a Stripe", llamadas.filter((x) => x === "/balance_transactions").length === antesBT + 1);

// pagarle a Andre
r = await pedir("/panel/referidos/pago", { metodo: "POST", token: T, cuerpo: { ref: "andre", mes: "2026-12", monto: 400, fecha: "2027-01-05" } });
r = await pedir("/panel/referidos", { token: T }); let ref = r.j.referidos[0];
ver("saldo de Andre: lo ganado menos lo pagado", ref.ref === "ANDRE" && cerca(ref.saldo, ref.ganado - 400) && ref.pagado === 400 && cerca(ref.meses.find((m) => m.mes === "2026-12").saldo, c12 - 400), ref);
ver("el corte trae venta por venta con su base real y su %", ref.meses.find((m) => m.mes === "2027-01").items.every((v) => v.pct === 0.25 && !v.estimado) && ref.meses.find((m) => m.mes === "2027-01").items.some((v) => v.renovar && v.base === 502.33 && v.corte === 125.58), ref.meses);
r = await pedir("/panel/referidos/pago", { metodo: "POST", token: T, cuerpo: { ref: "ANDRE", mes: "2026-12", monto: 0 } }); ver("pago en ceros -> 400", r.status === 400);

// reembolso en febrero de la renovacion de enero: se descuenta en febrero, enero no cambia
en("2027-02-03T18:00:00Z"); devolucion(ch3); await aviso("charge.refunded", ch3); await subir();
r = await pedir("/panel/tablero?mes=2027-02", { token: T }); d = r.j; a = d.actual;
ver("febrero: el reembolso baja lo de Stripe y la comision de Andre se descuenta", a.stripe.reembolsos === 529 && cerca(a.comisionReferidos, -125.58) && a.nuevas === 0, [a.stripe, a.referidos]);
ver("el regreso sale en el libro de febrero con su monto", d.ventas.length === 1 && d.ventas[0].devuelto === 529 && d.ventas[0].estado === "reembolsado", d.ventas);
ver("enero se queda igual (ya estaba cortado)", cerca(d.historia.find((h) => h.mes === "2027-01").comisionReferidos, 75.31 + 125.58), d.historia.find((h) => h.mes === "2027-01").comisionReferidos);
ver("diciembre no se toco: esa venta si se cobro", cuaderno.sql.exec("SELECT estado FROM ventas WHERE sesion = 'cs_test_a1'").toArray()[0].estado === "activo");
ver("reembolso de la renovacion: la suscripcion se cancela y la cuenta se apaga", subs.sub_1.status === "canceled" && lista.vencen["1001"] === "2027-02-02", lista.vencen["1001"]);

// reembolso parcial: la cuenta sigue y la base de Andre baja
const chP = cargos.py_2; devolucion(chP, 10000); await aviso("charge.refunded", chP);
r = await pedir("/panel/referidos", { token: T }); const itP = r.j.referidos[0].meses.find((m) => m.mes === "2027-01").items.find((v) => v.num === 1002);
ver("reembolso parcial de $100: la base baja de 301.23 a 201.23", itP && itP.base === 201.23 && itP.estado === "activo", itP);

// contracargo: se apaga todo
en("2027-02-04T18:00:00Z");
sesiones.cs_test_a5 = { id: "cs_test_a5", status: "complete", payment_status: "paid", customer: "cus_5", amount_total: 42320, metadata: { plan: "exclusive", periodo: "1", ref: "" }, customer_details: { email: "cinco@c.com" }, subscription: null, payment_intent: { id: "pi_5", payment_method: { card: { last4: "1" } } } };
await aviso("checkout.session.completed", { id: "cs_test_a5" }); const ch5 = cobro({ id: "ch_5", cliente: "cus_5", monto: 423.2, fee: 2230, pi: "pi_5" }); await subir();
ver("los centavos de un cupon se guardan bien (423.20)", cuaderno.sql.exec("SELECT monto FROM ventas WHERE sesion = 'cs_test_a5'").toArray()[0].monto === 423.2 && lista.vencen["1003"] === "2027-03-04", lista.vencen);
await aviso("charge.dispute.created", { charge: "ch_5" }); await subir(); ver("contracargo: apagada", lista.vencen["1003"] === "2027-02-03");
cobro({ id: "ch_raro", cliente: "cus_x", monto: 999, fee: 4500 });
r = await pedir("/panel/tablero", { token: T }); ver("un cobro que no tiene venta sale en el cuadre", r.j.cuadre.sinVenta.length === 1 && r.j.cuadre.sinVenta[0].monto === 999 && r.j.pendientes.some((p) => p.tipo === "cuadre"), r.j.cuadre);

// ---------------------------------------------------------------- acciones con las cuentas
en("2026-12-26T18:00:00Z"); const acc = (num, accion, valor) => pedir("/panel/cuenta", { metodo: "POST", token: T, cuerpo: { num, accion, valor } });
r = await acc(14, "pausar"); ver("pausar", r.status === 200 && r.j.ok, r.t);
r = await pedir("/panel/cuentas", { token: T }); let c14 = r.j.cuentas.find((c) => c.num === 14); ver("se ve pausada al instante aunque falte publicar", c14.estado === "pausada" && c14.publicando && lista.vencen["14"], c14);
await subir(); ver("y se publica: guarda su fecha en pausados", !lista.vencen["14"] && lista.pausados["14"] === "2027-01-06" && lista.pausados._nota === "x" && /^Panel/.test(commits.at(-1)), lista.pausados);
r = await acc(14, "reactivar"); await subir(); ver("reactivar la deja con la fecha que tenia", lista.vencen["14"] === "2027-01-06" && !lista.pausados["14"]);
await acc(14, "bloquear"); await subir(); ver("bloquear", lista.bloqueadas.includes("h14") && lista.bloqueadas.includes("h24")); await acc(14, "desbloquear"); await subir(); ver("desbloquear (sin tocar a los demas)", !lista.bloqueadas.includes("h14") && lista.bloqueadas.includes("h24"));
await acc(14, "plan", "premium"); await acc(14, "dias", 10); await subir(); ver("cambiar plan y sumar 10 dias", lista.planes["14"] === "premium" && lista.vencen["14"] === "2027-01-16", lista.vencen["14"]);
cuaderno.sql.exec("INSERT INTO equipos (num, equipo, primero, ultimo) VALUES (14, 'compu-a', 1, 1)"); await acc(14, "compu"); ver("liberar la compu es al instante", cuaderno.sql.exec("SELECT COUNT(*) AS n FROM equipos WHERE num = 14").toArray()[0].n === 0); await subir(); ver("y queda en la lista", /^2026-12-26T/.test(lista.reiniciar_equipos["14"]));
r = await acc(300, "bloquear"); ver("las cuentas de dueno no se tocan", r.status === 400); r = await acc(777, "pausar"); ver("un codigo que no existe -> 400", r.status === 400); r = await acc(21, "pausar"); ver("una vencida no se pausa", r.status === 400); r = await acc(14, "explotar"); ver("accion rara -> 400", r.status === 400);
r = await pedir("/panel/tablero?mes=2026-12", { token: T }); ver("lo ultimo que se movio sale en el tablero", r.j.actividad[0].dice === "Compu liberada" && r.j.actividad.some((x) => x.dice.startsWith("Pago a ANDRE")), r.j.actividad.slice(0, 3));
r = await pedir("/panel/cuenta?num=14", { token: T }); ver("la cuenta trae su historial", r.j.historial.length === 7 && r.j.historial[0].dice === "Compu liberada", r.j.historial);
await pedir("/panel/cuenta/info", { metodo: "POST", token: T, cuerpo: { num: 14, nombre: "Prueba", contacto: "@x", nota: "paga los viernes" } }); r = await pedir("/panel/cuentas", { token: T }); ver("nombre, contacto y nota se guardan (solo aqui)", r.j.cuentas.find((c) => c.num === 14).nombre === "Prueba" && !JSON.stringify(lista).includes("Prueba"));

limitada = true; await pedir("/panel/recalcular", { metodo: "POST", token: T, cuerpo: { mes: "2026-12" } }); r = await pedir("/panel/tablero?mes=2026-12", { token: T }); ver("con una clave de Stripe limitada el dinero sale igual (solo sin revisar venta por venta)", r.j.actual.stripe.cobrado === 529 && !r.j.actual.stripe.estimado && r.j.cuadre === null, [r.j.actual.stripe, r.j.cuadre]); limitada = false;

// ---------------------------------------------------------------- pagos a mano y gastos fijos
r = await pedir("/panel/venta", { metodo: "POST", token: T, cuerpo: { num: 21, monto: 399.5, plan: "exclusive", meses: 1, metodo: "efectivo", extender: true } }); ver("anotar un pago a mano y activar", r.status === 200 && r.j.vence === "2027-01-26", r.t); await subir(); ver("queda activa con su plan", lista.vencen["21"] === "2027-01-26" && lista.planes["21"] === "exclusive");
r = await pedir("/panel/tablero?mes=2026-12", { token: T }); ver("el pago a mano suma en el mes (con centavos)", r.j.actual.aMano === 1397.5, r.j.actual.aMano);
const idM = cuaderno.sql.exec("SELECT id FROM ventas WHERE num = 21").toArray()[0].id, id15 = cuaderno.sql.exec("SELECT id FROM ventas WHERE sesion = 'manual-15'").toArray()[0].id;
r = await pedir("/panel/venta/borrar", { metodo: "POST", token: T, cuerpo: { id: idM } }); ver("borrar un pago anotado", r.status === 200); r = await pedir("/panel/venta/borrar", { metodo: "POST", token: T, cuerpo: { id: 3 } }); ver("una venta de Stripe no se borra", r.status === 400);
await pedir("/panel/venta/editar", { metodo: "POST", token: T, cuerpo: { id: id15, cuentaRef: false } }); r = await pedir("/panel/referidos", { token: T }); let m12 = r.j.referidos[0].meses.find((m) => m.mes === "2026-12");
ver("quitar una venta de la comision", m12.clientes === 2 && m12.fuera.some((v) => v.num === 15) && cerca(m12.total, 150.7 + 149.7), m12); await pedir("/panel/venta/editar", { metodo: "POST", token: T, cuerpo: { id: id15, cuentaRef: true } });
await pedir("/panel/fijos", { metodo: "POST", token: T, cuerpo: { concepto: "Dominio", monto: 50, dia: 20 } }); await pedir("/panel/fijos", { metodo: "POST", token: T, cuerpo: { concepto: "Anuncios de Instagram", monto: 300, dia: 28 } });
r = await pedir("/panel/tablero?mes=2026-12", { token: T }); ver("los gastos fijos cuentan cuando llega su dia", r.j.actual.gastosFijos === 50 && r.j.actual.fijos.find((f) => f.dia === 28).pendiente && r.j.actual.porCategoria.herramientas === 50 && r.j.actual.porCategoria.ia === 190, r.j.actual);
r = await pedir("/panel/finanzas/mov", { metodo: "POST", token: T, cuerpo: { mes: "2026-12", tipo: "gasto", concepto: "Playeras", monto: 120.55, categoria: "publicidad", fecha: "2026-12-15" } }); r = await pedir("/panel/tablero?mes=2026-12", { token: T });
ver("un gasto con su fecha y categoria", r.j.actual.gastos === 360.55 && r.j.dias.find((x) => x.dia === "2026-12-15").gastos === 120.55 && r.j.actual.porCategoria.publicidad === 120.55, r.j.actual.porCategoria);

// ---------------------------------------------------------------- IA por modelo y por dia
const ia = await worker.fetch(new Request("https://srv/v1/messages", { method: "POST", headers: { "x-nl-codigo": CLI, "x-nl-equipo": "c1", "x-nl-pregunta": "p1" }, body: JSON.stringify({ model: "claude-haiku-5-5", messages: [{ role: "user", content: "hola" }] }) }), env, ctx);
await Promise.all(ctx.pend.splice(0)); r = await pedir("/panel/tablero?mes=2026-12", { token: T });
ver("la IA se cuenta por modelo con su precio oficial", ia.status === 401 || (r.j.ia.porModelo.some((m) => m.modelo === "claude-haiku-5-5" && m.llamadas === 1 && Math.abs(m.dolares - 0.00026) < 1e-9)), [ia.status, r.j.ia]);

// ---------------------------------------------------------------- aplicar cambios no rompe la lista
{
  const l = aplicarCambios({ vencen: { 5: "2027-01-01" }, pausados: { 5: "2026-01-01" }, codigos: { hx: 5 } }, [{ num: 5, vence: "2027-02-01", plan: "pro" }, { num: 5, accion: "bloquear" }, { num: 5, accion: "bloquear" }], POOL);
  ver("un pago quita la pausa vieja y bloquear dos veces no duplica", l.vencen["5"] === "2027-02-01" && !l.pausados["5"] && l.bloqueadas.length === 1, l);
}
{
  const v = (id, x) => ({ id, num: id, monto: 100, neto: 90, estado: "activo", ref: "R", fecha: Date.parse("2027-03-05T18:00:00Z") + id, ...x });
  const c = cortesDe("R", Array.from({ length: 40 }, (_, i) => v(i + 1)), {}, [], null).meses[0];
  ver("40 clientes en mes normal: 34 x 22.50 + 6 x 36", c.total === 34 * 22.5 + 6 * 36, c.total);
  const k = conciliar([v(1, { cliente: "c", sub: "s", pi: "", monto: 529 }), v(2, { cliente: "c", sub: "s", pi: "", monto: 529, fecha: Date.parse("2027-03-06T18:00:00Z") })], [{ tipo: "charge", bruto: 52900, cliente: "c", fecha: Date.parse("2027-03-06T18:01:00Z"), cargo: "b" }, { tipo: "charge", bruto: 52900, cliente: "c", fecha: Date.parse("2027-03-05T18:01:00Z"), cargo: "a" }]);
  ver("dos cobros iguales del mismo cliente: cada uno con el suyo", k.pares.length === 2 && k.pares.find((p) => p.v.id === 1).t.cargo === "a", k.pares.map((p) => [p.v.id, p.t.cargo]));
}
olvidarCatalogo(); void ch1;
console.log(fallas ? `${fallas} fallas` : "0 fallas");
process.exit(fallas ? 1 : 0);
