/* NO LIMIT · cursor "lector"
   La idea es la misma de la app: NO LIMIT lee lo que hay en tu pantalla. El cursor es una mira de 4 esquinas
   con una cruz al centro; cuando pasas sobre un boton o un link, las esquinas saltan y lo encuadran como si
   la IA lo estuviera seleccionando, con una etiqueta tipo escaner (▸ ELEGIR, ▸ BAJAR, ▸ ABRIR). Al moverte
   rapido sale la lectura de coordenadas; al hacer clic la mira se cierra y destella.
   Solo en compus con mouse. En cel, en tablet o con "reducir movimiento" no existe. En campos de texto vuelve
   el cursor normal. */
(function () {
  "use strict";
  var fino = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  var quieto = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!fino || quieto) return;

  var MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";
  var css = [
    "html.nl-cursor, html.nl-cursor * { cursor: none !important; }",
    "html.nl-cursor input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]),",
    "html.nl-cursor textarea, html.nl-cursor [contenteditable=true], html.nl-cursor select { cursor: auto !important; }",
    ".nlm, .nlm-cruz, .nlm-xy { position: fixed; left: 0; top: 0; pointer-events: none; z-index: 2147483000; will-change: transform; }",
    // la cruz del centro
    ".nlm-cruz { width: 11px; height: 11px; margin: -5.5px 0 0 -5.5px; mix-blend-mode: difference; transition: opacity .2s; }",
    ".nlm-cruz::before, .nlm-cruz::after { content: ''; position: absolute; background: #fff; }",
    ".nlm-cruz::before { left: 5px; top: 0; width: 1px; height: 11px; }",
    ".nlm-cruz::after { top: 5px; left: 0; height: 1px; width: 11px; }",
    ".nlm.sobre ~ .nlm-cruz { opacity: 0; }",
    // las 4 esquinas
    ".nlm { mix-blend-mode: difference; }",                       // (en lo blanco se ve negra y en lo negro, blanca)
    ".nlm i { position: absolute; width: 7px; height: 7px; border: 0 solid #fff; transition: width .3s, height .3s, opacity .2s; }",
    ".nlm i:nth-child(1) { left: 0; top: 0; border-left-width: 1.5px; border-top-width: 1.5px; }",
    ".nlm i:nth-child(2) { right: 0; top: 0; border-right-width: 1.5px; border-top-width: 1.5px; }",
    ".nlm i:nth-child(3) { left: 0; bottom: 0; border-left-width: 1.5px; border-bottom-width: 1.5px; }",
    ".nlm i:nth-child(4) { right: 0; bottom: 0; border-right-width: 1.5px; border-bottom-width: 1.5px; }",
    ".nlm.sobre i { width: 12px; height: 12px; }",
    ".nlm.sobre i:nth-child(1) { border-left-width: 2px; border-top-width: 2px; }",
    ".nlm.sobre i:nth-child(2) { border-right-width: 2px; border-top-width: 2px; }",
    ".nlm.sobre i:nth-child(3) { border-left-width: 2px; border-bottom-width: 2px; }",
    ".nlm.sobre i:nth-child(4) { border-right-width: 2px; border-bottom-width: 2px; }",
    // la etiqueta tipo escaner
    ".nlm b { position: absolute; left: -2px; bottom: calc(100% + 7px); font: 700 10px/1 " + MONO + "; letter-spacing: .14em; color: #000;",
    "  background: #fff; padding: 4px 7px 4px 6px; border-radius: 3px; white-space: nowrap; opacity: 0; transform: translateY(4px);",
    "  transition: opacity .18s, transform .25s cubic-bezier(.22,1,.36,1); }",
    ".nlm.con-texto b { opacity: 1; transform: none; }",
    // linea que barre el elemento al encuadrarlo
    ".nlm s { position: absolute; left: 0; right: 0; top: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,.9), transparent);",
    "  opacity: 0; text-decoration: none; }",
    ".nlm.barre s { animation: nlm-barre .55s cubic-bezier(.22,1,.36,1); }",
    "@keyframes nlm-barre { 0% { top: 0; opacity: 0; } 15% { opacity: 1; } 100% { top: 100%; opacity: 0; } }",
    // clic: destello
    ".nlm.aprieta i { opacity: .55; }",
    // lectura de coordenadas
    ".nlm-xy { font: 600 9px/1 " + MONO + "; letter-spacing: .08em; color: #fff; mix-blend-mode: difference; opacity: 0; transition: opacity .35s; white-space: nowrap; }",
    ".nlm-xy.ve { opacity: .7; }",
    ".nlm.oculto, .nlm-cruz.oculto, .nlm-xy.oculto { opacity: 0 !important; }",
  ].join("\n");

  var estilo = document.createElement("style");
  estilo.textContent = css;
  document.head.appendChild(estilo);

  function nodo(clase) { var d = document.createElement("div"); d.className = clase; d.setAttribute("aria-hidden", "true"); return d; }
  var caja = nodo("nlm oculto");
  for (var k = 0; k < 4; k++) caja.appendChild(document.createElement("i"));
  var etq = document.createElement("b");
  var barrido = document.createElement("s");
  caja.appendChild(etq);
  caja.appendChild(barrido);
  var cruz = nodo("nlm-cruz oculto");
  var xy = nodo("nlm-xy oculto");

  function montar() {
    document.body.appendChild(caja);
    document.body.appendChild(cruz);
    document.body.appendChild(xy);
    document.documentElement.classList.add("nl-cursor");
  }
  if (document.body) montar(); else document.addEventListener("DOMContentLoaded", montar);

  var CLIC = "a[href], button, [role=button], [role=tab], summary, label, select, .js-plan, [data-cursor], input[type=checkbox], input[type=radio]";
  var ESCRIBIR = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]), textarea, [contenteditable=true]";
  var LADO = 22, PAD = 7;

  var mx = -200, my = -200, visto = false, objetivo = null, corriendo = false, ultimoMov = 0;
  // la caja actual (x, y, ancho, alto) y su velocidad: un resorte por cada valor
  var c = { x: -200, y: -200, w: LADO, h: LADO }, v = { x: 0, y: 0, w: 0, h: 0 };

  function etiqueta(n) {
    if (n.getAttribute("data-cursor")) return n.getAttribute("data-cursor");
    if (n.classList.contains("js-plan")) return "ELEGIR";
    var h = n.getAttribute("href") || "";
    if (/\.(exe|dmg)(\?|$)/i.test(h) || n.classList.contains("descarga")) return "BAJAR";
    if (/^https?:/i.test(h) && h.indexOf(location.host) < 0) return "ABRIR";
    return "";
  }

  function meta() {
    if (objetivo && objetivo.isConnected) {
      var r = objetivo.getBoundingClientRect();
      if (r.width && r.width < 700 && r.height < 260) return { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
    }
    var l = objetivo ? 40 : LADO;
    return { x: mx - l / 2, y: my - l / 2, w: l, h: l };
  }

  function paso() {
    var m = meta(), mueve = 0;
    var rig = objetivo ? 0.24 : 0.3, fre = objetivo ? 0.66 : 0.55;
    for (var key in c) {
      v[key] = v[key] * fre + (m[key] - c[key]) * rig;
      c[key] += v[key];
      mueve += Math.abs(v[key]) + Math.abs(m[key] - c[key]);
    }
    caja.style.transform = "translate(" + c.x + "px," + c.y + "px)";
    caja.style.width = Math.max(4, c.w) + "px";
    caja.style.height = Math.max(4, c.h) + "px";
    cruz.style.transform = "translate(" + mx + "px," + my + "px)";
    xy.style.transform = "translate(" + (mx + 16) + "px," + (my + 14) + "px)";
    var reciente = performance.now() - ultimoMov < 450;
    xy.classList.toggle("ve", !objetivo && reciente);
    if (mueve > 0.15 || objetivo || reciente) requestAnimationFrame(paso);
    else corriendo = false;
  }
  function arrancar() { if (!corriendo) { corriendo = true; requestAnimationFrame(paso); } }

  function pad4(n) { n = String(Math.max(0, Math.round(n))); while (n.length < 4) n = "0" + n; return n; }

  var antes = { x: 0, y: 0, t: 0 };
  document.addEventListener("mousemove", function (e) {
    mx = e.clientX; my = e.clientY;
    if (!visto) { c.x = mx - LADO / 2; c.y = my - LADO / 2; visto = true; }
    // la lectura de coordenadas solo cuando vas rapido
    var ahora = performance.now(), dt = (ahora - antes.t) || 16;
    var vel = Math.sqrt((mx - antes.x) * (mx - antes.x) + (my - antes.y) * (my - antes.y)) / dt;
    antes = { x: mx, y: my, t: ahora };
    if (vel > 0.9) ultimoMov = ahora;
    xy.textContent = "X " + pad4(mx) + "  Y " + pad4(my);

    var t = e.target && e.target.closest ? e.target : null;
    var escribe = t && t.closest(ESCRIBIR + ", [data-sin-mira]");      // (la laptop trae su propia flecha)
    [caja, cruz, xy].forEach(function (n) { n.classList.toggle("oculto", Boolean(escribe)); });
    var nuevo = !escribe && t ? t.closest(CLIC) : null;
    if (nuevo !== objetivo) {
      objetivo = nuevo;
      var et = nuevo ? etiqueta(nuevo) : "";
      etq.textContent = et ? "▸ " + et : "";
      caja.classList.toggle("sobre", Boolean(nuevo));
      caja.classList.toggle("con-texto", Boolean(et));
      if (nuevo) { caja.classList.remove("barre"); void caja.offsetWidth; caja.classList.add("barre"); }
    }
    arrancar();
  }, { passive: true });

  // si haces scroll con un boton encuadrado, la mira lo sigue
  window.addEventListener("scroll", function () { if (objetivo) arrancar(); }, { passive: true });

  // al salir de la ventana o entrar a un iframe (Google, Stripe) se esconde
  document.addEventListener("mouseout", function (e) {
    if (!e.relatedTarget) { [caja, cruz, xy].forEach(function (n) { n.classList.add("oculto"); }); objetivo = null; caja.classList.remove("sobre", "con-texto"); }
  });
  document.addEventListener("mousedown", function () {
    caja.classList.add("aprieta");
    v.x += 3; v.y += 3; v.w -= 6; v.h -= 6;          // la mira se cierra un poco: un empujon al resorte
    arrancar();
  });
  document.addEventListener("mouseup", function () { caja.classList.remove("aprieta"); });
  window.addEventListener("blur", function () { caja.classList.remove("aprieta"); });
})();
