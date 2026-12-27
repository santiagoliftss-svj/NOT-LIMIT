/* NO LIMIT · oferta.js: la oferta relámpago. El dueño la prende en su panel; aquí se pregunta al servidor si hay una, sale la
   ventana blanca con el collar puesto (cadena.js), se queda una pastilla con la cuenta y la página baja los precios (nl:oferta).
   El tiempo es el del servidor: cuando se acaba, se acaba para todos.                                                          */
(function () {
  "use strict";
  var S = window.NLSecc, SERVIDOR = "https://no-limit.santiago-liftss.workers.dev"; if (!S || !window.fetch) return;
  var $ = S.$, $$ = S.$$, lim = S.lim, quieto = S.quieto, html = document.documentElement;
  var O = null, desfase = 0, ventana = null, pastilla = null, reloj = 0, espera = 0, desde = performance.now();
  function menos(p) { return "\u2212" + p + "%"; }
  function queda(o) { return Math.max(0, o.fin - (Date.now() + desfase)); }
  function cuenta(ms) { var t = Math.ceil(ms / 1000), m = Math.floor(t / 60), s = t % 60; return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s; }
  function avisa() { document.dispatchEvent(new CustomEvent("nl:oferta", { detail: O })); }
  function el(tag, clase, texto) { var n = document.createElement(tag); if (clase) n.className = clase; if (texto) n.textContent = texto; return n; }

  /* ------------------------------------------------------------ el reloj: cada número que cambia cae en su lugar */
  function Reloj(clase) {
    var n = el("span", clase), d = [], ya = ""; n.setAttribute("role", "timer"); for (var i = 0; i < 5; i++) { var s = el(i === 2 ? "i" : "span", "", i === 2 ? ":" : "0"); s.setAttribute("aria-hidden", "true"); d.push(s); n.appendChild(s); }
    return { n: n, pon: function (ms) { var t = cuenta(ms); if (t === ya) return; for (var i = 0; i < 5; i++) if (t[i] !== (ya[i] || "")) { d[i].textContent = t[i]; if (ya && !quieto && i !== 2 && d[i].animate) d[i].animate([{ transform: "translateY(-46%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.23,1,.32,1)" }); } ya = t; n.setAttribute("aria-label", "Se acaba en " + t); } };
  }
  function pulso() {
    if (!O) return; var ms = queda(O); if (ms <= 0) { termina(); return; }
    if (pastilla) pastilla.reloj.pon(ms); $$(".js-of-reloj").forEach(function (n) { var t = cuenta(ms); if (n.textContent !== t) n.textContent = t; });
  }

  /* ------------------------------------------------------------ la pastilla: se queda abajo mientras dura */
  function ponPastilla() {
    if (pastilla || !O) return; var b = el("button", "of-pill"), r = Reloj("of-pr"), i = el("img"); b.type = "button"; i.src = "assets/marca-rosa-ch.webp"; i.alt = ""; i.width = 300; i.height = 126; b.appendChild(i); b.appendChild(el("b", "", menos(O.pct))); b.appendChild(r.n);
    b.setAttribute("aria-label", "Oferta de " + menos(O.pct) + ", ver"); b.addEventListener("click", function () { abre(O, false); }); document.body.appendChild(b); pastilla = { n: b, reloj: r }; pulso();
  }
  function quitaPastilla() { if (!pastilla) return; var n = pastilla.n; pastilla = null; n.classList.add("va"); setTimeout(function () { n.remove(); }, 260); }

  /* ------------------------------------------------------------ la ventana */
  function abre(o, demo) {
    if (ventana) return; var fuera = false, corre = false, raf = 0, M = null, regresa = document.activeElement, finDemo = demo ? { fin: Date.now() + desfase + (o.minutos || 10) * 60000 } : o;
    var caja = el("div", "of"), velo = el("div", "of-velo"), v = el("div", "of-v"), hueco = el("div", "of-hueco"), h = el("h2", "", menos(o.pct)), r = Reloj("of-r"), si = el("button", "of-si", "Ver precios con descuento"), no = el("button", "of-no", "Ahora no"), x = el("button", "of-x"), cv = null;
    v.tabIndex = -1; h.style.setProperty("--n", menos(o.pct).length); caja.setAttribute("role", "dialog"); caja.setAttribute("aria-modal", "true"); caja.setAttribute("aria-label", "Oferta de " + menos(o.pct) + " por tiempo limitado"); x.setAttribute("aria-label", "Cerrar"); x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'; [si, no, x].forEach(function (b) { b.type = "button"; });
    v.appendChild(hueco); v.appendChild(h); v.appendChild(el("p", "of-que", "en tu plan. Se acaba en")); v.appendChild(r.n); v.appendChild(si); v.appendChild(no); v.appendChild(el("p", "of-nota", "Vale en Básico, Pro, EXCLUSIVE y Premium. Se descuenta solo al pagar y aplica en ese pago.")); v.appendChild(x); if (demo) v.appendChild(el("p", "of-demo", "Vista previa"));
    caja.appendChild(velo); caja.appendChild(v); document.body.appendChild(caja); r.pon(queda(finDemo)); html.classList.add("con-pago");
    var tic = setInterval(function () { var ms = queda(finDemo); r.pon(ms); if (ms <= 0) acaba(); }, 200);
    function acaba() { clearInterval(tic); if (fuera) return; caja.classList.add("acabo"); h.textContent = "Se acabó."; $(".of-que", v).textContent = "La oferta terminó. Los precios ya son los normales."; setTimeout(function () { cierra(); }, 2200); }
    function cierra(luego) {
      if (fuera) return; fuera = true; clearInterval(tic); removeEventListener("keydown", tecla, true); removeEventListener("resize", mide); caja.classList.add("va"); vel = 0; T1 = 0; if (!corre) setTimeout(limpia, quieto ? 160 : 260);
      alSalir = luego || null; ventana = null;
    }
    var alSalir = null; function limpia() { if (!caja.parentNode) return; cancelAnimationFrame(raf); if (M) M.cerrar(); caja.remove(); html.classList.remove("con-pago"); document.dispatchEvent(new CustomEvent("nl:panel-fuera")); if (alSalir) alSalir(); else if (regresa && regresa.focus) try { regresa.focus({ preventScroll: true }); } catch (e) {} if (!demo) ponPastilla(); }
    function tecla(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cierra(); }
      if (e.key === "Tab") { var l = [x, si, no], i = l.indexOf(document.activeElement); e.preventDefault(); l[i < 0 ? (e.shiftKey ? 2 : 1) : (i + (e.shiftKey ? 2 : 1)) % 3].focus(); }
    }
    addEventListener("keydown", tecla, true); caja.addEventListener("wheel", function (e) { e.preventDefault(); }, { passive: false }); caja.addEventListener("touchmove", function (e) { e.preventDefault(); }, { passive: false });
    x.addEventListener("click", function () { cierra(); }); no.addEventListener("click", function () { cierra(); }); velo.addEventListener("click", function () { cierra(); });
    si.addEventListener("click", function () { cierra(demo ? null : function () { var p = $("#planes"); if (p) scrollTo({ top: S.arriba(p) - Math.max(90, innerHeight * .16), behavior: quieto ? "auto" : "smooth" }); }); });
    ventana = { cierra: cierra, acaba: acaba };

    /* --- cómo se mueve: cae de arriba con el collar puesto, rebota y se queda flotando; al cerrar, un jalón para arriba */
    var W, H, y = 0, vel = 0, gz = -.17, vgz = 0, gx = .55, vgx = 0, mx = 0, my = 0, tx = 0, ty = 0, ult = 0, T = 0, T1 = 0, pw = 0, ph = 0;
    function mide() { W = innerWidth; H = innerHeight; pw = v.offsetWidth; ph = v.offsetHeight; if (!M) return; var cae = lim(H * .125, 62, 118), dw = Math.min(pw * .43, H * .27), b = v.getBoundingClientRect(); M.medir(W, H, Math.min(devicePixelRatio || 1, W < 900 ? 2 : 1.6), W / 2, H / 2, pw, ph, parseFloat(getComputedStyle(v).borderTopLeftRadius) || 34, cae, dw); }
    function pose(dt) {
      var ay = 0, agz = -gz * 58 - vgz * 6.4 + tx * 2.2, n; if (fuera) { T1 += dt; ay = -H * 11.5; vgz += dt * 1.1; } else ay = -y * 92 - vel * 12.2;
      vel += ay * dt; y += vel * dt; vgz += agz * dt; gz += vgz * dt; vgx += (-gx * 60 - vgx * 9) * dt; gx += vgx * dt; tx += (mx - tx) * Math.min(1, dt * 5); ty += (my - ty) * Math.min(1, dt * 5);
      n = window.NLCadena; var fl = fuera ? 0 : Math.sin(T * 1.1) * 4 * lim(T - 1.2, 0, 1), m = n.mult(n.mult(n.rz(gz), n.rx(gx - ty * .10)), n.ry(tx * .15)); m = m.slice(); m[13] = y + fl; return { m: m, ay: ay };
    }
    function cuadro(ms) {
      var dt = Math.min(.034, ult ? (ms - ult) / 1000 : .016); ult = ms; T += dt; var a = 0, p, k = 3; while (k--) { p = pose(dt / 3); a += p.ay / 3; }
      v.style.transform = "matrix3d(" + p.m.map(function (q) { return q.toFixed(5); }).join(",") + ")"; if (M) M.cuadro(dt, p.m, [0, a], gz, [lim(tx * 1.6 + Math.sin(T * .8) * .5, -1.4, 1.4), -ty], false);
      if (fuera && y < -H * 1.05 - ph * .1) { limpia(); return; } raf = requestAnimationFrame(cuadro);
    }
    function entra(con3d) {
      if (fuera) return;
      if (con3d) { cv = el("canvas", "of-cv"); cv.setAttribute("aria-hidden", "true"); caja.appendChild(cv); try { M = new NLCadena.Colgada(cv); } catch (e) { M = null; if (window.console) console.error(e); } if (M && !M.ok) M = null; if (!M) { cv.remove(); cv = null; } else cv.addEventListener("webglcontextlost", function () { M = null; cv.remove(); caja.classList.add("plana"); }); }
      if (!M) { caja.classList.add("plana", "puesta"); v.focus({ preventScroll: true }); return; }
      mide(); addEventListener("resize", mide); y = -H * .5 - ph * .62; corre = true; if (S.fino) caja.addEventListener("pointermove", function (e) { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; });
      cuadro(performance.now()); caja.classList.add("puesta"); v.focus({ preventScroll: true });
    }
    if (window.NLOferta && NLOferta.prueba) NLOferta.prueba({ cuadro: cuadro, M: function () { return M; } });
    if (quieto) entra(false); else S.cadena().then(function () { entra(true); }, function () { entra(false); });
  }

  /* ------------------------------------------------------------ cuándo sale: una vez por oferta y sin interrumpir */
  function libre() {
    if (document.hidden || performance.now() - desde < 1500 || ventana) return false; if (html.classList.contains("intro-on") || html.classList.contains("con-panel") || html.classList.contains("con-pago") || document.body.classList.contains("pago-abierto")) return false;
    var a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false;
    return !["#pago", "#listo", "#cuenta", ".legal", ".nx-tour", ".nx-sop", ".nx-visor", ".estreno", ".mancha"].some(function (q) { return $$(q).some(function (n) { return !n.hidden && getComputedStyle(n).display !== "none" && getComputedStyle(n).visibility !== "hidden" && n.getClientRects().length; }); });
  }
  function yaLaVio(id) { try { return sessionStorage.getItem("nl_oferta") === String(id); } catch (e) { return false; } }
  function intenta() {
    clearTimeout(espera); if (!O) return; if (yaLaVio(O.id)) { ponPastilla(); return; }
    if (!libre()) { espera = setTimeout(intenta, 700); return; } if (queda(O) < 8000) { ponPastilla(); return; }
    try { sessionStorage.setItem("nl_oferta", String(O.id)); } catch (e) {} abre(O, false);
  }
  function termina() { if (!O) return; O = null; clearInterval(reloj); clearTimeout(espera); quitaPastilla(); if (ventana) ventana.acaba(); avisa(); }
  function pon(o) {
    if (!o || queda(o) <= 0) { termina(); return; } if (O && O.id === o.id && O.fin === o.fin) return;
    var otra = !O || O.id !== o.id; O = o; clearInterval(reloj); reloj = setInterval(pulso, 250); if (otra) quitaPastilla(); avisa(); pulso(); intenta();
  }
  async function pregunta() { try { var a = Date.now(), r = await fetch(SERVIDOR + "/oferta", { cache: "no-store" }), j = await r.json(); if (!j || !j.ok) return; desfase = j.ahora - (a + Date.now()) / 2; pon(j.oferta); } catch (e) {} }

  window.NLOferta = { termina: termina, pregunta: pregunta, demo: function (pct, minutos) { abre({ pct: pct || 9.45, minutos: minutos || 10 }, true); }, estado: function () { return O; } };
  setTimeout(pregunta, 900); setInterval(function () { if (!document.hidden) pregunta(); }, 20000); document.addEventListener("visibilitychange", function () { if (!document.hidden) pregunta(); });
  if (/[?&]ver=oferta\b/.test(location.search)) addEventListener("load", function () { setTimeout(function () { NLOferta.demo(); }, 900); });        // para verla sin prenderla
})();
