/* NO LIMIT · lap.js
   La laptop de la portada y el escritorio que trae adentro (Windows o Mac). Tiene dos modos:
     cine(p)   la película de "Cómo funciona": todo sale de p (0 a 4), así el scroll la puede correr hacia adelante y hacia atrás
     libre()   la persona la usa: abre NO LIMIT, elige IA, toca INYECTAR y mantiene el clic en la pregunta
   Un solo pintor (pinta) dibuja los dos modos. La ventana de NO LIMIT copia las medidas de la app de verdad (380 x 600). */
(function () {
  "use strict";
  var reducido = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function lim(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function tramo(p, a, b) { return lim((p - a) / (b - a), 0, 1); }
  function mez(a, b, t) { return a + (b - a) * t; }
  function sal(t) { return 1 - Math.pow(1 - t, 3.4); }
  function va(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function $(s, r) { return r.querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call(r.querySelectorAll(s)); }

  var I = {
    gota: '<svg class="gotita" viewBox="0 0 22 28"><path d="M11 1.2C11 1.2 2.2 12.1 2.2 18.3a8.8 8.8 0 0 0 17.6 0C19.8 12.1 11 1.2 11 1.2Z" fill="#fff"/><path d="M6.6 17.6c.2 2.6 1.6 4.3 3.7 5" fill="none" stroke="#9b9aa6" stroke-width="1.7" stroke-linecap="round"/></svg>',
    nave: '<svg viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="#ececf0"/><circle cx="24" cy="24" r="14.5" fill="none" stroke="#17171a" stroke-width="2.6"/><path d="M9.5 24h29M24 9.5c5 4.4 6.6 9 6.6 14.5S29 34.100 24 38.500c-5-4.400-6.600-9-6.600-14.500S19 13.900 24 9.500Z" fill="none" stroke="#17171a" stroke-width="2.300"/></svg>',
    bote: '<svg viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="#2b2b31"/><path d="M14 17h20l-1.700 19a2.400 2.400 0 0 1-2.400 2.200H18.100a2.400 2.400 0 0 1-2.400-2.200ZM12 13.500h24M20.500 10h7" fill="none" stroke="#ececf0" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    wifi: '<svg viewBox="0 0 16 16"><path d="M2 6.500a9 9 0 0 1 12 0M4.200 9a6 6 0 0 1 7.600 0M6.400 11.400a3 3 0 0 1 3.200 0" fill="none" stroke="currentColor" stroke-width="1.300" stroke-linecap="round"/></svg>',
    son: '<svg viewBox="0 0 16 16"><path d="M3 6h2.500L9 3v10L5.500 10H3z" fill="currentColor"/><path d="M11 5.500a3.500 3.500 0 0 1 0 5" fill="none" stroke="currentColor" stroke-width="1.300" stroke-linecap="round"/></svg>',
    pila: '<svg viewBox="0 0 16 16"><rect x="1" y="4.500" width="12" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="1.200"/><rect x="2.700" y="6.200" width="7.500" height="3.600" rx=".8" fill="currentColor"/><path d="M14.800 7v2" stroke="currentColor" stroke-width="1.400" stroke-linecap="round"/></svg>',
    sube: '<svg viewBox="0 0 16 16"><path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.400" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    eng: '<svg viewBox="0 0 14 14"><circle cx="7" cy="7" r="2" fill="none" stroke="currentColor" stroke-width="1.200"/><path d="M7 1.500v1.600M7 10.900v1.600M1.500 7h1.600M10.900 7h1.600M3.100 3.100l1.100 1.100M9.800 9.800l1.100 1.100M3.100 10.900l1.100-1.100M9.800 4.200l1.100-1.100" stroke="currentColor" stroke-width="1.200" stroke-linecap="round"/></svg>',
    fle: '<svg viewBox="0 0 22 30"><path d="M3 2.500V23.400l5.200-4.700 3.400 8 3.900-1.700-3.400-7.700 6.900-.5Z" fill="#fff" stroke="#111" stroke-width="1.700" stroke-linejoin="round"/></svg>'
  };
  var IAS = [
    ["Claude", "Haiku 5.5", "Cl", "Rápido", 1], ["Claude", "Sonnet 5.5", "Cl", "Equilibrado", 1], ["Claude", "Opus 5.5", "Cl", "Cuenta x5", 5],
    ["Gemini", "Flash Lite", "Ge", "Rápida", 1], ["Gemini", "Flash", "Ge", "Incluida", 1], ["Gemini", "Pro", "Ge", "Cuenta x2", 2],
    ["ChatGPT", "GPT-6 Luna", "GPT", "Rápido", 1], ["ChatGPT", "GPT-6.1 Terra", "GPT", "Cuenta x2", 2]
  ];
  /* preguntas de práctica (todas de tarea escolar) */
  var PREG = [
    { m: "Geografía", q: "¿Cuál es la capital de Australia?", o: ["Sídney", "Canberra", "Melbourne", "Perth"], b: 1 },
    { m: "Matemáticas · Gráficas", q: "Grafica la recta que corta al eje y en 2 y al eje x en −1.", g: [[0, 2], [-1, 0]], h: "Trazó la recta y = 2x + 2" },
    { m: "Inglés", q: "¿Cómo se dice “gracias” en inglés?", a: "Thank you" },
    { m: "Biología", q: "Selecciona todos los mamíferos.", o: ["Delfín", "Tiburón", "Murciélago", "Pingüino"], c: [0, 2] },
    { m: "Matemáticas", q: "Un celular cuesta $4,500 y tiene 15% de descuento. ¿Cuánto pagas?", a: "3825", n: "✓ Cuenta comprobada: 4500 × 0.85 = 3825" },
    { m: "Historia", q: "Explica por qué fue importante la Revolución Mexicana.", a: "Terminó con el gobierno de Porfirio Díaz, buscó repartir la tierra a los campesinos y dio origen a la Constitución de 1917, que reconoció derechos laborales y sociales.", l: 1 },
    { m: "Química", q: "¿Cuál es el símbolo químico del oro?", o: ["Ag", "Fe", "Au", "Pb"], b: 2 },
    { m: "Literatura", q: "¿Quién escribió Cien años de soledad?", o: ["Gabriel García Márquez", "Octavio Paz", "Julio Cortázar", "Carlos Fuentes"], b: 0 }
  ];
  var DEST = 48, ICONO = "assets/icono-180.png", MARCA = "assets/marca.webp";

  window.NLLap = function (caja, op) {
    var yo = {}, G, B = 15, D = 400, so, E, modo = "cine", sis = op.mac ? "mac" : "win", qi = 0, contestada = false, ficha = null, ocupado = false, ultimaIA = 0;
    var kbAnt = "", libreListo = false, misiones = [0, 0, 0, 0], z = 10, retenido = null, tragar = false, dentro = false, quedan = 600;

    caja.innerHTML =
      '<canvas class="lap-gl" aria-hidden="true"></canvas><div class="lap"><div class="lap-cuerpo"><div class="lap-base"><div class="lap-teclas"></div><div class="lap-raton"></div></div><div class="lap-canto"></div>' +
      '<div class="lap-tapa"><div class="lap-cara lap-atras"></div>' +
      '<div class="lap-cara lap-frente"><i class="lap-camara"></i><div class="lap-pantalla" data-sin-mira><div class="so" id="so"></div></div></div></div></div></div>';
    var lap = $(".lap", caja), cuerpo = $(".lap-cuerpo", caja), tapa = $(".lap-tapa", caja), base = $(".lap-base", caja), canto = $(".lap-canto", caja), panta = $(".lap-pantalla", caja);
    so = $(".so", caja);
    /* la carcasa de verdad la dibuja maquina.js debajo de la pantalla; si no hay WebGL se queda la de CSS */
    var lienzo = $(".lap-gl", caja), maq = null, pose = null;
    try { if (window.NLMaquina) { maq = new NLMaquina(lienzo); if (!maq.ok) maq = null; } } catch (e) { maq = null; if (window.console) console.error(e); }
    if (maq) { lap.classList.add("de-verdad"); lienzo.addEventListener("webglcontextlost", function () { maq = null; lap.classList.remove("de-verdad"); lienzo.style.display = "none"; }); } else lienzo.style.display = "none";

    /* ------------------------------------------------------------ armar el escritorio */
    function filas() {
      var out = "", ant = "";
      IAS.forEach(function (m, i) {
        if (m[0] !== ant) { out += "<h5>" + m[0].toUpperCase() + "</h5>"; ant = m[0]; }
        out += '<button type="button" data-ia="' + i + '"><span class="nlw-sello">' + m[2] + "</span>" + (m[0] === "ChatGPT" ? "" : m[0] + " ") + m[1] + "<em>" + m[3] + "</em></button>";
      });
      return out;
    }
    function tb(id, img, t) { return '<button type="button" class="so-tb" data-abre="' + id + '" aria-label="' + t + '">' + img + "</button>"; }
    var imgNL = '<img src="' + ICONO + '" alt="">';
    var ctl = '<span class="vn-ctl"><button type="button" data-v="min" aria-label="Minimizar"><svg viewBox="0 0 10 10"><path d="M0 5h10" stroke="currentColor"/></svg></button><button type="button" class="x" data-v="cer" aria-label="Cerrar"><svg viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10" stroke="currentColor"/></svg></button></span>' +
      '<span class="vn-luces"><button type="button" data-v="cer" aria-label="Cerrar"></button><button type="button" data-v="min" aria-label="Minimizar"></button><button type="button" data-v="nada" tabindex="-1" aria-hidden="true"></button></span>';
    function armar() {
      so.innerHTML =
        '<div class="so-fondo"><img src="' + MARCA + '" alt="" width="1400" height="592"></div>' +
        '<div class="so-iconos"><button type="button" class="so-icono" data-abre="app">' + imgNL + 'NO LIMIT</button><button type="button" class="so-icono" data-abre="nav">' + I.nave + 'Tarea</button><button type="button" class="so-icono" data-abre="bote">' + I.bote + "Papelera</button></div>" +
        '<div class="vn nvw" data-vn="nav"><div class="vn-tit"><span class="nv-pest"><img src="' + ICONO + '" alt="">Práctica · Quiz</span>' + ctl + "</div>" +
        '<div class="nv-url"><svg viewBox="0 0 16 16"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>practica.escuela.mx</span></div>' +
        '<div class="qz"><div class="qz-top"><b></b><span></span></div><div class="qz-hoja"><div class="d"></div></div><div class="qz-pie"><span></span><button type="button">Siguiente →</button></div></div></div>' +
        '<div class="vn" data-vn="app"><div class="vn-tit"><span>NO LIMIT</span>' + ctl + '</div><div class="nlw"><img class="nlw-logo" src="' + MARCA + '" alt="NO LIMIT" width="1400" height="592"><div class="nlw-refl"><img src="' + MARCA + '" alt="" width="1400" height="592"></div>' +
        '<button type="button" class="nlw-ia" aria-label="Elegir IA"><span class="nlw-sello">Cl</span><small>Claude</small><b>Haiku 5.5</b><em>Te quedan 600</em><svg viewBox="0 0 14 14"><path d="M3 5.500l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
        '<button type="button" class="nlw-btn"><span class="bz"></span><span class="haz"></span><span class="tx">INYECTAR</span><span class="ll"></span><span class="tx neg" aria-hidden="true">INYECTAR</span><span class="an"></span></button>' +
        '<div class="nlw-est"><i></i><span>Apagado</span></div><div class="nlw-ayu">Toca Inyectar y se esconde</div><ol class="nlw-act"><li class="vacio">Aquí vas a ver lo que va contestando</li></ol>' +
        '<div class="nlw-pie"><button type="button" class="aj">' + I.eng + 'Ajustes</button><span>Premium · <span class="js-version-corta">v2.18.9</span></span></div>' +
        '<div class="nlw-velo"></div><div class="nlw-hoja"><h4>Elige tu IA<small>SIN CLAVES</small></h4>' + filas() + "</div>" +
        '<div class="nlw-ajus"><button type="button" class="volver">‹ Volver</button><h4 class="plata">Ajustes</h4><h5>TU IA</h5><div class="nlw-caja"><div class="nlw-fila"><b class="aj-ia">Claude Haiku 5.5</b><small>Incluida en tu plan · sin claves</small></div><div class="nlw-fila"><b>Plan Premium</b><small class="aj-q">Te quedan 600 preguntas este mes</small></div></div>' +
        '<h5>CÓMO CONTESTA</h5><div class="nlw-caja"><div class="nlw-fila"><b>Modo preciso</b><small>Piensa antes de contestar.</small><button type="button" class="nlw-sw" role="switch" aria-checked="true" aria-label="Modo preciso"></button></div><div class="nlw-fila"><b>Guardar capturas</b><small>Para revisar si algo falla.</small><button type="button" class="nlw-sw" role="switch" aria-checked="true" aria-label="Guardar capturas"></button></div></div></div>' +
        "</div></div>" +
        '<div class="nl-marco"><i></i></div>' +
        '<div class="so-tareas">' + '<button type="button" class="so-tb" data-abre="inicio" aria-label="Inicio">' + I.gota + "</button>" + tb("nav", I.nave, "Práctica") + tb("app", imgNL, "NO LIMIT") +
        '<div class="so-bandeja"><span>' + I.sube + '</span><button type="button" class="nl" data-nl aria-label="NO LIMIT activo" hidden>' + imgNL + "</button><span>" + I.wifi + "</span><span>" + I.son + '</span><span class="so-reloj"></span></div></div>' +
        '<div class="so-menu">' + I.gota + '<b>NO LIMIT</b><span>Archivo</span><span>Edición</span><span>Ventana</span><div class="der"><button type="button" class="nl" data-nl aria-label="NO LIMIT activo" hidden>' + imgNL + "</button>" + I.pila + I.wifi + '<span class="so-reloj2"></span></div></div>' +
        '<div class="so-dock">' + tb("nav", I.nave, "Práctica") + tb("app", imgNL, "NO LIMIT") + tb("bote", I.bote, "Papelera") + "</div>" +
        '<div class="so-inicio"><p>Ancladas</p><div><button type="button" data-abre="app">' + imgNL + 'NO LIMIT</button><button type="button" data-abre="nav">' + I.nave + 'Tarea</button><button type="button" data-abre="bote">' + I.bote + "Papelera</button></div></div>" +
        '<div class="so-ctx" hidden><button type="button" data-c="abrir">Abrir NO LIMIT</button><button type="button" data-c="detener">Detener</button></div>' +
        '<div class="so-toast"><img src="' + ICONO + '" alt=""><b>NO LIMIT está activo</b>Mantén el clic 1 segundo sobre la pregunta.</div>' +
        '<div class="nl-glo"></div><svg class="nl-anillo" viewBox="0 0 58 58"><circle class="f" cx="29" cy="29" r="24"/><circle class="v" cx="29" cy="29" r="24"/></svg><div class="nl-flecha">' + I.fle + "</div>" +
        '<div class="so-negro"><img src="' + MARCA + '" alt="" width="1400" height="592"></div>';
      el = {
        app: $('[data-vn="app"]', so), nav: $('[data-vn="nav"]', so), nlw: $(".nlw", so), ia: $(".nlw-ia", so), btn: $(".nlw-btn", so), ll: $(".nlw-btn .ll", so), neg: $(".nlw-btn .neg", so), tx: $(".nlw-btn .tx", so), an: $(".nlw-btn .an", so),
        haz: $(".nlw-btn .haz", so), est: $(".nlw-est span", so), ayu: $(".nlw-ayu", so), act: $(".nlw-act", so), velo: $(".nlw-velo", so), hoja: $(".nlw-hoja", so), ajus: $(".nlw-ajus", so), marco: $(".nl-marco", so), scan: $(".nl-marco i", so),
        fle: $(".nl-flecha", so), flesvg: $(".nl-flecha svg", so), ani: $(".nl-anillo", so), aniv: $(".nl-anillo .v", so), glo: $(".nl-glo", so), negro: $(".so-negro", so), toast: $(".so-toast", so), nls: $$("[data-nl]", so), ctx: $(".so-ctx", so),
        ini: $(".so-inicio", so), qz: $(".qz", so), d: $(".qz .d", so), sig: $(".qz-pie button", so), qay: $(".qz-pie span", so), filas: $$(".nlw-hoja button", so)
      };
      so.classList.toggle("mac", sis === "mac");
      so.classList.toggle("movil", G.movil);
      E = nuevoE();
      pregunta(0);
      eventos();
      hora();
    }
    var el = {};
    function casaApp() { return G.movil ? { x: 47, y: sis === "mac" ? 34 : 8, s: G.sApp } : { x: 118, y: sis === "mac" ? 36 : 9, s: sis === "mac" ? .94 : 1 }; }
    function casaNav() { return G.movil ? { x: 0, y: sis === "mac" ? 28 : 0, s: 1 } : { x: 506, y: sis === "mac" ? 44 : 22, s: 1 }; }
    function nuevoE() {
      var a = casaApp(), n = casaNav();
      return { app: { x: a.x, y: a.y, s: a.s, o: 1, ver: 1 }, nav: { x: n.x, y: n.y, s: 1, o: 1, ver: 1 }, hoja: 0, sobre: -1, ia: ultimaIA, lleno: 0, anillo: 0, on: 0, bandeja: 0, toast: 0,
        f: { x: G.W * .62, y: G.H * .72, o: 0, ap: 0 }, hold: 0, holdO: 0, marco: 0, mo: 0, scan: 0, glo: "", gx: 0, gy: 0, go: 0, negro: 0, est: "", ayu: "" };
    }
    function hora() {
      var d = new Date(), h = d.getHours(), m = ("0" + d.getMinutes()).slice(-2), t = ((h + 11) % 12 + 1) + ":" + m + (h < 12 ? " a. m." : " p. m.");
      var r = $(".so-reloj", so), r2 = $(".so-reloj2", so);
      if (r) r.innerHTML = t + "<br>" + ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear();
      if (r2) r2.textContent = t;
    }
    setInterval(hora, 20000);

    /* ------------------------------------------------------------ la pregunta */
    var NS = "http://www.w3.org/2000/svg";
    function sv(n, a, p) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }
    function gx(v) { return 120 + 20 * v; } function gy(v) { return 120 - 20 * v; }
    function pregunta(i) {
      qi = i; contestada = false;
      var p = PREG[i], top = $(".qz-top", so);
      top.children[0].textContent = p.m; top.children[1].textContent = "Pregunta " + (i + 1) + " de " + PREG.length;
      el.d.innerHTML = "<h4></h4>"; el.d.firstChild.textContent = p.q;
      if (p.o) {
        var ul = document.createElement("ul"); if (p.c) ul.className = "dos";
        p.o.forEach(function (t) { var li = document.createElement("li"); li.innerHTML = "<i></i><span></span>"; li.lastChild.textContent = t; ul.appendChild(li); });
        el.d.appendChild(ul);
      } else if (p.g) {
        var s = sv("svg", { viewBox: "0 0 240 240", "class": "qz-plano" }, el.d), k, t;
        for (k = -5; k <= 5; k++) { sv("line", { "class": "g", x1: gx(k), y1: gy(5.5), x2: gx(k), y2: gy(-5.5) }, s); sv("line", { "class": "g", x1: gx(-5.5), y1: gy(k), x2: gx(5.5), y2: gy(k) }, s); }
        sv("line", { "class": "e", x1: gx(-5.7), y1: 120, x2: gx(5.7), y2: 120 }, s); sv("line", { "class": "e", x1: 120, y1: gy(5.7), x2: 120, y2: gy(-5.7) }, s);
        for (k = -4; k <= 4; k += 2) { if (!k) continue; t = sv("text", { x: gx(k), y: 132, "text-anchor": "middle" }, s); t.textContent = String(k).replace("-", "−"); t = sv("text", { x: 114, y: gy(k) + 3, "text-anchor": "end" }, s); t.textContent = String(k).replace("-", "−"); }
        sv("g", { "class": "tz" }, s);
      } else {
        var c = document.createElement("div"); c.className = "qz-campo" + (p.l ? " largo" : ""); c.innerHTML = "<span>Escribe tu respuesta</span>"; el.d.appendChild(c);
        if (p.n) { var n = document.createElement("p"); n.className = "qz-nota"; n.textContent = p.n; el.d.appendChild(n); }
      }
      el.sig.classList.remove("ver");
      ayudaQ();
    }
    function ayudaQ() { el.qay.textContent = contestada ? "Contestada por NO LIMIT" : E && E.on ? "Mantén el clic 1 segundo sobre la pregunta" : ""; }
    function pos(n, fx, fy) {      // centro de un elemento en medidas del escritorio
      var a = n.getBoundingClientRect(), b = so.getBoundingClientRect(), k = b.width / G.W || 1;
      return { x: (a.left - b.left) / k + a.width / k * (fx == null ? .5 : fx), y: (a.top - b.top) / k + a.height / k * (fy == null ? .5 : fy), w: a.width / k, h: a.height / k };
    }
    /* sin medir en pantalla (la película corre con la laptop girada): posiciones por offset */
    function posOff(n, vent) {
      var x = 0, y = 0, e = n, tope = vent === "app" ? el.app : el.nav; while (e && e !== tope) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
      var c = vent === "app" ? casaApp() : casaNav(); return { x: c.x + (x + n.offsetWidth / 2) * c.s, y: c.y + (y + n.offsetHeight / 2) * c.s, w: n.offsetWidth * c.s, h: n.offsetHeight * c.s, l: c.x + x * c.s, t: c.y + y * c.s };
    }
    function bandejaPos() { return sis === "mac" ? { x: G.W - (G.movil ? 128 : 150), y: 14 } : { x: G.W - (G.movil ? 172 : 178), y: G.H - 24 }; }

    /* ------------------------------------------------------------ el único pintor */
    var previo = {};
    function pon(k, v, f) { if (previo[k] !== v) { previo[k] = v; f(v); } }
    function pinta() {
      ["app", "nav"].forEach(function (k) {
        var w = E[k], e = el[k];
        e.style.transform = "translate(" + w.x.toFixed(2) + "px," + w.y.toFixed(2) + "px) scale(" + w.s.toFixed(4) + ")";
        e.style.opacity = w.o.toFixed(3);
        pon(k + "ver", w.ver && w.o > .004 ? 1 : 0, function (v) { e.hidden = !v; $$('[data-abre="' + k + '"]', so).forEach(function (b) { if (b.classList.contains("so-tb")) b.classList.toggle("abierta", !!v); }); });
      });
      var h = E.hoja;
      el.hoja.style.transform = "translateY(" + ((1 - h) * 570).toFixed(1) + "px)"; el.velo.style.opacity = (h * .9).toFixed(3);
      pon("hv", h > .002, function (v) { el.hoja.style.visibility = v ? "visible" : "hidden"; el.velo.style.pointerEvents = v ? "auto" : "none"; });
      pon("sobre", E.sobre, function (v) { el.filas.forEach(function (f, i) { f.classList.toggle("sobre", i === v); }); });
      pon("ia", E.ia, function (i) {
        var m = IAS[i]; $(".nlw-sello", el.ia).textContent = m[2]; $("small", el.ia).textContent = m[0]; $("b", el.ia).textContent = m[1]; $(".aj-ia", so).textContent = (m[0] === "ChatGPT" ? "" : m[0] + " ") + m[1];
        el.filas.forEach(function (f, j) { f.classList.toggle("elegida", j === i); });
      });
      pon("quedan", quedan, function (n) { $("em", el.ia).textContent = "Te quedan " + n; $(".aj-q", so).textContent = "Te quedan " + n + " preguntas este mes"; });
      var l = E.lleno;
      el.ll.style.clipPath = "inset(0 " + ((1 - l) * 100).toFixed(2) + "% 0 0 round 29px)"; el.neg.style.clipPath = "inset(0 " + ((1 - l) * 100).toFixed(2) + "% 0 0)";
      el.an.style.opacity = E.anillo > 0 && E.anillo < 1 ? (1 - E.anillo).toFixed(3) : 0; el.an.style.transform = "scale(" + (1 + .28 * E.anillo).toFixed(3) + "," + (1 + .6 * E.anillo).toFixed(3) + ")";
      el.haz.style.opacity = (1 - l).toFixed(2);
      pon("on", E.on, function (v) { el.nlw.classList.toggle("on", !!v); });
      pon("tx", E.on > 1 ? "DETENER" : l > .98 ? "ACTIVO" : "INYECTAR", function (t) { el.tx.textContent = el.neg.textContent = t; });
      pon("est", E.est || (E.on ? "Activo" : "Apagado"), function (t) { el.est.textContent = t; });
      pon("ayu", E.ayu || (E.on ? "Mantén presionado el clic 1 s sobre la pregunta" : "Toca Inyectar y se esconde"), function (t) { el.ayu.textContent = t; });
      pon("band", E.bandeja > .02 ? 1 : 0, function (v) { el.nls.forEach(function (n) { n.hidden = !v; }); });
      if (E.bandeja > 0 && E.bandeja <= 1) el.nls.forEach(function (n) { n.style.transform = "scale(" + (E.bandeja < 1 ? (.6 + .4 * E.bandeja + .35 * Math.sin(Math.PI * E.bandeja)).toFixed(3) : 1) + ")"; });
      pon("toast", E.toast ? 1 : 0, function (v) { el.toast.classList.toggle("ver", !!v); });
      var f = E.f;
      el.fle.style.transform = "translate(" + (f.x - 3).toFixed(1) + "px," + (f.y - 2.5).toFixed(1) + "px)"; el.fle.style.opacity = f.o.toFixed(2); el.flesvg.style.transform = f.ap ? "scale(.84)" : "";
      el.ani.style.opacity = E.holdO.toFixed(2); el.ani.style.transform = "translate(" + f.x.toFixed(1) + "px," + f.y.toFixed(1) + "px) scale(" + (1.18 - .18 * E.holdO).toFixed(3) + ")"; el.aniv.style.strokeDashoffset = (151 * (1 - E.hold)).toFixed(1);
      if (E.mo > 0) {
        var c = casaNav(), q = E.marcoR || { l: E.nav.x + 12, t: E.nav.y + 88, w: G.navW * E.nav.s - 24, h: (G.navH - 96) * E.nav.s }, m = E.marco, ox = E.mx == null ? f.x : E.mx, oy = E.my == null ? f.y : E.my;
        var L = mez(ox, q.l, m), T = mez(oy, q.t, m), Wm = q.w * m, Hm = q.h * m;
        el.marco.style.transform = "translate(" + L.toFixed(1) + "px," + T.toFixed(1) + "px)"; el.marco.style.width = Wm.toFixed(1) + "px"; el.marco.style.height = Hm.toFixed(1) + "px";
        el.scan.style.transform = "translateY(" + (E.scan * (Hm - 40) - 34).toFixed(1) + "px)"; el.scan.style.opacity = E.scan > 0 && E.scan < 1 ? 1 : 0;
      }
      el.marco.style.opacity = E.mo.toFixed(3);
      pon("glo", E.glo, function (t) { el.glo.textContent = t; });
      if (E.go > 0) { var an = el.glo.offsetWidth; el.glo.style.transform = "translate(" + lim(E.gx, 8, G.W - an - 10).toFixed(1) + "px," + lim(E.gy, 6, G.H - 92).toFixed(1) + "px) scale(" + (.94 + .06 * E.go).toFixed(3) + ")"; }
      el.glo.style.opacity = E.go.toFixed(2);
      el.negro.style.opacity = E.negro.toFixed(3);
      if (el.negro.firstChild) el.negro.firstChild.style.transform = "scale(" + (.9 + .1 * (1 - E.negro)).toFixed(3) + ")";
      pon("negroV", E.negro > .003, function (v) { el.negro.style.display = v ? "grid" : "none"; });
    }

    /* ------------------------------------------------------------ modo cine: todo sale de p */
    var cineOk = false, P = {};
    function prepararCine() {
      soltarTodo(); previo = {}; quedan = 600; ultimaIA = 6; E = nuevoE(); el.ajus.classList.remove("ver"); el.ini.classList.remove("ver"); el.ctx.hidden = true;
      el.act.innerHTML = '<li class="vacio">Aquí vas a ver lo que va contestando</li>'; pregunta(0);
      $$(".llama", so).forEach(function (n) { n.classList.remove("llama"); });
      el.app.style.zIndex = 12; el.nav.style.zIndex = 11;
      P.ia = posOff(el.ia, "app"); P.btn = posOff(el.btn, "app"); P.h4 = posOff($("h4", el.d), "nav"); P.op = posOff($$("li", el.d)[1], "nav");
      P.fila = function (i) { var c = casaApp(), h = el.hoja, f = el.filas[i]; return { x: c.x + (10 + f.offsetLeft + 150) * c.s, y: c.y + (34 + 42 + f.offsetTop + 23) * c.s }; };
      cineOk = true; libreListo = false;
    }
    yo.cine = function (p, encendida) {
      if (modo !== "cine" || !cineOk) { modo = "cine"; prepararCine(); }
      var e = E, a = casaApp(), i = P.ia, b = P.btn, inicio = { x: G.W * .60, y: G.H * .80 };
      e.negro = 1 - encendida;
      // 1. elegir la IA
      var filasV = [4, 1, 0], x = tramo(p, 0, 1), m1 = va(tramo(x, .06, .24)), h = sal(tramo(x, .28, .42)) * (1 - va(tramo(x, .80, .93)));
      var cu = x < .52 ? 0 : x < .64 ? 1 : 2, f0 = P.fila(filasV[0]), f1 = P.fila(filasV[1]), f2 = P.fila(filasV[2]);
      var px = mez(inicio.x, i.x + 40, m1), py = mez(inicio.y, i.y + 6, m1);
      var t0 = va(tramo(x, .40, .50)), t1 = va(tramo(x, .52, .60)), t2 = va(tramo(x, .64, .72));
      px = mez(px, f0.x, t0); py = mez(py, f0.y, t0); px = mez(px, f1.x, t1); py = mez(py, f1.y, t1); px = mez(px, f2.x, t2); py = mez(py, f2.y, t2);
      e.hoja = h; e.sobre = x > .46 && x < .82 ? filasV[cu] : -1; e.ia = x > .78 ? 0 : 6;
      var ap = (x > .255 && x < .285) || (x > .755 && x < .785);
      // 2. INYECTAR
      var y = p - 1, m2 = va(tramo(y, .05, .24)); px = mez(px, b.x + 34, m2); py = mez(py, b.y + 8, m2); ap = ap || (y > .27 && y < .31);
      e.lleno = va(tramo(y, .30, .58)); e.anillo = tramo(y, .58, .80); e.on = e.lleno > .995 ? (y > .86 ? 2 : 1) : 0;
      // 3. se guarda junto al reloj
      var w = p - 2, ir = va(tramo(w, .10, .52)), t = bandejaPos();
      e.app.x = mez(a.x, t.x, ir); e.app.y = mez(a.y, t.y, ir) - Math.sin(Math.PI * ir) * 40; e.app.s = mez(a.s, .03, ir); e.app.o = 1 - tramo(ir, .72, .98); e.app.ver = ir < .995 ? 1 : 0;
      e.bandeja = tramo(w, .46, .60); e.toast = w > .58 && w < .97 ? 1 : 0;
      // 4. mantener el clic
      var v = p - 3, m3 = va(tramo(v, .04, .20)), qx = P.h4.l + Math.min(P.h4.w * .42, 170), qy = P.h4.y + 4;
      px = mez(px, qx, m3); py = mez(py, qy, m3);
      e.hold = tramo(v, .22, .44); e.holdO = tramo(v, .20, .24) * (1 - tramo(v, .45, .49)); ap = ap || (v > .21 && v < .45);
      e.mx = qx; e.my = qy; e.marco = sal(tramo(v, .45, .54)); e.mo = v > .45 ? 1 - tramo(v, .70, .76) : 0; e.scan = va(tramo(v, .53, .67));
      var m4 = va(tramo(v, .74, .86)); px = mez(px, P.op.l + 30, m4); py = mez(py, P.op.y + 3, m4); ap = ap || (v > .875 && v < .905);
      var ya = v > .89; $$("li", el.d)[1].classList.toggle("ok", ya); if (contestada !== ya) { contestada = ya; ayudaQ(); }
      e.glo = ya ? "Marcó: Canberra" : v > .66 ? "Pensando…" : "Leyendo la pantalla…"; e.go = (v > .50 && v < .76) || ya ? 1 : 0; e.gx = px + 20; e.gy = py + 26;
      e.f.x = px; e.f.y = py; e.f.o = encendida * tramo(p, .02, .06); e.f.ap = ap;
      pinta();
    };

    /* ------------------------------------------------------------ modo libre */
    function Cancelado() {}
    function nuevaFicha() { var f = { no: false, av: [] }; f.cancelar = function () { f.no = true; f.av.forEach(function (a) { a(); }); }; return f; }
    function espera(ms, f) { return new Promise(function (ok, mal) { if (f && f.no) return mal(new Cancelado()); var i = setTimeout(ok, reducido ? Math.min(ms, 60) : ms); if (f) f.av.push(function () { clearTimeout(i); mal(new Cancelado()); }); }); }
    function anima(ms, fn, f) {
      return new Promise(function (ok, mal) {
        var t0 = performance.now(), vivo = true; if (reducido) ms = 1;
        if (f) { if (f.no) return mal(new Cancelado()); f.av.push(function () { vivo = false; mal(new Cancelado()); }); }
        (function paso(t) { if (!vivo) return; var p = lim((t - t0) / ms, 0, 1); fn(p); pinta(); if (p < 1) requestAnimationFrame(paso); else ok(); })(performance.now());
      });
    }
    function soltarTodo() { if (ficha) { ficha.cancelar(); ficha = null; } ocupado = false; retenido = null; }
    yo.libre = function () {
      if (modo === "libre" && libreListo) return;
      modo = "libre"; cineOk = false; libreListo = true; soltarTodo(); previo = {}; ultimaIA = 6; quedan = 600;
      E = nuevoE(); E.app.ver = 0; E.app.o = 0; misiones = [0, 0, 0, 0]; el.act.innerHTML = '<li class="vacio">Aquí vas a ver lo que va contestando</li>';
      pregunta(0); if (G.movil) { E.nav.ver = 0; E.nav.o = 0; }
      pinta(); guia();
    };
    yo.modo = function () { return modo; };
    function mision(i) { if (misiones[i]) return; misiones[i] = 1; if (op.mision) op.mision(misiones.slice()); guia(); }
    yo.misiones = function () { return misiones.slice(); };
    function guia() {          // que sigue: se prende lo que hay que tocar
      $$(".llama", so).forEach(function (n) { n.classList.remove("llama"); });
      if (modo !== "libre") return;
      var n = null;
      if (!misiones[0]) n = $('.so-icono[data-abre="app"]', so); else if (E.app.ver && !misiones[1] && !E.on) n = el.ia; else if (E.app.ver && !E.on) n = el.btn;
      if (n) n.classList.add("llama");
      if (op.guia) op.guia(misiones.slice(), E);
    }
    function alFrente(k) { z += 1; el[k].style.zIndex = z; $$(".so-tb", so).forEach(function (b) { b.classList.toggle("enfoque", b.getAttribute("data-abre") === k); }); }
    function abrir(k) {
      el.ini.classList.remove("ver"); el.ctx.hidden = true;
      if (k === "inicio") { el.ini.classList.toggle("ver"); return; }
      if (k === "bote") { globo("La papelera está vacía", E.f.x + 14, E.f.y + 20, 1300); return; }
      var w = E[k], c = k === "app" ? casaApp() : casaNav();
      alFrente(k);
      if (w.ver && w.o > .9) return Promise.resolve();
      var desdeBandeja = k === "app" && E.on, t = bandejaPos(), w0 = desdeBandeja ? { x: t.x, y: t.y, s: .05 } : { x: c.x + 14, y: c.y + 22, s: c.s * .95 };
      w.ver = 1;
      var pr = anima(desdeBandeja ? 330 : 230, function (p) { var e = sal(p); w.x = mez(w0.x, c.x, e); w.y = mez(w0.y, c.y, e); w.s = mez(w0.s, c.s, e); w.o = Math.min(1, p * 2.2); });
      if (k === "app") pr.then(function () { mision(0); });
      return pr;
    }
    function cerrar(k, aBandeja) {
      var w = E[k], x0 = w.x, y0 = w.y, s0 = w.s, t = bandejaPos();
      if (k === "app") { E.hoja = 0; el.ajus.classList.remove("ver"); }
      return anima(aBandeja ? 420 : 170, function (p) {
        var e = aBandeja ? va(p) : sal(p);
        if (aBandeja) { w.x = mez(x0, t.x, e); w.y = mez(y0, t.y, e) - Math.sin(Math.PI * e) * 40; w.s = mez(s0, .03, e); w.o = 1 - tramo(e, .7, 1); }
        else { w.s = s0 * (1 - .05 * e); w.x = x0 + 9 * e; w.y = y0 + 14 * e; w.o = 1 - e; }
      }).then(function () { w.ver = 0; w.o = 0; pinta(); guia(); });
    }
    var gloT;
    function globo(t, x, y, ms) { clearTimeout(gloT); E.glo = t; E.gx = x; E.gy = y; E.go = 1; pinta(); if (ms) gloT = setTimeout(function () { E.go = 0; pinta(); }, ms); }
    function actividad(t) {
      var v = $(".vacio", el.act); if (v) v.remove();
      var li = document.createElement("li"), d = new Date(); li.innerHTML = "<time></time><span></span>"; li.firstChild.textContent = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); li.lastChild.textContent = t;
      el.act.insertBefore(li, el.act.firstChild); while (el.act.children.length > 4) el.act.lastChild.remove();
    }
    function hoja(ver) { return anima(ver ? 300 : 210, function (p) { var e = ver ? sal(p) : 1 - va(p); E.hoja = e; }); }
    async function inyectar() {
      if (ocupado) return;
      if (E.on) { await anima(260, function (p) { E.lleno = 1 - sal(p); }); E.on = 0; E.bandeja = 0; pinta(); ayudaQ(); guia(); return; }
      ocupado = true;
      $$(".llama", so).forEach(function (n) { n.classList.remove("llama"); });
      await anima(500, function (p) { E.lleno = va(p); });
      E.on = 1; await anima(450, function (p) { E.anillo = sal(p); }); E.anillo = 0; E.on = 2;
      await espera(240);
      ocupado = false;
      var c = cerrar("app", true); setTimeout(function () { anima(260, function (p) { E.bandeja = p; }); }, 330);
      await c;
      E.bandeja = 1; E.toast = 1; pinta(); setTimeout(function () { E.toast = 0; pinta(); }, 3200);
      if (!E.nav.ver) await abrir("nav"); else alFrente("nav");
      mision(1); mision(2); ayudaQ();
    }
    /* el recorrido de una pregunta, como lo hace la app */
    async function contestar(x, y) {
      if (ocupado || contestada) return;
      ocupado = true; var f = ficha = nuevaFicha(), p = PREG[qi], n = E.nav;
      so.classList.add("trabaja");
      try {
        E.mx = x; E.my = y; E.mo = 1; E.f.x = x; E.f.y = y; E.f.o = 1; E.marcoR = null;
        await anima(300, function (t) { E.marco = sal(t); }, f);
        globo("Leyendo la pantalla…", x + 20, y + 26); E.est = "Leyendo la pantalla…";
        await anima(720, function (t) { E.scan = va(t); }, f); E.scan = 0;
        globo("Pensando la respuesta…", x + 20, y + 26); E.est = "Pensando la respuesta…";
        await espera(560, f);
        await anima(160, function (t) { E.mo = 1 - t; E.go = 1 - t; }, f);
        var dest = [], hecho = "";
        if (p.g) p.g.forEach(function (q) { var s = pos($(".qz-plano", el.d), 0, 0), k = s.w / 240; dest.push({ x: s.x + gx(q[0]) * k, y: s.y + gy(q[1]) * k, q: q }); });
        else if (p.c) p.c.forEach(function (i) { var li = $$("li", el.d)[i], s = pos(li, .1, .55); s.n = li; dest.push(s); });
        else if (p.o) { var li = $$("li", el.d)[p.b], s = pos(li, .07, .55); s.n = li; dest.push(s); }
        else { var ca = $(".qz-campo", el.d), s2 = pos(ca, .22, .5); s2.n = ca; dest.push(s2); }
        E.est = "Contestando…";
        for (var i = 0; i < dest.length; i++) {
          var d = dest[i], x0 = E.f.x, y0 = E.f.y, dx = d.x - x0, dy = d.y - y0, L = Math.hypot(dx, dy) || 1, cur = Math.min(60, L * .2);
          await anima(i ? 340 : 470, function (t) { var e = va(t); E.f.x = x0 + dx * e - dy / L * cur * Math.sin(Math.PI * e); E.f.y = y0 + dy * e + dx / L * cur * Math.sin(Math.PI * e) * .4; }, f);
          E.f.ap = 1; pinta(); await espera(110, f); E.f.ap = 0;
          if (p.g) {
            var tz = $(".tz", el.d); sv("circle", { "class": "p", cx: gx(d.q[0]), cy: gy(d.q[1]), r: 4.6 }, tz);
            if (i === dest.length - 1) { var r = sv("line", { "class": "r", x1: gx(-3.75), y1: gy(-5.5), x2: gx(1.75), y2: gy(5.5) }, tz), lr = Math.hypot(110, 220); r.style.strokeDasharray = lr; await anima(430, function (t) { r.style.strokeDashoffset = lr * (1 - sal(t)); }, f); }
            hecho = p.h;
          } else if (p.o) { d.n.classList.add("ok"); hecho = p.c ? "Marcó 2: " + p.c.map(function (k) { return p.o[k]; }).join(" y ") : "Marcó: " + p.o[p.b]; }
          else {
            d.n.classList.add("va"); d.n.innerHTML = "<b style='font-weight:480'></b><i></i>";
            for (var c = 1; c <= p.a.length; c += p.l ? 3 : 1) { d.n.firstChild.textContent = p.a.slice(0, c); await espera(p.l ? 16 : 52, f); }
            d.n.innerHTML = ""; d.n.textContent = p.a; d.n.classList.remove("va"); if (p.n) $(".qz-nota", el.d).classList.add("ver");
            hecho = p.l ? "Escribió la respuesta (" + p.a.split(" ").length + " palabras)" : "Escribió: " + p.a;
          }
        }
        contestada = true; quedan = Math.max(0, quedan - IAS[E.ia][4]); actividad(hecho); globo(hecho, E.f.x + 20, E.f.y + (p.n ? 58 : p.l ? 74 : 26), 2300); el.sig.classList.add("ver"); ayudaQ(); mision(3);
        if (op.contesto) op.contesto(qi);
      } catch (er) {
        if (!(er instanceof Cancelado)) throw er;
        E.mo = 0; E.scan = 0; E.go = 0;
      } finally { ocupado = false; ficha = null; E.est = ""; so.classList.remove("trabaja"); pinta(); }
    }
    function siguiente() {
      if (ocupado) return; el.sig.classList.remove("ver"); E.go = 0; pinta();
      el.d.classList.add("sale");
      setTimeout(function () { pregunta((qi + 1) % PREG.length); el.d.className = "d entra"; void el.d.offsetWidth; el.d.className = "d"; }, reducido ? 0 : 200);
    }
    yo.siguiente = siguiente;
    /* "Hazlo por mí": la flecha hace todo el recorrido */
    yo.solo = async function () {
      if (ocupado || modo !== "libre") return;
      var f = nuevaFicha(); ficha = f; yo.enSolo = true;
      async function ir(n, fx, fy) { var d = pos(n, fx, fy), x0 = E.f.x, y0 = E.f.y; E.f.o = 1; await anima(520, function (t) { var e = va(t); E.f.x = mez(x0, d.x, e); E.f.y = mez(y0, d.y, e); }, f); E.f.ap = 1; pinta(); await espera(130, f); E.f.ap = 0; pinta(); }
      try {
        if (contestada) { await ir(el.sig); siguiente(); await espera(420, f); }
        if (!E.on) {
          if (!E.app.ver) { await ir($('.so-icono[data-abre="app"]', so)); await abrir("app"); await espera(300, f); }
          await ir(el.ia, .6); await hoja(true); var j = 0; await ir(el.filas[j], .4); E.ia = j; ultimaIA = j; pinta(); await espera(140, f); await hoja(false); mision(1); await espera(200, f);
          await ir(el.btn); ficha = null; await inyectar(); ficha = f; await espera(420, f);
        }
        if (!E.nav.ver) await abrir("nav");
        await ir($("h4", el.d), .3); E.f.ap = 1; E.holdO = 1; await anima(1000, function (t) { E.hold = t; }, f); E.holdO = 0; E.f.ap = 0; ficha = null; await contestar(E.f.x, E.f.y);
      } catch (e) { if (!(e instanceof Cancelado)) throw e; } finally { yo.enSolo = false; }
    };

    /* ------------------------------------------------------------ mouse y dedo */
    function log(ev) { var r = so.getBoundingClientRect(), k = r.width / G.W || 1; return { x: (ev.clientX - r.left) / k, y: (ev.clientY - r.top) / k }; }
    function eventos() {
      so.onclick = function (ev) {
        if (modo !== "libre") return; if (tragar) { tragar = false; ev.preventDefault(); return; }
        if (yo.enSolo) return;
        var t = ev.target, b;
        if (!t.closest(".so-inicio") && !t.closest('[data-abre="inicio"]')) el.ini.classList.remove("ver");
        if (!t.closest(".so-ctx")) el.ctx.hidden = true;
        if ((b = t.closest("[data-abre]"))) {
          var k = b.getAttribute("data-abre");
          if (b.classList.contains("so-icono")) { $$(".so-icono", so).forEach(function (o) { o.classList.toggle("sel", o === b); }); }
          abrir(k); return;
        }
        if (t.closest("[data-nl]")) { abrir("app"); return; }
        if ((b = t.closest("[data-c]"))) { el.ctx.hidden = true; if (b.getAttribute("data-c") === "abrir") abrir("app"); else if (E.on) inyectar(); return; }
        if ((b = t.closest("[data-v]"))) { var v = t.closest(".vn").getAttribute("data-vn"); if (b.getAttribute("data-v") !== "nada") cerrar(v, v === "app" && E.on); return; }
        if (t.closest(".vn")) alFrente(t.closest(".vn").getAttribute("data-vn"));
        if (t.closest(".nlw-ajus .volver")) { el.ajus.classList.remove("ver"); return; }
        if ((b = t.closest(".nlw-sw"))) { b.setAttribute("aria-checked", b.getAttribute("aria-checked") !== "true" ? "true" : "false"); return; }
        if (t.closest(".aj")) { el.ajus.classList.add("ver"); return; }
        if ((b = t.closest("[data-ia]"))) { E.ia = ultimaIA = +b.getAttribute("data-ia"); pinta(); if (IAS[E.ia][4] > 1) actividad(IAS[E.ia][1] + ": cada pregunta cuenta x" + IAS[E.ia][4]); hoja(false).then(function () { mision(1); }); return; }
        if (t.closest(".nlw-velo")) { hoja(false); return; }
        if (t.closest(".nlw-ia")) { hoja(true); return; }
        if (t.closest(".nlw-btn")) { inyectar(); return; }
        if (t.closest(".qz-pie button")) { siguiente(); return; }
      };
      so.oncontextmenu = function (ev) { ev.preventDefault(); if (modo === "libre" && ev.target.closest("[data-nl]")) { var l = log(ev); el.ctx.style.left = lim(l.x - 150, 4, G.W - 190) + "px"; el.ctx.style.top = (sis === "mac" ? 34 : G.H - 132) + "px"; el.ctx.hidden = false; } };
      so.onpointerdown = function (ev) {
        if (modo !== "libre" || yo.enSolo || (ev.pointerType === "mouse" && ev.button !== 0)) return;
        tragar = false; var l = log(ev), t = ev.target; E.f.x = l.x; E.f.y = l.y; E.f.ap = 1; pinta();
        var tit = t.closest(".vn-tit");
        if (tit && !t.closest("button") && !G.movil) { var k = tit.parentNode.getAttribute("data-vn"); alFrente(k); retenido = { que: "vent", k: k, x: l.x - E[k].x, y: l.y - E[k].y }; try { so.setPointerCapture(ev.pointerId); } catch (e) {} return; }
        if (t.closest(".qz") && !t.closest("button") && !ocupado) {
          if (contestada) return;
          var r = retenido = { que: "clic", x: l.x, y: l.y, vivo: true, tactil: ev.pointerType !== "mouse" };
          E.hold = 0; E.holdO = 1; var fh = r.f = nuevaFicha();
          anima(1000, function (p) { E.hold = p; }, fh).then(function () {
            if (!r.vivo) return; r.vivo = false; retenido = null; tragar = true; E.holdO = 0; E.f.ap = 0;
            if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
            if (!E.on) { globo(E.app.ver ? "Primero toca INYECTAR" : "NO LIMIT está apagado: ábrela y toca INYECTAR", r.x + 18, r.y + 22, 2200); guia(); return; }
            contestar(r.x, r.y);
          }, function () { E.holdO = 0; pinta(); });
        }
      };
      so.onpointermove = function (ev) {
        if (modo !== "libre") return; var l = log(ev);
        if (retenido && retenido.que === "vent") { E[retenido.k].x = lim(l.x - retenido.x, -260, G.W - 90); E[retenido.k].y = lim(l.y - retenido.y, sis === "mac" ? 28 : 0, G.H - 90); }
        if (retenido && retenido.que === "clic" && Math.max(Math.abs(l.x - retenido.x), Math.abs(l.y - retenido.y)) > 14) dejar();
        if (!ocupado && !yo.enSolo && ev.pointerType === "mouse") { E.f.x = l.x; E.f.y = l.y; E.f.o = 1; pinta(); }
      };
      function dejar(corto) {
        if (retenido && retenido.que === "clic" && retenido.vivo) { retenido.vivo = false; retenido.f.cancelar(); if (corto) globo("Mantén el clic 1 segundo", retenido.x + 18, retenido.y + 22, 1500); }
        retenido = null; E.f.ap = 0; pinta();
      }
      so.onpointerup = function () { dejar(true); }; so.onpointercancel = function () { dejar(false); };
      so.onpointerenter = function (ev) { dentro = true; if (ev.pointerType === "mouse" && modo === "libre" && !yo.enSolo) { E.f.o = 1; pinta(); } };
      so.onpointerleave = function (ev) { dentro = false; if (ev.pointerType === "mouse" && modo === "libre" && !ocupado && !yo.enSolo) { E.f.o = 0; pinta(); } dejar(false); };
    }
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && modo === "libre" && ficha && ocupado) { ficha.cancelar(); globo("Cancelado", E.f.x + 18, E.f.y + 22, 1200); } });
    yo.sistema = function (s) { if (s === sis) return; sis = s; var m = modo; soltarTodo(); armar(); cineOk = false; libreListo = false; if (m === "libre") yo.libre(); };
    yo.sis = function () { return sis; };

    /* ------------------------------------------------------------ la carcasa */
    yo.medir = function (movil) {
      var g = movil ? { W: 430, H: 600, movil: true, sApp: .855, navW: 430, navH: 552 } : { W: 1120, H: 700, movil: false, sApp: 1, navW: 592, navH: 606 };
      if (G && G.movil === g.movil) return G;
      G = g; so.style.width = G.W + "px"; so.style.height = G.H + "px"; B = movil ? 11 : 15; D = movil ? 250 : 400;
      var LW = G.W + B * 2, LH = G.H + B * 2 + 4;
      tapa.style.cssText = "width:" + LW + "px;height:" + LH + "px;left:" + (-LW / 2) + "px;top:" + (-LH) + "px";
      panta.style.cssText = "left:" + B + "px;top:" + (B + 2) + "px;width:" + G.W + "px;height:" + G.H + "px";
      base.style.cssText = "width:" + LW + "px;height:" + D + "px;left:" + (-LW / 2) + "px;top:0;transform:rotateX(90deg)";
      canto.style.cssText = "width:" + LW + "px;height:15px;left:" + (-LW / 2) + "px;top:0;transform:translateZ(" + D + "px)";
      G.LW = LW; G.LH = LH; kbAnt = ""; armar(); var nv = el.nav; nv.style.width = G.navW + "px"; nv.style.height = G.navH + "px"; el.app.style.transformOrigin = el.nav.style.transformOrigin = "0 0"; el.app.style.left = el.app.style.top = nv.style.left = nv.style.top = "0";
      cineOk = false; libreListo = false;
      return G;
    };
    var armar0 = armar;
    armar = function () { armar0(); var nv = el.nav; nv.style.width = G.navW + "px"; nv.style.height = (G.navH - (sis === "mac" ? 28 : 0)) + "px"; [el.app, nv].forEach(function (n) { n.style.transformOrigin = "0 0"; n.style.left = n.style.top = "0"; }); previo = {}; };
    /* x, y: donde va la bisagra; k: escala; tapa: 0 cerrada, 1 abierta; ojo: que tan de arriba se ve */
    yo.colocar = function (c) {
      lap.style.transform = "translate(" + c.x.toFixed(1) + "px," + c.y.toFixed(1) + "px)";
      lap.style.perspectiveOrigin = "0 " + (-c.ojo * c.k).toFixed(0) + "px";
      cuerpo.style.transform = "scale3d(" + c.k.toFixed(4) + "," + c.k.toFixed(4) + "," + c.k.toFixed(4) + ") rotateX(" + (c.rx || 0).toFixed(2) + "deg) rotateY(" + (c.ry || 0).toFixed(2) + "deg)" + (c.zc ? " translateZ(" + (-c.zc).toFixed(1) + "px)" : "");
      tapa.style.transform = "rotateX(" + (-90 * (1 - c.tapa)).toFixed(2) + "deg)";
      // cerrada, la base mide lo mismo que la tapa; al abrir se acorta (nadie lo ve: la tapa la cubre) para que la pantalla sea la que mande
      var fondo = D + (G.LH - 4 - D) * (1 - lim(c.tapa * 2.4, 0, 1)), kb = (fondo / D).toFixed(4);
      if (kb !== kbAnt) { kbAnt = kb; base.style.transform = "rotateX(90deg) scaleY(" + kb + ")"; canto.style.transform = "translateZ(" + fondo.toFixed(1) + "px)"; }
      lap.style.visibility = c.ver === false ? "hidden" : "visible";
      pose = c; if (maq) maq.cuadro(c);
    };
    /* el lienzo de la carcasa: w y h en px de CSS */
    yo.lienzo = function (w, h, cal) { if (!maq) return; lienzo.style.width = w + "px"; lienzo.style.height = h + "px"; maq.medir({ LW: G.LW, LH: G.LH, D: D, B: B, movil: G.movil }, w, h, cal); if (pose) maq.cuadro(pose); };
    yo.maq = function () { return maq; };
    yo.G = function () { return G; };
    yo.esc = function () { return E; };
    yo.pinta = pinta;
    return yo;
  };
})();
