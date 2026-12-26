/* NO LIMIT · practica.js
   "Practica con la app": doce preguntas de verdad para probar la app instalada. Las hojas son HTML normal, sin trucos, para
   que la app las lea como leería cualquier otra página. Se ven de una en una (o todas juntas), cada una llena su gota cuando
   queda bien, y "Muéstrame cómo" hace el recorrido completo encima de la hoja. */
(function () {
  "use strict";
  var raiz = document.getElementById("practica-rejilla"), arena = document.getElementById("arena");
  if (!raiz || !arena) return;
  var reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function q(sel, el) { return (el || document).querySelector(sel); }
  function qq(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim(); }
  function num(t) { var v = parseFloat(String(t || "").replace(",", ".").replace(/[^0-9.\-]/g, "")); return isFinite(v) ? v : null; }
  function cerca(t, v, tol) { var n = num(t); return n !== null && Math.abs(n - v) <= tol; }
  function tarj(k) { return q('[data-pr="' + k + '"]', raiz); }
  function lim(v, a, b) { return Math.min(b, Math.max(a, v)); }
  var revisores = {}, demos = {};      // demos[k](a): lo que hace "Muéstrame cómo"

  /* ------------------------------------------------ opción múltiple */
  var GASES = ["Oxígeno", "Nitrógeno", "Dióxido de carbono", "Argón"], gas = -1, opsG = q(".ops", tarj("opcion"));
  function pintarOpcion() {
    opsG.innerHTML = ""; gas = -1;
    GASES.forEach(function (t, i) {
      var d = document.createElement("div"); d.className = "op"; d.setAttribute("role", "radio"); d.setAttribute("aria-checked", "false"); d.innerHTML = '<span class="c"></span><span></span>'; d.lastChild.textContent = t;
      d.addEventListener("click", function () { gas = i; qq(".op", opsG).forEach(function (o, j) { o.classList.toggle("si", j === i); o.setAttribute("aria-checked", j === i ? "true" : "false"); }); revisar(); });
      opsG.appendChild(d);
    });
  }
  revisores.opcion = function () { return gas === 1; };
  demos.opcion = async function (a) { await a.clic(qq(".op", opsG)[1]); return "Marcó: Nitrógeno"; };

  /* ------------------------------------------------ verdadero o falso */
  var VF = [["El sonido viaja más rápido en el agua que en el aire.", true], ["La Luna tiene luz propia.", false], ["El ADN tiene forma de doble hélice.", true]], vf = {}, filasV = q(".filas", tarj("vf"));
  function pintarVF() {
    filasV.innerHTML = ""; vf = {};
    VF.forEach(function (x, i) {
      var f = document.createElement("div"); f.className = "fila"; f.innerHTML = '<span class="t"></span><button type="button">Verdadero</button><button type="button">Falso</button>'; f.firstChild.textContent = x[0];
      qq("button", f).forEach(function (b, j) { b.addEventListener("click", function () { vf[i] = j === 0; qq("button", f).forEach(function (o, n) { o.classList.toggle("si", n === j); }); revisar(); }); });
      filasV.appendChild(f);
    });
  }
  revisores.vf = function () { return VF.every(function (x, i) { return vf[i] === x[1]; }); };
  demos.vf = async function (a) { for (var i = 0; i < VF.length; i++) await a.clic(qq("button", filasV.children[i])[VF[i][1] ? 0 : 1], i > 0); return "Marcó las 3"; };

  /* ------------------------------------------------ varias casillas (ALEKS) */
  var aleks = tarj("aleks");
  revisores.aleks = function () {
    var v = {}; qq(".caja", aleks).forEach(function (c) { v[c.getAttribute("data-k")] = c.textContent; });
    return cerca(v.A, 39, 0.05) && cerca(v.b, 41.1, 0.05) && cerca(v.c, 34.6, 0.05);
  };
  qq(".caja", aleks).forEach(function (c) { c.addEventListener("input", revisar); });
  demos.aleks = async function (a) {
    var r = { A: "39", b: "41.1", c: "34.6" }, cs = qq(".caja", aleks);
    for (var i = 0; i < cs.length; i++) await a.escribe(cs[i], r[cs[i].getAttribute("data-k")], i > 0);
    return "A = 39°, b = 41.1, c = 34.6";
  };

  /* ------------------------------------------------ escribe la respuesta (Kahoot) */
  var kahoot = q("input", tarj("kahoot"));
  revisores.kahoot = function () { return cerca(kahoot.value, 56, 0); };
  kahoot.addEventListener("input", revisar);
  demos.kahoot = async function (a) { await a.escribe(kahoot, "56"); return "Escribió: 56"; };

  /* ------------------------------------------------ menús "Seleccionar" */
  var OPS = ["Democracia ateniense y filosofía clásica", "Construcción de acueductos y derecho romano",
             "Invención de la imprenta de tipos móviles", "Sistema de caminos Qhapaq Ñan en los Andes"];
  var CIVS = [["Antigua Grecia", 0], ["Imperio Inca", 3], ["Antigua Roma", 1]], elegido = {};
  var cards = q(".cards", tarj("seleccionar"));
  function pintarSel() {
    cards.innerHTML = ""; elegido = {};
    CIVS.forEach(function (cv, i) {
      var t = document.createElement("div"); t.className = "card";
      t.innerHTML = '<div style="font-size:11px;color:#777">TARJETA ' + (i + 1) + '</div><h4></h4><div class="sel">Seleccionar</div><div class="lista"></div>';
      q("h4", t).textContent = cv[0];
      var sel = q(".sel", t), lista = q(".lista", t);
      OPS.forEach(function (o, k) {
        var d = document.createElement("div"); d.textContent = o;
        d.addEventListener("click", function () { elegido[cv[0]] = k; sel.textContent = o; t.classList.remove("abierta"); revisar(); });
        lista.appendChild(d);
      });
      sel.addEventListener("click", function () { qq(".card", cards).forEach(function (x) { if (x !== t) x.classList.remove("abierta"); }); t.classList.toggle("abierta"); });
      cards.appendChild(t);
    });
  }
  revisores.seleccionar = function () { return CIVS.every(function (cv) { return elegido[cv[0]] === cv[1]; }); };
  demos.seleccionar = async function (a) {
    for (var i = 0; i < CIVS.length; i++) { var c = cards.children[i]; if (!c.classList.contains("abierta")) await a.clic(q(".sel", c), i > 0); await a.clic(q(".lista", c).children[CIVS[i][1]], true); }
    return "Eligió los 3 menús";
  };

  /* ------------------------------------------------ ordenar con flechas */
  var HITOS = ["Caída del Imperio romano de Occidente (476 d. C.)", "Invención de la escritura cuneiforme (3200 a. C.)",
               "Llegada de Cristóbal Colón a América (1492)", "Inicio de la Revolución Francesa (1789)"];
  var BIEN = [1, 0, 2, 3], orden = [0, 1, 2, 3], listaF = q(".lista", tarj("flechas"));
  function pintarFlechas() {
    listaF.innerHTML = "";
    orden.forEach(function (h, i) {
      var f = document.createElement("div"); f.className = "fila";
      f.innerHTML = '<div class="n">' + (i + 1) + '</div><div class="t"></div><button type="button" aria-label="Subir">&#8593;</button><button type="button" aria-label="Bajar">&#8595;</button>';
      q(".t", f).textContent = HITOS[h];
      var b = qq("button", f);
      b[0].disabled = i === 0; b[1].disabled = i === orden.length - 1;
      b[0].addEventListener("click", function () { var x = orden[i - 1]; orden[i - 1] = orden[i]; orden[i] = x; pintarFlechas(); revisar(); });
      b[1].addEventListener("click", function () { var x = orden[i + 1]; orden[i + 1] = orden[i]; orden[i] = x; pintarFlechas(); revisar(); });
      listaF.appendChild(f);
    });
  }
  revisores.flechas = function () { return orden.join() === BIEN.join(); };
  demos.flechas = async function (a) {
    for (var meta = 0, tope = 0; meta < 4 && tope < 12; tope++) { var va = orden.indexOf(BIEN[meta]); if (va === meta) { meta++; continue; } await a.clic(qq("button", listaF.children[va])[0], tope > 0); }
    return "Quedó en orden";
  };

  /* ------------------------------------------------ selecciona todas */
  var AFIRM = [["Sus raíces o ceros son x = 1 y x = 3.", true], ["Abre hacia abajo porque el coeficiente principal es positivo.", false],
               ["Su vértice se encuentra en x = 2.", true], ["Interseca al eje y en el punto (0, 3).", true]];
  var marcadas = {}, ops = q(".ops", tarj("casillas"));
  function pintarCasillas() {
    ops.innerHTML = ""; marcadas = {};
    AFIRM.forEach(function (a, i) {
      var d = document.createElement("div"); d.className = "op"; d.innerHTML = '<span class="c"></span><span></span>';
      d.lastChild.textContent = a[0];
      d.addEventListener("click", function () { marcadas[i] = !marcadas[i]; d.classList.toggle("si", marcadas[i]); revisar(); });
      ops.appendChild(d);
    });
  }
  revisores.casillas = function () { return AFIRM.every(function (a, i) { return !!marcadas[i] === a[1]; }); };
  demos.casillas = async function (a) { var n = 0; for (var i = 0; i < AFIRM.length; i++) if (!!marcadas[i] !== AFIRM[i][1]) await a.clic(ops.children[i], n++ > 0); return "Marcó 3 de 4"; };

  /* ------------------------------------------------ gráfica (como ALEKS / MyLab) */
  var lienzo = q("canvas", tarj("grafica")), g = lienzo.getContext("2d"), U = 26, O = 150, puntos = [];
  function gx(v) { return O + v * U; } function gy(v) { return O - v * U; }
  function linea(x0, y0, x1, y1) { g.beginPath(); g.moveTo(Math.round(x0) + .5, Math.round(y0) + .5); g.lineTo(Math.round(x1) + .5, Math.round(y1) + .5); g.stroke(); }
  function pintarGrafica() {
    g.fillStyle = "#fff"; g.fillRect(0, 0, 300, 300); g.lineWidth = 1;
    for (var k = -5; k <= 5; k++) { g.strokeStyle = "#d5d8e2"; linea(gx(k), gy(5.5), gx(k), gy(-5.5)); linea(gx(-5.5), gy(k), gx(5.5), gy(k)); }
    g.strokeStyle = "#000"; linea(gx(-5.6), O, gx(5.6), O); linea(O, gy(-5.6), O, gy(5.6));
    g.fillStyle = "#000"; g.font = "12px Arial";
    for (k = -5; k <= 5; k++) {
      if (!k) continue;
      linea(gx(k), O - 4, gx(k), O + 4); linea(O - 4, gy(k), O + 4, gy(k));
      var t = String(k), w = g.measureText(t).width;
      g.fillText(t, gx(k) - w / 2, O + 17); g.fillText(t, O - 8 - w, gy(k) + 4);
    }
    puntos.forEach(function (p) { g.fillStyle = "#1a5fd0"; g.beginPath(); g.arc(gx(p[0]), gy(p[1]), 5, 0, 7); g.fill(); });
    if (puntos.length >= 2) {
      var a = puntos[0], b = puntos[1], m = (b[1] - a[1]) / ((b[0] - a[0]) || 1e-9);
      g.strokeStyle = "#1a5fd0"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(gx(-5.5), gy(a[1] + m * (-5.5 - a[0]))); g.lineTo(gx(5.5), gy(a[1] + m * (5.5 - a[0]))); g.stroke();
    }
  }
  lienzo.addEventListener("click", function (e) {
    var r = lienzo.getBoundingClientRect(), s = 300 / r.width;
    var x = Math.round(((e.clientX - r.left) * s - O) / U), y = Math.round((O - (e.clientY - r.top) * s) / U);
    if (puntos.length >= 2) puntos = [];
    puntos.push([x, y]); pintarGrafica(); revisar();
  });
  revisores.grafica = function () {
    if (puntos.length < 2) return false;
    var a = puntos[0], b = puntos[1];
    if (a[0] === b[0] && a[1] === b[1]) return false;
    return puntos.every(function (p) { return p[1] === 2 * p[0] + 2; });
  };
  demos.grafica = async function (a) {
    puntos = []; pintarGrafica(); var r = lienzo.getBoundingClientRect(), s = r.width / 300;
    await a.punto(r.left + gx(0) * s, r.top + gy(2) * s, lienzo); r = lienzo.getBoundingClientRect(); await a.punto(r.left + gx(-1) * s, r.top + gy(0) * s, lienzo);
    return "Trazó la recta y = 2x + 2";
  };

  /* ------------------------------------------------ ordenar arrastrando: la tarjeta sigue al puntero y las demás se recorren */
  var PLANETAS = ["Marte", "Mercurio", "Júpiter", "Tierra", "Venus"], BIEN_P = ["Mercurio", "Venus", "Tierra", "Marte", "Júpiter"];
  var ordenP = PLANETAS.slice(), listaA = q(".lista", tarj("arrastrar")), arr = null;
  function pintarArrastrar() {
    listaA.innerHTML = "";
    ordenP.forEach(function (t) { var d = document.createElement("div"); d.className = "it"; d.textContent = t; listaA.appendChild(d); });
  }
  listaA.addEventListener("pointerdown", function (e) {
    var el = e.target.closest ? e.target.closest(".it") : null;
    if (!el || el.parentNode !== listaA) return;
    e.preventDefault();
    var b = el.getBoundingClientRect();
    arr = { el: el, x0: e.clientX, y0: e.clientY, dx: e.clientX - b.left, dy: e.clientY - b.top, w: b.width, h: b.height, va: false };
  });
  document.addEventListener("pointermove", function (e) {
    if (!arr) return;
    if (!arr.va) {
      if (Math.abs(e.clientX - arr.x0) + Math.abs(e.clientY - arr.y0) < 5) return;
      arr.va = true;
      arr.hueco = document.createElement("div"); arr.hueco.className = "hueco"; arr.hueco.style.height = arr.h + "px";
      listaA.insertBefore(arr.hueco, arr.el);
      arr.el.classList.add("pr-vuela"); arr.el.style.width = arr.w + "px"; document.body.appendChild(arr.el);
    }
    arr.el.style.left = (e.clientX - arr.dx) + "px"; arr.el.style.top = (e.clientY - arr.dy) + "px";
    var antes = null;
    qq(".it", listaA).some(function (o) { var b = o.getBoundingClientRect(); if (e.clientY < b.top + b.height / 2) { antes = o; return true; } return false; });
    if (antes) listaA.insertBefore(arr.hueco, antes); else listaA.appendChild(arr.hueco);
  });
  function soltarArrastre() {
    if (!arr) return;
    if (arr.va) {
      var nuevo = [];
      Array.prototype.forEach.call(listaA.children, function (c) { nuevo.push(c === arr.hueco ? arr.el.textContent : c.textContent); });
      ordenP = nuevo;
      if (arr.el.parentNode) arr.el.parentNode.removeChild(arr.el);
      pintarArrastrar(); revisar();
    }
    arr = null;
  }
  document.addEventListener("pointerup", soltarArrastre);
  document.addEventListener("pointercancel", soltarArrastre);
  revisores.arrastrar = function () { return ordenP.join() === BIEN_P.join(); };
  demos.arrastrar = async function (a) {
    for (var i = 0, n = 0; i < BIEN_P.length; i++) {
      var va = ordenP.indexOf(BIEN_P[i]); if (va === i) continue;
      var b = listaA.children[i].getBoundingClientRect(); await a.arrastra(listaA.children[va], b.left + b.width * .3, b.top + 4, n++ > 0);
    }
    return "Quedó en orden";
  };

  /* ------------------------------------------------ arrastrar a su lugar; un clic en una ya puesta la regresa */
  var ORGANOS = ["Riñones", "Corazón", "Pulmones"];
  var FUNCIONES = [["Bombea la sangre a todo el cuerpo", "Corazón"], ["Intercambian oxígeno y dióxido de carbono", "Pulmones"],
                   ["Filtran la sangre y forman la orina", "Riñones"]];
  var puesto = {}, tarjE = tarj("etiquetas"), bancoE = q(".banco", tarjE), colsE = q(".cols", tarjE), et = null;
  function pintarEtiquetas() {
    bancoE.innerHTML = ""; colsE.innerHTML = "";
    ORGANOS.forEach(function (o) {
      if (Object.keys(puesto).some(function (k) { return puesto[k] === o; })) return;
      var d = document.createElement("div"); d.className = "et"; d.textContent = o; bancoE.appendChild(d);
    });
    FUNCIONES.forEach(function (f, i) {
      var fila = document.createElement("div"); fila.className = "fila";
      fila.innerHTML = '<div class="d"></div><div class="zona"></div>';
      q(".d", fila).textContent = f[0];
      var z = q(".zona", fila); z.setAttribute("data-i", i);
      if (puesto[i]) {
        var d = document.createElement("div"); d.className = "et"; d.textContent = puesto[i]; z.appendChild(d);
        d.addEventListener("click", function () { delete puesto[i]; pintarEtiquetas(); revisar(); });
      } else z.textContent = "Suelta aquí";
      colsE.appendChild(fila);
    });
  }
  bancoE.addEventListener("pointerdown", function (e) {
    var el = e.target.closest ? e.target.closest(".et") : null;
    if (!el) return;
    e.preventDefault();
    var b = el.getBoundingClientRect();
    et = { el: el, x0: e.clientX, y0: e.clientY, dx: e.clientX - b.left, dy: e.clientY - b.top, va: false };
  });
  document.addEventListener("pointermove", function (e) {
    if (!et) return;
    if (!et.va) {
      if (Math.abs(e.clientX - et.x0) + Math.abs(e.clientY - et.y0) < 4) return;
      et.va = true; et.el.classList.add("pr-vuela"); document.body.appendChild(et.el);
    }
    et.el.style.left = (e.clientX - et.dx) + "px"; et.el.style.top = (e.clientY - et.dy) + "px";
  });
  function soltarEtiqueta(e) {
    if (!et) return;
    if (et.va) {
      var z = null;
      (document.elementsFromPoint ? document.elementsFromPoint(e.clientX, e.clientY) : []).some(function (x) {
        if (x.classList && x.classList.contains("zona") && colsE.contains(x)) { z = x; return true; } return false; });
      if (z && !puesto[z.getAttribute("data-i")]) puesto[z.getAttribute("data-i")] = et.el.textContent;
      if (et.el.parentNode === document.body) document.body.removeChild(et.el);
    }
    et = null; pintarEtiquetas(); revisar();
  }
  document.addEventListener("pointerup", soltarEtiqueta);
  document.addEventListener("pointercancel", function () {
    if (et && et.el.parentNode === document.body) document.body.removeChild(et.el);
    et = null; pintarEtiquetas();
  });
  revisores.etiquetas = function () { return FUNCIONES.every(function (f, i) { return puesto[i] === f[1]; }); };
  demos.etiquetas = async function (a) {
    puesto = {}; pintarEtiquetas();
    for (var i = 0; i < FUNCIONES.length; i++) {
      var e = qq(".et", bancoE).filter(function (x) { return x.textContent === FUNCIONES[i][1]; })[0], z = q(".zona", colsE.children[i]).getBoundingClientRect();
      await a.arrastra(e, z.left + z.width / 2, z.top + z.height / 2, i > 0);
    }
    return "Puso las 3 en su lugar";
  };

  /* ------------------------------------------------ menú y completar */
  var menu = q("select", tarj("menu")), abierta = q("input", tarj("abierta"));
  revisores.menu = function () { return menu.value === "100 °C"; };
  revisores.abierta = function () { return /j[uú]piter/.test(norm(abierta.value)); };
  menu.addEventListener("change", revisar);
  abierta.addEventListener("input", revisar);
  demos.menu = async function (a) { await a.clic(menu, false, true); menu.value = "100 °C"; menu.dispatchEvent(new Event("change", { bubbles: true })); return "Eligió: 100 °C"; };
  demos.abierta = async function (a) { await a.escribe(abierta, "Júpiter"); return "Escribió: Júpiter"; };

  /* ================================================================ la arena */
  var ORDEN = qq(".pr-tarjeta", raiz).map(function (t) { return t.getAttribute("data-pr"); }), TOTAL = ORDEN.length;
  var mesa = q("#arMesa"), lista = q("#arLista"), nHechas = q("#arHechas"), reloj = q("#arReloj"), fin = q("#arFin"), bComo = q("#arComo"), bSig = q("#arSig"), bAntes = q("#arAntes"), bTodas = q("#arTodas");
  var va = 0, bien = {}, t0 = 0, tFin = 0, tick = 0, ayudado = false, listo = false;
  var GOTA = '<svg viewBox="0 0 22 28" aria-hidden="true"><path class="o" d="M11 1.200C11 1.200 2.200 12.100 2.200 18.300a8.800 8.800 0 0 0 17.600 0C19.800 12.100 11 1.200 11 1.200Z"/><path class="f" d="M11 1.200C11 1.200 2.200 12.100 2.200 18.300a8.800 8.800 0 0 0 17.600 0C19.800 12.100 11 1.200 11 1.200Z"/><path class="p" d="M7 18.700l2.900 2.800 5.200-5.900"/></svg>';
  ORDEN.forEach(function (k, i) {
    var li = document.createElement("li"), b = document.createElement("button"); b.type = "button"; b.innerHTML = GOTA + "<span></span>"; b.lastChild.textContent = q(".pr-cabeza b", tarj(k)).textContent.replace(/ \(como .*\)/, "");
    b.addEventListener("click", function () { ir(i); }); li.appendChild(b); lista.appendChild(li);
  });
  var botones = qq("button", lista);
  function ir(i, callado) {
    i = (i + TOTAL) % TOTAL; if (i === va && listo) return;
    parar();
    var antes = tarj(ORDEN[va]), nueva = tarj(ORDEN[i]), dir = i >= va ? 1 : -1;
    qq(".pr-tarjeta", raiz).forEach(function (t) { t.classList.remove("va"); });
    nueva.classList.add("va"); va = i;
    botones.forEach(function (b, j) { b.classList.toggle("va", j === i); b.setAttribute("aria-current", j === i ? "true" : "false"); });
    if (listo && !reducido && nueva.animate && antes !== nueva) nueva.animate([{ opacity: 0, transform: "translateX(" + 34 * dir + "px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(.23,1,.32,1)" });
    var b = botones[i]; if (lista.scrollWidth > lista.clientWidth + 4) lista.scrollTo({ left: b.offsetLeft - lista.clientWidth / 2 + b.offsetWidth / 2, behavior: callado ? "auto" : "smooth" });
    pies();
  }
  function pies() { var ya = bien[ORDEN[va]]; bSig.classList.toggle("lista", !!ya); bComo.disabled = !!demo; bComo.textContent = ya ? "Verla otra vez" : "Muéstrame cómo"; }
  function mmss(s) { s = Math.floor(s); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
  function arrancar() { if (t0 || tFin) return; t0 = performance.now(); tick = setInterval(function () { reloj.textContent = mmss((performance.now() - t0) / 1000); }, 500); }
  raiz.addEventListener("pointerdown", function (e) { if (e.isTrusted) arrancar(); }, true);
  raiz.addEventListener("input", arrancar, true);

  function salpica(b) {          // la gota se llena y salpica
    if (reducido || !b.animate) return;
    var r = b.firstChild.getBoundingClientRect(), base = arena.getBoundingClientRect(), x = r.left - base.left + r.width / 2, y = r.top - base.top + r.height * .6;
    for (var i = 0; i < 9; i++) {
      var s = document.createElement("i"), t = 3 + Math.random() * 6, a = -Math.PI * (.12 + .76 * Math.random()), f = 34 + Math.random() * 46, dx = Math.cos(a) * f, dy = Math.sin(a) * f;
      s.className = "ar-chispa"; s.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + t + "px;height:" + t + "px"; arena.appendChild(s);
      s.animate([{ transform: "translate(0,0) scale(.6)", opacity: 1 }, { transform: "translate(" + dx * .8 + "px," + dy + "px) scale(1)", opacity: 1, offset: .45, easing: "cubic-bezier(.5,0,.9,.6)" }, { transform: "translate(" + dx * 1.25 + "px," + (dy * .2 + 46) + "px) scale(.5)", opacity: 0 }], { duration: 620 + Math.random() * 260, easing: "cubic-bezier(.2,.8,.4,1)" }).onfinish = function () { this.effect.target.remove(); };
    }
  }
  function revisar() {
    var n = 0;
    ORDEN.forEach(function (k, i) {
      var ok = !!revisores[k](), e = q(".pr-estado", tarj(k)); if (ok) n++;
      e.classList.toggle("bien", ok); e.textContent = ok ? "✓ Quedó bien" : "Sin contestar";
      if (ok !== !!bien[k]) { bien[k] = ok; botones[i].classList.toggle("hecha", ok); if (ok && listo) salpica(botones[i]); }
    });
    if (nHechas.textContent !== String(n)) { nHechas.textContent = n; if (listo && !reducido && nHechas.animate) nHechas.animate([{ transform: "translateY(.28em) scale(.9)", opacity: .3 }, { transform: "none", opacity: 1 }], { duration: 320, easing: "cubic-bezier(.34,1.56,.64,1)" }); }
    if (listo) pies();
    if (n === TOTAL && listo && !tFin) terminar();
  }
  function terminar() {
    clearInterval(tick); var s = t0 ? (performance.now() - t0) / 1000 : 0; tFin = 1; reloj.textContent = mmss(s);
    var mejor = 0; try { mejor = +localStorage.getItem("nl_practica_mejor") || 0; } catch (e) {}
    var rec = !ayudado && s && (!mejor || s < mejor); if (rec) try { localStorage.setItem("nl_practica_mejor", String(Math.round(s))); } catch (e) {}
    q("#arFinS").textContent = ayudado ? "Así las contesta la app. Con la tuya instalada, haz el recorrido tú." : "Tiempo: " + mmss(s) + (rec && mejor ? ", tu mejor marca (antes " + mmss(mejor) + ")." : mejor && !rec ? ". Tu mejor marca es " + mmss(mejor) + "." : ".");
    setTimeout(function () { fin.hidden = false; arena.classList.add("ganada"); }, 1100);
  }
  function empezar() {
    parar();
    qq(".caja", aleks).forEach(function (c) { c.textContent = ""; });
    kahoot.value = ""; menu.value = ""; abierta.value = ""; orden = [0, 1, 2, 3]; puntos = []; ordenP = PLANETAS.slice(); puesto = {};
    pintarOpcion(); pintarVF(); pintarSel(); pintarFlechas(); pintarCasillas(); pintarGrafica(); pintarArrastrar(); pintarEtiquetas();
    clearInterval(tick); t0 = 0; tFin = 0; ayudado = false; reloj.textContent = "0:00"; fin.hidden = true; arena.classList.remove("ganada");
    listo = false; revisar(); ir(0, true); listo = true; pies();
  }
  bSig.addEventListener("click", function () { ir(va + 1); });
  bAntes.addEventListener("click", function () { ir(va - 1); });
  q("#prReiniciar").addEventListener("click", empezar); q("#arOtra").addEventListener("click", empezar);
  bTodas.addEventListener("click", function () { var t = arena.classList.toggle("todas"); bTodas.setAttribute("aria-pressed", t ? "true" : "false"); bTodas.textContent = t ? "Ver una por una" : "Ver todas juntas"; parar(); });
  arena.addEventListener("keydown", function (e) {
    if (e.target.closest("input, select, [contenteditable]") || arena.classList.contains("todas")) return;
    if (e.key === "ArrowRight") ir(va + 1); else if (e.key === "ArrowLeft") ir(va - 1);
  });

  /* ================================================================ "Muéstrame cómo": el recorrido de la app encima de la hoja */
  var demo = null, fle = q(".nl-flecha", mesa), aro = q(".nl-anillo", mesa), aroV = q(".v", aro), marco = q(".nl-marco", mesa), barre = q("i", marco), glo = q(".nl-glo", mesa), fx = 0, fy = 0, gloT = 0;
  function Alto() {}
  function espera(ms, d) { return new Promise(function (ok, mal) { var t = setTimeout(function () { d.corta = null; if (d.no) mal(new Alto()); else ok(); }, reducido ? 30 : ms); d.corta = function () { clearTimeout(t); mal(new Alto()); }; }); }
  function parar() { if (!demo) return; demo.no = true; if (demo.corta) demo.corta(); }      // (se detiene al instante, no cuando acabe la espera)
  function anima(ms, d, fn) {
    if (reducido) ms = 1;
    return new Promise(function (ok, mal) { var a = performance.now(); (function paso(t) { if (d.no) return mal(new Alto()); var p = lim((t - a) / ms, 0, 1); fn(p); if (p < 1) requestAnimationFrame(paso); else ok(); })(a); });
  }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function ponF(x, y) { fx = x; fy = y; var b = mesa.getBoundingClientRect(); fle.style.transform = "translate(" + (x - b.left - 3).toFixed(1) + "px," + (y - b.top - 2.5).toFixed(1) + "px)"; aro.style.transform = "translate(" + (x - b.left).toFixed(1) + "px," + (y - b.top).toFixed(1) + "px)"; }
  function dice(t) { clearTimeout(gloT); glo.textContent = t; var b = mesa.getBoundingClientRect(); glo.style.transform = "translate(" + lim(fx - b.left + 20, 8, b.width - glo.offsetWidth - 10).toFixed(1) + "px," + lim(fy - b.top + 28, 8, b.height - 90).toFixed(1) + "px)"; glo.style.opacity = 1; }
  function manda(tipo, el, x, y) { el.dispatchEvent(new PointerEvent(tipo, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 77, pointerType: "mouse", isPrimary: true, button: 0 })); }
  async function comoSeHace() {
    if (demo) return; var d = demo = { no: false }, k = ORDEN[va], t = tarj(k), hojaT = q(".pr-hoja", t); ayudado = true; pies();
    arena.classList.add("demo");
    var a = {
      va: async function (x, y, ms) { var x0 = fx, y0 = fy, L = Math.hypot(x - x0, y - y0) || 1, c = Math.min(46, L * .16); await anima(ms || 430, d, function (p) { var e = ease(p); ponF(x0 + (x - x0) * e - (y - y0) / L * c * Math.sin(Math.PI * e), y0 + (y - y0) * e + (x - x0) / L * c * .4 * Math.sin(Math.PI * e)); }); },
      aprieta: async function () { fle.firstChild.style.transform = "scale(.84)"; await espera(110, d); fle.firstChild.style.transform = ""; },
      clic: async function (el, rapido, solo) { var r = el.getBoundingClientRect(); await a.va(r.left + Math.min(r.width * .5, 60), r.top + r.height * .55, rapido ? 300 : 430); await a.aprieta(); if (!solo) el.click(); await espera(rapido ? 90 : 140, d); },
      punto: async function (x, y, el) { await a.va(x, y, 380); await a.aprieta(); el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y })); await espera(140, d); },
      escribe: async function (el, txt, rapido) {
        var r = el.getBoundingClientRect(); await a.va(r.left + Math.min(r.width * .5, 70), r.top + r.height * .6, rapido ? 260 : 430); await a.aprieta(); var esIn = "value" in el;
        for (var i = 1; i <= txt.length; i++) { if (esIn) el.value = txt.slice(0, i); else el.textContent = txt.slice(0, i); await espera(58, d); }
        el.dispatchEvent(new Event("input", { bubbles: true })); await espera(80, d);
      },
      arrastra: async function (el, x, y, rapido) {
        var r = el.getBoundingClientRect(), x0 = r.left + r.width * .3, y0 = r.top + r.height * .5; await a.va(x0, y0, rapido ? 280 : 430); fle.firstChild.style.transform = "scale(.84)"; manda("pointerdown", el, x0, y0); await espera(90, d);
        try { await anima(rapido ? 420 : 520, d, function (p) { var e = ease(p), X = x0 + (x - x0) * e, Y = y0 + (y - y0) * e; ponF(X, Y); manda("pointermove", document, X, Y); }); } catch (er) { manda("pointercancel", document, x, y); throw er; }
        await espera(80, d); manda("pointerup", document, x, y); fle.firstChild.style.transform = ""; await espera(100, d);
      }
    };
    try {
      if (bien[k]) limpiaUna(k);
      var h = hojaT.getBoundingClientRect(), p0 = q(".pr-q, p, .pq", hojaT).getBoundingClientRect();
      ponF(h.left + h.width * .8, h.top + h.height * .9); fle.style.opacity = 1;
      await a.va(p0.left + Math.min(p0.width * .5, 220), p0.top + Math.min(p0.height * .6, 30), 560);
      aro.style.opacity = 1; await anima(1000, d, function (p) { aroV.style.strokeDashoffset = 151 * (1 - p); }); aro.style.opacity = 0;
      var b = mesa.getBoundingClientRect(), mx = fx - b.left, my = fy - b.top; h = hojaT.getBoundingClientRect(); marco.style.opacity = 1; dice("Leyendo la pantalla…");
      await anima(280, d, function (p) { var e = 1 - Math.pow(1 - p, 3), L = mx + (h.left - b.left + 5 - mx) * e, T = my + (h.top - b.top + 5 - my) * e; marco.style.transform = "translate(" + L + "px," + T + "px)"; marco.style.width = (h.width - 10) * e + "px"; marco.style.height = (h.height - 10) * e + "px"; });
      barre.style.opacity = 1; await anima(640, d, function (p) { barre.style.transform = "translateY(" + (ease(p) * (h.height - 40) - 34) + "px)"; }); barre.style.opacity = 0;
      dice("Pensando la respuesta…"); await espera(480, d); marco.style.opacity = 0; glo.style.opacity = 0;
      var hecho = await demos[k](a); dice(hecho); await espera(1500, d);
    } catch (e) { if (!(e instanceof Alto)) throw e; }
    finally { fle.style.opacity = 0; aro.style.opacity = 0; marco.style.opacity = 0; glo.style.opacity = 0; fle.firstChild.style.transform = ""; demo = null; arena.classList.remove("demo"); pies(); }
  }
  function limpiaUna(k) {
    if (k === "opcion") pintarOpcion(); else if (k === "vf") pintarVF(); else if (k === "aleks") qq(".caja", aleks).forEach(function (c) { c.textContent = ""; }); else if (k === "kahoot") kahoot.value = ""; else if (k === "seleccionar") pintarSel();
    else if (k === "flechas") { orden = [0, 1, 2, 3]; pintarFlechas(); } else if (k === "casillas") pintarCasillas(); else if (k === "grafica") { puntos = []; pintarGrafica(); } else if (k === "arrastrar") { ordenP = PLANETAS.slice(); pintarArrastrar(); }
    else if (k === "etiquetas") { puesto = {}; pintarEtiquetas(); } else if (k === "menu") menu.value = ""; else if (k === "abierta") abierta.value = "";
    revisar();
  }
  bComo.addEventListener("click", comoSeHace);

  empezar();
  window.NLPractica = { ir: ir, como: comoSeHace, bien: function () { return bien; }, orden: ORDEN };
})();
