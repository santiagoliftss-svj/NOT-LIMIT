/* NO LIMIT · cadena.js
   La cadena cubana de oro rosado, en 3D de verdad (WebGL2, sin librerías): eslabones torcidos y limados, broche de caja con
   diamantes y el dije del logo con relieve. La usan dos escenas:
     NLCadena.Amarre(canvas)    la cadena amarrada a la tarjeta de pago (de forma distinta en cada plan)
     NLCadena.Estreno(listo)    la animación al terminar de pagar
   Se baja hasta que alguien abre la ventana de pago (o regresa de pagar).                                                   */
(function () {
  "use strict";
  var NL = window.NLCadena = {}, BASE = (document.currentScript && document.currentScript.src || "").replace(/[^\/]*$/, "");
  function lim(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function mez(a, b, t) { return a + (b - a) * t; }
  function v3(x, y, z) { return [x, y, z]; }
  function sum(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function res(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function por(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function pun(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cru(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function uni(a) { var l = Math.sqrt(pun(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

  /* medidas del eslabón en "unidades"; una cadena de ancho A usa escala A / ANCHO */
  var EA = .86, EB = .60, ER = .33, TOR = 43 * Math.PI / 180, LIMA = .37, PASO = 1.09, ANCHO = 1.84;
  NL.PASO = PASO; NL.ANCHO = ANCHO;

  /* ------------------------------------------------------------------ piezas: [x, y, z, nx, ny, nz, extra] */
  function eslabon(nt, np) {
    var V = [], I = [], i, j;
    function cen(t) { var x = EA * Math.cos(t), y = EB * Math.sin(t), a = TOR * Math.cos(t); return [x, y * Math.cos(a), y * Math.sin(a)]; }
    for (i = 0; i <= nt; i++) {
      var t = i / nt * Math.PI * 2, c = cen(t), T = uni(res(cen(t + .01), cen(t - .01))), a = TOR * Math.cos(t), arr = [0, -Math.sin(a), Math.cos(a)], N = uni(cru(T, arr)), B = cru(N, T);
      for (j = 0; j <= np; j++) { var p = j / np * Math.PI * 2, n = sum(por(N, Math.cos(p)), por(B, Math.sin(p))), q = sum(c, por(n, ER)); V.push(q[0], q[1], q[2], n[0], n[1], n[2], pun(n, uni([c[0], c[1], c[2]]))); }
    }
    for (i = 0; i < nt; i++) for (j = 0; j < np; j++) { var k = i * (np + 1) + j; I.push(k, k + 1, k + np + 1, k + 1, k + np + 2, k + np + 1); }
    return { v: V, i: I };
  }
  function junta(D, S, M) { var b = D.v.length / 7; for (var i = 0; i < S.v.length; i += 7) { var p = M ? M(S.v[i], S.v[i + 1], S.v[i + 2], 1) : [S.v[i], S.v[i + 1], S.v[i + 2]], n = M ? M(S.v[i + 3], S.v[i + 4], S.v[i + 5], 0) : [S.v[i + 3], S.v[i + 4], S.v[i + 5]]; n = uni(n); D.v.push(p[0], p[1], p[2], n[0], n[1], n[2], S.v[i + 6]); } S.i.forEach(function (k) { D.i.push(k + b); }); return D; }
  function dona(R, r, ax, ay, nt, np) {
    var V = [], I = [], i, j;
    for (i = 0; i <= nt; i++) for (j = 0; j <= np; j++) { var t = i / nt * 6.28319, p = j / np * 6.28319, n = [Math.cos(t) * Math.cos(p), Math.sin(t) * Math.cos(p), Math.sin(p)]; V.push(Math.cos(t) * (R * ax + r * Math.cos(p)), Math.sin(t) * (R * ay + r * Math.cos(p)), r * Math.sin(p), n[0], n[1], n[2], Math.cos(p)); }
    for (i = 0; i < nt; i++) for (j = 0; j < np; j++) { var k = i * (np + 1) + j; I.push(k, k + 1, k + np + 1, k + 1, k + np + 2, k + np + 1); }
    return { v: V, i: I };
  }
  /* caja de filos redondos (superelipse en y-z, extruida en x con tapas curvas) */
  function caja(hx, hy, hz, r) {
    var V = [], I = [], n = 8, i, j, F = [];
    for (i = 0; i <= n; i++) { var a = i / n * Math.PI / 2; F.push([-hx + r * (1 - Math.cos(a)), r * (1 - Math.sin(a)), -Math.cos(a), Math.sin(a)]); }
    F = F.concat(F.slice().reverse().map(function (f) { return [-f[0], f[1], -f[2], f[3]]; }));
    var B = [], q = [[1, 1], [-1, 1], [-1, -1], [1, -1]], rr = r * 1.15;
    for (i = 0; i < 4; i++) for (j = 0; j <= 6; j++) { var b = (i + j / 6) * Math.PI / 2; B.push([q[i][0] * (hy - rr), q[i][1] * (hz - rr), Math.cos(b), Math.sin(b)]); }
    F.forEach(function (f) { B.forEach(function (b) { var m = rr - f[1]; V.push(f[0], b[0] + b[2] * m, b[1] + b[3] * m, f[2], b[2] * f[3], b[3] * f[3], 1); }); });
    var N = B.length; for (i = 0; i < F.length - 1; i++) for (j = 0; j < N; j++) { var k = i * N + j, l = i * N + (j + 1) % N; I.push(k, l, k + N, l, l + N, k + N); }
    [0, F.length - 1].forEach(function (f, w) { var c = V.length / 7; V.push(F[f][0], 0, 0, w ? 1 : -1, 0, 0, 1); B.forEach(function (b) { V.push(F[f][0], b[0] + b[2] * (rr - F[f][1]), b[1] + b[3] * (rr - F[f][1]), w ? 1 : -1, 0, 0, 1); }); for (j = 0; j < N; j++) I.push(c, c + 1 + j, c + 1 + (j + 1) % N); });
    return { v: V, i: I };
  }
  function bola(r) { var V = [], I = [], n = 12, m = 8; for (var i = 0; i <= m; i++) for (var j = 0; j <= n; j++) { var a = i / m * Math.PI, b = j / n * 6.28319, q = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]; V.push(q[0] * r, q[1] * r, q[2] * r, q[0], q[1], q[2], 1); } for (i = 0; i < m; i++) for (j = 0; j < n; j++) { var k = i * (n + 1) + j; I.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); } return { v: V, i: I }; }
  function vara(l, r) { var V = [], I = []; for (var i = 0; i <= 10; i++) for (var s = -1; s < 2; s += 2) { var a = i / 10 * 6.28319; V.push(s * l, Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a), Math.sin(a), 1); } for (i = 0; i < 10; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); return { v: V, i: I }; }
  function broche() {
    var D = { v: [], i: [] }; junta(D, caja(1.34, 1.05, .50, .16)); junta(D, caja(.60, .56, .10, .06), function (x, y, z, p) { return [x, y, z + (p ? .50 : 0)]; });
    [-1, 1].forEach(function (s) {
      junta(D, vara(1.20, .085), function (x, y, z, p) { return [x, y + (p ? s * 1.24 : 0), z + (p ? .12 : 0)]; });
      [-1, 1].forEach(function (e) { junta(D, bola(e < 0 ? .19 : .14), function (x, y, z, p) { return [x + (p ? e * 1.24 : 0), y + (p ? s * (e < 0 ? 1.40 : 1.26) : 0), z + (p ? .12 : 0)]; }); });
    });
    return D;
  }

  /* ------------------------------------------------------------------ sombreadores. Coordenadas de CSS (y hacia abajo, z hacia ti) */
  var PRO = "uniform vec4 uCam; uniform vec2 uLienzo;\n" +                                              // uCam: centro x, centro y, -, distancia del ojo
    "vec4 pro(vec3 w){ float d = uCam.w, h = (d - w.z) / d; vec2 s = w.xy + uCam.xy * h; return vec4((s.x / uLienzo.x * 2. - h), (h - s.y / uLienzo.y * 2.), -1.0339 * w.z / d + .9322, h); }\n";
  var VS_E = "#version 300 es\nlayout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aX; layout(location=3) in vec4 iP; layout(location=4) in vec4 iQ;\n" + PRO +
    "uniform mat4 uMod; uniform float uLima; uniform vec4 uSom; centroid out vec3 vP, vN, vL; centroid out float vX; flat out vec4 vQ;\n" +
    "vec3 gira(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }\n" +
    "void main(){ vec3 l = aP; vL = l; if (uLima > 0.) l.z = clamp(l.z, -uLima, uLima); vec3 p = gira(iQ, l * iP.w) + iP.xyz; vX = aX; vQ = iQ;\n" +
    "  if (uSom.w > 0.) { vec2 s = (p.xy + p.z * vec2(.16, .42)) / uSom.xy; gl_Position = vec4(s, p.z > .5 ? 0. : 2., 1.); return; }\n" +
    "  vec4 w = uMod * vec4(p, 1.); vP = w.xyz; vN = mat3(uMod) * gira(iQ, aN); gl_Position = pro(w.xyz); }";
  var LUZ = "uniform vec2 uLuz; uniform float uDest;\n" +
    "float cj(vec3 r, vec3 c, vec3 ux, vec3 uy, vec2 m, float b){ float t = dot(r, c); if (t < .02) return 0.; vec2 q = abs(vec2(dot(r, ux), dot(r, uy)) / t); vec2 s = 1. - smoothstep(m - b, m + b, q); return s.x * s.y; }\n" +
    // estudio negro con cajas de luz: es lo que hace que el metal se lea como metal pulido
    "float est(vec3 r, float a){ float b = .018 + a; float l = uLuz.x * .30, k = uLuz.y * .22;\n" +
    "  float c = mix(.040, .25, smoothstep(-.05 - a, .75 + a, r.y)); c += .18 * smoothstep(.10 - a * .5, .55 + a, -r.y);\n" +
    "  c += 2.75 * cj(r, normalize(vec3(-.42 + l, .74 + k, .52)), normalize(vec3(.78, 0., .63)), normalize(vec3(-.36, .60, -.60) + vec3(0., .2, 0.)), vec2(.52, .26), b);\n" +
    "  c += 1.75 * cj(r, normalize(vec3(.70 + l, .34 + k, .62)), normalize(vec3(.66, 0., -.75)), vec3(0., 1., 0.), vec2(.16, .62), b);\n" +
    "  c += 1.15 * cj(r, normalize(vec3(-.93 + l, -.10, .36)), normalize(vec3(.36, 0., .93)), vec3(0., 1., 0.), vec2(.12, .8), b);\n" +
    "  c += .62 * cj(r, normalize(vec3(.12 + l, -.80, .58)), vec3(1., 0., 0.), normalize(vec3(0., .58, .80)), vec2(.8, .10), b);\n" +
    "  c += .92 * cj(r, normalize(vec3(-.06 + l * .7, .16 + k, 1.)), vec3(1., 0., 0.), normalize(vec3(.35, 1., 0.)), vec2(.62, .21), .05 + b) + .60 * cj(r, normalize(vec3(.05 + l * .7, -.20 + k, 1.)), vec3(1., 0., 0.), normalize(vec3(.35, 1., 0.)), vec2(.75, .09), .04 + b);\n" +
    "  c += .85 * cj(r, normalize(vec3(-.52 + l, .06 + k, .85)), normalize(vec3(.85, 0., .52)), vec3(0., 1., 0.), vec2(.10, .75), .03 + b) + .85 * cj(r, normalize(vec3(.40 + l, -.12 + k, .90)), normalize(vec3(.90, 0., -.40)), vec3(0., 1., 0.), vec2(.09, .75), .03 + b);\n" +
    "  return c; }\n" +
    "vec3 oro(vec3 n, vec3 v, float asp, float ao){ vec3 u = vec3(n.x, -n.y, n.z), w = vec3(v.x, -v.y, v.z), r = reflect(-w, u); float nv = clamp(dot(u, w), 0., 1.), f = pow(1. - nv, 5.);\n" +
    "  vec3 F0 = vec3(.83, .455, .335), F = F0 + (1. - F0) * f * .8; float e = est(r, asp); vec3 c = e * F * mix(.60, 1.25, smoothstep(.10, 1.25, e)); c += est(u, .9) * F0 * F0 * .16; c += vec3(.030, .010, .006);\n" +
    "  c *= mix(vec3(ao * .8, ao * ao * .8, ao * ao * .74), vec3(1.), ao); return c + pow(max(e - 1.5, 0.), 2.) * uDest * vec3(1., .86, .78); }\n" +
    "vec3 tono(vec3 c){ c = c * (1. + c * .20) / (1. + c * .50); return pow(max(c, 0.), vec3(.4545)); }\n";
  var FS_E = "#version 300 es\nprecision highp float;\ncentroid in vec3 vP, vN, vL; centroid in float vX; flat in vec4 vQ; out vec4 o; uniform float uLima, uPieza; uniform vec4 uCam, uSom; uniform mat4 uMod; uniform float uAl;\n" + LUZ +
    "vec3 gira(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }\n" +
    "float az(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n" +
    "void main(){ if (uSom.w > 0.) { o = vec4(0., 0., 0., 1.); return; }\n" +
    "  vec3 n = normalize(vN), v = normalize(vec3(0., 0., uCam.w) - vP); float ao = 1., asp = .035; if (uPieza > .5 && uPieza < 1.5) n = normalize(n + mat3(uMod) * gira(vQ, vec3(vL.x * .16, vL.y * .22, 0.))); vec3 dia = vec3(0.); float esD = 0.;\n" +
    "  if (uLima > 0.) { float z = abs(vL.z), px = fwidth(vL.z) + .012, k = smoothstep(uLima - px, uLima + px, z); vec3 cara = normalize(mat3(uMod) * gira(vQ, vec3(vL.x * .36, vL.y * .50, sign(vL.z)))); n = normalize(mix(n, cara, k)); asp = mix(.03, .035, k);\n" +
    "    ao = mix(mix(.30, 1., smoothstep(-.20, uLima * .95, z)) * mix(.55, 1., smoothstep(-.9, .5, vX)), 1., k); ao *= mix(.62, 1., smoothstep(1.12, .60, abs(vL.x)) ); }\n" +
    "  else if (uPieza > .5 && uPieza < 1.5 && vL.z > .57 && abs(vL.x) < .55 && abs(vL.y) < .51) {\n" +                       // broche: placa de diamantes
    "    vec2 g = vec2(vL.x / .55, vL.y / .51) * vec2(2.5, 2.); vec2 c = floor(g + vec2(.5, 0.)), q = fract(g + vec2(.5, 0.)) - .5; float r = length(q); float a = atan(q.y, q.x); float fa = floor((a / 6.28319 + .5) * 8.); float h = az(c + fa * 7.1);\n" +
    "    vec3 fn = normalize(vec3(cos((fa + .5) / 8. * 6.283 - 3.14159) * .55, sin((fa + .5) / 8. * 6.283 - 3.14159) * .55, 1.)); if (r < .19) fn = vec3(0., 0., 1.); vec3 m = normalize(mat3(uMod) * gira(vQ, fn)); vec3 u = vec3(m.x, -m.y, m.z), w = vec3(v.x, -v.y, v.z);\n" +
    "    float e = est(reflect(-w, u), .02); float d = smoothstep(.49, .44, r); dia = vec3(.30 + h * .34) + e * vec3(1., 1.02, 1.08) * .9; dia += pow(max(sin(dot(reflect(-w, u), vec3(31., 47., 23.)) + h * 40.), 0.), 14.) * 1.6; esD = d; ao = .55; }\n" +
    "  asp = min(1., asp + length(fwidth(n)) * .32); vec3 c = oro(n, v, asp, ao); c = mix(c, dia, esD); o = vec4(tono(c) * uAl, uAl); }";
  /* el dije: rejilla levantada con el relieve; la foto da el color y el estudio los reflejos que se mueven */
  var VS_D = "#version 300 es\nlayout(location=0) in vec3 aP;\n" + PRO + "uniform mat4 uMod; uniform sampler2D uRel; uniform vec4 uDije; out vec2 vU; out vec3 vP; flat out float vS;\n" +
    "void main(){ vU = aP.xy; vS = aP.z; float h = texture(uRel, aP.xy).r * uDije.z; vec4 w = uMod * vec4((aP.x - uDije.x) * uDije.w, (aP.y * uDije.y - .02) * uDije.w, h * aP.z * uDije.w, 1.); vP = w.xyz; gl_Position = pro(w.xyz); }";
  var FS_D = "#version 300 es\nprecision highp float;\nin vec2 vU; in vec3 vP; flat in float vS; out vec4 o; uniform sampler2D uRel, uFoto; uniform vec4 uCam; uniform mat4 uMod; uniform float uAl;\n" + LUZ +
    "void main(){ vec4 f = texture(uFoto, vU); float bo = clamp((f.a - .5) / max(fwidth(f.a), .02) + .5, 0., 1.); if (bo < .04) discard; vec3 t = texture(uRel, vU).rgb; vec2 xy = t.bg * 2. - 1.; vec3 n = vec3(xy.x, -xy.y, sqrt(max(1. - dot(xy, xy), .02))); n.z *= vS; n = normalize(mat3(uMod) * n);\n" +
    "  vec3 v = normalize(vec3(0., 0., uCam.w) - vP); vec3 g = pow(f.rgb, vec3(2.2)); float lu = dot(g, vec3(.3, .55, .15)); float ao = smoothstep(.0, .22, t.r) * .55 + .45;\n" +
    "  vec3 c = oro(n, v, .05 + length(fwidth(n)) * .3, ao); c = mix(c * 1.12, g * 1.8, .34); o = vec4(tono(c), 1.) * uAl * bo; }";
  /* la tarjeta: solo tapa lo que va por atrás y recibe la sombra */
  var VS_T = "#version 300 es\nlayout(location=0) in vec3 aP;\n" + PRO + "uniform mat4 uMod; uniform vec3 uTar; out vec2 vC; void main(){ vC = aP.xy * uTar.xy; gl_Position = pro((uMod * vec4(vC, 0., 1.)).xyz); }";
  var FS_T = "#version 300 es\nprecision highp float; in vec2 vC; out vec4 o; uniform vec3 uTar; uniform float uSo; uniform sampler2D uSomb;\n" +
    "void main(){ vec2 q = abs(vC) - uTar.xy + uTar.z; if (length(max(q, 0.)) > uTar.z) discard; vec2 u = vC / uTar.xy * .5 + .5; float s = 0.; for (int i = 0; i < 12; i++) { float a = float(i) * 2.4, r = sqrt(float(i) + .5) * .0105; s += textureLod(uSomb, u + vec2(cos(a) * r * uTar.y / uTar.x, sin(a) * r), 2.2).a; } s /= 12.; s = max(s, textureLod(uSomb, u, 1.).a * .55); o = vec4(.10, .03, .02, 1.) * s * uSo; o.rgb *= .5; }";

  function imagen(u) { return new Promise(function (ok, no) { var i = new Image(); i.decoding = "async"; i.onload = function () { ok(i); }; i.onerror = no; i.src = BASE + u; }); }
  var fotos = null; NL.fotos = function () { return fotos || (fotos = Promise.all([imagen("assets/dije.webp"), imagen("assets/dije-n.webp")])); };

  function Motor(canvas) {
    var yo = this, gl = null; try { gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" }); } catch (e) {}
    yo.ok = false; if (!gl) return; yo.gl = gl;
    function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error("cadena.js: " + gl.getShaderInfoLog(x)); return x; }
    function prog(v, f) { var p = gl.createProgram(), u = {}; gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("cadena.js: " + gl.getProgramInfoLog(p)); for (var i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { var k = gl.getActiveUniform(p, i).name; u[k] = gl.getUniformLocation(p, k); } return { p: p, u: u }; }
    var E = prog(VS_E, FS_E), D = prog(VS_D, FS_D), T = prog(VS_T, FS_T), W = 1, H = 1, dpr = 1, FB = null, RC, RD, inst = gl.createBuffer(), MAX = 200, datos = new Float32Array(MAX * 8);
    function malla(M) {
      var a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(M.v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(M.i), gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(function (q) { gl.enableVertexAttribArray(q[0]); gl.vertexAttribPointer(q[0], q[1], gl.FLOAT, false, 28, q[2]); });
      gl.bindBuffer(gl.ARRAY_BUFFER, inst); [[3, 4, 0], [4, 4, 16]].forEach(function (q) { gl.enableVertexAttribArray(q[0]); gl.vertexAttribPointer(q[0], q[1], gl.FLOAT, false, 32, q[2]); gl.vertexAttribDivisor(q[0], 1); });
      return { a: a, n: M.i.length };
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, datos.byteLength, gl.DYNAMIC_DRAW);
    var movil = innerWidth < 900, mE = malla(eslabon(movil ? 34 : 46, movil ? 12 : 16)), mB = malla(broche()), mA = malla(dona(1, .20, 1.02, 1.30, 30, 12)), mR = malla(dona(1, .24, 1, 1, 24, 10));
    /* rejilla del dije y cuadro de la tarjeta */
    var NX = 120, NY = 50, vD = [], iD = []; [1, -1].forEach(function (s) { var b = vD.length / 3; for (var j = 0; j <= NY; j++) for (var i = 0; i <= NX; i++) vD.push(i / NX, j / NY, s); for (j = 0; j < NY; j++) for (i = 0; i < NX; i++) { var k = b + j * (NX + 1) + i; iD.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1); } });
    function simple(v, i) { var a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(i), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); return { a: a, n: i.length }; }
    var mD = simple(vD, iD), mT = simple([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], [0, 1, 2, 1, 3, 2]), tF = null, tR = null;
    function tex(img) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }
    NL.fotos().then(function (f) { if (gl.isContextLost()) return; tF = tex(f[0]); tR = tex(f[1]); yo.dije = true; }, function () {});
    var SW = 512, SH = 320, tS = gl.createTexture(), fS = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tS); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, SW, SH); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, fS); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tS, 0);
    yo.ok = true;
    yo.medir = function (w, h, d) {
      W = w; H = h; dpr = d; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); canvas.style.width = w + "px"; canvas.style.height = h + "px";
      if (!FB) { FB = gl.createFramebuffer(); RC = gl.createRenderbuffer(); RD = gl.createRenderbuffer(); } var m = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
      gl.bindRenderbuffer(gl.RENDERBUFFER, RC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, m, gl.RGBA8, canvas.width, canvas.height); gl.bindRenderbuffer(gl.RENDERBUFFER, RD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, m, gl.DEPTH_COMPONENT24, canvas.width, canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, FB); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, RC); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, RD);
    };
    /* e: {cx, cy, d, luz:[x,y], dest, mod (matriz de la tarjeta), tar:[mitad ancho, mitad alto, radio], es:[{p,q,e}], br, ar:[{p,q,e,m}], dije:{m, w}, al, fondo} */
    function sube(L) { var n = Math.min(MAX, L.length); for (var i = 0; i < n; i++) { var l = L[i], k = i * 8; datos[k] = l.p[0]; datos[k + 1] = l.p[1]; datos[k + 2] = l.p[2]; datos[k + 3] = l.e; datos[k + 4] = l.q[0]; datos[k + 5] = l.q[1]; datos[k + 6] = l.q[2]; datos[k + 7] = l.q[3]; } gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, datos, 0, n * 8); return n; }
    yo.cuadro = function (e) {
      if (gl.isContextLost()) return; var ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], M = e.mod || ID; gl.enable(gl.BLEND); gl.disable(gl.CULL_FACE);
      function com(P) { gl.useProgram(P.p); gl.uniform4f(P.u.uCam, e.cx, e.cy, 0, e.d); gl.uniform2f(P.u.uLienzo, W, H); if (P.u.uLuz) gl.uniform2f(P.u.uLuz, e.luz[0], e.luz[1]); if (P.u.uDest) gl.uniform1f(P.u.uDest, e.dest || 0); if (P.u.uAl) gl.uniform1f(P.u.uAl, e.al === undefined ? 1 : e.al); }
      function grupo(m, L, lima, pieza, mod) { if (!L.length) return; var n = sube(L); gl.uniform1f(E.u.uLima, lima); gl.uniform1f(E.u.uPieza, pieza); gl.uniformMatrix4fv(E.u.uMod, false, mod); gl.bindVertexArray(m.a); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0, n); }
      if (e.tar) {                                       // sombra de la cadena sobre la tarjeta
        gl.bindFramebuffer(gl.FRAMEBUFFER, fS); gl.viewport(0, 0, SW, SH); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); com(E); gl.uniform4f(E.u.uSom, e.tar[0], e.tar[1], 0, 1); grupo(mE, e.es, LIMA, 0, M); if (e.br.length) grupo(mB, e.br, 0, 1, M);
        gl.bindTexture(gl.TEXTURE_2D, tS); gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, FB); gl.viewport(0, 0, canvas.width, canvas.height); gl.depthMask(true); var f = e.fondo || 0; gl.clearColor(0, 0, 0, f); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (e.tar) { com(T); gl.uniformMatrix4fv(T.u.uMod, false, M); gl.uniform3f(T.u.uTar, e.tar[0], e.tar[1], e.tar[2]); gl.uniform1f(T.u.uSo, .62); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tS); gl.uniform1i(T.u.uSomb, 0); gl.bindVertexArray(mT.a); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); }
      com(E); gl.uniform4f(E.u.uSom, 0, 0, 0, 0); grupo(mE, e.es, LIMA, 0, M); if (e.br.length) grupo(mB, e.br, 0, 1, M); if (e.ar) { grupo(mA, e.ar.filter(function (a) { return !a.r; }), 0, 2, ID); grupo(mR, e.ar.filter(function (a) { return a.r; }), 0, 2, ID); }
      if (e.dije && tF) { com(D); gl.uniformMatrix4fv(D.u.uMod, false, e.dije.m); gl.uniform4f(D.u.uDije, .405, 302 / 720, .044, e.dije.w); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tF); gl.uniform1i(D.u.uFoto, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tR); gl.uniform1i(D.u.uRel, 1); gl.bindVertexArray(mD.a); gl.drawElements(gl.TRIANGLES, mD.n, gl.UNSIGNED_SHORT, 0); }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, FB); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    };
    yo.cerrar = function () { yo.ok = false; var x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); };
  }
  NL.Motor = Motor;

  /* ------------------------------------------------------------------ de un marco (tangente, cara) a cuaternión */
  function quat(x, z) {                                   // columnas x, y = z × x, z
    var y = cru(z, x), t = x[0] + y[1] + z[2], s;
    if (t > 0) { s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
    if (x[0] > y[1] && x[0] > z[2]) { s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
    if (y[1] > z[2]) { s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
    s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
  }
  function marco(t, n) { t = uni(t); n = uni(res(n, por(t, pun(n, t)))); return quat(t, n); }
  NL.marco = marco;
  function matriz(p, x, y, z) { return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]; }
  function mult(a, b) { var o = new Array(16); for (var c = 0; c < 4; c++) for (var f = 0; f < 4; f++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + f] * b[c * 4 + k]; o[c * 4 + f] = s; } return o; }
  function aplica(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; }
  function rx(g) { var c = Math.cos(g), s = Math.sin(g); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
  function ry(g) { var c = Math.cos(g), s = Math.sin(g); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; }
  function rz(g) { var c = Math.cos(g), s = Math.sin(g); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }

  /* ================================================================== AMARRE: alrededor de la tarjeta (medidas en % del ancho; alto 63.05) */
  var ALTO = 63.05;
  /* cada lazo: por dónde cruza el frente (bezier de orilla a orilla) y por dónde regresa atrás. dije: a qué altura del frente cuelga. br: dónde va el broche */
  var FORMAS = {
    basico: [{ f: [[100, 22], [97, 36], [91, 51], [84.5, ALTO]], a: [[84.5, ALTO], [78, 40], [86, 4], [100, 22]], br: -1, cu: 1 }],                      // una vuelta en la esquina
    pro: [{ f: [[0, 24], [42, 25], [82, 25], [84.5, ALTO]], a: [[84.5, ALTO], [88, 20], [40, 14], [0, 24]], br: .34, cu: 1 }],                               // cruza de lado y baja
    exclusive: [{ f: [[58.6, 0], [57.6, 30], [82, 27], [84, ALTO]], a: [[84, ALTO], [86, 30], [59.6, 30], [58.6, 0]], br: .52, cu: 1 }],                      // de arriba a abajo, en S
    premium: [{ f: [[55.4, 0], [55.4, 27], [84, 32], [86, ALTO]], a: [[86, ALTO], [91, 30], [55.4, 30], [55.4, 0]], br: -1, cu: 1, alza: 1 },                 // doble, cruzada en X
              { f: [[100, 24], [90, 27], [75, 38], [73.5, ALTO]], a: [[73.5, ALTO], [73, 20], [82, 20], [100, 24]], br: .30, cu: 0 }]
  };
  function bez(b, t) { var u = 1 - t, a = u * u * u, c = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t; return [a * b[0][0] + c * b[1][0] + d * b[2][0] + e * b[3][0], a * b[0][1] + c * b[1][1] + d * b[2][1] + e * b[3][1]]; }
  /* arma el lazo cerrado en px: puntos con su cara (hacia dónde mira el lado limado). Empieza y acaba atrás, donde no se ve */
  function lazo(L, w, A, u) {
    var k = w / 100, X = w / 2, Y = w * ALTO / 200, zf = LIMA * u + 1.2, R = zf, P = [], i, N = 46;
    function pl(q) { return [q[0] * k - X, q[1] * k - Y]; }
    function borde(q) { return q[0] <= .01 ? [-1, 0] : q[0] >= 99.99 ? [1, 0] : q[1] <= .01 ? [0, -1] : [0, 1]; }
    function curva(b, z, de, a) { for (var i = 0; i <= N; i++) { var t = mez(de, a, i / N), q = pl(bez(b, t)); P.push({ p: [q[0], q[1], z], n: [0, 0, z > 0 ? 1 : -1], f: z > 0 ? t : -1 }); } }
    function doblez(q, s) { var o = borde(q), c = pl(q); for (var i = 1; i < 12; i++) { var a = i / 12 * Math.PI, m = [o[0] * Math.sin(a), o[1] * Math.sin(a), s * Math.cos(a)]; P.push({ p: [c[0] + m[0] * R * 1.12, c[1] + m[1] * R * 1.12, m[2] * R], n: m, f: -2, cu: s > 0 && i === 6 }); } }
    curva(L.a, -zf, .5, 1); doblez(L.f[0], -1); curva(L.f, zf, 0, 1); doblez(L.f[3], 1); curva(L.a, -zf, 0, .5);
    if (L.alza) P.forEach(function (q) { if (q.f >= 0) { var d = (q.f - .64) / .13; q.p[2] += 2.05 * LIMA * u * Math.exp(-d * d * 1.1); } });
    return P;
  }
  /* pone los eslabones a la misma distancia sobre los puntos */
  function largos(P) { var s = [0]; for (var i = 1; i < P.length; i++) { var d = res(P[i].p, P[i - 1].p); s.push(s[i - 1] + Math.sqrt(pun(d, d))); } return s; }
  function en(P, S, s) {
    var n = P.length; if (s <= 0) { var d = uni(res(P[1].p, P[0].p)); return { p: sum(P[0].p, por(d, s)), n: P[0].n, t: d, f: -1 }; }
    if (s >= S[n - 1]) { var e = uni(res(P[n - 1].p, P[n - 2].p)); return { p: sum(P[n - 1].p, por(e, s - S[n - 1])), n: P[n - 1].n, t: e, f: -1 }; }
    var a = 0, b = n - 1; while (b - a > 1) { var m = (a + b) >> 1; if (S[m] <= s) a = m; else b = m; } var t = (s - S[a]) / Math.max(1e-6, S[b] - S[a]); return { p: sum(P[a].p, por(res(P[b].p, P[a].p), t)), n: uni(sum(por(P[a].n, 1 - t), por(P[b].n, t))), t: uni(res(P[b].p, P[a].p)), f: P[a].f >= 0 && P[b].f >= 0 ? mez(P[a].f, P[b].f, t) : -1 };
  }

  NL.Amarre = function (canvas) {
    var yo = this, M = new Motor(canvas); if (!M.ok) { yo.ok = false; return; } yo.ok = true;
    var g = null, plan = null, lazos = [], u = 10, T = 0, fase = "nada", sig = null, av = 0, pg = 0, pgv = 0, pl = 0, plv = 0, ant = null, imp = 0;
    /* w, h: lienzo; cx, cy: centro de la tarjeta; tw: su ancho sin girar */
    yo.medir = function (w, h, dpr, cx, cy, tw) { M.medir(w, h, dpr); g = { w: w, h: h, cx: cx, cy: cy, tw: tw }; u = tw * .070 / ANCHO; if (plan) arma(plan); };
    function arma(p) {
      lazos = FORMAS[p].map(function (L, k) {
        var P = lazo(L, g.tw, 0, u), S = largos(P), tot = S[S.length - 1], n = Math.round(tot / (PASO * u)), e = tot / n / PASO, br = null, cu = null;
        // la punta entra desde afuera, por atrás de la tarjeta
        var ini = P[0].p, ent = [], lejos = [-g.cx - 90, -g.cy * (.25 + k * .5), -40]; for (var i = 0; i < 30; i++) { var t = i / 30, q = 1 - t; ent.push({ p: [mez(lejos[0], ini[0], t) , mez(lejos[1], ini[1], t * t * (3 - 2 * t)) + Math.sin(t * 9) * 16 * q, mez(lejos[2], ini[2], t)], n: [0, 0, 1], f: -1 }); }
        ent.forEach(function (x, i) { x.n = uni([0, 0, i < 22 ? 1 : 1]); }); var Pe = ent.concat(P), Se = largos(Pe), des = Se[ent.length];
        P.forEach(function (x, i) { if (x.cu && L.cu) cu = x; if (L.br >= 0 && x.f >= 0 && (br === null || Math.abs(x.f - L.br) < Math.abs(P[br].f - L.br))) br = i; });
        return { P: Pe, S: Se, des: des, tot: tot, n: n, e: e, paso: tot / n, br: br === null ? -1 : Math.round(S[br] / (tot / n) - .5), cu: cu };
      });
    }
    yo.plan = function (p, ya) { if (p === plan && fase !== "suelta") return; if (ya || !plan || !g) { plan = p; if (g) arma(p); fase = "entra"; av = 0; sig = null; return; } sig = p; fase = "suelta"; av = 0; };
    yo.otra = function () { if (plan) { fase = "entra"; av = 0; } };
    yo.dije = function () { return M.dije; };
    /* mod: matriz de la tarjeta (con su vuelta); luz: por dónde anda el cursor */
    yo.cuadro = function (dt, mod, luz, quieta) {
      if (!g || !plan || !M.ok) return; T += dt; var es = [], br = [], cuelga = null, avance;
      if (quieta) fase = "ya";
      if (fase === "suelta") { av += dt / .26; if (av >= 1) { plan = sig; sig = null; arma(plan); fase = "entra"; av = 0; } }
      else if (fase === "entra") { av += dt / 1.15; if (av >= 1) { av = 1; fase = "ya"; imp = 1; } }
      avance = fase === "suelta" ? 1 - av * av : fase === "entra" ? 1 - Math.pow(1 - av, 2.6) : 1; if (avance < 0) avance = 0;
      imp *= Math.exp(-dt * 5);
      lazos.forEach(function (l, k) {
        var a = fase === "entra" ? lim(avance * 1.06 - k * .06, 0, 1) : avance, tot = l.des + l.tot, cab = a * tot;
        for (var i = 0; i < l.n; i++) {
          var s = cab - i * l.paso - l.paso * .5; if (s < -l.paso) break; var q = en(l.P, l.S, s), id = l.n - 1 - i;
          if (s > l.des && fase === "ya" && imp > .02) q.p = sum(q.p, por(q.n, imp * u * .5 * Math.abs(Math.sin(id * .7 + T * 38))));       // el último jaloncito, cuando se aprieta
          var o = { p: q.p, q: marco(q.t, q.n), e: l.br === id ? u : l.e }; if (l.br === id) br.push(o); else if (l.br >= 0 && Math.abs(l.br - id) === 1 && false) continue; else es.push(o);
        }
        if (l.cu) cuelga = { p: sum(l.cu.p, [0, LIMA * u * .4, 0]), a: lim((a - .90) / .10, 0, 1) };
      });
      /* el dije: péndulo que siente cuando se mueve la tarjeta */
      var dije = null, ar = [];
      if (cuelga && cuelga.a > 0) {
        var c = aplica(mod, cuelga.p); if (ant) { var vx = (c[0] - ant[0]) / Math.max(dt, .004), vz = (c[2] - ant[2]) / Math.max(dt, .004); pgv += lim((vx - (yo._vx || 0)) * .004, -1.4, 1.4); plv += lim((vz - (yo._vz || 0)) * .003, -1.2, 1.2); yo._vx = vx; yo._vz = vz; } ant = c;
        if (cuelga.a < 1 && !quieta) { pgv += dt * 9; }
        pgv += (-pg * 46 - pgv * 2.3) * dt; pg += pgv * dt; plv += (-pl * 40 - plv * 2.6) * dt; pl += plv * dt; pg = lim(pg, -.9, .9); pl = lim(pl, -.7, .7);
        var ent = 1 - Math.pow(1 - cuelga.a, 3), sua = quieta ? 0 : Math.sin(T * 1.3) * .035, G = mult(rz(pg + sua), rx(pl * .8)), gy = Math.sin(T * .9) * .22 * (quieta ? 0 : 1) + luz[0] * .35 + pg * .5;
        function abajo(d) { return sum(c, aplica(G, [0, d * u * ent, 0])); }
        var ej = function (m) { return [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]]; }, e1 = ej(mult(G, ry(mez(.35, .1, ent)))), e2 = ej(mult(G, ry(1.35))), e3 = ej(mult(G, ry(gy)));
        ar.push({ p: abajo(.62), q: quat(e1[0], e1[2]), e: u * .80 * ent }, { p: abajo(1.92), q: quat(e2[0], e2[2]), e: u * .44 * ent, r: 1 });
        var dw = g.tw * .31 * ent; dije = { m: matriz(abajo(2.26), e3[0], e3[1], e3[2]), w: dw };
      } else ant = null;
      if (yo.seco) return;
      M.cuadro({ cx: g.cx, cy: g.cy, d: 1300, luz: luz, dest: .5, mod: mod, tar: [g.tw / 2, g.tw * ALTO / 200, g.r || 28], es: es, br: br, ar: ar, dije: dije });
    };
    yo.radio = function (r) { if (g) g.r = r; };
    yo.cerrar = function () { M.cerrar(); yo.ok = false; };
    yo.estado = function () { return { plan: plan, fase: fase, n: lazos.map(function (l) { return l.n; }) }; };
  };
  /* ================================================================== ESTRENO: cae el collar, se columpia y la cámara pasa por en medio */
  NL.Estreno = function (al_abrir) {
    return new Promise(function (fin) {
      var cv = document.createElement("canvas"); cv.className = "estreno"; cv.setAttribute("aria-hidden", "true"); document.body.appendChild(cv);
      var M = null; try { M = new Motor(cv); } catch (e) {} function fuera() { if (M) M.cerrar(); cv.remove(); fin(); } if (!M || !M.ok) { al_abrir(); fuera(); return; }
      var W = innerWidth, H = innerHeight, angosto = W < H * .8, mece = angosto ? .30 : 1, R = Math.min(H * .94, W * 1.26), D = 1150, u = R * .066 / ANCHO, paso = PASO * u; M.medir(W, H, Math.min(devicePixelRatio || 1, W < 900 ? 2 : 1.5));
      var a = R * .215, hondo = R * .50, nb = Math.round(a * 2.12 / paso), nf = Math.round(2 * Math.sqrt(a * a + hondo * hondo) * 1.13 / paso); if (nf % 2) nf++; var N = nb + nf, P = [], bajo = nb + nf / 2, i, y1 = -H * .5 + Math.max(H * .115, (H - R * .80) * .5);
      for (i = 0; i < N; i++) { var q; if (i <= nb) { var t = i / nb; q = [mez(-a, a, t), Math.sin(t * Math.PI) * R * .05, -R * .06]; } else { t = (i - nb) / nf; q = [a * Math.cos(t * Math.PI), Math.sin(t * Math.PI) * hondo, 0]; } P.push({ x: q, o: q.slice() }); }
      var pyA = 0, golpe = false;
      function pasoF(dt, px, py) {
        var baja = (py - pyA) * .86; pyA = py; if (baja) P.forEach(function (p) { p.x[1] += baja; p.o[1] += baja; });       // cae colgando, no hecha bola
        for (var i = 0; i < N; i++) { var p = P[i]; if (i === 0 || i === nb) { p.o = p.x; p.x = [(i ? a : -a) + px, py, -R * .05]; continue; } for (var k = 0; k < 3; k++) { var v = (p.x[k] - p.o[k]) * .992; p.o[k] = p.x[k]; p.x[k] += v + (k === 1 ? 3400 * dt * dt : 0); } }
        for (var it = 0; it < 26; it++) for (i = 0; i < N; i++) { var A = P[i], B = P[(i + 1) % N], d = res(B.x, A.x), l = Math.sqrt(pun(d, d)) || 1, ma = i === 0 || i === nb ? 0 : i === bajo ? .22 : 1, j = (i + 1) % N, mb = j === 0 || j === nb ? 0 : j === bajo ? .22 : 1, s = ma + mb; if (!s) continue; var e = (l - paso) / l / s; A.x = sum(A.x, por(d, e * ma)); B.x = sum(B.x, por(d, -e * mb)); }
      }
      for (i = 0; i < 260; i++) pasoF(1 / 90, 0, 0); P.forEach(function (p) { p.x[1] -= H * 1.12; p.o = p.x.slice(); }); pyA = -H * 1.12;
      var T = 0, ult = 0, resto = 0, ang = 0, angv = 0, xb = null, vxb = 0, abierto = false, CAE = .80, VA = 2.05, DUR = 2.85, salta = false, listoF = false; cv.addEventListener("pointerdown", function () { salta = true; }); function tecla(e) { if (e.key === "Escape" || e.key === "Enter") salta = true; } addEventListener("keydown", tecla);
      function cuadro(ms) {
        var dt = Math.min(.1, ult ? (ms - ult) / 1000 : .016); ult = ms; if (!M.dije && T === 0 && ms < cuadro.lim) { requestAnimationFrame(cuadro); return; }
        // compu muy lenta: no se alarga, se va directo al final
        if (!cuadro.ini) cuadro.ini = ms; if (++cuadro.n === 7 && ms - cuadro.ini > 780) salta = true; T += dt; if (ms - cuadro.ini > 4300) T = Math.max(T, DUR); if (salta && T < VA) { T = VA; }
        resto += dt; var h = 1 / 120; while (resto >= h) { resto -= h; var tt = lim(T / CAE, 0, 1), y = mez(-H * 1.12, 0, 1 - Math.pow(1 - tt, 2.2)); if (!golpe && tt > .74) { golpe = true; P.forEach(function (p, i) { var c = lim(p.x[1] - P[0].x[1], 0, hondo) / hondo; p.o[1] -= R * .011 * c; p.o[0] += R * .006 * c * mece; p.o[2] -= R * .004 * c; }); } pasoF(h, Math.sin(tt * Math.PI) * -R * .10 * mece, y); }
        var b = P[bajo].x; if (xb) { var v = (b[0] - xb) / Math.max(dt, .004); angv += lim((v - vxb) * -.0016, -1.2, 1.2); vxb = v; } xb = b[0]; angv += (-ang * 34 - angv * 1.9) * dt; ang += angv * dt;
        var z = lim((T - VA) / (DUR - VA), 0, 1), zz = z * z * (1.6 * z + .4) / 2, yaw = (1 - Math.pow(lim(T / 1.7, 0, 1), .6)) * -1.05 + Math.sin(T * 1.5) * .07, cy = H * .5 + y1, ojo = hondo * .47;
        var kc = lim(z * 1.9, 0, 1); kc = kc * kc * (3 - 2 * kc); var c0 = mez(cy, H * .5, kc), mod = mult([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -ojo * kc, zz * D * 1.5, 1], ry(yaw));
        var es = [], br = [], k = N - Math.round(nf * .17);
        for (i = 0; i < N; i++) { var A = P[i].x, B = P[(i + 1) % N].x, t = uni(res(B, A)), m = por(sum(A, B), .5), ce = [0, hondo * .42, 0], rad = uni([m[0] - ce[0], m[1] - ce[1], 0]), n = i < nb ? [0, -.25, .97] : [rad[0] * .5, rad[1] * .32, .9]; (i === k ? br : es).push({ p: m, q: marco(t, n), e: u * (i === k ? 1.08 : 1.0) }); }
        var c = aplica(mod, sum(b, [0, LIMA * u * .6, 0])), G = mult(rz(ang), rx(Math.sin(T * 2.1) * .06)), gy = yaw * .9 + Math.sin(T * 1.9) * .16; function abajo(d) { return sum(c, aplica(G, [0, d * u, 0])); } function ej(m) { return [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]]; }
        var e1 = ej(mult(G, ry(gy * .5 + .1))), e2 = ej(mult(G, ry(gy + 1.35))), e3 = ej(mult(G, ry(gy)));
        var fo = Math.min(lim(T / .22, 0, 1) * .95, .95 * (1 - lim((z - .18) / .42, 0, 1))), barr = lim((T - .85) / 1.0, 0, 1);
        M.cuadro({ cx: W / 2, cy: c0, d: D, luz: [mez(-2.2, 2.2, barr) * (barr < 1 ? 1 : 0) + (barr >= 1 ? .2 * Math.sin(T * 2) : 0), 0], dest: .7, mod: mod, es: es, br: br, ar: [{ p: abajo(.45), q: quat(e1[0], e1[2]), e: u * .86 }, { p: abajo(1.75), q: quat(e2[0], e2[2]), e: u * .42, r: 1 }], dije: { m: matriz(abajo(2.02), e3[0], e3[1], e3[2]), w: R * .56 }, fondo: fo });
        if (!abierto && (z > .22 || T >= DUR)) { abierto = true; al_abrir(); }
        if (T < DUR) requestAnimationFrame(cuadro); else { removeEventListener("keydown", tecla); fuera(); }
      }
      cuadro.n = 0; cuadro.lim = performance.now() + 1800; if (NL.prueba) NL.prueba.cuadro = cuadro; else requestAnimationFrame(cuadro);
    });
  };
  NL.mult = mult; NL.rx = rx; NL.ry = ry; NL.rz = rz; NL.aplica = aplica;
})();
