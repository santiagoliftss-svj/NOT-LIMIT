/* NO LIMIT · gota.js
   El líquido del logo, de verdad: gotas que nacen en las puntas de las letras, se estiran, se sueltan, caen y salpican
   en un charco que refleja el logo. Todo es WebGL2 propio (sin librerías). Si el navegador no trae WebGL2 o la persona
   pidió menos movimiento, la página se queda con el logo quieto y su reflejo de siempre.

   Cada gota es una superficie de revolución: basta su radio a cada altura para sacar la forma, el borde suave y la luz
   exacta, así que son baratas hasta en el cel.

     NLGota.Escenario(canvas, opciones)   logo + gotas + charco (portada y cierre)
     NLGota.Techo(canvas, opciones)       borde de una sección que escurre (tinta negra o porcelana)
     NLGota.Cortina(canvas)               la cortina líquida que tapa y destapa la pantalla                        */
(function () {
  "use strict";
  var NL = window.NLGota = {};
  var reducido = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  NL.reducido = reducido;
  NL.calidad = 1;                    // baja sola si la compu no alcanza (escena.js la ajusta)

  /* las puntas del logo (assets/marca.png, 1400 x 592): centro x, centro y y radio de cada bolita */
  var LOGO_W = 1400, LOGO_H = 592;
  var PUNTAS = [
    [129.5, 528, 19, 1.0], [316.5, 436, 16, .55], [443.5, 402, 13, .4], [529.5, 540, 19, 1.0], [717, 415, 14, .45], [796, 462, 13.5, .55],
    [885.5, 316, 11, .3], [969.5, 538, 17, .9], [1049.5, 426, 12, .4], [1188.5, 566, 18, 1.0], [1303.5, 263, 16, .45]
  ];

  /* ------------------------------------------------------------------ WebGL */
  function contexto(canvas) {
    try { return canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance", depth: false, stencil: false }); }
    catch (e) { return null; }
  }
  var probado = null;
  NL.hay = function () {
    if (probado !== null) return probado;
    var c = document.createElement("canvas"), g = contexto(c);
    probado = Boolean(g);
    if (g) { var x = g.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); }
    return probado;
  };
  function programa(gl, vs, fs) {
    function sh(tipo, src) {
      var s = gl.createShader(tipo);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("gota.js: " + gl.getShaderInfoLog(s));
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "a");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("gota.js: " + gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var nom = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ""); u[nom] = gl.getUniformLocation(p, nom); }
    return { p: p, u: u };
  }
  function cuadro(gl) {
    var b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  var VS = [
    "#version 300 es",
    "in vec2 a; uniform vec4 uCaja; uniform vec2 uLienzo; out vec2 p;",     // uCaja: x, y, ancho, alto en px de CSS
    "void main(){ p = uCaja.xy + a * uCaja.zw; vec2 c = p / uLienzo * 2. - 1.; gl_Position = vec4(c.x, -c.y, 0., 1.); }"
  ].join("\n");

  /* el material: porcelana blanca como la del logo (o tinta negra). n = (derecha, arriba, hacia ti) */
  var MATERIAL = [
    "uniform vec2 uLuz;",
    "vec3 porcelana(vec3 n){",
    "  float up = n.y * .5 + .5;",
    "  vec3 c = mix(vec3(.30,.295,.335), vec3(.655,.65,.695), smoothstep(.0,.44,up));",
    "  c = mix(c, vec3(.875,.875,.90), smoothstep(.46,1.,up));",
    "  float f = pow(1. - clamp(n.z,0.,1.), 2.4);",
    "  c = mix(c, vec3(.95,.95,.97), f * .72 * smoothstep(-.95,-.25,n.y));",
    "  vec2 m = n.xy - uLuz * .22;",
    "  float v = smoothstep(.28,.36,m.y) * (1. - smoothstep(.68,.78,m.y)) * (1. - smoothstep(.32,.42,abs(m.x + .04)));",
    "  c = mix(c, vec3(1.), v * .95);",
    "  float t1 = smoothstep(.095,.035,abs(m.x + .64)) * smoothstep(-.62,-.34,n.y) * (1. - smoothstep(.3,.55,n.y));",
    "  float t2 = smoothstep(.07,.022,abs(m.x - .60)) * smoothstep(-.66,-.4,n.y) * (1. - smoothstep(.22,.5,n.y));",
    "  c = mix(c, vec3(1.), t1 * .95 + t2 * .85);",
    "  c *= mix(1., .58, smoothstep(-.7,-1.,n.y));",
    "  return c;",
    "}",
    "vec3 tinta(vec3 n){",
    "  vec3 c = vec3(.012) + vec3(.06) * smoothstep(-.2,1.,n.y);",
    "  float f = pow(1. - clamp(n.z,0.,1.), 3.);",
    "  c += vec3(.20,.20,.215) * f * smoothstep(-1.,.2,n.y);",
    "  vec2 m = n.xy - uLuz * .22;",
    "  float t1 = smoothstep(.10,.03,abs(m.x + .60)) * smoothstep(-.6,-.3,n.y) * (1. - smoothstep(.35,.6,n.y));",
    "  float t2 = smoothstep(.06,.02,abs(m.x - .58)) * smoothstep(-.66,-.4,n.y) * (1. - smoothstep(.2,.5,n.y));",
    "  float v = smoothstep(.3,.36,m.y) * (1. - smoothstep(.66,.76,m.y)) * (1. - smoothstep(.3,.4,abs(m.x)));",
    "  c = mix(c, vec3(.94,.94,.96), clamp(t1 * .85 + t2 * .5 + v * .9, 0., 1.));",
    "  return c;",
    "}"
  ].join("\n");

  /* ------------------------------------------------------------------ una gota (superficie de revolución) */
  var FS_GOTA = [
    "#version 300 es",
    "precision highp float; in vec2 p; out vec4 o;",
    "uniform int uModo; uniform float uEje, uR, uDpr, uTinta, uAlfa, uDesde;",
    "uniform vec4 uA, uB;",                                                  // forma, segun el modo
    MATERIAL,
    "float bola(float y, float c, float r, float s){ float d = (y - c) / (r * s); return d * d < 1. ? (r / sqrt(s)) * sqrt(1. - d * d) : 0.; }",
    "float smax(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25 * smoothstep(0., k * .5, min(a, b)); }",
    "float perfil(float y){",
    "  if (uModo == 0) {",                                                   // colgando: bolita del logo + hilo + gota.  uA = (yTip, yGota, rGota, rHilo)
    "    float r = bola(y, uA.x, uR, 1.);",
    "    if (y > uA.x && y < uA.y) {",
    "      float s = (y - uA.x) / max(uA.y - uA.x, .001);",
    "      float h = uA.w + (uR * .96 - uA.w) * pow(1. - s, 3.2) + max(uA.z * .86 - uA.w, 0.) * pow(s, 3.6);",
    "      r = max(r, h);",
    "    }",
    "    return smax(r, bola(y, uA.y, uA.z, 1.06), uR * .22);",
    "  }",
    "  if (uModo == 1) {",                                                   // el hilo que se regresa.  uA = (yTip, largo)
    "    float r = bola(y, uA.x, uR, 1.);",
    "    if (y > uA.x && y < uA.x + uA.y) { float s = (y - uA.x) / max(uA.y, .001); r = max(r, uR * .96 * pow(1. - s, 2.4)); }",
    "    return r;",
    "  }",
    "  if (uModo == 2) {",                                                   // cayendo: gota + cola.  uA = (yGota, r, cola, estira)
    "    float r = bola(y, uA.x, uA.y, uA.w);",
    "    if (y < uA.x && y > uA.x - uA.z) { float s = (y - (uA.x - uA.z)) / max(uA.z, .001); r = max(r, (uA.y / sqrt(uA.w)) * .97 * pow(s, 2.1) * sqrt(s * (2. - s))); }",
    "    return r;",
    "  }",
    // el chorro que rebota del charco.  uA = (yAgua, alto, rTallo, rPunta)
    "  float h = uA.x - y; if (h < 0. || h > uA.y + uA.w) return 0.;",
    "  float s = clamp(h / max(uA.y, .001), 0., 1.);",
    "  float r = uA.z * (1. - .45 * s) * step(h, uA.y) + uR * 1.35 * exp(-h / (uR * .55));",
    "  return max(r, bola(y, uA.x - uA.y, uA.w, 1.08));",
    "}",
    "void main(){",
    "  float R = perfil(p.y); if (R <= 0.) discard;",
    "  float e = .35, d = (perfil(p.y + e) - perfil(p.y - e)) / (2. * e);",
    "  float x = p.x - uEje - uB.x * sin((p.y - uA.x) * uB.y);",
    "  float dist = (R - abs(x)) / sqrt(1. + d * d);",
    "  float al = clamp(dist * uDpr + .5, 0., 1.); if (al <= 0.) discard;",
    "  float z = sqrt(max(R * R - x * x, 0.));",
    "  vec3 n = normalize(vec3(x, R * clamp(d, -6., 6.), z + .0001));",
    "  vec3 c = uTinta > .5 ? tinta(n) : porcelana(n);",
    "  al *= uAlfa * smoothstep(uDesde - uR * .55, uDesde + uR * .25, p.y);",
    "  o = vec4(c * al, al);",
    "}"
  ].join("\n");

  /* ------------------------------------------------------------------ el charco: espejo negro con ondas */
  var FS_CHARCO = [
    "#version 300 es",
    "precision highp float; in vec2 p; out vec4 o;",
    "uniform vec4 uPozo;",                                                   // horizonte y, contacto y, alto, centro x
    "uniform vec4 uLogo; uniform sampler2D uTex; uniform float uKappa, uT, uAncho, uLogoA, uNivel, uRef;",
    "uniform vec4 uOnda[12]; uniform vec3 uGota[8]; uniform vec4 uPanta; uniform float uPantaA; uniform vec3 uDedo;",
    "void main(){",
    "  float v = clamp((p.y - uPozo.x) / uPozo.z, 0., 1.);",
    "  float asp = .24 + .20 * v;",
    "  vec2 g = vec2(0.); float brillo = 0.;",
    "  for (int i = 0; i < 12; i++) {",
    "    vec4 w = uOnda[i]; if (w.w <= 0.) continue;",
    "    vec2 d = vec2(p.x - w.x, (p.y - w.y) / asp); float l = length(d) + .001;",
    "    float r = 230. * pow(w.z, .82), u = l - r, an = 30. + 46. * w.z;",
    "    float a = w.w * exp(-u * u / (an * an)) * exp(-w.z * 1.55) * min(1., 60. / (20. + l * .22));",
    "    float s = cos(u * (.30 / (1. + w.z * .5)));",
    "    g += d / l * s * a; brillo += a * max(0., s) * .22;",
    "  }",
    // el agua nunca esta quieta del todo
    "  g += .035 * vec2(sin(p.x * .011 + uT * .55 + sin(p.y * .06 - uT * .4)), cos(p.y * .10 - uT * .8 + sin(p.x * .008 + uT * .3)));",
    // la luz del cursor
    "  vec2 q = vec2(p.x - uDedo.x, (p.y - uDedo.y) / asp); g += uDedo.z * normalize(q + .001) * .22 * exp(-dot(q, q) / 5200.);",
    "  vec2 off = g * vec2(34., 74.) * (.35 + v);",
    "  float ym = uPozo.y - (p.y - uPozo.y) * uKappa + off.y, xm = p.x + off.x;",
    "  vec3 c = vec3(0.);",
    "  vec2 uv = (vec2(xm, ym) - uLogo.xy) / uLogo.zw;",
    "  if (p.y > uPozo.y - 2. && uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) {",
    "    vec4 t = textureLod(uTex, uv, .6 + v * 3.2); c += t.rgb * (.80 - .62 * v) * uLogoA * mix(uRef, 1., exp(-v * 10.));",
    "  }",
    "  for (int i = 0; i < 8; i++) {",
    "    vec3 k = uGota[i]; if (k.z <= 0.) continue;",
    "    vec2 d = vec2((xm - k.x) / k.z, (ym - k.y) / (k.z * uKappa * .8)); c += vec3(.62) * smoothstep(1.15, .3, length(d)) * (1. - v * .7);",
    "  }",
    // la luz de la pantalla de la laptop
    "  if (uPantaA > 0.) {",
    "    vec2 d = (vec2(xm, ym) - uPanta.xy) / uPanta.zw; float m = max(abs(d.x), abs(d.y));",
    "    c += vec3(.86,.88,.94) * uPantaA * (smoothstep(1.12, .82, m) * .30 + .16 * exp(-dot(d, d) * .55)) * (1. - v * .55);",
    "  }",
    // luces de estudio que solo se ven en las crestas
    "  float s1 = smoothstep(.10, .62, g.y) , s2 = smoothstep(.14, .7, -g.y), s3 = smoothstep(.16, .7, abs(g.x));",
    "  c += vec3(.95,.95,1.) * (s1 * .62 + s2 * .16 + s3 * .12) * (.45 + .55 * v) + brillo;",
    "  float hz = exp(-pow((p.x - uPozo.w) / (uAncho * .26), 2.));",
    "  float bar = exp(-pow((ym - (uPozo.y - uPozo.z * uKappa * .30)) / (uPozo.z * uKappa * .16), 2.));",
    "  c += vec3(.050,.050,.058) * hz * bar;",
    "  c += vec3(.16,.16,.18) * hz * exp(-abs(p.y - uPozo.y) / 1.1) * .5;",
    "  float al = smoothstep(0., .16, v);",
    "  float lado = smoothstep(0., .10, p.x / uAncho) * smoothstep(0., .10, 1. - p.x / uAncho);",
    "  c *= mix(.35, 1., lado);",
    "  float pie = smoothstep(1., .72, v); c *= mix(1., pie, uNivel);",
    "  o = vec4(c * al, al);",
    "}"
  ].join("\n");

  /* ------------------------------------------------------------------ techo que escurre (entre secciones) */
  var MAXT = 26;
  var FS_TECHO = [
    "#version 300 es",
    "precision highp float; in vec2 p; out vec4 o;",
    "uniform vec4 uD[" + MAXT + "]; uniform int uN; uniform float uBase, uDpr, uTinta, uT; uniform vec3 uFondo;",
    MATERIAL,
    // radio de un chorro a la altura y: ancho donde nace, delgado en medio y con su gota en la punta (todo sin escalones)
    "float chorro(float y, float r, float L, float w){",
    "  float q = clamp(y / L, 0., 1.), cae = min(r * (1.1 + w), L * .30);",
    "  float cu = r * (.40 + .20 * smoothstep(.3, 1., q)) + r * 2.5 * min(1., L / (r * 5.)) * exp(-max(y, 0.) / cae);",
    "  cu *= 1. - smoothstep(L - r * .1, L + r * .95, y);",
    "  float v = y - L, b = v / (r * (v < 0. ? min(2.7, L / r * .8) : 1.06)), bo = b * b < 1. ? r * .98 * (v < 0. ? pow(1. - b * b, .85) : sqrt(1. - b * b)) : 0., k = r * .7, h = max(k - abs(cu - bo), 0.) / k;",
    "  return max(cu, bo) + h * h * k * .25 * smoothstep(0., r * .3, min(cu, bo));",
    "}",
    "void main(){",
    "  float zt = 0.; vec3 nt = vec3(0.,0.,1.); float dm = -1e3; float sum = 0.;",
    "  float base = uBase + 5. * sin(p.x * .0062 + 1.3) + 3. * sin(p.x * .017 + 4.);",
    // el labio del techo
    "  float lab = 15.; float s = clamp((p.y - (base - lab)) / lab, 0., 1.);",
    "  float zl = p.y < base ? lab * sqrt(max(1. - s * s, 0.)) : 0.;",
    "  zt = zl; if (p.y < base) nt = normalize(vec3(0., -s, sqrt(max(1. - s * s, 0.)) + .001)); dm = base - p.y;",
    "  for (int i = 0; i < " + MAXT + "; i++) {",
    "    if (i >= uN) break; vec4 d = uD[i]; float dx = p.x - d.x; if (abs(dx) > d.y * 5.5) continue;",
    "    float L = d.z, r = d.y, y = p.y - base + lab * .6; if (y < 0. || y > L + r * 1.3) continue;",
    "    float e = .4, R = chorro(y, r, L, d.w), Rp = (chorro(y + e, r, L, d.w) - chorro(y - e, r, L, d.w)) / (2. * e); if (R <= 0.) continue;",
    "    float dist = (R - abs(dx)) / sqrt(1. + Rp * Rp); dm = max(dm, dist);",
    "    if (abs(dx) < R) {",
    "      float z = sqrt(R * R - dx * dx); vec3 n = normalize(vec3(dx, R * clamp(Rp, -6., 6.), z + .001));",
    "      float k = 9.; float h = clamp(.5 + .5 * (z - zt) / k, 0., 1.);",
    "      nt = normalize(mix(nt, n, h)); zt = mix(zt, z, h) + k * h * (1. - h);",
    "    }",
    "  }",
    "  float al = clamp(dm * uDpr + .5, 0., 1.); if (al <= 0.) discard;",
    "  vec3 m = uTinta > .5 ? tinta(nt) : porcelana(nt);",
    "  vec3 c = mix(uFondo, m, smoothstep(base - lab * 1.5, base + 10., p.y) );",
    "  o = vec4(c * al, al);",
    "}"
  ].join("\n");

  /* ------------------------------------------------------------------ la cortina líquida (pantalla completa) */
  var MAXC = 20;
  var FS_CORTINA = [
    "#version 300 es",
    "precision highp float; in vec2 p; out vec4 o;",
    "uniform vec4 uC[" + MAXC + "]; uniform vec3 uP[" + MAXC + "]; uniform int uN; uniform float uAba, uArr, uDpr, uT; uniform vec2 uTam;",
    MATERIAL,
    "float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }",
    "float caps(vec2 q, float r, float l, float bu){ q.y -= clamp(q.y, 0., l); float rr = r; return length(q) - rr; }",
    "float cola(vec2 q, float r, float l){ float t = clamp(q.y / l, 0., 1.); q.y -= clamp(q.y, 0., l); return (length(q) - r * mix(1., .10, pow(t, .62))) * .92; }",
    "float loc;",                                                        // que tan gordo es el pedazo donde cae el pixel (para que se vea redondo y sin filo)
    "float campo(vec2 q){",
    "  loc = 46.;",
    "  float a = q.y - uAba - 16. * sin(q.x * .0052 + uT * 1.4) - 9. * sin(q.x * .013 - uT * .9);",
    "  float b = uArr + 22. * sin(q.x * .0043 - uT * 1.1 + 2.) + 10. * sin(q.x * .011 + uT) - q.y;",
    "  for (int i = 0; i < " + MAXC + "; i++) {",
    "    if (i >= uN) break; vec4 c = uC[i]; float dx = q.x - c.x; if (abs(dx) > c.y * 5. + 60.) continue;",
    "    float rr = c.y * (.74 + .26 * smoothstep(0., c.z + 1., q.y - uAba)), da = caps(vec2(dx, q.y - uAba), rr, c.z, 0.);",
    "    loc = mix(loc, rr, clamp(.5 + .5 * (a - da) / (c.y * 1.9), 0., 1.)); a = smin(a, da, c.y * 1.9);",
    "    vec3 k = uP[i]; dx = q.x - k.x; float t = clamp((uArr - q.y) / k.z, 0., 1.), db = cola(vec2(dx, uArr - q.y), k.y, k.z);",
    "    loc = mix(loc, k.y * mix(1., .10, pow(t, .62)), clamp(.5 + .5 * (b - db) / (k.y * 2.2), 0., 1.) * step(a, b)); b = smin(b, db, k.y * 2.2);",
    "  }",
    "  return max(a, b);",
    "}",
    "float ru(vec2 q){ return sin(q.x) * cos(q.y * .8) + .5 * sin(q.x * 2.1 + q.y * 1.3 + 1.7) + .25 * sin(q.x * 4.3 - q.y * 2.2 + 4.); }",
    "void main(){",
    "  float d = campo(p); float R = max(loc, 2.), hoja = smoothstep(26., 46., loc); float al = clamp(-d * uDpr + .5, 0., 1.); if (al <= 0.) discard;",
    "  float e = 1.5; vec2 g = vec2(campo(p + vec2(e, 0.)) - d, campo(p + vec2(0., e)) - d) / e;",
    "  float k = clamp(-d / R, 0., 1.), inc = 1. - k;",
    // el metal que corre por dentro
    "  vec2 q = p / uTam.y * 5.2; q.y = q.y * .42 - uT * 2.1; q += .55 * vec2(ru(q * .8 + uT * .3), ru(q * .7 - 3.));",
    "  float h0 = ru(q); vec2 f = vec2(ru(q + vec2(.03, 0.)) - h0, ru(q + vec2(0., .03)) - h0) / .03;",
    "  vec3 n = normalize(vec3(g.x * inc + f.x * .30 * k * hoja, -g.y * inc - f.y * .22 * k * hoja, sqrt(max(1. - inc * inc, 0.)) * mix(1., .9, hoja) + .02));",
    "  vec3 c = porcelana(n);",
    "  float b = .5 + .5 * sin(n.x * 5.5 + n.y * 7.5 + h0 * 1.2); c = mix(c, c * mix(.42, 1.32, smoothstep(.15, .85, b)), .62 * k * hoja);",
    "  c = min(c + vec3(.9) * pow(max(dot(n, normalize(vec3(-.35, .55, .75))), 0.), 26.) * .5, vec3(1.));",
    "  o = vec4(c * al, al);",
    "}"
  ].join("\n");

  function azar(a, b) { return a + Math.random() * (b - a); }
  function limitar(v, a, b) { return Math.min(b, Math.max(a, v)); }

  /* ================================================================== ESCENARIO: logo + gotas + charco
     opciones: medidas() -> { W, H, logo: [x, y, w, h], horizonte, contacto, alto }  (px de CSS dentro del canvas)
               imagen: <img> del logo;  tinta: false                                                              */
  NL.Escenario = function (canvas, op) {
    var gl = contexto(canvas);
    if (!gl) return null;
    var yo = this, prog, charco, tex, listoTex = false;
    var M = null, dpr = 1, gotas = [], ondas = [], perlas = [], chorros = [], T = 0, luz = [0, 0], dedo = [0, 0, 0];
    var techoFijo = null;

    function preparar() {
      prog = programa(gl, VS, FS_GOTA);
      charco = programa(gl, VS, FS_CHARCO);
      cuadro(gl);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      subirTextura();
    }
    function subirTextura() {
      var im = op.imagen;
      if (!im) return;
      function subir() {
        if (listoTex || !im.naturalWidth) return;
        try {
          // a la mitad: el reflejo va borroso, no hace falta mas
          var c = document.createElement("canvas"); c.width = 1024; c.height = 512;
          c.getContext("2d").drawImage(im, 0, 0, 1024, 512);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          listoTex = true;
        } catch (e) {}
      }
      if (im.complete) subir(); else im.addEventListener("load", subir);
    }
    preparar();
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); yo.perdido = true; });
    canvas.addEventListener("webglcontextrestored", function () { listoTex = false; yo.perdido = false; preparar(); });

    yo.medir = function () {
      M = op.medidas();
      dpr = Math.min(window.devicePixelRatio || 1, op.dpr || (M.W < 700 ? 2 : 1.6)) * NL.calidad;
      var w = Math.max(1, Math.round(M.W * dpr)), h = Math.max(1, Math.round(M.H * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      return M;
    };

    /* --- física --- */
    var G = function () { return Math.max(1100, M.H * 1.9); };
    function punta(i) {           // donde esta la punta i ahorita, en px del canvas
      var P = PUNTAS[i], L = M.logo, k = L[2] / LOGO_W;
      return { x: L[0] + P[0] * k, y: L[1] + P[1] * k, r: P[2] * k };
    }
    function nueva(i, prisa) {
      return { i: i, fase: "espera", t: prisa ? azar(.05, .5) : azar(.4, 7) / (PUNTAS[i][3] + .25), sw: azar(1.3, 2.4), k: azar(.95, 1.25), mec: azar(-1, 1) };
    }
    yo.sembrar = function () { gotas = PUNTAS.map(function (_, i) { return nueva(i); }); };
    yo.sembrar();
    yo.onda = function (x, y, fuerza) { ondas.push([x, y, 0, fuerza]); if (ondas.length > 12) ondas.shift(); };
    yo.salpicar = function (x, y, r, fuerza) {
      yo.onda(x, y, .55 * fuerza);
      chorros.push({ x: x, y: y, r: r, h: r * azar(4.6, 6.4) * fuerza, t: -.10, d: azar(.52, .66) });
      var n = Math.round(azar(4, 8) * fuerza);
      for (var j = 0; j < n; j++) {
        var a = azar(-1, 1);
        perlas.push({ x: x + a * r * .6, y: y - 1, vx: a * azar(40, 150) * fuerza, vy: -azar(130, 330) * fuerza, r: Math.max(.8, r * azar(.10, .27)), y0: y + a * a * 6 });
      }
      if (perlas.length > 60) perlas.splice(0, perlas.length - 60);
    };
    /* suelta una gota ya: el logo escurre mas cuando lo tocas */
    yo.exprimir = function (x, cuantas) {
      if (!M) return;
      var orden = gotas.map(function (g, j) { return j; }).filter(function (j) { return gotas[j].fase === "espera"; })
        .sort(function (a, b) { return Math.abs(punta(gotas[a].i).x - x) - Math.abs(punta(gotas[b].i).x - x); });
      orden.slice(0, cuantas || 2).forEach(function (j, n) { gotas[j].t = .02 + n * .09; gotas[j].sw = .45; });
    };
    /* una gota suelta (intro, laptop que sale del charco) */
    yo.soltar = function (x, y, r, v) { gotas.push({ i: -1, libre: true, fase: "cae", x: x, yd: y, rd: r, v: v || 0, cola: r * 3, estira: 1.2, k: 1, t: 0 }); };
    yo.colgar = function (x, y, r, dur) { gotas.push({ i: -1, libre: true, fija: { x: x, y: y, r: r }, fase: "hincha", t: 0, sw: dur || .8, k: 1.1, mec: 0 }); };
    yo.luz = function (x, y) { luz[0] += (x - luz[0]) * .12; luz[1] += (y - luz[1]) * .12; };
    yo.dedo = function (x, y, f) { dedo = [x, y, f]; };
    yo.limpiar = function () { gotas = gotas.filter(function (g) { return !g.libre; }); perlas = []; chorros = []; ondas = []; };

    function mover(dt) {
      var g0 = G(), yi = M.contacto, bajo = yo.agua == null ? 0 : yi - yo.agua; yo.agua = yi;
      // si la línea del agua se mueve (al bajar la página), lo que está en el agua se mueve con ella
      if (bajo) { chorros.forEach(function (c) { c.y += bajo; }); perlas.forEach(function (c) { c.y += bajo; c.y0 += bajo; }); ondas.forEach(function (w) { w[1] += bajo; }); }
      for (var j = gotas.length - 1; j >= 0; j--) {
        var g = gotas[j], q = g.fija || (g.i >= 0 ? punta(g.i) : null);
        if (g.fase === "espera") {
          g.t -= dt;
          if (g.t <= 0 && !yo.pausa) { g.fase = "hincha"; g.t = 0; }
        } else if (g.fase === "hincha") {
          g.t += dt / g.sw;
          if (g.t >= 1) { g.fase = "estira"; g.t = 0; }
        } else if (g.fase === "estira") {
          g.t += dt;
          var c = 1.15 + 1.2 * g.t + 15 * g.t * g.t;                 // cuanto bajo, en radios
          var hilo = .46 * Math.exp(-g.t * 3.4);
          if (hilo < .05 || c > 11 || q.y + c * q.r > yi - q.r * 2) {
            g.x = q.x; g.yd = q.y + c * q.r; g.rd = q.r * 1.12 * g.k; g.v = (1.2 + 30 * g.t) * q.r;
            g.cola = c * q.r * .62; g.estira = 1.12; g.fase = "cae"; g.tira = c * q.r * .40; g.tt = 0;
          }
        } else if (g.fase === "cae") {
          g.v += g0 * dt; g.yd += g.v * dt;
          g.cola = Math.max(g.rd * 1.1, g.cola * Math.exp(-dt * 7) + 0);
          g.estira = 1 + Math.min(.42, g.v / 3600);
          if (g.tira) { g.tt += dt; }
          if (g.yd + g.rd * .4 > yi) {
            if (!yo.sinCharco) yo.salpicar(g.x, yi, g.rd, limitar(g.rd / 11, .55, 1.6));
            if (op.alCaer) op.alCaer(g.x, yi, g.rd);
            if (g.libre) { gotas.splice(j, 1); continue; }
            gotas[j] = nueva(g.i); gotas[j].t += .6;
          }
        }
      }
      for (j = perlas.length - 1; j >= 0; j--) {
        var b = perlas[j];
        b.vy += g0 * .8 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.vy > 0 && b.y > b.y0) { if (b.r > 1.5) yo.onda(b.x, b.y0, .06 + b.r * .018); perlas.splice(j, 1); }
      }
      for (j = chorros.length - 1; j >= 0; j--) {
        var s = chorros[j]; s.t += dt / s.d;
        if (s.t >= 1) { yo.onda(s.x, s.y, .22); chorros.splice(j, 1); }
      }
      for (j = ondas.length - 1; j >= 0; j--) { ondas[j][2] += dt; if (ondas[j][2] > 3.4) ondas.splice(j, 1); }
    }

    function caja(u, x, y, w, h) { gl.uniform4f(u.uCaja, x, y, w, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    var bufO = new Float32Array(48), bufG = new Float32Array(24);
    function dibujar() {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      var u, j;
      if (!yo.sinCharco) {
        gl.useProgram(charco.p); u = charco.u;
        gl.uniform2f(u.uLienzo, M.W, M.H);
        gl.uniform4f(u.uPozo, M.horizonte, M.contacto, M.alto, M.centro == null ? M.logo[0] + M.logo[2] / 2 : M.centro);
        gl.uniform4f(u.uLogo, M.logo[0], M.logo[1], M.logo[2], M.logo[3]);
        gl.uniform1f(u.uLogoA, (M.logoA == null ? 1 : M.logoA) * (listoTex ? 1 : 0));
        var D = Math.max(0, M.contacto - (M.logo[1] + M.logo[3]));
        gl.uniform1f(u.uKappa, M.kappa || limitar((D + M.logo[3]) / (.80 * (M.alto - (M.contacto - M.horizonte))), 1, 9));
        gl.uniform1f(u.uRef, M.reflejo == null ? 1 : M.reflejo); gl.uniform1f(u.uT, T); gl.uniform1f(u.uAncho, M.W); gl.uniform1f(u.uNivel, M.fundir == null ? 1 : M.fundir);
        for (j = 0; j < 12; j++) { var w = ondas[j]; bufO[j * 4] = w ? w[0] : 0; bufO[j * 4 + 1] = w ? w[1] : 0; bufO[j * 4 + 2] = w ? w[2] : 0; bufO[j * 4 + 3] = w ? w[3] : 0; }
        gl.uniform4fv(u.uOnda, bufO);
        var n = 0; bufG.fill(0);
        for (j = 0; j < gotas.length && n < 8; j++) if (gotas[j].fase === "cae") { bufG[n * 3] = gotas[j].x; bufG[n * 3 + 1] = gotas[j].yd; bufG[n * 3 + 2] = gotas[j].rd; n++; }
        gl.uniform3fv(u.uGota, bufG);
        var P = M.pantalla;
        gl.uniform4f(u.uPanta, P ? P[0] : 0, P ? P[1] : 0, P ? P[2] : 1, P ? P[3] : 1); gl.uniform1f(u.uPantaA, P ? P[4] : 0);
        gl.uniform3f(u.uDedo, dedo[0], dedo[1], dedo[2]);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.uTex, 0);
        gl.uniform2f(u.uLuz, luz[0], luz[1]);
        caja(u, 0, M.horizonte, M.W, M.alto);
      }
      gl.useProgram(prog.p); u = prog.u;
      gl.uniform2f(u.uLienzo, M.W, M.H); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uTinta, op.tinta ? 1 : 0); gl.uniform2f(u.uLuz, luz[0], luz[1]);
      var tope = M.contacto + 2;
      function una(modo, x, r, A, desde, y0, y1, ancho, meceA, meceB, alfa) {
        gl.uniform1i(u.uModo, modo); gl.uniform1f(u.uEje, x); gl.uniform1f(u.uR, r);
        gl.uniform4f(u.uA, A[0], A[1], A[2] || 0, A[3] || 0); gl.uniform4f(u.uB, meceA || 0, meceB || 0, 0, 0);
        gl.uniform1f(u.uDesde, desde); gl.uniform1f(u.uAlfa, alfa == null ? 1 : alfa);
        y1 = Math.min(y1, tope); if (y1 > y0) caja(u, x - ancho, y0, ancho * 2, y1 - y0);
      }
      var alfaLogo = M.logoA == null ? 1 : M.logoA;
      for (j = 0; j < gotas.length; j++) {
        var g = gotas[j], q = g.fija || (g.i >= 0 ? punta(g.i) : null), al = g.i >= 0 ? alfaLogo : 1;
        if (al <= .01 || g.fase === "espera") continue;
        var r = q ? q.r : g.rd;
        if (g.fase === "hincha") {
          var e = g.t * g.t * (3 - 2 * g.t);
          una(0, q.x, r, [q.y, q.y + r * (.12 + 1.03 * e), r * (.86 + .24 * e) * g.k, r * (.86 - .36 * e)], q.y, q.y - r * 1.2, q.y + r * 4, r * 1.8, 0, 0, al);
        } else if (g.fase === "estira") {
          var c = (1.15 + 1.2 * g.t + 15 * g.t * g.t) * r;
          una(0, q.x, r, [q.y, q.y + c, r * 1.12 * g.k, Math.max(.4, r * .46 * Math.exp(-g.t * 3.4))], q.y, q.y - r * 1.2, q.y + c + r * 2, r * 1.9, 0, 0, al);
        } else {
          if (g.tira && q) {
            var lt = g.tira * Math.exp(-g.tt * 9) + r * .9 * (1 + .35 * Math.exp(-g.tt * 5) * Math.sin(g.tt * 26));
            una(1, q.x, r, [q.y, lt], q.y, q.y - r * 1.2, q.y + lt + r * 1.4, r * 1.6, 0, 0, al * limitar(1.6 - g.tt * 2, 0, 1));
          }
          una(2, g.x, g.rd, [g.yd, g.rd, g.cola, g.estira], -1e4, g.yd - g.cola - g.rd * 1.6, g.yd + g.rd * 1.8, g.rd * 1.6);
        }
      }
      for (j = 0; j < chorros.length; j++) {
        var s = chorros[j]; if (s.t <= 0) continue;
        var alto = s.h * Math.sin(Math.PI * Math.pow(s.t, .8));
        if (alto > 1) una(3, s.x, s.r * limitar(alto / (s.r * 2), .2, 1), [s.y, alto, s.r * .30, s.r * .46 * limitar(alto / (s.r * 1.6), 0, 1)], -1e4, s.y - alto - s.r, s.y + 1, s.r * 2.6);
      }
      for (j = 0; j < perlas.length; j++) { var b = perlas[j]; una(2, b.x, b.r, [b.y, b.r, 0, 1], -1e4, b.y - b.r * 1.5, b.y + b.r * 1.5, b.r * 1.5); }
    }
    yo.gotas = function () { return gotas; };
    yo.cuadro = function (dt) {
      if (yo.perdido) return;
      if (!M) yo.medir(); else M = op.medidas(M);
      T += dt;
      for (var r = dt; r > 0; r -= .02) mover(Math.min(r, .02));
      dibujar();
    };
    yo.cerrar = function () { var x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); };
  };

  /* ================================================================== TECHO: el borde de una sección que escurre
     opciones: tinta (negra) o porcelana; fondo: [r, g, b] de la seccion de arriba; base: px de techo; progreso() 0..1 */
  NL.Techo = function (canvas, op) {
    var gl = contexto(canvas);
    if (!gl) return null;
    var yo = this, prog = programa(gl, VS, FS_TECHO), suelta = programa(gl, VS, FS_GOTA);
    cuadro(gl); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    var W = 1, H = 1, dpr = 1, T = Math.random() * 20, D = [], caen = [], buf = new Float32Array(MAXT * 4), pr = 0, luz = [0, 0];
    var base = op.base || 26;
    function semilla(n) { var x = Math.sin(n * 127.1 + (op.semilla || 1) * 311.7) * 43758.5453; return x - Math.floor(x); }
    yo.medir = function () {
      var r = canvas.getBoundingClientRect(); W = Math.max(1, canvas.clientWidth || r.width); H = Math.max(1, canvas.clientHeight || r.height);
      dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 2 : 1.5) * NL.calidad;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      var n = limitar(Math.round(W / 58), 7, MAXT), paso = W / n; D = [];
      for (var i = 0; i < n; i++) {
        var a = semilla(i), b = semilla(i + 40), c = semilla(i + 80), grande = b > .62;
        D.push({ x: paso * (i + .5) + (a - .5) * paso * .72, r: (grande ? 8.5 : 5) + c * (grande ? 7 : 4), l: (grande ? .52 : .16) + b * b * (grande ? .5 : .30), f: c * 2.2, v: .7 + a * .6, w: semilla(i + 9) * 6.28, t: 2 + semilla(i + 21) * 9 });
      }
    };
    yo.luz = function (x, y) { luz = [x, y]; };
    yo.cerrar = function () { var x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); };
    yo.cuadro = function (dt) {
      if (gl.isContextLost()) return;
      T += dt; pr += (limitar(op.progreso ? op.progreso() : 1, 0, 1) - pr) * Math.min(1, dt * 5);
      var util = H - base - 46;
      for (var i = 0; i < D.length; i++) {
        var d = D[i], q = limitar(pr * 1.35 - (1 - d.l) * .35, 0, 1); q = q * q * (3 - 2 * q);
        d.L = 8 + util * d.l * (.10 + .90 * q) + Math.sin(T * d.v + d.w) * 2.5;
        if (!reducido && q > .6) { d.t -= dt; if (d.t <= 0 && d.r > 8) { d.t = 5 + Math.random() * 9; caen.push({ x: d.x, y: base + d.L + d.r * .4, r: d.r * .62, v: 0, c: d.r * 2.4 }); } }
        buf[i * 4] = d.x; buf[i * 4 + 1] = d.r; buf[i * 4 + 2] = d.L; buf[i * 4 + 3] = d.f;
      }
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      var u = suelta.u; gl.useProgram(suelta.p);
      gl.uniform2f(u.uLienzo, W, H); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uTinta, op.tinta ? 1 : 0); gl.uniform2f(u.uLuz, luz[0], luz[1]);
      gl.uniform4f(u.uB, 0, 0, 0, 0); gl.uniform1f(u.uDesde, -1e4); gl.uniform1i(u.uModo, 2);
      for (var j = caen.length - 1; j >= 0; j--) {
        var b = caen[j]; b.v += 900 * dt; b.y += b.v * dt; b.c = Math.max(b.r, b.c * Math.exp(-dt * 6));
        if (b.y > H + 30) { caen.splice(j, 1); continue; }
        gl.uniform1f(u.uEje, b.x); gl.uniform1f(u.uR, b.r); gl.uniform4f(u.uA, b.y, b.r, b.c, 1.1); gl.uniform1f(u.uAlfa, limitar((H - b.y) / 60, 0, 1));
        gl.uniform4f(u.uCaja, b.x - b.r * 2, b.y - b.c - b.r * 2, b.r * 4, b.c + b.r * 4); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      u = prog.u; gl.useProgram(prog.p);
      gl.uniform2f(u.uLienzo, W, H); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uTinta, op.tinta ? 1 : 0); gl.uniform1f(u.uT, T); gl.uniform1f(u.uBase, base);
      gl.uniform2f(u.uLuz, luz[0], luz[1]); gl.uniform3f(u.uFondo, op.fondo[0], op.fondo[1], op.fondo[2]);
      gl.uniform4fv(u.uD, buf); gl.uniform1i(u.uN, D.length); gl.uniform4f(u.uCaja, 0, 0, W, H); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    yo.medir();
  };

  /* ================================================================== MANCHA: una gota de porcelana que crece desde donde picaste
     hasta tapar la pantalla (y de regreso). x, y: centro; R: radio; t: segundos */
  var FS_MANCHA = [
    "#version 300 es",
    "precision highp float; in vec2 p; out vec4 o;",
    "uniform vec4 uC[12]; uniform float uT, uDpr, uBorde; uniform vec3 uPapel;",
    MATERIAL,
    "float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }",
    "float campo(vec2 q){ vec2 d = q - uC[0].xy; float a = atan(d.y, d.x), R = uC[0].z; float r = length(d) - R * (1. + .030 * sin(a * 3. + uT * 2.1) + .022 * sin(a * 5. - uT * 2.7 + 1.) + .014 * sin(a * 9. + uT * 3.4));",
    "  for (int i = 1; i < 12; i++) r = smin(r, length(q - uC[i].xy) - uC[i].z, uC[i].w); return r; }",
    "void main(){",
    "  float d = campo(p); if (d > 46.) discard;",
    "  if (d > 1.) { float s = .42 * exp(-d / 13.); o = vec4(0., 0., 0., s * (1. - smoothstep(30., 46., d))); if (d > 2.5) return; }",
    "  vec2 e = vec2(1.4, 0.); vec2 g = vec2(campo(p + e.xy) - campo(p - e.xy), campo(p + e.yx) - campo(p - e.yx)); g /= max(length(g), 1e-4);",
    "  float k = clamp(1. + d / uBorde, 0., 1.); vec3 n = normalize(vec3(g.x * k, -g.y * k, sqrt(max(1. - k * k, 0.)) + .02));",
    "  vec3 c = mix(uPapel, porcelana(n), smoothstep(.02, .30, k)); float a = 1. - smoothstep(-.8 / uDpr, .8 / uDpr, d);",
    "  o = mix(o, vec4(c, 1.), a); }"
  ].join("\n");
  NL.Mancha = function (canvas) {
    var gl = contexto(canvas); if (!gl) return null;
    var yo = this, m = programa(gl, VS, FS_MANCHA), W = innerWidth, H = innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 1.5) * NL.calidad, S = [], b = new Float32Array(48);
    cuadro(gl); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); gl.viewport(0, 0, canvas.width, canvas.height); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (var i = 0; i < 11; i++) S.push({ a: i / 11 * 6.283 + Math.random() * .5, d: .05 + Math.random() * .30, r: 9 + Math.random() * 24, s: Math.random() });
    yo.cubre = function (x, y) { return Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) * 1.13 + 50; };
    yo.cuadro = function (x, y, R, t) {
      if (gl.isContextLost()) return; b[0] = x; b[1] = y; b[2] = R; b[3] = 1;
      S.forEach(function (g, i) { var q = Math.min(1, R / 260), D = R * (1 + g.d * q) + g.r * .6 + 20 * g.s; b[4 + i * 4] = x + Math.cos(g.a + t * .12) * D; b[5 + i * 4] = y + Math.sin(g.a + t * .12) * D; b[6 + i * 4] = g.r * Math.min(1, R / 90) * (1 + R / 1600); b[7 + i * 4] = 34 + R * .07; });
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(m.p); gl.uniform4fv(m.u.uC, b); gl.uniform1f(m.u.uT, t); gl.uniform1f(m.u.uDpr, dpr); gl.uniform1f(m.u.uBorde, Math.min(54, 14 + R * .16)); gl.uniform3f(m.u.uPapel, .953, .953, .965); gl.uniform2f(m.u.uLuz, 0, 0);
      gl.uniform2f(m.u.uLienzo, W, H); gl.uniform4f(m.u.uCaja, 0, 0, W, H); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    yo.cerrar = function () { var x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); };
  };

  /* ================================================================== CORTINA: tapa la pantalla y la destapa escurriendo */
  NL.Cortina = function (canvas) {
    var gl = contexto(canvas);
    if (!gl) return null;
    var yo = this, prog = programa(gl, VS, FS_CORTINA), W, H, dpr, C = [], P = [], T = 0, bc = new Float32Array(MAXC * 4), bp = new Float32Array(MAXC * 3);
    cuadro(gl); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    yo.medir = function () {
      W = innerWidth; H = innerHeight; dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 1.5 : 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      var n = limitar(Math.round(W / 74), 6, MAXC); C = []; P = [];
      for (var i = 0; i < n; i++) {
        C.push({ x: W * (i + .5) / n + azar(-.3, .3) * W / n, r: azar(13, 30) * (W < 700 ? .8 : 1), l: azar(.15, 1), d: azar(0, .16) });
        P.push({ x: W * (i + .5) / n + azar(-.4, .4) * W / n, r: azar(9, 24) * (W < 700 ? .8 : 1), l: azar(.1, 1) });
      }
    };
    /* a: 0..1 cuanto ha bajado el borde de adelante; b: 0..1 cuanto ha bajado el de atras */
    yo.cuadro = function (a, b, t) {
      T = t;
      var aba = -420 + (H + 520) * a, arr = -460 + (H * 1.5 + 560) * b, i, N = C.length;
      for (i = 0; i < N; i++) {
        var c = C[i], q = limitar((a - c.d) * 1.5, 0, 1);
        bc[i * 4] = c.x; bc[i * 4 + 1] = c.r; bc[i * 4 + 2] = 30 + H * .42 * c.l * q; bc[i * 4 + 3] = 0;
        var p = P[i]; bp[i * 3] = p.x; bp[i * 3 + 1] = p.r; bp[i * 3 + 2] = 20 + H * .46 * p.l * limitar(b * 1.6, 0, 1);
      }
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog.p); var u = prog.u;
      gl.uniform2f(u.uLienzo, W, H); gl.uniform2f(u.uTam, W, H); gl.uniform1f(u.uDpr, dpr); gl.uniform1f(u.uT, T); gl.uniform1f(u.uAba, aba); gl.uniform1f(u.uArr, arr);
      gl.uniform2f(u.uLuz, 0, 0); gl.uniform4fv(u.uC, bc); gl.uniform3fv(u.uP, bp); gl.uniform1i(u.uN, N);
      gl.uniform4f(u.uCaja, 0, 0, W, H); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    yo.cerrar = function () { var x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); };
    yo.medir();
  };
})();
