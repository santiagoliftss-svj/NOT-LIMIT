/* NO LIMIT · escena.js
   Dirige la portada: el logo que escurre sobre el charco, se hunde al bajar, la laptop sale del líquido, se abre y corre la
   película de "Cómo funciona"; al final la persona la usa. También la intro (mantén el clic 1 segundo) y los bordes que gotean.
   Todo depende del scroll nativo: nada lo secuestra, y de regreso se ve igual que de ida. */
(function () {
  "use strict";
  var html = document.documentElement, body = document.body;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function lim(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function tr(p, a, b) { return lim((p - a) / (b - a), 0, 1); }
  function mez(a, b, t) { return a + (b - a) * t; }
  function sal(t) { return 1 - Math.pow(1 - t, 3); }
  function va(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function sv(t) { return t * t * (3 - 2 * t); }
  var reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fino = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var liquido = !!(window.NLGota && NLGota.hay() && !reducido);
  var esMac = html.classList.contains("es-mac");

  var esc = $("#inicio"), fija = $("#escFija"); if (!esc || !fija) return;
  var corteLogo = $("#corteLogo"), corteLap = $("#corteLap"), logoE = $("#logoEscena"), logo3 = $("#logo3d"), logoImg = $("#logoImg"), texto = $("#escTexto"), baja = $("#escBaja");
  var turno = $("#escTurno"), misC = $("#escMisiones"), pasos = $$(".esc-paso"), avance = $("#escAvance"), avances = $$("#escAvance i");

  /* ------------------------------------------------------------ la laptop */
  var mis = $$(".mision", misC), btnSolo = $("#lapSolo"), txtTurno = $("#lapTexto"), DICE = ["Abre NO LIMIT", "Elige tu IA", "Toca INYECTAR", fino ? "Mantén el clic 1 segundo en la pregunta" : "Mantén el dedo 1 segundo en la pregunta"];
  var lap = NLLap(corteLap, {
    mac: esMac,
    mision: function (m) { pintaMis(m); if (m[3] && !lap.fiesta) { lap.fiesta = true; if (E && !L.movil) for (var i = 0; i < 12; i++) (function (i) { setTimeout(function () { var s = i % 2 ? 1 : -1; E.soltar(L.lx + s * (L.lw2 * .5 + 30 + Math.random() * Math.max(20, L.W / 2 - L.lw2 * .5 - 70)), -20 - Math.random() * 60, 7 + Math.random() * 8, 200); }, i * 80); })(i); } },
    guia: function (m) { pintaMis(m); }
  });
  function pintaMis(m) {
    var va1 = m.indexOf(0);
    mis.forEach(function (n, i) { n.classList.toggle("hecha", !!m[i]); n.classList.toggle("va", i === va1); });
    var todo = va1 < 0;
    txtTurno.textContent = todo ? "Así se siente. Sigue jugando: hay 8 preguntas." : DICE[va1] + ".";
    btnSolo.textContent = todo ? "Otra pregunta" : "Hazlo por mí";
  }
  btnSolo.addEventListener("click", function () { lap.solo(); });
  $$("#soCambio button").forEach(function (b) {
    b.addEventListener("click", function () { $$("#soCambio button").forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); }); lap.sistema(b.getAttribute("data-so")); pintaMis(lap.misiones()); });
    b.setAttribute("aria-pressed", b.getAttribute("data-so") === lap.sis() ? "true" : "false");
  });

  /* ------------------------------------------------------------ medidas */
  var L = {}, E = null, M = { W: 1, H: 1, logo: [0, 0, 1, 1], horizonte: 0, contacto: 0, alto: 1 };
  function acomodar() {
    var W = fija.clientWidth, H = liquido ? fija.clientHeight : innerHeight, movil = W < 900;
    var G = lap.medir(movil);
    var top = movil ? 74 : 82, aire = movil ? 24 : 36, th = texto.offsetHeight, gap = lim(H * (movil ? .085 : .105), 44, 118);
    var lw = movil ? Math.min(W * .96, 520) : Math.min(W * .62, 900), pie = movil ? 44 : 50, libre = H - top - pie;
    lw = Math.min(lw, (libre - th - gap - aire) / .4229); lw = Math.max(lw, movil ? 230 : 300);
    var lh = lw * .4229, total = lh + gap + aire + th, y0 = top + Math.max(0, (libre - total) * .42);
    L = { W: W, H: H, movil: movil, G: G, lw: lw, lh: lh, lx0: (W - lw) / 2, ly0: y0, c0: y0 + lh + gap, ty: y0 + lh + gap + aire, total: esc.offsetHeight - H };
    // laptop: en los pasos (con texto a un lado) y en grande
    var tit = movil ? 116 : (H < 820 ? 84 : 118), pieM = movil ? 78 : 66, deck = movil ? 26 : 46;
    L.c1 = H - (movil ? 60 : Math.max(58, H * .085));
    var cont = Math.min(W - 88, 1560), izq = (W - cont) / 2, anT = Math.min(380, W * .26);
    var kP = movil ? Math.min((H - 74 - 128 - 96) / G.LH, (W - 26) / G.LW) : Math.min((H - 190) / G.LH, (cont - anT - 34) / (G.LW * 1.155), 1.02);
    var kL = Math.min((H - 70 - tit - pieM - deck) / G.LH, (W - (movil ? 20 : 120)) / G.LW, 1.12);
    L.pasoK = kP; L.pasoX = movil ? W / 2 : izq + cont - G.LW * kP * 1.155 / 2; L.pasoY = movil ? H - 74 - 0 : H * .5 + G.LH * kP * .5 - 12;
    if (movil) L.pasoY = Math.min(H - 66, 74 + 132 + G.LH * kP);
    L.libK = kL; L.libX = W / 2; L.libY = 70 + tit + G.LH * kL;
    logoE.style.setProperty("--lw", lw.toFixed(1) + "px"); logoE.style.setProperty("--lx0", L.lx0.toFixed(1) + "px"); logoE.style.setProperty("--ly0", y0.toFixed(1) + "px");
    texto.style.setProperty("--ty", L.ty.toFixed(1) + "px");
    $("#como").style.top = Math.round(L.total * T.pasos0 + 4) + "px"; $("#demo").style.top = Math.round(L.total * .955) + "px";
    if (liquido) lap.lienzo(W, H, NLGota.calidad < .8 ? .75 : 1); else {
      var k = Math.min((W - (movil ? 20 : 120)) / G.LW, movil ? 1 : .92); corteLap.style.setProperty("--lap-alto", Math.round(G.LH * k + 70) + "px");
      lap.lienzo(W, Math.round(G.LH * k + 90)); lap.colocar({ x: W / 2, y: G.LH * k + 6, k: k, tapa: 1, ojo: movil ? 300 : 420, luz: 1 }); lap.libre();
    }
  }
  /* la línea del tiempo, de 0 a 1 en todo el escenario */
  var T = { hunde: [0, .125], agua: [.07, .17], sale: [.115, .225], abre: [.205, .30], prende: [.285, .325], pasos0: .345, pasos1: .845, libre: [.85, .915] };

  /* ------------------------------------------------------------ el líquido */
  var mouse = { x: 0, y: 0, on: false }, giro = { x: 0, y: 0, rx: 0, ry: 0 }, u0 = 0, uAnt = 0, ultimaOnda = 0, goteoLap = 0, intro = { activa: false, logo: 1 };
  if (liquido) {
    E = new NLGota.Escenario($("#gotaHero"), { imagen: logoImg, medidas: function () { return M; }, alCaer: function (x, y, r) { if (intro.alCaer) intro.alCaer(x, y, r); } });
    if (!E.cuadro) liquido = false;
  }
  html.classList.toggle("quieto", !liquido);

  function cuadroEscena(dt, t) {
    var r = esc.getBoundingClientRect(), H = L.H, W = L.W, u = lim(-r.top / Math.max(1, L.total), 0, 1.2);
    var visible = r.bottom > -40; if (!visible) { html.classList.remove("en-escena"); return false; }
    // el scroll llega suavizado (la rueda da brincos); con el dedo casi directo
    u0 += (u - u0) * Math.min(1, dt * (fino ? 11 : 20)); if (Math.abs(u - u0) < .00004) u0 = u;
    var p = lim(u0, 0, 1), vel = (p - uAnt) / Math.max(dt, .001); uAnt = p;

    /* logo que se hunde */
    var hu = tr(p, T.hunde[0], T.hunde[1]), ag = sv(tr(p, T.agua[0], T.agua[1])), con = mez(L.c0, L.c1, ag);
    var dy = (con - L.ly0 + 12) * Math.pow(hu, 1.55), esL = 1 - .05 * hu;
    logoE.style.transform = "translate3d(0," + dy.toFixed(1) + "px,0) scale(" + esL.toFixed(4) + ")";
    corteLogo.style.height = (con + 1).toFixed(1) + "px";
    var verLogo = hu < 1; corteLogo.style.visibility = verLogo ? "visible" : "hidden";
    if (fino && verLogo) {
      giro.rx += ((mouse.on ? -lim((mouse.y - (L.ly0 + L.lh / 2)) / (H * .5), -1, 1) * 7 : 0) - giro.rx) * Math.min(1, dt * 5);
      giro.ry += ((mouse.on ? lim((mouse.x - W / 2) / (W * .5), -1, 1) * 9 : 0) - giro.ry) * Math.min(1, dt * 5);
      logo3.style.transform = "rotateX(" + giro.rx.toFixed(2) + "deg) rotateY(" + giro.ry.toFixed(2) + "deg)";
      logo3.style.setProperty("--lx", lim((mouse.x - L.lx0) / L.lw * 100, -20, 120).toFixed(1) + "%"); logo3.style.setProperty("--ly", lim((mouse.y - L.ly0 - dy) / L.lh * 100, -20, 120).toFixed(1) + "%");
      E.luz(lim((mouse.x - W / 2) / (W * .5), -1, 1), -lim((mouse.y - H * .4) / (H * .5), -1, 1));
    }
    /* textos de la portada */
    var tx = tr(p, .006, .062); texto.style.opacity = (1 - tx).toFixed(3); texto.style.transform = "translate3d(0," + (-26 * tx).toFixed(1) + "px,0)"; texto.style.visibility = tx < 1 ? "visible" : "hidden";
    baja.style.opacity = (1 - tr(p, 0, .02)).toFixed(2);

    /* laptop */
    var sa = tr(p, T.sale[0], T.sale[1]), ab = va(tr(p, T.abre[0], T.abre[1])), en = tr(p, T.prende[0], T.prende[1]), li = va(tr(p, T.libre[0], T.libre[1])), G = L.G;
    var pr = lim((p - T.pasos0) / (T.pasos1 - T.pasos0), 0, 1) * 4, entra = va(tr(p, .275, .345));
    var kI = L.pasoK * (L.movil ? .80 : .86), k = mez(mez(kI, L.pasoK, entra), L.libK, li), x = mez(mez(W / 2, L.pasoX, entra), L.libX, li);
    var yFin = mez(L.pasoY, L.libY, li), yMed = H * (L.movil ? .56 : .60), yIni = L.c1 + 70 + 250 * k;
    var y = sa < 1 ? mez(yIni, yMed, sal(sa)) : mez(yMed, yFin, va(tr(p, .21, .33)));
    var ojo = mez(mez(760, 560, ab), L.movil ? 330 : 430, entra);
    // sale parada, con la tapa y el logo de frente; ya afuera se acuesta y se abre
    var flota = Math.sin(t * .9) * 3 * (1 - li) * sa, acu = va(tr(p, T.abre[0] - .03, T.abre[1] - .02));
    var rx = mez(mez(-66, -8, acu), -4, entra) * (1 - li), ry = mez(mez(mez(-16, -4, sal(sa)), -7, acu), L.movil ? 0 : 5, entra) * (1 - li) * (L.movil ? .6 : 1), zc = (1 - acu) * G.LH * .5; if (Math.abs(rx) < .02) rx = 0; if (Math.abs(ry) < .02) ry = 0;
    lap.colocar({ x: x, y: y + flota, k: k, tapa: mez(.012, 1, ab), ojo: ojo, rx: rx, ry: ry, zc: zc, ver: sa > 0, luz: en * ab, espejo: sa >= .96 && !L.movil ? con : 0, lx: fino && mouse.on ? lim((mouse.x - W / 2) / (W * .5), -1, 1) * (1 - .6 * li) : 0 });
    L.lx = x; L.lw2 = G.LW * k; L.ly = y;
    corteLap.style.height = sa < .96 ? (con + 1).toFixed(1) + "px" : "100%"; corteLap.style.overflow = sa < .96 ? "hidden" : "visible";
    var lib = p > .885; fija.classList.toggle("libre", lib); html.classList.toggle("en-escena", p > .3 && p < 1);
    if (lib) lap.libre(); else if (p > T.abre[0]) lap.cine(pr, en);
    pasos.forEach(function (n, i) {
      var q = pr - i, o = (i === 0 ? tr(p, .315, .345) : tr(q, -.01, .08)) * (i === 3 ? 1 - tr(p, T.pasos1 - .004, T.libre[0] + .02) : 1 - tr(q, .94, 1.0)), d = i === 3 && q > .9 ? 0 : q < .5 ? (1 - sal(tr(q, -.01, .13))) * 26 : -tr(q, .93, 1.0) * 22;
      if (i === 0 && q < .5) d = (1 - tr(p, .315, .35)) * 26;
      n.style.opacity = o.toFixed(3); n.style.transform = (L.movil ? "" : "translateY(-50%) ") + "translateY(" + d.toFixed(1) + "px)"; n.style.visibility = o > .01 ? "visible" : "hidden";
    });
    avance.style.opacity = (tr(p, .325, .35) * (1 - tr(p, T.pasos1, T.pasos1 + .02))).toFixed(2); avances.forEach(function (n, i) { n.style.setProperty("--p", lim(pr - i, 0, 1).toFixed(3)); });
    var tu = tr(p, .888, .93); turno.style.opacity = misC.style.opacity = tu.toFixed(3); turno.style.transform = "translateY(" + ((1 - sal(tu)) * 16).toFixed(1) + "px)"; misC.style.transform = "translateY(" + ((1 - sal(tu)) * 16).toFixed(1) + "px)"; turno.style.visibility = misC.style.visibility = tu > 0 ? "visible" : "hidden";

    /* charco */
    var alt = H - con + (L.movil ? 34 : 50);
    M.W = W; M.H = H; M.contacto = con; M.horizonte = con - (L.movil ? 34 : 50); M.alto = alt; M.centro = mez(W / 2, x, sa);
    M.logo[0] = L.lx0 + L.lw * (1 - esL) / 2; M.logo[1] = L.ly0 + dy + L.lh * (1 - esL) / 2; M.logo[2] = L.lw * esL; M.logo[3] = L.lh * esL;
    M.logoA = verLogo ? intro.logo : 0; M.kappa = mez(L.movil ? 2.1 : 1.75, 1.35, hu); M.fundir = 1; M.reflejo = mez(L.movil ? .24 : .36, 1, tx);
    M.pantalla = ab > .3 ? [x, y - G.LH * k * .5, G.LW * k * .5, G.LH * k * .5, en * ab * .9] : null;
    E.pausa = intro.activa ? intro.pausa : hu > .02;
    if (hu > .1 && hu < 1 && Math.abs(vel) > .004 && t - ultimaOnda > .10) { ultimaOnda = t; E.onda(L.lx0 + L.lw * (.08 + .84 * Math.random()), con + 2, .34); }
    if (sa > .02 && sa < .9 && Math.abs(vel) > .004 && t - ultimaOnda > .12) { ultimaOnda = t; E.onda(x + (Math.random() - .5) * L.lw2 * 1.1, con + 2, .42); }
    if (sa > .78 && ab < .4 && t - goteoLap > .22) { goteoLap = t; E.colgar(x + (Math.random() - .5) * L.lw2 * 1.02, y + (L.movil ? 52 : 118) * k * 1.4 * (1 - ab * .5), 5 + Math.random() * 6, .34); }
    E.dedo(mouse.x, mouse.y, mouse.on && mouse.y > M.horizonte ? 1 : 0);
    E.cuadro(dt);
    return true;
  }

  /* ------------------------------------------------------------ bordes que gotean entre secciones */
  var techos = [];
  if (liquido) $$("canvas.techo").forEach(function (c, i) {
    var tinta = c.getAttribute("data-techo") === "tinta", fondo = tinta ? [0, 0, 0] : [.953, .953, .965];
    var k = { c: c, t: null }; k.op = { tinta: tinta, fondo: fondo, base: 24, semilla: i * 3.7 + 1.4, progreso: function () { var r = k.c.getBoundingClientRect(); return 1.12 - r.top / innerHeight; } }; techos.push(k);
  });
  function cuadroTechos(dt) {
    techos.forEach(function (k) {
      var r = k.c.getBoundingClientRect(), H = innerHeight;
      if (k.t && k.t.cerrar && (r.bottom < -H * 1.5 || r.top > H * 2.5)) { k.t.cerrar(); var n = k.c.cloneNode(false); k.c.parentNode.replaceChild(n, k.c); k.c = n; k.t = null; return; }     // (el navegador solo aguanta unos cuantos WebGL a la vez)
      if (r.bottom < -60 || r.top > H + 60) return;
      if (!k.t) { k.t = new NLGota.Techo(k.c, k.op); if (!k.t.cuadro) { k.t = { cuadro: function () {} }; k.c.style.display = "none"; } }
      k.t.cuadro(dt);
    });
  }

  /* ------------------------------------------------------------ cierre: el logo otra vez sobre el charco */
  var fin = $("#final"), finC = $("#gotaFinal"), finL = $("#finalLogo"), EF = null, MF = { W: 1, H: 1, logo: [0, 0, 1, 1], horizonte: 0, contacto: 0, alto: 1 };
  function cuadroFinal(dt) {
    if (!finC || !liquido) return; var r = fin.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
    if (!EF) { EF = new NLGota.Escenario(finC, { imagen: logoImg, medidas: function () { return MF; } }); if (!EF.cuadro) { finC = null; return; } medirFinal(); }
    var l = finL.getBoundingClientRect(); MF.logo[0] = l.left - r.left; MF.logo[1] = l.top - r.top; MF.logo[2] = l.width; MF.logo[3] = l.height;
    if (mouse.on) { EF.luz(lim((mouse.x - innerWidth / 2) / (innerWidth * .5), -1, 1), 0); EF.dedo(mouse.x - r.left, mouse.y - r.top, mouse.y - r.top > MF.horizonte ? 1 : 0); }
    EF.cuadro(dt);
  }
  function medirFinal() {
    if (!EF) return; var r = fin.getBoundingClientRect(), l = finL.getBoundingClientRect(), g = lim(r.height * .10, 60, 110);
    MF.W = r.width; MF.H = r.height; MF.contacto = l.bottom - r.top + g; MF.horizonte = MF.contacto - 44; MF.alto = r.height - MF.horizonte; MF.kappa = 1.7; MF.reflejo = .28; EF.medir();
  }

  /* ------------------------------------------------------------ un solo reloj */
  var ult = 0, corre = false;
  function reloj(ms) {
    if (document.hidden || html.classList.contains("con-panel") || html.classList.contains("con-pago")) { corre = false; return; }      // (con el panel del dueño abierto no se dibuja lo de atrás)
    var dt = Math.min(.05, ult ? (ms - ult) / 1000 : .016), t = ms / 1000; ult = ms;
    if (liquido) { var vio = cuadroEscena(dt, t); cuadroTechos(dt); cuadroFinal(dt); if (vio) cuidar(dt); }
    requestAnimationFrame(reloj);
  }
  /* si la compu no alcanza a dibujar todo, se baja la resolución del líquido (nunca se traba la página) */
  var lento = 0, cuenta = 0;
  function cuidar(dt) {
    cuenta++; lento += dt; if (cuenta < 50) return; var m = lento / cuenta; cuenta = 0; lento = 0;
    if (m > .0265 && NLGota.calidad > .5) { NLGota.calidad = NLGota.calidad > .8 ? .72 : .5; E.medir(); lap.lienzo(L.W, L.H, NLGota.calidad); techos.forEach(function (k) { if (k.t && k.t.medir) k.t.medir(); }); medirFinal(); }
  }
  function arranca() { if (!corre) { corre = true; ult = 0; requestAnimationFrame(reloj); } }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) arranca(); });
  document.addEventListener("nl:panel-fuera", arranca);
  addEventListener("pointermove", function (e) { if (e.pointerType !== "mouse") return; mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; }, { passive: true });
  document.addEventListener("mouseleave", function () { mouse.on = false; });
  /* tocar el logo lo exprime; tocar el charco salpica */
  fija.addEventListener("click", function (e) {
    if (!E || e.target.closest("a, button, .lap-pantalla")) return; var y = e.clientY - fija.getBoundingClientRect().top;
    if (y > M.horizonte + 10 && uAnt < .1) E.salpicar(e.clientX, y, 9, 1.05); else if (y < M.contacto && uAnt < .06) E.exprimir(e.clientX, 3);
  });
  if (baja) baja.addEventListener("click", function () { scrollTo({ top: esc.offsetTop + L.total * (T.pasos0 + .02), behavior: "smooth" }); });

  var anchoAntes = 0, altoAntes = 0;
  function medirTodo() {
    // en el cel la barra del navegador cambia el alto a cada rato: solo se acomoda de nuevo si cambia el ancho o mucho el alto
    var w = innerWidth, h = innerHeight; if (w === anchoAntes && Math.abs(h - altoAntes) < 130 && L.W) return; anchoAntes = w; altoAntes = h;
    acomodar(); if (E) { M.W = L.W; M.H = L.H; E.medir(); } techos.forEach(function (k) { if (k.t && k.t.medir) k.t.medir(); }); medirFinal();
  }
  addEventListener("resize", medirTodo);
  M.W = fija.clientWidth; M.H = fija.clientHeight;
  medirTodo();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { anchoAntes = 0; medirTodo(); });
  if (E) { M.logo = [L.lx0, L.ly0, L.lw, L.lh]; M.contacto = L.c0; M.horizonte = L.c0 - 50; M.alto = L.H - L.c0 + 50; }
  u0 = uAnt = lim(-esc.getBoundingClientRect().top / Math.max(1, L.total), 0, 1);
  arranca();
  window.NLEscena = { L: function () { return L; }, E: function () { return E; }, lap: lap, T: T, medir: function () { anchoAntes = 0; medirTodo(); },
    /* para las fotos de prueba: pone el scroll en u (0 a 1) y corre s segundos de golpe */
    ir: function (u, s) { scrollTo({ top: esc.offsetTop + L.total * u, behavior: "instant" }); u0 = uAnt = u; for (var i = 0; i < (s || .5) * 60; i++) cuadroEscena(1 / 60, performance.now() / 1000 + i / 60); } };

  /* ================================================================ INTRO: una gota, el logo y la entrada con el gesto de la app */
  (function () {
    var caja = $("#intro"); if (!caja) return;
    var hold = $("#introHold"), aro = $("#introAro"), lleno = $("#introLleno"), saltar = $("#introSaltar"), abierta = false, saliendo = false, prog = 0, apreta = false, rafH = 0;
    var forzar = location.hash === "#intro" || /[?&]intro=1/.test(location.search), visto = false;
    try { visto = localStorage.getItem("nl_intro_v4") === "1"; } catch (e) {}
    var otro = location.hash && location.hash !== "#inicio" && location.hash !== "#intro";
    if (!forzar && (visto || otro || /[?&](pago|ver)=/.test(location.search))) return;

    function abrir() {
      abierta = true; intro.activa = true; caja.hidden = false; html.classList.add("intro-on"); scrollTo(0, 0);
      if (!liquido) { caja.classList.add("ver"); intro.logo = 1; return; }
      intro.logo = 0; intro.pausa = true; logoE.style.opacity = 0; E.limpiar();
      var W = L.W, r = L.movil ? 17 : 26, listo = false;
      setTimeout(function () { E.colgar(W / 2, -r * .4, r, .34); }, 220);
      intro.alCaer = function (x, y) {
        if (listo) return; listo = true; intro.alCaer = null;
        E.salpicar(x, y, r * .9, 1.5); E.onda(x, y, 1.2);
        // el logo sale del golpe
        var t0 = performance.now();
        (function paso(t) {
          var p = lim((t - t0) / 950, 0, 1), e = sal(p); intro.logo = e; logoE.style.opacity = Math.min(1, p * 1.7).toFixed(3);
          logo3.style.clipPath = p < 1 ? "circle(" + (e * 78).toFixed(1) + "% at 50% 100%)" : ""; logo3.style.filter = p < 1 ? "blur(" + ((1 - e) * 14).toFixed(1) + "px) brightness(" + (1 + (1 - e) * .8).toFixed(2) + ")" : "";
          if (p < 1) requestAnimationFrame(paso); else { intro.pausa = false; E.sembrar(); E.exprimir(W / 2, 5); }
        })(t0);
        setTimeout(function () { caja.classList.add("ver"); }, 520);
      };
      setTimeout(function () { if (!listo && intro.alCaer) intro.alCaer(W / 2, M.contacto); }, 2600);     // por si el cel va lento
    }
    function pinta() { aro.style.strokeDashoffset = (326.7 * (1 - prog)).toFixed(1); lleno.style.transform = "translateY(" + ((1 - prog) * 104).toFixed(1) + "%)"; hold.style.transform = "scale(" + (1 + .10 * prog).toFixed(3) + ")"; }
    function ciclo(t) {
      if (saliendo) return; var dt = Math.min(.05, (t - (ciclo.t || t)) / 1000); ciclo.t = t;
      prog = lim(prog + (apreta ? dt : -dt * 2.6), 0, 1); pinta();
      if (prog >= 1) { entrar(); return; }
      if (apreta || prog > 0) rafH = requestAnimationFrame(ciclo); else { rafH = 0; ciclo.t = 0; }
    }
    function presiona(e) { if (saliendo || (e.target.closest && e.target.closest("#introSaltar"))) return; if (e.cancelable) e.preventDefault(); apreta = true; caja.classList.add("apreta"); if (!rafH) { ciclo.t = 0; rafH = requestAnimationFrame(ciclo); } }
    function suelta() { apreta = false; caja.classList.remove("apreta"); }
    caja.addEventListener("pointerdown", presiona); addEventListener("pointerup", suelta); addEventListener("pointercancel", suelta); addEventListener("blur", suelta);
    caja.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    document.addEventListener("keydown", function (e) { if (!abierta || saliendo) return; if (e.key === "Enter" || e.key === " ") { if (document.activeElement === saltar) return; e.preventDefault(); entrar(); } else if (e.key === "Escape") terminar(); });
    saltar.addEventListener("click", function () { terminar(); });
    function terminar() {
      if (!abierta) return; abierta = false; saliendo = true; intro.activa = false; intro.pausa = false; intro.alCaer = null; intro.logo = 1; logoE.style.opacity = ""; logo3.style.clipPath = logo3.style.filter = "";
      try { localStorage.setItem("nl_intro_v4", "1"); } catch (e) {}
      if (location.hash === "#intro") history.replaceState(null, "", location.pathname + location.search);
      html.classList.remove("intro-on"); caja.classList.add("fuera"); setTimeout(function () { caja.hidden = true; }, 420);
      document.dispatchEvent(new CustomEvent("nl:entro"));
    }
    function entrar() {
      if (saliendo) return; saliendo = true; prog = 1; pinta(); if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) {}
      var c = $("#cortina"), K = liquido && c ? new NLGota.Cortina(c) : null;
      if (!K || !K.cuadro) { saliendo = false; terminar(); return; }
      c.style.display = "block"; var t0 = performance.now(), cambio = false;
      (function paso(t) {
        var s = (t - t0) / 1000, a = va(lim(s / 1.05, 0, 1)) * .55 + lim(s / 1.05, 0, 1) * .45, b = lim((s - .72) / 1.0, 0, 1); b = b * b * (3 - 2 * b);
        K.cuadro(a, b, s);
        if (!cambio && s > .84) { cambio = true; saliendo = false; terminar(); }
        if (s < 1.8) requestAnimationFrame(paso); else { K.cerrar(); c.remove(); if (E) E.exprimir(L.W / 2, 4); }
      })(t0);
    }
    abrir();
  })();
})();
