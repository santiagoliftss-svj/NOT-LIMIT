/* NO LIMIT · cursor interactivo
   Un punto que va pegado al mouse y un anillo que lo sigue con resorte. Con la velocidad el anillo se
   estira hacia donde vas; sobre botones y links crece, se rellena y dice que hace (ELEGIR, BAJAR, ABRIR);
   al hacer clic se aprieta y suelta una onda. Solo en compus con mouse: en cel y tablet no existe, y si la
   persona pidio menos movimiento en su sistema tampoco. En campos de texto vuelve el cursor normal. */
(function () {
  "use strict";
  var fino = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  var quieto = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!fino || quieto) return;

  var css = [
    "html.nl-cursor, html.nl-cursor * { cursor: none !important; }",
    "html.nl-cursor input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]),",
    "html.nl-cursor textarea, html.nl-cursor [contenteditable=true], html.nl-cursor select { cursor: auto !important; }",
    ".nlc { position: fixed; left: 0; top: 0; pointer-events: none; z-index: 2147483000; will-change: transform; transform-origin: 0 0; mix-blend-mode: difference; }",
    ".nlc.sobre { mix-blend-mode: normal; }",
    ".nlc-punto { width: 6px; height: 6px; margin: -3px 0 0 -3px; transform-origin: 50% 50%; border-radius: 50%; background: #fff;",
    "  transition: width .25s, height .25s, margin .25s, opacity .2s; }",
    ".nlc-aro { position: absolute; left: -18px; top: -18px; width: 36px; height: 36px; }",
    ".nlc-aro i { position: absolute; inset: 0; border-radius: 50%; border: 1.5px solid rgba(255,255,255,.85);",
    "  transition: transform .35s cubic-bezier(.22,1,.36,1), background .25s, border-color .25s, opacity .2s; }",
    ".nlc-aro b { position: absolute; left: 50%; top: calc(50% + 38px); transform: translate(-50%,-6px) scale(.8); opacity: 0;",
    "  font: 800 9px/1 Inter, system-ui, sans-serif; letter-spacing: .2em; color: #000; background: #fff; padding: 6px 9px 6px 11px;",
    "  border-radius: 999px; white-space: nowrap; box-shadow: 0 6px 20px rgba(0,0,0,.45);",
    "  transition: opacity .2s, transform .35s cubic-bezier(.22,1,.36,1); }",
    ".nlc.sobre .nlc-aro i { transform: scale(1.6); background: rgba(255,255,255,.1); border-color: #fff; box-shadow: 0 0 24px rgba(255,255,255,.25); }",
    ".nlc.sobre.con-texto .nlc-aro b { opacity: 1; transform: translate(-50%,0) scale(1); }",
    ".nlc.sobre .nlc-punto { width: 0; height: 0; margin: 0; }",
    ".nlc.aprieta .nlc-aro i { transform: scale(.72); }",
    ".nlc.sobre.aprieta .nlc-aro i { transform: scale(1.35); }",
    ".nlc.oculto .nlc-punto, .nlc.oculto .nlc-aro i, .nlc.oculto .nlc-aro b { opacity: 0; }",
    ".nlc-onda { position: fixed; left: 0; top: 0; width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%;",
    "  border: 1px solid #fff; mix-blend-mode: difference; pointer-events: none; z-index: 2147482999;",
    "  animation: nlc-onda .6s cubic-bezier(.22,1,.36,1) forwards; }",
    "@keyframes nlc-onda { from { transform: translate(var(--x),var(--y)) scale(.6); opacity: .9; } to { transform: translate(var(--x),var(--y)) scale(2.6); opacity: 0; } }",
  ].join("\n");

  var estilo = document.createElement("style");
  estilo.textContent = css;
  document.head.appendChild(estilo);

  var raiz = document.createElement("div");
  raiz.className = "nlc oculto";
  raiz.setAttribute("aria-hidden", "true");
  var punto = document.createElement("div");
  punto.className = "nlc nlc-punto oculto";
  punto.setAttribute("aria-hidden", "true");
  var aro = document.createElement("div");
  aro.className = "nlc-aro";
  var anillo = document.createElement("i");
  var texto = document.createElement("b");
  aro.appendChild(anillo);
  aro.appendChild(texto);
  raiz.appendChild(aro);

  function montar() {
    document.body.appendChild(raiz);
    document.body.appendChild(punto);
    document.documentElement.classList.add("nl-cursor");
  }
  if (document.body) montar(); else document.addEventListener("DOMContentLoaded", montar);

  var mx = -100, my = -100, ax = -100, ay = -100, vx = 0, vy = 0, visto = false, corriendo = false;
  var CLIC = "a[href], button, [role=button], [role=tab], summary, label, select, .js-plan, [data-cursor], input[type=checkbox], input[type=radio]";
  var ESCRIBIR = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]), textarea, [contenteditable=true]";

  // que dice el anillo segun lo que tengas abajo
  function etiqueta(n) {
    if (n.getAttribute("data-cursor")) return n.getAttribute("data-cursor");
    if (n.classList.contains("js-plan")) return "ELEGIR";
    var h = n.getAttribute("href") || "";
    if (/\.(exe|dmg)(\?|$)/i.test(h) || n.classList.contains("descarga")) return "BAJAR";
    if (/^https?:/i.test(h) && h.indexOf(location.host) < 0) return "ABRIR";
    return "";
  }

  function paso() {
    // resorte: el anillo persigue al punto
    var dx = mx - ax, dy = my - ay;
    vx = vx * 0.62 + dx * 0.2;
    vy = vy * 0.62 + dy * 0.2;
    ax += vx; ay += vy;
    var vel = Math.min(Math.sqrt(vx * vx + vy * vy), 60);
    var sobre = raiz.classList.contains("sobre");
    var est = sobre ? 0 : vel / 90;                                      // estirarse con la velocidad
    var ang = sobre ? 0 : Math.atan2(vy, vx) * 180 / Math.PI;
    raiz.style.transform = "translate(" + ax + "px," + ay + "px) rotate(" + ang + "deg) scale(" + (1 + est) + "," + (1 - est * 0.45) + ")";
    punto.style.transform = "translate(" + mx + "px," + my + "px)";
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(vx) + Math.abs(vy) > 0.1) requestAnimationFrame(paso);
    else corriendo = false;
  }
  function mover() { if (!corriendo) { corriendo = true; requestAnimationFrame(paso); } }

  document.addEventListener("mousemove", function (e) {
    mx = e.clientX; my = e.clientY;
    if (!visto) { ax = mx; ay = my; visto = true; }
    var t = e.target && e.target.closest ? e.target : null;
    var escribe = t && t.closest(ESCRIBIR);
    raiz.classList.toggle("oculto", Boolean(escribe));
    punto.classList.toggle("oculto", Boolean(escribe));
    var c = !escribe && t && t.closest(CLIC);
    var et = c ? etiqueta(c) : "";
    raiz.classList.toggle("sobre", Boolean(c));
    raiz.classList.toggle("con-texto", Boolean(et));
    if (texto.textContent !== et) texto.textContent = et;
    mover();
  }, { passive: true });

  // al salir de la ventana o entrar a un iframe (Google, Stripe) se esconde
  document.addEventListener("mouseout", function (e) {
    if (!e.relatedTarget) { raiz.classList.add("oculto"); punto.classList.add("oculto"); }
  });
  document.addEventListener("mousedown", function (e) {
    raiz.classList.add("aprieta");
    var o = document.createElement("div");
    o.className = "nlc-onda";
    o.style.setProperty("--x", e.clientX + "px");
    o.style.setProperty("--y", e.clientY + "px");
    document.body.appendChild(o);
    setTimeout(function () { o.remove(); }, 650);
  });
  document.addEventListener("mouseup", function () { raiz.classList.remove("aprieta"); });
  window.addEventListener("blur", function () { raiz.classList.remove("aprieta"); });
})();
