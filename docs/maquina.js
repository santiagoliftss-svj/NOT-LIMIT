/* NO LIMIT · maquina.js
   La laptop de la portada, en 3D de verdad (WebGL2, sin librerías): cuerpo de aluminio con grosor y filos redondeados, teclado con
   sus teclas y letras, trackpad, bocinas, bisagra, puertos y vidrio negro alrededor de la pantalla. La pantalla en sí es la de lap.js
   (HTML que se puede usar): aquí se usan exactamente las mismas cuentas de perspectiva de CSS para que embonen al pixel.
     var m = new NLMaquina(canvas); m.medir({LW, LH, D, B, W, H, movil}); m.cuadro(pose)                                        */
(function () {
  "use strict";
  var GR = 13, HB = 32, PERS = 2100;                  // grosor de la tapa, de la base, y la perspectiva de .lap
  function lim(v, a, b) { return Math.min(b, Math.max(a, v)); }

  /* ------------------------------------------------------------------ piezas */
  /* losa redondeada: en el plano x-z, de y0 (arriba) a y1 (abajo; en CSS la y crece hacia abajo), esquinas r, filos fa y fb */
  function losa(S, cx, cz, hx, hz, y0, y1, r, fa, fb, seg, mat, pon) {
    var perfil = [], n = fa > 4 || fb > 4 ? 5 : 3, i, j, a;
    for (i = 0; i <= n; i++) { a = i / n * Math.PI / 2; perfil.push([fa * (1 - Math.sin(a)), y0 + fa * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a)]); }
    for (i = 0; i <= n; i++) { a = i / n * Math.PI / 2; perfil.push([fb * (1 - Math.cos(a)), y1 - fb * (1 - Math.sin(a)), Math.cos(a), Math.sin(a)]); }
    var borde = [], q = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (i = 0; i < 4; i++) for (j = 0; j <= seg; j++) { a = (i + j / seg) * Math.PI / 2; borde.push([q[i][0] * (hx - r), q[i][1] * (hz - r), Math.cos(a), Math.sin(a)]); }
    var N = borde.length, base = S.v.length / 7;
    function mete(x, y, z, nx, ny, nz) { if (pon) { var p = pon(x, y, z), m = pon(nx, ny, nz, true); S.v.push(p[0], p[1], p[2], m[0], m[1], m[2], mat); } else S.v.push(x, y, z, nx, ny, nz, mat); }
    perfil.forEach(function (p) { borde.forEach(function (b) { var rr = Math.max(0, r - p[0]); mete(cx + b[0] + b[2] * rr, p[1], cz + b[1] + b[3] * rr, b[2] * p[2], p[3], b[3] * p[2]); }); });
    for (i = 0; i < perfil.length - 1; i++) for (j = 0; j < N; j++) { var A = base + i * N + j, C = base + i * N + (j + 1) % N; S.i.push(A, C, A + N, C, C + N, A + N); }
    var t = S.v.length / 7; mete(cx, y0, cz, 0, -1, 0); mete(cx, y1, cz, 0, 1, 0);
    for (j = 0; j < N; j++) { var k = (j + 1) % N, u = base + (perfil.length - 1) * N; S.i.push(t, base + k, base + j, t + 1, u + j, u + k); }
  }
  function tubo(S, x0, x1, y, z, r, mat) {
    var n = 20, b = S.v.length / 7, i;
    for (i = 0; i <= n; i++) { var a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); S.v.push(x0, y + r * c, z + r * s, 0, c, s, mat, x1, y + r * c, z + r * s, 0, c, s, mat); }
    for (i = 0; i < n; i++) S.i.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
  }

  /* teclado en español de Latinoamérica: [letra, ancho]; el renglón se ajusta al ancho completo */
  var FILAS = [
    [["esc", 1.2], ["F1", 1], ["F2", 1], ["F3", 1], ["F4", 1], ["F5", 1], ["F6", 1], ["F7", 1], ["F8", 1], ["F9", 1], ["F10", 1], ["F11", 1], ["F12", 1], ["", 1.2]],
    [["|", 1], ["1", 1], ["2", 1], ["3", 1], ["4", 1], ["5", 1], ["6", 1], ["7", 1], ["8", 1], ["9", 1], ["0", 1], ["?", 1], ["¿", 1], ["<-", 1.6]],
    [["tab", 1.6], ["Q", 1], ["W", 1], ["E", 1], ["R", 1], ["T", 1], ["Y", 1], ["U", 1], ["I", 1], ["O", 1], ["P", 1], ["´", 1], ["+", 1], ["}", 1]],
    [["bloq", 1.85], ["A", 1], ["S", 1], ["D", 1], ["F", 1], ["G", 1], ["H", 1], ["J", 1], ["K", 1], ["L", 1], ["Ñ", 1], ["{", 1], ["intro", 1.75]],
    [["mayús", 1.35], ["<", 1], ["Z", 1], ["X", 1], ["C", 1], ["V", 1], ["B", 1], ["N", 1], ["M", 1], [",", 1], [".", 1], ["-", 1], ["mayús", 2.25]],
    [["fn", 1], ["ctrl", 1], ["win", 1], ["alt", 1.25], ["", 5.6], ["alt", 1.25], ["ctrl", 1], ["<", 1], ["^v", 1], [">", 1]]
  ];

  /* ------------------------------------------------------------------ sombreadores */
  var VS = "#version 300 es\n" +
    "in vec3 aP, aN; in float aM; uniform mat4 uMod; uniform vec4 uCam; uniform vec2 uLienzo; uniform float uFondo, uEspejo;\n" +
    "centroid out vec3 vP, vN, vL; flat out float vM;\n" +
    "void main(){ vec3 p = aP; if (aM < 9.5) p.z *= uFondo;\n" +                                   // (la base se alarga cuando está cerrada)
    "  vec4 w = uMod * vec4(p, 1.); vP = w.xyz; vL = aP; vN = mat3(uMod) * aN; vM = aM;\n" +
    "  float d = uCam.w, h = (d - w.z) / d; vec2 s = vec2(w.x, w.y - uCam.z) / h + vec2(uCam.x, uCam.y + uCam.z);\n" +
    "  if (uEspejo > 0.) s.y = 2. * uEspejo - s.y;\n" +
    "  gl_Position = vec4((s.x / uLienzo.x * 2. - 1.) * h, (1. - s.y / uLienzo.y * 2.) * h, -w.z / 4000. * h, h); }";

  var FS = "#version 300 es\nprecision highp float;\n" +
    "centroid in vec3 vP, vN, vL; flat in float vM; out vec4 o;\n" +
    "uniform vec4 uCam; uniform vec2 uLienzo; uniform vec2 uLuz; uniform float uDpr, uEspejo, uPrende, uAbre, uMovil; uniform vec4 uTapa, uTec, uRat; uniform vec3 uBase; uniform mat4 uPan; uniform sampler2D uLetras;\n" +
    // cajas de luz de un estudio oscuro; entre más áspero el material, más se difuminan
    "float caja(vec3 r, vec3 c, vec3 ux, vec3 uy, vec2 m, float b){ float t = dot(r, c); if (t < .02) return 0.; vec2 q = abs(vec2(dot(r, ux), dot(r, uy)) / t); vec2 s = 1. - smoothstep(m - b, m + b, q); return s.x * s.y * smoothstep(.02, .25, t); }\n" +
    "vec3 estudio(vec3 r, float a){\n" +
    "  float b = .035 + a * 1.05; vec3 c = mix(vec3(.010), vec3(.085,.085,.088), smoothstep(-.35 - a, 1. + a, r.y));\n" +
    "  float l = uLuz.x * .22;\n" +
    "  c += vec3(1.62,1.61,1.60) * caja(r, normalize(vec3(-.18 + l, .90, .42)), normalize(vec3(1.,0.,0.)), normalize(vec3(0.,-.42,.90)), vec2(.95,.30), b);\n" +
    "  c += vec3(1.15,1.15,1.17) * caja(r, normalize(vec3(-.88 + l, .22, .42)), normalize(vec3(.43,0.,.90)), vec3(0.,1.,0.), vec2(.13,.95), b * .8);\n" +
    "  c += vec3(.62,.62,.66) * caja(r, normalize(vec3(.92 + l, .10, .36)), normalize(vec3(-.36,0.,.93)), vec3(0.,1.,0.), vec2(.09,.85), b * .8);\n" +
    "  c += vec3(1.25,1.24,1.24) * caja(r, normalize(vec3(.10, .42, -.90)), vec3(1.,0.,0.), normalize(vec3(0.,.90,.42)), vec2(1.5,.20), b * .9);\n" +
    "  c += vec3(.34,.34,.35) * caja(r, normalize(vec3(.25 + l, -.06, .98)), vec3(1.,0.,0.), vec3(0.,1.,0.), vec2(.62,.055), b * .6);\n" +
    "  return c;\n}\n" +
    "float ruido(vec2 p){ return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }\n" +
    "float rr(vec2 p, vec2 m, float r){ vec2 q = abs(p) - m + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }\n" +
    // luz de la pantalla prendida sobre lo que tiene enfrente (difusa y reflejo borroso)
    "vec3 brillo(vec3 p, vec3 n, vec3 v, float a){\n" +
    "  if (uPrende < .01) return vec3(0.); vec3 q = (uPan * vec4(p, 1.)).xyz, m = mat3(uPan) * n, w = mat3(uPan) * v; vec3 c = vec3(uTapa.x * .12, -uTapa.y * .5, 0.) - q; float d = length(c); c /= d;\n" +
    "  float f = max(dot(normalize(m), c), 0.) * max(-c.z, 0.) / (1. + pow(d / (uTapa.y * .55), 2.));\n" +
    "  vec3 r = reflect(-normalize(w), normalize(m)); float e = 0.; if (r.z < -.02) { float t = -q.z / r.z; vec2 h = q.xy + r.xy * t; float b = 14. + t * a * 1.4; vec2 s = 1. - smoothstep(vec2(-b), vec2(b), abs(h - vec2(0., -uTapa.y * .5)) - uTapa.xy * .5); e = s.x * s.y * mix(.35, 1., smoothstep(-.1, .35, h.x / uTapa.x)); }\n" +
    "  return vec3(.95,.96,1.) * uPrende * (f * .85 + e * .30 * (1. - a * .6)); }\n" +
    "void main(){\n" +
    "  vec3 n = normalize(vN), ojo = vec3(0., uCam.z, uCam.w), v = normalize(ojo - vP); if (dot(n, v) < 0. && vM > 9.5) n = n; \n" +
    "  float mat = floor(vM + .5), asp = .29; vec3 f0 = vec3(.585,.583,.590), c, emi = vec3(0.); float dif = .30, ao = 1., px = max(fwidth(vL.x), fwidth(vL.z)) + .0001;\n" +
    "  bool metal = true;\n" +
    "  if (mat < 1.5) {\n" +                                                                          // base de aluminio
    "    float arriba = step(.9, -normalize(vN * vec3(1.)).y); vec2 p = vL.xz; bool cub = vL.y < 1.5;\n" +
    "    if (cub) {\n" +
    "      ao = mix(1., mix(.42, 1., smoothstep(0., uBase.z * .20, p.y)), uAbre);\n" +                // la tapa le tapa la luz junto a la bisagra
    "      float t = rr(p - uTec.xy, uTec.zw, 11.); float hondo = 1. - smoothstep(-px, px, t);\n" +
    "      ao *= mix(1., smoothstep(-1., 10., t) * .35 + .65, step(0., t));\n" +
    "      float g = abs(rr(p - uRat.xy, uRat.zw, 13.)); float raya = 1. - smoothstep(.7, .7 + px * 1.3, g); float den = 1. - smoothstep(-px, px, rr(p - uRat.xy, uRat.zw, 13.)); asp = mix(asp, .26, den); f0 *= mix(1., .93, den); ao *= 1. - raya * .62;\n" +
    // bocinas: puntitos a los lados del teclado
    "      if (uMovil < .5) { float bx = uTec.x + uTec.z, ax = abs(p.x); vec2 z = vec2(ax - (bx + uBase.x) * .5, p.y - uTec.y); float zona = 1. - smoothstep(0., 2., rr(z, vec2((uBase.x - bx) * .5 - 15., uTec.w), 6.)); vec2 h = mod(z + 3.6, 7.2) - 3.6; float pt = (1. - smoothstep(1.7 - px * .6, 1.7 + px * .6, length(h))); float lejos = smoothstep(2.2, 5.5, px); ao *= 1. - zona * mix(pt * .9, .17, lejos); }\n" +
    "      if (hondo > .5) { metal = false; f0 = vec3(.012); asp = .5; float som = smoothstep(0., 9., -t); ao = mix(.25, .6, som) * mix(1., .55, uAbre); }\n" +
    "    } else {\n" +                                                                                 // cantos: ranura para abrirla y puertos
    "      float fr = step(.6, vN.z); vec2 q = vec2(vL.x, vL.y); float mu = rr(vec2(q.x, q.y - 1.), vec2(62., 7.), 6.5); ao *= 1. - (1. - smoothstep(-px, px * 2., mu)) * .72 * step(uBase.z - 14., vL.z);\n" +
    "      if (abs(vL.x) > uBase.x - 9.) { float zz = vL.z; float a = rr(vec2(zz - uBase.z * .16, q.y - 15.), vec2(13., 4.6), 4.5), b = rr(vec2(zz - uBase.z * .24, q.y - 15.), vec2(13., 4.6), 4.5), e = rr(vec2(zz - uBase.z * .34, q.y - 15.), vec2(vL.x > 0. ? 20. : 5., 5.), 4.8); float h = min(min(a, b), e); float d = 1. - smoothstep(-.6, .8, h); ao *= 1. - d * .93; f0 *= 1. + .25 * (1. - smoothstep(0., 1.6, abs(h - 1.4))); }\n" +
    "      ao *= mix(1., .55, smoothstep(14., 32., vL.y)); }\n" +
    "  } else if (mat < 2.5) {\n" +                                                                   // teclas
    "    metal = false; f0 = vec3(.020); asp = .46; dif = .0; vec2 uv = (vL.xz - uTec.xy + uTec.zw) / (2. * uTec.zw); float le = -vN.y > .2 ? texture(uLetras, uv).r : 0.; ao = mix(1., mix(.45, 1., smoothstep(0., uBase.z * .30, vL.z)), uAbre);\n" +
    "    ao *= smoothstep(4.5, -3., vL.y) * .75 + .25; c = vec3(.0105,.0105,.0115); emi = vec3(.80,.82,.88) * le * mix(.42, .95, uPrende) * mix(.35, 1., uAbre);\n" +
    "  } else if (mat < 3.5) { if (uAbre < .12 && vL.y < 8.) discard; metal = false; f0 = vec3(.022); asp = .55; ao = .5; }\n" +              // bisagra y patas
    "  else if (mat < 10.5) { vec2 q = vL.xy; vec2 e = q / uTapa.xy + vec2(0., .5); float ba = smoothstep(-.95, .95, e.x * .9 - e.y * .55 - uLuz.x * .5); ao = mix(1.02, .46, ba); }\n" +   // tapa por atrás (lisa)
    "  else { metal = false; f0 = vec3(.045); asp = .05; float cam = length(vL.xy - vec2(0., -uTapa.y + uTapa.z * .56)); c = vec3(.0035); c += vec3(.010,.012,.022) * (1. - smoothstep(1.6, 2.6, cam)); c += vec3(.03) * (1. - smoothstep(.4, 1., abs(cam - 3.4))); emi = c; }\n" +
    "  asp = min(1., asp + length(fwidth(vN)) * .55);\n" +                                            // un filo más delgado que el pixel no debe parpadear
    "  vec3 u = vec3(n.x, -n.y, n.z), w = vec3(v.x, -v.y, v.z), r = reflect(-w, u); float nv = clamp(dot(n, v), 0., 1.), fre = pow(1. - nv, 5.);\n" +
    "  float gra = metal ? (ruido(vL.xz * 1.3 + vL.yy * .7) - .5) * .045 : (ruido(vL.xz * .9 + vL.yy) - .5) * .02;\n" +
    "  vec3 F = f0 + (max(vec3(1. - asp), f0) - f0) * fre;\n" +
    "  if (metal) { c = estudio(r, asp) * F * (1. + gra) + estudio(u, 1.) * f0 * dif * (1. + gra); }\n" +
    "  else c = (mat > 1.5 && mat < 2.5 ? c * (estudio(u, 1.) * 1.1 + .3) : vec3(0.)) + estudio(r, asp) * F * (1. + gra);\n" +
    "  if (mat < 2.5) c += brillo(vP, n, v, asp) * (metal ? f0 * .62 : vec3(.030));\n" +
    "  c = c * ao + emi;\n" +
    "  c = c * (1. + c * .18) / (1. + c * .42); c = pow(max(c, 0.), vec3(.4545)); c += (ruido(gl_FragCoord.xy) - .5) / 200.;\n" +
    "  float al = 1.; if (uEspejo > 0.) { float y = uLienzo.y - gl_FragCoord.y / uDpr; if (y < uEspejo) discard; al = .30 * exp(-(y - uEspejo) / 70.); }\n" +
    "  o = vec4(c * al, al); }";

  window.NLMaquina = function (canvas) {
    var yo = this, gl = null;
    try { gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" }); } catch (e) {}
    if (!gl) { yo.ok = false; return; }
    function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error("maquina.js: " + gl.getShaderInfoLog(x)); return x; }
    var P = gl.createProgram(), U = {}, G = null, va = null, nT = 0, nB = 0, tex = null, dpr = 1, W = 1, H = 1, ult = "", FB = null, RC = null, RD = null;
    gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(P, 0, "aP"); gl.bindAttribLocation(P, 1, "aN"); gl.bindAttribLocation(P, 2, "aM"); gl.linkProgram(P);
    if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error("maquina.js: " + gl.getProgramInfoLog(P));
    for (var i = 0, n = gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS); i < n; i++) { var nm = gl.getActiveUniform(P, i).name; U[nm] = gl.getUniformLocation(P, nm); }
    yo.ok = true;

    function letras(teclas, w, h) {               // las letras del teclado, dibujadas una vez en una textura
      var c = document.createElement("canvas"), g = c.getContext("2d"), k = Math.min(3, 2048 / w); c.width = Math.round(w * k); c.height = Math.round(h * k); g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height); g.scale(k, k); g.fillStyle = g.strokeStyle = "#fff"; g.textBaseline = "middle"; g.lineCap = g.lineJoin = "round";
      teclas.forEach(function (t) {
        var x = t.x, y = t.z, s = Math.min(t.w, t.d), L = t.l; if (!L) return; g.textAlign = "center"; g.lineWidth = s * .05;
        if (L === "<-") { g.beginPath(); g.moveTo(x + s * .26, y); g.lineTo(x - s * .24, y); g.moveTo(x - s * .06, y - s * .16); g.lineTo(x - s * .24, y); g.lineTo(x - s * .06, y + s * .16); g.stroke(); return; }
        if (L === "win") { [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { g.fillRect(x + (q[0] > 0 ? s * .02 : -s * .18), y + (q[1] > 0 ? s * .02 : -s * .18), s * .16, s * .16); }); return; }
        if (L === "^v") { [-1, 1].forEach(function (q) { g.beginPath(); g.moveTo(x, y + q * s * .30); g.lineTo(x - s * .10, y + q * s * .15); g.lineTo(x + s * .10, y + q * s * .15); g.fill(); }); return; }
        if (t.f && (L === "<" || L === ">")) { var q = L === "<" ? -1 : 1; g.beginPath(); g.moveTo(x + q * s * .12, y); g.lineTo(x - q * s * .07, y - s * .12); g.lineTo(x - q * s * .07, y + s * .12); g.fill(); return; }
        var larga = L.length > 1; g.font = (larga ? "500 " + (s * (t.fn ? .36 : .25)).toFixed(1) : "500 " + (s * .42).toFixed(1)) + "px Archivo, Arial, sans-serif"; g.fillText(L, x, y + s * .02);
      });
      if (tex) gl.deleteTexture(tex); tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      var an = gl.getExtension("EXT_texture_filter_anisotropic"); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    }

    /* bordes parejos: varias muestras por pixel en un lienzo aparte (el "antialias" del navegador se apaga solo en muchas laptops) */
    function suave(m) {
      if (!FB) { FB = gl.createFramebuffer(); RC = gl.createRenderbuffer(); RD = gl.createRenderbuffer(); }
      m = Math.min(m, gl.getParameter(gl.MAX_SAMPLES)); gl.bindRenderbuffer(gl.RENDERBUFFER, RC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, m, gl.RGBA8, canvas.width, canvas.height);
      gl.bindRenderbuffer(gl.RENDERBUFFER, RD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, m, gl.DEPTH_COMPONENT24, canvas.width, canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, FB); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, RC); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, RD);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("maquina.js: lienzo incompleto");
    }

    /* g: medidas de lap.js; w y h: el lienzo en px de CSS */
    yo.medir = function (g, w, h, cal) {
      dpr = Math.max(1.5, Math.min(window.devicePixelRatio || 1, w < 900 ? 2 : 1.75)) * (cal || 1); W = w; H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); ult = ""; suave(cal < .8 ? 2 : 4);
      if (G && G.LW === g.LW && G.D === g.D) return;
      G = { LW: g.LW, LH: g.LH, D: g.D, B: g.B, movil: g.movil };
      var hx = g.LW / 2, D = g.D, r = g.movil ? 24 : 30, S = { v: [], i: [] }, T = { v: [], i: [] };
      /* la base, con su teclado */
      losa(S, 0, D / 2, hx, D / 2, 0, HB, r, 2.4, 9, 10, 1);
      var kw = g.movil ? hx * .90 : hx * .80, kz0 = D * .105, kz1 = D * .575, tw = kw * 2, td = kz1 - kz0, teclas = [], alto = td / 5.62, z = 0; G.tec = [0, (kz0 + kz1) / 2, kw + 5, td / 2 + 5]; G.rat = [0, D * .785, g.movil ? hx * .46 : hx * .40, D * .165];
      FILAS.forEach(function (f, i) {
        var d = i ? alto : alto * .62, suma = f.reduce(function (a, t) { return a + t[1]; }, 0), x = -kw, hueco = g.movil ? 3.200 : 5.200;
        f.forEach(function (t) { var a = t[1] / suma * tw, mx = x + a / 2, mz = kz0 + z + d / 2; losa(S, mx, mz, a / 2 - hueco / 2, d / 2 - hueco / 2, -2.600, 5, g.movil ? 3 : 5.500, 1.300, .1, 4, 2); teclas.push({ l: t[0], x: mx + kw + 5, z: z + d / 2 + 5, w: a - hueco, d: d - hueco, fn: !i, f: i === 5 }); x += a; });
        z += d;
      });
      tubo(S, -hx * .80, hx * .80, .500, 1, 6, 3); [-1, 1].forEach(function (s) { losa(S, 0, D / 2 + s * D * .40, hx * .78, 9, HB - .5, HB + 4, 8, 1, 1.500, 4, 3); });
      nB = S.i.length;
      /* la tapa: aluminio por atrás, vidrio negro por delante (x, y, z como en CSS: de pie, con la bisagra en y = 0) */
      function parar(x, y, z) { return [x, -z, -y]; }                                             // (la losa se genera acostada)
      losa(T, 0, g.LH / 2, hx, g.LH / 2, 1.200, GR, r, .8, 5.500, 10, 10, function (x, y, z, dir) { return dir ? [x, -z, -y] : parar(x, y, z); });
      losa(T, 0, g.LH / 2, hx - 2.600, g.LH / 2 - 2.600, .15, 2.400, r - 2.600, .5, .1, 10, 11, function (x, y, z, dir) { return dir ? [x, -z, -y] : parar(x, y, z); });
      var b0 = S.v.length / 7, v = new Float32Array(S.v.concat(T.v)), ix = new Uint16Array(S.i.concat(T.i.map(function (k) { return k + b0; }))); nT = T.i.length;
      if (va) gl.deleteVertexArray(va); va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 28, a[2]); });
      letras(teclas, kw * 2 + 10, td + 10);
      if (document.fonts && document.fonts.load) document.fonts.load("500 20px Archivo").then(function () { letras(teclas, kw * 2 + 10, td + 10); ult = ""; }, function () {});
    };

    /* matrices 4x4 por columnas, en el mismo orden que las transformaciones de CSS */
    function mul(a, b) { var o = new Float32Array(16); for (var c = 0; c < 4; c++) for (var f = 0; f < 4; f++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + f] * b[c * 4 + k]; o[c * 4 + f] = s; } return o; }
    function esc(k) { return new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]); }
    function gx(g) { var a = g * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
    function gy(g) { var a = g * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
    function mov(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }
    function inv(m) {                            // rotación + escala pareja + traslado
      var k2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2], o = new Float32Array(16), i, j; for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) o[j * 4 + i] = m[i * 4 + j] / k2;
      for (i = 0; i < 3; i++) o[12 + i] = -(o[i] * m[12] + o[4 + i] * m[13] + o[8 + i] * m[14]); o[15] = 1; return o;
    }

    /* c: {x, y, k, tapa, ojo, rx, ry, zc, incl, luz, lx, espejo, ver} */
    yo.cuadro = function (c) {
      if (gl.isContextLost() || !G) return;
      var ver = c.ver !== false, llave = ver ? [c.x, c.y, c.k, c.tapa, c.ojo, c.rx, c.ry, c.zc, c.incl, c.luz, c.lx, c.espejo].map(function (q) { return (q || 0).toFixed(3); }).join() : "no"; if (llave === ult) return; ult = llave;
      gl.bindFramebuffer(gl.FRAMEBUFFER, ver ? FB : null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | (ver ? gl.DEPTH_BUFFER_BIT : 0)); if (!ver) return;
      var cu = mul(mul(mul(esc(c.k), gx(c.rx || 0)), gy(c.ry || 0)), mov(0, 0, -(c.zc || 0))), tapa = mul(cu, gx(-90 * (1 - c.tapa))), base = mul(cu, gx(-(c.incl || 0))), fondo = (G.D + (G.LH - G.D) * (1 - lim(c.tapa * 2.400, 0, 1))) / G.D;
      gl.useProgram(P); gl.bindVertexArray(va); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
      gl.uniform4f(U.uCam, c.x, c.y, -c.ojo * c.k, PERS); gl.uniform2f(U.uLienzo, W, H); gl.uniform1f(U.uDpr, dpr); gl.uniform2f(U.uLuz, c.lx || 0, 0); gl.uniform1f(U.uPrende, c.luz || 0); gl.uniform1f(U.uAbre, lim(c.tapa * 1.300, 0, 1)); gl.uniform1f(U.uMovil, G.movil ? 1 : 0); gl.uniform1f(U.uFondo, fondo);
      gl.uniform4f(U.uTapa, G.LW, G.LH, G.B, 0); gl.uniform4fv(U.uTec, G.tec); gl.uniform4fv(U.uRat, G.rat); gl.uniform3f(U.uBase, G.LW / 2, HB, G.D); gl.uniformMatrix4fv(U.uPan, false, inv(tapa)); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U.uLetras, 0);
      function pinta(esp) {
        gl.uniform1f(U.uEspejo, esp); gl.uniformMatrix4fv(U.uMod, false, base); gl.drawElements(gl.TRIANGLES, nB, gl.UNSIGNED_SHORT, 0); gl.uniformMatrix4fv(U.uMod, false, tapa); gl.drawElements(gl.TRIANGLES, nT, gl.UNSIGNED_SHORT, nB * 2);
      }
      if (c.espejo) { pinta(c.espejo); gl.clear(gl.DEPTH_BUFFER_BIT); }
      pinta(0);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, FB); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    };
    yo.gl = gl;
  };
})();
