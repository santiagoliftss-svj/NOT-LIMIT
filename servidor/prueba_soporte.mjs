// Pruebas de cuentas, soporte, tickets, avisos y panel (sin Google, Claude, ntfy ni GitHub de verdad):
//   NL_MAESTRA=prueba-maestra NL_POOL_N=30 python servidor/generar_pool.py && node --experimental-sqlite servidor/prueba_soporte.mjs
import { DatabaseSync } from "node:sqlite";
import worker, { Cuentas, normalizar, rapida } from "./worker.js";
import { codigoDe } from "./pagos.js";
import { sha } from "./soporte.js";

let reloj = Date.parse("2026-12-07T22:00:00Z");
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
const cuaderno = new Cuentas({ storage: { sql: sqlFalso(), setAlarm: () => {} } }, {});
const ctx = { pend: [], waitUntil(p) { this.pend.push(p); } };
const CLIENT_ID = "123-prueba.apps.googleusercontent.com";
const C = { pro: "NL-TEST-PRO0-0001", due: "NL-TEST-DUE0-0007", blo: "NL-TEST-BL00-0006" };
const prueba = {};
prueba[await rapida(normalizar(C.pro))] = [901, "huella901"];
prueba[await rapida(normalizar(C.due))] = [300, "huella300"];
prueba[await rapida(normalizar(C.blo))] = [906, "huella906"];
const env = {
  LISTA_URL: "https://lista.prueba/licencias.json", HUELLAS_PRUEBA: JSON.stringify(prueba),
  GOOGLE_CLIENT_ID: CLIENT_ID, DUENOS: "santiago.liftss@gmail.com", NL_MAESTRA: "prueba-maestra",
  CLAUDE_KEY: "sk-ant-prueba", CLAUDE_URL: "https://claude.prueba", GH_TOKEN_LISTA: "ghp_x",
  STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x",
  CUENTAS: { idFromName: () => "todas", get: () => ({ fetch: (u, i) => cuaderno.fetch(new Request(u, i)) }) },
};
const lista = { vencen: { 901: "2027-01-01", 300: "2099-12-31", 1001: "2027-01-07", 906: "2027-01-01" }, planes: { 901: "pro", 1001: "exclusive" },
                duenos: [300], bloqueadas: ["huella906"] };

// llaves de Google de mentiras (RS256)
const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = await crypto.subtle.exportKey("jwk", par.publicKey);
const b64u = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function jwtGoogle(datos, { kid = "k1", llave = par.privateKey } = {}) {
  const cab = b64u(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const cuerpo = b64u(JSON.stringify({ iss: "https://accounts.google.com", aud: CLIENT_ID, exp: Date.now() / 1000 + 3600, email_verified: true, ...datos }));
  const firma = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", llave, new TextEncoder().encode(cab + "." + cuerpo));
  return cab + "." + cuerpo + "." + b64u(firma);
}

const avisosCel = [];
const pedidosIA = [];
const sesionesStripe = [];
let respuestaIA = "Abre el .dmg y arrastra NO LIMIT a Aplicaciones.";
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "max-age=600" } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.startsWith("https://lista.prueba/")) return json(lista);
  if (url === "https://www.googleapis.com/oauth2/v3/certs") return json({ keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] });
  if (url.startsWith("https://claude.prueba/")) { pedidosIA.push(JSON.parse(init.body)); return json({ content: [{ type: "text", text: respuestaIA }] }); }
  if (url.startsWith("https://ntfy.sh/")) { avisosCel.push({ url, body: String(init.body), h: init.headers }); return json({}); }
  if (url.startsWith("https://api.github.com/repos/santiagoliftss-svj/NOT-LIMIT/releases")) {
    return json([{ tag_name: "v2.18.0", body: "## Arreglos\n- Mac Neo", published_at: "2026-12-06T10:00:00Z" }, { tag_name: "mac-beta", body: "" }]);
  }
  if (url.startsWith("https://api.stripe.com/v1/prices")) {
    return json({ data: [{ id: "price_p", currency: "mxn", unit_amount: 31900, recurring: { interval: "month" },
                           product: { id: "prod_p", name: "NO LIMIT Pro", active: true, default_price: "price_p" } }] });
  }
  if (url.startsWith("https://api.stripe.com/v1/checkout/sessions")) {
    sesionesStripe.push(Object.fromEntries(new URLSearchParams(String(init.body))));
    return json({ id: "cs_test_zzzzzzzzzz", url: "https://checkout.stripe.com/x" });
  }
  throw new Error("fetch inesperado " + url);
};

let fallas = 0;
function ver(nombre, cond, extra = "") {
  console.log(`${cond ? "ok   " : "FALLA"} ${nombre}${cond ? "" : "  " + extra}`);
  if (!cond) fallas++;
}
async function pedir(ruta, { metodo = "GET", cuerpo, token, llave, ip = "1.1.1.1" } = {}) {
  const h = { "content-type": "application/json", "cf-connecting-ip": ip };
  if (token) h.authorization = "Bearer " + token;
  if (llave) h["x-nl-llave"] = llave;
  const r = await worker.fetch(new Request("https://srv" + ruta, { method: metodo, headers: h, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) }), env, ctx);
  await Promise.all(ctx.pend.splice(0));
  const t = await r.text();
  let j = null;
  try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, t, h: r.headers };
}

// ---------------------------------------------------------------- Google
let r = await pedir("/cuenta/google", { metodo: "POST", cuerpo: { credential: await jwtGoogle({ email: "Cliente@Gmail.com", name: "Cliente Uno", picture: "https://foto" }) } });
ver("entrar con Google", r.status === 200 && /^[0-9a-f]{64}$/.test(r.j.token), r.t);
const tCliente = r.j.token;
r = await pedir("/cuenta/google", { metodo: "POST", cuerpo: { credential: await jwtGoogle({ email: "x@gmail.com", aud: "otro" }) } });
ver("token de otra app -> 401", r.status === 401);
r = await pedir("/cuenta/google", { metodo: "POST", cuerpo: { credential: await jwtGoogle({ email: "x@gmail.com", email_verified: false }) } });
ver("correo sin verificar -> 401", r.status === 401);
const otra = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign"]);
r = await pedir("/cuenta/google", { metodo: "POST", cuerpo: { credential: await jwtGoogle({ email: "x@gmail.com" }, { llave: otra.privateKey }) } });
ver("firma falsa -> 401", r.status === 401);
r = await pedir("/cuenta/google", { metodo: "POST", cuerpo: { credential: await jwtGoogle({ email: "x@gmail.com", exp: Date.now() / 1000 - 600 }) } });
ver("token vencido -> 401", r.status === 401);

// su compra con Stripe (mismo correo) aparece sola en su cuenta
cuaderno.sql.exec(`INSERT INTO ventas (sesion, num, renovar, cliente, sub, pi, correo, ultimos4, oxxo, ficha, plan, periodo, monto, ref, estado, vence, creado, actualizado)
                   VALUES ('cs_1', 1001, 0, 'cus_1', 'sub_1', '', 'cliente@gmail.com', '4242', '', '', 'exclusive', 1, 529, 'ANDRE-QRO', 'activo', '2027-01-07', ?, ?)`, reloj, reloj);
r = await pedir("/cuenta/yo", { token: tCliente });
ver("mi cuenta: perfil de Google", r.j.perfil.tipo === "google" && r.j.perfil.correo === "cliente@gmail.com" && r.j.perfil.nombre === "Cliente Uno", r.t);
ver("mi cuenta: su codigo comprado, completo", r.j.codigos.length === 1 && r.j.codigos[0].num === 1001 && r.j.codigos[0].codigo === (await codigoDe("prueba-maestra", 1001)) && r.j.codigos[0].activo === true, r.t);
ver("mi cuenta: tiene cobro automatico", r.j.suscripcion === true && r.j.dueno === false && r.j.tutorial === false);
r = await pedir("/cuenta/vincular", { metodo: "POST", token: tCliente, cuerpo: { codigo: C.pro } });
ver("vincular un codigo que ya tenia", r.status === 200 && r.j.num === 901);
r = await pedir("/cuenta/yo", { token: tCliente });
ver("ya salen los 2 (el viejo sin mostrar el codigo)", r.j.codigos.length === 2 && r.j.codigos.find((c) => c.num === 901).codigo === null, r.t);
await pedir("/cuenta/tutorial", { metodo: "POST", token: tCliente });
r = await pedir("/cuenta/yo", { token: tCliente });
ver("tutorial visto se guarda en la cuenta", r.j.tutorial === true);
r = await pedir("/cuenta/yo", { token: "f".repeat(64) });
ver("token falso -> 401", r.status === 401);

// pagar con la cuenta de Google: el correo va a Stripe
r = await pedir("/pago/crear", { metodo: "POST", token: tCliente, cuerpo: { plan: "pro", periodo: 1, auto: true } });
ver("pagar con sesion de Google manda su correo a Stripe", r.status === 200 && sesionesStripe.at(-1).customer_email === "cliente@gmail.com", r.t);

// ---------------------------------------------------------------- con codigo
r = await pedir("/cuenta/codigo", { metodo: "POST", cuerpo: { codigo: C.pro } });
const tCodigo = r.j.token;
ver("entrar con codigo", r.status === 200 && tCodigo);
r = await pedir("/cuenta/yo", { token: tCodigo });
ver("mi cuenta con codigo", r.j.perfil.tipo === "codigo" && r.j.perfil.num === 901 && r.j.codigos[0].num === 901 && r.j.codigos[0].activo, r.t);
r = await pedir("/cuenta/codigo", { metodo: "POST", cuerpo: { codigo: C.blo } });
ver("codigo bloqueado no entra", r.status === 401);
r = await pedir("/cuenta/codigo", { metodo: "POST", cuerpo: { codigo: "NL-ZZZZ-ZZZZ-ZZZZ" } });
ver("codigo que no existe no entra", r.status === 401);

// ---------------------------------------------------------------- asistente
r = await pedir("/soporte/chat", { metodo: "POST", cuerpo: { mensajes: [{ de: "yo", texto: "como instalo en mac" }] } });
ver("el asistente contesta", r.status === 200 && /dmg/.test(r.j.texto) && r.j.ticket === false, r.t);
ver("con las instrucciones de soporte y con Haiku", /asistente de soporte de NO LIMIT/.test(pedidosIA.at(-1).system) && pedidosIA.at(-1).model === "claude-haiku-5-5");
ver("las reglas incluyen no ayudar con examenes vigilados", /LockDown Browser/.test(pedidosIA.at(-1).system));
respuestaIA = "Eso lo tiene que revisar una persona. [TICKET]";
r = await pedir("/soporte/chat", { metodo: "POST", cuerpo: { mensajes: [{ de: "ia", texto: "hola" }, { de: "yo", texto: "pague y no me llego" }] } });
ver("cuando necesita persona, sugiere ticket (sin mostrar la marca)", r.j.ticket === true && !/\[TICKET\]/.test(r.j.texto) && pedidosIA.at(-1).messages[0].role === "user", r.t);
r = await pedir("/soporte/chat", { metodo: "POST", cuerpo: { mensajes: [] } });
ver("sin pregunta -> 400", r.status === 400);
for (let i = 0; i < 26; i++) r = await pedir("/soporte/chat", { metodo: "POST", ip: "7.7.7.7", cuerpo: { mensajes: [{ de: "yo", texto: "hola " + i }] } });
ver("muchas preguntas seguidas -> 429", r.status === 429, r.t);

// ---------------------------------------------------------------- tickets
r = await pedir("/soporte/tickets", { metodo: "POST", cuerpo: { tipo: "Pago o código", texto: "pague y no me llego el codigo" } });
ver("sin sesion y sin contacto -> 400", r.status === 400);
r = await pedir("/soporte/tickets", { metodo: "POST", cuerpo: { tipo: "Pago o código", texto: "pague y no me llego el codigo", contacto: "@juan", imagen: "data:image/jpeg;base64,AAAA" } });
ver("ticket sin cuenta: regresa su llave", r.status === 200 && r.j.id === 1 && r.j.llave, r.t);
const llave1 = r.j.llave;
ver("al dueno le llega aviso al cel (ntfy)", avisosCel.length === 1 && /ntfy\.sh\/nolimit-[0-9a-f]{24}$/.test(avisosCel[0].url) && /@juan/.test(avisosCel[0].body) && avisosCel[0].h.Click.endsWith("#panel/ticket/1"), JSON.stringify(avisosCel));
r = await pedir("/soporte/tickets/1");
ver("sin llave no se ve", r.status === 404);
r = await pedir("/soporte/tickets/1", { llave: llave1 });
ver("con su llave ve su ticket y su captura", r.status === 200 && r.j.mensajes.length === 1 && r.j.mensajes[0].imagen.startsWith("data:image") && r.j.ticket.contacto === undefined, r.t);
r = await pedir("/soporte/tickets", { metodo: "POST", token: tCliente, cuerpo: { tipo: "Mac", texto: "no abre en mi mac neo" } });
ver("ticket con cuenta", r.status === 200 && r.j.id === 2 && r.j.llave === null);
r = await pedir("/soporte/tickets", { token: tCliente });
ver("mis tickets", r.j.tickets.length === 1 && r.j.tickets[0].id === 2);
r = await pedir("/soporte/tickets/1", { token: tCliente });
ver("no ve tickets de otros", r.status === 404);

// ---------------------------------------------------------------- panel del dueno
r = await pedir("/panel/resumen", { token: tCliente });
ver("un cliente no entra al panel", r.status === 403);
r = await pedir("/cuenta/google", { metodo: "POST", cuerpo: { credential: await jwtGoogle({ email: "santiago.liftss@gmail.com", name: "Santiago" }) } });
const tDueno = r.j.token;
r = await pedir("/cuenta/yo", { token: tDueno });
ver("el dueno (Google) es dueno", r.j.dueno === true);
r = await pedir("/cuenta/codigo", { metodo: "POST", cuerpo: { codigo: C.due } });
const tDuenoCod = r.j.token;
r = await pedir("/panel/resumen", { token: tDuenoCod });
ver("el dueno tambien entra con su codigo de dueno", r.status === 200);

// ---------------------------------------------------------------- opiniones: el dueno con su sesion, sin mandar codigo
{
  const cli = await pedir("/cuenta/google", { metodo: "POST", cuerpo: { credential: await jwtGoogle({ email: "otro.cliente@gmail.com", name: "Otro" }) } });
  let o = await pedir("/opiniones", { metodo: "POST", ip: "9.9.9.9", cuerpo: { nombre: "Prueba", estrellas: 5, texto: "Muy buena la app" } });
  ver("se publica una opinion", o.status === 200 && o.j.ok, o.t);
  o = await pedir("/opiniones", { token: tDueno }); const id = o.j.opiniones[0].id;
  ver("opiniones: la sesion de Google del dueno vale", o.j.dueno === true, o.t);
  o = await pedir("/opiniones", { token: tDuenoCod }); ver("opiniones: la sesion por codigo del dueno vale", o.j.dueno === true, o.t);
  for (const [n, t] of [["sin sesion", undefined], ["un cliente", cli.j.token], ["una sesion inventada", "f".repeat(64)]]) {
    o = await pedir("/opiniones", { token: t }); ver("opiniones: " + n + " no es dueno", o.status === 200 && !o.j.dueno, o.t);
    o = await pedir("/opiniones/responder", { metodo: "POST", token: t, cuerpo: { id, texto: "hackeo", dueno: true } }); ver("opiniones: " + n + " no puede responder", o.status >= 400 && !o.j.ok, o.t);
    o = await pedir("/opiniones/borrar", { metodo: "POST", token: t, cuerpo: { id, dueno: true } }); ver("opiniones: " + n + " no puede borrar", o.status >= 400 && !o.j.ok, o.t);
  }
  o = await pedir("/opiniones/responder", { metodo: "POST", token: tDueno, cuerpo: { id, texto: "Gracias" } }); ver("el dueno responde con su sesion", o.status === 200 && o.j.ok, o.t);
  o = await pedir("/opiniones"); ver("la respuesta sale para todos", o.j.opiniones[0].respuesta === "Gracias" && !o.j.dueno, o.t);
}
r = await pedir("/panel/resumen", { token: tDueno });
ver("resumen: activos, ventas, tickets, referidos", r.j.activos === 4 && r.j.ventasMes === 3 && r.j.ingresosMes === 529 + 499 * 2 && r.j.ticketsNuevos === 2
    && r.j.referidos.some((x) => x.ref === "ANDRE-QRO") && r.j.referidos.some((x) => x.ref === "ANDRE" && x.ventas === 2 && x.total === 998) && r.j.cuentas >= 2 && /ntfy\.sh/.test(r.j.avisosCel), r.t);
ver("las ventas a mano del #15 y el #16 cuentan para ANDRE", ["15", "16"].every((n) => (r.j.refDetalle || []).some((x) => x.ref === "ANDRE"
    && x.num === Number(n) && x.monto === 499 && x.manual === 1 && x.estado === "activo")), JSON.stringify(r.j.refDetalle));
ver("corte del referido: plan, monto, nueva o renovacion y estado", (r.j.refDetalle || []).some((x) => x.ref === "ANDRE-QRO" && x.plan === "exclusive"
    && x.monto === 529 && x.renovar === 0 && x.estado === "activo" && x.auto === 1), JSON.stringify(r.j.refDetalle));

// ---------------------------------------------------------------- finanzas
{
  const cerca = (a, b) => Math.abs(a - b) < 0.02;
  let f = await pedir("/panel/finanzas?mes=2026-12", { token: tDueno });
  ver("finanzas: mes de examenes, ventas de Stripe estimadas y a mano", f.status === 200 && f.j.examenes === true && f.j.stripe.estimado
      && f.j.stripe.cobrado === 529 && cerca(f.j.stripe.comisiones, 26.67) && f.j.ventasAMano.total === 998 && f.j.ingresosAnotados === 399 && f.j.gastos === 190, f.t);
  const andre = (f.j.referidos || []).find((x) => x.ref === "ANDRE");
  ver("finanzas: Andre en examenes con menos de 35 -> 30%", andre && andre.clientes === 2 && cerca(andre.pagar, 299.4), JSON.stringify(f.j.referidos));
  ver("finanzas: ganancia = neto + a mano + ingresos - referidos - gastos", cerca(f.j.ganancia, 502.33 + 998 + 399 - 299.4 - 150.7 - 190), String(f.j.ganancia));
  let r2 = await pedir("/panel/finanzas/mov", { metodo: "POST", token: tDueno, cuerpo: { mes: "2026-12", tipo: "gasto", concepto: "Crédito de Claude", monto: 95 } });
  f = await pedir("/panel/finanzas?mes=2026-12", { token: tDueno });
  ver("finanzas: anotar un gasto lo resta", r2.status === 200 && f.j.gastos === 285, f.t);
  const nuevo = f.j.movimientos.find((x) => x.concepto === "Crédito de Claude");
  await pedir("/panel/finanzas/mov", { metodo: "POST", token: tDueno, cuerpo: { borrar: nuevo.id } });
  await pedir("/panel/finanzas/examenes", { metodo: "POST", token: tDueno, cuerpo: { mes: "2026-12", si: false } });
  f = await pedir("/panel/finanzas?mes=2026-12", { token: tDueno });
  const andre2 = f.j.referidos.find((x) => x.ref === "ANDRE");
  ver("finanzas: borrar gasto y mes normal -> 25%", f.j.gastos === 190 && f.j.examenes === false && cerca(andre2.pagar, 249.5), f.t);
  r2 = await pedir("/panel/finanzas/mov", { metodo: "POST", token: tDueno, cuerpo: { tipo: "gasto", concepto: "x", monto: -5 } });
  ver("finanzas: monto invalido -> 400", r2.status === 400);
  r2 = await pedir("/panel/finanzas?mes=2026-12", {});
  ver("finanzas: sin ser dueno no se ve", r2.status === 401 || r2.status === 403);
  await pedir("/panel/finanzas/examenes", { metodo: "POST", token: tDueno, cuerpo: { mes: "2026-12", si: true } });
}
r = await pedir("/panel/clientes", { token: tDueno });
const c1001 = r.j.clientes.find((c) => c.num === 1001);
ver("clientes: con correo, referido y origen", c1001 && c1001.correo === "cliente@gmail.com" && c1001.ref === "ANDRE-QRO" && c1001.origen === "stripe" && c1001.auto
    && r.j.clientes.find((c) => c.num === 901).origen === "manual", r.t);
r = await pedir("/panel/tickets", { token: tDueno });
ver("tickets: los nuevos primero", r.j.tickets.length === 2 && r.j.tickets.every((t) => t.nuevo === 1) && r.j.tickets.find((t) => t.id === 1).contacto === "@juan", r.t);
r = await pedir("/panel/tickets/1", { token: tDueno });
ver("el dueno ve el contacto", r.j.ticket.contacto === "@juan");
r = await pedir("/panel/tickets/1", { metodo: "POST", token: tDueno, cuerpo: { texto: "Ya quedo, revisa tu app" } });
ver("el dueno contesta", r.status === 200 && r.j.mensajes.length === 2 && r.j.ticket.estado === "respondido", r.t);
r = await pedir("/soporte/mis", { metodo: "POST", cuerpo: { llaves: [{ id: 1, llave: llave1 }, { id: 2, llave: "mala" }] } });
ver("el cliente sin cuenta ve que le contestaron", r.j.tickets.length === 1 && r.j.tickets[0].nuevo === 1 && r.j.tickets[0].estado === "respondido", r.t);
r = await pedir("/soporte/tickets/1", { metodo: "POST", llave: llave1, cuerpo: { texto: "gracias!" } });
ver("el cliente contesta y le llega aviso al dueno", r.status === 200 && avisosCel.length === 3 && r.j.ticket.estado === "abierto", JSON.stringify(avisosCel.length));
r = await pedir("/panel/tickets/1", { metodo: "POST", token: tDueno, cuerpo: { estado: "cerrado" } });
ver("el dueno lo cierra", r.j.ticket.estado === "cerrado");

// ---------------------------------------------------------------- avisos
r = await pedir("/panel/avisos", { metodo: "POST", token: tDueno, cuerpo: { titulo: "Ya salio la 2.18", texto: "Mas rapida en Mac." } });
ver("el dueno publica un aviso", r.status === 200);
r = await pedir("/avisos");
ver("la campanita: aviso + version nueva (sin mac-beta)", r.j.avisos.length === 2 && r.j.avisos[0].titulo === "Ya salio la 2.18" && r.j.avisos[1].titulo === "Nueva versión v2.18.0", r.t);
r = await pedir("/panel/avisos/borrar", { metodo: "POST", token: tDueno, cuerpo: { id: 1 } });
r = await pedir("/avisos");
ver("borrar aviso", r.j.avisos.length === 1);
r = await worker.fetch(new Request("https://srv/avisos", { method: "OPTIONS" }), env, ctx);
ver("CORS con authorization", r.status === 204 && /authorization/.test(r.headers.get("access-control-allow-headers")));

// ---------------------------------------------------------------- salir
await pedir("/cuenta/salir", { metodo: "POST", token: tCliente });
r = await pedir("/cuenta/yo", { token: tCliente });
ver("salir borra la sesion", r.status === 401);
reloj += 61 * 86400000;
r = await pedir("/cuenta/yo", { token: tCodigo });
ver("la sesion se vence a los 60 dias sin usarla", r.status === 401);
void sha;

console.log(fallas ? `${fallas} fallas` : "0 fallas");
if (fallas) process.exit(1);
await import("./prueba_panel.mjs");          // el panel: que el dinero cuadre al centavo
