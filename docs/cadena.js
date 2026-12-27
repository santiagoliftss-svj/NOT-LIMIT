/* NO LIMIT · cadena.js
   La cadena cubana de oro rosado, en 3D de verdad (WebGL2, sin librerías): eslabones torcidos y limados, broche de caja con
   diamantes y el dije del logo con relieve. La usan tres escenas:
     NLCadena.Amarre(canvas)    la cadena amarrada a la tarjeta de pago (de forma distinta en cada plan)
     NLCadena.Colgada(canvas)   el collar puesto sobre la ventana de la oferta
     NLCadena.Estreno(listo)    al terminar de pagar: te pones la cadena, llueven billetes y ya eres miembro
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
  var VS_D = "#version 300 es\nlayout(location=0) in vec3 aP;\n" + PRO + "uniform mat4 uMod; uniform sampler2D uRel; uniform vec4 uDije, uSom; out vec2 vU; out vec3 vP; flat out float vS;\n" +
    "void main(){ vU = aP.xy; vS = aP.z; float h = texture(uRel, aP.xy).r * uDije.z; vec4 w = uMod * vec4((aP.x - uDije.x) * uDije.w, (aP.y * uDije.y - .02) * uDije.w, h * aP.z * uDije.w, 1.); vP = w.xyz; if (uSom.w > 0.) { gl_Position = vec4((w.xy + w.z * vec2(.16, .42)) / uSom.xy, 0., 1.); return; } gl_Position = pro(w.xyz); }";
  var FS_D = "#version 300 es\nprecision highp float;\nin vec2 vU; in vec3 vP; flat in float vS; out vec4 o; uniform sampler2D uRel, uFoto; uniform vec4 uCam; uniform mat4 uMod; uniform float uAl;\n" + LUZ +
    "void main(){ vec4 f = texture(uFoto, vU); float bo = clamp((f.a - .5) / max(fwidth(f.a), .02) + .5, 0., 1.); if (bo < .04) discard; vec3 t = texture(uRel, vU).rgb; vec2 xy = t.bg * 2. - 1.; vec3 n = vec3(xy.x, -xy.y, sqrt(max(1. - dot(xy, xy), .02))); n.z *= vS; n = normalize(mat3(uMod) * n);\n" +
    "  vec3 v = normalize(vec3(0., 0., uCam.w) - vP); vec3 g = pow(f.rgb, vec3(2.2)); float lu = dot(g, vec3(.3, .55, .15)); float ao = smoothstep(.0, .22, t.r) * .55 + .45;\n" +
    "  vec3 c = oro(n, v, .05 + length(fwidth(n)) * .3, ao); c = mix(c * 1.12, g * 1.8, .34); o = vec4(tono(c), 1.) * uAl * bo; }";
  /* la tarjeta: solo tapa lo que va por atrás y recibe la sombra */
  var VS_T = "#version 300 es\nlayout(location=0) in vec3 aP;\n" + PRO + "uniform mat4 uMod; uniform vec3 uTar; out vec2 vC; void main(){ vC = aP.xy * uTar.xy; gl_Position = pro((uMod * vec4(vC, 0., 1.)).xyz); }";
  var FS_T = "#version 300 es\nprecision highp float; in vec2 vC; out vec4 o; uniform vec3 uTar; uniform float uSo; uniform sampler2D uSomb;\n" +
    "void main(){ vec2 q = abs(vC) - uTar.xy + uTar.z; if (length(max(q, 0.)) > uTar.z) discard; vec2 u = vC / uTar.xy * .5 + .5; float s = 0.; for (int i = 0; i < 12; i++) { float a = float(i) * 2.4, r = sqrt(float(i) + .5) * .0105; s += textureLod(uSomb, u + vec2(cos(a) * r * uTar.y / uTar.x, sin(a) * r), 2.2).a; } s /= 12.; s = max(s, textureLod(uSomb, u, 1.).a * .55); o = vec4(.10, .03, .02, 1.) * s * uSo; o.rgb *= .5; }";

  /* los billetes: una hojita que se dobla; por los dos lados, con luz de lado y más borrosos si están lejos o pegados a ti */
  var VS_B = "#version 300 es\nlayout(location=0) in vec3 aP; layout(location=3) in vec4 iP; layout(location=4) in vec4 iQ; layout(location=5) in vec3 iB;\n" + PRO +
    "out vec2 vU; out vec3 vN; flat out vec3 vB; out float vZ; vec3 gira(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }\n" +
    "void main(){ vec2 a = aP.xy; float s = a.x * 2., o = iB.z, z = iB.x * (s * s - .35) * .5 + .035 * sin(a.x * 9. + o) + .03 * sin(a.y * 7. + a.x * 4. + o * 1.7); float dx = iB.x * 2. * s + .315 * cos(a.x * 9. + o), dy = .21 * cos(a.y * 7. + a.x * 4. + o * 1.7);\n" +
    "  vec3 l = vec3(a.x * (1. - abs(iB.x) * s * s * .14), a.y * .43, z); vec3 w = gira(iQ, l * iP.w) + iP.xyz; vN = gira(iQ, normalize(vec3(-dx * .9, -dy, 1.))); vU = vec2(a.x + .5, (a.y + .5 + iB.y) * .5); vB = iB; vZ = w.z; gl_Position = pro(w); }";
  var FS_B = "#version 300 es\nprecision highp float; in vec2 vU; in vec3 vN; flat in vec3 vB; in float vZ; out vec4 o; uniform sampler2D uFoto; uniform vec4 uCam; uniform float uAl, uOs;\n" +
    "void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; if (n.z < 0.) n = -n; float d = uCam.w, le = clamp(-vZ / (d * .8), 0., 1.), ce = clamp((vZ - d * .2) / (d * .32), 0., 1.); vec2 q = vU; if (gl_FrontFacing) q.x = 1. - q.x; vec3 t = texture(uFoto, q, le * .6 + ce * 2.6).rgb; t = pow(t, vec3(2.2));\n" +
    "  float k = max(dot(n, normalize(vec3(-.45, -.62, .64))), 0.), e = pow(max(dot(n, normalize(vec3(.35, -.35, .87))), 0.), 22.), r = pow(1. - n.z, 2.); vec3 c = t * (.20 + 1.05 * k + .18 * n.z) + vec3(1., .82, .70) * (e * .12 + r * .10); c *= mix(1., .38, le * uOs); o = vec4(pow(c, vec3(.4545)), 1.) * uAl; }";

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
    NL.fotos().then(function (f) { NL.imgDije = f[0]; if (gl.isContextLost()) return; tF = tex(f[0]); tR = tex(f[1]); yo.dije = true; }, function () {});
    var SW = 512, SH = 320, tS = gl.createTexture(), fS = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tS); gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, SW, SH); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, fS); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tS, 0);
    yo.ok = true;
    /* billetes: programa y malla solo si se piden */
    var BP = null, mBi = null, tB = null, bufB = null, dB = null, MB = 96;
    yo.billetes = function (img) {
      BP = prog(VS_B, FS_B); tB = tex(img); var v = [], ix = [], NX = 12, NY = 4, i, j; for (j = 0; j <= NY; j++) for (i = 0; i <= NX; i++) v.push(i / NX - .5, j / NY - .5, 0); for (j = 0; j < NY; j++) for (i = 0; i < NX; i++) { var k = j * (NX + 1) + i; ix.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1); }
      mBi = simple(v, ix); gl.bindVertexArray(mBi.a); bufB = gl.createBuffer(); dB = new Float32Array(MB * 11); gl.bindBuffer(gl.ARRAY_BUFFER, bufB); gl.bufferData(gl.ARRAY_BUFFER, dB.byteLength, gl.DYNAMIC_DRAW); [[3, 4, 0], [4, 4, 16], [5, 3, 32]].forEach(function (q) { gl.enableVertexAttribArray(q[0]); gl.vertexAttribPointer(q[0], q[1], gl.FLOAT, false, 44, q[2]); gl.vertexAttribDivisor(q[0], 1); });
    };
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
      function elDije(m, w, som) { com(D); gl.uniform4f(D.u.uSom, som ? som[0] : 0, som ? som[1] : 0, 0, som ? 1 : 0); gl.uniformMatrix4fv(D.u.uMod, false, m); gl.uniform4f(D.u.uDije, .405, 302 / 720, .044, w); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tF); gl.uniform1i(D.u.uFoto, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tR); gl.uniform1i(D.u.uRel, 1); gl.bindVertexArray(mD.a); gl.drawElements(gl.TRIANGLES, mD.n, gl.UNSIGNED_SHORT, 0); }
      if (e.tar) {                                       // sombra de la cadena sobre la tarjeta
        gl.bindFramebuffer(gl.FRAMEBUFFER, fS); gl.viewport(0, 0, SW, SH); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); com(E); gl.uniform4f(E.u.uSom, e.tar[0], e.tar[1], 0, 1); grupo(mE, e.es, LIMA, 0, M); if (e.br.length) grupo(mB, e.br, 0, 1, M); if (e.dije && e.dije.l && tF) elDije(e.dije.l, e.dije.w, e.tar);
        gl.bindTexture(gl.TEXTURE_2D, tS); gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, FB); gl.viewport(0, 0, canvas.width, canvas.height); gl.depthMask(true); var f = e.fondo || 0; gl.clearColor(0, 0, 0, f); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (e.tar) { com(T); gl.uniformMatrix4fv(T.u.uMod, false, M); gl.uniform3f(T.u.uTar, e.tar[0], e.tar[1], e.tar[2]); gl.uniform1f(T.u.uSo, e.sombra || .62); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tS); gl.uniform1i(T.u.uSomb, 0); gl.bindVertexArray(mT.a); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); }
      com(E); gl.uniform4f(E.u.uSom, 0, 0, 0, 0); grupo(mE, e.es, LIMA, 0, M); if (e.br.length) grupo(mB, e.br, 0, 1, M); if (e.ar) { grupo(mA, e.ar.filter(function (a) { return !a.r; }), 0, 2, ID); grupo(mR, e.ar.filter(function (a) { return a.r; }), 0, 2, ID); }
      if (e.dije && tF) elDije(e.dije.m, e.dije.w);
      if (e.bi && e.bi.length && BP) {
        var nb = Math.min(MB, e.bi.length); for (var i = 0; i < nb; i++) { var b = e.bi[i], k = i * 11, ca = Math.cos(b.a / 2), sa = Math.sin(b.a / 2), cb = Math.cos(b.b / 2), sb = Math.sin(b.b / 2), cc = Math.cos(b.c / 2), sc = Math.sin(b.c / 2), q0 = sa * cb, q1 = ca * sb, q2 = sa * sb, q3 = ca * cb;      // giro: z(c) · y(b) · x(a)
          dB[k] = b.x; dB[k + 1] = b.y; dB[k + 2] = b.z; dB[k + 3] = b.e; dB[k + 4] = cc * q0 - sc * q1; dB[k + 5] = cc * q1 + sc * q0; dB[k + 6] = -cc * q2 + sc * q3; dB[k + 7] = cc * q3 + sc * q2; dB[k + 8] = b.k; dB[k + 9] = b.t; dB[k + 10] = b.ph; }
        com(BP); gl.uniform1f(BP.u.uAl, e.alBi === undefined ? 1 : e.alBi); gl.uniform1f(BP.u.uOs, e.osc === undefined ? 1 : e.osc); gl.bindBuffer(gl.ARRAY_BUFFER, bufB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dB, 0, nb * 11); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tB); gl.uniform1i(BP.u.uFoto, 0); gl.bindVertexArray(mBi.a); gl.drawElementsInstanced(gl.TRIANGLES, mBi.n, gl.UNSIGNED_SHORT, 0, nb);
      }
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
  /* ================================================================== una cuerda de puntos (Verlet) sin generar basura */
  function Cuerda(n, paso, cerrada) {
    var x = new Float64Array(n * 3), o = new Float64Array(n * 3), w = new Float64Array(n).fill(1); this.n = n; this.x = x; this.w = w;
    this.p = function (i) { i *= 3; return [x[i], x[i + 1], x[i + 2]]; };
    this.pon = function (i, a, b, c) { i *= 3; x[i] = o[i] = a; x[i + 1] = o[i + 1] = b; x[i + 2] = o[i + 2] = c; };
    this.corre = function (dx, dy, dz) { for (var i = 0; i < n * 3; i += 3) { x[i] += dx; o[i] += dx; x[i + 1] += dy; o[i + 1] += dy; x[i + 2] += dz; o[i + 2] += dz; } };
    this.empuja = function (i, a, b, c) { i *= 3; o[i] -= a; o[i + 1] -= b; o[i + 2] -= c; };
    this.paso = function (h, gx, gy, gz, amort, vueltas) {
      var i, k, a = gx * h * h, b = gy * h * h, c = gz * h * h, m = cerrada ? n : n - 1;
      for (i = 0; i < n; i++) { k = i * 3; if (!w[i]) continue; var vx = (x[k] - o[k]) * amort + a, vy = (x[k + 1] - o[k + 1]) * amort + b, vz = (x[k + 2] - o[k + 2]) * amort + c; o[k] = x[k]; o[k + 1] = x[k + 1]; o[k + 2] = x[k + 2]; x[k] += vx; x[k + 1] += vy; x[k + 2] += vz; }
      while (vueltas--) for (i = 0; i < m; i++) { k = i * 3; var j = (i + 1) % n, q = j * 3, s = w[i] + w[j]; if (!s) continue; var dx = x[q] - x[k], dy = x[q + 1] - x[k + 1], dz = x[q + 2] - x[k + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, e = (l - paso) / l / s, f = e * w[i], g = e * w[j]; x[k] += dx * f; x[k + 1] += dy * f; x[k + 2] += dz * f; x[q] -= dx * g; x[q + 1] -= dy * g; x[q + 2] -= dz * g; }
    };
  }
  function ejes(m) { return [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]]; }

  /* ================================================================== COLGADA: el collar puesto sobre la ventana de la oferta */
  NL.Colgada = function (canvas) {
    var yo = this, M = new Motor(canvas); yo.ok = M.ok; if (!M.ok) return;
    var g = null, C = null, u = 1, zf = 1, N = 0, bajo = 0, xa = 0, T = 0, resto = 0, ant = null, pg = 0, pgv = 0, vx0 = 0, brI = 0;
    /* pw, ph: la ventana; cae: cuánto baja la cadena desde la orilla de arriba */
    yo.medir = function (W, H, dpr, cx, cy, pw, ph, r, cae, dw) {
      M.medir(W, H, dpr); g = { W: W, H: H, cx: cx, cy: cy, pw: pw, ph: ph, r: r, dw: dw }; u = Math.max(8.6, Math.min(15.5, pw * .0272)); zf = LIMA * u + 1.4; xa = pw * .325;
      var paso = PASO * u, L = 0, x, y, px = -xa, py = 0, i; for (i = 1; i <= 60; i++) { x = mez(-xa, xa, i / 60); y = cae * (1 - Math.pow(Math.abs(x) / xa, 2.1)); L += Math.sqrt((x - px) * (x - px) + (y - py) * (y - py)); px = x; py = y; }
      N = Math.round(L / paso); if (N % 2) N++; N++; C = new Cuerda(N, L / (N - 1), false); bajo = (N - 1) / 2; brI = Math.round(N * .2);
      for (i = 0; i < N; i++) { x = mez(-xa, xa, i / (N - 1)); C.pon(i, x, -ph / 2 + cae * (1 - Math.pow(Math.abs(x) / xa, 2.1)), zf); } C.w[0] = C.w[N - 1] = 0; C.w[bajo] = .25;
      for (i = 0; i < 400; i++) C.paso(1 / 120, 0, 3400, 0, .97, 18);
    };
    yo.dije = function () { return M.dije; };
    /* mod: matriz de la ventana; ac: su aceleración [x, y] en px/s2 (la cadena se queda atrás); giro: rz */
    yo.cuadro = function (dt, mod, ac, giro, luz, quieta) {
      if (!C || !M.ok) return; T += dt; if (!quieta) { resto = Math.min(resto + dt, .1); while (resto >= 1 / 120) { resto -= 1 / 120; var s = Math.sin(giro), c0 = Math.cos(giro), ax = -lim(ac[0], -9000, 9000), ay = 3400 - lim(ac[1], -9000, 9000); C.paso(1 / 120, ax * c0 + ay * s, -ax * s + ay * c0, 0, .985, 16); } }
      var es = [], br = [], i, b = C.p(bajo), Y = -g.ph / 2;
      for (i = 0; i < N - 1; i++) { var A = C.p(i), B = C.p(i + 1), m = por(sum(A, B), .5), o = { p: m, q: marco(res(B, A), [0, 0, 1]), e: u }; (i === brI ? br : es).push(o); }
      [-1, 1].forEach(function (s) { es.push({ p: [s * (xa + u * .16), Y - zf * .72, 0], q: marco([s * .10, .25, -1], [0, -1, -.1]), e: u }, { p: [s * (xa + u * .2), Y + u * .5, -zf - 1], q: marco([s * .1, 1, 0], [0, 0, -1]), e: u }); });     // la vuelta por la orilla
      var c = sum(b, [0, LIMA * u * .5, zf * .35]); if (ant !== null) { var vx = (b[0] - ant) / Math.max(dt, .004); pgv += lim((vx - vx0) * -.004, -1.2, 1.2); vx0 = vx; } ant = b[0];
      pgv += (-(pg + giro * .9) * 44 - pgv * 2.2) * dt; pg = lim(pg + pgv * dt, -.8, .8); if (quieta) pg = 0;
      var G = rz(pg + (quieta ? 0 : Math.sin(T * 1.25) * .022)); function abajo(d, z) { return sum(c, aplica(G, [0, d * u, z || 0])); }
      var mw = function (l) { return mult(mod, l); }, e1 = ejes(mw(mult(G, ry(.12)))), e2 = ejes(mw(mult(G, ry(1.2)))), gy = (quieta ? 0 : Math.sin(T * .85) * .10) + luz[0] * .12, e3 = ejes(mult(G, ry(gy))), dl = matriz(abajo(2.0, zf * .4), e3[0], e3[1], e3[2]);
      M.cuadro({ cx: g.cx, cy: g.cy, d: 1300, luz: luz, dest: .6, mod: mod, tar: [g.pw / 2, g.ph / 2, g.r], sombra: .5, es: es, br: br, ar: [{ p: aplica(mod, abajo(.5, 2)), q: quat(e1[0], e1[2]), e: u * .80 }, { p: aplica(mod, abajo(1.72, 4)), q: quat(e2[0], e2[2]), e: u * .42, r: 1 }], dije: { m: mult(mod, dl), l: dl, w: g.dw } });
    };
    yo.cerrar = function () { M.cerrar(); yo.ok = false; };
  };

  /* ================================================================== billetes de NO LIMIT (dibujo propio: valen ∞) */
  function billete(dije) {
    var W = 768, H = 330, c = document.createElement("canvas"); c.width = W; c.height = H * 2; var x = c.getContext("2d");
    [["#e3efd2", "#a9cd97", "#17613a", "#0b3f24"], ["#fbe9df", "#f0c9b4", "#a3553a", "#7a3421"]].forEach(function (k, f) {
      x.save(); x.translate(0, f * H); x.beginPath(); x.rect(0, 0, W, H); x.clip(); var g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, k[0]); g.addColorStop(.5, k[1]); g.addColorStop(1, k[0]); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.strokeStyle = k[2]; x.globalAlpha = .34; x.lineWidth = 1.3; for (var a = 0; a < 26; a++) { x.beginPath(); for (var i = 0; i <= W; i += 6) { var y = H / 2 + Math.sin(i * .017 + a * .24) * (18 + a * 4.6) * Math.cos(i * .0041 + .6); if (i) x.lineTo(i, y); else x.moveTo(i, y); } x.stroke(); }
      x.globalAlpha = 1; x.lineWidth = 9; x.strokeRect(19, 19, W - 38, H - 38); x.lineWidth = 2.5; x.strokeRect(32, 32, W - 64, H - 64);
      x.fillStyle = k[0]; x.beginPath(); x.ellipse(W / 2, H / 2, 214, 108, 0, 0, 7); x.fill(); x.lineWidth = 5; x.stroke(); x.lineWidth = 1.6; x.beginPath(); x.ellipse(W / 2, H / 2, 200, 96, 0, 0, 7); x.stroke();
      var l = document.createElement("canvas"); l.width = 340; l.height = 143; var q = l.getContext("2d"); q.drawImage(dije, 0, 0, 340, 143); q.globalCompositeOperation = "source-in"; q.fillStyle = k[3]; q.fillRect(0, 0, 340, 143); x.drawImage(l, W / 2 - 160, H / 2 - 66, 320, 135);
      x.fillStyle = k[3]; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "900 92px Arial, sans-serif"; x.fillText("\u221e", 104, 78); x.fillText("\u221e", W - 104, 78); x.fillText("\u221e", 104, H - 84); x.fillText("\u221e", W - 104, H - 84); x.restore();
    });
    return c;
  }

  /* ================================================================== ESTRENO: te pones la cadena y ya eres miembro
     1) cae el collar y se columpia  2) viene hacia ti y te pasa por la cabeza  3) te cae en el pecho, con su golpe
     4) llueven billetes  5) "Gracias por comprar con nosotros" y "Ya eres miembro NO LIMIT"  6) se abre el ¡Listo!          */
  NL.Estreno = function (al_abrir) {
    return new Promise(function (fin) {
      var caja = document.createElement("div"); caja.className = "estreno"; caja.innerHTML = '<div class="es-fondo"></div><canvas aria-hidden="true"></canvas><p class="es-voz" role="status"></p><div class="es-txt" aria-hidden="true"></div><button type="button" class="es-saltar">Saltar</button>'; document.body.appendChild(caja);
      var cv = caja.querySelector("canvas"), txt = caja.querySelector(".es-txt"), fondo = caja.querySelector(".es-fondo"), voz = caja.querySelector(".es-voz"), M = null, abierto = false, cerrado = false; try { M = new Motor(cv); } catch (e) {} if (M && !M.ok) M = null;
      function abre() { if (!abierto) { abierto = true; caja.classList.add("sale"); al_abrir(); } }
      function fuera() { if (cerrado) return; cerrado = true; removeEventListener("keydown", tecla, true); if (M) M.cerrar(); caja.remove(); fin(); }
      function letras(lineas) {                              // cada letra cae flotando; las de antes se van hacia arriba
        var v = txt.firstChild; if (v) { v.classList.add("va"); setTimeout(function () { v.remove(); }, 620); } if (!lineas) return;
        var i = 0, n = document.createElement("div"); n.className = "es-frase"; lineas.forEach(function (l) { var d = document.createElement("div"); d.className = "es-ln" + (l[1] ? " " + l[1] : ""); l[0].split(" ").forEach(function (p, k) { if (k) d.appendChild(document.createTextNode(" ")); var w = document.createElement("span"); w.className = "es-p"; p.split("").forEach(function (c) { var s = document.createElement("span"); s.className = "es-c"; s.style.setProperty("--i", i++); s.textContent = c; w.appendChild(s); }); d.appendChild(w); }); n.appendChild(d); });
        if (v) txt.insertBefore(n, v); else txt.appendChild(n);
      }
      var W = innerWidth, H = innerHeight, angosto = W < H * .8, F1 = angosto ? [["Gracias por"], ["comprar con"], ["nosotros"]] : [["Gracias por comprar"], ["con nosotros"]], F2 = [["Ya eres miembro", "chica"], ["NO LIMIT", "marca"]];
      var saltar = false; function salta(e) { if (e) e.preventDefault(); if (T > .25) saltar = true; } function tecla(e) { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") { e.stopPropagation(); salta(e); } } caja.addEventListener("click", salta); addEventListener("keydown", tecla, true); voz.textContent = "Gracias por comprar con nosotros. Ya eres miembro NO LIMIT.";
      /* sin 3D o en una compu muy lenta: nada más las letras */
      function sencillo() { if (M) { M.cerrar(); M = null; } cv.remove(); caja.classList.add("sencillo"); T = 1; letras(F1); var t0 = performance.now(), dos = false; (function ve() { var t = performance.now() - t0; if (!dos && (t > 1700 || saltar)) { dos = true; if (!saltar) letras(F2); } if (t > 3900 || saltar) { letras(null); abre(); fondo.style.opacity = 0; setTimeout(fuera, 480); return; } setTimeout(ve, 60); })(); }
      var T = 0; if (!M) { sencillo(); return; }

      var mece = angosto ? .30 : 1, R = Math.min(H * .94, W * 1.26), D = 1150, u = R * .066 / ANCHO, paso = PASO * u, i, t; M.medir(W, H, Math.min(devicePixelRatio || 1, W < 900 ? 2 : 1.5));
      /* --- 1 y 2: el collar completo */
      var a = R * .215, hondo = R * .50, nb = Math.round(a * 2.12 / paso), nf = Math.round(2 * Math.sqrt(a * a + hondo * hondo) * 1.13 / paso); if (nf % 2) nf++; var N = nb + nf, A1 = new Cuerda(N, paso, true), bajo = nb + nf / 2, y1 = -H * .5 + Math.max(H * .115, (H - R * .80) * .5), pyA = 0, golpe = false;
      for (i = 0; i < N; i++) { if (i <= nb) { t = i / nb; A1.pon(i, mez(-a, a, t), Math.sin(t * Math.PI) * R * .05, -R * .06); } else { t = (i - nb) / nf; A1.pon(i, a * Math.cos(t * Math.PI), Math.sin(t * Math.PI) * hondo, 0); } } A1.w[0] = A1.w[nb] = 0; A1.w[bajo] = .22;
      function pasoA(h, px, py) { var b = (py - pyA) * .86; pyA = py; if (b) A1.corre(0, b, 0); A1.pon(0, -a + px, py, -R * .05); A1.pon(nb, a + px, py, -R * .05); A1.paso(h, 0, 3400, 0, .992, 26); }
      for (i = 0; i < 260; i++) pasoA(1 / 90, 0, 0); A1.corre(0, -H * 1.12, 0); pyA = -H * 1.12;
      /* --- 3: ya puesto. Las dos tiras salen de junto a tu cuello (al lado de la cámara) y bajan hasta el pecho */
      var zc = D * .74, esc = D / (D - zc), axC = (angosto ? W * .78 : W * .84) / esc, ayC = -H * .60 / esc, dirY = angosto ? .56 : .80, dirZ = angosto ? -.83 : -.60, zb = angosto ? D * .20 : D * .40, LC = (zc - zb) / -dirZ, nC = Math.round(2 * Math.sqrt(LC * LC + axC * axC) * 1.02 / paso); if (nC % 2) nC++; nC++;
      var C1 = new Cuerda(nC, paso, false), bajoC = (nC - 1) / 2, subeC = 0, lejosC = H * .95, yb = 0; C1.w[0] = C1.w[nC - 1] = 0; C1.w[bajoC] = angosto ? .18 : .45; for (i = 0; i < nC; i++) { t = i / (nC - 1); var f = 1 - Math.abs(t * 2 - 1); C1.pon(i, mez(-axC, axC, t), ayC + LC * dirY * f, zc + LC * dirZ * f); }
      function anclaC(dy) { C1.pon(0, -axC, ayC + dy, zc); C1.pon(nC - 1, axC, ayC + dy, zc); } anclaC(0); for (i = 0; i < 420; i++) C1.paso(1 / 90, 0, 3400 * dirY, 3400 * dirZ, .97, 26);
      /* se acomoda para que el dije quede siempre a la misma altura de la pantalla */
      yb = C1.p(bajoC); var quiero = (angosto ? .07 : .12) * H * (D - yb[2]) / D, mueve = quiero - yb[1]; ayC += mueve; C1.corre(0, mueve - lejosC, 0); subeC = -lejosC; anclaC(subeC);
      var dwC = Math.min(H * .60, W * (angosto ? .74 : .40)) * (D - yb[2]) / D;

      /* --- 4: billetes */
      var BI = [], tope = angosto ? 44 : 78, bw = angosto ? 116 : 158; function az(p, q) { return p + Math.random() * (q - p); }
      function nuevo(b, modo) {                              // modo 0: lluvia; 1: brota de abajo
        b.z = Math.random() < .16 ? az(D * .22, D * .50) : az(-D * .75, D * .16); var h = (D - b.z) / D; b.x = az(-.56, .56) * W * h; b.y = -(H * .5 * h + bw * az(.6, 2.4)); b.vx = az(-60, 60); b.vy = az(120, 320); b.vz = 0;
        if (modo) { var s = Math.random() < .5 ? -1 : 1; b.z = az(-D * .35, D * .30); h = (D - b.z) / D; b.x = s * az(.30, .58) * W * h; b.y = H * .5 * h + bw * az(.4, 1.2); b.vx = -s * az(120, 760); b.vy = -az(1500, 2900) * Math.sqrt(H / 900) * h; }
        b.a = az(0, 6.3); b.b = az(0, 6.3); b.c = az(-.9, .9); b.wa = az(1.6, 4.6) * (Math.random() < .5 ? -1 : 1); b.wb = az(-1.2, 1.2); b.wc = az(-.5, .5); b.ph = az(0, 6.3); b.f = az(1.4, 2.6); b.k = az(.10, .34) * (Math.random() < .5 ? -1 : 1); b.t = Math.random() < .3 ? 1 : 0; b.e = bw * az(.88, 1.12); return b;
      }
      function billetes(dt, llueve, cuantos) {
        for (var i = BI.length - 1; i >= 0; i--) {
          var b = BI[i], h = (D - b.z) / D, fr = 1 - Math.exp(-2.4 * dt); b.vy += (330 * (.75 + .35 * Math.abs(Math.sin(b.a))) - b.vy) * fr; b.vx += (-b.vx * .9 + Math.sin(T * b.f + b.ph) * 260) * dt * 1.4; b.x += b.vx * dt; b.y += b.vy * dt; var viv = 1 + Math.min(2.2, Math.abs(b.vy) / 700); b.a += b.wa * dt * viv; b.b += b.wb * dt * viv; b.c += b.wc * dt;
          if (b.y > H * .5 * h + b.e && b.vy > 0) { if (llueve && BI.length <= cuantos) nuevo(b, 0); else BI.splice(i, 1); }
        }
        if (llueve && BI.length < cuantos && Math.random() < dt * 26) BI.push(nuevo({}, 0));
      }

      var ult = 0, resto = 0, ang = 0, angv = 0, xb = null, vxb = 0, tiro = 0, imp = 0, frase = 0, CAE = .80, VA = 1.80, PASA = 2.52, CAEC = 2.60, SUELO = 3.00, L1 = 3.30, L2 = 5.15, FIN = 7.75, COLA = 9.9, tFin = 0, ini = 0, n = 0, limite = performance.now() + 1800;
      function pend(dt, v) { if (xb !== null) angv += lim((v - vxb) * -.0016, -1.2, 1.2); vxb = v; angv += (-ang * 34 - angv * 1.9) * dt; ang += angv * dt; }
      function cuadro(ms) {
        if (cerrado) return; var dt = Math.min(.1, ult ? (ms - ult) / 1000 : .016); ult = ms; if (!M.dije && T === 0 && ms < limite) { requestAnimationFrame(cuadro); return; }
        if (!ini) { ini = ms; if (NL.imgDije) M.billetes(billete(NL.imgDije)); } if (++n === 9 && ms - ini > 1150) { sencillo(); return; }          // compu muy lenta
        if (n > 9 && T < 1 && dt > .09) tope = Math.min(tope, 26); T += dt; if (!tFin && ms - ini > 11500) saltar = true; if (saltar && !tFin) { tFin = T; T = Math.max(T, .3); }
        var z = lim((T - VA) / (PASA - VA), 0, 1), enA = T < PASA && !tFin, sal = tFin ? lim((T - tFin) / .55, 0, 1) : 0, es = [], br = [], ar = [], dije = null, mod = null, cx = W / 2, cy = H / 2, luz = [0, 0], barr;
        resto += dt; var h = 1 / 120;
        if (enA) {
          while (resto >= h) { resto -= h; var tt = lim(T / CAE, 0, 1), y = mez(-H * 1.12, 0, 1 - Math.pow(1 - tt, 2.2)); if (!golpe && tt > .74) { golpe = true; var y0 = A1.p(0)[1]; for (i = 0; i < N; i++) { var c0 = lim(A1.p(i)[1] - y0, 0, hondo) / hondo; A1.empuja(i, R * .006 * c0 * mece, -R * .011 * c0, -R * .004 * c0); } } pasoA(h, Math.sin(tt * Math.PI) * -R * .10 * mece, y); }
          var b = A1.p(bajo); pend(dt, xb === null ? 0 : (b[0] - xb) / Math.max(dt, .004)); xb = b[0];
          /* antes de ponértela se hace tantito para atrás; luego se abre, se inclina y pasa por tu cabeza */
          var toma = Math.sin(lim((T - VA + .30) / .42, 0, 1) * Math.PI) * -.07, zz = toma + z * z * (1.7 * z + .3) / 2, yaw = (1 - Math.pow(lim(T / 1.5, 0, 1), .6)) * -1.05 + Math.sin(T * 1.5) * .07 * (1 - z), ojo = hondo * .47, kc = lim(z * 1.8, 0, 1); kc = kc * kc * (3 - 2 * kc); cy = mez(H * .5 + y1, H * .5, kc);
          mod = mult(mult([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -ojo * kc, zz * D * 1.5, 1], mult(ry(yaw), rx(-.42 * kc * kc))), [1 + .38 * z * z, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
          var kb = N - Math.round(nf * .17); for (i = 0; i < N; i++) { var A = A1.p(i), B = A1.p((i + 1) % N), m = por(sum(A, B), .5), rad = uni([m[0], m[1] - hondo * .42, 0]), nn = i < nb ? [0, -.25, .97] : [rad[0] * .5, rad[1] * .32, .9]; (i === kb ? br : es).push({ p: m, q: marco(res(B, A), nn), e: u * (i === kb ? 1.08 : 1) }); }
          colgar(aplica(mod, sum(b, [0, LIMA * u * .6, 0])), yaw * .9 + Math.sin(T * 1.9) * .16, R * .56, 1); barr = lim((T - .75) / .95, 0, 1); luz[0] = mez(-2.2, 2.2, barr) * (barr < 1 ? 1 : 0);
        } else {
          /* te cae en el pecho */
          var cae = lim((T - CAEC) / (SUELO - CAEC), 0, 1), yq = -lejosC * (1 - cae * cae), arriba = sal ? -H * .9 * sal * sal : 0; if (tFin && T < SUELO) arriba = -9999;
          while (resto >= h) { resto -= h; var d = yq + arriba - subeC, dd = d * Math.min(1, h * 60); subeC += dd; if (dd) { C1.corre(0, dd * .9, 0); } anclaC(subeC); C1.paso(h, 0, 3400 * dirY, 3400 * dirZ, .968, 26); }
          if (cae >= 1 && !tiro && !tFin) { tiro = 1; imp = 1; for (i = 0; i < nC; i++) { var kk = 1 - Math.abs(i / (nC - 1) * 2 - 1); C1.empuja(i, 1.6 * kk, -4.6 * kk, 2.6 * kk); } for (i = 0; i < tope * .62; i++) BI.push(nuevo({}, 1)); }
          var q = C1.p(bajoC); if (!enA && xb !== null && T - PASA < .15) { xb = q[0]; vxb = 0; } pend(dt, (q[0] - xb) / Math.max(dt, .004)); xb = q[0]; imp *= Math.exp(-dt * 6.5); cx += Math.sin(T * 71) * 9 * imp; cy += Math.sin(T * 57 + 1) * 15 * imp;
          if (T > CAEC - .05 && arriba > -9000) { for (i = 0; i < nC - 1; i++) { var A2 = C1.p(i), B2 = C1.p(i + 1), m2 = por(sum(A2, B2), .5), lado = lim(m2[0] / axC, -1, 1); if (m2[2] > D * .97) continue; es.push({ p: m2, q: marco(res(B2, A2), uni([-lado * .25, -m2[1] / D * .4, 1])), e: u }); } colgar(sum(q, [0, LIMA * u * .6, LIMA * u * .5]), Math.sin(T * 1.15) * .13 + ang * .4, dwC, dwC / (R * .56)); }
          barr = (T - SUELO - .1) % 2.1 / 1.1; luz[0] = barr < 1 ? mez(-2.2, 2.2, lim(barr, 0, 1)) : .15 * Math.sin(T * 2);
        }
        function colgar(c, gy, w, k) { var G = mult(rz(ang), rx(Math.sin(T * 2.1) * .05)), j = lim(k, .72, 1); function ab(d) { return sum(c, aplica(G, [0, d * u * j, 0])); } var e1 = ejes(mult(G, ry(gy * .5 + .1))), e2 = ejes(mult(G, ry(gy + 1.35))), e3 = ejes(mult(G, ry(gy))); ar.push({ p: ab(.45), q: quat(e1[0], e1[2]), e: u * .86 * j }, { p: ab(1.75), q: quat(e2[0], e2[2]), e: u * .42 * j, r: 1 }); dije = { m: matriz(ab(2.02), e3[0], e3[1], e3[2]), w: w }; }
        /* dinero: empieza poquito, revienta con el golpe y sigue cayendo cuando ya se abrió el ¡Listo! */
        var hasta = tFin ? tFin + 1.5 : COLA - 1.4; billetes(dt, T > .5 && T < hasta, T < SUELO ? Math.round(tope * .28) : T < FIN && !tFin ? tope : Math.round(tope * .6));
        if (!tFin) { if (frase < 1 && T > L1) { frase = 1; letras(F1); } if (frase < 2 && T > L2) { frase = 2; letras(F2); } if (T > FIN) tFin = T; } if (tFin && !abierto && T > tFin + .12) { letras(null); abre(); }
        var velo = Math.min(lim(T / .22, 0, 1), 1 - lim((T - tFin - .05) / .5, 0, 1) * (tFin ? 1 : 0)); fondo.style.opacity = (velo * .965).toFixed(3); var fuga = tFin ? lim((tFin + 2.15 - T) / .5, 0, 1) : 1;
        M.cuadro({ cx: cx, cy: cy, d: D, luz: luz, dest: .7, mod: mod, es: es, br: br, ar: ar, dije: dije, bi: BI, al: 1, alBi: fuga, osc: velo });
        if (tFin && T > tFin + 2.2) { fuera(); return; } requestAnimationFrame(cuadro);
      }
      if (NL.prueba) NL.prueba.cuadro = cuadro; else requestAnimationFrame(cuadro);
    });
  };
  NL.mult = mult; NL.rx = rx; NL.ry = ry; NL.rz = rz; NL.aplica = aplica;
})();
