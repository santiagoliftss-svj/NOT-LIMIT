/* NO LIMIT · secciones.js — lo que se mueve en Funciones, Precio, Instalar y Contacto (la portada vive en escena.js). */
(function () {
  "use strict";
  var html = document.documentElement;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function lim(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function mez(a, b, t) { return a + (b - a) * t; }
  function sal(t) { return 1 - Math.pow(1 - t, 3); }
  var quieto = html.classList.contains("quieto") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fino = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var tareas = [], medidas = [];
  var S = window.NLSecc = { quieto: quieto, fino: fino, $: $, $$: $$, lim: lim, mez: mez, sal: sal, tarea: function (f) { tareas.push(f); }, mide: function (f) { medidas.push(f); f(); } };
  /* arriba de un elemento dentro de la página, sin contar sus transformaciones */
  function arriba(n) { var y = 0; while (n) { y += n.offsetTop; n = n.offsetParent; } return y; }
  S.arriba = arriba;
  /* cadena.js pesa y solo se usa al pagar: se baja cuando hace falta */
  var bajando = null; S.cadena = function () { if (window.NLCadena) return Promise.resolve(); return bajando || (bajando = new Promise(function (ok, no) { var n = document.createElement("script"); n.src = "cadena.js?v=9"; n.onload = function () { NLCadena.fotos().then(ok, ok); }; n.onerror = function () { bajando = null; no(new Error("cadena.js")); }; document.head.appendChild(n); })); };

  /* ------------------------------------------------------------ títulos que caen letra por letra */
  var verT = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("visto-t"); verT.unobserve(e.target); } }); }, { threshold: .3 });
  $$(".gotea").forEach(function (t) {
    var i = 0, lineas = t.innerHTML.split(/<br\s*\/?>/i); t.setAttribute("aria-label", t.textContent.replace(/\s+/g, " ").trim() && lineas.map(function (l) { return l.replace(/<[^>]+>/g, "").trim(); }).join(" "));
    t.innerHTML = lineas.map(function (l) {
      var c = /class="([^"]+)"/.exec(l), txt = l.replace(/<[^>]+>/g, "").trim();
      return '<span class="ln' + (c ? " " + c[1] : "") + '" aria-hidden="true">' + txt.split("").map(function (h) { return '<span class="ch" style="--i:' + (i++) + '">' + h + "</span>"; }).join("") + "</span>";
    }).join("");
    if (!t.hasAttribute("role")) t.setAttribute("role", "heading"), t.setAttribute("aria-level", t.tagName.slice(1));
    verT.observe(t);
  });
  /* la línea escondida: la alumbra el cursor; sin cursor le pasa la luz sola */
  $$(".escondido").forEach(function (n) {
    var x = -30, y = 50, xv = -30, yv = 50, dentro = false, r = null;
    if (quieto) return;
    if (fino) addEventListener("pointermove", function (e) { r = n.getBoundingClientRect(); dentro = e.clientY > r.top - 160 && e.clientY < r.bottom + 160; if (dentro) { xv = (e.clientX - r.left) / r.width * 100; yv = (e.clientY - r.top) / r.height * 100; } }, { passive: true });
    S.tarea(function (dt, t) {
      var q = n.getBoundingClientRect(); if (q.bottom < 0 || q.top > innerHeight) return;
      if (!dentro) { xv = -25 + ((t * 26) % 150); yv = 50; if (Math.abs(xv - x) > 60) x = xv; }
      x += (xv - x) * Math.min(1, dt * 7); y += (yv - y) * Math.min(1, dt * 7);
      n.style.setProperty("--lx", x.toFixed(1) + "%"); n.style.setProperty("--ly", y.toFixed(1) + "%");
    });
  });

  /* ------------------------------------------------------------ líquido adentro de una tarjeta (invierte los colores por donde sube) */
  S.liquido = function (t) { var l = document.createElement("div"); l.className = "liq"; l.setAttribute("aria-hidden", "true"); l.innerHTML = "<i></i>"; t.appendChild(l); return l; };
  /* la bola que sube: d es su tamaño; su orilla curva parece superficie. nivel 1 = tapa toda la tarjeta */
  S.llenar = function (t, nivel, ancho) {
    var w = t.offsetWidth, h = t.offsetHeight, d = Math.max(w * (ancho || 1.6), h * 1.35), R = d * .49, l = $(".liq", t), s = R - Math.sqrt(Math.max(0, R * R - w * w / 4));
    l.style.setProperty("--lq", d.toFixed(0) + "px"); l.style.setProperty("--sube", (-(h * nivel + (nivel >= 1 ? s + d * .03 : d * .035)) / d * 100).toFixed(2) + "%");
  };
  /* llenar y vaciar; la ola solo se anima mientras hay líquido */
  S.moja = function (n, on) { n.classList.toggle("mojada", on); clearTimeout(n._ola); if (on) n.classList.add("ola"); else n._ola = setTimeout(function () { n.classList.remove("ola"); }, 900); };

  /* ------------------------------------------------------------ tarjetas que se arman con el scroll, se inclinan con el cursor y (si toca) se llenan */
  function armar(sel, moja) {
    if (quieto) return;
    var T = $$(sel).map(function (n) { return { n: n, y: 0, h: 1, dir: 0, rx: 0, ry: 0, rxv: 0, ryv: 0, ult: "", m: moja(n), i: n.classList.contains("tarjeta") || moja(n) }; });
    T.forEach(function (c) {
      c.n.removeAttribute("data-revela"); c.n.classList.add("suelta"); if (c.m) S.liquido(c.n); if (!fino) return;
      if (c.m) { c.n.addEventListener("pointerenter", function () { S.moja(c.n, true); }); c.n.addEventListener("focus", function () { S.moja(c.n, true); }); c.n.addEventListener("blur", function () { S.moja(c.n, false); }); }
      if (c.i) c.n.addEventListener("pointermove", function (e) { var r = c.n.getBoundingClientRect(), k = Math.min(7, 2600 / r.width); c.ryv = ((e.clientX - r.left) / r.width - .5) * k; c.rxv = -((e.clientY - r.top) / r.height - .5) * k; });
      c.n.addEventListener("pointerleave", function () { if (c.m) S.moja(c.n, false); c.rxv = c.ryv = 0; });
    });
    S.mide(function () {
      T.forEach(function (c) { c.y = arriba(c.n); c.h = c.n.offsetHeight; var p = c.n.parentNode, cx = c.n.offsetLeft - (c.n.offsetParent === p ? 0 : p.offsetLeft) + c.n.offsetWidth / 2; c.dir = p.offsetWidth > c.n.offsetWidth * 1.1 ? lim((cx / p.offsetWidth - .5) * 2, -1, 1) : 0; if (c.m) S.llenar(c.n, 1, c.n.offsetWidth > 900 ? 1.25 : 1.6); });
    });
    S.tarea(function (dt) {
      var H = innerHeight, sy = scrollY, mejor = null, dist = H * .26;
      T.forEach(function (c) {
        var top = c.y - sy; if (top > H * 1.3 || top + c.h < -80) return;
        var p = lim((H * 1.04 - top) / (H * .52), 0, 1), e = 1 - Math.pow(1 - p, 2.6), q = 1 - e, s;
        c.rx += (c.rxv - c.rx) * Math.min(1, dt * 9); c.ry += (c.ryv - c.ry) * Math.min(1, dt * 9);
        s = q < .001 && Math.abs(c.rx) + Math.abs(c.ry) < .02 ? "none" : "perspective(1300px) translate3d(" + (c.dir * 90 * q).toFixed(1) + "px," + (170 * q).toFixed(1) + "px," + (-340 * q).toFixed(1) + "px) rotateX(" + (-46 * q + c.rx).toFixed(2) + "deg) rotateY(" + (-c.dir * 26 * q + c.ry).toFixed(2) + "deg)";
        if (s !== c.ult) { c.ult = s; c.n.style.transform = s; c.n.style.opacity = lim(e * 1.5, 0, 1).toFixed(3); }
        if (!fino && c.m) { var d = Math.abs(top + c.h / 2 - H * .47); if (d < dist) { dist = d; mejor = c; } }
      });
      if (!fino) T.forEach(function (c) { var on = c === mejor; if (c.m && on !== c.on) { c.on = on; S.moja(c.n, on); } });
    });
  }
  armar("#funciones .tarjeta", function () { return true; });

  /* ------------------------------------------------------------ el rodillo: 20 tipos de pregunta, cada uno se contesta en la hojita */
  (function () {
    var caja = $("#tipos"), lista = $("#rodLista"); if (!caja || quieto) return;
    var it = $$("li", lista), hoja = $("#hojaE"), pie = $("#hojaPie"), N = it.length, va = -1, y0 = 0, largo = 1, R = 300, ang = 17, pos = 0, giro = 0, movil = false;
    function T(x, y, s, z, w, mas) { return '<text x="' + x + '" y="' + y + '" font-size="' + (z || 17) + '" font-weight="' + (w || 560) + '" fill="#111"' + (mas || "") + ">" + s + "</text>"; }
    function P(s) { return T(36, 52, s, 21, 720, ' letter-spacing="-.4"'); }
    function op(y, s, ok, cuad) { var c = cuad ? '<rect x="52" y="' + (y + 13) + '" width="20" height="20" rx="6" ' : '<circle cx="62" cy="' + (y + 23) + '" r="10" ', d = ok === false ? "" : '<g class="r" style="--d:' + ok + '"><rect x="36" y="' + y + '" width="408" height="46" rx="13" fill="#111"/>' + (cuad ? '<rect x="52" y="' + (y + 13) + '" width="20" height="20" rx="6" fill="#fff"/><path d="M57 ' + (y + 23) + 'l4 4 7-8" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' : '<circle cx="62" cy="' + (y + 23) + '" r="10" fill="#fff"/><circle cx="62" cy="' + (y + 23) + '" r="4.6" fill="#111"/>') + '<text x="86" y="' + (y + 29) + '" font-size="17" font-weight="640" fill="#fff">' + s + "</text></g>"; return '<rect x="36" y="' + y + '" width="408" height="46" rx="13" fill="#fff" stroke="#d9d9df"/>' + c + 'fill="none" stroke="#a5a5ad" stroke-width="1.6"/>' + T(86, y + 29, s) + d; }
    function cajaT(x, y, w, s, d, t) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="42" rx="11" fill="#fff" stroke="#cfcfd6"/><rect class="r" style="--d:' + d + '" x="' + x + '" y="' + y + '" width="' + w + '" height="42" rx="11" fill="none" stroke="#111" stroke-width="2.4"/>' + '<g class="w" style="--d:' + d + ";--t:" + (t || .35) + 's">' + T(x + 14, y + 27, s, 18, 700) + "</g>"; }
    function plano(x, y, s, n) { var g = "", i; for (i = 0; i <= n * 2; i++) g += "M" + (x + i * s) + " " + y + "v" + s * n * 2 + "M" + x + " " + (y + i * s) + "h" + s * n * 2; return '<rect x="' + x + '" y="' + y + '" width="' + s * n * 2 + '" height="' + s * n * 2 + '" rx="6" fill="#fff"/><path d="' + g + '" stroke="#dcdce2" fill="none"/><path d="M' + (x + n * s) + " " + y + "v" + s * n * 2 + "M" + x + " " + (y + n * s) + "h" + s * n * 2 + '" stroke="#77777f" stroke-width="1.8" fill="none"/>'; }
    function pt(x, y, d) { return '<circle class="r" style="--d:' + d + '" cx="' + x + '" cy="' + y + '" r="7.5" fill="#111" stroke="#fff" stroke-width="2.5"/>'; }
    function lin(x1, y1, x2, y2, d, w, mas) { return '<path class="l" pathLength="1" style="--d:' + d + '" d="M' + x1 + " " + y1 + "L" + x2 + " " + y2 + '" stroke="#111" stroke-width="' + (w || 3.4) + '" fill="none" stroke-linecap="round"' + (mas || "") + "/>"; }
    function ficha(x, y, w, s, dx, dy, d) { return '<g class="m" style="--dx:' + dx + "px;--dy:" + dy + "px;--d:" + d + '"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="40" rx="12" fill="#111"/><text x="' + (x + w / 2) + '" y="' + (y + 26) + '" text-anchor="middle" font-size="17" font-weight="680" fill="#fff">' + s + "</text></g>"; }
    /* [dónde se pone el puntero, dibujo] */
    var EJ = [
      [[300, 166], function () { return P("¿Cuál es el planeta más grande?") + op(80, "Marte", false) + op(138, "Júpiter", 0) + op(196, "Venus", false) + op(254, "Tierra", false); }],
      [[250, 50], function () { return P("Selecciona todos los números primos.") + op(74, "2", 0, 1) + op(127, "9", false, 1) + op(180, "7", .18, 1) + op(233, "11", .36, 1) + op(286, "15", false, 1).replace(/286/g, "286"); }],
      [[130, 240], function () { return P("El agua hierve a 100 °C") + T(36, 82, "a nivel del mar.", 21, 720) + '<rect x="36" y="150" width="198" height="120" rx="22" fill="#fff" stroke="#d9d9df"/><rect x="246" y="150" width="198" height="120" rx="22" fill="#fff" stroke="#d9d9df"/>' + T(76, 218, "Verdadero", 23, 700) + T(312, 218, "Falso", 23, 700) + '<g class="r"><rect x="36" y="150" width="198" height="120" rx="22" fill="#111"/><text x="76" y="218" font-size="23" font-weight="700" fill="#fff">Verdadero</text></g>'; }],
      [[236, 170], function () { return P("Completa el texto.") + T(36, 136, "La célula es la unidad", 20) + cajaT(256, 108, 118, "básica", 0) + T(36, 206, "de todos los seres", 20) + cajaT(222, 178, 100, "vivos", .4) + T(334, 206, "y se", 20) + T(36, 276, "divide por", 20) + cajaT(148, 248, 118, "mitosis", .8); }],
      [[166, 126], function () { return P("Elige la forma correcta.") + T(36, 134, "She", 22) + '<rect x="88" y="104" width="124" height="46" rx="12" fill="#fff" stroke="#cfcfd6"/><path d="M188 123l7 8 7-8" stroke="#77777f" stroke-width="2.4" fill="none" stroke-linecap="round"/>' + T(226, 134, "to school every day.", 22) + '<g class="f"><rect x="88" y="158" width="150" height="142" rx="14" fill="#fff" stroke="#d2d2d9"/>' + T(106, 190, "go", 18) + '<rect class="r" style="--d:.35" x="94" y="206" width="138" height="42" rx="10" fill="#111"/>' + T(106, 280, "going", 18) + '</g><text class="f" style="--d:.35" x="106" y="233" font-size="18" font-weight="700" fill="#fff">goes</text><text class="f" style="--d:.7" x="104" y="133" font-size="19" font-weight="720" fill="#111">goes</text>'; }],
      [[240, 46], function () { var a = ["México", "Perú", "Chile"], b = ["Santiago", "Ciudad de México", "Lima"]; return P("Une cada país con su capital.") + a.map(function (s, i) { return '<rect x="36" y="' + (88 + i * 78) + '" width="128" height="52" rx="14" fill="#fff" stroke="#d9d9df"/>' + T(56, 121 + i * 78, s, 18, 660); }).join("") + b.map(function (s, i) { return '<rect x="268" y="' + (88 + i * 78) + '" width="176" height="52" rx="14" fill="#fff" stroke="#d9d9df"/>' + T(286, 121 + i * 78, s, 18, 660); }).join("") + lin(164, 114, 268, 192, 0) + lin(164, 192, 268, 270, .22) + lin(164, 270, 268, 114, .44) + [[164, 114], [164, 192], [164, 270], [268, 114], [268, 192], [268, 270]].map(function (q) { return '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="5" fill="#111"/>'; }).join(""); }],
      [[330, 220], function () { var r = ["Porque al congelarse el agua se", "expande: ocupa más espacio con la", "misma masa, así que el hielo es", "menos denso y flota."]; return P("Explica por qué flota el hielo.") + '<rect x="36" y="80" width="408" height="220" rx="18" fill="#fff" stroke="#cfcfd6"/>' + r.map(function (s, i) { return '<g class="w" style="--d:' + i * .42 + ';--t:.42s">' + T(58, 122 + i * 34, s, 19.5) + "</g>"; }).join(""); }],
      [[300, 250], function () { return P("Un pantalón de $600 tiene 15 %") + T(36, 82, "de descuento. ¿Cuánto pagas?", 21, 720) + '<g class="f"><rect x="36" y="118" width="408" height="84" rx="18" fill="#111"/><text x="60" y="169" font-size="26" font-weight="640" fill="#fff">600 × 0.85 = 510</text><circle cx="406" cy="160" r="15" fill="#fff"/><path d="M399 160l5 5 9-10" fill="none" stroke="#111" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>' + T(36, 262, "Respuesta:", 20, 640) + cajaT(152, 234, 150, "$510", .7); }],
      [[330, 180], function () { function fr(x, a, b) { return T(x, 158, a, 40, 700, ' text-anchor="middle"') + '<path d="M' + (x - 24) + ' 176h48" stroke="#111" stroke-width="3.4" stroke-linecap="round"/>' + T(x, 216, b, 40, 700, ' text-anchor="middle"'); } return P("Resuelve y simplifica.") + fr(76, "3", "4") + T(118, 190, "+", 34, 640) + fr(180, "1", "8") + T(222, 190, "=", 34, 640) + '<rect x="266" y="106" width="72" height="60" rx="14" fill="#fff" stroke="#cfcfd6"/><path d="M262 176h80" stroke="#111" stroke-width="3.4" stroke-linecap="round"/><rect x="266" y="186" width="72" height="60" rx="14" fill="#fff" stroke="#cfcfd6"/><g class="r"><text x="302" y="151" text-anchor="middle" font-size="38" font-weight="760">7</text></g><g class="r" style="--d:.3"><text x="302" y="231" text-anchor="middle" font-size="38" font-weight="760">8</text></g>'; }],
      [[300, 50], function () { return P("Traza la recta y = 2x − 1") + plano(130, 78, 24, 5) + lin(178 + 24, 318, 178 + 144, 78, .32) + pt(250, 222, 0) + pt(298, 126, .16); }],
      [[320, 50], function () { return P("Grafica y &gt; x + 1") + plano(130, 78, 24, 5) + '<path class="f" style="--d:.75" d="M130 294L346 78H130Z" fill="#111" opacity=".16"/><path class="w" style="--t:.6s" d="M130 294L346 78" stroke="#111" stroke-width="3.6" stroke-dasharray="11 8" fill="none"/>' + pt(250, 174, 0).replace('fill="#111"', 'fill="#111"'); }],
      [[330, 50], function () { return P("Ubica A(−3, 2) y B(2, −3)") + plano(130, 78, 24, 5) + pt(178, 150, 0) + pt(298, 270, .25) + '<g class="f" style="--d:.1">' + T(188, 143, "A", 19, 780) + '</g><g class="f" style="--d:.35">' + T(308, 263, "B", 19, 780) + "</g>"; }],
      [[336, 170], function () { var v = [70, 118, 88, 186, 132], d = ["Lun", "Mar", "Mié", "Jue", "Vie"]; return P("¿Qué día se vendió más?") + v.map(function (h, i) { var x = 48 + i * 80; return '<rect x="' + x + '" y="' + (286 - h) + '" width="54" height="' + h + '" rx="9" fill="' + (i === 3 ? "#cfcfd6" : "#dcdce2") + '"/>' + (i === 3 ? '<rect class="r" x="' + x + '" y="' + (286 - h) + '" width="54" height="' + h + '" rx="9" fill="#111"/>' : "") + T(x + 27, 310, d[i], 16, i === 3 ? 740 : 540, ' text-anchor="middle"'); }).join(""); }],
      [[256, 196], function () { return P("Señala el núcleo de la célula.") + '<path d="M82 200C70 122 150 78 246 84s172 42 160 124-96 108-184 104S92 270 82 200Z" fill="#fff" stroke="#b9b9c1" stroke-width="4"/><ellipse cx="150" cy="160" rx="26" ry="14" fill="#e4e4e9" transform="rotate(-24 150 160)"/><ellipse cx="340" cy="250" rx="28" ry="14" fill="#e4e4e9" transform="rotate(18 340 250)"/><ellipse cx="166" cy="256" rx="24" ry="12" fill="#e4e4e9"/><circle cx="332" cy="150" r="13" fill="#ededf1"/><circle cx="250" cy="192" r="42" fill="#d6d6dd"/><circle cx="262" cy="200" r="15" fill="#b4b4bc"/><circle class="r" cx="250" cy="192" r="53" fill="none" stroke="#111" stroke-width="5"/>'; }],
      [[300, 50], function () { var o = [["1/4", 78], ["0.5", -78], ["1.2", 78], ["2", -78]]; return P("Ordena de menor a mayor.") + o.map(function (q, i) { return '<g class="m" style="--dy:' + (i % 2 ? -62 : 62) + "px;--d:" + (i > 1 ? .3 : 0) + '"><rect x="36" y="' + (78 + i * 62) + '" width="408" height="50" rx="14" fill="#fff" stroke="#d2d2d9"/>' + T(62, 110 + i * 62, q[0], 20, 720) + '<path d="M402 ' + (97 + i * 62) + "h20M402 " + (105 + i * 62) + 'h20" stroke="#a5a5ad" stroke-width="2.6" stroke-linecap="round"/></g>'; }).join(""); }],
      [[250, 50], function () { return P("Arrastra cada nombre a su parte.") + '<path d="M150 300C150 236 152 190 150 118" stroke="#55555c" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M150 176c34-46 74-46 92-40-6 30-44 60-92 40ZM150 148c-30-44-66-40-82-34 8 30 42 52 82 34Z" fill="#cfcfd6"/><path d="M150 286c-6 20-28 24-42 30M150 286c6 20 28 24 42 30M150 288v34" stroke="#8a8a92" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M36 270h408" stroke="#d2d2d9" stroke-width="2"/>' + [118, 190, 284].map(function (y) { return '<rect x="290" y="' + (y - 20) + '" width="130" height="40" rx="12" fill="none" stroke="#a5a5ad" stroke-width="1.8" stroke-dasharray="6 5"/>'; }).join("") + ficha(290, 98, 130, "Hoja", -150, 190, .3) + ficha(290, 170, 130, "Tallo", 0, 130, 0) + ficha(290, 264, 130, "Raíz", -230, 24, .6); }],
      [[250, 50], function () { var f = ["Perro", "Águila", "Trucha"], c = ["Mamífero", "Ave", "Pez"]; return P("Marca el grupo de cada animal.") + c.map(function (s, i) { return T(204 + i * 98, 100, s, 16, 640, ' text-anchor="middle" fill-opacity=".62"'); }).join("") + f.map(function (s, i) { var y = 118 + i * 62; return '<rect x="36" y="' + y + '" width="408" height="52" rx="14" fill="#fff"/>' + T(56, y + 33, s, 18, 680) + c.map(function (_, j) { var x = 204 + j * 98; return '<circle cx="' + x + '" cy="' + (y + 26) + '" r="11.5" fill="none" stroke="#a5a5ad" stroke-width="1.7"/>' + (i === j ? '<circle class="r" style="--d:' + i * .2 + '" cx="' + x + '" cy="' + (y + 26) + '" r="12" fill="#111"/>' : ""); }).join(""); }).join(""); }],
      [[360, 250], function () { var q = [["8", "#1d1d21"], ["12", "#5b5b63"], ["7", "#5b5b63"], ["9", "#1d1d21"]]; return '<text x="240" y="66" text-anchor="middle" font-size="34" font-weight="800" fill="#111">√81 = ?</text>' + q.map(function (o, i) { var x = 36 + (i % 2) * 208, y = 100 + (i > 1 ? 110 : 0); return '<g><rect x="' + x + '" y="' + y + '" width="200" height="100" rx="20" fill="' + o[1] + '"/><text x="' + (x + 100) + '" y="' + (y + 63) + '" text-anchor="middle" font-size="36" font-weight="800" fill="#fff">' + o[0] + "</text>" + (i < 3 ? '<rect class="f" x="' + x + '" y="' + y + '" width="200" height="100" rx="20" fill="#f3f3f6" fill-opacity=".74"/>' : '<rect class="r" x="' + (x - 5) + '" y="' + (y - 5) + '" width="210" height="110" rx="25" fill="none" stroke="#111" stroke-width="4"/>') + "</g>"; }).join(""); }],
      [[300, 50], function () { return P("Completa la tabla de y = 3x") + '<rect x="36" y="86" width="408" height="190" rx="20" fill="#fff" stroke="#d2d2d9"/><path d="M36 180h408M138 86v190M240 86v190M342 86v190" stroke="#d2d2d9" stroke-width="1.6"/>' + ["x", "1", "2", "3"].map(function (s, i) { return T(87 + i * 102, 143, s, 26, i ? 560 : 780, ' text-anchor="middle"'); }).join("") + T(87, 238, "y", 26, 780, ' text-anchor="middle"') + ["3", "6", "9"].map(function (s, i) { return '<g class="r" style="--d:' + i * .24 + '"><rect x="' + (144 + i * 102) + '" y="186" width="90" height="84" rx="14" fill="#111"/><text x="' + (189 + i * 102) + '" y="238" text-anchor="middle" font-size="28" font-weight="760" fill="#fff">' + s + "</text></g>"; }).join(""); }],
      [[330, 178], function () { return P("Resuelve cada inciso.") + [["a)", "12 ÷ 4 ="], ["b)", "7 × 6 ="], ["c)", "9 + 8 ="]].map(function (q, i) { var y = 84 + i * 76, on = i === 1; return '<rect x="36" y="' + y + '" width="408" height="62" rx="18" fill="#fff" stroke="#d9d9df"/>' + (on ? '<rect class="r" x="36" y="' + y + '" width="408" height="62" rx="18" fill="none" stroke="#111" stroke-width="3"/>' : "") + T(58, y + 39, q[0], 19, 760) + T(92, y + 39, q[1], 21, 600) + '<rect x="204" y="' + (y + 11) + '" width="96" height="40" rx="11" fill="#f3f3f6" stroke="#cfcfd6"/>' + (on ? '<text class="r" style="--d:.25" x="252" y="' + (y + 39) + '" text-anchor="middle" font-size="22" font-weight="780">42</text>' : ""); }).join(""); }]
    ];
    function mostrar(i) {
      if (i === va) return; va = i; var e = EJ[i], c = e[0], d = $("span", it[i]).textContent;
      hoja.innerHTML = '<svg viewBox="0 0 480 350" aria-hidden="true">' + e[1]() + '<circle class="aro" pathLength="1" cx="' + (c[0] + 2) + '" cy="' + (c[1] + 4) + '" r="25" fill="none" stroke="#111" stroke-width="5" transform="rotate(-90 ' + (c[0] + 2) + " " + (c[1] + 4) + ')"/><g class="cur"><path transform="translate(' + c[0] + " " + c[1] + ') scale(1.25)" d="M0 0v19.5l4.6-4.3 3 7 3.3-1.4-3-6.8h6.4z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></g></svg>';
      pie.innerHTML = (it[i].classList.contains("nuevo") ? "<em>Nuevo</em>" : "") + d; it.forEach(function (n, k) { n.classList.toggle("va", k === i); });
    }
    S.mide(function () { var H = innerHeight; movil = innerWidth < 900; caja.style.height = Math.round(H + N * H * (movil ? .19 : .21)) + "px"; y0 = arriba(caja); largo = caja.offsetHeight - H; R = movil ? 150 : lim(H * .36, 220, 380); ang = movil ? 23 : 17.5; });
    it.forEach(function (n, i) { $("b", n).addEventListener("click", function () { scrollTo({ top: y0 + largo * ((i + .5) / N), behavior: "smooth" }); }); });
    S.tarea(function (dt) {
      var sy = scrollY; if (sy < y0 - innerHeight || sy > y0 + largo + innerHeight) return;
      var u = lim((sy - y0) / largo, 0, 1), meta = u * N - .5, cerca = Math.round(lim(meta, 0, N - 1)), dif = meta - cerca; meta = lim(cerca + Math.sign(dif) * Math.pow(Math.abs(dif) * 2, 2.4) / 2, 0, N - 1);       // se detiene tantito en cada uno
      var antes = pos; pos += (meta - pos) * Math.min(1, dt * 10); giro += ((pos - antes) / Math.max(dt, .001) * -2.2 - giro) * Math.min(1, dt * 8);
      mostrar(Math.round(lim(pos, 0, N - 1)));
      it.forEach(function (n, i) {
        var a = (i - pos) * ang, ab = Math.abs(a); if (ab > 66) { if (n._v !== 0) { n._v = 0; n.style.visibility = "hidden"; } return; } if (n._v !== 1) { n._v = 1; n.style.visibility = "visible"; }
        n.style.transform = "translateZ(" + (-R) + "px) rotateX(" + (-a).toFixed(2) + "deg) translateZ(" + R + "px)"; n.style.opacity = (ab < ang * .5 ? 1 : (movil ? .46 : .42) * Math.pow(Math.cos(a * Math.PI / 180), 2.2) * lim(((movil ? 56 : 66) - ab) / 16, 0, 1)).toFixed(3);
      });
      hoja.style.transform = "perspective(1200px) rotateX(" + lim(giro, -16, 16).toFixed(2) + "deg)";
    });
  })();

  /* ------------------------------------------------------------ Precio: números que ruedan */
  $$(".odo").forEach(function (b) {
    var n = +b.getAttribute("data-n"), u = b.getAttribute("data-u") || "", d = []; if (quieto) { b.classList.add("ya"); return; }
    for (var i = 9; i >= 0; i--) d.push((n + i) % 10); d.unshift((n + 3) % 10, (n + 7) % 10); d.push(n);
    b.setAttribute("role", "img"); b.setAttribute("aria-label", n + u);
    b.innerHTML = '<span class="tira"><span style="transform:translateY(0)">' + d.map(function (x) { return "<i>" + x + "</i>"; }).join("") + "</span></span>" + (u ? '<span class="un">' + u + "</span>" : "");
    var t = $(".tira > span", b), idx = $$(".odo").indexOf(b), fin = "translateY(" + (-(d.length - 1) / d.length * 100).toFixed(4) + "%)";
    new IntersectionObserver(function (es, o) { if (!es[0].isIntersecting) return; o.disconnect(); setTimeout(function () { t.style.transform = fin; b.classList.add("ya"); }, idx * 90); }, { threshold: .5 }).observe(b);
  });

  /* ------------------------------------------------------------ calculadora: tinta en un tubo + nivel en cada plan (con sus límites de verdad) */
  (function () {
    var r = $("#calcuR"); if (!r) return;
    var out = $("#calcuN"), txt = $("#calcuTxt"), ir = $("#calcuIr"), sw = $("#calcuG"), cv = $("#calcuC"), g = cv.getContext("2d"), W = 1, H = 1, dpr = 1, x = null, v = 0, visto = false;
    var PL = ["basico", "pro", "premium"].map(function (k) { var n = $("#planes ." + k), u = document.createElement("p"); u.className = "uso"; $(".js-ancla", n).insertAdjacentElement("afterend", u); if (!quieto) S.liquido(n); return { k: k, n: n, u: u, max: +n.getAttribute("data-preguntas"), nombre: $("h3", n).textContent }; });
    function pinta() {
      var q = +r.value, gr = sw.getAttribute("aria-checked") === "true", va = null;
      PL.forEach(function (p) { if (!va && q <= p.max && !(gr && p.k === "basico")) va = p; });
      out.textContent = q; r.setAttribute("aria-valuetext", q + " preguntas al mes");
      txt.innerHTML = "Te alcanza con <b>" + va.nombre + "</b>" + (va.max > q ? " y te sobran " + (va.max - q) : ", justo") + "." + (gr && q <= 150 ? " Básico no hace gráficas ni problemas con números." : "");
      ir.textContent = "Elegir " + va.nombre; ir.setAttribute("data-plan", va.k);
      PL.forEach(function (p) { p.u.textContent = q <= p.max ? "Usarías " + q + " de " + p.max : "Te faltarían " + (q - p.max); if (!quieto) S.llenar(p.n, visto ? (q > p.max ? 1 : q / p.max * .8) : 0, 3.4); });
    }
    r.addEventListener("input", pinta); sw.addEventListener("click", function () { sw.setAttribute("aria-checked", sw.getAttribute("aria-checked") === "true" ? "false" : "true"); pinta(); });
    pinta();
    if (!quieto) new IntersectionObserver(function (es) { var on = es[0].isIntersecting; PL.forEach(function (p) { S.moja(p.n, on); }); if (on !== visto) { visto = on; pinta(); } }, { threshold: .12 }).observe($("#planes"));
    S.mide(function () { W = cv.clientWidth; H = cv.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); if (!quieto) pinta(); dibuja(0); });
    function marcas(c) { g.fillStyle = c; g.strokeStyle = c; g.textBaseline = "middle"; g.textAlign = "right"; PL.forEach(function (p) { var px = H / 2 + (W - H) * (p.max - 20) / 580; if (p.max === 600) px = W - H * .30; g.font = "720 " + (W < 600 ? 12.5 : 16) + "px Archivo, sans-serif"; g.fillText((W < 600 ? "" : p.nombre + " ") + p.max, px - (p.max === 600 ? 0 : 12), H / 2 + 1); if (p.max !== 600) { g.lineWidth = 2; g.beginPath(); g.moveTo(px, H * .28); g.lineTo(px, H * .72); g.stroke(); } }); }
    function dibuja(t) {
      var R = H / 2, meta = R + (W - H) * (r.value - 20) / 580; if (x === null || quieto) x = meta;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); marcas("#0b0b0d");
      var e = x + R, k = lim(v * .045, -R * .9, R * .9), s1 = Math.sin(t * 2.3) * 2.2, s2 = Math.sin(t * 1.7 + 2) * 2.2; g.save(); g.beginPath(); g.moveTo(0, 0); g.lineTo(e - R - k * .55 + s1, 0);
      g.bezierCurveTo(e - R * .42 - k * .4 + s1, 0, e + k * .22, R * .42, e + k * .28, R); g.bezierCurveTo(e + k * .22, H - R * .42, e - R * .42 - k * .4 + s2, H, e - R - k * .55 + s2, H); g.lineTo(0, H); g.closePath(); g.fillStyle = "#0b0b0d"; g.fill(); g.clip(); marcas("#fff"); g.restore();
      g.save(); g.translate(x + k * .1, R); g.scale(1 + Math.abs(k) / R * .16, 1 - Math.abs(k) / R * .10); g.beginPath(); g.arc(0, 0, R - Math.max(9, H * .12), 0, 6.3); g.fillStyle = "#fff"; g.fill(); g.strokeStyle = "#0b0b0d"; g.lineWidth = 3; g.lineCap = "round"; [-1, 0, 1].forEach(function (i) { g.beginPath(); g.moveTo(i * H * .085, -H * .09); g.lineTo(i * H * .085, H * .09); g.stroke(); }); g.restore();
    }
    r.addEventListener("input", function () { if (quieto) dibuja(0); });
    if (!quieto) S.tarea(function (dt, t) { var q = cv.getBoundingClientRect(); if (q.bottom < 0 || q.top > innerHeight) return; var meta = H / 2 + (W - H) * (r.value - 20) / 580; v += ((meta - x) * 210 - v * 21) * dt; x += v * dt; dibuja(t); });
  })();

  /* ------------------------------------------------------------ los planes salen como baraja (todos igual) */
  (function () {
    var caja = $("#planes"); if (!caja || quieto) return; var P = $$(".plan", caja).map(function (n) { return { n: n, dx: 0, y: 0, rx: 0, ry: 0, rxv: 0, ryv: 0, ult: "" }; }), y0 = 0, cols = 4;
    P.forEach(function (c) { c.n.classList.add("suelta"); if (fino) { c.n.addEventListener("pointermove", function (e) { var r = c.n.getBoundingClientRect(); c.ryv = ((e.clientX - r.left) / r.width - .5) * 8; c.rxv = -((e.clientY - r.top) / r.height - .5) * 6; }); c.n.addEventListener("pointerleave", function () { c.rxv = c.ryv = 0; }); } });
    S.mide(function () { y0 = arriba(caja); var w = caja.offsetWidth; P.forEach(function (c) { c.dx = w / 2 - (c.n.offsetLeft + c.n.offsetWidth / 2); c.y = arriba(c.n); }); cols = P[0].n.offsetTop === P[1].n.offsetTop ? (P[0].n.offsetTop === P[3].n.offsetTop ? 4 : 2) : 1; });
    S.tarea(function (dt) {
      var H = innerHeight, sy = scrollY; if (y0 - sy > H * 1.4 || y0 + caja.offsetHeight < sy - 100) return;
      P.forEach(function (c, i) {
        var p = lim((H * 1.02 - ((cols === 4 ? y0 : c.y) - sy)) / (H * (cols === 4 ? .66 : .5)), 0, 1), e = 1 - Math.pow(1 - lim(p * 1.22 - (cols === 4 ? i * .05 : 0), 0, 1), 3), q = 1 - e;
        c.rx += (c.rxv - c.rx) * Math.min(1, dt * 9); c.ry += (c.ryv - c.ry) * Math.min(1, dt * 9);
        var s = q < .001 && Math.abs(c.rx) + Math.abs(c.ry) < .02 ? "none" : "translate3d(" + (c.dx * q * (cols === 1 ? 0 : 1)).toFixed(1) + "px," + (q * (150 + i * 14)).toFixed(1) + "px," + (-q * 160 + i * 6 * q).toFixed(1) + "px) rotateX(" + (-26 * q + c.rx).toFixed(2) + "deg) rotateY(" + c.ry.toFixed(2) + "deg) rotateZ(" + ((i - 1.5) * 8 * q).toFixed(2) + "deg)";
        if (s !== c.ult) { c.ult = s; c.n.style.transform = s; }
      });
    });
  })();

  /* ------------------------------------------------------------ Instalar: el líquido baja por el tubo y prende cada paso */
  (function () {
    var caja = $("#lineaTiempo"); if (!caja) return; var hitos = $$(".hito", caja), svg = $("#tuboSvg"), vid = $(".t-vid", svg), hue = $(".t-hue", svg), lle = $(".t-lle", svg), ref = $(".t-ref", svg), cab = $(".t-cab", svg), tabla = [], total = 1, ys = [], y0 = 0, largo = 0, va = 0, xa = 0, gi = 0, movil = false;
    if (quieto) { hitos.forEach(function (h) { h.classList.add("hecho"); }); }
    S.mide(function () {
      movil = innerWidth < 900; $$(".hito-esc", caja).forEach(function (e) { e.style.setProperty("--ve", Math.min(1, e.offsetWidth / 480).toFixed(4)); }); if (quieto) return;
      var w = caja.offsetWidth, h = caja.offsetHeight, P = hitos.map(function (n) { var b = $(".bola", n); return [n.offsetLeft + b.offsetLeft - (b.offsetParent === n ? 0 : n.offsetLeft) + b.offsetWidth / 2, n.offsetTop + b.offsetTop - (b.offsetParent === n ? 0 : n.offsetTop) + b.offsetHeight / 2]; });
      svg.setAttribute("viewBox", "0 0 " + w + " " + h); y0 = arriba(caja); var o = movil ? 16 : 172, d = "M" + P[0][0] + " " + (-(movil ? 26 : 60)) + "L" + P[0][0] + " " + P[0][1];
      for (var i = 1; i < P.length; i++) { var a = P[i - 1], b = P[i], s = i % 2 ? 1 : -1, dy = b[1] - a[1]; d += "C" + (a[0] + s * o) + " " + (a[1] + dy * .36) + " " + (b[0] - s * o) + " " + (b[1] - dy * .36) + " " + b[0] + " " + b[1]; }
      [vid, hue, lle, ref].forEach(function (n) { n.setAttribute("d", d); }); ref.setAttribute("transform", "translate(" + (movil ? -6 : -9) + " 0)"); total = lle.getTotalLength(); lle.style.strokeDasharray = total + " " + total; tabla = [];
      for (var k = 0; k <= 240; k++) { var q = lle.getPointAtLength(total * k / 240); tabla.push([q.y, q.x, total * k / 240]); } ys = P.map(function (p) { return p[1]; }); largo = h; va = 0;
    });
    if (quieto) return;
    S.tarea(function (dt) {
      var top = y0 - scrollY, H = innerHeight; if (top > H * 1.2 || top + largo < -60) return;
      var meta = lim(H * (movil ? .60 : .62) - top, tabla[0][0], ys[ys.length - 1]), antes = va; va += (meta - va) * Math.min(1, dt * 7); if (Math.abs(meta - va) < .2) va = meta;
      var a = 0, b = 240; while (b - a > 1) { var m = (a + b) >> 1; if (tabla[m][0] < va) a = m; else b = m; } var t = lim((va - tabla[a][0]) / Math.max(.01, tabla[b][0] - tabla[a][0]), 0, 1), x = mez(tabla[a][1], tabla[b][1], t), len = mez(tabla[a][2], tabla[b][2], t);
      if (Math.abs(va - antes) > .05 || !cab._y) { lle.style.strokeDashoffset = (total - len).toFixed(1); cab._y = 1; }
      gi += (lim((x - xa) / Math.max(dt, .001) * -.05, -34, 34) - gi) * Math.min(1, dt * 8); xa = x; var es = (movil ? .66 : 1) * lim((ys[ys.length - 1] - va) / 40 + .001, 0, 1), vel = Math.abs(va - antes) / Math.max(dt, .001);
      cab.setAttribute("transform", "translate(" + x.toFixed(1) + " " + va.toFixed(1) + ") rotate(" + gi.toFixed(1) + ") scale(" + (es * (1 - lim(vel / 9000, 0, .16))).toFixed(3) + " " + (es * (1 + lim(vel / 6000, 0, .28))).toFixed(3) + ")");
      hitos.forEach(function (h, i) { var on = va >= ys[i] - 14; if (on !== h._on) { h._on = on; h.classList.toggle("hecho", on); } });
    });
  })();

  /* ------------------------------------------------------------ Contacto */
  armar("#contacto .ct-tarjeta, #contacto .op-cabeza", function (n) { return n.classList.contains("ct-ig"); });
  (function () {
    var cv = $("#ctCharco"), f = $("#ctForm"); if (!cv || quieto) return; var g = cv.getContext("2d"), W = 1, H = 1, dpr = 1, on = [], vivo = false;
    S.mide(function () { W = cv.clientWidth; H = cv.clientHeight; dpr = Math.min(devicePixelRatio || 1, 1.5); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); });
    function onda(x, y, f) { on.push({ x: x, y: y, t: 0, f: f }); if (on.length > 16) on.shift(); vivo = true; }
    f.addEventListener("input", function (e) { var r = f.getBoundingClientRect(), q = e.target.getBoundingClientRect(); onda(q.left - r.left + q.width * (.08 + .84 * Math.random()), q.top - r.top + q.height * (.2 + .7 * Math.random()), .8); });
    f.addEventListener("pointerdown", function (e) { var r = f.getBoundingClientRect(); onda(e.clientX - r.left, e.clientY - r.top, 1.3); });
    new MutationObserver(function () { var si = $("#ctListo").classList.contains("ver"); if (si) [0, 160, 340].forEach(function (d) { setTimeout(function () { onda(W * .5, H * .42, 2.4); }, d); }); }).observe($("#ctListo"), { attributes: true, attributeFilter: ["class"] });
    S.tarea(function (dt) {
      if (!vivo) return; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      on = on.filter(function (o) { o.t += dt; return o.t < 1.6; }); vivo = on.length > 0;
      on.forEach(function (o) { for (var k = 0; k < 3; k++) { var q = o.t - k * .11; if (q <= 0) continue; var R = (1 - Math.exp(-q * 2.2)) * 210 * o.f; g.beginPath(); g.ellipse(o.x, o.y, R, R * .5, 0, 0, 6.3); g.strokeStyle = "rgba(11,11,13," + (.22 * (1 - o.t / 1.6) * (1 - k * .26)).toFixed(3) + ")"; g.lineWidth = 3.4 - k * .8; g.stroke(); } });
    });
  })();

  /* ------------------------------------------------------------ Ventana de pago: la gota inunda la pantalla desde donde picaste */
  (function () {
    var pago = $("#pago"); if (!pago) return;
    var px = innerWidth / 2, py = innerHeight * .8, cuando = 0, ox = 0, oy = 0, M = null, cv = null, raf = 0, R = 0;
    addEventListener("pointerdown", function (e) { if (pago.hidden) { px = e.clientX; py = e.clientY; cuando = performance.now(); } }, true);
    function quita() { cancelAnimationFrame(raf); raf = 0; if (M) M.cerrar(); if (cv) cv.remove(); M = cv = null; }
    function lienzo() { if (M) return true; cv = document.createElement("canvas"); cv.className = "mancha"; cv.setAttribute("aria-hidden", "true"); document.body.appendChild(cv); try { M = new NLGota.Mancha(cv); if (!M.cuadro) M = null; } catch (e) { M = null; } if (!M) { cv.remove(); cv = null; } return !!M; }
    function anima(de, a, ms, curva, listo, casi) {
      cancelAnimationFrame(raf); var t0 = performance.now(), hecho = false;
      (function paso(t) { var p = lim((t - t0) / ms, 0, 1); R = de + (a - de) * curva(p); M.cuadro(ox, oy, Math.max(.5, R), t / 1000); if (casi && !hecho && p > .86) { hecho = true; casi(); } if (p < 1) raf = requestAnimationFrame(paso); else listo(); })(t0);
    }
    document.addEventListener("nl:pago-abierto", function () {
      pildoras(); carta(true); setTimeout(function () { var b = $("#pagoPlan [aria-checked=true]"); if (b && !pago.hidden && fino) b.focus({ preventScroll: true }); }, 700);
      if (quieto || !window.NLGota || !NLGota.hay()) { pago.classList.remove("con-mancha"); return; }
      if (performance.now() - cuando > 1500) { px = innerWidth / 2; py = innerHeight * .82; } ox = px; oy = py; var de = M ? R : 6;
      if (!lienzo()) { pago.classList.remove("con-mancha"); return; } pago.classList.add("con-mancha"); pago.classList.remove("inundada");
      var fin = M.cubre(ox, oy); anima(de, fin, 780, function (p) { return .30 * p + .70 * p * p * (2.2 - 1.2 * p); }, function () { quita(); if (pago.classList.contains("abierta")) html.classList.add("con-pago"); }, function () { pago.classList.add("inundada"); setTimeout(avisaCursor, 60); });
    });
    document.addEventListener("nl:pago-cerrado", function () {
      var tapaba = html.classList.contains("con-pago"); html.classList.remove("con-pago"); if (tapaba) document.dispatchEvent(new CustomEvent("nl:panel-fuera"));
      if (!pago.classList.contains("con-mancha")) return; var de = M ? R : 0; if (!lienzo()) return; if (!de) de = M.cubre(ox, oy); M.cuadro(ox, oy, de, 0); pago.classList.remove("inundada");
      anima(de, 0, 560, function (p) { return 1 - Math.pow(1 - p, 1.7) * (1 - p * .2); }, function () { quita(); setTimeout(avisaCursor, 220); });
    });
    /* el cursor de la página se entera de que ahora hay otra cosa debajo */
    var mx = -1, my = 0; addEventListener("mousemove", function (e) { if (e.isTrusted) { mx = e.clientX; my = e.clientY; } }, { passive: true });
    function avisaCursor() { if (!fino || mx < 0) return; var n = document.elementFromPoint(mx, my); if (n) n.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: mx, clientY: my })); }
    /* las pastillas negras se deslizan a lo que elegiste */
    function pildoras() { ["#pagoPlan", "#pagoPeriodo"].forEach(function (s) { var c = $(s), f = $(".pg-fondo", c), b = $("button[aria-checked=true]", c); if (!b || !b.offsetWidth) return; f.style.setProperty("--x", b.offsetLeft + "px"); f.style.setProperty("--w", b.offsetWidth + "px"); }); }
    addEventListener("resize", pildoras);
    /* en el cel el botón va fijo abajo: si sale un aviso, que se vea */
    var err = $("#pagoError"); new MutationObserver(function () { if (err.textContent && innerWidth < 900 && !pago.hidden) err.scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" }); }).observe(err, { childList: true, characterData: true, subtree: true });
    /* la tarjeta con tu plan */
    var c = $("#pgCarta"), cara = $(".pg-cara", c), D = null, num = 0, nraf = 0, rx = 0, ry = 0, rxv = 0, ryv = 0, dedo = false;
    function pesos(n) { var c = Math.round(n * 100) % 100; return "$" + (c ? (Math.round(n * 100) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(n).toLocaleString("es-MX")); }
    function monto(n) { return D.oferta && pesos(n).indexOf(".") > 0 ? pesos(n).replace(/\.(\d\d)$/, "<small>.$1</small>") : pesos(n); }      // (los centavos, chiquitos)
    function pon() { c.setAttribute("data-plan", D.plan); $("#pgPlan").textContent = D.nombre; $("#pgPreg").textContent = ($("#planes ." + D.plan) || { getAttribute: function () { return ""; } }).getAttribute("data-preguntas") + " preguntas al mes"; }
    function carta(yaMismo, cambio) {
      if (!D) return; var of = D.oferta, an = $("#pgAntes"); $("#pgPer").textContent = D.periodo === 3 ? "por 3 meses" : D.auto ? (of ? "este primer mes" : "al mes") : "este mes";
      an.hidden = !of; an.textContent = of ? pesos(D.normal) : ""; $("#pgOferta").hidden = !of; if (of) $("#pgOfertaPct").textContent = "\u2212" + of.pct + "%";
      $("#pgDet").textContent = D.periodo === 3 ? "Un solo pago por 3 meses. Te sale en " + pesos(Math.round(D.monto / 3)) + " al mes: ahorras " + pesos(D.mes * 3 - D.monto) + "." : D.auto && of ? "Hoy pagas " + pesos(D.monto) + ". Después se cobran " + pesos(D.normal) + " cada mes a tu tarjeta hasta que la canceles." : D.auto ? "Se cobra " + pesos(D.monto) + " cada mes a tu tarjeta hasta que la canceles." : "Un solo pago. Cuando se acabe tu mes renuevas, si quieres.";
      cancelAnimationFrame(nraf); var de = num || D.monto, a = D.monto, t0 = performance.now(), n = $("#pgMonto"); if (yaMismo || quieto || de === a) { num = a; n.innerHTML = monto(a); } else (function paso(t) { var p = lim((t - t0) / 420, 0, 1); num = mez(de, a, sal(p)); if (p < 1) n.textContent = pesos(Math.round(num)); else n.innerHTML = monto(a); if (p < 1) nraf = requestAnimationFrame(paso); })(t0);
      if (cambio && !yaMismo && !quieto && cara.animate) { cara.getAnimations().forEach(function (x) { x.cancel(); }); cara.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(90deg)" }], { duration: 150, easing: "cubic-bezier(.5,0,.9,.5)" }).onfinish = function () { pon(); cara.animate([{ transform: "rotateY(-90deg)" }, { transform: "rotateY(0deg)" }], { duration: 420, easing: "cubic-bezier(.23,1,.32,1)" }); }; } else pon();
    }
    document.addEventListener("nl:pago-cambio", function (e) { var antes = D; D = e.detail; carta(pago.hidden, antes && antes.plan !== D.plan); pildoras(); if (am) { am.plan(D.plan, quieto); sucio = 1; } });
    pago.addEventListener("pointermove", function (e) { if (e.pointerType !== "mouse") return; dedo = true; ryv = (e.clientX / innerWidth - .3) * 26; rxv = -(e.clientY / innerHeight - .5) * 20; });
    /* la cadena de oro rosado: se baja al acercarse a los planes y se amarra a la tarjeta (cadena.js) */
    S.pesos = pesos; var am = null, cq = null, amT = 0, sucio = 0, espC = 0;
    function relativo(n, h) { var x = 0, y = 0; while (n && n !== h) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } return [x, y]; }
    function ponCadena() {
      if (pago.hidden || !D || am) return; S.cadena().then(function () {
        if (pago.hidden || am || !window.NLCadena) return; cq = document.createElement("canvas"); cq.className = "pg-cadena"; cq.setAttribute("aria-hidden", "true"); $(".pg-izq").appendChild(cq);
        try { am = new NLCadena.Amarre(cq); } catch (e) { am = null; if (window.console) console.error(e); } if (!am || !am.ok) { cq.remove(); am = cq = null; return; }
        cq.addEventListener("webglcontextlost", quitaCadena); pago.classList.add("con-cadena"); mideCadena(); am.plan(D.plan, true); sucio = 1;
      }, function () {});
    }
    function mideCadena() { if (!am || pago.hidden) return; var izq = $(".pg-izq"), q = relativo(c, izq), w = c.offsetWidth, h = c.offsetHeight, movil = innerWidth < 900, vx = izq.getBoundingClientRect().left, L = Math.max(0, vx) + q[0], der = movil ? 26 : 54, ar = Math.min(movil ? 24 : 70, q[1] + (movil ? 22 : 84)), ab = w * (movil ? .30 : .32); cq.style.left = (q[0] - L) + "px"; cq.style.top = (q[1] - ar) + "px"; am.medir(Math.round(L + w + der), Math.round(ar + h + ab), Math.max(1.5, Math.min(devicePixelRatio || 1, 2)), L + w / 2, ar + h / 2, w); am.radio(parseFloat(getComputedStyle(cara).borderTopLeftRadius) || 28); sucio = 1; }
    function quitaCadena() { clearTimeout(espC); if (am) am.cerrar(); if (cq) cq.remove(); am = cq = null; pago.classList.remove("con-cadena"); }
    function dibujaCadena(ms) {
      if (!am) return; var dt = Math.min(.04, amT ? (ms - amT) / 1000 : .016); amT = ms; if (quieto && !sucio) return; if (quieto && am.dije()) sucio = 0;
      var m = NLCadena.mult(NLCadena.rx(rx * Math.PI / 180), NLCadena.ry(ry * Math.PI / 180)); if (cara.getAnimations && cara.getAnimations().length) { var q = new DOMMatrix(getComputedStyle(cara).transform); m = NLCadena.mult(m, [q.m11, q.m12, q.m13, 0, q.m21, q.m22, q.m23, 0, q.m31, q.m32, q.m33, 0, 0, 0, 0, 1]); }
      am.cuadro(dt, m, [lim(ry / 14, -1, 1), lim(-rx / 12, -1, 1)], quieto);
    }
    document.addEventListener("nl:pago-abierto", function () { clearTimeout(espC); espC = setTimeout(ponCadena, quieto ? 60 : pago.classList.contains("con-mancha") ? 1150 : 420); });
    document.addEventListener("nl:pago-cerrado", function () { clearTimeout(espC); setTimeout(function () { if (pago.hidden) quitaCadena(); }, 800); });
    addEventListener("resize", function () { setTimeout(mideCadena, 160); });
    if ($("#planes")) new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { o.disconnect(); S.cadena().then(function () {}, function () {}); } }, { rootMargin: "60% 0px" }).observe($("#planes"));
    if (quieto) setInterval(function () { if (am && !pago.hidden) dibujaCadena(performance.now()); }, 250);
    S.amarre = function () { return am; };

    (function gira(ms) { requestAnimationFrame(gira); if (pago.hidden || quieto || document.hidden) return; var t = (ms || 0) / 1000; if (!dedo) { ryv = Math.sin(t * .8) * 9; rxv = Math.cos(t * .63) * 6; } rx += (rxv - rx) * .09; ry += (ryv - ry) * .09; c.style.transform = "rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg)"; cara.style.setProperty("--gx", (ry * 2.2 - 14).toFixed(1) + "%"); cara.style.setProperty("--gy", (-rx * 2.4 - 18).toFixed(1) + "%"); dibujaCadena(ms || performance.now()); })();
    // ponerPlan ya corrió antes de que cargara este archivo: se pide de nuevo el estado
    var b = $("#pagoPlan [aria-checked=true]"); if (b) b.click();
  })();

  /* ------------------------------------------------------------ al terminar de pagar: cae el collar y abre el "¡Listo!" */
  (function () {
    var li = $("#listo"), cual = "nl_estreno";
    function visto(s) { try { if (sessionStorage.getItem(cual) === s) return true; sessionStorage.setItem(cual, s); } catch (e) {} return false; }
    function estrena(abre) {
      var hecho = false; function abrir() { if (hecho) return; hecho = true; abre(); }
      if (quieto) { abrir(); return; } var tope = setTimeout(abrir, 5200);      // (si no baja la cadena, no se queda esperando)
      S.cadena().then(function () { if (hecho) return; clearTimeout(tope); tope = setTimeout(abrir, 14000); html.classList.add("con-pago"); return NLCadena.Estreno(abrir); }).then(function () { clearTimeout(tope); abrir(); html.classList.remove("con-pago"); document.dispatchEvent(new CustomEvent("nl:panel-fuera")); }, function () { clearTimeout(tope); html.classList.remove("con-pago"); abrir(); });
    }
    document.addEventListener("nl:pagado", function (e) { if (quieto || visto(e.detail.sesion)) return; li.classList.add("espera"); estrena(function () { li.classList.remove("espera"); }); });
    if (/[?&]pago=cs_/.test(location.search) || !li.hidden) S.cadena().then(function () {}, function () {});
    if (/[?&]ver=cadena\b/.test(location.search)) addEventListener("load", function () { setTimeout(function () { estrena(function () {}); }, 900); });      // para verla sin pagar
  })();

  /* ------------------------------------------------------------ un solo reloj */
  var ult = 0;
  function medir() { medidas.forEach(function (f) { f(); }); }
  S.medir = medir;
  var espera = 0; addEventListener("resize", function () { clearTimeout(espera); espera = setTimeout(medir, 120); }); addEventListener("load", medir);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(medir);
  if (window.ResizeObserver) { var altoP = 0; new ResizeObserver(function () { var h = document.body.offsetHeight; if (Math.abs(h - altoP) > 2) { altoP = h; clearTimeout(espera); espera = setTimeout(medir, 60); } }).observe(document.body); }
  function reloj(ms) {
    requestAnimationFrame(reloj); if (document.hidden || html.classList.contains("con-panel")) { ult = 0; return; }
    var dt = Math.min(.05, ult ? (ms - ult) / 1000 : .016); ult = ms; for (var i = 0; i < tareas.length; i++) tareas[i](dt, ms / 1000);
  }
  requestAnimationFrame(reloj);
})();
