/* NO LIMIT · bandera.js: la bandera de oro rosado que ondea atrás de los planes (WebGL2, sin librerías). Solo se enciende cuando está cerca. */
(function () {
  "use strict";
  var S = window.NLSecc, caja = document.getElementById("bandera"); if (!S || !caja) return;
  var BASE = (document.currentScript && document.currentScript.src || "").replace(/[^\/]*$/, ""), lim = S.lim, foto = null, cv = null, gl = null, P = null, U = {}, va = null, n = 0, tex = null, W = 1, H = 1, dpr = 1, y0 = 0, largo = 1, baja = 0, mx = 0, my = 0, rx = 0, ry = 0, lista = false;
  var VS = "#version 300 es\nlayout(location=0) in vec2 a; uniform vec2 uLienzo, uTam, uGiro; uniform vec4 uPos; uniform float uT, uAbre, uSom; out vec2 vU; out vec3 vN;\n" +
    "float ola(vec2 q){ float s = .35 + .65 * q.x, k = 1. + 2.4 * (1. - uAbre); return uTam.x * k * s * (.030 * sin(5.6 * q.x + 1.6 * q.y - uT * 1.25) + .013 * sin(10.5 * q.x - 3.1 * q.y - uT * 1.9 + 1.) + .010 * sin(4. * q.y + 7. * q.x - uT * .8)); }\n" +
    "void main(){ vU = a; float e = .006, z = ola(a), dx = (ola(a + vec2(e, 0.)) - z) / (e * uTam.x), dy = (ola(a + vec2(0., e)) - z) / (e * uTam.y); vN = vec3(-dx, -dy, 1.);\n" +
    "  vec3 p = vec3((a.x - .5) * uTam.x * mix(.55, 1., uAbre), (a.y - .5) * uTam.y + uTam.y * .020 * sin(4.4 * a.x - uT * 1.1), z);\n" +
    "  float c = cos(uGiro.x), s = sin(uGiro.x); p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y); float cy = cos(uPos.z), sy = sin(uPos.z); p = vec3(cy * p.x + sy * p.z, p.y, -sy * p.x + cy * p.z); float cx = cos(uPos.w), sx = sin(uPos.w); p = vec3(p.x, cx * p.y - sx * p.z, sx * p.y + cx * p.z);\n" +
    "  if (uSom > 0.) { p.xy += vec2(uTam.x * .012, uTam.x * .030); p.z = -10.; } float h = (1800. - p.z) / 1800.; vec2 q = p.xy + uPos.xy * h; gl_Position = vec4(q.x / uLienzo.x * 2. - h, h - q.y / uLienzo.y * 2., 0., h); }";
  var FS = "#version 300 es\nprecision highp float; in vec2 vU; in vec3 vN; out vec4 o; uniform sampler2D uF; uniform float uSom, uT, uAl; uniform vec2 uGiro;\n" +
    "void main(){ if (uSom > 0.) { float a = textureLod(uF, vU, 5.2).a; o = vec4(.22, .10, .08, 1.) * a * .26 * uAl; return; }\n" +
    "  vec2 q = vU + vec2(.0045 * sin(9. * vU.y + 5. * vU.x - uT * 1.1), .006 * sin(8. * vU.x - uT * 1.25)) * smoothstep(0., .05, vU.x) * smoothstep(1., .95, vU.x) * smoothstep(0., .06, vU.y) * smoothstep(1., .94, vU.y); vec4 c = texture(uF, q); vec3 n = normalize(vN);\n" +
    "  float l = dot(n, normalize(vec3(-.45, -.62, .64))), b = l - .64; vec3 h = normalize(vec3(-.30, -.52, 1.55)); float e = pow(max(dot(n, h), 0.), 70.); c.rgb *= 1. + b * 1.05; c.rgb += (vec3(1., .90, .84) * e * .20 + .02) * c.a; o = c * uAl; }";
  function abre() {
    cv = document.createElement("canvas"); try { gl = cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, depth: false, powerPreference: "high-performance" }); } catch (e) { gl = null; } if (!gl) { cv = null; lista = false; S.sinGL = true; caja.classList.add("fija"); return; }
    function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error("bandera.js: " + gl.getShaderInfoLog(x)); return x; }
    P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P); ["uLienzo", "uTam", "uGiro", "uPos", "uT", "uAbre", "uSom", "uAl"].forEach(function (k) { U[k] = gl.getUniformLocation(P, k); });
    var NX = 84, NY = 44, v = [], ix = [], i, j; for (j = 0; j <= NY; j++) for (i = 0; i <= NX; i++) v.push(i / NX, j / NY); for (j = 0; j < NY; j++) for (i = 0; i < NX; i++) { var k = j * (NX + 1) + i; ix.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1); } n = ix.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, foto); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); caja.appendChild(cv); lista = true; tam();
  }
  function cierra() { if (!lista) return; lista = false; var x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); cv.remove(); cv = gl = null; }
  function tam() { W = caja.offsetWidth; H = caja.offsetHeight; var p = caja.parentNode; y0 = S.arriba(p); largo = p.offsetHeight; baja = -parseFloat(getComputedStyle(caja).marginBottom) || 0; if (!lista) return; dpr = Math.min(devicePixelRatio || 1, W < 900 ? 1.75 : 1.25); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  function cuadro(t, u, sube) {
    var movil = W < 900, w = movil ? W * 1.36 : Math.min(W * .80, H * 1.46), ab = S.quieto ? 1 : 1 - Math.pow(1 - lim(u, 0, 1), 2.4);
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(U.uLienzo, W, H); gl.uniform2f(U.uTam, w, w * 640 / 1074); gl.uniform2f(U.uGiro, (movil ? 40 : 33) * Math.PI / 180 - (1 - ab) * .22, 0); gl.uniform4f(U.uPos, W * .5, H * (movil ? .47 : .50) + sube, ry, rx); gl.uniform1f(U.uT, t); gl.uniform1f(U.uAbre, ab); gl.uniform1f(U.uAl, S.quieto ? 1 : lim(u * 3, 0, 1));
    gl.uniform1f(U.uSom, 1); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0); gl.uniform1f(U.uSom, 0); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0);
  }
  function pide() { if (foto || pide.ya) return; pide.ya = true; var i = new Image(); i.decoding = "async"; i.onload = function () { foto = i; }; i.src = BASE + "assets/bandera.webp"; }
  if (S.fino) addEventListener("pointermove", function (e) { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
  S.mide(tam);
  // hasta dónde se queda fija (el margen de abajo es negativo)
  function largoFijo() { return largo - H + baja; }
  function rev(dt, t) {
    var a = scrollY - y0, hh = innerHeight; if (a < -hh * 2.2 || a > largo + hh * 1.2) { if (lista) cierra(); return; } pide(); if (!foto || S.sinGL) return; if (!lista) { if (a < -hh * 1.3 || a > largo + hh * .4) return; abre(); if (!lista) return; }
    if (a < -hh || a > largo) return; ry += (mx * .22 - ry) * Math.min(1, dt * 3); rx += (-my * .16 - rx) * Math.min(1, dt * 3); 
    // mide más que la pantalla: entra completa por abajo, sube mientras la sección se queda fija y sale completa por arriba
    var w = W < 900 ? W * 1.36 : Math.min(W * .80, H * 1.46), g = (W < 900 ? 40 : 33) * Math.PI / 180, alto = w * (Math.sin(g) + .596 * Math.cos(g)) + H * .05, c = H * (W < 900 ? .47 : .50), ar = Math.max(0, alto / 2 - c), ab = Math.max(0, alto / 2 - (H - c)), fin = largoFijo(), k = lim(a / (hh * .42), 0, 1), k2 = lim((a - fin + hh * .42) / (hh * .42), 0, 1);
    k = k * k * (3 - 2 * k); k2 = k2 * k2 * (3 - 2 * k2); cuadro(t, (a + hh * .92) / (hh * .86), ar * (1 - k) - ab * k2);
  }
  if (!S.quieto) S.tarea(rev); else { var q = function () { rev(0, 2.2); }; addEventListener("scroll", q, { passive: true }); setInterval(function () { if (!lista) q(); }, 700); }
})();
