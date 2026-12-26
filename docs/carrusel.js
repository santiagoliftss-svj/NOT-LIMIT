/* NO LIMIT · carrusel.js
   La rueda de IAs: ocho placas en un cilindro 3D que se gira arrastrando (con inercia), con las flechas o tocando una placa.
   Los datos son los mismos que usa la app (app/clw/licencia.py: PLAN_MODELOS y PESOS) y los límites de cada plan. */
(function () {
  "use strict";
  var aro = document.getElementById("iaAro"), rueda = document.getElementById("iaRueda"), ficha = document.getElementById("iaFicha"), tabla = document.getElementById("iaTabla"), ias = document.getElementById("ias");
  if (!aro) return;
  var reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function lim(v, a, b) { return Math.min(b, Math.max(a, v)); }
  // casa, nombre, sello, lo que dice la app, peso por pregunta, plan más barato que la trae (0 Básico, 1 Pro, 2 EXCLUSIVE, 3 Premium)
  var IAS = [
    ["Claude", "Haiku 5.5", "Cl", "Rápido", 1, 1], ["ChatGPT", "GPT-6 Luna", "GPT", "Rápido", 1, 1], ["Gemini", "Flash", "Ge", "Incluida", 1, 1], ["Claude", "Sonnet 5.5", "Cl", "Equilibrado", 1, 2],
    ["Gemini", "Pro", "Ge", "Cuenta x2", 2, 3], ["Claude", "Opus 5.5", "Cl", "Cuenta x5", 5, 3], ["ChatGPT", "GPT-6.1 Terra", "GPT", "Cuenta x2", 2, 3], ["Gemini", "Flash Lite", "Ge", "Rápida", 1, 0]
  ];
  var PLANES = [["Básico", 150], ["Pro", 400], ["EXCLUSIVE", 350], ["Premium", 600]], N = IAS.length, PASO = 360 / N;
  function nombre(m) { return (m[0] === "ChatGPT" ? "" : m[0] + " ") + m[1]; }
  function enPlanes(m) { var l = PLANES.slice(m[5]).map(function (p) { return p[0]; }); return l.length === 4 ? "todos los planes" : l.length === 1 ? l[0] : l.slice(0, -1).join(", ") + " y " + l[l.length - 1]; }

  var placas = IAS.map(function (m, i) {
    var d = document.createElement("div"); d.className = "ia-placa";
    d.innerHTML = '<div class="ia-cara"><i class="ia-brillo"></i><small></small><b class="ia-marca"></b><strong></strong><em></em><i class="ia-sombra"></i></div><div class="ia-dorso"></div>';
    d.querySelector("small").textContent = m[0]; d.querySelector(".ia-marca").textContent = m[2]; d.querySelector("strong").textContent = m[1]; d.querySelector("em").textContent = m[3];
    if (m[2].length > 2) d.classList.add("tres");
    aro.appendChild(d); return { d: d, b: d.querySelector(".ia-brillo"), s: d.querySelector(".ia-sombra"), i: i };
  });
  var R = 340, ang = 0, vel = 0, meta = null, frente = -1, vista = false, corre = false, ult = 0, tocado = false, reloj = 0, arr = null;
  function medir() {
    var w = placas[0].d.offsetWidth || 250; R = Math.round(w / 2 / Math.tan(Math.PI / N) * (innerWidth < 900 ? 1.2 : 1.42));
    placas.forEach(function (p) { p.d.style.transform = "rotateY(" + p.i * PASO + "deg) translateZ(" + R + "px)"; });
    pinta();
  }
  function norma(a) { a = (a % 360 + 540) % 360 - 180; return a; }
  function pinta() {
    aro.style.transform = "translateZ(" + -R + "px) rotateX(-5deg) rotateY(" + ang.toFixed(3) + "deg)";
    placas.forEach(function (p) {
      var a = norma(p.i * PASO + ang), c = Math.cos(a * Math.PI / 180);
      p.s.style.opacity = lim(1 - (.24 + .76 * Math.pow(Math.max(0, c), 1.35)), 0, .76).toFixed(3);
      p.b.style.transform = "translateX(" + (a * 3.4).toFixed(1) + "px) skewX(-18deg)";
    });
    var f = ((Math.round(-ang / PASO) % N) + N) % N; if (f !== frente) { frente = f; ponFicha(IAS[f]); placas.forEach(function (p) { p.d.classList.toggle("va", p.i === f); }); }
  }
  var cambioT = 0;
  function ponFicha(m) {
    clearTimeout(cambioT); ficha.classList.add("cambia");
    cambioT = setTimeout(function () {
      ficha.innerHTML = "<h3></h3><p></p><dl><div><dt>Cada pregunta cuenta</dt><dd></dd></div><div><dt></dt><dd></dd></div></dl>";
      ficha.querySelector("h3").textContent = nombre(m); ficha.querySelector("p").textContent = "Viene en " + enPlanes(m) + ".";
      var dd = ficha.querySelectorAll("dd"), dt = ficha.querySelectorAll("dt"); dd[0].textContent = "x" + m[4];
      dt[1].textContent = "En Premium te rinde"; dd[1].textContent = Math.floor(PLANES[3][1] / m[4]) + " al mes";
      ficha.classList.remove("cambia");
    }, reducido ? 0 : 130);
  }
  function paso(ms) {
    if (!vista) { corre = false; return; }
    var dt = Math.min(.04, ult ? (ms - ult) / 1000 : .016); ult = ms; var mueve = false;
    if (arr && arr.va) mueve = true;
    else if (meta !== null) {
      var f = 58, k = 13.5; vel += ((meta - ang) * f - vel * k) * dt; ang += vel * dt; mueve = true;
      if (Math.abs(meta - ang) < .02 && Math.abs(vel) < .3) { ang = meta; vel = 0; meta = null; }
    }
    if (mueve) pinta();
    if (mueve || arr) requestAnimationFrame(paso); else { corre = false; ult = 0; }
  }
  function arranca() { if (!corre && vista) { corre = true; ult = 0; requestAnimationFrame(paso); } }
  function a(i) { meta = i * -PASO; if (reducido) { ang = meta; meta = null; pinta(); } else arranca(); }
  function indice() { return Math.round(-(meta === null ? ang : meta) / PASO); }
  function mover(d) { tocado = true; clearInterval(reloj); a(indice() + d); }
  document.getElementById("iaAntes").addEventListener("click", function () { mover(-1); });
  document.getElementById("iaSig").addEventListener("click", function () { mover(1); });
  rueda.addEventListener("keydown", function (e) { if (e.key === "ArrowRight") { e.preventDefault(); mover(1); } else if (e.key === "ArrowLeft") { e.preventDefault(); mover(-1); } });

  /* arrastrar: la placa sigue al dedo; al soltar conserva el vuelo y cae en la más cercana */
  rueda.addEventListener("pointerdown", function (e) { if (e.pointerType === "mouse" && e.button) return; arr = { id: e.pointerId, x: e.clientX, x0: e.clientX, ang: ang, va: false, v: 0, t: performance.now() }; tocado = true; clearInterval(reloj); });
  rueda.addEventListener("pointermove", function (e) {
    if (!arr || e.pointerId !== arr.id) return; var dx = e.clientX - arr.x0;
    if (!arr.va) { if (Math.abs(dx) < 6) return; arr.va = true; meta = null; vel = 0; arr.x0 = e.clientX; arr.ang = ang; dx = 0; try { rueda.setPointerCapture(e.pointerId); } catch (x) {} rueda.classList.add("agarrada"); arranca(); }
    var t = performance.now(), nv = (e.clientX - arr.x) / Math.max(1, t - arr.t); arr.v = arr.v * .6 + nv * .4; arr.x = e.clientX; arr.t = t; ang = arr.ang + dx * 57.3 / R * .82;
  });
  function soltar(e) {
    if (!arr || (e && e.pointerId !== arr.id)) return; var r = arr; arr = null; rueda.classList.remove("agarrada");
    if (r.va) { var quieto = performance.now() - r.t > 90, v = quieto ? 0 : r.v * 57.3 / R * .82 * 1000; vel = lim(v, -520, 520); meta = Math.round((ang + vel * .24) / PASO) * PASO; arranca(); return; }
    var p = e && document.elementFromPoint(e.clientX, e.clientY), pl = p && p.closest(".ia-placa"); if (pl) { var i = placas.filter(function (q) { return q.d === pl; })[0].i, act = indice(), d = ((i - act) % N + N) % N; if (d > N / 2) d -= N; a(act + d); }
  }
  rueda.addEventListener("pointerup", soltar); rueda.addEventListener("pointercancel", soltar);
  rueda.addEventListener("dragstart", function (e) { e.preventDefault(); });

  new IntersectionObserver(function (es) {
    vista = es[0].isIntersecting; clearInterval(reloj);
    if (vista) { arranca(); if (!tocado && !reducido) reloj = setInterval(function () { a(indice() + 1); }, 3400); }
  }, { threshold: .25 }).observe(rueda);

  /* la vista por plan */
  (function () {
    var orden = IAS.slice().sort(function (x, y) { return x[5] - y[5] || x[4] - y[4]; });
    var h = '<table class="ia-tabla"><thead><tr><th scope="col">IA</th>' + PLANES.map(function (p) { return '<th scope="col">' + p[0] + "<small>" + p[1] + " al mes</small></th>"; }).join("") + "</tr></thead><tbody>";
    orden.forEach(function (m) { h += '<tr><th scope="row"><span class="sello">' + m[2] + "</span><span>" + nombre(m) + (m[4] > 1 ? "<small>cada pregunta cuenta x" + m[4] + "</small>" : "") + "</span></th>" + PLANES.map(function (p, i) { return i >= m[5] ? '<td><svg viewBox="0 0 22 28" role="img" aria-label="Sí"><path d="M11 1.200C11 1.200 2.200 12.100 2.200 18.300a8.800 8.800 0 0 0 17.600 0C19.800 12.100 11 1.200 11 1.200Z"/></svg></td>' : '<td><i role="img" aria-label="No"></i></td>'; }).join("") + "</tr>"; });
    tabla.innerHTML = '<div class="ia-tabla-corre">' + h + "</tbody></table></div>";
  })();
  var seg = document.getElementById("segmento"), pild = document.getElementById("pildora"), bs = Array.prototype.slice.call(seg.querySelectorAll("button"));
  function pildora() { var b = seg.querySelector('[aria-pressed="true"]'); pild.style.width = b.offsetWidth + "px"; pild.style.transform = "translateX(" + (b.offsetLeft - 4) + "px)"; }
  bs.forEach(function (b) { b.addEventListener("click", function () {
    bs.forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); }); pildora();
    var t = b.getAttribute("data-vista") === "tabla", ve = t ? tabla : ias; ias.hidden = t; tabla.hidden = !t;
    if (!reducido && ve.animate) ve.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: "cubic-bezier(.23,1,.32,1)" });
    if (!t) medir();
  }); });
  addEventListener("resize", function () { medir(); pildora(); }); addEventListener("load", function () { medir(); pildora(); });
  medir(); pildora();
  window.NLRueda = { a: a, indice: indice, angulo: function () { return ang; } };
})();
