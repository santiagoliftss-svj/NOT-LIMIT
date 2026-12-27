// El panel del dueno: dinero, referidos, cuentas y consumo de IA. Todo el dinero se calcula en centavos y sale de los
// movimientos reales de Stripe (no de los precios de lista); lo que es estimado va marcado como estimado.
//
//   GET  /panel/tablero?mes=AAAA-MM   todo lo de un mes: dinero, dias, historia, IA, pendientes, cuadre y saldo de Stripe
//   GET  /panel/cuentas               todas las cuentas con su estado (activa, por vencer, vencida, pausada, bloqueada...)
//   GET  /panel/cuenta?num=           una cuenta: pagos, uso por mes, compus, tickets y lo que se le ha hecho
//   POST /panel/cuenta                {num, accion, valor}  pausar | reactivar | bloquear | desbloquear | plan | dias | fecha | compu
//   POST /panel/cuenta/info           {num, nombre, contacto, nota}   (privado: nunca sale de aqui)
//   POST /panel/venta                 {num, monto, fecha, plan, meses, metodo, ref, nota, extender}  pago recibido a mano
//   POST /panel/venta/editar          {id, cuentaRef, nota}      POST /panel/venta/borrar {id}   (solo las anotadas a mano)
//   GET  /panel/referidos             cortes mes por mes de cada referido, lo pagado y lo que se debe
//   POST /panel/referidos/pago        {ref, mes, monto, fecha, nota}  |  {borrar: id}
//   POST /panel/fijos                 {concepto, monto, dia, categoria}  |  {terminar: id}  |  {borrar: id}   gastos de cada mes
//   POST /panel/recalcular            {mes}   vuelve a pedirle a Stripe un mes ya cerrado
//
// Meses y dias: siempre en hora de Mexico (UTC-6 todo el ano).

import { NOMBRES, PLANES_OFERTA, PRECIO, aplicarCambios, cuponDe, idDe, stripe, sumarDias, sumarMeses } from "./pagos.js";

const DIA = 86400000, MX = 6 * 3600000;
export const diaDe = (ms) => new Date(Number(ms) - MX).toISOString().slice(0, 10);
export const mesDe = (ms) => diaDe(ms).slice(0, 7);
export const inicioMes = (mes) => Date.parse(mes + "-01T06:00:00Z");
export function mover(mes, n) { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); }
const diasDelMes = (mes) => { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const ct = (n) => Math.round(Number(n || 0) * 100);          // pesos -> centavos
const ps = (n) => Math.round(n) / 100;                       // centavos -> pesos
const NOMBRE_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"], nombreMes = (m) => NOMBRE_MES[Number(m.slice(5)) - 1];
const nombreRef = (r) => String(r).split("-").map((p) => p.charAt(0) + p.slice(1).toLowerCase()).join("-");
const esMes = (t) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(t || ""));
const esFecha = (t) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(t || "")) && !Number.isNaN(Date.parse(t));
const limpio = (t, max) => String(t || "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);

// ---------------------------------------------------------------- comisiones

// comision de Stripe estimada por venta con tarjeta en MXN: 3.6% + $3, mas IVA, mas Radar ($1.10). Solo se usa mientras
// Stripe no da la real.
export function comisionStripe(monto) {
  return Math.round(((monto * 0.036 + 3) * 1.16 + 1.1) * 100) / 100;
}

export const CLIENTES_META = 35;
// Las reglas del acuerdo con el promotor, venta por venta (bases en pesos, ya sin la comision de Stripe):
//   mes normal: 25% del cliente 1 al 34 y 40% del 35 en adelante
//   mes de examenes: 40% de todos si llegan a 35; si no, 30% de todos
export function porcentajes(n, examenes) {
  return Array.from({ length: n }, (_, i) => (examenes ? (n >= CLIENTES_META ? 0.4 : 0.3) : (i < CLIENTES_META - 1 ? 0.25 : 0.4)));
}
export function comisionReferido(bases, examenes) {
  const n = bases.length, pct = porcentajes(n, examenes);
  const total = bases.reduce((a, b, i) => a + Math.round(ct(b) * pct[i]), 0);
  const detalle = examenes
    ? `${Math.round((pct[0] || 0.3) * 100)}% de los ${n} (mes de exámenes${n >= CLIENTES_META ? ", llegaron a 35" : ", menos de 35"})`
    : n >= CLIENTES_META ? `25% de los primeros 34 y 40% de ${n - 34}` : `25% de los ${n} (le faltan ${CLIENTES_META - n} para el 40%)`;
  return { total: ps(total), detalle };
}

// lo que de verdad llego por una venta: lo que dice Stripe; si todavia no se sabe, se estima
export function llego(v) {
  if (v.manual) return { base: ct(v.monto) - ct(v.devueltoParcial), estimado: false };
  if (v.neto !== null && v.neto !== undefined) return { base: ct(v.neto) - ct(v.devueltoParcial), estimado: false };
  return { base: ct(v.monto) - ct(comisionStripe(v.monto)) - ct(v.devueltoParcial), estimado: true };
}

// todos los cortes de un referido, mes por mes. Una venta que se regresa el mismo mes no cuenta; si se regresa despues,
// su comision se descuenta en el mes en que se regreso.
export function cortesDe(ref, ventas, examenes, pagos, hastaMes) {
  const suyas = ventas.filter((v) => v.ref === ref && ["activo", "reembolsado"].includes(v.estado)).sort((a, b) => a.fecha - b.fecha || a.id - b.id);
  const meses = {};
  const de = (m) => (meses[m] = meses[m] || { mes: m, examenes: Boolean(examenes[m]), items: [], fuera: [], descuentos: [], clientes: 0, base: 0, bruto: 0, estimado: false });
  for (const v of suyas) {
    const m = mesDe(v.fecha), md = v.estado === "reembolsado" ? mesDe(v.devueltoFecha || v.actualizado || v.fecha) : null;
    if (v.cuentaRef === 0) { de(m).fuera.push({ ...v, motivo: "No cuenta para comisión" }); continue; }
    if (md === m) { de(m).fuera.push({ ...v, motivo: "Se regresó el mismo mes" }); continue; }
    de(m).items.push(v);
  }
  for (const m of Object.values(meses)) {
    const pct = porcentajes(m.items.length, m.examenes);
    m.items = m.items.map((v, i) => { const l = llego(v); return { ...v, base: ps(l.base), estimado: l.estimado, pct: pct[i], corte: ps(Math.round(l.base * pct[i])) }; });
    m.clientes = m.items.length;
    m.base = ps(m.items.reduce((a, v) => a + ct(v.base), 0));
    m.bruto = ps(m.items.reduce((a, v) => a + ct(v.corte), 0));
    m.estimado = m.items.some((v) => v.estimado);
    m.detalle = comisionReferido(m.items.map((v) => v.base), m.examenes).detalle;
  }
  for (const m of Object.values({ ...meses })) for (const v of m.items) {
    if (v.estado !== "reembolsado") continue;
    de(mesDe(v.devueltoFecha || v.actualizado || v.fecha)).descuentos.push({ num: v.num, plan: v.plan, mesVenta: m.mes, monto: v.corte });
  }
  const lista = Object.values(meses).filter((m) => !hastaMes || m.mes <= hastaMes).sort((a, b) => (a.mes < b.mes ? -1 : 1));
  let debe = 0, dado = 0;
  for (const m of lista) {
    m.descontado = ps(m.descuentos.reduce((a, d) => a + ct(d.monto), 0));
    m.total = ps(ct(m.bruto) - ct(m.descontado));
    m.pagos = pagos.filter((p) => p.ref === ref && p.mes === m.mes);
    m.pagado = ps(m.pagos.reduce((a, p) => a + ct(p.monto), 0));
    debe += ct(m.total); dado += ct(m.pagado);
    m.saldo = ps(ct(m.total) - ct(m.pagado));
    m.nuevas = m.items.filter((v) => !v.renovar).length;
    m.renovaciones = m.items.length - m.nuevas;
    if (!m.detalle) m.detalle = "Sin ventas este mes";
  }
  const sueltos = pagos.filter((p) => p.ref === ref && !meses[p.mes] && (!hastaMes || p.mes <= hastaMes));
  dado += sueltos.reduce((a, p) => a + ct(p.monto), 0);
  const vivos = new Set(suyas.filter((v) => v.estado === "activo").map((v) => v.num));
  return { ref, meses: lista, ganado: ps(debe), pagado: ps(dado), saldo: ps(debe - dado), clientes: vivos.size, pagosSueltos: sueltos };
}

// ---------------------------------------------------------------- Stripe

// todos los movimientos del saldo de Stripe en un rango (ms), con el cobro de cada uno
export async function movimientosStripe(env, ini, fin) {
  const tx = [];
  let despues = "", completo = false, conDetalle = true;
  for (let pag = 0; pag < 12; pag++) {
    const q = { limit: 100, created: { gte: Math.floor(ini / 1000), lt: Math.floor(fin / 1000) } };
    if (conDetalle) q.expand = ["data.source"];
    if (despues) q.starting_after = despues;
    let j;
    try { j = await stripe(env, "GET", "/balance_transactions", q); }
    catch (e) {                              // (una clave limitada puede no dejar ver el cobro: el dinero sale igual, sin revisar venta por venta)
      if (!conDetalle || !/permission|permiso/i.test(String(e && e.message))) throw e;
      conDetalle = false; pag--; continue;
    }
    for (const t of j.data || []) {
      const s = t.source && typeof t.source === "object" ? t.source : {};
      const cargo = s.object === "charge" ? s : null;
      const pm = (cargo && cargo.payment_method_details) || {};
      tx.push({ id: t.id, tipo: t.type, bruto: t.amount, fee: t.fee || 0, neto: t.net, fecha: t.created * 1000, texto: limpio(t.description, 90),
                cargo: cargo ? cargo.id : idDe(s.charge) || (typeof t.source === "string" ? t.source : ""), pi: idDe(s.payment_intent), cliente: cargo ? idDe(cargo.customer) : "",
                factura: cargo ? idDe(cargo.invoice) : "", correo: cargo ? String((cargo.billing_details && cargo.billing_details.email) || cargo.receipt_email || "").toLowerCase() : "",
                metodo: pm.type || "" });
    }
    if (!j.has_more || !(j.data || []).length) { completo = true; break; }
    despues = j.data[j.data.length - 1].id;
  }
  return { tx, completo, conDetalle };
}

const COBRO = new Set(["charge", "payment"]), DEVUELVE = new Set(["refund", "payment_refund"]), DEPOSITO = /^payout/;
// el resumen exacto de esos movimientos: cobrado - comisiones - reembolsos - contracargos + otros = neto, al centavo
export function sumarStripe(tx) {
  const s = { cobrado: 0, comisiones: 0, reembolsos: 0, contracargos: 0, otros: 0, neto: 0, n: 0, dias: {} };
  for (const t of tx) {
    if (DEPOSITO.test(t.tipo)) continue;
    const d = (s.dias[diaDe(t.fecha)] = s.dias[diaDe(t.fecha)] || { bruto: 0, neto: 0, n: 0 });
    s.neto += t.neto; d.neto += t.neto; s.comisiones += t.fee;
    if (COBRO.has(t.tipo)) { s.cobrado += t.bruto; s.n++; d.bruto += t.bruto; d.n++; }
    else if (DEVUELVE.has(t.tipo)) s.reembolsos -= t.bruto;
    else if (t.tipo === "stripe_fee" || t.tipo === "stripe_fx_fee" || t.tipo === "tax_fee") s.comisiones -= t.bruto;
    else if (t.tipo === "adjustment" || /dispute/i.test(t.tipo)) s.contracargos -= t.bruto;
    else s.otros += t.bruto;
  }
  const out = { n: s.n };
  for (const k of ["cobrado", "comisiones", "reembolsos", "contracargos", "otros", "neto"]) out[k] = ps(s[k]);
  out.dias = Object.fromEntries(Object.entries(s.dias).map(([d, v]) => [d, { bruto: ps(v.bruto), neto: ps(v.neto), n: v.n }]));
  return out;
}

// junta cada cobro de Stripe con su venta
export function conciliar(ventas, tx) {
  const cobros = tx.filter((t) => COBRO.has(t.tipo)), libres = new Set(cobros), pares = [], sinCobro = [];
  const candidatas = ventas.filter((v) => !v.manual && v.monto > 0 && ["activo", "reembolsado"].includes(v.estado));
  const toma = (v, t) => { libres.delete(t); pares.push({ v, t }); };
  const quedan = [];
  for (const v of candidatas) {
    const t = cobros.find((c) => libres.has(c) && ((v.cargo && c.cargo === v.cargo) || (v.pi && c.pi === v.pi) || (c.factura && v.sesion === "inv_" + c.factura)));
    if (t) toma(v, t); else quedan.push(v);
  }
  for (const v of quedan) {                                   // (la 1a de una suscripcion no trae el pago: se busca por cliente, monto y fecha)
    const t = [...libres].filter((c) => v.cliente && c.cliente === v.cliente && Math.round(c.bruto / 100) === Math.round(v.monto) && Math.abs(c.fecha - v.fecha) < 4 * DIA)
      .sort((a, b) => Math.abs(a.fecha - v.fecha) - Math.abs(b.fecha - v.fecha))[0];
    if (t) toma(v, t); else sinCobro.push(v);
  }
  return { pares, sinVenta: [...libres], sinCobro };
}

async function saldoStripe(env) {
  const s = await stripe(env, "GET", "/balance");
  const p = await stripe(env, "GET", "/payouts", { limit: 8 });
  const mxn = (l) => ps((l || []).filter((x) => x.currency === "mxn").reduce((a, x) => a + x.amount, 0));
  return { disponible: mxn(s.available), pendiente: mxn(s.pending),
           depositos: (p.data || []).map((x) => ({ id: x.id, monto: ps(x.amount), llega: diaDe(x.arrival_date * 1000 + MX), estado: x.status })) };
}

async function suscripciones(env) {
  const out = [];
  let despues = "";
  for (let pag = 0; pag < 5; pag++) {
    const q = { status: "all", limit: 100 };
    if (despues) q.starting_after = despues;
    const j = await stripe(env, "GET", "/subscriptions", q);
    for (const s of j.data || []) {
      const it = s.items && s.items.data && s.items.data[0], pr = (it && it.price) || {};
      const cada = pr.recurring ? (pr.recurring.interval === "year" ? 12 : 1) * (pr.recurring.interval_count || 1) : 1;
      out.push({ id: s.id, estado: s.status, cancela: Boolean(s.cancel_at_period_end || s.cancel_at), cliente: idDe(s.customer),
                 proximo: ((it && it.current_period_end) || s.current_period_end || 0) * 1000, monto: ps((pr.unit_amount || 0) * ((it && it.quantity) || 1)), meses: cada });
    }
    if (!j.has_more || !(j.data || []).length) break;
    despues = j.data[j.data.length - 1].id;
  }
  return out;
}

// pesos por dolar: se pide una vez al dia
async function tipoDeCambio(env, alCuaderno, hoy) {
  const g = (await alCuaderno(env, "/pan/ajuste", { k: "cambio" })).v;
  let c = null;
  try { c = g ? JSON.parse(g) : null; } catch {}
  if (c && c.dia === hoy) return c;
  for (const [url, lee] of [["https://open.er-api.com/v6/latest/USD", (j) => j.rates && j.rates.MXN], ["https://api.frankfurter.dev/v1/latest?base=USD&symbols=MXN", (j) => j.rates && j.rates.MXN]]) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "no-limit-servidor" } });
      const v = r.ok ? Number(lee(await r.json())) : 0;
      if (v > 8 && v < 60) { c = { valor: Math.round(v * 10000) / 10000, dia: hoy }; await alCuaderno(env, "/pan/ajuste", { k: "cambio", v: JSON.stringify(c) }); return c; }
    } catch (e) { console.log("tipo de cambio:", e && e.message); }
  }
  return c || { valor: null, dia: null };
}

// ---------------------------------------------------------------- un mes completo

const CATEGORIAS = [["ia", /ia\b|claude|gemini|openai|chatgpt|gpt|cr[eé]dito/i], ["publicidad", /anuncio|publicidad|ads|meta|tiktok|instagram|promo/i], ["herramientas", /dominio|servidor|cloudflare|hosting|suscripci|higgsfield|canva|wix|github|apple|firma/i]];
export function categoriaDe(m) { return m.categoria || (CATEGORIAS.find(([, re]) => re.test(m.concepto)) || ["otros"])[0]; }

export function resumenMes({ mes, hoy, st, base, refs }) {
  const mesHoy = hoy.slice(0, 7), diaHoy = Number(hoy.slice(8));
  const ventas = base.ventas.filter((v) => mesDe(v.fecha) === mes);
  const pagadas = ventas.filter((v) => ["activo", "reembolsado"].includes(v.estado));
  const aMano = pagadas.filter((v) => v.manual);
  const manoRegresado = base.ventas.filter((v) => v.manual && v.estado === "reembolsado" && mesDe(v.devueltoFecha || v.actualizado) === mes).reduce((a, v) => a + ct(v.monto), 0);
  const deStripe = pagadas.filter((v) => !v.manual && v.monto > 0);
  let stripeMes = st;
  if (!stripeMes) {                              // sin respuesta de Stripe: se estima con las ventas guardadas y se dice
    const cob = deStripe.reduce((a, v) => a + ct(v.monto), 0), com = deStripe.reduce((a, v) => a + (v.comision !== null && v.comision !== undefined ? ct(v.comision) : ct(comisionStripe(v.monto))), 0);
    const dev = deStripe.filter((v) => v.estado === "reembolsado").reduce((a, v) => a + ct(v.monto), 0), dias = {};
    for (const v of deStripe) { const d = (dias[diaDe(v.fecha)] = dias[diaDe(v.fecha)] || { bruto: 0, neto: 0, n: 0 }); d.bruto += v.monto; d.neto = ps(ct(d.neto) + llego(v).base); d.n++; }
    stripeMes = { cobrado: ps(cob), comisiones: ps(com), reembolsos: ps(dev), contracargos: 0, otros: 0, neto: ps(cob - com - dev), n: deStripe.length, dias, estimado: true };
  }
  const movs = base.movimientos.filter((m) => m.mes === mes).map((m) => ({ ...m, categoria: categoriaDe(m) }));
  const fijos = base.fijos.filter((f) => f.desde <= mes && (!f.hasta || mes <= f.hasta)).map((f) => ({ ...f, categoria: categoriaDe(f), pendiente: mes > mesHoy || (mes === mesHoy && f.dia > diaHoy) }));
  const suma = (l) => l.reduce((a, x) => a + ct(x.monto), 0);
  const otros = suma(movs.filter((m) => m.tipo === "ingreso")), gastosMov = suma(movs.filter((m) => m.tipo === "gasto")), gastosFijos = suma(fijos.filter((f) => !f.pendiente));
  const mano = suma(aMano) - manoRegresado;
  const porRef = refs.map((r) => { const c = r.meses.find((x) => x.mes === mes); return c ? { ref: r.ref, clientes: c.clientes, base: c.base, total: c.total, descontado: c.descontado, detalle: c.detalle, estimado: c.estimado, pagado: c.pagado } : null; }).filter(Boolean);
  const comision = suma(porRef.map((r) => ({ monto: r.total })));
  const entro = ct(stripeMes.neto) + mano + otros, gastos = gastosMov + gastosFijos;
  const porCategoria = {};
  for (const x of [...movs.filter((m) => m.tipo === "gasto"), ...fijos.filter((f) => !f.pendiente)]) porCategoria[x.categoria] = ps(ct(porCategoria[x.categoria]) + ct(x.monto));
  const pagadoRef = base.pagosRef.filter((p) => mesDe(p.fecha) === mes).reduce((a, p) => a + ct(p.monto), 0);
  const nuevas = pagadas.filter((v) => !v.renovar), renov = pagadas.filter((v) => v.renovar);
  const porPlan = {};
  for (const v of pagadas) { if (v.estado !== "activo") continue; const p = (porPlan[v.plan] = porPlan[v.plan] || { n: 0, total: 0 }); p.n++; p.total = ps(ct(p.total) + ct(v.monto)); }
  return { mes, examenes: Boolean(base.examenes[mes]), abierto: mes >= mesHoy, stripe: stripeMes, aMano: ps(mano), aManoN: aMano.length, otros: ps(otros), entro: ps(entro), gastos: ps(gastos), gastosFijos: ps(gastosFijos),
           porCategoria, referidos: porRef, comisionReferidos: ps(comision), pagadoReferidos: ps(pagadoRef), ganancia: ps(entro - gastos - comision),
           nuevas: nuevas.length, renovaciones: renov.length, reembolsadas: pagadas.filter((v) => v.estado === "reembolsado").length, porPlan, movimientos: movs, fijos };
}

// de las cuentas a las que se les acababa lo pagado este mes, cuantas volvieron a pagar
export function renovaron(ventas, mes, hoy) {
  const por = {};
  for (const v of ventas) if (v.estado === "activo" && v.vence) (por[v.num] = por[v.num] || []).push(v.vence);
  let tocaban = 0, si = 0;
  const no = [];
  for (const [num, l] of Object.entries(por)) {
    for (const f of new Set(l.filter((x) => x.slice(0, 7) === mes))) {
      const sigue = l.some((x) => x > f);
      if (!sigue && f >= hoy) continue;                  // (todavia no le toca)
      tocaban++; if (sigue) si++; else no.push(Number(num));
    }
  }
  return { tocaban, si, no };
}

// el detalle por dia del mes (para la grafica): lo que entro y lo que salio cada dia
function porDia({ mes, hoy, r, base }) {
  const n = diasDelMes(mes), out = [];
  for (let i = 1; i <= n; i++) {
    const d = `${mes}-${String(i).padStart(2, "0")}`;
    if (d > hoy) { out.push({ dia: d, futuro: true, bruto: 0, neto: 0, aMano: 0, gastos: 0, ventas: 0, preguntas: 0, ia: 0 }); continue; }
    const s = r.stripe.dias[d] || { bruto: 0, neto: 0, n: 0 };
    const mano = base.ventas.filter((v) => v.manual && v.estado === "activo" && diaDe(v.fecha) === d);
    const mov = r.movimientos.filter((m) => diaDe(m.fecha) === d);
    const ia = base.ia.filter((x) => x.dia === d), pr = base.preguntas.find((x) => x.dia === d);
    out.push({ dia: d, bruto: s.bruto, neto: s.neto, aMano: ps(mano.reduce((a, v) => a + ct(v.monto), 0) + mov.filter((m) => m.tipo === "ingreso").reduce((a, m) => a + ct(m.monto), 0)),
               gastos: ps(mov.filter((m) => m.tipo === "gasto").reduce((a, m) => a + ct(m.monto), 0) + r.fijos.filter((f) => !f.pendiente && f.dia === i).reduce((a, f) => a + ct(f.monto), 0)),
               ventas: s.n + mano.length, preguntas: pr ? pr.preguntas : 0, personas: pr ? pr.personas : 0, ia: Math.round(ia.reduce((a, x) => a + x.centavos, 0) * 100) / 10000 });
  }
  return out;
}

// ---------------------------------------------------------------- las cuentas y su estado

export const ESTADOS = ["activa", "por_vencer", "vencida", "pausada", "bloqueada", "sin_activar", "dueno"];
export function estadoCuenta(num, lista, hoy, ahora) {
  const n = String(num), hashes = Object.entries(lista.codigos || {}).filter(([, x]) => Number(x) === Number(num)).map(([h]) => h.toLowerCase());
  const bloq = new Set((lista.bloqueadas || []).map((h) => String(h).toLowerCase()));
  const vence = (lista.vencen || {})[n] || null, pausa = (lista.pausados || {})[n] || null;
  let estado;
  if (hashes.length && hashes.some((h) => bloq.has(h))) estado = "bloqueada";
  else if ((lista.duenos || []).map(Number).includes(Number(num))) estado = "dueno";
  else if (!vence && pausa) estado = "pausada";
  else if (!vence) estado = "sin_activar";
  else if (vence < hoy || (((lista.vencen_hora || {})[n] || "9") <= ahora)) estado = "vencida";
  else estado = vence <= sumarDias(hoy, 3) ? "por_vencer" : "activa";
  return { estado, vence: vence || (estado === "pausada" ? pausa : null), plan: String((lista.planes || {})[n] || "pro") };
}
const dias = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DIA);

function filasCuentas({ lista, base, hoy, ahora, limites, equipos }) {
  const nums = new Set();
  for (const k of ["vencen", "pausados", "planes"]) for (const n of Object.keys(lista[k] || {})) if (/^\d+$/.test(n)) nums.add(Number(n));
  for (const n of lista.duenos || []) nums.add(Number(n));
  const inv = Object.fromEntries(Object.entries(lista.codigos || {}).map(([h, n]) => [h.toLowerCase(), Number(n)]));
  for (const h of lista.bloqueadas || []) if (inv[String(h).toLowerCase()]) nums.add(inv[String(h).toLowerCase()]);
  for (const v of base.ventas) if (v.estado !== "sin_pagar") nums.add(v.num);
  for (const i of base.info) nums.add(i.num);
  const mes = hoy.slice(0, 7), pend = new Set(base.pendientes.filter((c) => !c.hecho || c.creado > Date.now() - 90000).map((c) => c.num));
  return [...nums].sort((a, b) => b - a).map((n) => {
    const e = estadoCuenta(n, lista, hoy, ahora), vs = base.ventas.filter((v) => v.num === n), pagadas = vs.filter((v) => v.estado === "activo").sort((a, b) => a.fecha - b.fecha);
    const u = base.uso.find((x) => x.num === n && x.mes === mes) || {}, q = base.equipos.find((x) => x.num === n) || {}, i = base.info.find((x) => x.num === n) || {};
    const ult = pagadas[pagadas.length - 1], conStripe = vs.some((v) => !v.manual), sub = [...vs].reverse().find((v) => v.sub), ref = vs.map((v) => v.ref).find(Boolean) || "";
    const propio = (lista.limite_codigo || {})[String(n)], lim = (propio && Number((propio && propio.limite) || propio)) || (lista.limites || {})[e.plan] || limites[e.plan];
    return { num: n, ...e, dias: e.vence ? dias(hoy, e.vence) : null, publicando: pend.has(n), nombre: i.nombre || "", contacto: i.contacto || "", nota: i.nota || "", correo: (vs.map((v) => v.correo).filter(Boolean).pop()) || "",
             origen: conStripe ? "stripe" : "manual", sub: sub ? sub.sub : "", ref, pagos: pagadas.length, total: ps(pagadas.reduce((a, v) => a + ct(v.monto), 0)), ultimo: ult ? { fecha: ult.fecha, monto: ult.monto } : null,
             preguntas: u.preguntas || 0, limite: e.estado === "dueno" ? null : lim, ia: Math.round((u.centavos || 0)) / 100, compus: q.n || 0, maxCompus: (lista.equipos || {})[e.plan] || equipos[e.plan] || 1, uso: q.ultimo || null, reembolso: vs.some((v) => v.estado === "reembolsado") };
  });
}

// ---------------------------------------------------------------- las rutas

export async function panel({ r, metodo, env, url, leer, resp, alCuaderno, lista: listaPublicada, hoy, horaMx, POOL, POOL_DESDE, POOL_N, LIMITES, EQUIPOS, quien, versiones, avisosCel }) {
  const pedida = url.searchParams.get("mes");
  const ahora = horaMx();
  const nums = (x) => { const n = parseInt(x, 10); return n > 0 && n < 100000 ? n : 0; };
  async function datos() {
    const base = await alCuaderno(env, "/pan/base", { mes: hoy.slice(0, 7) });
    base.examenes = Object.fromEntries((base.meses || []).map((m) => [m.mes, m.examenes]));
    // la lista como va a quedar con lo que todavia se esta publicando
    const lista = aplicarCambios(JSON.parse(JSON.stringify(listaPublicada)), base.pendientes, POOL);
    return { base, lista };
  }

  // Stripe de un mes: los meses cerrados se guardan una vez; el actual se pide siempre
  async function stripeDe(mes, base) {
    const g = (base.cierres || []).find((c) => c.mes === mes);
    if (g) { try { return { st: JSON.parse(g.datos), guardado: true }; } catch {} }
    if (!env.STRIPE_SECRET_KEY) return { st: null, error: "Falta la clave de Stripe" };
    try {
      const { tx, completo, conDetalle } = await movimientosStripe(env, inicioMes(mes), inicioMes(mover(mes, 1)));
      const st = sumarStripe(tx);
      const c = conciliar(base.ventas.filter((v) => { const m = mesDe(v.fecha); return m === mes || (v.oxxo && m === mover(mes, -1) && v.fecha > inicioMes(mes) - 4 * DIA); }), tx);
      // lo que se supo de cada venta se guarda (cuanto cobro Stripe de verdad)
      const nuevos = c.pares.filter(({ v, t }) => v.cargo !== t.cargo || v.neto === null || v.neto === undefined)
        .map(({ v, t }) => ({ id: v.id, cargo: t.cargo, comision: ps(t.fee), neto: ps(t.neto), metodo: t.metodo, pagado: v.oxxo && !v.pagado ? t.fecha : null }));
      if (nuevos.length) await alCuaderno(env, "/pan/concilia", { pares: nuevos });
      for (const { v, t } of c.pares) { v.cargo = t.cargo; v.comision = ps(t.fee); v.neto = ps(t.neto); v.metodo = v.metodo || t.metodo; }
      st.cuadre = !conDetalle ? null : { cobros: st.n, conVenta: c.pares.length, sinVenta: c.sinVenta.map((t) => ({ cargo: t.cargo, monto: ps(t.bruto), fecha: t.fecha, correo: t.correo })),
                    sinCobro: c.sinCobro.filter((v) => mesDe(v.fecha) === mes).map((v) => ({ id: v.id, num: v.num, monto: v.monto, fecha: v.fecha })) };
      st.completo = completo;
      if (completo && mes < mesDe(Date.now() - 2 * DIA)) await alCuaderno(env, "/pan/cierre", { mes, datos: JSON.stringify(st) });
      return { st };
    } catch (e) {
      console.log("panel stripe:", mes, e && e.message);
      return { st: null, error: String((e && e.message) || "Stripe no contestó").slice(0, 140) };
    }
  }
  const refsDe = (base, hasta) => [...new Set(base.ventas.map((v) => v.ref).filter(Boolean))].map((ref) => cortesDe(ref, base.ventas, base.examenes, base.pagosRef, hasta)).filter((x) => x.meses.some((m) => m.items.length || m.descuentos.length || m.fuera.length))
    .sort((a, b) => b.ganado - a.ganado);

  if (r === "/panel/tablero" && metodo === "GET") {
    const mesHoy = hoy.slice(0, 7), mes = esMes(pedida) && pedida <= mesHoy ? pedida : mesHoy;
    const { base, lista } = await datos();
    const primeras = [...base.ventas.map((v) => mesDe(v.fecha)), ...base.movimientos.map((m) => m.mes), ...base.fijos.map((f) => f.desde)].filter(esMes).sort();
    const primero = primeras[0] && primeras[0] < mes ? primeras[0] : mes;
    const quiero = [];
    for (let m = mesHoy; m >= primero && quiero.length < 12; m = mover(m, -1)) quiero.push(m);
    if (!quiero.includes(mes)) quiero.push(mes);
    const st = {}, errores = [];
    let frescos = 0;
    for (const m of [mes, ...quiero.filter((x) => x !== mes)]) {
      const yaEsta = base.cierres.some((c) => c.mes === m);
      if (!yaEsta && ++frescos > 5) continue;                  // (los demas meses se van guardando en las siguientes vueltas)
      const x = await stripeDe(m, base); st[m] = x; if (x.error) errores.push(x.error);
    }
    const refs = refsDe(base);
    const historia = quiero.slice().sort().map((m) => { const x = resumenMes({ mes: m, hoy, st: st[m] && st[m].st, base, refs }); delete x.movimientos; delete x.fijos; x.stripe = { ...x.stripe, dias: undefined, cuadre: undefined }; return x; });
    const actual = resumenMes({ mes, hoy, st: st[mes].st, base, refs });
    const [saldo, subs, cambio, vers] = await Promise.all([
      env.STRIPE_SECRET_KEY ? saldoStripe(env).catch((e) => ({ error: String(e.message).slice(0, 120) })) : null,
      env.STRIPE_SECRET_KEY ? suscripciones(env).catch(() => null) : null,
      tipoDeCambio(env, alCuaderno, hoy).catch(() => ({ valor: null })), versiones ? versiones(env).catch(() => []) : []]);
    const cuentas = filasCuentas({ lista, base, hoy, ahora, limites: LIMITES, equipos: EQUIPOS });
    const cuenta = (f) => cuentas.filter(f).length, viva = (c) => c.estado === "activa" || c.estado === "por_vencer";
    const porPlan = {}; for (const c of cuentas) if (viva(c)) porPlan[c.plan] = (porPlan[c.plan] || 0) + 1;
    const vigentes = (subs || []).filter((s) => ["active", "trialing", "past_due"].includes(s.estado));
    const numDe = (s) => (base.ventas.find((v) => v.sub === s.id) || {}).num || null;
    const proximos = vigentes.filter((s) => !s.cancela && s.proximo > Date.now() && s.proximo < Date.now() + 32 * DIA).sort((a, b) => a.proximo - b.proximo).map((s) => ({ num: numDe(s), monto: s.monto, fecha: s.proximo }));
    const iaMes = base.ia.filter((x) => x.dia.slice(0, 7) === mes), porModelo = {};
    for (const x of iaMes) { const m = (porModelo[x.modelo] = porModelo[x.modelo] || { modelo: x.modelo, version: x.version, llamadas: 0, tin: 0, tout: 0, dolares: 0 }); m.llamadas += x.llamadas; m.tin += x.tin; m.tout += x.tout; m.dolares += x.centavos / 100; m.version = x.version || m.version; }
    const medido = iaMes.reduce((a, x) => a + x.centavos, 0) / 100, antes = Number((base.ajustes["ia_antes:" + mes]) || 0) / 100;
    const usados = cuentas.filter((c) => c.limite && viva(c) && c.preguntas >= c.limite * 0.9);
    const vencidas7 = cuentas.filter((c) => c.estado === "vencida" && c.dias >= -7 && !c.reembolso);
    const fallasHoy = base.fallas.filter((f) => f.dia === hoy).reduce((a, f) => a + f.n, 0), hace5 = Date.now() - 5 * 60000;
    const pend = [], anterior = mover(mesHoy, -1), cuadre = (st[mesHoy] && st[mesHoy].st && st[mesHoy].st.cuadre) || null;
    const pon = (tipo, titulo, texto, extra) => pend.push({ tipo, titulo, texto, ...extra });
    if (base.tickets.nuevos) pon("tickets", base.tickets.nuevos === 1 ? "1 ticket sin leer" : `${base.tickets.nuevos} tickets sin leer`, "Un cliente espera respuesta.", { ir: "tickets" });
    for (const ref of refs) { const c = ref.meses.find((m) => m.mes === anterior); if (c && c.saldo > 0) pon("referido", `Pagarle a ${nombreRef(ref.ref)}`, `Su corte de ${nombreMes(anterior)} quedó en $${c.saldo.toLocaleString("en-US", { minimumFractionDigits: 2 })}. Se paga a más tardar el día 7.`, { ir: "referidos", urge: Number(hoy.slice(8)) >= 5 }); }
    const pv = cuentas.filter((c) => c.estado === "por_vencer" && !vigentes.some((s) => s.id === c.sub && !s.cancela));
    if (pv.length) pon("vencen", pv.length === 1 ? "1 cuenta vence en 3 días o menos" : `${pv.length} cuentas vencen en 3 días o menos`, "Sin cobro automático: conviene avisarles.", { ir: "cuentas", filtro: "por_vencer", nums: pv.map((c) => c.num) });
    if (vencidas7.length) pon("vencidas", vencidas7.length === 1 ? "1 cuenta venció esta semana" : `${vencidas7.length} cuentas vencieron esta semana`, "Todavía no renuevan.", { ir: "cuentas", filtro: "vencida", nums: vencidas7.map((c) => c.num) });
    const espera = base.ventas.filter((v) => v.estado === "esperando" && v.creado > Date.now() - 4 * DIA);
    if (espera.length) pon("oxxo", espera.length === 1 ? "1 ficha de OXXO sin pagar" : `${espera.length} fichas de OXXO sin pagar`, `Son $${espera.reduce((a, v) => a + v.monto, 0).toLocaleString("en-US")} que pueden entrar.`, { nums: espera.map((v) => v.num) });
    const mal = vigentes.filter((s) => s.estado === "past_due"); if (mal.length) pon("cobro", `${mal.length} cobro automático que no pasó`, "Stripe lo sigue intentando. Avísale a tu cliente que revise su tarjeta.", { ir: "cuentas", nums: mal.map(numDe).filter(Boolean), urge: true });
    if (cuadre && (cuadre.sinVenta.length || cuadre.sinCobro.length)) pon("cuadre", "Hay cobros que no cuadran", `${cuadre.sinVenta.length} en Stripe sin venta aquí y ${cuadre.sinCobro.length} ventas sin cobro en Stripe.`, { ir: "dinero", urge: true });
    if (usados.length) pon("limite", usados.length === 1 ? "1 cuenta casi se acaba sus preguntas" : `${usados.length} cuentas casi se acaban sus preguntas`, "Buen momento para ofrecerles subir de plan.", { ir: "cuentas", nums: usados.map((c) => c.num) });
    const codigosTarjeta = Math.max(0, POOL_N - new Set(base.ventas.filter((v) => v.num >= POOL_DESDE).map((v) => v.num)).size);
    if (codigosTarjeta < 25) pon("codigos", codigosTarjeta ? `Quedan ${codigosTarjeta} códigos para vender con tarjeta` : "Ya no hay códigos para vender con tarjeta", "Hay que generar más para que la página pueda seguir vendiendo sola.", { urge: codigosTarjeta < 10 });
    const atorados = base.pendientes.filter((c) => !c.hecho && c.creado < hace5); if (atorados.length) pon("publicar", `${atorados.length} cambio sin publicar`, "GitHub no ha aceptado el cambio de la lista. Se reintenta solo cada minuto.", { urge: true });
    if (fallasHoy >= 10) pon("ia", `${fallasHoy} fallas de IA hoy`, "Revisa el saldo de tus claves en la pestaña IA.", { ir: "ia", urge: true });
    return resp(200, {
      ok: true, hoy, mes, primero, ahora: Date.now(), version: (vers[0] || {}).titulo || null, actual, dias: porDia({ mes, hoy, r: actual, base }), historia, cuadre: (st[mes].st && st[mes].st.cuadre) || null, stripeError: errores[0] || null,
      cuentas: { activas: cuenta(viva), porVencer: cuenta((c) => c.estado === "por_vencer"), en7: cuenta((c) => viva(c) && c.dias <= 7), vencidas: cuenta((c) => c.estado === "vencida"), pausadas: cuenta((c) => c.estado === "pausada"), bloqueadas: cuenta((c) => c.estado === "bloqueada"),
                 sinActivar: cuenta((c) => c.estado === "sin_activar"), duenos: cuenta((c) => c.estado === "dueno"), porPlan, codigosLibres: Object.keys(lista.codigos || {}).length - cuentas.length, codigosTarjeta,
                 usaronHoy: (base.preguntas.find((x) => x.dia === hoy) || {}).personas || 0, usaron7: base.personas7, registradas: base.perfiles },
      saldo, suscripciones: subs ? { activas: vigentes.length, cancelan: vigentes.filter((s) => s.cancela).length, mensual: ps(vigentes.filter((s) => !s.cancela).reduce((a, s) => a + Math.round(ct(s.monto) / s.meses), 0)), proximos } : null,
      ia: { dolares: Math.round((medido + antes) * 10000) / 10000, medido: Math.round(medido * 10000) / 10000, antes: Math.round(antes * 100) / 100, desde: base.ajustes.ia_desde || null, porModelo: Object.values(porModelo).sort((a, b) => b.dolares - a.dolares), fallas: base.fallas.filter((f) => f.dia.slice(0, 7) === mes),
            preguntas: base.uso.filter((u) => u.mes === mes).reduce((a, u) => a + u.preguntas, 0), cuentas: cuentas.filter((c) => c.preguntas || c.ia).map((c) => ({ num: c.num, nombre: c.nombre, plan: c.plan, preguntas: c.preguntas, limite: c.limite, ia: c.ia })).sort((a, b) => b.ia - a.ia).slice(0, 12) },
      cambio, referidos: refs.map((x) => ({ ref: x.ref, ganado: x.ganado, pagado: x.pagado, saldo: x.saldo, clientes: x.clientes })), pendientes: pend.sort((a, b) => Number(Boolean(b.urge)) - Number(Boolean(a.urge))), tickets: base.tickets,
      // el libro del mes: cada venta (o regreso) con lo que cobro y lo que de verdad llego
      ventas: base.ventas.filter((v) => ["activo", "reembolsado", "esperando"].includes(v.estado) && (mesDe(v.fecha) === mes || (v.devueltoFecha && mesDe(v.devueltoFecha) === mes))).sort((a, b) => b.fecha - a.fecha).map(publica),
      pagosRef: base.pagosRef.filter((p) => mesDe(p.fecha) === mes), renovaron: renovaron(base.ventas, mes, hoy), actividad: base.actividad, nombres: Object.fromEntries(base.info.filter((i) => i.nombre).map((i) => [i.num, i.nombre])), avisosCel: avisosCel || null,
    });
  }

  if (r === "/panel/cuentas" && metodo === "GET") {
    const { base, lista } = await datos();
    let subs = null;
    if (env.STRIPE_SECRET_KEY) subs = await suscripciones(env).catch(() => null);
    const filas = filasCuentas({ lista, base, hoy, ahora, limites: LIMITES, equipos: EQUIPOS }).map((c) => {
      const s = c.sub && subs ? subs.find((x) => x.id === c.sub) : null, viva = s && ["active", "trialing", "past_due"].includes(s.estado);
      return { ...c, sub: undefined, auto: viva ? (s.cancela ? "cancela" : s.estado === "past_due" ? "fallo" : "si") : c.sub && !subs ? "?" : "no", proximo: viva && !s.cancela ? s.proximo : null };
    });
    return resp(200, { ok: true, hoy, cuentas: filas, libres: Object.keys(lista.codigos || {}).length - filas.length });
  }

  if (r === "/panel/cuenta" && metodo === "GET") {
    const n = nums(url.searchParams.get("num")); if (!n) return resp(400, { ok: false, mensaje: "Falta el número." });
    const { base, lista } = await datos(), d = await alCuaderno(env, "/pan/cuenta", { num: n });
    const c = filasCuentas({ lista, base, hoy, ahora, limites: LIMITES, equipos: EQUIPOS }).find((x) => x.num === n) || { num: n, ...estadoCuenta(n, lista, hoy, ahora) };
    return resp(200, { ok: true, hoy, cuenta: { ...c, sub: undefined }, pagos: base.ventas.filter((v) => v.num === n).sort((a, b) => b.fecha - a.fecha).map(publica), uso: d.uso, equipos: d.equipos, tickets: d.tickets, historial: d.historial });
  }

  if (r === "/panel/cuenta" && metodo === "POST") {
    const b = (await leer()) || {}, n = nums(b.num), accion = String(b.accion || "");
    if (!n) return resp(400, { ok: false, mensaje: "Falta el número de cuenta." });
    const { base, lista } = await datos(), e = estadoCuenta(n, lista, hoy, ahora), k = String(n);
    const existe = Object.values(lista.codigos || {}).map(Number).includes(n) || POOL[k];
    if (!existe) return resp(400, { ok: false, mensaje: `El código #${n} no existe.` });
    if ((lista.duenos || []).map(Number).includes(n) && accion !== "compu") return resp(400, { ok: false, mensaje: "Esa es una cuenta de dueño: no se cambia desde aquí." });
    const actual = (lista.vencen || {})[k] || null, pausa = (lista.pausados || {})[k] || null;
    let cambio = null, dice = "";
    if (accion === "pausar") {
      if (!actual || actual < hoy) return resp(400, { ok: false, mensaje: "Solo se pausa una cuenta activa." });
      cambio = { accion, valor: actual }; dice = `Pausada (tenía hasta el ${actual})`;
    } else if (accion === "reactivar") {
      const f = esFecha(b.valor) ? b.valor : pausa;
      if (!f || f < hoy) return resp(400, { ok: false, mensaje: "Pon hasta qué fecha queda activa." });
      cambio = { accion, valor: f }; dice = `Reactivada hasta el ${f}`;
    } else if (accion === "bloquear" || accion === "desbloquear") {
      if ((accion === "bloquear") === (e.estado === "bloqueada")) return resp(400, { ok: false, mensaje: accion === "bloquear" ? "Ya está bloqueada." : "No está bloqueada." });
      cambio = { accion }; dice = accion === "bloquear" ? "Bloqueada" : "Desbloqueada";
    } else if (accion === "plan") {
      if (!NOMBRES[b.valor]) return resp(400, { ok: false, mensaje: "Elige un plan." });
      cambio = { accion, valor: b.valor }; dice = `Cambió de ${NOMBRES[e.plan] || e.plan} a ${NOMBRES[b.valor]}`;
    } else if (accion === "dias" || accion === "fecha") {
      const d = parseInt(b.valor, 10);
      if (accion === "dias" && !(d && d >= -365 && d <= 400)) return resp(400, { ok: false, mensaje: "Pon cuántos días (de -365 a 400)." });
      const f = accion === "fecha" ? b.valor : sumarDias(d > 0 && (!actual || actual < hoy) ? hoy : actual || hoy, d);
      if (!esFecha(f) || f > sumarDias(hoy, 1100)) return resp(400, { ok: false, mensaje: "Esa fecha no sirve." });
      cambio = { accion: "fecha", valor: f }; dice = `Vence el ${f} (antes ${actual || "sin fecha"})`;
    } else if (accion === "compu") {
      cambio = { accion, valor: ahora }; dice = "Compu liberada";
    } else return resp(400, { ok: false, mensaje: "No conozco esa acción." });
    const x = await alCuaderno(env, "/pan/cambio", { num: n, ...cambio, dice, quien });
    return resp(x.ok ? 200 : 500, { ...x, dice });
  }

  if (r === "/panel/cuenta/info" && metodo === "POST") {
    const b = (await leer()) || {}, n = nums(b.num); if (!n) return resp(400, { ok: false, mensaje: "Falta el número." });
    return resp(200, await alCuaderno(env, "/pan/info", { num: n, nombre: limpio(b.nombre, 60), contacto: limpio(b.contacto, 80), nota: limpio(b.nota, 400) }));
  }

  if (r === "/panel/venta" && metodo === "POST") {
    const b = (await leer()) || {}, n = nums(b.num), monto = Math.round(Number(b.monto) * 100) / 100, plan = NOMBRES[b.plan] ? b.plan : null, meses = Math.min(12, Math.max(1, parseInt(b.meses, 10) || 1));
    const { lista } = await datos();
    if (!n || !Object.values(lista.codigos || {}).map(Number).includes(n)) return resp(400, { ok: false, mensaje: "Ese número de código no existe." });
    if (!(monto > 0 && monto < 1000000)) return resp(400, { ok: false, mensaje: "Pon cuánto te pagó." });
    if (!plan) return resp(400, { ok: false, mensaje: "Elige el plan." });
    const fecha = esFecha(b.fecha) && b.fecha <= hoy ? b.fecha : hoy, actual = (lista.vencen || {})[String(n)] || null;
    const vence = b.extender ? sumarMeses(actual && actual >= hoy ? actual : hoy, meses) : actual;
    const ref = String(b.ref || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
    const x = await alCuaderno(env, "/pan/venta_manual", { num: n, monto, plan, meses, ref, metodo: ["transferencia", "efectivo", "deposito"].includes(b.metodo) ? b.metodo : "transferencia", nota: limpio(b.nota, 160),
      fecha: fecha === hoy ? Date.now() : Date.parse(fecha + "T18:00:00Z"), vence, extender: Boolean(b.extender), renovar: b.renovar === undefined ? (actual ? true : null) : Boolean(b.renovar), quien });
    return resp(x.ok ? 200 : 400, x);
  }
  if (r === "/panel/venta/editar" && metodo === "POST") {
    const b = (await leer()) || {};
    return resp(200, await alCuaderno(env, "/pan/venta_editar", { id: nums(b.id), cuentaRef: b.cuentaRef === undefined ? null : b.cuentaRef ? 1 : 0, nota: b.nota === undefined ? null : limpio(b.nota, 160), quien }));
  }
  if (r === "/panel/venta/borrar" && metodo === "POST") {
    const x = await alCuaderno(env, "/pan/venta_borrar", { id: nums(((await leer()) || {}).id), quien });
    return resp(x.ok ? 200 : 400, x);
  }

  if (r === "/panel/referidos" && metodo === "GET") {
    const { base } = await datos();
    // para que las bases sean las reales, primero se concilian los meses que falten
    const con = [...new Set(base.ventas.filter((v) => v.ref && !v.manual && (v.neto === null || v.neto === undefined)).map((v) => mesDe(v.fecha)))].slice(0, 4);
    for (const m of con) await stripeDe(m, { ...base, cierres: [] });
    const refs = refsDe(base).map((x) => ({ ...x, meses: x.meses.map((m) => ({ ...m, items: m.items.map(publica), fuera: m.fuera.map((v) => ({ ...publica(v), motivo: v.motivo })) })).reverse() }));
    return resp(200, { ok: true, hoy, meta: CLIENTES_META, referidos: refs });
  }
  if (r === "/panel/referidos/pago" && metodo === "POST") {
    const b = (await leer()) || {};
    if (b.borrar) return resp(200, await alCuaderno(env, "/pan/ref_pago_borrar", { id: nums(b.borrar), quien }));
    const monto = Math.round(Number(b.monto) * 100) / 100, ref = String(b.ref || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
    if (!ref || !esMes(b.mes)) return resp(400, { ok: false, mensaje: "Falta el referido o el mes." });
    if (!(monto > 0 && monto < 10000000)) return resp(400, { ok: false, mensaje: "Pon cuánto le pagaste." });
    return resp(200, await alCuaderno(env, "/pan/ref_pago", { ref, mes: b.mes, monto, fecha: esFecha(b.fecha) && b.fecha !== hoy ? Date.parse(b.fecha + "T18:00:00Z") : Date.now(), nota: limpio(b.nota, 120), quien }));
  }
  // la oferta relampago: {pct, minutos} la prende (Stripe hace el descuento con un cupon), {apagar: true} la termina ya
  if (r === "/panel/oferta") {
    if (metodo === "POST") {
      const b = (await leer()) || {};
      if (b.apagar) await alCuaderno(env, "/pan/oferta_fin", { quien });
      else {
        const pct = Math.round(Number(b.pct) * 100) / 100, minutos = Math.round(Number(b.minutos));
        if (!(pct >= 1 && pct <= 50)) return resp(400, { ok: false, mensaje: "El descuento va de 1% a 50%." });
        if (!(minutos >= 1 && minutos <= 180)) return resp(400, { ok: false, mensaje: "Pon de 1 a 180 minutos." });
        let cupon;
        try { cupon = await cuponDe(env, pct); } catch (e) {
          console.log("cupon:", e && e.message);
          return resp(502, { ok: false, mensaje: /permission|403/.test(e.message) ? "Tu clave de Stripe no tiene permiso para crear cupones. No se prendió nada." : "Stripe no contestó, así que no se prendió nada. Intenta otra vez." });
        }
        await alCuaderno(env, "/pan/oferta_nueva", { pct, minutos, cupon, quien });
      }
    }
    return resp(200, { ...(await alCuaderno(env, "/pan/ofertas", {})), planes: PLANES_OFERTA });
  }
  if (r === "/panel/fijos" && metodo === "POST") {
    const b = (await leer()) || {};
    if (b.borrar) return resp(200, await alCuaderno(env, "/pan/fijo_borrar", { id: nums(b.borrar) }));
    if (b.terminar) return resp(200, await alCuaderno(env, "/pan/fijo_fin", { id: nums(b.terminar), hasta: mover(hoy.slice(0, 7), -1) }));
    const monto = Math.round(Number(b.monto) * 100) / 100, concepto = limpio(b.concepto, 120), dia = Math.min(28, Math.max(1, parseInt(b.dia, 10) || 1));
    if (!(monto > 0 && monto < 10000000)) return resp(400, { ok: false, mensaje: "Pon un monto mayor a 0." });
    if (concepto.length < 2) return resp(400, { ok: false, mensaje: "Pon en qué es el gasto." });
    return resp(200, await alCuaderno(env, "/pan/fijo_nuevo", { concepto, monto, dia, categoria: limpio(b.categoria, 20), desde: hoy.slice(0, 7) }));
  }
  if (r === "/panel/recalcular" && metodo === "POST") {
    const b = (await leer()) || {}; if (!esMes(b.mes)) return resp(400, { ok: false, mensaje: "Falta el mes." });
    return resp(200, await alCuaderno(env, "/pan/reabrir", { mes: b.mes }));
  }
  return null;
}

// lo que sale de una venta hacia el panel
function publica(v) {
  return { id: v.id, num: v.num, plan: v.plan, periodo: v.periodo, monto: v.monto, comision: v.comision, neto: v.neto, metodo: v.metodo || (v.manual ? "a mano" : v.oxxo ? "oxxo" : "card"), ref: v.ref, renovar: Boolean(v.renovar), estado: v.estado,
           fecha: v.fecha, vence: v.vence, manual: v.manual, auto: Boolean(v.sub), nota: v.nota || "", devuelto: v.devuelto || 0, devueltoFecha: v.devueltoFecha || null, cuentaRef: v.cuentaRef,
           ...(v.pct !== undefined ? { base: v.base, pct: v.pct, corte: v.corte, estimado: v.estimado } : {}) };
}

// ---------------------------------------------------------------- el cuaderno (Durable Object)

export function tablasPanel(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS ventas_x (id INTEGER PRIMARY KEY, cargo TEXT, comision REAL, neto REAL, metodo TEXT, pagado INTEGER, devuelto REAL DEFAULT 0, devuelto_fecha INTEGER, cuenta_ref INTEGER DEFAULT 1, nota TEXT)");
  sql.exec("CREATE TABLE IF NOT EXISTS cambios_x (id INTEGER PRIMARY KEY, accion TEXT, valor TEXT)");
  sql.exec("CREATE TABLE IF NOT EXISTS ia_dia (dia TEXT, modelo TEXT, version TEXT, llamadas INTEGER DEFAULT 0, tin INTEGER DEFAULT 0, tout INTEGER DEFAULT 0, tcache INTEGER DEFAULT 0, centavos REAL DEFAULT 0, PRIMARY KEY (dia, modelo, version))");
  sql.exec("CREATE TABLE IF NOT EXISTS ia_fallas (dia TEXT, modelo TEXT, status INTEGER, n INTEGER DEFAULT 0, ultimo INTEGER, PRIMARY KEY (dia, modelo, status))");
  sql.exec("CREATE TABLE IF NOT EXISTS cuentas_info (num INTEGER PRIMARY KEY, nombre TEXT, contacto TEXT, nota TEXT, actualizado INTEGER)");
  sql.exec("CREATE TABLE IF NOT EXISTS pagos_ref (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, mes TEXT, monto REAL, fecha INTEGER, nota TEXT)");
  sql.exec("CREATE TABLE IF NOT EXISTS fijos (id INTEGER PRIMARY KEY AUTOINCREMENT, concepto TEXT, monto REAL, dia INTEGER, categoria TEXT, desde TEXT, hasta TEXT)");
  sql.exec("CREATE TABLE IF NOT EXISTS cierres (mes TEXT PRIMARY KEY, datos TEXT, fecha INTEGER)");
  sql.exec("CREATE TABLE IF NOT EXISTS bitacora (id INTEGER PRIMARY KEY AUTOINCREMENT, num INTEGER, accion TEXT, dice TEXT, quien TEXT, fecha INTEGER)");
  sql.exec("CREATE TABLE IF NOT EXISTS ajustes (k TEXT PRIMARY KEY, v TEXT)");
  sql.exec("CREATE TABLE IF NOT EXISTS movs_x (id INTEGER PRIMARY KEY, categoria TEXT)");
  sql.exec("CREATE TABLE IF NOT EXISTS ofertas (id INTEGER PRIMARY KEY AUTOINCREMENT, pct REAL, inicio INTEGER, fin INTEGER, cupon TEXT, quien TEXT)");
  sql.exec("CREATE TABLE IF NOT EXISTS ventas_oferta (sesion TEXT PRIMARY KEY, oferta INTEGER)");
  // hasta hoy la IA se contaba con precios viejos (mas caros): eso se deja aparte y desde aqui va con los oficiales, por modelo
  if (!sql.exec("SELECT v FROM ajustes WHERE k = 'ia_desde'").toArray().length) {
    for (const f of sql.exec("SELECT mes, SUM(centavos) AS c FROM uso GROUP BY mes").toArray()) if (f.mes) sql.exec("INSERT OR IGNORE INTO ajustes (k, v) VALUES (?, ?)", "ia_antes:" + f.mes, String(f.c || 0));
    sql.exec("INSERT OR IGNORE INTO ajustes (k, v) VALUES ('ia_desde', ?)", diaDe(Date.now()));
  }
}

const VENTAS = `SELECT v.id, v.sesion, v.num, v.renovar, v.cliente, v.sub, v.pi, v.correo, v.oxxo, v.plan, v.periodo, v.monto, v.ref, v.estado, v.vence, v.creado, v.actualizado,
  v.sesion LIKE 'manual-%' AS manual, x.cargo, x.comision, x.neto, x.metodo, x.pagado, COALESCE(x.pagado, v.creado) AS fecha, COALESCE(x.devuelto, 0) AS devuelto, x.devuelto_fecha AS devueltoFecha, COALESCE(x.cuenta_ref, 1) AS cuentaRef, x.nota
  FROM ventas v LEFT JOIN ventas_x x ON x.id = v.id`;

export const metodosPanel = {
  ventasTodas(donde = "", ...a) {
    return this.sql.exec(`${VENTAS} ${donde} ORDER BY v.id`, ...a).toArray().map((v) => ({ ...v, manual: Boolean(v.manual), devueltoParcial: v.estado === "activo" ? v.devuelto : 0 }));
  },
  extra(id, campos) {                      // guarda algo de una venta (una fila por venta)
    this.sql.exec("INSERT OR IGNORE INTO ventas_x (id) VALUES (?)", id);
    for (const [k, v] of Object.entries(campos)) {
      if (!["cargo", "comision", "neto", "metodo", "pagado", "devuelto", "devuelto_fecha", "cuenta_ref", "nota"].includes(k) || v === undefined) continue;
      this.sql.exec(`UPDATE ventas_x SET ${k} = ? WHERE id = ?`, v, id);
    }
  },
  apunta(num, accion, dice, quien) { this.sql.exec("INSERT INTO bitacora (num, accion, dice, quien, fecha) VALUES (?, ?, ?, ?, ?)", num || 0, accion, dice, quien || "", Date.now()); },
  // los cambios de la lista que faltan de publicar, con su accion. La pagina tarda un par de minutos en ensenar lo que ya
  // se publico: para el panel (desde) se incluyen tambien los recien publicados, y asi siempre se ve como va a quedar
  cambiosPendientes(desde) {
    return this.sql.exec("SELECT c.id, c.num, c.vence, c.plan, c.hecho, c.creado, x.accion, x.valor FROM cambios c LEFT JOIN cambios_x x ON x.id = c.id WHERE c.hecho = 0 OR c.creado > ? ORDER BY c.id", desde || 9e15).toArray();
  },
  pan(accion, b) {
    const ahora = Date.now();
    switch (accion) {
      case "base": {
        const desde = diaDe(ahora - 400 * DIA), t = this.uno("SELECT SUM(CASE WHEN estado = 'abierto' THEN 1 ELSE 0 END) AS abiertos, SUM(nuevo_dueno) AS nuevos FROM tickets") || {};
        return { ok: true, ventas: this.ventasTodas(), pendientes: this.cambiosPendientes(ahora - 10 * 60000),
          movimientos: this.sql.exec("SELECT m.id, m.mes, m.tipo, m.concepto, m.monto, m.fecha, x.categoria FROM movimientos m LEFT JOIN movs_x x ON x.id = m.id ORDER BY m.fecha DESC, m.id DESC").toArray(),
          fijos: this.sql.exec("SELECT id, concepto, monto, dia, categoria, desde, hasta FROM fijos ORDER BY dia, id").toArray(), meses: this.sql.exec("SELECT mes, examenes FROM meses").toArray(),
          pagosRef: this.sql.exec("SELECT id, ref, mes, monto, fecha, nota FROM pagos_ref ORDER BY fecha").toArray(), cierres: this.sql.exec("SELECT mes, datos FROM cierres").toArray(),
          ia: this.sql.exec("SELECT dia, modelo, version, llamadas, tin, tout, tcache, centavos FROM ia_dia WHERE dia >= ? ORDER BY dia", desde).toArray(), fallas: this.sql.exec("SELECT dia, modelo, status, n, ultimo FROM ia_fallas WHERE dia >= ? ORDER BY dia", diaDe(ahora - 40 * DIA)).toArray(),
          preguntas: this.sql.exec("SELECT dia, SUM(preguntas) AS preguntas, COUNT(DISTINCT num) AS personas FROM dia WHERE dia >= ? GROUP BY dia ORDER BY dia", desde).toArray(), personas7: (this.uno("SELECT COUNT(DISTINCT num) AS n FROM dia WHERE dia > ?", diaDe(ahora - 7 * DIA)) || {}).n || 0,
          uso: this.sql.exec("SELECT num, mes, preguntas, llamadas, centavos FROM uso WHERE num > 0").toArray(), equipos: this.sql.exec("SELECT num, COUNT(*) AS n, MIN(primero) AS primero, MAX(ultimo) AS ultimo FROM equipos GROUP BY num").toArray(),
          info: this.sql.exec("SELECT num, nombre, contacto, nota FROM cuentas_info").toArray(), ajustes: Object.fromEntries(this.sql.exec("SELECT k, v FROM ajustes").toArray().map((x) => [x.k, x.v])), perfiles: (this.uno("SELECT COUNT(*) AS n FROM perfiles") || {}).n || 0,
          actividad: this.sql.exec("SELECT num, accion, dice, fecha FROM bitacora ORDER BY id DESC LIMIT 14").toArray(), tickets: { abiertos: t.abiertos || 0, nuevos: t.nuevos || 0 } };
      }
      case "cuenta":
        return { ok: true, uso: this.sql.exec("SELECT mes, preguntas, llamadas, centavos FROM uso WHERE num = ? ORDER BY mes", b.num).toArray(), equipos: this.sql.exec("SELECT primero, ultimo FROM equipos WHERE num = ? ORDER BY ultimo DESC", b.num).toArray(),
          tickets: this.sql.exec("SELECT DISTINCT t.id, t.tipo, t.estado, t.actualizado FROM tickets t LEFT JOIN vinculos k ON k.quien = t.quien WHERE t.num = ? OR k.num = ? ORDER BY t.actualizado DESC LIMIT 12", b.num, b.num).toArray(),
          historial: this.sql.exec("SELECT accion, dice, fecha FROM bitacora WHERE num = ? ORDER BY id DESC LIMIT 30", b.num).toArray() };
      case "info":
        this.sql.exec("INSERT INTO cuentas_info (num, nombre, contacto, nota, actualizado) VALUES (?, ?, ?, ?, ?) ON CONFLICT(num) DO UPDATE SET nombre = excluded.nombre, contacto = excluded.contacto, nota = excluded.nota, actualizado = excluded.actualizado", b.num, b.nombre || "", b.contacto || "", b.nota || "", ahora);
        return { ok: true };
      case "cambio": {
        if (b.accion === "compu") {              // la compu se suelta al instante; la lista tambien se actualiza
          this.sql.exec("DELETE FROM equipos WHERE num = ?", b.num); this.sql.exec("INSERT OR REPLACE INTO reinicios (num, marca) VALUES (?, ?)", b.num, String(b.valor));
        }
        this.pendiente(b.num, b.accion === "fecha" ? b.valor : null, b.accion === "plan" ? b.valor : null, ahora);
        const id = this.uno("SELECT MAX(id) AS id FROM cambios").id;
        this.sql.exec("INSERT OR REPLACE INTO cambios_x (id, accion, valor) VALUES (?, ?, ?)", id, b.accion, b.valor || null);
        this.apunta(b.num, b.accion, b.dice, b.quien);
        return { ok: true };
      }
      case "venta_manual": {
        const antes = this.uno("SELECT id FROM ventas WHERE num = ? AND estado IN ('activo', 'reembolsado') LIMIT 1", b.num), orig = b.ref ? null : this.uno("SELECT ref FROM ventas WHERE num = ? AND ref != '' ORDER BY id LIMIT 1", b.num);
        this.sql.exec(`INSERT INTO ventas (sesion, num, renovar, cliente, sub, pi, correo, ultimos4, oxxo, ficha, plan, periodo, monto, ref, estado, vence, creado, actualizado) VALUES (?, ?, ?, '', '', '', '', '', '', '', ?, ?, ?, ?, 'activo', ?, ?, ?)`,
                      `manual-${b.num}-${ahora}`, b.num, b.renovar === undefined || b.renovar === null ? (antes ? 1 : 0) : b.renovar ? 1 : 0, b.plan, b.meses, b.monto, b.ref || (orig && orig.ref) || "", b.vence || null, b.fecha, ahora);
        const id = this.uno("SELECT MAX(id) AS id FROM ventas").id;
        this.extra(id, { metodo: b.metodo, nota: b.nota || null, pagado: b.fecha });
        if (b.extender && b.vence) this.pendiente(b.num, b.vence, b.plan, ahora);
        this.apunta(b.num, "pago", `Pago a mano de $${b.monto} (${b.metodo})${b.extender ? `, activa hasta el ${b.vence}` : ""}`, b.quien);
        return { ok: true, id, vence: b.vence };
      }
      case "venta_editar": {
        const v = this.uno("SELECT id, num FROM ventas WHERE id = ?", b.id); if (!v) return { ok: false, mensaje: "Esa venta no existe." };
        if (b.cuentaRef !== null && b.cuentaRef !== undefined) { this.extra(v.id, { cuenta_ref: b.cuentaRef }); this.apunta(v.num, "comision", b.cuentaRef ? "Esta venta sí cuenta para comisión" : "Esta venta no cuenta para comisión", b.quien); }
        if (b.nota !== null && b.nota !== undefined) this.extra(v.id, { nota: b.nota });
        return { ok: true };
      }
      case "venta_borrar": {
        const v = this.uno("SELECT id, num, monto, sesion FROM ventas WHERE id = ?", b.id);
        if (!v || !/^manual-\d+-\d+$/.test(v.sesion)) return { ok: false, mensaje: "Solo se borran los pagos que anotaste a mano." };
        this.sql.exec("DELETE FROM ventas WHERE id = ?", v.id); this.sql.exec("DELETE FROM ventas_x WHERE id = ?", v.id); this.apunta(v.num, "borrar", `Borraste un pago a mano de $${v.monto}`, b.quien);
        return { ok: true };
      }
      case "ref_pago":
        this.sql.exec("INSERT INTO pagos_ref (ref, mes, monto, fecha, nota) VALUES (?, ?, ?, ?, ?)", b.ref, b.mes, b.monto, b.fecha, b.nota || ""); this.apunta(0, "referido", `Pago a ${b.ref} de $${b.monto} (corte ${b.mes})`, b.quien);
        return { ok: true };
      case "ref_pago_borrar": this.sql.exec("DELETE FROM pagos_ref WHERE id = ?", b.id); return { ok: true };
      case "fijo_nuevo": this.sql.exec("INSERT INTO fijos (concepto, monto, dia, categoria, desde) VALUES (?, ?, ?, ?, ?)", b.concepto, b.monto, b.dia, b.categoria || null, b.desde); return { ok: true };
      case "fijo_fin": this.sql.exec("UPDATE fijos SET hasta = ? WHERE id = ?", b.hasta, b.id); return { ok: true };
      case "fijo_borrar": this.sql.exec("DELETE FROM fijos WHERE id = ?", b.id); return { ok: true };
      case "concilia": for (const p of b.pares || []) this.extra(p.id, { cargo: p.cargo, comision: p.comision, neto: p.neto, metodo: p.metodo || undefined, pagado: p.pagado || undefined }); return { ok: true };
      case "cierre": this.sql.exec("INSERT OR REPLACE INTO cierres (mes, datos, fecha) VALUES (?, ?, ?)", b.mes, b.datos, ahora); return { ok: true };
      case "reabrir": this.sql.exec("DELETE FROM cierres WHERE mes = ?", b.mes); return { ok: true };
      case "ajuste": if (b.v !== undefined) this.sql.exec("INSERT OR REPLACE INTO ajustes (k, v) VALUES (?, ?)", b.k, String(b.v)); return { ok: true, v: (this.uno("SELECT v FROM ajustes WHERE k = ?", b.k) || {}).v || null };
      case "falla": this.sql.exec("INSERT INTO ia_fallas (dia, modelo, status, n, ultimo) VALUES (?, ?, ?, 1, ?) ON CONFLICT (dia, modelo, status) DO UPDATE SET n = n + 1, ultimo = excluded.ultimo", b.dia, b.modelo, b.status || 0, ahora); return { ok: true };
      case "oferta_activa": return { ok: true, oferta: this.uno("SELECT id, pct, inicio, fin, cupon FROM ofertas WHERE inicio <= ? AND fin > ? ORDER BY id DESC LIMIT 1", ahora, ahora - (b.gracia || 0)) || null };
      case "ofertas":
        return { ok: true, ahora, ofertas: this.sql.exec("SELECT o.id, o.pct, o.inicio, o.fin, COUNT(v.id) AS ventas, COALESCE(SUM(v.monto), 0) AS monto FROM ofertas o LEFT JOIN ventas_oferta x ON x.oferta = o.id LEFT JOIN ventas v ON v.sesion = x.sesion AND v.estado = 'activo' GROUP BY o.id ORDER BY o.id DESC LIMIT 12").toArray() };
      case "oferta_nueva":                      // solo corre una a la vez
        this.sql.exec("UPDATE ofertas SET fin = ? WHERE fin > ?", ahora, ahora);
        this.sql.exec("INSERT INTO ofertas (pct, inicio, fin, cupon, quien) VALUES (?, ?, ?, ?, ?)", b.pct, ahora, ahora + b.minutos * 60000, b.cupon, b.quien || "");
        this.apunta(0, "oferta", `Prendiste la oferta de ${b.pct}% por ${b.minutos} min`, b.quien);
        return { ok: true };
      case "oferta_fin":
        if (this.uno("SELECT id FROM ofertas WHERE fin > ?", ahora)) { this.sql.exec("UPDATE ofertas SET fin = ? WHERE fin > ?", ahora, ahora); this.apunta(0, "oferta", "Apagaste la oferta antes de tiempo", b.quien); }
        return { ok: true };
      default: return { ok: false, status: 404, mensaje: "No existe." };
    }
  },
};
