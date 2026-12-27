/* NO LIMIT: panel del dueño. Lo carga plus.js solo cuando el dueño lo abre. Los números los calcula el servidor (en centavos y con
   los movimientos reales de Stripe); aquí solo se pintan. Todo lo que viene del servidor se pone con textContent. */
(function () {
  "use strict";
  var B = window.NLPlus;
  if (!B) return;
  var el = B.el, $ = B.$, $$ = B.$$, api = B.api, aviso = B.aviso, S = B.S;
  var quieto = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var MX = 6 * 3600000, NOM = { basico: "Básico", pro: "Pro", exclusive: "EXCLUSIVE", premium: "Premium" }, PLANES = ["basico", "pro", "exclusive", "premium"];
  var TONO = { basico: "var(--p1)", pro: "var(--p2)", exclusive: "var(--p3)", premium: "var(--p4)" };
  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var CAT = { ia: "IA", publicidad: "Publicidad", herramientas: "Herramientas", otros: "Otros" };
  var ESTS = { activa: "Activas", por_vencer: "Por vencer", vencida: "Vencidas", pausada: "Pausadas", bloqueada: "Bloqueadas", sin_activar: "Sin activar", dueno: "Dueño" };
  var EST = { activa: "Activa", por_vencer: "Por vencer", vencida: "Vencida", pausada: "Pausada", bloqueada: "Bloqueada", sin_activar: "Sin activar", dueno: "Dueño" };

  /* =================================================================== formatos */
  function dinero(n, mas) {
    n = Number(n || 0);
    return (n < -0.004 ? "−" : mas && n > 0.004 ? "+" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function usd(n) { n = Number(n || 0); return "US$" + (n > 0 && n < .1 ? n.toFixed(4).replace(/0{1,2}$/, "") : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })); }
  function ent(n) { return Number(n || 0).toLocaleString("en-US"); }
  function pct(n) { return (Math.round(n * 1000) / 10).toLocaleString("en-US") + "%"; }
  function n1(n, uno, varios) { return ent(n) + " " + (Number(n) === 1 ? uno : varios); }
  function isoDe(ms) { return new Date(Number(ms) - MX).toISOString().slice(0, 10); }
  function dia(t) { var p = String(typeof t === "number" ? isoDe(t) : t || "").split("-"); return p.length === 3 ? (+p[2]) + " " + MESES[+p[1] - 1].slice(0, 3) : "—"; }
  function diaA(t) { var f = typeof t === "number" ? isoDe(t) : String(t || ""); return f ? dia(f) + (f.slice(0, 4) !== D.hoy.slice(0, 4) ? " " + f.slice(0, 4) : "") : "—"; }
  function mesDe(m) { return MESES[+String(m).slice(5, 7) - 1] || m; }
  function mesLargo(m) { var t = mesDe(m); return t.charAt(0).toUpperCase() + t.slice(1) + " " + String(m).slice(0, 4); }
  function mover(m, n) { var p = m.split("-").map(Number); return new Date(Date.UTC(p[0], p[1] - 1 + n, 1)).toISOString().slice(0, 7); }
  function falta(d) { return d === 0 ? "hoy" : d === 1 ? "mañana" : d === -1 ? "ayer" : d > 0 ? "en " + ent(d) + " días" : "hace " + ent(-d) + " días"; }
  function entreDias(a, b) { return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000); }
  function hace(ms) { var m = Math.round((Date.now() - ms) / 60000); return m < 1 ? "Actualizado ahorita" : m < 60 ? "Actualizado hace " + m + " min" : "Actualizado hace " + Math.round(m / 60) + " h"; }
  function nombreRef(r) { return String(r || "").split("-").map(function (p) { return p.charAt(0) + p.slice(1).toLowerCase(); }).join("-"); }

  /* =================================================================== dibujitos */
  var NS = "http://www.w3.org/2000/svg";
  function s(tag, attrs, kids) {
    var n = document.createElementNS(NS, tag);
    for (var k in (attrs || {})) { if (k === "texto") n.textContent = attrs[k]; else if (k === "on") for (var e in attrs.on) n.addEventListener(e, attrs.on[e]); else if (attrs[k] != null) n.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  var ICO = {
    gota: "M12 2.5c3.2 4.6 6 8.200 6 11.800a6 6 0 0 1-12 0c0-3.600 2.800-7.200 6-11.800Z", dinero: "M4 20V11M9.300 20V5M14.700 20v-6M20 20V8", referidos: "M8.500 11a3.300 3.300 0 1 0 0-6.600 3.300 3.300 0 0 0 0 6.600ZM2.800 19.500c.4-3.300 2.600-5.200 5.700-5.200s5.300 1.900 5.700 5.200M16 4.900a3.200 3.200 0 0 1 0 6M17.500 14.700c2.100.7 3.400 2.300 3.700 4.800",
    cuentas: "M3.500 7.500a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2ZM3.500 10h17M7 14.500h4", ia: "M12 3.500l1.900 5 5 1.900-5 1.900-1.900 5-1.900-5-5-1.900 5-1.900ZM18.500 15.500l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8Z",
    mensajes: "M4 6.500a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6.500L7 20.500v-4H6a2 2 0 0 1-2-2Z", x: "M6 6l12 12M18 6L6 18", izq: "M14.500 5.500L8 12l6.500 6.500", der: "M9.500 5.500L16 12l-6.500 6.500", otra: "M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.800v4.400h-4.400",
    alerta: "M12 4l8.500 15h-17ZM12 10v4M12 16.800v.1", bien: "M5 12.500l4.500 4.500L19 7.500", baja: "M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 19.500h14", mas: "M12 5v14M5 12h14", copia: "M9 9h10v11H9ZM5 15V4h10", clip: "M19.500 11.500l-7.700 7.700a5 5 0 0 1-7-7l8-8a3.300 3.300 0 0 1 4.700 4.700l-7.800 7.800a1.600 1.600 0 0 1-2.300-2.300l7.100-7.100", sube: "M12 19V5.500M6 11l6-6 6 6",
  };
  function ico(k) { return s("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, [s("path", { d: ICO[k] })]); }
  function gotita() { return s("svg", { viewBox: "0 0 15 20", "aria-hidden": "true" }, [s("path", { fill: "currentColor", d: "M7.500 0C10.800 5 15 9 15 13a7.500 7 0 0 1-15 0C0 9 4.200 5 7.500 0Z" })]); }
  /* cada estado trae su figura, no solo su color */
  var FIG = { activa: "M7 1a6 6 0 1 1 0 12A6 6 0 0 1 7 1Z", por_vencer: "M7 1.200l6.300 11.600H.7Z", vencida: "M7 1a6 6 0 1 1 0 12A6 6 0 0 1 7 1Zm0 2.200a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 0 0 0-7.600Z", pausada: "M3 1.500h3v11H3ZM8 1.500h3v11H8Z", bloqueada: "M1.700 3.300l1.600-1.600L7 5.400l3.700-3.700 1.600 1.600L8.600 7l3.700 3.700-1.600 1.600L7 8.600l-3.700 3.700-1.600-1.600L5.400 7Z", sin_activar: "M5 5h4v4H5Z", dueno: "M7 .8c2.600 3.700 4.700 5.900 4.700 8.200a4.700 4.500 0 0 1-9.400 0C2.300 6.700 4.400 4.500 7 .8Z" };
  function estado(k, varias) { return el("span.pn-est." + k, {}, [s("svg", { viewBox: "0 0 14 14", "aria-hidden": "true" }, [s("path", { d: FIG[k] || FIG.sin_activar, fill: "currentColor", "fill-rule": "evenodd" })]), (varias ? ESTS : EST)[k] || k]); }

  function boton(texto, fn, op) {
    op = op || {};
    return el("button.pn-b" + (op.si ? ".si" : "") + (op.chico ? ".chico" : "") + (op.ico ? ".con-ico" : ""), { type: "button", "aria-pressed": op.puesto === undefined ? null : op.puesto ? "true" : "false", disabled: op.no ? "" : null, on: { click: fn } },
      [op.ico ? ico(op.ico) : null, op.ico ? el("span.tx", { texto: texto }) : texto, op.n !== undefined ? el("span", { texto: ent(op.n) }) : null]);
  }
  /* mantener 1 segundo, como en la app */
  function mantener(texto, fn) {
    var t = 0, hecho = false, b = el("button.pn-b.pn-hold", { type: "button", "aria-label": texto + ". Mantén 1 segundo para confirmar" }, [el("span", { texto: texto })]);
    function baja() { if (b.disabled || t) return; hecho = false; b.classList.add("aprieta"); t = setTimeout(function () { t = 0; hecho = true; b.classList.remove("aprieta"); b.disabled = true; if (navigator.vibrate) try { navigator.vibrate(16); } catch (e) {} fn(b); }, 1000); }
    function sube(ev) { var iba = t; clearTimeout(t); t = 0; b.classList.remove("aprieta"); if (iba && !hecho && ev && (ev.type === "pointerup" || ev.type === "keyup")) aviso("Mantén 1 segundo para confirmar."); }
    b.addEventListener("pointerdown", function (e) { if (e.button) return; baja(); }); ["pointerup", "pointerleave", "pointercancel"].forEach(function (k) { b.addEventListener(k, sube); });
    b.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); baja(); } }); b.addEventListener("keyup", sube); b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    return b;
  }
  function campo(titulo, nodo) { return el("label.pn-campo", {}, [el("span", { texto: titulo }), nodo]); }
  function opciones(lista, puesto) { return el("select.pn-i", {}, lista.map(function (o) { return el("option", { value: o[0], texto: o[1], selected: o[0] === puesto ? "" : null }); })); }
  function carta(clase, titulo, nota, hijos, extra) { return el("section.pn-c" + (clase ? "." + clase : ""), {}, [el("header", {}, [el("h3", { texto: titulo }), nota ? el("p", { texto: nota }) : null].concat(extra || []))].concat(hijos)); }
  function leyenda(l) { return el("div.pn-leyenda", {}, l.map(function (x) { return el("span", {}, [el("i", { style: "--c:" + x[1] }), x[0]]); })); }
  function tabla(cab, filas, op) {
    op = op || {};
    return el("div.pn-rueda", {}, [el("table.pn-t", {}, [el("thead", {}, [el("tr", {}, cab.map(function (h) { var der = h.charAt(0) === ">", a = h.replace(/^>/, "").split("@"); return el("th" + (der ? ".der" : "") + (a[1] ? "." + a[1] : ""), { scope: "col", texto: a[0] }); }))]), el("tbody", {}, filas)])]);
  }
  function celda(x, clase) { return el("td" + (clase ? "." + clase : ""), {}, [].concat(x).map(function (n) { return n == null ? null : typeof n === "object" ? n : String(n); })); }
  function verTabla(cab, filas) {
    return el("details.pn-tabla", {}, [el("summary", { texto: "Ver los números" }), tabla(cab, filas.map(function (f) { return el("tr", {}, f.map(function (c, i) { return celda(c, cab[i].charAt(0) === ">" ? "der" : ""); })); }))]);
  }

  /* =================================================================== el tanque: agua que se mueve de verdad (resortes en fila) */
  function Tanque(lienzo) {
    var c = lienzo.getContext("2d"), N = 110, y = new Float32Array(N), v = new Float32Array(N), nivel = 0, vn = 0, meta = 0, W = 0, H = 0, corre = false, ult = 0, gotas = [], cuelga = 3, yo = this;
    function medir() { var d = Math.min(devicePixelRatio || 1, 2); W = lienzo.clientWidth; H = lienzo.clientHeight; if (!W) return; lienzo.width = Math.round(W * d); lienzo.height = Math.round(H * d); c.setTransform(d, 0, 0, d, 0, 0); pinta(); }
    function golpe(x, f) { var i = Math.round(x / W * (N - 1)); for (var k = -4; k <= 4; k++) if (v[i + k] !== undefined) v[i + k] += f * (1 - Math.abs(k) / 5); }
    function agua(x) { var i = x / W * (N - 1), a = Math.floor(i), f = i - a, b = Math.min(N - 1, a + 1); return H * (1 - nivel) + y[a] * (1 - f) + y[b] * f; }
    function paso(dt) {
      var a = (meta - nivel) * 26 - vn * 7.500; vn += a * dt; nivel += vn * dt;
      for (var i = 0; i < N; i++) { var iz = y[i ? i - 1 : 0], de = y[i < N - 1 ? i + 1 : i]; v[i] += ((iz + de - 2 * y[i]) * 820 - y[i] * 11 - v[i] * 1.700) * dt; }
      for (i = 0; i < N; i++) y[i] += v[i] * dt;
      for (i = gotas.length - 1; i >= 0; i--) { var g = gotas[i]; g.v += 1500 * dt; g.y += g.v * dt; g.x += (g.vx || 0) * dt;
        if (g.y > agua(g.x) && g.v > 0) { golpe(g.x, g.r * (g.chica ? 5 : 30)); if (!g.chica) for (var k = 0; k < 6; k++) gotas.push({ x: g.x, y: agua(g.x) - 2, v: -170 - Math.random() * 190, vx: (Math.random() - .5) * 190, r: 1.300 + Math.random() * 2.200, chica: true }); gotas.splice(i, 1); } }
    }
    function pinta() {
      c.clearRect(0, 0, W, H); if (nivel < .004 && !gotas.length) return;
      var alto = H * (1 - nivel), g = c.createLinearGradient(0, alto - 6, 0, H); g.addColorStop(0, "#ffffff"); g.addColorStop(.16, "#f3f3f3"); g.addColorStop(.55, "#e8e8e8"); g.addColorStop(1, "#d2d2d2");     // (gris parejo: el texto va encima en negativo)
      function borde(dy) { c.beginPath(); c.moveTo(-4, H + 4); for (var i = 0; i < N; i++) c.lineTo(i / (N - 1) * W, alto + y[i] + dy); c.lineTo(W + 4, H + 4); c.closePath(); }
      c.fillStyle = "rgba(168,168,168,.55)"; borde(-3.500); c.fill(); c.fillStyle = g; borde(0); c.fill();
      gotas.forEach(function (o) { var l = o.chica ? 1 : Math.min(2.600, 1 + Math.abs(o.v) / 520); c.fillStyle = "#f3f3f6"; c.beginPath(); c.moveTo(o.x, o.y - o.r * 2 * l); c.bezierCurveTo(o.x + o.r * .5, o.y - o.r * l, o.x + o.r, o.y - o.r * .6, o.x + o.r, o.y); c.arc(o.x, o.y, o.r, 0, Math.PI); c.bezierCurveTo(o.x - o.r, o.y - o.r * .6, o.x - o.r * .5, o.y - o.r * l, o.x, o.y - o.r * 2 * l); c.fill(); });
    }
    function reloj(t) {
      if (!lienzo.isConnected || document.hidden) { corre = false; return; }
      var dt = Math.min(.034, ult ? (t - ult) / 1000 : .016); ult = t; for (var r = dt; r > 0; r -= .008) paso(Math.min(r, .008)); pinta();
      var e = Math.abs(vn) + Math.abs(meta - nivel) * 4; for (var i = 0; i < N; i += 3) e += Math.abs(v[i]) * .004;
      if (e < .004 && !gotas.length) { corre = false; clearTimeout(cuelga); if (meta > .02 && meta < .93) cuelga = setTimeout(yo.gota, 5200 + Math.random() * 4200); return; }
      requestAnimationFrame(reloj);
    }
    function arranca() { if (!corre && !quieto) { corre = true; ult = 0; requestAnimationFrame(reloj); } }
    yo.gota = function () { if (!lienzo.isConnected || quieto) return; gotas.push({ x: W * (.62 + Math.random() * .3), y: -12, v: 60, r: 6 + Math.random() * 3 }); arranca(); };
    yo.poner = function (f, deCero) { meta = Math.max(0, Math.min(1, f)); if (quieto) { nivel = meta; pinta(); return; } if (!deCero && Math.abs(meta - nivel) < .0005) return; if (deCero) { nivel = 0; vn = 0; setTimeout(yo.gota, 90); } for (var i = 0; i < N; i++) v[i] += Math.sin(i / N * 9) * 34; arranca(); };
    lienzo.parentNode.addEventListener("pointermove", function (e) { if (quieto) return; var r = lienzo.getBoundingClientRect(), x = e.clientX - r.left, yy = e.clientY - r.top; if (Math.abs(yy - agua(Math.max(0, Math.min(W, x)))) < 46) { golpe(x, (e.movementY || 0) * 5 + (Math.random() - .5) * 26); arranca(); } });
    lienzo.parentNode.addEventListener("pointerdown", function (e) { if (quieto) return; var r = lienzo.getBoundingClientRect(); golpe(e.clientX - r.left, 330); arranca(); });
    new ResizeObserver(medir).observe(lienzo);
  }

  /* =================================================================== graficas */
  function escala(max, cuantos) {            // marcas redondas: 0, 500, 1,000...
    if (!(max > 0)) return { paso: 1, max: 1 };
    var p = Math.pow(10, Math.floor(Math.log10(max / cuantos))), paso = [1, 2, 2.500, 5, 10, 20].map(function (k) { return k * p; }).filter(function (x) { return max / x <= cuantos + 1; })[0];
    return { paso: paso, max: Math.ceil(max / paso - 1e-9) * paso };
  }
  function lienzo(pinta, alto, alt) {
    var caja = el("div.pn-graf" + (D.entra ? ".entra" : ""), { role: "group", "aria-label": alt || "" }), tip = el("div.pn-tip", { "aria-hidden": "true" }), w0 = 0, dibujo = null;
    caja.appendChild(tip);
    new ResizeObserver(function () { var w = Math.floor(caja.clientWidth); if (!w || w === w0) return; w0 = w; var n = pinta(w, typeof alto === "function" ? alto(w) : alto, decir); if (dibujo) dibujo.remove(); dibujo = n; caja.insertBefore(n, tip); }).observe(caja);
    function decir(x, y, titulo, filas) {
      if (!titulo) { tip.classList.remove("ver"); return; }
      tip.textContent = ""; tip.appendChild(el("p", { texto: titulo })); filas.forEach(function (f) { tip.appendChild(el("div", {}, [f[2] ? el("i", { style: "--c:" + f[2] }) : null, f[0], el("b", { texto: f[1] })])); });
      var tw = tip.offsetWidth, th = tip.offsetHeight, W = caja.clientWidth, px = x + 16 + tw > W ? x - tw - 16 : x + 16; tip.style.transform = "translate(" + Math.round(Math.max(-8, Math.min(W - tw + 8, px))) + "px," + Math.round(Math.max(-th * .4, y - th / 2)) + "px)"; tip.classList.add("ver");
    }
    caja.addEventListener("pointerleave", function () { decir(); }); setTimeout(function () { caja.classList.remove("entra"); }, 1100);
    return caja;
  }
  function barra(x, y, w, h, abajo, redondo, n, color) {       // redonda solo en la punta del dato
    if (h < .4) return null; var r = redondo ? Math.min(4, w / 2, h) : 0, d;
    if (abajo) d = "M" + x + " " + y + "h" + w + "v" + (h - r) + "q0 " + r + " " + -r + " " + r + "h" + -(w - 2 * r) + "q" + -r + " 0 " + -r + " " + -r + "Z";
    else d = "M" + x + " " + (y + h) + "v" + -(h - r) + "q0 " + -r + " " + r + " " + -r + "h" + (w - 2 * r) + "q" + r + " 0 " + r + " " + r + "v" + (h - r) + "Z";
    return s("path", { d: d, fill: color, class: "bar" + (abajo ? " abajo" : ""), style: "--n:" + n });
  }
  /* columnas: grupos = [{etiqueta, titulo, arriba: [[valor, color]...], abajo: [...], filas: [...]}]; juntas o apiladas */
  function columnas(op) {
    var gs = op.grupos;
    return lienzo(function (W, H, decir) {
      var up = 0, dn = 0;
      gs.forEach(function (g) { var a = g.arriba.map(function (x) { return x[0]; }), b = (g.abajo || []).map(function (x) { return x[0]; }); up = Math.max(up, op.juntas ? Math.max.apply(null, a) : a.reduce(function (p, q) { return p + q; }, 0)); dn = Math.max(dn, op.juntas ? Math.max.apply(null, b.concat(0)) : b.reduce(function (p, q) { return p + q; }, 0)); });
      var e = escala(op.juntas ? Math.max(up, dn) : up + dn, H < 220 ? 3 : 4), arr = Math.max(e.paso, Math.ceil(up / e.paso - 1e-9) * e.paso), aba = Math.ceil(dn / e.paso - 1e-9) * e.paso;
      var ml = 8 + 7.200 * op.eje(arr).length, mt = 12, mb = 26, ph = H - mt - mb, k = ph / (arr + aba), y0 = mt + arr * k, pw = W - ml, bw = pw / gs.length;
      var g = s("svg", { viewBox: "0 0 " + W + " " + H, height: H, "aria-hidden": "false" });
      for (var t = -aba; t <= arr + 1e-9; t += e.paso) { var yy = Math.round(y0 - t * k) + .5; g.appendChild(s("line", { class: Math.abs(t) < 1e-9 ? "cero" : "reja", x1: ml, x2: W, y1: yy, y2: yy })); g.appendChild(s("text", { x: ml - 9, y: yy + 4, "text-anchor": "end", texto: op.eje(t) })); }
      var ancho = Math.min(op.ancho || 20, bw * (op.juntas ? .8 : .62)), cada = Math.max(1, Math.ceil((op.pide || 34) / bw));
      gs.forEach(function (x, i) {
        var cx = ml + bw * (i + .5);
        if (op.juntas) { var m = x.arriba.length, aw = Math.min(22, (ancho * 2.400 - 2 * (m - 1)) / m); aw = Math.min(aw, (bw * .8 - 2 * (m - 1)) / m); x.arriba.forEach(function (b, j) { var x0 = cx - (aw * m + 2 * (m - 1)) / 2 + j * (aw + 2), n = barra(x0, b[0] < 0 ? y0 : y0 - b[0] * k, aw, Math.abs(b[0]) * k, b[0] < 0, true, i, b[1]); if (n) g.appendChild(n);
          if (x.marca && j === (x.marcaEn || 0)) g.appendChild(s("text", { class: "val", x: j ? x0 : Math.max(ml + 7.400 * x.marca.length, x0 + aw), y: Math.max(10, y0 - Math.max(0, b[0]) * k - 7), "text-anchor": j ? "start" : "end", texto: x.marca })); }); }
        else {
          var y = y0, vis = x.arriba.filter(function (b) { return b[0] * k >= .4; }); vis.forEach(function (b, j) { var h = b[0] * k, hueco = j ? 2 : 0; y -= h; var n = barra(cx - ancho / 2, y, ancho, Math.max(1, h - hueco), false, j === vis.length - 1, i, b[1]); if (n) g.appendChild(n); });
          y = y0 + 1; (x.abajo || []).forEach(function (b) { var n = barra(cx - ancho / 2, y, ancho, b[0] * k, true, true, i, b[1]); if (n) g.appendChild(n); y += b[0] * k; });
        }
        if (x.marca && !op.juntas) g.appendChild(s("text", { class: "val", x: Math.max(ml + 20, Math.min(W - 26, cx)), y: Math.max(10, y0 - x.arriba.reduce(function (p, q) { return p + q[0]; }, 0) * k - 7), "text-anchor": "middle", texto: x.marca }));
        if (op.siempre || i % cada === 0 && gs.length - 1 - i >= cada * .9 || i === gs.length - 1) g.appendChild(s("text", { x: cx, y: H - 7, "text-anchor": "middle", texto: x.etiqueta }));
        function ver() { decir(cx, y0 - arr * k * .5, x.titulo, x.filas); }
        g.appendChild(s("rect", { class: "banda", x: ml + bw * i, y: mt - 6, width: bw, height: ph + 12, rx: 6, tabindex: "0", role: "img", "aria-label": x.titulo + ": " + x.filas.map(function (f) { return f[0] + " " + f[1]; }).join(", "), on: { pointerenter: ver, pointermove: ver, focus: ver, blur: function () { decir(); }, click: function () { if (x.clic) x.clic(); } } }));
      });
      return g;
    }, op.alto, op.alt);
  }
  function ejeP(n) { var a = Math.abs(n); return (n < 0 ? "−" : "") + "$" + (a >= 10000 ? (a / 1000).toLocaleString("en-US") + "K" : a.toLocaleString("en-US")); }
  function lista(filas, op) {                 // barras acostadas: [nombre, valor, texto, {sub, tono, clic, medidor, tope}]
    op = op || {}; var max = Math.max.apply(null, filas.map(function (f) { return f[1]; }).concat(op.max || 0)) || 1;
    return el("ul.pn-lista", { style: op.col ? "--col:" + op.col : null }, filas.map(function (f, i) {
      var x = f[3] || {}, w = Math.max(0, Math.min(1, f[1] / (x.tope || max)));
      return el("li" + (f[1] ? "" : ".cero"), {}, [el(x.clic ? "button" : "div", { type: x.clic ? "button" : null, on: x.clic ? { click: x.clic } : {} }, [
        el("span.que", {}, [f[0], x.sub ? el("small", { texto: x.sub }) : null]),
        el("span.via" + (x.tope ? ".medidor" : ""), { "aria-hidden": "true" }, [f[1] > 0 ? el("i" + (D.entra ? ".pn-crece" : ""), { style: "width:" + (w * 100).toFixed(2) + "%;--n:" + i + (x.tono ? ";background:" + x.tono : "") }) : null]), el("span.cuanto.pn-num", { texto: f[2] })])]);
    }));
  }
  function partes(filas, fmt) {               // una sola barra repartida: [nombre, valor, color, oscuro]
    var tot = filas.reduce(function (a, f) { return a + f[1]; }, 0); filas = filas.filter(function (f) { return f[1] > 0; });
    return [el("div.pn-partes", { role: "img", "aria-label": filas.map(function (f) { return f[0] + ": " + fmt(f[1]); }).join(", ") }, filas.map(function (f) { var a = f[1] / tot; return el("i", { title: f[0] + ": " + fmt(f[1]) + " (" + pct(a) + ")", style: "flex:" + f[1] + " 1 0;--c:" + f[2] + ";--ct:" + (f[3] ? "#fff" : "#000"), texto: a > .075 ? fmt(f[1]) : "" }); })),
      leyenda(filas.map(function (f) { return [f[0] + (f[1] / tot > .075 ? "" : " (" + fmt(f[1]) + ")"), f[2]]; }))];
  }

  /* =================================================================== armazon */
  var D = { mes: null, hoy: isoDe(Date.now()), tab: "inicio", t: {}, visto: {}, cuentas: null, refs: null, filtro: "", nums: null, busca: "", plan: "", ref: null, libro: "", sec: "tickets", tk: { filtro: "", id: null, adjunto: null }, entra: true };
  var panel = null, vista = null, cuerpo = null, gotas = null, reloj = 0, hoja = null, antesFoco = null, pide = 0;
  var TABS = [["inicio", "Inicio", "gota"], ["dinero", "Dinero", "dinero"], ["referidos", "Referidos", "referidos"], ["cuentas", "Cuentas", "cuentas"], ["ia", "IA", "ia"], ["mensajes", "Mensajes", "mensajes"]];
  function T() { return D.t[D.mes || D.hoy.slice(0, 7)]; }

  function armar() {
    panel = el("div.pn", { role: "dialog", "aria-modal": "true", "aria-label": "Panel del dueño", tabindex: "-1", "data-sin-mira": true, hidden: true, on: { keydown: function (e) { if (e.key === "Enter" && e.target.matches && e.target.matches("tr.clic")) e.target.click(); } } }, [
      cuerpo = el("main.pn-cuerpo", {}, [vista = el("div.pn-vista", {})]), el("canvas.pn-gotas", { "aria-hidden": "true" }),
      el("header.pn-cab", {}, [el("div.pn-marca", {}, [gotita(), "NO LIMIT"]),
        el("nav.pn-tabs", { role: "tablist", "aria-label": "Secciones del panel" }, TABS.map(function (t) { return el("button", { type: "button", role: "tab", "data-tab": t[0], on: { click: function () { ir(t[0]); } } }, [ico(t[2]), el("span", { texto: t[1] }), t[0] === "mensajes" ? el("i", { hidden: true, "aria-label": "Hay mensajes sin leer" }) : null]); })),
        el("div.pn-cab-der", {}, [el("button.pn-otra", { type: "button", "aria-label": "Actualizar", title: "Actualizar", on: { click: function () { traer(true, true); } } }, [ico("otra")]), el("button", { type: "button", "aria-label": "Cerrar el panel", title: "Cerrar", on: { click: cerrar } }, [ico("x")])])]),
    ]);
    document.body.appendChild(panel);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && hoja && abierto() && !$(".nx-visor")) { e.stopPropagation(); hoja.cerrar(); } }, true);
  }
  /* el encabezado escurre: el mismo borde liquido de la pagina */
  function escurrir() {
    var c = $(".pn-gotas", panel), G = window.NLGota, corre = false, ult = 0, t = null, t0 = 0;
    if (G && G.hay && G.hay() && !quieto) { try { t = new G.Techo(c, { tinta: false, fondo: [.953, .953, .965], base: innerWidth < 861 ? 66 : 77, semilla: 5.300, progreso: function () { return Math.min(1, .15 + (performance.now() - t0) / 1500); } }); } catch (e) { t = null; } }
    if (!t || !t.cuadro) {                    // sin WebGL: el mismo borde, dibujado una vez
      var r = c.getBoundingClientRect(), g = c.getContext("2d"), base = innerWidth < 861 ? 62 : 72; panel.classList.add("seco"); if (!g || !r.width) return { va: function () {} }; c.width = r.width; c.height = r.height; g.fillStyle = "#f3f3f6"; g.fillRect(0, 0, r.width, base);
      for (var i = 0, n = Math.round(r.width / 62); i < n; i++) { var x = r.width * (i + .5) / n + Math.sin(i * 12.900) * 16, w = 5 + Math.abs(Math.sin(i * 7.100)) * 7, l = 10 + Math.abs(Math.sin(i * 3.300)) * 44; g.beginPath(); g.moveTo(x - w * 2.200, base - 1); g.quadraticCurveTo(x - w, base + 2, x - w, base + l * .5); g.lineTo(x - w, base + l); g.arc(x, base + l, w, Math.PI, 0, true); g.lineTo(x + w, base + l * .5); g.quadraticCurveTo(x + w, base + 2, x + w * 2.200, base - 1); g.fill(); }
      return { va: function () {} };
    }
    function paso(ms) { if (panel.hidden || document.hidden) { corre = false; return; } var dt = Math.min(.05, ult ? (ms - ult) / 1000 : .016); ult = ms; t.cuadro(dt); requestAnimationFrame(paso); }
    var w0 = innerWidth; addEventListener("resize", function () { if (Math.abs(innerWidth - w0) < 2) return; w0 = innerWidth; t.medir(); });
    return { va: function () { t0 = performance.now(); if (!corre) { corre = true; ult = 0; requestAnimationFrame(paso); } } };
  }
  function abrir() {
    if (!panel) armar();
    var m = /^#panel\/ticket\/(\d+)/.exec(location.hash), h = /^#panel\/([a-z]+)$/.exec(location.hash);
    if (m) { D.tab = "mensajes"; D.sec = "tickets"; D.tk.id = Number(m[1]); } else if (h && TABS.some(function (t) { return t[0] === h[1]; })) D.tab = h[1];
    if (!panel.hidden) { ir(D.tab); return; }
    antesFoco = document.activeElement; D.entra = true;
    function muestra() {
      panel.hidden = false; document.documentElement.classList.add("con-panel"); document.documentElement.style.overflow = "hidden";
      Array.prototype.forEach.call(document.body.children, function (n) { if (n !== panel && n.tagName !== "SCRIPT" && n.id !== "nxToast" && !n.classList.contains("pn-cortina")) n.inert = true; });
      if (!gotas) gotas = escurrir(); gotas.va(); ir(D.tab, true); try { panel.focus({ preventScroll: true }); } catch (e) {}
    }
    // la primera vez del dia entra con la cortina liquida (y de paso tapa la carga); despues abre directo
    var ya = false; try { ya = sessionStorage.getItem("nl_panel_cortina") === "1"; } catch (e) {}
    var G = window.NLGota, K = null, c = null;
    if (!ya && !quieto && G && G.hay && G.hay() && G.Cortina) { c = el("canvas.pn-cortina", { "aria-hidden": "true", style: "position:fixed;inset:0;width:100%;height:100%;z-index:320;pointer-events:none" }); document.body.appendChild(c); try { K = new G.Cortina(c); } catch (e) { K = null; } if (!K || !K.cuadro) { c.remove(); K = null; } }
    if (!K) { muestra(); if (!quieto) panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" }); return; }
    try { sessionStorage.setItem("nl_panel_cortina", "1"); } catch (e) {}
    traer(false); var t0 = performance.now(), puesto = false;
    (function paso(t) {
      var x = Math.max(0, (t - t0) / 1000), a = Math.min(1, x / .95), b = Math.max(0, Math.min(1, (x - .62) / .95)); a = a * .45 + (a < .5 ? 4 * a * a * a : 1 - Math.pow(-2 * a + 2, 3) / 2) * .55; b = b * b * (3 - 2 * b);
      K.cuadro(a, b, x); if (!puesto && x > .74) { puesto = true; muestra(); } if (x < 1.640) requestAnimationFrame(paso); else { K.cerrar(); c.remove(); }
    })(t0);
  }
  function cerrar() {
    if (!panel || panel.hidden) return; if (hoja) hoja.cerrar(true); clearTimeout(reloj); clearTimeout(D.relojTk);
    function fuera() { panel.hidden = true; document.documentElement.classList.remove("con-panel"); document.documentElement.style.overflow = ""; Array.prototype.forEach.call(document.body.children, function (n) { n.inert = false; }); if (antesFoco && antesFoco.focus) try { antesFoco.focus({ preventScroll: true }); } catch (e) {} document.dispatchEvent(new CustomEvent("nl:panel-fuera")); }
    if (/^#panel/.test(location.hash)) try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    if (quieto) fuera(); else { var an = panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: "ease-out" }); an.onfinish = fuera; }
  }
  function ir(tab, nuevo) {
    if (hoja) hoja.cerrar(); var otra = tab !== D.tab || nuevo; D.tab = tab; clearTimeout(D.relojTk);
    $$(".pn-tabs button", panel).forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-tab") === tab ? "true" : "false"); });
    try { history.replaceState(null, "", location.pathname + location.search + "#panel" + (tab === "inicio" ? "" : "/" + tab)); } catch (e) {}
    if (otra) { cuerpo.scrollTop = 0; D.entra = !D.visto[tab]; } pinta(otra); traer(false);
  }
  function abierto() { return panel && !panel.hidden; }
  function vieja() { [D.cuentas, D.refs].concat(Object.keys(D.t).map(function (k) { return D.t[k]; })).forEach(function (x) { if (x) x.traido = 0; }); }      // (lo guardado ya cambió: se vuelve a pedir)

  /* trae lo que necesita la seccion; si ya habia algo se queda en pantalla mientras llega lo nuevo */
  async function traer(fuerza, aMano) {
    var mes = D.mes || D.hoy.slice(0, 7), t = D.t[mes], yo = ++pide, bo = panel && $(".pn-otra", panel), quiero = [];
    if (fuerza || !t || Date.now() - t.traido > 45000) quiero.push(api("/panel/tablero?mes=" + mes).then(function (r) { if (r.ok) { r.j.traido = Date.now(); D.t[r.j.mes] = r.j; D.hoy = r.j.hoy; D.error = null; } else D.error = r; }));
    if (D.tab === "cuentas" && (fuerza || !D.cuentas || Date.now() - D.cuentas.traido > 45000)) quiero.push(api("/panel/cuentas").then(function (r) { if (r.ok) { r.j.traido = Date.now(); D.cuentas = r.j; D.hoy = r.j.hoy; } else D.error = r; }));
    if (D.tab === "referidos" && (fuerza || !D.refs || Date.now() - D.refs.traido > 45000)) quiero.push(api("/panel/referidos").then(function (r) { if (r.ok) { r.j.traido = Date.now(); D.refs = r.j; } else D.error = r; }));
    if (quiero.length) { if (bo) bo.classList.add("gira"); await Promise.all(quiero); if (yo !== pide) return; if (bo) bo.classList.remove("gira"); if (abierto()) { pinta(false); if (aMano) aviso(D.error ? (D.error.j.mensaje || "No se pudo actualizar.") : "Listo, ya está al día."); } }
    clearTimeout(reloj); reloj = setTimeout(function () { if (abierto() && !document.hidden && !hoja && D.tab !== "mensajes") traer(false); }, 90000);
  }
  function pinta(nueva) {
    if (!panel) return; var t = T(), v = vista, sirve = { inicio: vInicio, dinero: vDinero, referidos: vReferidos, cuentas: vCuentas, ia: vIA, mensajes: vMensajes }[D.tab];
    if (t) { var pt = $(".pn-tabs i", panel); if (pt) pt.hidden = !t.tickets.nuevos; var un = t.referidos.length === 1 ? nombreRef(t.referidos[0].ref) : "Referidos"; $("[data-tab=referidos] span", panel).textContent = un; }
    if (D.tab === "mensajes" && !nueva && v.childNodes.length && $(".pn-buzon, .pn-avisos", v)) return;           // (no se borra lo que esta escribiendo)
    var falta0 = D.tab === "mensajes" ? false : D.tab === "cuentas" ? !D.cuentas : D.tab === "referidos" ? !D.refs || !t : !t, y = cuerpo.scrollTop, foco = document.activeElement && document.activeElement.id, abiertas = nueva ? [] : $$("details", v).map(function (d) { return d.open; });
    v.textContent = ""; v.classList.remove("recarga");
    if (falta0) {
      if (D.error) v.appendChild(el("div.pn-carga", {}, [el("p", { texto: D.error.j.mensaje || "No se pudo cargar el panel." }), D.error.status === 403 || D.error.status === 401 ? null : boton("Intentar otra vez", function () { D.error = null; pinta(true); traer(true); }, { si: true })]));
      else v.appendChild(el("div.pn-carga", {}, [gotita(), el("p", { texto: D.tab === "cuentas" ? "Juntando tus cuentas…" : "Sumando tus cobros de Stripe…" })]));
      return;
    }
    sirve(v, t); $$("details", v).forEach(function (d, i) { if (abiertas[i]) d.open = true; }); $$("tr.clic", v).forEach(function (r) { r.tabIndex = 0; }); if (nueva && !quieto) { v.classList.remove("entra"); void v.offsetWidth; v.classList.add("entra"); } else cuerpo.scrollTop = y;
    if (foco && $("#" + foco)) { var f = $("#" + foco), L = f.value.length; f.focus({ preventScroll: true }); try { f.setSelectionRange(L, L); } catch (e) {} }
    D.visto[D.tab] = true; if (D.entra) setTimeout(function () { D.entra = false; }, 60);
  }
  function barraMes(t, derecha) {
    var h = D.hoy.slice(0, 7);
    function cambia(n) { D.mes = mover(t.mes, n); if (D.mes === h) D.mes = null; if (T()) pinta(false); else vista.classList.add("recarga"); traer(false); }
    return el("div.pn-barra", {}, [el("div.pn-mes", {}, [el("button", { type: "button", "aria-label": "Mes anterior", disabled: t.mes <= t.primero && t.mes <= mover(h, -1) && !t.historia.some(function (x) { return x.mes < t.mes; }) ? "" : null, on: { click: function () { cambia(-1); } } }, [ico("izq")]), el("h2", { texto: mesLargo(t.mes) }),
      el("button", { type: "button", "aria-label": "Mes siguiente", disabled: t.mes >= h ? "" : null, on: { click: function () { cambia(1); } } }, [ico("der")])]), el("div.pn-derecha", {}, [el("span.pn-hace.solo-ancho", { texto: hace(t.traido) })].concat(derecha || []))]);
  }
  function franjas(t, malla) {
    var a = t.actual;
    if (a.stripe.estimado) malla.appendChild(el("div.pn-franja", {}, [ico("alerta"), el("span", { texto: "Stripe no contestó, así que lo de tarjeta es estimado con tus ventas guardadas. " + (t.stripeError || "") }), boton("Pedir otra vez", function () { traer(true, true); }, { chico: true })]));
  }
  function lleva(p) { return function () { if (p.ir === "cuentas") { D.nums = p.nums && p.nums.length ? p.nums : null; D.filtro = D.nums ? "" : p.filtro || ""; D.busca = ""; D.plan = ""; } if (p.ir === "mensajes" || p.ir === "tickets") { D.sec = "tickets"; ir("mensajes"); } else ir(p.ir); }; }

  /* =================================================================== INICIO */
  var tanque = null;
  function vInicio(v, t) {
    var a = t.actual, m = el("div.pn-malla"), st = a.stripe, parte = a.entro > 0 ? Math.max(0, a.ganancia / a.entro) : 0;
    v.appendChild(barraMes(t, [boton("Anotar", function () { anotar(); }, { si: true, ico: "mas" })])); franjas(t, m);

    m.appendChild(cartaOferta());

    /* el tanque: lo que te queda de lo que entro */
    var lz = el("canvas", { "aria-hidden": "true" }), p = dinero(a.ganancia).split("."), ant = t.historia.filter(function (h) { return h.mes === mover(t.mes, -1); })[0], porCobrar = 0, cobros = 0;
    if (t.suscripciones && a.abierto) t.suscripciones.proximos.forEach(function (x) { if (isoDe(x.fecha).slice(0, 7) === t.mes) { porCobrar += x.monto; cobros++; } });
    m.appendChild(el("section.pn-tanque", { "aria-label": "Lo que te queda de " + mesDe(t.mes) }, [lz, el("div.txt", {}, [
      el("h3", { texto: a.abierto ? "Te queda de " + mesDe(t.mes) + ", hasta hoy" : "Te quedó de " + mesDe(t.mes) }), el("div.cifra", {}, [p[0], el("small", { texto: "." + p[1] })]),
      el("div.abajo", {}, [el("span", { texto: a.entro > 0 ? (a.ganancia >= 0 ? "Es el " + pct(parte) + " de los " + dinero(a.entro) + " que entraron" : "Salió más de lo que entró") : "Todavía no entra nada este mes" }),
        cobros ? el("span", { texto: "Faltan " + n1(cobros, "cobro automático", "cobros automáticos") + " por " + dinero(porCobrar) }) : ant ? el("span", { texto: mesLargo(ant.mes).split(" ")[0] + " cerró en " + dinero(ant.ganancia) }) : null])])]));
    var nuevo = !tanque || tanque.mes !== t.mes || D.entra; var ta = new Tanque(lz); setTimeout(function () { ta.poner(parte, nuevo); if (!nuevo) ta.poner(parte); }, 30); tanque = { mes: t.mes };

    /* pendientes */
    var pe = t.pendientes; m.appendChild(carta("c5", "Pendientes", pe.length ? null : "", [pe.length ? el("ul", {}, pe.slice(0, D.masPend ? 99 : 5).map(function (x) {
      return el("li" + (x.urge ? ".urge" : ""), {}, [el("button", { type: "button", disabled: x.ir ? null : "", on: { click: x.ir ? lleva(x) : null } }, [el("i", {}, [x.urge ? el("span.pn-solo", { texto: "Urgente: " }) : null]), el("b", { texto: x.titulo }), x.ir ? ico("der") : null, el("small", { texto: x.texto })])]);
    })) : el("p.pn-vacio", {}, [el("b", { texto: "Todo en orden" }), "No hay pagos, cuentas ni tickets que atender."]), pe.length > 5 && !D.masPend ? el("p", { style: "margin-top:auto;padding-top:12px" }, [boton("Ver " + (pe.length - 5 === 1 ? "el otro" : "los otros " + (pe.length - 5)), function () { D.masPend = true; pinta(false); }, { chico: true })]) : null])); m.lastChild.classList.add("pn-pend");

    /* cifras */
    var cu = t.cuentas, re = t.renovaron; m.appendChild(el("div.pn-cifras", {}, [
      cifra("Cuentas activas", ent(cu.activas), n1(cu.usaronHoy, "usó", "usaron") + " la app hoy y " + (cu.en7 ? n1(cu.en7, "vence", "vencen") + " en 7 días" : "ninguna vence esta semana")),
      cifra("Clientes nuevos", ent(a.nuevas), n1(a.renovaciones, "renovación", "renovaciones") + (a.reembolsadas ? " y " + n1(a.reembolsadas, "regreso", "regresos") : "")),
      cifra("Cobros automáticos", t.suscripciones ? ent(t.suscripciones.activas) : "—", t.suscripciones ? dinero(t.suscripciones.mensual) + " al mes" + (t.suscripciones.cancelan ? ", " + n1(t.suscripciones.cancelan, "ya canceló", "ya cancelaron") : "") : "Stripe no contestó"),
      cifra("Volvieron a pagar", re.tocaban ? pct(re.si / re.tocaban) : "—", re.tocaban ? ent(re.si) + " de " + (re.tocaban === 1 ? "la cuenta que vencía" : "las " + ent(re.tocaban) + " que vencían") : "Todavía no vencía ninguna")]));

    /* de lo cobrado a lo que te queda */
    m.appendChild(carta("c7", "De lo que pagaron a lo que te queda", null, [cascada(a)]));
    /* cuentas por estado */
    var est = [["activa", cu.activas - cu.porVencer], ["por_vencer", cu.porVencer], ["vencida", cu.vencidas], ["pausada", cu.pausadas], ["bloqueada", cu.bloqueadas], ["sin_activar", cu.sinActivar]];
    m.appendChild(carta("c5", "Cuentas", "Toca un estado para ver quiénes son.", [lista(est.map(function (x) { return [estado(x[0], true), x[1], ent(x[1]), { tono: x[0] === "activa" || x[0] === "por_vencer" ? "var(--g1)" : "var(--g3)", clic: function () { D.filtro = x[0]; D.nums = null; D.busca = ""; D.plan = ""; ir("cuentas"); } }]; }), { col: "132px" }),
      el("h4", { style: "margin:20px 0 11px;font-size:15.5px;font-weight:700;letter-spacing:-.01em", texto: "Planes de las activas" })].concat(cu.activas ? partes(PLANES.map(function (k) { return [NOM[k], cu.porPlan[k] || 0, TONO[k], k === "basico"]; }), ent) : [el("p.pn-nota", { texto: "Todavía no hay cuentas activas." })]).concat(el("p.pn-nota.pn-pie", { texto: "Quedan " + n1(cu.codigosLibres, "código libre", "códigos libres") + " para dar a mano y " + ent(cu.codigosTarjeta) + " para vender con tarjeta." }))));
    /* dia por dia */
    m.appendChild(porDia(t));
    /* stripe y lo que viene */
    m.appendChild(ultimo(t)); m.appendChild(el("div.pn-c.c5", { style: "background:none;padding:0;display:grid;gap:14px;grid-template-rows:auto 1fr" }, [saldo(t), proximos(t)]));
    v.appendChild(m);
  }
  /* la oferta relámpago: se prende y se apaga aquí. El servidor crea el cupón en Stripe y manda el tiempo */
  var OF = { pct: 9.45, minutos: 10, j: null, des: 0, caja: null, tic: 0 };
  function reloj5(ms) { var t = Math.ceil(ms / 1000), a = Math.floor(t / 60), b = t % 60; return (a < 10 ? "0" : "") + a + ":" + (b < 10 ? "0" : "") + b; }
  async function pideOferta(cuerpo) {
    var r = await api("/panel/oferta", cuerpo ? { cuerpo: cuerpo } : undefined); if (!r.ok) { if (cuerpo) aviso((r.j && r.j.mensaje) || "No se pudo. Intenta otra vez."); if (OF.caja) pintaOferta(); return false; }
    OF.j = r.j; OF.des = r.j.ahora - Date.now(); pintaOferta(); if (cuerpo && window.NLOferta) NLOferta.pregunta(); return true;
  }
  function cartaOferta() { OF.caja = el("section.pn-c.pn-of", { "aria-label": "Oferta relámpago" }); pintaOferta(); if (!OF.j || Date.now() - (OF.pedida || 0) > 15000) { OF.pedida = Date.now(); pideOferta(); } return OF.caja; }
  function pintaOferta() {
    var c = OF.caja, l = OF.j ? OF.j.ofertas : [], o = l[0], ahora = Date.now() + OF.des, viva = o && o.fin > ahora; clearInterval(OF.tic); c.textContent = ""; c.classList.toggle("viva", !!viva);
    if (viva) {
      var n = el("b.pn-of-reloj.pn-num", { texto: reloj5(o.fin - ahora) });
      c.appendChild(el("div.pn-of-fila", {}, [el("div.pn-of-que", {}, [el("h3", { texto: "Oferta prendida: \u2212" + o.pct + "%" }), el("p", { texto: o.ventas ? n1(o.ventas, "venta", "ventas") + " por " + dinero(o.monto) + " con esta oferta" : "Todos los que entren a la página la están viendo." })]), n,
        boton("Apagar ya", async function (e) { e.currentTarget.disabled = true; if (await pideOferta({ apagar: true })) aviso("Oferta apagada. Los precios ya son los normales."); })]));
      var vez = 0; OF.tic = setInterval(function () { if (!c.isConnected) { clearInterval(OF.tic); return; } var q = o.fin - Date.now() - OF.des; if (q <= 0) { pideOferta(); clearInterval(OF.tic); return; } n.textContent = reloj5(q); if (++vez % 40 === 0) pideOferta(); }, 500);
    } else {
      var otro = el("input.pn-i.pn-of-i", { type: "number", min: "1", max: "50", step: "0.01", inputmode: "decimal", placeholder: "Otro %", "aria-label": "Otro porcentaje", value: [9.45, 10, 15].indexOf(OF.pct) < 0 ? String(OF.pct) : null, on: { input: function (e) { var v = Number(e.target.value); if (v > 0) { OF.pct = v; $$(".pn-of-pct .pn-b", c).forEach(function (b) { b.setAttribute("aria-pressed", "false"); }); } } } });
      c.appendChild(el("div.pn-of-fila", {}, [el("div.pn-of-que", {}, [el("h3", { texto: "Oferta relámpago" }), el("p", { texto: "Baja Básico, Pro, EXCLUSIVE y Premium unos minutos. El descuento se pone solo en Stripe." })]),
        el("div.pn-chips.pn-of-pct", { role: "group", "aria-label": "Descuento" }, [9.45, 10, 15].map(function (p) { return boton(p + "%", function () { OF.pct = p; pintaOferta(); }, { puesto: OF.pct === p }); }).concat(otro)),
        el("div.pn-chips", { role: "group", "aria-label": "Cuánto dura" }, [5, 10, 15, 30].map(function (t) { return boton(t + " min", function () { OF.minutos = t; pintaOferta(); }, { puesto: OF.minutos === t }); })),
        el("div.pn-chips.pn-of-hace", {}, [boton("Ver cómo se ve", function () { if (window.NLOferta) NLOferta.demo(OF.pct, OF.minutos); }), mantener("Mantén para prender", async function (b) { if (await pideOferta({ pct: OF.pct, minutos: OF.minutos })) aviso("Oferta prendida: \u2212" + OF.pct + "% por " + OF.minutos + " minutos."); else b.disabled = false; })])]));
    }
    var pas = l.filter(function (x) { return x !== o || !viva; }); if (pas.length) c.appendChild(el("details.pn-tabla", {}, [el("summary", { texto: "Ofertas que ya hiciste" }), tabla(["Cuándo", ">Descuento", ">Duró", ">Ventas", ">Cobrado"], pas.map(function (x) { return el("tr", {}, [celda(diaA(x.inicio) + ", " + new Date(x.inicio - MX).toISOString().slice(11, 16)), celda(x.pct + "%", "der"), celda(Math.max(1, Math.round((x.fin - x.inicio) / 60000)) + " min", "der"), celda(ent(x.ventas), "der"), celda(dinero(x.monto), "der")]); }))]));
  }
  function cifra(titulo, valor, nota) { return el("div.pn-cifra", {}, [el("span", { texto: titulo }), el("b", { texto: valor }), nota ? el("small", { texto: nota }) : null]); }
  function pasosCascada(a) {
    var st = a.stripe, f = [["Cobrado con tarjeta y OXXO", st.cobrado, n1(st.n, "cobro", "cobros")]], est = st.estimado ? "estimada" : null;
    f.push(["Comisión de Stripe", -st.comisiones, est]); if (st.reembolsos) f.push(["Regresos a clientes", -st.reembolsos, null]); if (st.contracargos) f.push(["Contracargos", -st.contracargos, null]); if (st.otros) f.push(["Otros movimientos de Stripe", st.otros, null]);
    f.push(["Te pagaron a mano", a.aMano, a.aManoN ? n1(a.aManoN, "pago", "pagos") : null]); if (a.otros) f.push(["Otros ingresos", a.otros, "los que anotaste"]);
    f.push(["Gastos", -a.gastos, a.gastosFijos ? dinero(a.gastosFijos) + " son fijos" : null]);
    a.referidos.forEach(function (r) { f.push(["Comisión de " + nombreRef(r.ref), -r.total, n1(r.clientes, "cliente", "clientes") + (r.descontado ? ", menos " + dinero(r.descontado) + " de regresos" : "")]); });
    return f;
  }
  function cascada(a) {
    var f = pasosCascada(a), suma = 0, min = 0, max = 0, pun = [];
    f.forEach(function (x) { var de = suma; suma += x[1]; pun.push([de, suma]); min = Math.min(min, suma); max = Math.max(max, suma, de); }); pun.push([0, a.ganancia]); min = Math.min(min, a.ganancia);
    var r = max - min || 1; function px(n) { return ((n - min) / r * 100); }
    return el("ol.pn-casc", {}, f.concat([["Te queda", a.ganancia, null]]).map(function (x, i) {
      var p = pun[i], iz = Math.min(p[0], p[1]), de = Math.max(p[0], p[1]), total = i === f.length;
      return el("li" + (total ? ".total" : x[1] < 0 ? ".sale" : ""), {}, [el("span.que", {}, [x[0], x[2] ? el("small", { texto: x[2] }) : null]), el("span.via", { "aria-hidden": "true", style: "--fin:" + px(p[1]).toFixed(2) + "%" }, [Math.abs(x[1]) > .004 ? el("i" + (D.entra ? ".pn-crece" : ""), { style: "--n:" + i * 1.600 + ";left:" + px(iz).toFixed(2) + "%;width:" + Math.max(.2, px(de) - px(iz)).toFixed(2) + "%" }) : null]), el("span.cuanto.pn-num", { texto: total ? dinero(x[1]) : dinero(x[1], true) })]);
    }));
  }
  function porDia(t) {
    var C = [["Tarjeta y OXXO, ya sin comisión", "var(--g1)"], ["A mano y otros ingresos", "var(--g2)"], ["Gastos y regresos", "var(--g3)"]], hoy = t.dias.filter(function (d) { return !d.futuro; }), alg = hoy.some(function (d) { return d.neto || d.aMano || d.gastos; });
    if (!alg) return carta("", "Día por día", null, [el("p.pn-vacio", {}, [el("b", { texto: "Sin movimientos todavía" }), "Aquí se va a ver lo que entra y lo que sale cada día de " + mesDe(t.mes) + "."])]);
    var top = hoy.reduce(function (a, d) { return d.neto + d.aMano > a.neto + a.aMano ? d : a; }, hoy[0]);
    return carta("", "Día por día", null, [columnas({ alto: function (w) { return w < 600 ? 214 : 262; }, eje: ejeP, ancho: 24, alt: "Lo que entró y salió cada día", grupos: t.dias.map(function (d) {
      var filas = [["Tarjeta y OXXO", dinero(d.neto), C[0][1]], ["A mano y otros", dinero(d.aMano), C[1][1]], ["Gastos", dinero(-d.gastos), C[2][1]]]; if (d.ventas) filas.push([d.ventas === 1 ? "Pago recibido" : "Pagos recibidos", ent(d.ventas)]);
      return { etiqueta: String(+d.dia.slice(8)), titulo: d.futuro ? dia(d.dia) + ", todavía no llega" : dia(d.dia) + (d.dia === t.hoy ? ", hoy" : ""), arriba: [[Math.max(0, d.neto), C[0][1]], [d.aMano, C[1][1]]], abajo: [[d.gastos + Math.max(0, -d.neto), C[2][1]]], filas: d.futuro ? [] : filas, marca: d === top ? dinero(d.neto + d.aMano).replace(/\.\d\d$/, "") : null };
    }) }), verTabla(["Día", ">Tarjeta y OXXO", ">A mano", ">Gastos", ">Pagos"], hoy.filter(function (d) { return d.neto || d.aMano || d.gastos; }).map(function (d) { return [dia(d.dia), dinero(d.neto), dinero(d.aMano), dinero(-d.gastos), ent(d.ventas)]; }))], [leyenda(C)]);
  }
  function saldo(t) {
    var x = t.saldo; if (!x || x.error) return carta("", "Tu saldo en Stripe", null, [el("p.pn-nota", { texto: x ? "Stripe no contestó: " + x.error : "Stripe no está conectado." })]);
    var E = { paid: "Depositado", in_transit: "En camino", pending: "Programado", failed: "Falló", canceled: "Cancelado" };
    return carta("", "Tu saldo en Stripe", null, [el("dl.pn-datos", {}, [el("dt", { texto: "Disponible" }), el("dd.pn-num", {}, [el("b", { texto: dinero(x.disponible) })]), el("dt", { texto: "Todavía no se libera" }), el("dd.pn-num", { texto: dinero(x.pendiente) })]),
      x.depositos.length ? el("div", { style: "margin-top:18px" }, [tabla(["Depósitos a tu banco", ">Monto"], x.depositos.slice(0, 4).map(function (p) { return el("tr", {}, [celda([E[p.estado] || p.estado, el("small", { texto: (p.estado === "paid" ? "Llegó el " : "Llega el ") + diaA(p.llega) })]), celda(dinero(p.monto), "der")]); }))]) : el("p.pn-nota.pn-pie", { texto: "Todavía no hay depósitos." })]);
  }
  /* lo ultimo que paso: ventas, regresos y lo que tu cambiaste */
  function ultimo(t) {
    var l = []; t.ventas.forEach(function (x) {
      var q = "#" + x.num + (t.nombres[x.num] ? " " + t.nombres[x.num] : ""), p = NOM[x.plan] || x.plan, d = x.ref ? ", de " + nombreRef(x.ref) : "";
      if (x.estado === "esperando") l.push([x.fecha, q + " sacó ficha de OXXO", p + ", todavía no la paga" + d, dinero(x.monto), x.num]);
      else { if (isoDe(x.fecha).slice(0, 7) === t.mes) l.push([x.fecha, q + (x.renovar ? " renovó " : " compró ") + p, (METODO[x.metodo] || x.metodo) + (x.auto && x.renovar ? ", se cobró solo" : "") + d, dinero(x.monto, true), x.num]); if (x.devueltoFecha && isoDe(x.devueltoFecha).slice(0, 7) === t.mes) l.push([x.devueltoFecha, "Se le regresó a " + q, p + d, dinero(-(x.devuelto || x.monto)), x.num]); }
    });
    if (t.actual.abierto) t.actividad.forEach(function (x) { if (x.accion !== "pago" && isoDe(x.fecha).slice(0, 7) === t.mes) l.push([x.fecha, x.num ? "#" + x.num + (t.nombres[x.num] ? " " + t.nombres[x.num] : "") : x.dice, x.num ? x.dice : "Lo hiciste tú", "", x.num]); });
    l.sort(function (a, b) { return b[0] - a[0]; });
    function hora(ms) { var d = isoDe(ms), h = new Date(ms - MX).toISOString().slice(11, 16); return (d === t.hoy ? "hoy" : entreDias(d, t.hoy) === 1 ? "ayer" : dia(d)) + ", " + h; }
    return carta("c7", "Lo último", null, [l.length ? tabla(["Qué pasó", ">Monto"], l.slice(0, 11).map(function (x) { return el("tr" + (x[4] ? ".clic" : ""), { on: x[4] ? { click: function () { cuenta(x[4]); } } : {} }, [celda([el("b", { texto: x[1] }), el("small", { texto: x[2] })]), celda([x[3], el("small", { texto: hora(x[0]) })], "der")]); })) : el("p.pn-vacio", {}, [el("b", { texto: "Nada todavía" }), "Aquí sale cada venta, renovación y cambio en cuanto pasa."])]);
  }
  function proximos(t) {
    var q = t.suscripciones; if (!q) return carta("", "Cobros que vienen", null, [el("p.pn-nota", { texto: "Stripe no contestó." })]);
    var l = q.proximos, tot = l.reduce(function (a, x) { return a + x.monto; }, 0);
    return carta("", "Cobros que vienen", null, l.length ? [tabla(["Se cobran solos", ">Monto"], l.slice(0, 4).map(function (x) { return el("tr.clic", { on: { click: function () { if (x.num) cuenta(x.num); } } }, [celda([x.num ? "#" + x.num + (t.nombres[x.num] ? " " + t.nombres[x.num] : "") : "Sin cuenta", el("small", { texto: diaA(x.fecha) + ", " + falta(entreDias(t.hoy, isoDe(x.fecha))) })]), celda(dinero(x.monto), "der")]); })), el("p.pn-nota.pn-pie", { texto: (l.length > 4 ? "Y " + (l.length - 4) + " más. " : "") + "En total " + dinero(tot) + " en los próximos 32 días, antes de comisión." })] : [el("p.pn-nota", { texto: "Nadie tiene cobro automático en los próximos días." })]);
  }

  /* =================================================================== DINERO */
  var METODO = { card: "Tarjeta", oxxo: "OXXO", link: "Link", transferencia: "Transferencia", efectivo: "Efectivo", deposito: "Depósito", "a mano": "A mano" };
  function libro(t) {                         // todo lo que se movio en el mes, con su signo
    var f = [], a = t.actual, de = function (ms) { return isoDe(ms).slice(0, 7) === t.mes; };
    t.ventas.forEach(function (x) {
      var quien = "#" + x.num + (t.nombres[x.num] ? " " + t.nombres[x.num] : ""), plan = NOM[x.plan] || x.plan;
      if (x.estado === "esperando") { f.push({ fecha: x.fecha, que: "Ficha de OXXO sin pagar", sub: quien + ", " + plan, metodo: "OXXO", bruto: x.monto, espera: true, num: x.num }); return; }
      if (de(x.fecha)) f.push({ fecha: x.fecha, tipo: "entra", que: (x.renovar ? "Renovación" : "Cliente nuevo") + ", " + plan + (x.periodo > 1 ? " " + x.periodo + " meses" : ""), sub: quien + (x.ref ? ", de " + nombreRef(x.ref) : ""), metodo: METODO[x.metodo] || x.metodo, bruto: x.monto, comision: x.manual ? 0 : x.comision, neto: x.manual ? x.monto : x.neto, num: x.num, id: x.id, manual: x.manual });
      if (x.devueltoFecha && de(x.devueltoFecha) || x.estado === "reembolsado" && !x.devueltoFecha && de(x.fecha)) f.push({ fecha: x.devueltoFecha || x.fecha, tipo: "sale", que: x.estado === "reembolsado" ? "Regreso completo" : "Regreso de una parte", sub: quien + ", pagó el " + dia(x.fecha), metodo: METODO[x.metodo] || x.metodo, neto: -(x.devuelto || x.monto), num: x.num });
    });
    a.movimientos.forEach(function (m) { f.push({ fecha: m.fecha, tipo: m.tipo === "ingreso" ? "entra" : "sale", que: m.concepto, sub: m.tipo === "ingreso" ? "Otro ingreso" : "Gasto, " + (CAT[m.categoria] || "Otros"), neto: m.tipo === "ingreso" ? m.monto : -m.monto, mov: m.id }); });
    a.fijos.forEach(function (x) { f.push({ fecha: Date.parse(t.mes + "-" + ("0" + x.dia).slice(-2) + "T18:00:00Z"), tipo: "sale", que: x.concepto, sub: "Gasto de cada mes, " + (CAT[x.categoria] || "Otros"), neto: -x.monto, espera: x.pendiente }); });
    t.pagosRef.forEach(function (p) { f.push({ fecha: p.fecha, tipo: "ref", que: "Pago a " + nombreRef(p.ref), sub: "Corte de " + mesDe(p.mes), metodo: p.nota || "", neto: -p.monto, aparte: true }); });
    return f.sort(function (x, y) { return y.fecha - x.fecha; });
  }
  function vDinero(v, t) {
    var a = t.actual, m = el("div.pn-malla"), l = libro(t), q = t.cuadre;
    v.appendChild(barraMes(t, [boton("Descargar CSV", function () { csvLibro(t, l); }, { ico: "baja" }), boton("Anotar", function () { anotar(); }, { si: true, ico: "mas" })])); franjas(t, m);
    /* el cuadre: que cada cobro de Stripe tenga su venta */
    if (q) {
      var mal = q.sinVenta.length + q.sinCobro.length;
      m.appendChild(el("div.pn-franja" + (mal ? "" : ".bien"), {}, [ico(mal ? "alerta" : "bien"), el("span", { texto: mal ? "Hay " + n1(mal, "cobro que no cuadra", "cobros que no cuadran") + " con Stripe. Están marcados abajo." : q.cobros ? "Cuadra con Stripe al centavo: " + (q.cobros === 1 ? "su único cobro tiene su venta." : "los " + ent(q.cobros) + " cobros tienen su venta.") : "Stripe no tuvo cobros en " + mesDe(t.mes) + "." }), a.abierto ? null : boton("Volver a revisar", async function () { await api("/panel/recalcular", { cuerpo: { mes: t.mes } }); traer(true, true); }, { chico: true })]));
      if (mal) m.appendChild(carta("", "Lo que no cuadra", null, [tabla(["Qué pasó", "Fecha", ">Monto"], q.sinVenta.map(function (x) { return el("tr", {}, [celda([el("b", { texto: "Cobro en Stripe sin venta aquí" }), el("small", { texto: (x.correo || "sin correo") + ". Búscalo en Stripe con " + x.cargo })]), celda(diaA(x.fecha), "nw"), celda(dinero(x.monto), "der")]); }).concat(q.sinCobro.map(function (x) { return el("tr", {}, [celda([el("b", { texto: "Venta de la cuenta #" + x.num + " sin cobro en Stripe" }), el("small", { texto: "Revisa si se pagó antes de contarla." })]), celda(diaA(x.fecha), "nw"), celda(dinero(x.monto), "der")]); })))]));
    }
    /* mes por mes */
    if (t.historia.length < 2) m.appendChild(carta("c7", "Mes por mes", null, [el("p.pn-vacio", {}, [el("b", { texto: "Por ahora solo hay " + mesDe(t.mes) }), "Cuando empiece " + mesDe(mover(t.mes, 1)) + " aquí se comparan: cuánto entró y cuánto te quedó cada mes."])]));
    else m.appendChild(carta("c7", "Mes por mes", null, [columnas({ juntas: true, siempre: true, alto: 340, eje: ejeP, alt: "Lo que entró y lo que te quedó cada mes", grupos: t.historia.map(function (h) {
      return { etiqueta: mesDe(h.mes).slice(0, 3), titulo: mesLargo(h.mes) + (h.abierto ? ", hasta hoy" : ""), arriba: [[h.entro, "var(--g3)"], [h.ganancia, "var(--g1)"]], marcaEn: 1, marca: t.historia.length < 7 || h.mes === t.mes ? dinero(h.ganancia).replace(/\.\d\d$/, "") : null, clic: function () { D.mes = h.mes === D.hoy.slice(0, 7) ? null : h.mes; if (T()) pinta(false); traer(false); }, filas: [["Entró", dinero(h.entro), "var(--g3)"], ["Te quedó", dinero(h.ganancia), "var(--g1)"], ["Gastos", dinero(-h.gastos)], ["Comisiones de referidos", dinero(-h.comisionReferidos)], ["Clientes nuevos", ent(h.nuevas)], ["Renovaciones", ent(h.renovaciones)]] };
    }) }), verTabla(["Mes", ">Cobrado", ">Comisión de Stripe", ">A mano y otros", ">Entró", ">Gastos", ">Referidos", ">Te quedó"], t.historia.map(function (h) { return [mesLargo(h.mes), dinero(h.stripe.cobrado), dinero(-h.stripe.comisiones), dinero(h.aMano + h.otros), dinero(h.entro), dinero(-h.gastos), dinero(-h.comisionReferidos), dinero(h.ganancia)]; }))], [leyenda([["Entró", "var(--g3)"], ["Te quedó", "var(--g1)"]])]));
    /* gastos */
    var cats = Object.keys(CAT).map(function (k) { return [CAT[k], a.porCategoria[k] || 0, dinero(a.porCategoria[k] || 0)]; }).sort(function (x, y) { return y[1] - x[1]; });
    m.appendChild(el("div.pn-c.c5", { style: "background:none;padding:0;display:grid;gap:14px;grid-template-rows:auto 1fr" }, [
      carta("", "En qué se fue", null, [lista(cats, { col: "106px" }), el("p.pn-nota.pn-pie", { texto: "Total de gastos: " + dinero(a.gastos) + "." })]),
      carta("", "Gastos de cada mes", null, [a.fijos.length ? tabla(["Concepto", ">Monto", ""], a.fijos.map(function (x) { return el("tr", {}, [celda([x.concepto, el("small", { texto: "Cada día " + x.dia + (x.pendiente ? ", falta" : ", ya contó") })]), celda(dinero(x.monto), "der"), el("td.der", { style: "width:34px" }, [el("button.pn-x", { type: "button", "aria-label": "Quitar " + x.concepto, title: "Quitar", on: { click: function () { quitarFijo(x); } } }, [ico("x")])])]); })) : el("p.pn-nota", { texto: "Pon aquí lo que pagas cada mes (dominio, Canva, suscripciones) y se resta solo cuando llega su día." }), el("p.pn-pie", {}, [boton("Agregar", function () { anotar("fijo"); }, { chico: true, ico: "mas" })])]),
    ]));
    /* el libro */
    var ver = l.filter(function (x) { return !D.libro || (D.libro === "entra" ? x.tipo === "entra" : x.tipo === "sale" || x.tipo === "ref"); }), entra = 0, sale = 0;
    l.forEach(function (x) { if (x.espera || x.aparte) return; if (x.neto > 0) entra += x.neto; else sale += x.neto || 0; });
    var filas = ver.slice(0, D.todo ? 1e4 : 15).map(function (x) {
      var quita = x.mov || (x.manual && x.id);
      return el("tr" + (x.espera ? ".apagado" : "") + (x.num ? ".clic" : ""), { on: x.num ? { click: function (e) { if (!e.target.closest(".pn-x")) cuenta(x.num); } } : {} }, [celda(dia(x.fecha), "solo-ancho.nw"), celda([el("b", { texto: x.que }), el("small", {}, [el("span.solo-cel", { texto: dia(x.fecha) + ", " }), (x.sub || "") + (x.espera && x.neto ? ", todavía no toca" : "")])]), celda(x.metodo || "", "solo-ancho"),
        celda(x.bruto ? dinero(x.bruto) : "", "der.solo-ancho"), celda(x.comision ? dinero(-x.comision) : x.comision === null ? "sin dato" : "", "der.solo-ancho"), celda([el("b", { texto: x.neto == null ? (x.espera ? dinero(x.bruto) : dinero(x.bruto - (x.comision || 0))) : dinero(x.neto, true) }), x.espera ? el("small", { texto: "no cuenta" }) : x.aparte ? el("small", { texto: "ya contado" }) : null], "der"),
        el("td.der", { style: "width:34px" }, [quita ? el("button.pn-x", { type: "button", "aria-label": "Borrar " + x.que, title: "Borrar", on: { click: function () { borrar(x); } } }, [ico("x")]) : null])]);
    });
    m.appendChild(carta("", "Movimientos", null, [filas.length ? tabla(["Fecha@solo-ancho", "Movimiento", "Cómo@solo-ancho", ">Pagó@solo-ancho", ">Comisión@solo-ancho", ">Te llegó", ""], filas) : el("p.pn-vacio", {}, [el("b", { texto: "Nada por aquí" }), "No hay movimientos de este tipo en " + mesDe(t.mes) + "."]),
      ver.length > 15 && !D.todo ? el("p.pn-pie", {}, [boton("Ver los " + ver.length, function () { D.todo = true; pinta(false); }, { chico: true })]) : null,
      el("p.pn-nota.pn-pie", { texto: "Entró " + dinero(entra) + " y salió " + dinero(-sale) + " sin contar comisiones de referidos. Lo que les pagas aparece aquí pero se resta como comisión, no como gasto." })],
      [el("div.pn-chips", {}, [["", "Todo"], ["entra", "Entradas"], ["sale", "Salidas"]].map(function (x) { return boton(x[1], function () { D.libro = x[0]; D.todo = false; pinta(false); }, { chico: true, puesto: D.libro === x[0] }); }))]));
    v.appendChild(m);
  }
  function confirmar(titulo, texto, si, fn) { var h = abrirHoja(titulo, texto, [el("div.pn-acc", {}, [mantener(si, async function () { await fn(); h.cerrar(); vieja(); traer(true); }), boton("Mejor no", function () { h.cerrar(); })]), el("p.pn-nota.pn-pie", { texto: "Mantén el clic 1 segundo para confirmar, como en la app." })]); }
  function borrar(x) { confirmar("Borrar este movimiento", x.que + " por " + dinero(Math.abs(x.neto)) + ", del " + dia(x.fecha) + ".", "Borrar", async function () { var r = x.mov ? await api("/panel/finanzas/mov", { cuerpo: { borrar: x.mov } }) : await api("/panel/venta/borrar", { cuerpo: { id: x.id } }); aviso(r.ok ? "Borrado." : r.j.mensaje || "No se pudo borrar."); }); }
  function quitarFijo(x) {
    var h = abrirHoja("Quitar " + x.concepto, dinero(x.monto) + " cada día " + x.dia + ".", [el("div.pn-forma", {}, [el("p.pn-nota", { texto: "Si ya no lo vas a pagar, deja de contar desde este mes y los meses pasados se quedan igual. Si lo anotaste por error, bórralo de todos los meses." }),
      el("div.pn-acc", {}, [boton("Ya no lo pago", async function () { await api("/panel/fijos", { cuerpo: { terminar: x.id } }); h.cerrar(); aviso("Deja de contar desde este mes."); traer(true); }, { si: true }), mantener("Borrar de todos los meses", async function () { await api("/panel/fijos", { cuerpo: { borrar: x.id } }); h.cerrar(); aviso("Borrado."); traer(true); })])])]);
  }

  /* =================================================================== REFERIDOS */
  function vReferidos(v, t) {
    var R = D.refs.referidos, meta = D.refs.meta, m = el("div.pn-malla");
    v.appendChild(barraMes(t, [interruptor("Mes de exámenes", t.actual.examenes, async function (si) { await api("/panel/finanzas/examenes", { cuerpo: { mes: t.mes, si: si } }); aviso(si ? mesLargo(t.mes) + " cuenta como mes de exámenes." : mesLargo(t.mes) + " cuenta como mes normal."); vieja(); traer(true); })]));
    if (!R.length) { v.appendChild(el("p.pn-vacio", {}, [el("b", { texto: "Todavía no vende nadie con referido" }), "Su link es tu página con ?ref= y su nombre al final, por ejemplo ?ref=NOMBRE."])); return; }
    var r = R.filter(function (x) { return x.ref === D.ref; })[0] || R[0], quien = nombreRef(r.ref), c = r.meses.filter(function (x) { return x.mes === t.mes; })[0] || { mes: t.mes, items: [], fuera: [], descuentos: [], pagos: [], clientes: 0, base: 0, bruto: 0, total: 0, pagado: 0, saldo: 0, descontado: 0, nuevas: 0, renovaciones: 0, examenes: t.actual.examenes, detalle: "Sin ventas este mes" };
    if (R.length > 1) v.appendChild(el("div.pn-chips", { style: "margin:-6px 0 16px" }, R.map(function (x) { return boton(nombreRef(x.ref), function () { D.ref = x.ref; pinta(false); }, { chico: true, puesto: x === r }); })));
    var faltan = meta - c.clientes, ab = t.actual.abierto;
    /* la gota de los 35 */
    m.appendChild(carta("c5", "Clientes de " + mesDe(t.mes), null, [el("div.pn-meta", {}, [gotaMeta(c.clientes / meta), el("div", {}, [el("b.gran", { texto: ent(c.clientes) + " de " + meta }),
      el("p", { texto: c.examenes ? (faltan > 0 ? (ab ? "Va ganando 30% de todas. Si llega a " + meta + " le toca 40% de todas." : "Se quedó en 30% de todas.") : "Llegó a " + meta + ": le toca 40% de todas.") : (faltan > 0 ? "Gana 25% de cada una" + (ab ? ". Del cliente " + meta + " en adelante, 40%." : ".") : "25% de los primeros " + (meta - 1) + " y 40% de los otros " + (c.clientes - meta + 1) + ".") }), el("p", { texto: n1(c.nuevas, "nuevo", "nuevos") + " y " + n1(c.renovaciones, "renovación", "renovaciones") })])])]));
    /* cuanto se le debe */
    var datos = [["Le llegó a NO LIMIT por sus clientes", dinero(c.base)], ["Su comisión", dinero(c.bruto) + (c.estimado ? " (estimada)" : "")]]; if (c.descontado) datos.push(["Menos lo que se regresó", dinero(-c.descontado)]); if (c.pagado) datos.push(["Ya le pagaste de este mes", dinero(-c.pagado)]);
    m.appendChild(carta("c7", ab ? "Va ganando este mes" : c.saldo > .004 ? "Le debes de " + mesDe(t.mes) : "Corte de " + mesDe(t.mes), null, [el("b", { class: "pn-grande", style: "display:block;font-size:clamp(44px,5vw,66px);font-weight:830;letter-spacing:-.055em;line-height:1;font-variation-settings:'wdth' 108;margin:2px 0 18px", texto: dinero(ab ? c.total : c.saldo) }),
      el("dl.pn-datos", {}, datos.reduce(function (a, x) { a.push(el("dt", { texto: x[0] }), el("dd.pn-num", { texto: x[1] })); return a; }, [])),
      el("div.pn-acc", { style: "margin-top:20px" }, [boton("Registrar un pago", function () { pagarRef(r, c); }, { si: true }), boton("Imagen del corte", function () { imagenCorte(r, c); }, { ico: "baja", no: !c.items.length }), boton("Copiar resumen", function () { copiar(textoCorte(r, c)); }, { ico: "copia", no: !c.items.length })]),
      el("p.pn-nota.pn-pie", { texto: "Entre todos los meses ha ganado " + dinero(r.ganado) + ", le has pagado " + dinero(r.pagado) + (r.saldo > .004 ? " y le debes " + dinero(r.saldo) + (ab ? ", contando lo que va de " + mesDe(t.mes) + "." : ".") : r.saldo < -.004 ? ", o sea " + dinero(-r.saldo) + " de más." : ". Están a mano.") })]));
    /* venta por venta */
    var filas = c.descuentos.map(function (d) { return el("tr", {}, [celda("", "solo-ancho"), celda([el("b", { texto: "Regreso de la cuenta #" + d.num }), el("small", { texto: "La había ganado en " + mesDe(d.mesVenta) })]), celda("", "der.solo-ancho"), celda("", "der.solo-ancho"), celda("", "der.solo-ancho"), celda(dinero(-d.monto), "der"), celda("")]); }).concat(c.items.map(function (x) { return [x, false]; }).concat(c.fuera.map(function (x) { return [x, true]; })).sort(function (a, b) { return b[0].fecha - a[0].fecha; }).map(function (x) { return fila(x[0], x[1]); }));      // (lo mas nuevo arriba)
    function fila(x, no) {
      return el("tr.clic" + (no ? ".apagado" : ""), { on: { click: function (e) { if (!e.target.closest(".pn-ajuste")) cuenta(x.num); } } }, [celda(dia(x.fecha), "solo-ancho.nw"), celda([el("b", { texto: "#" + x.num + " " + (NOM[x.plan] || x.plan) + (x.periodo > 1 ? ", " + x.periodo + " meses" : "") }), el("small", {}, [el("span.solo-cel", { texto: dia(x.fecha) + ", " }), (x.renovar ? "renovación" : "cliente nuevo") + (x.manual ? ", pagó a mano" : "") + (no ? ". " + x.motivo : "") + (t.nombres[x.num] ? " (" + t.nombres[x.num] + ")" : "")])]),
        celda(dinero(x.monto), "der.solo-ancho"), celda(no ? "" : dinero(x.base) + (x.estimado ? "*" : ""), "der.solo-ancho"), celda(no ? "" : pct(x.pct), "der.solo-ancho"), celda(no ? dinero(0) : [el("b", { texto: dinero(x.corte) }), el("small.solo-cel", { texto: pct(x.pct) + " de " + dinero(x.base) })], "der"),
        el("td.der", { style: "width:56px" }, [x.manual || no && /No cuenta/.test(x.motivo) ? interruptor("", !no, async function (si) { var q = await api("/panel/venta/editar", { cuerpo: { id: x.id, cuentaRef: si } }); aviso(q.ok ? (si ? "Ahora sí cuenta para " + quien + "." : "Ya no cuenta para " + quien + ".") : "No se pudo cambiar."); vieja(); traer(true); }, "Cuenta para la comisión de " + quien) : null])]);
    }
    var muchas = filas.length > 18 && !D.todas; m.appendChild(carta("", "Venta por venta", c.detalle + ".", [filas.length ? tabla(["Fecha@solo-ancho", "Cuenta", ">Pagó@solo-ancho", ">Llegó@solo-ancho", ">Le toca@solo-ancho", ">Comisión", ">"], muchas ? filas.slice(0, 15) : filas) : el("p.pn-vacio", {}, [el("b", { texto: "Sin ventas en " + mesDe(t.mes) }), "Cuando alguien compre con su link sale aquí."]), muchas ? el("p.pn-pie", {}, [boton("Ver las " + filas.length, function () { D.todas = true; pinta(false); }, { chico: true })]) : null,
      c.items.some(function (x) { return x.manual; }) ? el("p.pn-nota.pn-pie", { texto: "El interruptor sale en las ventas que te pagaron a mano: apágalo si esa no le toca." }) : null, c.items.some(function (x) { return x.estimado; }) ? el("p.pn-nota.pn-pie", { texto: "* Estimado: Stripe todavía no da la comisión real de ese cobro." }) : null]));
    /* mes por mes y pagos */
    var ms = r.meses.slice().reverse(), pagos = r.meses.reduce(function (a, x) { return a.concat(x.pagos); }, []).concat(r.pagosSueltos || []).sort(function (a, b) { return b.fecha - a.fecha; });
    if (ms.length < 2) m.appendChild(carta("c7", "Lo que gana y lo que le pagas", null, [el("p.pn-vacio", {}, [el("b", { texto: "Este es su primer mes" }), "Cuando tenga más de uno aquí se compara lo que ganó con lo que le pagaste."])]));
    else m.appendChild(carta("c7", "Lo que gana y lo que le pagas", null, [columnas({ juntas: true, siempre: true, alto: 224, eje: ejeP, alt: "Comisión ganada y pagada cada mes", grupos: ms.map(function (x) { return { etiqueta: mesDe(x.mes).slice(0, 3), titulo: mesLargo(x.mes), arriba: [[x.total, "var(--g1)"], [x.pagado, "var(--g3)"]], marca: ms.length < 6 || x.mes === t.mes ? dinero(x.total).replace(/\.\d\d$/, "") : null, filas: [["Ganó", dinero(x.total), "var(--g1)"], ["Le pagaste", dinero(x.pagado), "var(--g3)"], ["Falta", dinero(x.saldo)], ["Clientes", ent(x.clientes)]] }; }) }),
      verTabla(["Mes", ">Clientes", ">Llegó", ">Ganó", ">Pagado", ">Falta"], ms.map(function (x) { return [mesLargo(x.mes), ent(x.clientes), dinero(x.base), dinero(x.total), dinero(x.pagado), dinero(x.saldo)]; }))], [leyenda([["Ganó", "var(--g1)"], ["Le pagaste", "var(--g3)"]])]));
    m.appendChild(carta("c5", "Pagos a " + quien, null, [pagos.length ? tabla(["Fecha", ">Monto", ""], pagos.slice(0, 12).map(function (p) { return el("tr", {}, [celda([diaA(p.fecha), el("small", { texto: "Corte de " + mesDe(p.mes) + (p.nota ? ", " + p.nota.toLowerCase() : "") })]), celda(dinero(p.monto), "der"), el("td.der", { style: "width:34px" }, [el("button.pn-x", { type: "button", "aria-label": "Borrar pago", title: "Borrar", on: { click: function () { confirmar("Borrar este pago", dinero(p.monto) + " del " + diaA(p.fecha) + ".", "Borrar", async function () { await api("/panel/referidos/pago", { cuerpo: { borrar: p.id } }); aviso("Pago borrado."); }); } } }, [ico("x")])])]); })) : el("p.pn-nota", { texto: "Todavía no registras pagos. Cuando le transfieras, anótalo para que el saldo quede exacto." })]));
    v.appendChild(m);
  }
  function interruptor(texto, puesto, fn, alt) { var i = el("input", { type: "checkbox", role: "switch", "aria-label": alt || texto }); i.checked = Boolean(puesto); i.addEventListener("change", function () { i.disabled = true; fn(i.checked); }); return el("label.pn-ajuste", {}, [texto || null, i]); }
  function gotaMeta(f) {
    var id = "pnG" + Math.random().toString(36).slice(2, 7), forma = "M60 4C78 36 112 68 112 104a52 50 0 0 1-104 0C8 68 42 36 60 4Z", y = 154 - 142 * Math.max(0, Math.min(1, f)), ola = "M-120 " + y; for (var x = -120; x < 260; x += 60) ola += "q15 " + (x / 60 % 2 ? 5 : -5) + " 30 0t30 0"; ola += "V170H-120Z";
    return s("svg", { viewBox: "0 0 120 158", role: "img", "aria-label": pct(f) + " de la meta" }, [s("defs", {}, [s("clipPath", { id: id }, [s("path", { d: forma })]), s("linearGradient", { id: id + "l", x1: 0, y1: 0, x2: 0, y2: 1 }, [s("stop", { offset: 0, "stop-color": "#fff" }), s("stop", { offset: 1, "stop-color": "#bcbcc9" })])]),
      s("path", { d: forma, fill: "#1d1d21" }), s("g", { "clip-path": "url(#" + id + ")" }, [f > 0 ? s("path", { class: "ola", d: ola, fill: "url(#" + id + "l)" }) : null]), s("path", { d: forma, fill: "none", stroke: "rgba(255,255,255,.4)", "stroke-width": 1.500 })]);
  }
  function pagarRef(r, c) {
    var monto = el("input.pn-i", { type: "number", min: "0", step: "0.01", inputmode: "decimal", value: c.saldo > 0 ? c.saldo.toFixed(2) : "" }), fecha = el("input.pn-i", { type: "date", value: D.hoy, max: D.hoy }), nota = el("input.pn-i", { maxlength: "120", placeholder: "Transferencia, folio…" }), err = el("p.pn-err", { role: "alert" });
    var h = abrirHoja("Pago a " + nombreRef(r.ref), "Corte de " + mesLargo(c.mes).toLowerCase() + ". " + (c.saldo > .004 ? "Le falta " + dinero(c.saldo) + "." : "No le debes nada de este mes."), [el("div.pn-forma", {}, [el("div.pn-dos", {}, [campo("Cuánto le pagaste", monto), campo("Qué día", fecha)]), campo("Nota (si quieres)", nota), err,
      boton("Guardar pago", async function (e) { var b = e.currentTarget; b.disabled = true; var q = await api("/panel/referidos/pago", { cuerpo: { ref: r.ref, mes: c.mes, monto: monto.value, fecha: fecha.value, nota: nota.value } }); b.disabled = false; if (!q.ok) { err.textContent = q.j.mensaje || "No se pudo guardar."; return; } h.cerrar(); vieja(); aviso("Pago guardado."); traer(true); }, { si: true })])]);
  }
  function textoCorte(r, c) {
    return ["Corte de " + mesLargo(c.mes).toLowerCase() + " · " + nombreRef(r.ref), n1(c.clientes, "cliente", "clientes") + " (" + n1(c.nuevas, "nuevo", "nuevos") + ", " + n1(c.renovaciones, "renovación", "renovaciones") + ")", ""].concat(c.items.map(function (x) { return dia(x.fecha) + " · #" + x.num + " " + (NOM[x.plan] || x.plan) + " · pagó " + dinero(x.monto) + " · llegó " + dinero(x.base) + " · " + pct(x.pct) + " = " + dinero(x.corte); }),
      c.descuentos.map(function (d) { return "Regreso #" + d.num + " (" + mesDe(d.mesVenta) + "): " + dinero(-d.monto); }), ["", "Comisión: " + dinero(c.total)], c.pagado ? ["Pagado: " + dinero(c.pagado), "Falta: " + dinero(c.saldo)] : []).join("\n");
  }
  function copiar(t) { try { navigator.clipboard.writeText(t).then(function () { aviso("Copiado."); }, function () { aviso("No se pudo copiar."); }); } catch (e) { aviso("No se pudo copiar."); } }
  /* la imagen que se le manda al referido cada mes: fecha, plan, monto, tipo y estado; sin nombres de clientes */
  async function imagenCorte(r, c) {
    try { await Promise.all(["800 40px Archivo", "600 26px Archivo", "500 26px Archivo"].map(function (f) { return document.fonts.load(f); })); } catch (e) {}
    var W = 1240, P = 64, F = 58, fil = c.items.map(function (x) { return [dia(x.fecha), "#" + x.num, NOM[x.plan] || x.plan, x.renovar ? "Renovación" : "Nueva", x.estado === "reembolsado" ? "Regresada" : "Activa", dinero(x.monto), dinero(x.base), pct(x.pct), dinero(x.corte)]; });
    var res = [["Comisión del mes", dinero(c.bruto)]]; if (c.descontado) res.push(["Menos regresos", dinero(-c.descontado)]); if (c.pagado) res.push(["Ya pagado", dinero(-c.pagado)]); res.push([c.saldo > .004 ? "Por pagar" : "Total", dinero(c.pagado ? c.saldo : c.total)]);
    var y0 = 330, H = y0 + 54 + fil.length * F + 46 + res.length * 54 + 116, k = document.createElement("canvas"), g = k.getContext("2d"); k.width = W; k.height = H; g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    var gr = g.createLinearGradient(0, 0, 0, 190); gr.addColorStop(0, "#fff"); gr.addColorStop(1, "#d5d5de"); g.fillStyle = gr; g.fillRect(0, 0, W, 96);
    for (var i = 0; i < 19; i++) { var x = W * (i + .5) / 19 + Math.sin(i * 12.900 + r.ref.length) * 18, w = 8 + Math.abs(Math.sin(i * 7.100 + 2)) * 9, l = 14 + Math.abs(Math.sin(i * 3.300 + 1)) * 62; g.beginPath(); g.moveTo(x - w * 2.300, 95); g.quadraticCurveTo(x - w, 99, x - w * .9, 96 + l * .5); g.quadraticCurveTo(x - w * .8, 96 + l * .8, x - w, 96 + l); g.arc(x, 96 + l, w, Math.PI, 0, true); g.quadraticCurveTo(x + w * .8, 96 + l * .8, x + w * .9, 96 + l * .5); g.quadraticCurveTo(x + w, 99, x + w * 2.300, 95); g.fill(); }
    function t(texto, x, y, f, color, der) { g.font = f + " Archivo, Arial, sans-serif"; g.fillStyle = color; g.textAlign = der ? "right" : "left"; g.fillText(texto, x, y); }
    t("NO LIMIT", P, 62, "800 38px", "#0b0b0d"); t(nombreRef(r.ref), W - P, 62, "700 32px", "#0b0b0d", true); t("Corte de " + mesLargo(c.mes).toLowerCase(), P, 252, "800 62px", "#fff"); t(n1(c.clientes, "cliente", "clientes") + ". " + c.detalle.charAt(0).toUpperCase() + c.detalle.slice(1) + ".", P, 296, "500 26px", "#aeaeb6");
    var X = [P, 172, 268, 424, 584, 806, 944, 1028, W - P], C = ["Fecha", "Cuenta", "Plan", "Tipo", "Estado", "Pagó", "Llegó", "", "Comisión"]; C.forEach(function (h, i) { t(h, X[i], y0 + 32, "500 23px", "#8d8d95", i > 4); });
    fil.forEach(function (f, j) { var y = y0 + 54 + j * F; g.fillStyle = "rgba(255,255,255,.13)"; g.fillRect(P, y, W - 2 * P, 1); f.forEach(function (v, i) { t(v, X[i], y + 38, (i === 8 ? "700" : "500") + " 25px", i === 8 ? "#fff" : i === 6 || i === 7 ? "#aeaeb6" : "#e6e6ea", i > 4); }); });
    var yr = y0 + 54 + fil.length * F; g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(P, yr, W - 2 * P, 2); res.forEach(function (f, j) { var u = j === res.length - 1; t(f[0], P, yr + 56 + j * 54, (u ? "760 34px" : "500 27px"), u ? "#fff" : "#aeaeb6"); t(f[1], W - P, yr + 56 + j * 54, (u ? "800 40px" : "600 27px"), "#fff", true); });
    t("Llegó: lo que queda después de la comisión de Stripe u OXXO. Las ventas que se regresan se descuentan.", P, H - 42, "500 21px", "#75757d");
    k.toBlob(async function (b) {
      var nombre = "corte-" + r.ref.toLowerCase() + "-" + c.mes + ".png"; try { var a = new File([b], nombre, { type: "image/png" }); if (/iPhone|iPad|Android/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [a] })) { await navigator.share({ files: [a] }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
      descargar(b, nombre); aviso("Imagen descargada.");
    }, "image/png");
  }

  /* =================================================================== CUENTAS */
  function vCuentas(v) {
    var C = D.cuentas.cuentas, n = {}; C.forEach(function (c) { n[c.estado] = (n[c.estado] || 0) + 1; }); var act = (n.activa || 0) + (n.por_vencer || 0);
    var cuerpoT = el("div"), bus = el("input.pn-i.pn-buscar", { id: "pnBusca", type: "search", placeholder: "Número, nombre, correo o contacto", "aria-label": "Buscar cuenta", value: D.busca }), pl = opciones([["", "Todos los planes"]].concat(PLANES.map(function (k) { return [k, NOM[k]]; })), D.plan), or = opciones([["reciente", "Las más nuevas primero"], ["vence", "Las que vencen antes"], ["uso", "Las que más preguntan"], ["pago", "Las que más han pagado"]], D.orden || "reciente");
    [pl, or].forEach(function (x) { x.style.width = "auto"; x.style.minHeight = "42px"; x.style.borderRadius = "99px"; });
    v.appendChild(el("div.pn-barra", {}, [el("h2", { texto: "Cuentas" }), el("div.pn-derecha", {}, [boton("Descargar CSV", function () { csvCuentas(filtradas()); }, { ico: "baja" }), boton("Anotar un pago", function () { anotar("pago"); }, { si: true, ico: "mas" })])]));
    var F = [["", "Todas", C.length], ["vivas", "Activas", act], ["por_vencer", "Por vencer", n.por_vencer], ["vencida", "Vencidas", n.vencida], ["pausada", "Pausadas", n.pausada], ["bloqueada", "Bloqueadas", n.bloqueada], ["sin_activar", "Sin activar", n.sin_activar], ["dueno", "Dueño", n.dueno]].filter(function (f) { return f[0] === "" || f[2] || D.filtro === f[0]; });
    v.appendChild(el("div.pn-chips.tira", { style: "margin-bottom:14px" }, F.map(function (f) { return boton(f[1], function () { D.filtro = f[0]; D.nums = null; pinta(false); }, { chico: true, puesto: !D.nums && (D.filtro === f[0] || D.filtro === "activa" && f[0] === "vivas"), n: f[2] || 0 }); }).concat(D.nums ? [boton("Solo " + n1(D.nums.length, "cuenta", "cuentas") + " del pendiente", function () { D.nums = null; pinta(false); }, { chico: true, puesto: true, ico: "x" })] : [])));
    v.appendChild(el("div.pn-barra", {}, [bus, pl, or])); v.appendChild(cuerpoT);
    function filtradas() {
      var q = D.busca.trim().toLowerCase().replace(/^#/, "");
      var l = C.filter(function (c) { return (!D.nums || D.nums.indexOf(c.num) >= 0) && (!D.filtro || (D.filtro === "vivas" ? c.estado === "activa" || c.estado === "por_vencer" : c.estado === D.filtro)) && (!D.plan || c.plan === D.plan) && (!q || String(c.num) === q || [c.nombre, c.correo, c.contacto, c.ref, c.nota].join(" ").toLowerCase().indexOf(q) >= 0); });
      l.sort(function (a, b) { return (a.estado === "dueno") - (b.estado === "dueno") || b.num - a.num; }); var o = D.orden; if (o === "vence") l.sort(function (a, b) { return (a.vence || "9") < (b.vence || "9") ? -1 : 1; }); else if (o === "uso") l.sort(function (a, b) { return b.preguntas - a.preguntas; }); else if (o === "pago") l.sort(function (a, b) { return b.total - a.total; }); return l;
    }
    function llena() {
      cuerpoT.textContent = ""; var l = filtradas(); if (!l.length) { cuerpoT.appendChild(el("p.pn-vacio", {}, [el("b", { texto: "Ninguna cuenta así" }), "Cambia el filtro o la búsqueda."])); return; }
      cuerpoT.appendChild(el("section.pn-c", {}, [tabla(["Cuenta", "Estado@solo-ancho", ">Vence", "Cobro@solo-ancho", "Preguntas del mes@solo-ancho", ">Ha pagado@solo-ancho"], l.slice(0, 400).map(function (c) {
        return el("tr.clic", { tabindex: "0", on: { click: function () { cuenta(c.num); } } }, [celda([el("b", { texto: "#" + c.num + (c.nombre ? " " + c.nombre : "") }), el("small", {}, [(NOM[c.plan] || c.plan) + (c.ref ? ", de " + nombreRef(c.ref) : "") + (c.correo ? ", " + c.correo : ""), el("span.solo-cel", { style: "display:block;margin-top:3px" }, [estado(c.estado)])])]),
          celda([estado(c.estado), c.publicando ? el("small", { texto: "publicando el cambio…" }) : null], "solo-ancho"), celda(c.estado === "dueno" ? "nunca" : c.vence ? [diaA(c.vence), el("small", { texto: c.estado === "pausada" ? "si la reactivas" : falta(c.dias) })] : "—", "der"), celda(auto(c), "solo-ancho"), celda([ent(c.preguntas) + (c.limite ? " de " + ent(c.limite) : ""), c.limite ? el("span.pn-mini" + (c.preguntas >= c.limite * .9 ? ".casi" : ""), { "aria-hidden": "true" }, [el("i", { style: "width:" + Math.min(100, c.preguntas / c.limite * 100).toFixed(1) + "%" })]) : null], "solo-ancho"),
          celda([c.total ? dinero(c.total) : "—", c.pagos ? el("small", { texto: n1(c.pagos, "pago", "pagos") }) : null], "der.solo-ancho")]);
      })), l.length > 400 ? el("p.pn-nota.pn-pie", { texto: "Se ven las primeras 400. Busca para encontrar las demás." }) : null]));
    }
    var esp = 0; bus.addEventListener("input", function () { D.busca = bus.value; clearTimeout(esp); esp = setTimeout(llena, 90); }); pl.addEventListener("change", function () { D.plan = pl.value; llena(); }); or.addEventListener("change", function () { D.orden = or.value; llena(); }); llena();
  }
  function auto(c) { return { si: ["Automático", c.proximo ? "el " + dia(c.proximo) : null], cancela: ["Ya canceló", "no se renueva"], fallo: ["No pasó", "Stripe lo reintenta"], "?": ["Sin dato", "Stripe no contestó"], no: [c.origen === "stripe" ? "Paga cada mes" : "A mano", null] }[c.auto || "no"].reduce(function (a, x, i) { if (x) a.push(i ? el("small", { texto: x }) : x); return a; }, []); }

  /* una cuenta, a fondo */
  async function cuenta(num) {
    var h = abrirHoja("Cuenta #" + num, "Cargando…", [el("div.pn-carga", { style: "min-height:200px" }, [gotita()])]), r = await api("/panel/cuenta?num=" + num); if (!h.vivo()) return;
    if (!r.ok) { h.poner("Cuenta #" + num, r.j.mensaje || "No se pudo abrir.", []); return; }
    var j = r.j, c = j.cuenta, k = String(num), dueno = c.estado === "dueno", viva = c.estado === "activa" || c.estado === "por_vencer", nodos = [];
    async function hazlo(accion, valor, b) { if (b) b.disabled = true; var q = await api("/panel/cuenta", { cuerpo: { num: num, accion: accion, valor: valor } }); if (b) b.disabled = false; aviso(q.ok ? (q.j.dice || "Listo") + ". En un par de minutos ya aplica en la app." : q.j.mensaje || "No se pudo."); if (q.ok) { vieja(); if (h.vivo()) cuenta(num); traer(true); } }
    /* acciones */
    if (!dueno) {
      var plan = opciones(PLANES.map(function (p) { return [p, NOM[p]]; }), c.plan), fecha = el("input.pn-i", { type: "date", value: c.vence || D.hoy, min: D.hoy });
      plan.addEventListener("change", function () { hazlo("plan", plan.value, plan); });
      var ac = []; if (viva || c.estado === "vencida" || c.estado === "sin_activar") ac.push(boton("30 días más", function (e) { hazlo("dias", 30, e.currentTarget); }, { si: true }));
      ac.push(boton("Anotar un pago", function () { anotar("pago", num); })); if (c.compus) ac.push(boton("Liberar su compu", function (e) { hazlo("compu", null, e.currentTarget); }));
      if (viva) ac.push(mantener("Pausar", function (b) { hazlo("pausar", null, b); })); if (c.estado === "pausada") ac.push(boton("Reactivar", function (e) { hazlo("reactivar", c.vence && c.vence >= D.hoy ? c.vence : fecha.value, e.currentTarget); }, { si: true }));
      ac.push(c.estado === "bloqueada" ? boton("Desbloquear", function (e) { hazlo("desbloquear", null, e.currentTarget); }, { si: true }) : mantener("Bloquear", function (b) { hazlo("bloquear", null, b); }));
      nodos.push(el("div.bloque", {}, [el("div.pn-acc", {}, ac), el("p.pn-nota.pn-pie", { texto: (viva ? "Pausar la apaga y guarda su fecha para cuando la reactives. " : "") + (c.estado !== "bloqueada" ? "Bloquear apaga el código hasta que lo desbloquees. " : "") + "Mantén 1 segundo para confirmar." }),
        el("div.pn-dos", { style: "margin-top:16px" }, [campo("Plan", plan), campo("Vence", el("div", { style: "display:flex;gap:8px" }, [fecha, boton("Cambiar", function (e) { hazlo(c.estado === "pausada" ? "reactivar" : "fecha", fecha.value, e.currentTarget); }, {})]))])]));
    }
    /* datos */
    var q = [["Correo", c.correo || "—"], ["Cómo paga", c.origen === "stripe" ? "Por la página" : "A mano"], ["Referido", c.ref ? nombreRef(c.ref) : "Nadie"], ["Ha pagado", dinero(c.total) + " en " + n1(c.pagos, "pago", "pagos")], ["Preguntas del mes", ent(c.preguntas) + (c.limite ? " de " + ent(c.limite) : "")], ["Costo de IA del mes", usd(c.ia)], ["Compus", ent(c.compus) + " de " + ent(c.maxCompus) + (c.uso ? ", última vez el " + diaA(c.uso) : "")]];
    nodos.push(el("div.bloque", {}, [el("dl.pn-datos", {}, q.reduce(function (a, x) { a.push(el("dt", { texto: x[0] }), el("dd.pn-num", { texto: x[1] })); return a; }, []))]));
    /* notas privadas */
    var no = el("input.pn-i", { maxlength: "60", value: c.nombre || "", placeholder: "Cómo se llama" }), co = el("input.pn-i", { maxlength: "80", value: c.contacto || "", placeholder: "WhatsApp, Instagram o correo" }), nt = el("textarea.pn-i", { maxlength: "400", placeholder: "Lo que quieras recordar" }); nt.value = c.nota || "";
    nodos.push(el("div.bloque", {}, [el("h4", { texto: "Tus notas" }), el("div.pn-forma", {}, [el("div.pn-dos", {}, [campo("Nombre", no), campo("Contacto", co)]), campo("Nota", nt), el("div.pn-acc", {}, [boton("Guardar notas", async function (e) { var b = e.currentTarget; b.disabled = true; var z = await api("/panel/cuenta/info", { cuerpo: { num: num, nombre: no.value, contacto: co.value, nota: nt.value } }); b.disabled = false; aviso(z.ok ? "Guardado. Solo lo ves tú." : "No se pudo guardar."); if (z.ok) { vieja(); traer(true); } }), c.contacto ? enlace(c.contacto) : null])])]));
    /* pagos */
    if (j.pagos.length) nodos.push(el("div.bloque", {}, [el("h4", { texto: "Pagos" }), tabla(["Fecha", ">Pagó", ">Te llegó"], j.pagos.map(function (p) { var es = p.estado; return el("tr" + (es === "activo" ? "" : ".apagado"), {}, [celda([diaA(p.fecha), el("small", { texto: (NOM[p.plan] || p.plan) + ", " + (METODO[p.metodo] || p.metodo).toLowerCase() + (p.renovar ? ", renovación" : "") + (es === "reembolsado" ? ", se regresó" : es === "esperando" ? ", falta que pague" : es === "sin_pagar" ? ", nunca la pagó" : "") + (p.nota ? ". " + p.nota : "") })]), celda(dinero(p.monto), "der"), celda(es === "esperando" || es === "sin_pagar" ? "—" : p.manual ? dinero(p.monto) : p.neto == null ? "sin dato" : dinero(p.neto - (p.devuelto || 0)), "der")]); }))]));
    /* uso */
    if (j.uso.length) nodos.push(el("div.bloque", {}, [el("h4", { texto: "Preguntas por mes" }), lista(j.uso.slice(-6).map(function (u) { return [mesLargo(u.mes), u.preguntas, ent(u.preguntas)]; }), { col: "140px" })]));
    if (j.tickets.length) nodos.push(el("div.bloque", {}, [el("h4", { texto: "Tickets" }), el("div.pn-acc", {}, j.tickets.map(function (x) { return boton("#" + x.id + " " + x.tipo, function () { D.sec = "tickets"; D.tk.id = x.id; ir("mensajes"); }, { chico: true }); }))]));
    if (j.historial.length) nodos.push(el("div.bloque", {}, [el("h4", { texto: "Lo que le has hecho" }), tabla(["Qué", ">Cuándo"], j.historial.map(function (x) { return el("tr", {}, [celda(x.dice), celda(diaA(x.fecha), "der")]); }))]));
    h.poner("#" + num + (c.nombre ? " " + c.nombre : ""), [estado(c.estado), " ", (NOM[c.plan] || c.plan) + (c.vence && !dueno ? (c.estado === "vencida" ? ", venció el " : c.estado === "pausada" ? ", pausada; tenía hasta el " : ", hasta el ") + diaA(c.vence) : "") + (c.publicando ? ". Publicando el cambio…" : "")], nodos);
  }
  function enlace(c) {
    c = String(c || "").trim(); var n = c.replace(/\D/g, ""), u = /^@?[A-Za-z0-9._]{2,30}$/.test(c) && !/^\d+$/.test(c) ? "https://www.instagram.com/" + c.replace(/^@/, "") : /@.+\./.test(c) ? "mailto:" + c : n.length >= 10 ? "https://wa.me/" + (n.length === 10 ? "52" + n : n) : null;
    return u ? el("a.pn-link", { href: u, target: "_blank", rel: "noopener", style: "align-self:center;padding:0 6px", texto: "Escribirle" }) : null;
  }

  /* =================================================================== IA */
  var IAS = { "claude-haiku-5-5": "Claude Haiku", "claude-sonnet-5-5": "Claude Sonnet", "claude-opus-5-5": "Claude Opus", "gemini-flash-lite-latest": "Gemini Flash-Lite", "gemini-flash-latest": "Gemini Flash", "gemini-pro-latest": "Gemini Pro", "gpt-6-luna": "ChatGPT Luna", "gpt-6.1-terra": "ChatGPT Terra", soporte: "Asistente de soporte" };
  function vIA(v, t) {
    var a = t.ia, m = el("div.pn-malla"), cam = t.cambio.valor, gast = t.actual.porCategoria.ia || 0, dias = t.dias.filter(function (d) { return !d.futuro; }), sum = dias.reduce(function (x, d) { return x + d.ia; }, 0);
    v.appendChild(barraMes(t, [boton("Anotar recarga", function () { anotar("gasto", null, "ia"); }, { si: true, ico: "mas" })]));
    m.appendChild(el("div.pn-cifras", {}, [cifra("Costó la IA", usd(a.dolares), cam ? "son " + dinero(a.dolares * cam) + " con el dólar a $" + cam.toFixed(2) : ""), cifra("Recargas que anotaste", dinero(gast), "es lo que cuenta como gasto"), cifra("Preguntas", ent(a.preguntas), a.preguntas ? "cada una costó " + usd(a.dolares / a.preguntas) : ""), cifra("Fallas de la IA", ent(a.fallas.reduce(function (x, f) { return x + f.n; }, 0)), a.fallas.length ? "abajo dice cuáles" : "ninguna este mes")]));
    m.appendChild(carta("c7", "Costo por día", "En dólares.", [sum > 0 ? columnas({ alto: 236, eje: function (n) { return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 3 }); }, ancho: 18, alt: "Lo que costó la IA cada día en dólares", grupos: t.dias.map(function (d) { return { etiqueta: String(+d.dia.slice(8)), titulo: dia(d.dia), arriba: [[d.ia, "var(--g1)"]], filas: d.futuro ? [] : [["Costó", usd(d.ia), "var(--g1)"], ["Preguntas", ent(d.preguntas)], ["Personas", ent(d.personas || 0)]] }; }) }) : el("p.pn-vacio", {}, [el("b", { texto: "Sin consumo todavía" }), "Aquí se ve en dólares lo que gasta cada día."]),
      sum > 0 ? el("h4", { style: "margin:22px 0 10px;font-size:15.5px;font-weight:700;letter-spacing:-.01em", texto: "Preguntas por día" }) : null, sum > 0 ? columnas({ alto: 150, eje: ent, ancho: 18, alt: "Preguntas de cada día", grupos: t.dias.map(function (d) { return { etiqueta: String(+d.dia.slice(8)), titulo: dia(d.dia), arriba: [[d.preguntas, "var(--g2)"]], filas: d.futuro ? [] : [["Preguntas", ent(d.preguntas), "var(--g2)"], ["Personas", ent(d.personas || 0)]] }; }) }) : null,
      a.antes ? el("p.pn-nota.pn-pie", { texto: "Se mide exacto desde el " + diaA(a.desde) + ". Antes de ese día se calculó con precios viejos, más altos: son " + usd(a.antes) + " del total y no salen en la gráfica." }) : null, sum > 0 ? verTabla(["Día", ">Costó", ">Preguntas", ">Personas"], dias.filter(function (d) { return d.ia || d.preguntas; }).map(function (d) { return [dia(d.dia), usd(d.ia), ent(d.preguntas), ent(d.personas || 0)]; })) : null]));
    m.appendChild(carta("c5", "Qué IA gasta más", null, [a.porModelo.length ? lista(a.porModelo.map(function (x) { return [IAS[x.modelo] || x.modelo, x.dolares, usd(x.dolares), { sub: n1(x.llamadas, "respuesta", "respuestas") }]; }), { col: "150px" }) : el("p.pn-nota", { texto: "Todavía no hay respuestas medidas este mes." }), a.porModelo.length ? verTabla(["IA", ">Respuestas", ">Tokens que leyó", ">Tokens que escribió", ">Costó"], a.porModelo.map(function (x) { return [IAS[x.modelo] || x.modelo, ent(x.llamadas), ent(x.tin), ent(x.tout), usd(x.dolares)]; })) : null,
      D.hoy < "2027-01-01" ? el("p.pn-nota.pn-pie", { texto: "Ojo: Gemini Flash sube al doble el 1 de enero de 2027. El panel ya lo toma en cuenta." }) : null]));
    if (t.mes === D.hoy.slice(0, 7)) m.appendChild(carta("c7", "Quién pregunta más", "De este mes, contra lo que trae su plan.", [a.cuentas.length ? lista(a.cuentas.slice().sort(function (x, y) { return y.preguntas - x.preguntas; }).slice(0, 10).map(function (c) { return ["#" + c.num + (c.nombre ? " " + c.nombre : ""), c.preguntas, ent(c.preguntas) + (c.limite ? " de " + ent(c.limite) : ""), { sub: (NOM[c.plan] || c.plan) + ", " + usd(c.ia), tope: c.limite || Math.max(1, c.preguntas), tono: c.limite && c.preguntas >= c.limite * .9 ? "var(--ojo)" : null, clic: function () { cuenta(c.num); } }]; }), { col: "190px" }) : el("p.pn-nota", { texto: "Nadie ha preguntado este mes." })]));
    m.appendChild(carta(t.mes === D.hoy.slice(0, 7) ? "c5" : "", "Fallas", null, [a.fallas.length ? tabla(["IA", ">Veces", ">Código"], a.fallas.slice().reverse().slice(0, 12).map(function (f) { return el("tr", {}, [celda([IAS[f.modelo] || f.modelo, el("small", { texto: diaA(f.dia) + ", " + ({ 401: "la clave no sirve", 402: "sin saldo", 403: "sin permiso", 429: "demasiadas preguntas o sin saldo", 503: "su servidor estaba saturado", 529: "su servidor estaba saturado", 0: "no contestó a tiempo" }[f.status] || "falló su servidor") })]), celda(ent(f.n), "der"), celda(f.status || "—", "der")]); })) : el("p.pn-nota", { texto: "Ninguna IA se cayó. Aquí sale cuando una pregunta se queda sin respuesta." })]));
    v.appendChild(m);
  }

  /* =================================================================== MENSAJES: tickets, avisos y notificaciones a tu cel */
  function vMensajes(v, t) {
    v.appendChild(el("div.pn-barra", {}, [el("h2", { texto: "Mensajes" }), el("div.pn-chips.pn-derecha", {}, [["tickets", "Tickets"], ["avisos", "Avisos a clientes"], ["cel", "Notificaciones"]].map(function (x) { return boton(x[1], function () { D.sec = x[0]; pinta(true); }, { chico: true, puesto: D.sec === x[0] }); }))]));
    ({ tickets: tickets, avisos: avisos, cel: cel })[D.sec](v, t);
  }
  async function tickets(v) {
    var lado = el("div"), der = el("div"), buz = el("div.pn-buzon" + (D.tk.id ? ".abierto" : ""), {}, [lado, der]); v.appendChild(buz);
    der.appendChild(el("div.nx-hilo", {}, [el("p.pn-vacio", { style: "margin:auto;text-align:center" }, [el("b", { texto: "Elige un ticket" }), "Aquí lees y contestas."])])); if (D.tk.id) hilo(D.tk.id, der, buz);
    async function carga() {
      var r = await api("/panel/tickets" + (D.tk.filtro && D.tk.filtro !== "nuevos" ? "?estado=" + D.tk.filtro : "")); if (!buz.isConnected) return; lado.textContent = "";
      lado.appendChild(el("div.pn-chips.tira", {}, [["", "Todos"], ["nuevos", "Sin leer"], ["abierto", "Abiertos"], ["respondido", "Respondidos"], ["cerrado", "Cerrados"]].map(function (f) { return boton(f[1], function () { D.tk.filtro = f[0]; carga(); }, { chico: true, puesto: D.tk.filtro === f[0] }); })));
      if (!r.ok) { lado.appendChild(el("p.pn-err", { texto: r.j.mensaje || "No se pudo cargar." })); return; }
      var l = (r.j.tickets || []).filter(function (x) { return D.tk.filtro !== "nuevos" || x.nuevo; }), pt = $(".pn-tabs i", panel); if (!D.tk.filtro) pt.hidden = !l.some(function (x) { return x.nuevo; });
      if (!l.length) lado.appendChild(el("p.pn-vacio", {}, [el("b", { texto: "Sin tickets" }), "Cuando un cliente escriba a soporte sale aquí."]));
      l.forEach(function (x) { lado.appendChild(el("button.nx-ticket", { type: "button", on: { click: function () { D.tk.id = x.id; buz.classList.add("abierto"); hilo(x.id, der, buz); var p = $(".nx-punto", this); if (p) p.remove(); } } }, [el("b", { texto: "#" + x.id + " " + x.tipo }), el("span.nx-estado." + x.estado, { texto: x.estado }), el("small", { texto: (x.correo || (x.num ? "Cuenta #" + x.num : "") || x.contacto || "Sin datos") + ", " + B.cuando(x.actualizado) }), el("p", { texto: x.ultimo || "" }), x.nuevo ? el("i.nx-punto") : null])); });
      clearTimeout(D.relojTk); D.relojTk = setTimeout(function () { if (abierto() && buz.isConnected && !document.hidden) carga(); }, 30000);
    }
    carga();
  }
  async function hilo(id, caja, buz) {
    var r = await api("/panel/tickets/" + id); if (!caja.isConnected) return; caja.textContent = ""; if (!r.ok) { caja.appendChild(el("p.pn-err", { texto: r.j.mensaje || "No se pudo abrir." })); return; }
    var t = r.j.ticket, msgs = el("div.nx-msgs"), area = el("textarea", { rows: "2", placeholder: "Escribe tu respuesta", maxlength: "4000", "aria-label": "Tu respuesta" }), prev = el("div.nx-adjunto", { hidden: true });
    (r.j.mensajes || []).forEach(function (m) { msgs.appendChild(B.burbuja(m.de === "dueno" ? "cliente" : "dueno", m.texto, { quien: m.de === "dueno" ? "Tú" : (t.nombre || "Cliente"), imagen: m.imagen, fecha: m.fecha })); });
    var sube = B.campoAdjunto(function (url) { D.tk.adjunto = url; prev.textContent = ""; prev.appendChild(el("img", { src: url, alt: "" })); prev.appendChild(el("span", { texto: "Captura lista" })); prev.appendChild(el("button", { type: "button", texto: "Quitar", on: { click: function () { D.tk.adjunto = null; prev.hidden = true; } } })); prev.hidden = false; });
    async function enviar(est) { var x = area.value.trim(); if (!x && !D.tk.adjunto && !est) return; var q = await api("/panel/tickets/" + id, { cuerpo: { texto: x, imagen: D.tk.adjunto || undefined, estado: est || undefined } }); if (q.ok) { D.tk.adjunto = null; hilo(id, caja, buz); if (est) aviso(est === "cerrado" ? "Ticket cerrado." : "Ticket reabierto."); } else aviso(q.j.mensaje || "No se pudo mandar."); }
    area.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); enviar(); } });
    caja.appendChild(el("div.nx-hilo", {}, [el("div.nx-hilo-cab", {}, [el("button.nx-volver.solo-cel", { type: "button", texto: "← Todos los tickets", on: { click: function () { D.tk.id = null; buz.classList.remove("abierto"); } } }), el("b", { texto: "#" + t.id + " " + t.tipo + ", " + t.estado }), el("small", {}, [[t.correo, t.contacto, B.cuando(t.creado)].filter(Boolean).join(" · ")])]), msgs, prev,
      el("div.nx-escribir", {}, [el("button.clip", { type: "button", "aria-label": "Adjuntar una captura", on: { click: function () { sube.click(); } } }, [ico("clip")]), sube, area, el("button.enviar", { type: "button", "aria-label": "Mandar", on: { click: function () { enviar(); } } }, [ico("sube")])]),
      el("div.pn-acc", { style: "padding:0 12px 14px" }, [t.estado === "cerrado" ? boton("Reabrir", function () { enviar("abierto"); }, { chico: true }) : boton("Cerrar ticket", function () { enviar("cerrado"); }, { chico: true }), t.num ? boton("Ver cuenta #" + t.num, function () { cuenta(t.num); }, { chico: true }) : null, t.contacto ? enlace(t.contacto) : null])]));
    msgs.scrollTop = msgs.scrollHeight;
  }
  async function avisos(v) {
    var ti = el("input.pn-i", { maxlength: "80", placeholder: "Ya salió la versión nueva" }), tx = el("textarea.pn-i", { maxlength: "1200", placeholder: "Qué cambió o qué deben saber tus clientes" }), err = el("p.pn-err", { role: "alert" }), pub = el("div"), m = el("div.pn-malla.pn-avisos", {}, [
      carta("c5", "Nuevo aviso", null, [el("div.pn-forma", {}, [campo("Título", ti), campo("Texto", tx), err, boton("Publicar", async function (e) { var b = e.currentTarget; b.disabled = true; var r = await api("/panel/avisos", { cuerpo: { titulo: ti.value, texto: tx.value } }); b.disabled = false; if (!r.ok) { err.textContent = r.j.mensaje || "No se pudo publicar."; return; } err.textContent = ""; ti.value = tx.value = ""; S.avisos = null; aviso("Publicado: ya sale en la campanita."); llena(); }, { si: true }), el("p.pn-nota", { texto: "Sale en la campanita de todos los que entren a la página. Las versiones nuevas de la app se avisan solas." })])]),
      carta("c7", "Publicados", null, [pub])]); v.appendChild(m);
    async function llena() {
      var l = (await B.cargarAvisos(true)).filter(function (a) { return a.tipo === "aviso"; }); if (!pub.isConnected) return; pub.textContent = "";
      pub.appendChild(l.length ? tabla(["Aviso", ""], l.map(function (a) { return el("tr", {}, [celda([el("b", { texto: a.titulo }), el("small", { style: "white-space:pre-line", texto: (a.texto ? a.texto + "\n" : "") + B.cuando(a.fecha) })]), el("td.der", { style: "width:34px" }, [el("button.pn-x", { type: "button", "aria-label": "Borrar aviso", title: "Borrar", on: { click: function () { confirmar("Borrar este aviso", a.titulo, "Borrar", async function () { await api("/panel/avisos/borrar", { cuerpo: { id: Number(String(a.id).replace("a:", "")) } }); S.avisos = null; llena(); }); } } }, [ico("x")])])]); })) : el("p.pn-nota", { texto: "Todavía no publicas avisos." }));
    }
    llena();
  }
  function cel(v, t) {
    var tema = t && t.avisosCel ? t.avisosCel.split("/").pop() : ""; if (!tema) { v.appendChild(el("p.pn-nota", { texto: t ? "Las notificaciones no están configuradas en el servidor." : "Cargando…" })); return; }
    v.appendChild(el("div.pn-malla.pn-avisos", {}, [carta("c7", "Que te llegue al celular", "Cada ticket nuevo te avisa y al tocarlo se abre aquí.", [el("ol", { style: "display:grid;gap:14px;font-size:15.5px" }, [el("li", {}, ["1. Instala la app gratis ", el("b", { texto: "ntfy" }), " desde App Store o Play Store."]), el("li", {}, ["2. Toca ", el("b", { texto: "+" }), " y suscríbete a este tema, con el servidor ntfy.sh:"]), el("li", { style: "display:flex;gap:10px;align-items:center;flex-wrap:wrap" }, [el("code", { style: "padding:11px 14px;border-radius:12px;background:var(--s2);overflow-wrap:anywhere;font-size:14.5px", texto: tema }), boton("Copiar", function () { copiar(tema); })]), el("li", { texto: "3. No le pases el tema a nadie: quien lo tenga ve tus avisos." })])])]));
  }

  /* =================================================================== anotar: pagos, gastos, ingresos y fijos */
  function anotar(que, num, cat) {
    var t = T(), cam = t && t.cambio && t.cambio.valor, cu = null, dentro = el("div"), h; que = que || "gasto";
    var err = el("p.pn-err", { role: "alert" }), forma = el("div.pn-forma");
    function guarda(texto, fn) { return boton(texto, async function (e) { var b = e.currentTarget; b.disabled = true; err.textContent = ""; var r = await fn(); b.disabled = false; if (!r.ok) { err.textContent = r.j.mensaje || "No se pudo guardar."; return; } h.cerrar(); vieja(); aviso("Anotado."); traer(true); }, { si: true }); }
    function hazForma() {
      forma.textContent = ""; err.textContent = ""; var hoy = D.hoy, mes = t ? t.mes : hoy.slice(0, 7), def = mes === hoy.slice(0, 7) ? hoy : mes + "-15";
      var monto = el("input.pn-i", { type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "0.00" }), fecha = el("input.pn-i", { type: "date", value: def, max: hoy }), concepto = el("input.pn-i", { maxlength: "120" }), cate = opciones(Object.keys(CAT).map(function (k) { return [k, CAT[k]]; }), cat || "otros");
      if (que === "gasto") {
        concepto.placeholder = "Anuncio, dominio, crédito de IA…";
        if (cam) forma.appendChild(el("div", {}, [el("p.pn-nota", { style: "margin-bottom:9px", texto: "Recarga de IA, con el dólar a $" + cam.toFixed(2) + ". Corrige el monto con lo que te cobró tu banco." }), el("div.pn-chips", {}, [5, 10, 20, 50].map(function (u) { return boton("US$" + u, function () { concepto.value = "Crédito de IA (US$" + u + ")"; monto.value = (u * cam).toFixed(2); cate.value = "ia"; }, { chico: true }); }))]));
        [campo("En qué fue", concepto), el("div.pn-dos", {}, [campo("Monto en pesos", monto), campo("Qué día", fecha)]), campo("Tipo", cate), err, guarda("Guardar gasto", function () { return api("/panel/finanzas/mov", { cuerpo: { mes: fecha.value.slice(0, 7), fecha: fecha.value, tipo: "gasto", concepto: concepto.value, monto: monto.value, categoria: cate.value } }); })].forEach(function (n) { forma.appendChild(n); });
      } else if (que === "ingreso") {
        concepto.placeholder = "De qué fue"; [el("p.pn-nota", { texto: "Si te pagó un cliente por su cuenta, usa mejor “Pago de un cliente”: así cuenta para su código y para tu referido." }), campo("Concepto", concepto), el("div.pn-dos", {}, [campo("Monto en pesos", monto), campo("Qué día", fecha)]), err, guarda("Guardar ingreso", function () { return api("/panel/finanzas/mov", { cuerpo: { mes: fecha.value.slice(0, 7), fecha: fecha.value, tipo: "ingreso", concepto: concepto.value, monto: monto.value } }); })].forEach(function (n) { forma.appendChild(n); });
      } else if (que === "fijo") {
        var d = el("input.pn-i", { type: "number", min: "1", max: "28", inputmode: "numeric", value: "1" }); concepto.placeholder = "Canva, dominio, suscripción…"; if (!cat) cate.value = "herramientas";
        [el("p.pn-nota", { texto: "Se resta solo cada mes cuando llega su día, desde este mes." }), campo("Qué pagas", concepto), el("div.pn-dos", {}, [campo("Monto en pesos", monto), campo("Qué día del mes (1 a 28)", d)]), campo("Tipo", cate), err, guarda("Guardar gasto fijo", function () { return api("/panel/fijos", { cuerpo: { concepto: concepto.value, monto: monto.value, dia: d.value, categoria: cate.value } }); })].forEach(function (n) { forma.appendChild(n); });
      } else {
        var nu = el("input.pn-i", { type: "number", min: "1", inputmode: "numeric", value: num || "", placeholder: "14" }), plan = opciones(PLANES.map(function (p) { return [p, NOM[p]]; }), "pro"), ms = opciones([1, 2, 3, 6, 12].map(function (n) { return [String(n), n1(n, "mes", "meses")]; }), "1"), como = opciones([["transferencia", "Transferencia"], ["efectivo", "Efectivo"], ["deposito", "Depósito"]], "transferencia"), ref = el("input.pn-i", { maxlength: "24", placeholder: "Nadie", autocapitalize: "characters" }), nota = el("input.pn-i", { maxlength: "160", placeholder: "Si quieres" }), quien = el("p.pn-nota", { style: "margin-top:-6px;min-height:20px" }), ext = el("input", { type: "checkbox", role: "switch" }); ext.checked = true;
        var busca = function () { var c = cu && cu.filter(function (x) { return String(x.num) === nu.value; })[0]; quien.textContent = !nu.value || !cu ? "" : c ? "#" + c.num + (c.nombre ? " " + c.nombre : "") + ", " + (NOM[c.plan] || c.plan) + ", " + EST[c.estado].toLowerCase() + (c.vence ? " (" + diaA(c.vence) + ")" : "") : "#" + nu.value + " todavía no se ha activado."; if (c) { plan.value = c.plan; ref.placeholder = c.ref ? "El mismo: " + nombreRef(c.ref) : "Nadie"; } };
        nu.addEventListener("input", busca); (D.cuentas ? Promise.resolve({ ok: true, j: D.cuentas }) : api("/panel/cuentas")).then(function (r) { if (r.ok) { r.j.traido = r.j.traido || Date.now(); D.cuentas = r.j; cu = r.j.cuentas; busca(); } });
        [el("div.pn-dos", {}, [campo("Número de cuenta", nu), campo("Cuánto te pagó", monto)]), quien, el("div.pn-dos", {}, [campo("Plan", plan), campo("Por cuánto tiempo", ms)]), el("div.pn-dos", {}, [campo("Cómo te pagó", como), campo("Qué día", fecha)]), el("div.pn-dos", {}, [campo("Lo trajo", ref), campo("Nota", nota)]), el("label.pn-ajuste", {}, [ext, "Activar su cuenta ese tiempo"]), err,
          guarda("Guardar pago", function () { return api("/panel/venta", { cuerpo: { num: nu.value, monto: monto.value, fecha: fecha.value, plan: plan.value, meses: ms.value, metodo: como.value, ref: ref.value, nota: nota.value, extender: ext.checked } }); })].forEach(function (n) { forma.appendChild(n); });
      }
    }
    var chips = el("div.pn-chips", { style: "margin-bottom:20px" }); function pintaChips() { chips.textContent = ""; [["pago", "Pago de un cliente"], ["gasto", "Gasto"], ["fijo", "Gasto de cada mes"], ["ingreso", "Otro ingreso"]].forEach(function (x) { chips.appendChild(boton(x[1], function () { que = x[0]; pintaChips(); hazForma(); }, { chico: true, puesto: que === x[0] })); }); }
    pintaChips(); hazForma(); dentro.appendChild(chips); dentro.appendChild(forma); h = abrirHoja("Anotar", null, [dentro]);
  }

  /* =================================================================== hoja lateral (en el cel sube desde abajo y se baja con el dedo) */
  function abrirHoja(titulo, sub, nodos) {
    var regresa = document.activeElement; if (hoja) hoja.cerrar(true, true); var velo = el("div.pn-velo", { on: { click: function () { yo.cerrar(); } } }), cab = el("div", { style: "min-width:0" }), dentro = el("div.dentro"), n = el("div.pn-hoja", { role: "dialog", "aria-modal": "true", tabindex: "-1" }, [el("header", {}, [cab, el("button.pn-x", { type: "button", "aria-label": "Cerrar", on: { click: function () { yo.cerrar(); } } }, [ico("x")])]), dentro]), vivo = true;
    var yo = { vivo: function () { return vivo; }, poner: function (t, s2, l) { cab.textContent = ""; cab.appendChild(el("h3", { texto: t })); n.setAttribute("aria-label", t); if (s2) cab.appendChild(el("p", {}, s2)); var y = dentro.scrollTop; dentro.textContent = ""; l.forEach(function (x) { if (x) dentro.appendChild(x); }); dentro.scrollTop = y; },
      cerrar: function (ya, sinFoco) { if (!vivo) return; vivo = false; if (hoja === yo) hoja = null; velo.classList.remove("ver"); n.classList.remove("ver"); n.style.transform = ""; setTimeout(function () { velo.remove(); n.remove(); }, ya ? 0 : 330); if (!sinFoco && regresa && regresa.isConnected) try { regresa.focus({ preventScroll: true }); } catch (e) {} } };
    yo.poner(titulo, sub, nodos); panel.appendChild(velo); panel.appendChild(n); hoja = yo; void n.offsetWidth; velo.classList.add("ver"); n.classList.add("ver"); try { n.focus({ preventScroll: true }); } catch (e) {}
    /* bajarla con el dedo */
    var g = null, ca = n.firstChild; ca.addEventListener("pointerdown", function (e) { if (innerWidth > 860 || e.target.closest("button")) return; g = { y: e.clientY, d: 0, t: performance.now() }; ca.setPointerCapture(e.pointerId); n.style.transition = "none"; });
    ca.addEventListener("pointermove", function (e) { if (!g) return; g.d = e.clientY - g.y; n.style.transform = "translateY(" + (g.d > 0 ? g.d : g.d * .12) + "px)"; velo.style.opacity = Math.max(0, 1 - Math.max(0, g.d) / n.offsetHeight); });
    function suelta() { if (!g) return; var v = g.d / (performance.now() - g.t), d = g.d; g = null; n.style.transition = ""; velo.style.opacity = ""; if (d > 120 || v > .5 && d > 20) yo.cerrar(); else n.style.transform = ""; } ca.addEventListener("pointerup", suelta); ca.addEventListener("pointercancel", suelta);
    return yo;
  }

  /* =================================================================== descargas */
  function descargar(b, nombre) { var a = el("a", { href: URL.createObjectURL(b), download: nombre }); document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
  function csv(nombre, filas) {
    descargar(new Blob(["\ufeff" + filas.map(function (f) { return f.map(function (c) { c = c == null ? "" : String(c); if (typeof c === "string" && /^[=+@\t]|^-(?![\d.])/.test(c)) c = "'" + c; return /[",\n;]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(","); }).join("\r\n")], { type: "text/csv;charset=utf-8" }), nombre); aviso("Archivo descargado.");
  }
  function csvLibro(t, l) {
    var a = t.actual; csv("no-limit-" + t.mes + ".csv", [["Fecha", "Movimiento", "Detalle", "Cómo", "Pagó", "Comisión de Stripe", "Te llegó", "Nota"]].concat(l.slice().reverse().map(function (x) { return [isoDe(x.fecha), x.que, x.sub, x.metodo || "", x.bruto ? x.bruto.toFixed(2) : "", x.comision ? (-x.comision).toFixed(2) : "", x.espera && x.neto == null ? "" : (x.neto == null ? x.bruto - (x.comision || 0) : x.neto).toFixed(2), x.espera ? "No cuenta todavía" : x.aparte ? "Ya contado como comisión" : ""]; }),
      [[]], pasosCascada(a).map(function (x) { return ["", x[0], x[2] || "", "", "", "", x[1].toFixed(2), ""]; }), [["", "Te queda", "", "", "", "", a.ganancia.toFixed(2), ""]]));
  }
  function csvCuentas(l) { csv("no-limit-cuentas-" + D.hoy + ".csv", [["Cuenta", "Nombre", "Contacto", "Correo", "Plan", "Estado", "Vence", "Cobro automático", "Referido", "Pagos", "Ha pagado", "Preguntas del mes", "Límite", "Nota"]].concat(l.map(function (c) { return [c.num, c.nombre, c.contacto, c.correo, NOM[c.plan] || c.plan, EST[c.estado], c.vence || "", { si: "Sí", cancela: "Ya canceló", fallo: "No pasó" }[c.auto] || "No", c.ref, c.pagos, c.total.toFixed(2), c.preguntas, c.limite || "", c.nota]; }))); }

  document.addEventListener("visibilitychange", function () { if (!document.hidden && abierto()) { if (gotas) gotas.va(); if (!hoja) traer(false); } });
  window.NLPanel = { abrir: abrir, cerrar: cerrar, D: D, ir: ir, cuenta: cuenta, anotar: anotar };
})();
