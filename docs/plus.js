/* NO LIMIT: cuenta (Google o codigo), campanita de avisos, soporte (asistente + tickets), panel del dueno y tutorial.
   Habla con el servidor de NO LIMIT (Cloudflare). Todo lo que viene del servidor se pinta con textContent. */
(function () {
  "use strict";
  var SERVIDOR = "https://no-limit.santiago-liftss.workers.dev";
  // Client ID de Google (no es secreto). Vacio = solo se entra con el codigo.
  var GOOGLE_CLIENT_ID = "706150173083-vcai7rk0bo2bn9b9efcn91fk3cbr2b7r.apps.googleusercontent.com";
  var PORTAL = "https://billing.stripe.com/p/login/7sYbJ30Gjcuze3Tc0j0sU00";
  var IG = "https://www.instagram.com/no.limit.mx77";
  var TIPOS = ["Problema con la app", "Pago o código", "Instalación", "Mac", "Sugerencia", "Queja", "Otro"];
  var MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  var reducido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var webview = /Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|musical_ly|Snapchat/i.test(navigator.userAgent || "");

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function g(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch (e) {}
    return null;
  }
  // el("div.clase", {atributos}, [hijos o texto])
  function el(tag, attrs, kids) {
    var p = tag.split("."), n = document.createElement(p[0]);
    if (p.length > 1) n.className = p.slice(1).join(" ");
    for (var k in (attrs || {})) {
      if (k === "on") { for (var ev in attrs.on) n.addEventListener(ev, attrs.on[ev]); }
      else if (k === "texto") n.textContent = attrs[k];
      else if (attrs[k] === true) n.setAttribute(k, "");
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
    }
    [].concat(kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function fechaCorta(iso) {
    var p = String(iso || "").split("-");
    return p.length === 3 ? (+p[2]) + " de " + MESES[+p[1] - 1] : String(iso || "");
  }
  function cuando(ms) {
    if (!ms) return "";
    var d = new Date(ms), ahora = Date.now(), min = Math.round((ahora - ms) / 60000);
    if (min < 1) return "ahorita";
    if (min < 60) return "hace " + min + " min";
    if (min < 60 * 24) return "hace " + Math.round(min / 60) + " h";
    return d.getDate() + " " + MESES[d.getMonth()] + ", " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  async function api(ruta, o) {
    o = o || {};
    var h = {};
    if (o.cuerpo !== undefined) h["content-type"] = "application/json";
    var t = S.token;
    if (t && o.sesion !== false) h.authorization = "Bearer " + t;
    if (o.llave) h["x-nl-llave"] = o.llave;
    try {
      var r = await fetch(SERVIDOR + ruta, { method: o.metodo || (o.cuerpo !== undefined ? "POST" : "GET"), headers: h,
                                            body: o.cuerpo !== undefined ? JSON.stringify(o.cuerpo) : undefined });
      var j = null;
      try { j = await r.json(); } catch (e) {}
      return { status: r.status, ok: r.ok, j: j || {} };
    } catch (e) {
      return { status: 0, ok: false, j: { mensaje: "Sin conexión. Revisa tu internet e intenta otra vez." } };
    }
  }

  var S = { token: g("nolimit_sesion") || "", yo: null, dueno: false, tickets: [], avisos: null, avisosHasta: 0 };

  /* =================================================================== CUENTA */
  var gisListo = null;
  function cargarGoogle() {
    if (!GOOGLE_CLIENT_ID) return Promise.resolve(false);
    if (gisListo) return gisListo;
    gisListo = new Promise(function (listo) {
      var s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = function () {
        try {
          google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: conGoogle, ux_mode: "popup", auto_select: false,
                                          cancel_on_tap_outside: true, itp_support: true });
          listo(true);
        } catch (e) { listo(false); }
      };
      s.onerror = function () { listo(false); };
      document.head.appendChild(s);
    });
    return gisListo;
  }
  function botonGoogle(caja) {
    cargarGoogle().then(function (ok) {
      if (!ok || !caja.isConnected) return;
      caja.innerHTML = "";
      try {
        google.accounts.id.renderButton(caja, { theme: "filled_black", size: "large", shape: "pill", text: "continue_with", locale: "es-419",
                                               width: Math.max(220, Math.min(380, caja.clientWidth || 320)) });
      } catch (e) {}
    });
  }
  async function conGoogle(resp) {
    var r = await api("/cuenta/google", { cuerpo: { credential: resp && resp.credential }, sesion: false });
    if (!r.ok || !r.j.token) { aviso((r.j && r.j.mensaje) || "No se pudo entrar con Google."); return; }
    S.token = r.j.token; g("nolimit_sesion", S.token);
    await cargarYo();
    aviso("¡Listo! Entraste como " + ((S.yo && S.yo.perfil.correo) || "tu cuenta") + ".");
  }
  async function conCodigo(codigo) {
    if (S.token) return;
    var r = await api("/cuenta/codigo", { cuerpo: { codigo: codigo }, sesion: false });
    if (r.ok && r.j.token) { S.token = r.j.token; g("nolimit_sesion", S.token); await cargarYo(); }
  }
  async function cargarYo() {
    if (!S.token) { S.yo = null; S.dueno = false; pintarCuentaMas(); pintarBoton(); return; }
    var r = await api("/cuenta/yo");
    if (r.status === 401) { S.token = ""; g("nolimit_sesion", null); S.yo = null; S.dueno = false; }
    else if (r.ok) { S.yo = r.j; S.dueno = Boolean(r.j.dueno); }
    pintarCuentaMas(); pintarBoton(); pintarPagoCuenta();
    if (S.yo) {
      // con Google: si tiene un codigo activo que conocemos, se entra solo (desbloquea las descargas)
      var est = window.NL && window.NL.estado && window.NL.estado();
      if (!(est && est.motivo === "ok")) {
        var activo = (S.yo.codigos || []).filter(function (c) { return c.activo && c.codigo; })[0];
        if (activo && window.NL && window.NL.entrar) window.NL.entrar(activo.codigo, true);
      }
      revisarTickets();
      quizaTutorial();
      if (/^#panel/.test(location.hash)) abrirPanel();
    }
  }
  async function salir() {
    if (S.token) api("/cuenta/salir", { cuerpo: {} });
    S.token = ""; g("nolimit_sesion", null); S.yo = null; S.dueno = false; S.tickets = [];
    try { if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); } catch (e) {}
    pintarCuentaMas(); pintarBoton(); pintarPagoCuenta(); puntos();
  }
  function pintarBoton() {
    var b = $("#btnCuenta");
    if (!b) return;
    var p = S.yo && S.yo.perfil;
    if (p && p.tipo === "google") {
      b.classList.add("con-foto");
      b.innerHTML = "";
      if (p.foto) b.appendChild(el("img", { src: p.foto, alt: "", referrerpolicy: "no-referrer" }));
      b.appendChild(el("span", { texto: (p.nombre || "Mi cuenta").split(" ")[0] }));
    } else {
      b.classList.remove("con-foto");
      var est = window.NL && window.NL.estado && window.NL.estado();
      b.textContent = (est && est.motivo === "ok") || S.yo ? "Mi cuenta" : "Entrar";
    }
  }
  var SUB_ORIGINAL = null;
  function pintarCuentaMas() {
    var caja = $("#cuentaMas"), accCaja = $("#cuentaAcciones"), sub = $("#cuentaSub");
    if (!caja) return;
    caja.innerHTML = "";
    if (accCaja) accCaja.innerHTML = "";
    var yo = S.yo, p = yo && yo.perfil;
    if (sub && SUB_ORIGINAL === null) SUB_ORIGINAL = sub.textContent;
    if (sub) sub.textContent = p && p.tipo === "google" ? "¿Ya tienes un código? Pégalo aquí para agregarlo a tu cuenta." : SUB_ORIGINAL;
    if (p && p.tipo === "google") setTimeout(function () { var t = $("#cuentaTitulo"); if (t) t.textContent = "Tu cuenta"; }, 0);
    if (!yo) {
      if (!GOOGLE_CLIENT_ID) return;
      var bg = el("div.boton-g");
      caja.appendChild(el("div.nx-google", {}, [
        bg,
        webview ? el("p.nx-nota", { texto: "¿Abriste esto desde Instagram? Si no te deja entrar con Google, toca los 3 puntitos → Abrir en el navegador, o entra con tu código." }) : null,
      ]));
      caja.appendChild(el("p.nx-o", { texto: "o entra con tu código" }));
      botonGoogle(bg);
      return;
    }
    if (p.tipo === "google") {
      caja.appendChild(el("div.nx-perfil", {}, [
        p.foto ? el("img", { src: p.foto, alt: "", referrerpolicy: "no-referrer" }) : el("span.ini", { texto: (p.nombre || p.correo || "?").charAt(0).toUpperCase() }),
        el("div", {}, [el("b", { texto: p.nombre || "Tu cuenta" }), el("span", { texto: p.correo || "" })]),
      ]));
      var cods = yo.codigos || [];
      var lista = el("div.nx-codigos");
      if (!cods.length) {
        lista.appendChild(el("p.nx-nota", { texto: "Todavía no tienes un plan en esta cuenta. Compra uno en Precio (con esta sesión abierta se guarda solo) o pega tu código abajo para agregarlo." }));
      }
      cods.forEach(function (c) {
        var info = el("div", {}, [
          el("code", { texto: c.codigo || ("Código #" + c.num) }),
          el("small", {}, [el("span", { class: c.activo ? "ok" : "no", texto: c.activo ? "Activo" : (c.vence ? "Vencido" : "Sin activar") }),
                           " · " + (c.nombre || c.plan) + (c.vence ? (c.activo ? " · hasta el " : " · venció el ") + fechaCorta(c.vence) : "")]),
        ]);
        var btn = null;
        if (c.codigo) {
          btn = el("button.nx-btn.sec.peq", { type: "button", texto: "Copiar", on: { click: function () {
            var b = this;
            try { navigator.clipboard.writeText(c.codigo).then(function () { b.textContent = "Copiado"; setTimeout(function () { b.textContent = "Copiar"; }, 1500); }); } catch (e) {}
          } } });
        }
        lista.appendChild(el("div.nx-codigo", {}, [info, btn]));
      });
      caja.appendChild(lista);
    }
    var acc = el("div.nx-acciones");
    if (!(yo.codigos || []).some(function (c) { return c.activo; })) {
      acc.appendChild(el("a.nx-btn.peq", { href: "#precio", texto: "Ver planes", on: { click: function () { window.NL && window.NL.cerrarCuenta && window.NL.cerrarCuenta(); } } }));
    }
    acc.appendChild(el("button.nx-btn.sec.peq", { type: "button", on: { click: function () { cerrarCuenta(); abrirSoporte("personas"); } } },
                       ["Mis tickets" + (yo.tickets && yo.tickets.nuevos ? " (" + yo.tickets.nuevos + ")" : "")]));
    if (yo.suscripcion) acc.appendChild(el("a.nx-btn.sec.peq", { href: PORTAL, target: "_blank", rel: "noopener", texto: "Administrar suscripción" }));
    acc.appendChild(el("button.nx-btn.sec.peq", { type: "button", texto: "Ver tutorial", on: { click: function () { cerrarCuenta(); empezarTutorial(true); } } }));
    if (S.dueno) acc.appendChild(el("button.nx-btn.peq", { type: "button", texto: "Panel del dueño", on: { click: function () { cerrarCuenta(); abrirPanel(); } } }));
    if (p.tipo === "google") acc.appendChild(el("button.nx-btn.rojo.peq", { type: "button", texto: "Cerrar sesión", on: { click: function () {
      if (window.NL && window.NL.salirCodigo) window.NL.salirCodigo();
      salir();
    } } }));
    (accCaja || caja).appendChild(acc);
  }
  function cerrarCuenta() { if (window.NL && window.NL.cerrarCuenta) window.NL.cerrarCuenta(); }
  function pintarPagoCuenta() {
    var c = $("#pagoCuentaAviso");
    if (!c) return;
    c.innerHTML = "";
    var p = S.yo && S.yo.perfil;
    if (p && p.tipo === "google") {
      c.hidden = false;
      c.appendChild(el("span", {}, ["Pagando como ", el("b", { texto: p.correo }), ". Tu código se guarda en tu cuenta."]));
      return;
    }
    if (!GOOGLE_CLIENT_ID || webview) { c.hidden = true; return; }
    c.hidden = false;
    var bg = el("div.boton-g");
    c.appendChild(el("span", {}, [el("b", { texto: "Entra con Google" }), " para que tu código quede guardado en tu cuenta (opcional)."]));
    c.appendChild(bg);
    cargarGoogle().then(function (ok) {
      if (!ok) { c.hidden = true; return; }
      try { google.accounts.id.renderButton(bg, { theme: "filled_black", size: "medium", shape: "pill", text: "signin", locale: "es-419" }); } catch (e) {}
    });
  }

  // avisito abajo (toast)
  var toastT = null;
  function aviso(texto) {
    var t = $("#nxToast");
    if (!t) {
      t = el("div", { id: "nxToast", role: "status", style: "position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:600;max-width:calc(100vw - 32px);padding:12px 18px;border-radius:14px;background:#fff;color:#000;font-weight:650;font-size:14.5px;box-shadow:0 14px 40px rgba(0,0,0,.5);transition:opacity .3s ease" });
      document.body.appendChild(t);
    }
    t.textContent = texto; t.style.opacity = "1"; t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.style.opacity = "0"; setTimeout(function () { t.hidden = true; }, 320); }, 3600);
  }

  /* =================================================================== CAMPANITA */
  var avisosCaja = null;
  async function cargarAvisos(forzar) {
    if (!forzar && S.avisos && Date.now() < S.avisosHasta) return S.avisos;
    var r = await api("/avisos", { sesion: false });
    if (r.ok) { S.avisos = r.j.avisos || []; S.avisosHasta = Date.now() + 5 * 60 * 1000; }
    return S.avisos || [];
  }
  function vistoAvisos() { return Number(g("nolimit_avisos_visto") || 0); }
  function puntos() {
    var nuevosTk = S.tickets.filter(function (t) { return t.nuevo; }).length;
    var nuevosAv = (S.avisos || []).filter(function (a) { return a.fecha > vistoAvisos(); }).length;
    var pb = $("#btnAvisos .punto");
    if (pb) pb.hidden = !(nuevosTk || nuevosAv);
    var ps = $(".nx-sop-btn .nx-punto");
    if (ps) ps.hidden = !nuevosTk;
    var pt = $("#nxTabPersonas .nx-punto");
    if (pt) pt.hidden = !nuevosTk;
  }
  function pintarAvisos() {
    var lista = $(".lista", avisosCaja);
    lista.innerHTML = "";
    var visto = vistoAvisos();
    var tks = S.tickets.filter(function (t) { return t.nuevo; });
    tks.forEach(function (t) {
      lista.appendChild(el("button.nx-aviso.clic.nuevo", { type: "button", on: { click: function () { cerrarAvisos(); abrirSoporte("personas", t.id); } } }, [
        el("span.ic", { texto: "💬" }), el("b", { texto: "Te contestaron en tu ticket #" + t.id }), el("p", { texto: t.tipo + " · toca para verlo" }),
      ]));
    });
    (S.avisos || []).forEach(function (a) {
      lista.appendChild(el("div.nx-aviso" + (a.fecha > visto ? ".nuevo" : ""), {}, [
        el("span.ic", { texto: a.tipo === "version" ? "⬆️" : "📢" }), el("b", { texto: a.titulo }),
        a.texto ? el("p", { texto: a.texto }) : null, el("small", { texto: cuando(a.fecha) }),
      ]));
    });
    if (!tks.length && !(S.avisos || []).length) lista.appendChild(el("p.nx-vacio", { texto: "Aquí te avisamos de versiones nuevas, novedades y respuestas a tus tickets." }));
  }
  function abrirAvisos() {
    if (!avisosCaja) {
      avisosCaja = el("div.nx-avisos", { role: "dialog", "aria-label": "Avisos", hidden: true }, [
        el("header", {}, [el("h3", { texto: "Novedades" }), el("button.cuenta-cerrar", { type: "button", "aria-label": "Cerrar", texto: "×", style: "position:static", on: { click: cerrarAvisos } })]),
        el("div.lista"),
        el("div.pie", {}, [el("a", { href: IG, target: "_blank", rel: "noopener" }, ["Síguenos en Instagram ", el("b", { texto: "@no.limit.mx77" }), " para ver cada actualización →"])]),
      ]);
      document.body.appendChild(avisosCaja);
    }
    if (!avisosCaja.hidden) { cerrarAvisos(); return; }
    avisosCaja.hidden = false;
    pintarAvisos();
    cargarAvisos().then(function () {
      pintarAvisos();
      var max = Math.max.apply(null, [vistoAvisos()].concat((S.avisos || []).map(function (a) { return a.fecha || 0; })));
      g("nolimit_avisos_visto", String(max));
      puntos();
    });
  }
  function cerrarAvisos() { if (avisosCaja) avisosCaja.hidden = true; }
  document.addEventListener("click", function (e) {
    if (avisosCaja && !avisosCaja.hidden && !avisosCaja.contains(e.target) && !e.target.closest("#btnAvisos")) cerrarAvisos();
  });

  /* =================================================================== SOPORTE */
  var sop = null, SOP = { tab: "ia", vista: "lista", ticket: null, reloj: null, adjunto: null, adjuntoHilo: null, chat: [] };
  try { SOP.chat = JSON.parse(sessionStorage.getItem("nolimit_chat") || "[]"); } catch (e) { SOP.chat = []; }
  function llaves() { try { return JSON.parse(g("nolimit_tickets") || "[]"); } catch (e) { return []; } }
  function llaveDe(id) { var x = llaves().filter(function (l) { return l.id === id; })[0]; return x ? x.llave : ""; }
  function guardarLlave(id, llave) {
    if (!llave) return;
    var l = llaves().filter(function (x) { return x.id !== id; });
    l.unshift({ id: id, llave: llave });
    g("nolimit_tickets", JSON.stringify(l.slice(0, 20)));
  }
  async function revisarTickets() {
    var todos = [];
    if (S.token) {
      var r = await api("/soporte/tickets");
      if (r.ok) todos = r.j.tickets || [];
    }
    var ll = llaves();
    if (ll.length) {
      var r2 = await api("/soporte/mis", { cuerpo: { llaves: ll }, sesion: false });
      if (r2.ok) (r2.j.tickets || []).forEach(function (t) { if (!todos.some(function (x) { return x.id === t.id; })) todos.push(t); });
    }
    todos.sort(function (a, b) { return b.actualizado - a.actualizado; });
    S.tickets = todos;
    puntos();
    if (sop && !sop.hidden && SOP.tab === "personas" && SOP.vista === "lista") pintarLista();
    return todos;
  }

  async function achicar(archivo) {
    return new Promise(function (listo, falla) {
      if (!archivo || !/^image\//.test(archivo.type)) { falla(new Error("Solo imágenes (captura o foto).")); return; }
      var lector = new FileReader();
      lector.onload = function () {
        var img = new Image();
        img.onload = function () {
          var max = 1400, w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h));
          var c = document.createElement("canvas");
          c.width = Math.round(w * k); c.height = Math.round(h * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var q = .8, url = c.toDataURL("image/jpeg", q);
          while (url.length > 1300000 && q > .35) { q -= .12; url = c.toDataURL("image/jpeg", q); }
          if (url.length > 1300000) { falla(new Error("La imagen es muy pesada.")); return; }
          listo(url);
        };
        img.onerror = function () { falla(new Error("No pude leer esa imagen.")); };
        img.src = lector.result;
      };
      lector.onerror = function () { falla(new Error("No pude leer esa imagen.")); };
      lector.readAsDataURL(archivo);
    });
  }
  function visor(src) {
    var v = el("div.nx-visor", { on: { click: function () { v.remove(); } } }, [el("img", { src: src, alt: "Captura" })]);
    document.body.appendChild(v);
  }
  function burbuja(clase, texto, extra) {
    var b = el("div.nx-msg." + clase);
    if (extra && extra.quien) b.appendChild(el("span.quien", { texto: extra.quien }));
    if (texto) b.appendChild(document.createTextNode(texto));
    if (extra && extra.imagen) b.appendChild(el("img", { src: extra.imagen, alt: "Captura", on: { click: function () { visor(extra.imagen); } } }));
    if (extra && extra.fecha) b.appendChild(el("small", { texto: cuando(extra.fecha) }));
    if (extra && extra.boton) b.appendChild(extra.boton);
    return b;
  }
  function crearSoporte() {
    var boton = el("button.nx-sop-btn", { type: "button", "aria-label": "Soporte", on: { click: function () { if (sop && !sop.hidden) cerrarSoporte(); else abrirSoporte(); } } }, [
      el("span", { "aria-hidden": "true", style: "display:grid" }),
      el("span", { texto: "Soporte" }), el("i.nx-punto", { hidden: true }),
    ]);
    boton.firstChild.innerHTML = '<svg aria-hidden="true"><use href="#i-soporte"/></svg>';
    document.body.appendChild(boton);
    sop = el("div.nx-sop", { role: "dialog", "aria-label": "Soporte de NO LIMIT", hidden: true }, [
      el("div.nx-sop-cab", {}, [el("h3", { texto: "Soporte NO LIMIT" }), el("button.x", { type: "button", "aria-label": "Cerrar", texto: "×", on: { click: cerrarSoporte } })]),
      el("div.nx-tabs", { role: "tablist" }, [
        el("button", { type: "button", role: "tab", id: "nxTabIA", "aria-selected": "true", texto: "Asistente IA", on: { click: function () { tab("ia"); } } }),
        el("button", { type: "button", role: "tab", id: "nxTabPersonas", "aria-selected": "false", on: { click: function () { tab("personas"); } } },
           ["Hablar con una persona", el("i.nx-punto", { hidden: true })]),
      ]),
      el("div.nx-sop-cuerpo", {}, [el("div.nx-vista", { id: "nxVistaIA" }), el("div.nx-vista", { id: "nxVistaPersonas", hidden: true })]),
    ]);
    document.body.appendChild(sop);
    armarChat();
  }
  function abrirSoporte(cual, ticketId) {
    if (!sop) crearSoporte();
    sop.hidden = false;
    tab(cual || SOP.tab);
    if (ticketId) abrirHilo(ticketId);
    if (SOP.tab === "ia") setTimeout(function () { var t = $("#nxChatTexto"); if (t && matchMedia("(pointer: fine)").matches) t.focus(); }, 60);
  }
  function cerrarSoporte() { if (sop) sop.hidden = true; clearTimeout(SOP.reloj); }
  function tab(cual) {
    SOP.tab = cual;
    $("#nxTabIA").setAttribute("aria-selected", cual === "ia" ? "true" : "false");
    $("#nxTabPersonas").setAttribute("aria-selected", cual === "personas" ? "true" : "false");
    $("#nxVistaIA").hidden = cual !== "ia";
    $("#nxVistaPersonas").hidden = cual !== "personas";
    if (cual === "personas" && SOP.vista === "lista") { pintarLista(); revisarTickets(); }
    if (cual !== "personas") clearTimeout(SOP.reloj);
  }

  // ---------- asistente
  var SUGERIDAS = ["¿Cómo compro?", "Pagué y no me salió mi código", "Cómo instalo en Mac", "Windows protegió mi PC", "Se acabaron mis preguntas"];
  function armarChat() {
    var v = $("#nxVistaIA");
    v.innerHTML = "";
    var msgs = el("div.nx-msgs", { id: "nxChatMsgs", "aria-live": "polite" });
    var sug = el("div.nx-sugeridas", { id: "nxSugeridas" });
    SUGERIDAS.forEach(function (s) { sug.appendChild(el("button", { type: "button", texto: s, on: { click: function () { preguntar(s); } } })); });
    var area = el("textarea", { id: "nxChatTexto", rows: "1", placeholder: "Escribe tu duda…", maxlength: "1200", "aria-label": "Tu pregunta" });
    area.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); preguntar(area.value); } });
    area.addEventListener("input", function () { area.style.height = "auto"; area.style.height = Math.min(120, area.scrollHeight) + "px"; });
    v.appendChild(msgs);
    v.appendChild(sug);
    v.appendChild(el("div.nx-escribir", {}, [area, el("button.enviar", { type: "button", "aria-label": "Mandar", texto: "↑", on: { click: function () { preguntar(area.value); } } })]));
    pintarChat();
  }
  function botonPersona() {
    return el("button.nx-btn.peq", { type: "button", style: "margin-top:8px", texto: "Hablar con una persona", on: { click: function () { tab("personas"); nuevoTicket(); } } });
  }
  function pintarChat() {
    var msgs = $("#nxChatMsgs");
    if (!msgs) return;
    msgs.innerHTML = "";
    msgs.appendChild(burbuja("ia", "¡Hola! Soy el asistente de NO LIMIT. Pregúntame cómo comprar, instalar, activar tu código o arreglar un error. Si no lo resuelvo, te paso con una persona.", { quien: "NO LIMIT" }));
    SOP.chat.forEach(function (m) {
      msgs.appendChild(burbuja(m.de === "yo" ? "yo" : "ia", m.texto, { quien: m.de === "yo" ? null : "ASISTENTE", boton: m.ticket ? botonPersona() : null }));
    });
    if (SOP.pensando) msgs.appendChild(el("div.nx-msg.ia", {}, [el("span.nx-cargando")]));
    $("#nxSugeridas").hidden = SOP.chat.length > 0;
    msgs.scrollTop = msgs.scrollHeight;
  }
  async function preguntar(texto) {
    texto = String(texto || "").trim();
    if (!texto || SOP.pensando) return;
    var area = $("#nxChatTexto");
    area.value = ""; area.style.height = "auto";
    SOP.chat.push({ de: "yo", texto: texto });
    SOP.pensando = true;
    pintarChat();
    var r = await api("/soporte/chat", { cuerpo: { mensajes: SOP.chat.slice(-10).map(function (m) { return { de: m.de, texto: m.texto }; }) }, sesion: false });
    SOP.pensando = false;
    if (r.ok) SOP.chat.push({ de: "ia", texto: r.j.texto, ticket: r.j.ticket });
    else SOP.chat.push({ de: "ia", texto: (r.j && r.j.mensaje) || "No pude contestar ahorita.", ticket: true });
    SOP.chat = SOP.chat.slice(-30);
    try { sessionStorage.setItem("nolimit_chat", JSON.stringify(SOP.chat)); } catch (e) {}
    pintarChat();
  }

  // ---------- tickets
  function pintarLista() {
    SOP.vista = "lista";
    clearTimeout(SOP.reloj);
    var v = $("#nxVistaPersonas");
    v.innerHTML = "";
    var cont = el("div.nx-scroll");
    cont.appendChild(el("p.nx-nota", { style: "margin:4px 0 12px", texto: "Una persona del equipo te contesta aquí mismo. Te sale un punto rojo cuando hay respuesta." }));
    cont.appendChild(el("button.nx-btn", { type: "button", style: "width:100%;margin-bottom:14px", texto: "Abrir un ticket nuevo", on: { click: nuevoTicket } }));
    if (!S.tickets.length) cont.appendChild(el("p.nx-vacio", { texto: "Todavía no tienes tickets." }));
    S.tickets.forEach(function (t) {
      cont.appendChild(el("button.nx-ticket", { type: "button", on: { click: function () { abrirHilo(t.id); } } }, [
        el("b", { texto: "#" + t.id + " · " + t.tipo }), el("span.nx-estado." + t.estado, { texto: t.estado === "respondido" ? "Respondido" : t.estado === "cerrado" ? "Cerrado" : "Abierto" }),
        el("small", { texto: "Última actividad " + cuando(t.actualizado) }), t.nuevo ? el("i.nx-punto") : null,
      ]));
    });
    cont.appendChild(el("a.nx-ig", { href: IG, target: "_blank", rel: "noopener" }, ["📸 ", el("span", {}, ["También estamos en Instagram ", el("b", { texto: "@no.limit.mx77" })])]));
    v.appendChild(cont);
  }
  function campoAdjunto(onListo) {
    var input = el("input", { type: "file", accept: "image/*", hidden: true });
    input.addEventListener("change", async function () {
      var f = input.files && input.files[0];
      input.value = "";
      if (!f) return;
      try { onListo(await achicar(f)); } catch (e) { aviso(e.message); }
    });
    return input;
  }
  function nuevoTicket() {
    SOP.vista = "nuevo";
    clearTimeout(SOP.reloj);
    SOP.adjunto = null;
    var v = $("#nxVistaPersonas");
    v.innerHTML = "";
    var tipo = "Problema con la app";
    var chips = el("div.nx-chips");
    TIPOS.forEach(function (t) {
      chips.appendChild(el("button.nx-chip", { type: "button", "aria-pressed": t === tipo ? "true" : "false", texto: t, on: { click: function () {
        tipo = t;
        $$(".nx-chip", chips).forEach(function (c) { c.setAttribute("aria-pressed", c.textContent === t ? "true" : "false"); });
      } } }));
    });
    var texto = el("textarea.nx-area", { maxlength: "2000", placeholder: "Cuéntanos qué pasa. Si es un error, ¿qué dice la pantalla?" });
    var contacto = el("input.nx-input", { maxlength: "80", placeholder: "Tu Instagram (@usuario) o WhatsApp" });
    var nombre = el("input.nx-input", { maxlength: "60", placeholder: "Tu nombre (opcional)" });
    var prev = el("div.nx-adjunto", { hidden: true });
    var input = campoAdjunto(function (url) {
      SOP.adjunto = url;
      prev.innerHTML = "";
      prev.appendChild(el("img", { src: url, alt: "" }));
      prev.appendChild(el("span", { texto: "Captura lista" }));
      prev.appendChild(el("button", { type: "button", texto: "Quitar", on: { click: function () { SOP.adjunto = null; prev.hidden = true; } } }));
      prev.hidden = false;
    });
    var err = el("p.nx-error", { role: "alert" });
    var mandar = el("button.nx-btn", { type: "button", texto: "Mandar ticket" });
    var sesion = Boolean(S.token);
    var cod = g("nolimit_codigo");
    mandar.addEventListener("click", async function () {
      err.textContent = "";
      if (texto.value.trim().length < 5) { err.textContent = "Cuéntanos qué pasa (mínimo 5 letras)."; texto.focus(); return; }
      if (!sesion && contacto.value.trim().length < 3) { err.textContent = "Pon tu Instagram o WhatsApp para poder contestarte (o entra con tu código o con Google)."; contacto.focus(); return; }
      mandar.disabled = true; mandar.textContent = "Mandando…";
      var r = await api("/soporte/tickets", { cuerpo: { tipo: tipo, texto: texto.value.trim() + (cod && !sesion ? "\n\nCódigo: " + cod : ""),
                                                        contacto: contacto.value.trim(), nombre: nombre.value.trim(), imagen: SOP.adjunto || undefined } });
      mandar.disabled = false; mandar.textContent = "Mandar ticket";
      if (!r.ok) { err.textContent = r.j.mensaje || "No se pudo mandar."; return; }
      guardarLlave(r.j.id, r.j.llave);
      await revisarTickets();
      abrirHilo(r.j.id);
      aviso("Ticket #" + r.j.id + " mandado. Te contestamos aquí.");
    });
    var form = el("div.nx-scroll", {}, [
      el("button.nx-volver", { type: "button", texto: "← Mis tickets", on: { click: pintarLista } }),
      el("div.nx-form", {}, [
        el("label", {}, [el("span", { texto: "¿De qué se trata?" }), chips]),
        el("label", {}, [el("span", { texto: "Tu mensaje" }), texto]),
        el("div", {}, [el("button.nx-btn.sec.peq", { type: "button", texto: "📎 Adjuntar captura", on: { click: function () { input.click(); } } }), input]),
        prev,
        sesion ? el("p.nx-nota", { texto: "Te contestamos aquí y en la campanita 🔔. Tu sesión ya nos dice quién eres." }) : el("label", {}, [el("span", { texto: "¿Dónde te contestamos si no estás en la página?" }), contacto]),
        sesion ? null : nombre,
        err, mandar,
      ]),
    ]);
    v.appendChild(form);
    setTimeout(function () { try { texto.focus(); } catch (e) {} }, 60);
  }
  async function abrirHilo(id) {
    SOP.vista = "hilo"; SOP.ticket = id; SOP.adjuntoHilo = null;
    clearTimeout(SOP.reloj);
    var v = $("#nxVistaPersonas");
    v.innerHTML = "";
    v.appendChild(el("div", { style: "padding:0 14px" }, [el("button.nx-volver", { type: "button", texto: "← Mis tickets", on: { click: function () { pintarLista(); revisarTickets(); } } })]));
    var msgs = el("div.nx-msgs", {}, [el("div.nx-msg.ia", {}, [el("span.nx-cargando")])]);
    v.appendChild(msgs);
    var prev = el("div.nx-adjunto", { hidden: true });
    var area = el("textarea", { rows: "1", placeholder: "Escribe tu respuesta…", maxlength: "2000", "aria-label": "Tu respuesta" });
    var input = campoAdjunto(function (url) {
      SOP.adjuntoHilo = url;
      prev.innerHTML = "";
      prev.appendChild(el("img", { src: url, alt: "" }));
      prev.appendChild(el("span", { texto: "Captura lista" }));
      prev.appendChild(el("button", { type: "button", texto: "Quitar", on: { click: function () { SOP.adjuntoHilo = null; prev.hidden = true; } } }));
      prev.hidden = false;
    });
    async function mandar() {
      var t = area.value.trim();
      if (!t && !SOP.adjuntoHilo) return;
      area.value = "";
      var img = SOP.adjuntoHilo; SOP.adjuntoHilo = null; prev.hidden = true;
      var r = await api("/soporte/tickets/" + id, { cuerpo: { texto: t, imagen: img || undefined }, llave: llaveDe(id) });
      if (r.ok) pintarHilo(r.j, msgs); else aviso(r.j.mensaje || "No se pudo mandar.");
    }
    area.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); mandar(); } });
    v.appendChild(prev);
    v.appendChild(el("div.nx-escribir", {}, [
      el("button.clip", { type: "button", "aria-label": "Adjuntar captura", texto: "📎", on: { click: function () { input.click(); } } }), input,
      area, el("button.enviar", { type: "button", "aria-label": "Mandar", texto: "↑", on: { click: mandar } }),
    ]));
    async function cargar() {
      var r = await api("/soporte/tickets/" + id, { llave: llaveDe(id) });
      if (SOP.vista !== "hilo" || SOP.ticket !== id) return;
      if (r.ok) { pintarHilo(r.j, msgs); S.tickets.forEach(function (t) { if (t.id === id) t.nuevo = 0; }); puntos(); }
      else { msgs.innerHTML = ""; msgs.appendChild(el("p.nx-vacio", { texto: r.j.mensaje || "No se pudo abrir." })); }
      if (sop && !sop.hidden) SOP.reloj = setTimeout(cargar, 15000);
    }
    cargar();
  }
  function pintarHilo(j, msgs) {
    var abajo = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
    msgs.innerHTML = "";
    var t = j.ticket;
    msgs.appendChild(el("p.nx-nota", { style: "text-align:center;margin:0 0 6px", texto: "Ticket #" + t.id + " · " + t.tipo + " · " + (t.estado === "cerrado" ? "Cerrado" : t.estado === "respondido" ? "Respondido" : "Abierto") }));
    (j.mensajes || []).forEach(function (m) {
      msgs.appendChild(burbuja(m.de === "dueno" ? "dueno" : "cliente", m.texto, { quien: m.de === "dueno" ? "NO LIMIT" : null, imagen: m.imagen, fecha: m.fecha }));
    });
    if (t.estado !== "respondido" && t.estado !== "cerrado") {
      msgs.appendChild(el("p.nx-nota", { style: "text-align:center;margin-top:6px", texto: "Lo recibimos. Te contestamos aquí lo antes posible." }));
    }
    if (abajo || !msgs.dataset.listo) msgs.scrollTop = msgs.scrollHeight;
    msgs.dataset.listo = "1";
  }

  /* =================================================================== PANEL DEL DUENO */
  var panel = null, PANEL = { tab: "resumen", filtro: "", ticket: null, reloj: null, clientes: [], adjunto: null };
  function abrirPanel() {
    if (!S.token || !S.dueno) {
      if (window.NL && window.NL.abrirCuenta) window.NL.abrirCuenta(null);
      aviso("Entra con tu código de dueño (o tu Google) para ver el panel.");
      return;
    }
    if (!panel) {
      panel = el("div.nx-panel", { role: "dialog", "aria-label": "Panel del dueño", hidden: true }, [
        el("div.nx-panel-cab", {}, [el("h2", { texto: "Panel NO LIMIT" }), el("button.nx-btn.sec.peq", { type: "button", texto: "Cerrar", on: { click: cerrarPanel } })]),
        el("div.nx-panel-tabs", { role: "tablist" }, ["resumen", "finanzas", "tickets", "clientes", "avisos"].map(function (k) {
          return el("button", { type: "button", role: "tab", "data-tab": k, on: { click: function () { panelTab(k); } } },
                    [{ resumen: "Resumen", finanzas: "Finanzas", tickets: "Tickets", clientes: "Clientes", avisos: "Avisos" }[k], k === "tickets" ? el("i.nx-punto", { hidden: true }) : null]);
        })),
        el("div.nx-panel-cuerpo", {}, [el("div", { id: "nxPanelVista" })]),
      ]);
      document.body.appendChild(panel);
    }
    panel.hidden = false;
    document.documentElement.style.overflow = "hidden";
    var m = /^#panel\/ticket\/(\d+)/.exec(location.hash);
    if (m) { PANEL.ticket = Number(m[1]); panelTab("tickets"); }
    else panelTab(PANEL.tab);
  }
  function cerrarPanel() {
    if (panel) panel.hidden = true;
    document.documentElement.style.overflow = "";
    clearTimeout(PANEL.reloj);
    if (/^#panel/.test(location.hash)) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} }
  }
  function panelTab(k) {
    PANEL.tab = k;
    clearTimeout(PANEL.reloj);
    $$(".nx-panel-tabs button", panel).forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-tab") === k ? "true" : "false"); });
    var v = $("#nxPanelVista");
    v.innerHTML = "";
    v.appendChild(el("p.nx-nota", {}, [el("span.nx-cargando"), " Cargando…"]));
    ({ resumen: panelResumen, finanzas: panelFinanzas, tickets: panelTickets, clientes: panelClientes, avisos: panelAvisos })[k]();
  }
  function kpi(titulo, valor, nota) { return el("div.nx-kpi", {}, [el("span", { texto: titulo }), el("b", { texto: String(valor) }), nota ? el("small", { texto: nota }) : null]); }
  function pesos(n) { return "$" + Number(n || 0).toLocaleString("es-MX"); }
  async function panelResumen() {
    var r = await api("/panel/resumen");
    var v = $("#nxPanelVista");
    v.innerHTML = "";
    if (!r.ok) { v.appendChild(el("p.nx-error", { texto: r.j.mensaje || "No se pudo cargar." })); return; }
    var d = r.j;
    var pt = $(".nx-panel-tabs .nx-punto", panel);
    if (pt) pt.hidden = !d.ticketsNuevos;
    v.appendChild(el("div.nx-kpis", {}, [
      kpi("Clientes activos", d.activos, d.vencenEn7 + " vencen en 7 días"),
      kpi("Ventas del mes (tarjeta/OXXO)", d.ventasMes, pesos(d.ingresosMes)),
      kpi("Últimas 24 horas", d.ventas24h, pesos(d.ingresos24h)),
      kpi("Cobro automático", d.suscripciones, "suscripciones activas"),
      kpi("Tickets nuevos", d.ticketsNuevos, d.ticketsAbiertos + " abiertos"),
      kpi("Cuentas", d.cuentas, "Google o código"),
      kpi("Preguntas del mes", d.preguntasMes),
      kpi("Gasto de IA del mes", "US$" + (d.gastoIA || 0), "estimado"),
    ]));
    v.appendChild(el("h3", { texto: "Activos por plan" }));
    var planes = el("div.nx-kpis");
    Object.keys(d.porPlan || {}).forEach(function (p) { planes.appendChild(kpi({ basico: "Básico", pro: "Pro", exclusive: "EXCLUSIVE", premium: "Premium" }[p] || p, d.porPlan[p])); });
    v.appendChild(planes);
    v.appendChild(el("h3", { texto: "Referidos este mes (ventas con tarjeta/OXXO)" }));
    if (!(d.referidos || []).length) v.appendChild(el("p.nx-nota", { texto: "Todavía no hay ventas con código de referido. El link es tu página + ?ref=NOMBRE (ej. ?ref=ANDRE-QRO)." }));
    else {
      var tb = el("tbody");
      d.referidos.forEach(function (x) { tb.appendChild(el("tr", {}, [el("td", { texto: x.ref }), el("td", { texto: String(x.ventas) }), el("td", { texto: pesos(x.total) })])); });
      v.appendChild(el("div.nx-tabla-envuelve", {}, [el("table.nx-tabla", {}, [el("thead", {}, [el("tr", {}, [el("th", { texto: "Código" }), el("th", { texto: "Ventas" }), el("th", { texto: "Total" })])]), tb])]));
    }
    // corte por referido: que plan compro cada quien, renovaciones y cancelaciones
    var porRef = {};
    (d.refDetalle || []).forEach(function (x) { (porRef[x.ref] = porRef[x.ref] || []).push(x); });
    Object.keys(porRef).forEach(function (ref) {
      var filas = porRef[ref], activos = filas.filter(function (x) { return x.estado === "activo"; });
      if (!activos.length) return;                 // (referidos sin clientes activos, como pruebas reembolsadas)
      var neto = activos.reduce(function (a, x) { return a + (x.monto || 0); }, 0);
      v.appendChild(el("h3", { texto: "Corte de " + ref + " · " + activos.length + " activos · " + pesos(neto) }));
      var t = el("tbody");
      filas.forEach(function (x) {
        var est = x.estado === "activo" ? "Activo" : x.estado === "reembolsado" ? "Reembolsado" : x.estado === "esperando" ? "Esperando pago" : x.estado === "cancelado" ? "Cancelado" : x.estado;
        t.appendChild(el("tr", {}, [
          el("td", { texto: new Date(x.creado).toLocaleDateString("es-MX", { day: "numeric", month: "short" }) }),
          el("td", { texto: "#" + x.num }),
          el("td", { texto: ({ basico: "Básico", pro: "Pro", exclusive: "EXCLUSIVE", premium: "Premium" }[x.plan] || x.plan) + (x.periodo === 3 ? " · 3 meses" : "") }),
          el("td", { texto: pesos(x.monto) }),
          el("td", { texto: x.renovar ? "Renovación" : "Nueva" }),
          el("td", { texto: est + (x.auto ? " · automático" : "") + (x.manual ? " · pagó a mano" : "") }),
        ]));
      });
      v.appendChild(el("div.nx-tabla-envuelve", {}, [el("table.nx-tabla", {}, [el("thead", {}, [el("tr", {}, ["Fecha", "Código", "Plan", "Pagó", "Tipo", "Estado"].map(function (h) { return el("th", { texto: h }); }))]), t])]));
    });
    if (d.avisosCel) {
      var tema = d.avisosCel.split("/").pop();
      v.appendChild(el("h3", { texto: "Avisos de tickets a tu cel" }));
      v.appendChild(el("div.nx-kpi.nx-cel", {}, [
        el("p", { style: "margin:0 0 10px;line-height:1.5" }, ["1. Instala la app gratis ", el("b", { texto: "ntfy" }), " (App Store o Play Store).", el("br"),
          "2. Toca ", el("b", { texto: "+" }), " y suscríbete a este tema (servidor ntfy.sh):"]),
        el("div.nx-codigo", {}, [el("code", { texto: tema }), el("button.nx-btn.sec.peq", { type: "button", texto: "Copiar", on: { click: function () {
          var b = this; try { navigator.clipboard.writeText(tema).then(function () { b.textContent = "Copiado"; }); } catch (e) {}
        } } })]),
        el("p.nx-nota", { style: "margin:10px 0 0", texto: "3. Listo: cada ticket nuevo o respuesta de un cliente te llega como notificación, y al tocarla se abre aquí. No compartas el tema." }),
      ]));
    }
    PANEL.reloj = setTimeout(function () { if (panel && !panel.hidden && PANEL.tab === "resumen") panelResumen(); }, 60000);
  }
  async function panelTickets() {
    var r = await api("/panel/tickets" + (PANEL.filtro && PANEL.filtro !== "nuevos" ? "?estado=" + PANEL.filtro : ""));
    var v = $("#nxPanelVista");
    v.innerHTML = "";
    if (!r.ok) { v.appendChild(el("p.nx-error", { texto: r.j.mensaje || "No se pudo cargar." })); return; }
    var lista = (r.j.tickets || []).filter(function (t) { return PANEL.filtro !== "nuevos" || t.nuevo; });
    var pt = $(".nx-panel-tabs .nx-punto", panel);
    if (pt) pt.hidden = !(r.j.tickets || []).some(function (t) { return t.nuevo; });
    var chips = el("div.nx-chips", { style: "margin-bottom:12px" });
    [["", "Todos"], ["nuevos", "Sin leer"], ["abierto", "Abiertos"], ["respondido", "Respondidos"], ["cerrado", "Cerrados"]].forEach(function (f) {
      chips.appendChild(el("button.nx-chip", { type: "button", "aria-pressed": PANEL.filtro === f[0] ? "true" : "false", texto: f[1], on: { click: function () { PANEL.filtro = f[0]; panelTickets(); } } }));
    });
    var izq = el("div", {}, [chips]);
    if (!lista.length) izq.appendChild(el("p.nx-vacio", { texto: "No hay tickets aquí." }));
    lista.forEach(function (t) {
      izq.appendChild(el("button.nx-ticket", { type: "button", on: { click: function () { PANEL.ticket = t.id; panelHilo(t.id); } } }, [
        el("b", { texto: "#" + t.id + " · " + t.tipo }), el("span.nx-estado." + t.estado, { texto: t.estado }),
        el("small", { texto: (t.correo || (t.num ? "Código #" + t.num : "") || t.contacto || "Sin datos") + " · " + cuando(t.actualizado) }),
        el("p", { texto: t.ultimo || "" }), t.nuevo ? el("i.nx-punto") : null,
      ]));
    });
    var der = el("div", { id: "nxPanelHilo" }, [el("div.nx-hilo", {}, [el("p.nx-vacio", { texto: "Elige un ticket para contestarlo." })])]);
    v.appendChild(el("div.nx-dos", {}, [izq, der]));
    if (PANEL.ticket) panelHilo(PANEL.ticket);
    PANEL.reloj = setTimeout(function () { if (panel && !panel.hidden && PANEL.tab === "tickets") panelTickets(); }, 30000);
  }
  function enlaceContacto(c) {
    c = String(c || "").trim();
    if (/^@?[A-Za-z0-9._]{2,30}$/.test(c) && !/^\d+$/.test(c)) return el("a", { href: "https://www.instagram.com/" + c.replace(/^@/, ""), target: "_blank", rel: "noopener", texto: c });
    var n = c.replace(/\D/g, "");
    if (n.length >= 10) return el("a", { href: "https://wa.me/" + (n.length === 10 ? "52" + n : n), target: "_blank", rel: "noopener", texto: c });
    return document.createTextNode(c);
  }
  async function panelHilo(id) {
    var caja = $("#nxPanelHilo");
    if (!caja) return;
    var r = await api("/panel/tickets/" + id);
    if (!r.ok) { caja.innerHTML = ""; caja.appendChild(el("p.nx-error", { texto: r.j.mensaje || "No se pudo abrir." })); return; }
    var t = r.j.ticket;
    caja.innerHTML = "";
    var msgs = el("div.nx-msgs");
    (r.j.mensajes || []).forEach(function (m) {
      msgs.appendChild(burbuja(m.de === "dueno" ? "cliente" : "dueno", m.texto, { quien: m.de === "dueno" ? "TÚ" : (t.nombre || "CLIENTE"), imagen: m.imagen, fecha: m.fecha }));
    });
    var datos = el("small", {}, [t.correo ? t.correo + " · " : "", t.num ? "Código #" + t.num + " · " : "", t.contacto ? enlaceContacto(t.contacto) : null, t.contacto ? " · " : "", cuando(t.creado)]);
    var area = el("textarea", { rows: "2", placeholder: "Escribe tu respuesta…", maxlength: "4000" });
    var prev = el("div.nx-adjunto", { hidden: true });
    var input = campoAdjunto(function (url) {
      PANEL.adjunto = url; prev.innerHTML = "";
      prev.appendChild(el("img", { src: url, alt: "" })); prev.appendChild(el("span", { texto: "Captura lista" }));
      prev.appendChild(el("button", { type: "button", texto: "Quitar", on: { click: function () { PANEL.adjunto = null; prev.hidden = true; } } }));
      prev.hidden = false;
    });
    async function enviar(estado) {
      var texto = area.value.trim();
      if (!texto && !PANEL.adjunto && !estado) return;
      var r2 = await api("/panel/tickets/" + id, { cuerpo: { texto: texto, imagen: PANEL.adjunto || undefined, estado: estado || undefined } });
      if (r2.ok) { PANEL.adjunto = null; panelHilo(id); if (estado) aviso(estado === "cerrado" ? "Ticket cerrado." : "Ticket reabierto."); }
      else aviso(r2.j.mensaje || "No se pudo mandar.");
    }
    area.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); enviar(); } });
    caja.appendChild(el("div.nx-hilo", {}, [
      el("div.nx-hilo-cab", {}, [el("b", { texto: "#" + t.id + " · " + t.tipo + " · " + t.estado }), datos]),
      msgs, prev,
      el("div.nx-escribir", {}, [el("button.clip", { type: "button", "aria-label": "Adjuntar", texto: "📎", on: { click: function () { input.click(); } } }), input, area,
        el("button.enviar", { type: "button", "aria-label": "Mandar", texto: "↑", on: { click: function () { enviar(); } } })]),
      el("div", { style: "display:flex;gap:8px;padding:0 12px 12px" }, [
        t.estado === "cerrado" ? el("button.nx-btn.sec.peq", { type: "button", texto: "Reabrir", on: { click: function () { enviar("abierto"); } } })
                               : el("button.nx-btn.sec.peq", { type: "button", texto: "Cerrar ticket", on: { click: function () { enviar("cerrado"); } } }),
      ]),
    ]));
    msgs.scrollTop = msgs.scrollHeight;
    $$(".nx-ticket", panel).forEach(function (b) { if (b.textContent.indexOf("#" + id + " ") === 0) { var p = $(".nx-punto", b); if (p) p.remove(); } });
  }
  async function panelClientes() {
    var r = await api("/panel/clientes");
    var v = $("#nxPanelVista");
    v.innerHTML = "";
    if (!r.ok) { v.appendChild(el("p.nx-error", { texto: r.j.mensaje || "No se pudo cargar." })); return; }
    PANEL.clientes = r.j.clientes || [];
    var buscar = el("input.nx-input", { type: "search", placeholder: "Buscar por número, correo, plan o referido…", style: "max-width:420px;margin-bottom:12px" });
    var tb = el("tbody");
    function pintar() {
      var q = buscar.value.trim().toLowerCase();
      tb.innerHTML = "";
      PANEL.clientes.filter(function (c) {
        return !q || [c.num, c.correo, c.plan, c.ref, c.origen].join(" ").toLowerCase().indexOf(q) >= 0;
      }).forEach(function (c) {
        tb.appendChild(el("tr" + (c.activo ? "" : ".inactivo"), {}, [
          el("td", { texto: "#" + c.num + (c.dueno ? " (dueño)" : "") }), el("td", { texto: c.plan }),
          el("td", { texto: c.vence ? (c.activo ? "Hasta " : "Venció ") + fechaCorta(c.vence) : "—" }),
          el("td", { texto: c.origen === "stripe" ? (c.auto ? "Tarjeta (auto)" : "Tarjeta/OXXO") : "Manual" }),
          el("td", { texto: c.correo || "—" }), el("td", { texto: c.ref || "—" }),
          el("td", { texto: String(c.preguntas || 0) }), el("td", { texto: String(c.compus || 0) }),
        ]));
      });
    }
    buscar.addEventListener("input", pintar);
    v.appendChild(buscar);
    v.appendChild(el("p.nx-nota", { style: "margin:0 0 10px", texto: PANEL.clientes.filter(function (c) { return c.activo; }).length + " activos de " + PANEL.clientes.length + " códigos" }));
    v.appendChild(el("div.nx-tabla-envuelve", {}, [el("table.nx-tabla", {}, [
      el("thead", {}, [el("tr", {}, ["Código", "Plan", "Vence", "Pago", "Correo", "Referido", "Preguntas (mes)", "Compus"].map(function (h) { return el("th", { texto: h }); }))]), tb])]));
    pintar();
  }
  /* ---------------- finanzas: cuanto entro, cuanto se va y cuanto te queda */
  function pesos2(n) { return (n < 0 ? "−$" : "$") + Math.abs(Number(n || 0)).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function mesHoy() { var d = new Date(Date.now() - 6 * 3600 * 1000); return d.toISOString().slice(0, 7); }
  function mesMover(mes, n) { var p = mes.split("-").map(Number); var d = new Date(Date.UTC(p[0], p[1] - 1 + n, 1)); return d.toISOString().slice(0, 7); }
  function mesNombre(mes) { var p = mes.split("-").map(Number); var t = new Date(Date.UTC(p[0], p[1] - 1, 15)).toLocaleDateString("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }); return t.charAt(0).toUpperCase() + t.slice(1); }
  async function panelFinanzas() {
    PANEL.mes = PANEL.mes || mesHoy();
    var mes = PANEL.mes;
    var r = await api("/panel/finanzas?mes=" + mes);
    var v = $("#nxPanelVista");
    v.innerHTML = "";
    if (!r.ok) { v.appendChild(el("p.nx-error", { texto: r.j.mensaje || "No se pudo cargar." })); return; }
    var d = r.j, st = d.stripe || {};
    function ir(n) { PANEL.mes = mesMover(mes, n); panelFinanzas(); }
    var exam = el("input", { type: "checkbox" });
    exam.checked = !!d.examenes;
    exam.addEventListener("change", async function () {
      await api("/panel/finanzas/examenes", { cuerpo: { mes: mes, si: exam.checked } });
      aviso(exam.checked ? "Marcado como mes de exámenes." : "Marcado como mes normal.");
      panelFinanzas();
    });
    v.appendChild(el("div.nx-fin-cab", {}, [
      el("button.nx-btn.sec.peq", { type: "button", texto: "‹", "aria-label": "Mes anterior", on: { click: function () { ir(-1); } } }),
      el("h3", { texto: mesNombre(mes) }),
      el("button.nx-btn.sec.peq", { type: "button", texto: "›", "aria-label": "Mes siguiente", disabled: mes >= mesHoy() ? "" : null, on: { click: function () { ir(1); } } }),
      el("label.nx-fin-exam", {}, [exam, " Mes de exámenes"]),
    ]));
    v.appendChild(el("div.nx-kpis", {}, [
      kpi("Te queda", pesos2(d.ganancia), "ya libre de todo"),
      kpi("Entró", pesos2(d.entro), "Stripe + a mano"),
      kpi("Referidos", pesos2(d.comisionesReferidos), "lo que les pagas"),
      kpi("Gastos", pesos2(d.gastos), "IA y lo que anotes"),
    ]));
    // desglose
    var filas = [
      ["Cobrado con tarjeta/OXXO (" + (st.n || 0) + ")", st.cobrado, ""],
      ["Comisiones de Stripe (y Radar)", -st.comisiones, st.estimado ? "estimado" : "real"],
    ];
    if (st.reembolsos) filas.push(["Reembolsos", -st.reembolsos, ""]);
    filas.push(["Pagos a mano / transferencia (" + d.ventasAMano.n + ")", d.ventasAMano.total, ""]);
    if (d.ingresosAnotados) filas.push(["Otros ingresos que anotaste", d.ingresosAnotados, ""]);
    (d.referidos || []).forEach(function (x) { filas.push(["Comisión de " + x.ref + " (" + x.clientes + " clientes)", -x.pagar, x.detalle]); });
    filas.push(["Gastos (IA y otros)", -d.gastos, ""]);
    var tb = el("tbody");
    filas.forEach(function (f) { tb.appendChild(el("tr", {}, [el("td", { texto: f[0] }), el("td.nx-num", { texto: pesos2(f[1] || 0) }), el("td", { texto: f[2] })])); });
    tb.appendChild(el("tr.nx-fin-total", {}, [el("td", { texto: "Te queda" }), el("td.nx-num", { texto: pesos2(d.ganancia) }), el("td")]));
    v.appendChild(el("h3", { texto: "Desglose" }));
    v.appendChild(el("div.nx-tabla-envuelve", {}, [el("table.nx-tabla", {}, [el("thead", {}, [el("tr", {}, [el("th", { texto: "Concepto" }), el("th.nx-num", { texto: "Monto" }), el("th", { texto: "Nota" })])]), tb])]));
    if (st.estimado) v.appendChild(el("p.nx-nota", { texto: "La comisión de Stripe está estimada (3.6% + $3 + IVA + Radar). Cuando Stripe conteste, sale la real." }));
    // anotar
    var tipo = el("select.nx-input", {}, [el("option", { value: "gasto", texto: "Gasto" }), el("option", { value: "ingreso", texto: "Ingreso a mano" })]);
    var concepto = el("input.nx-input", { maxlength: "120", placeholder: "En qué fue (ej. Crédito de Claude)" });
    var monto = el("input.nx-input", { type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "Monto en pesos" });
    var err = el("p.nx-error");
    async function anotar(t, c, m) {
      err.textContent = "";
      var r2 = await api("/panel/finanzas/mov", { cuerpo: { mes: mes, tipo: t, concepto: c, monto: m } });
      if (!r2.ok) { err.textContent = r2.j.mensaje || "No se pudo anotar."; return; }
      aviso("Anotado.");
      panelFinanzas();
    }
    v.appendChild(el("h3", { texto: "Anotar" }));
    v.appendChild(el("div.nx-form", { style: "max-width:560px" }, [
      el("div.nx-fin-rapidos", {}, [
        el("button.nx-btn.peq", { type: "button", texto: "+ Recarga de IA $5 USD ($95)", on: { click: function () { anotar("gasto", "Crédito de IA ($5 USD)", 95); } } }),
      ]),
      el("div.nx-fin-fila", {}, [tipo, monto]), concepto, err,
      el("button.nx-btn", { type: "button", texto: "Anotar", on: { click: function () { anotar(tipo.value, concepto.value, monto.value); } } }),
    ]));
    // lo anotado
    v.appendChild(el("h3", { texto: "Lo que anotaste este mes" }));
    if (!(d.movimientos || []).length) v.appendChild(el("p.nx-nota", { texto: "Nada todavía." }));
    else {
      var tm = el("tbody");
      d.movimientos.forEach(function (x) {
        tm.appendChild(el("tr", {}, [
          el("td", { texto: new Date(x.fecha).toLocaleDateString("es-MX", { day: "numeric", month: "short" }) }),
          el("td", { texto: x.concepto }),
          el("td.nx-num", { texto: (x.tipo === "gasto" ? "−" : "+") + pesos2(x.monto) }),
          el("td", {}, [el("button.nx-volver", { type: "button", style: "padding:0;color:#ff9a92", texto: "Borrar", on: { click: async function () {
            await api("/panel/finanzas/mov", { cuerpo: { borrar: x.id } }); panelFinanzas();
          } } })]),
        ]));
      });
      v.appendChild(el("div.nx-tabla-envuelve", {}, [el("table.nx-tabla", {}, [tm])]));
    }
  }

  async function panelAvisos() {
    var v = $("#nxPanelVista");
    v.innerHTML = "";
    var titulo = el("input.nx-input", { maxlength: "80", placeholder: "Título (ej. Ya salió la versión 2.18)" });
    var texto = el("textarea.nx-area", { maxlength: "1200", placeholder: "Qué cambió o qué deben saber tus clientes" });
    var err = el("p.nx-error");
    var pub = el("button.nx-btn", { type: "button", texto: "Publicar aviso", on: { click: async function () {
      err.textContent = "";
      var r = await api("/panel/avisos", { cuerpo: { titulo: titulo.value, texto: texto.value } });
      if (!r.ok) { err.textContent = r.j.mensaje || "No se pudo publicar."; return; }
      titulo.value = ""; texto.value = ""; S.avisos = null; aviso("Aviso publicado: ya sale en la campanita de todos.");
      panelAvisos();
    } } });
    v.appendChild(el("div.nx-form", { style: "max-width:560px" }, [el("p.nx-nota", { texto: "Lo que publiques sale en la campanita 🔔 de todos los que entren a la página. Las versiones nuevas de la app salen solas." }), titulo, texto, err, pub]));
    v.appendChild(el("h3", { texto: "Publicados" }));
    var lista = await cargarAvisos(true);
    var propios = lista.filter(function (a) { return a.tipo === "aviso"; });
    if (!propios.length) v.appendChild(el("p.nx-nota", { texto: "Todavía no publicas avisos." }));
    propios.forEach(function (a) {
      v.appendChild(el("div.nx-aviso", { style: "max-width:560px" }, [el("span.ic", { texto: "📢" }), el("b", { texto: a.titulo }), a.texto ? el("p", { texto: a.texto }) : null,
        el("small", {}, [cuando(a.fecha) + " · ", el("button.nx-volver", { type: "button", style: "padding:0;color:#ff9a92", texto: "Borrar", on: { click: async function () {
          await api("/panel/avisos/borrar", { cuerpo: { id: Number(String(a.id).replace("a:", "")) } });
          S.avisos = null; panelAvisos();
        } } })])]));
    });
  }

  /* =================================================================== TUTORIAL */
  var PASOS = [
    { titulo: "¡Bienvenido a NO LIMIT!", texto: "Te enseño la página en 1 minuto para que no te quede <b>ninguna duda</b>: dónde comprar, dónde está tu código, cómo instalar y a quién preguntarle. Puedes saltarlo cuando quieras." },
    { sel: "#barraLinks", alt: ".barra", titulo: "Todo está aquí arriba", texto: "El menú te lleva a cada parte: <b>Pruébalo</b>, <b>Cómo funciona</b>, <b>Funciones</b>, <b>Precio</b>, <b>Ayuda</b> y <b>Contacto</b>." },
    { sel: "#demo .cabeza", alt: "#demo", titulo: "Pruébalo sin instalar nada", texto: "Aquí ves cómo contesta una pregunta, en vivo y gratis, antes de comprar." },
    { sel: "#planes", alt: "#precio", titulo: "Elige tu plan", texto: "<b>Básico, Pro, EXCLUSIVE o Premium</b>, por 1 mes o 3 meses (más barato). Cada plan dice cuántas preguntas trae y qué IA usa." },
    { sel: "#planes .plan.exclusive .elegir", alt: "#planes", titulo: "Pagas aquí mismo", texto: "Con <b>tarjeta, Apple Pay, Google Pay u OXXO</b>. Tu código sale en pantalla al instante y se activa en 1 a 2 minutos. Con tarjeta puedes dejar el cobro automático y cancelarlo cuando quieras." },
    { sel: "#btnCuenta", titulo: "Tu cuenta", texto: "Aquí está <b>tu código</b>, hasta cuándo está pagado, las <b>descargas</b> (solo salen cuando tienes plan), renovar tu mes y cancelar el cobro automático. Si pierdes tu código, aquí lo recuperas." },
    { sel: "#instalar .linea-tiempo", alt: "#instalar", titulo: "Instálala en 1 minuto", texto: "Sigue estos 4 pasos. En Windows, si sale “Windows protegió tu PC”: <b>Más información → Ejecutar de todas formas</b>. En Mac la página te da la versión correcta para tu chip." },
    { sel: "#practica .cabeza", alt: "#practica", titulo: "Practica con la app", texto: "Ya que la tengas instalada e <b>inyectada</b>, prueba aquí con preguntas de verdad para agarrarle la onda antes de usarla en tu tarea." },
    { sel: ".nx-sop-btn", titulo: "¿Dudas? Soporte", texto: "El <b>asistente</b> te contesta al instante. Si no se arregla, toca <b>Hablar con una persona</b> y te contestamos aquí mismo (te sale un punto rojo cuando hay respuesta)." },
    { sel: "#btnAvisos", titulo: "Novedades", texto: "La <b>campanita</b> te avisa de versiones nuevas de la app, avisos importantes y respuestas a tus tickets." },
    { sel: "#contacto .ct-ig", alt: "#contacto", titulo: "Síguenos en Instagram", texto: "En <b>@no.limit.mx77</b> avisamos cada actualización, subimos ejemplos y te contestamos rápido.", extra: "ig" },
    { sel: "#ayuda .ay-buscar input", alt: "#ayuda", titulo: "Ayuda rápida", texto: "Escribe tu problema (ej. <b>permisos Mac</b>, <b>no escribe</b>, <b>código</b>) y te sale la solución paso por paso." },
    { sel: "#vlTarjeta", alt: "#contacto", titulo: "Último paso: califícanos", texto: "Tu opinión ayuda a que más gente confíe en NO LIMIT. Toma 10 segundos.", ultimo: true },
  ];
  var TOUR = { i: 0, caja: null, foco: null, raiz: null, activo: false };
  function visible(n) {
    if (!n) return false;
    var r = n.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== "hidden";
  }
  function objetivo(p) {
    var n = p.sel ? $(p.sel) : null;
    if (!visible(n) && p.alt) n = $(p.alt);
    return visible(n) ? n : null;
  }
  function empezarTutorial(manual) {
    if (TOUR.activo) return;
    if (!sop) crearSoporte();
    cerrarSoporte(); cerrarAvisos();
    TOUR.activo = true; TOUR.i = 0; TOUR.manual = Boolean(manual);
    // si el objetivo se mueve solo (animaciones al aparecer, fotos que cargan), el foco lo sigue
    TOUR.ultimaR = "";
    (function vigilar() {
      if (!TOUR.activo) return;
      var o = TOUR.objetivo;
      if (o) {
        var q = o.getBoundingClientRect(), k = [q.top, q.left, q.width, q.height].map(Math.round).join(",");
        if (k !== TOUR.ultimaR) { TOUR.ultimaR = k; ponerTour(); }
      }
      requestAnimationFrame(vigilar);
    })();
    TOUR.raiz = el("div.nx-tour", { role: "dialog", "aria-modal": "true", "aria-label": "Tutorial de la página" }, [
      el("div.nx-tour-velo"), el("div.nx-tour-foco.centro"), el("div.nx-tour-caja"),
    ]);
    TOUR.foco = $(".nx-tour-foco", TOUR.raiz);
    TOUR.caja = $(".nx-tour-caja", TOUR.raiz);
    document.body.appendChild(TOUR.raiz);
    window.addEventListener("resize", ponerTour);
    window.addEventListener("scroll", seguirTour, { passive: true });
    document.addEventListener("keydown", teclaTour);
    pasoTour(0);
  }
  function teclaTour(e) {
    if (!TOUR.activo) return;
    if (e.key === "Escape") terminarTutorial(false);
    if (e.key === "ArrowRight" || e.key === "Enter") pasoTour(TOUR.i + 1);
    if (e.key === "ArrowLeft") pasoTour(TOUR.i - 1);
  }
  function pasoTour(i) {
    if (i < 0) return;
    if (i >= PASOS.length) { terminarTutorial(true); return; }
    TOUR.i = i;
    var p = PASOS[i];
    var n = objetivo(p);
    var c = TOUR.caja;
    c.innerHTML = "";
    var parrafo = el("p");
    parrafo.innerHTML = p.texto;                               // (textos fijos de este archivo)
    c.appendChild(el("div.paso", { texto: "Paso " + (i + 1) + " de " + PASOS.length }));
    c.appendChild(el("h3", { texto: p.titulo }));
    c.appendChild(parrafo);
    if (p.extra === "ig") c.appendChild(el("div.nx-tour-extra", {}, [el("a.nx-btn.peq", { href: IG, target: "_blank", rel: "noopener", texto: "Seguir a @no.limit.mx77" })]));
    c.appendChild(el("div.nx-tour-barra", {}, [el("i", { style: "width:" + Math.round((i + 1) / PASOS.length * 100) + "%" })]));
    c.appendChild(el("div.nx-tour-pie", {}, [
      el("button.saltar", { type: "button", texto: "Saltar tutorial", on: { click: function () { terminarTutorial(false); } } }),
      i > 0 ? el("button.nx-btn.sec.peq", { type: "button", texto: "Atrás", on: { click: function () { pasoTour(TOUR.i - 1); } } }) : null,
      el("button.nx-btn.peq", { type: "button", texto: p.ultimo ? "Calificar" : i === 0 ? "Empezar" : "Siguiente", on: { click: function () { pasoTour(TOUR.i + 1); } } }),
    ]));
    TOUR.objetivo = n;
    if (n) {
      var fija = getComputedStyle(n).position === "fixed" || n.closest(".barra") || n.closest(".nx-sop-btn");
      if (!fija) {
        var r0 = n.getBoundingClientRect();
        var destino = window.scrollY + r0.top - Math.max(90, (window.innerHeight - Math.min(r0.height, window.innerHeight * .55)) / 2);
        // salto directo (con la pagina en "smooth" un viaje largo tarda y el cuadro se queda sin lugar)
        try { window.scrollTo({ top: Math.max(0, destino), behavior: "instant" }); } catch (e) { window.scrollTo(0, Math.max(0, destino)); }
        // espera a que termine de moverse para ponerse encima
        var ultimo = -1, quietos = 0, t0 = Date.now();
        (function esperar() {
          if (!TOUR.activo || TOUR.objetivo !== n) return;
          if (window.scrollY === ultimo) quietos++; else { quietos = 0; ultimo = window.scrollY; }
          ponerTour();
          if (quietos < 3 && Date.now() - t0 < 2500) requestAnimationFrame(esperar);
        })();
      }
    }
    ponerTour();
    setTimeout(function () { var b = $(".nx-tour-pie .nx-btn:last-child", c); if (b) try { b.focus({ preventScroll: true }); } catch (e) {} }, 80);
  }
  var tourRaf = 0;
  function seguirTour() { if (!tourRaf) tourRaf = requestAnimationFrame(function () { tourRaf = 0; ponerTour(); }); }
  function ponerTour() {
    if (!TOUR.activo) return;
    var n = TOUR.objetivo, f = TOUR.foco, c = TOUR.caja;
    var W = window.innerWidth, H = window.innerHeight, cw = c.offsetWidth, ch = c.offsetHeight;
    if (!n) {
      f.classList.add("centro");
      c.style.left = Math.max(12, (W - cw) / 2) + "px";
      c.style.top = Math.max(12, (H - ch) / 2) + "px";
      return;
    }
    f.classList.remove("centro");
    var r = n.getBoundingClientRect(), pad = 8;
    var top = Math.max(6, r.top - pad), left = Math.max(6, r.left - pad);
    var w = Math.min(W - 12, r.width + pad * 2), h = Math.min(H - 12, r.height + pad * 2);
    f.style.left = left + "px"; f.style.top = top + "px"; f.style.width = w + "px"; f.style.height = h + "px";
    var rad = parseFloat(getComputedStyle(n).borderTopLeftRadius) || 0;
    f.style.borderRadius = (rad >= r.height / 2 - 1 ? h / 2 : Math.max(12, rad + pad)) + "px";
    var cTop = top + h + 14;
    if (cTop + ch > H - 10) cTop = top - ch - 14;
    if (cTop < 10) cTop = Math.max(10, H - ch - 14);
    var cLeft = Math.min(Math.max(12, left + w / 2 - cw / 2), W - cw - 12);
    c.style.left = cLeft + "px"; c.style.top = cTop + "px";
  }
  function terminarTutorial(completo) {
    if (!TOUR.activo) return;
    TOUR.activo = false;
    window.removeEventListener("resize", ponerTour);
    window.removeEventListener("scroll", seguirTour);
    document.removeEventListener("keydown", teclaTour);
    if (TOUR.raiz) TOUR.raiz.remove();
    g("nolimit_tutorial", "1");
    if (S.token) api("/cuenta/tutorial", { cuerpo: {} });
    if (completo) mostrarCalifica();
  }
  function mostrarCalifica() {
    var fondo = el("div.cuenta-fondo.nx-califica", {}, []);
    var caja = el("div.cuenta-caja", { role: "dialog", "aria-modal": "true", "aria-label": "Califica NO LIMIT" });
    var estrellas = el("div.estrellas", { role: "radiogroup", "aria-label": "Calificación" });
    function cerrar() { fondo.remove(); }
    [1, 2, 3, 4, 5].forEach(function (k) {
      var b = el("button", { type: "button", "aria-label": k + " estrellas", texto: "★" });
      b.addEventListener("mouseenter", function () { $$("button", estrellas).forEach(function (o, i) { o.classList.toggle("on", i < k); }); });
      b.addEventListener("click", function () {
        cerrar();
        var t = $("#vlTarjeta");
        if (t) {
          t.scrollIntoView({ block: "center", behavior: reducido ? "auto" : "smooth" });
          var bs = $$("#vlEstrellas button");
          if (bs[k - 1]) bs[k - 1].click();
          setTimeout(function () { var cm = $("#vlComentario"); if (cm) try { cm.focus({ preventScroll: true }); } catch (e) {} }, reducido ? 50 : 700);
        }
        var est = window.NL && window.NL.estado && window.NL.estado();
        if (est && est.motivo === "ok") setTimeout(function () { aviso("Cuando tengas la app inyectada, pruébala en “Practica con la app”."); }, 4500);
      });
      estrellas.appendChild(b);
    });
    estrellas.addEventListener("mouseleave", function () { $$("button", estrellas).forEach(function (o) { o.classList.remove("on"); }); });
    caja.appendChild(el("button.cuenta-cerrar", { type: "button", "aria-label": "Cerrar", texto: "×", on: { click: cerrar } }));
    caja.appendChild(el("h3", { texto: "¿Qué te pareció NO LIMIT?", style: "text-align:center" }));
    caja.appendChild(el("p.cuenta-sub", { style: "text-align:center;margin:0", texto: "Tu calificación ayuda a que más gente confíe en la app. Toca las estrellas:" }));
    caja.appendChild(estrellas);
    caja.appendChild(el("p.nx-nota", { texto: "Después puedes dejar un comentario (se publica en la página)." }));
    caja.appendChild(el("div", { style: "display:flex;justify-content:center;margin-top:10px" }, [el("button.nx-btn.sec.peq", { type: "button", texto: "Ahora no", on: { click: cerrar } })]));
    fondo.appendChild(caja);
    fondo.addEventListener("click", function (e) { if (e.target === fondo) cerrar(); });
    document.body.appendChild(fondo);
  }
  function hayAlgoAbierto() {
    return document.documentElement.classList.contains("intro-on") || document.body.classList.contains("pago-abierto") ||
           ($("#cuenta") && !$("#cuenta").hidden) || ($("#listo") && !$("#listo").hidden) || (panel && !panel.hidden) || (sop && !sop.hidden);
  }
  var tutorialEsperando = false;
  function quizaTutorial() {
    if (tutorialEsperando || TOUR.activo) return;
    if (g("nolimit_tutorial") === "1") { if (S.yo && !S.yo.tutorial && S.token) api("/cuenta/tutorial", { cuerpo: {} }); return; }
    if (!S.yo || S.yo.tutorial) { if (S.yo && S.yo.tutorial) g("nolimit_tutorial", "1"); return; }
    tutorialEsperando = true;
    var vueltas = 0;
    (function esperar() {
      if (TOUR.activo) { tutorialEsperando = false; return; }
      if (hayAlgoAbierto() && vueltas++ < 600) { setTimeout(esperar, 1000); return; }
      tutorialEsperando = false;
      setTimeout(function () { if (!hayAlgoAbierto()) empezarTutorial(false); else quizaTutorial(); }, 900);
    })();
  }

  /* =================================================================== ARRANQUE */
  function arrancar() {
    crearSoporte();
    var ba = $("#btnAvisos");
    if (ba) ba.addEventListener("click", function (e) { e.stopPropagation(); abrirAvisos(); });
    // entrar con codigo (formulario de siempre) -> tambien abre sesion en el servidor
    document.addEventListener("nl:plan", function (e) {
      var d = e.detail || {};
      setTimeout(pintarBoton, 0);
      if (d.ok && d.estado && d.estado.codigo) {
        if (!S.token) conCodigo(d.estado.codigo);
        else if (S.yo && S.yo.perfil && S.yo.perfil.tipo === "google") {
          if ((S.yo.codigos || []).some(function (c) { return c.codigo === d.estado.codigo; })) return;
          if (S.vinculado === d.estado.codigo) return;
          S.vinculado = d.estado.codigo;
          api("/cuenta/vincular", { cuerpo: { codigo: d.estado.codigo } }).then(function (r) { if (r.ok) cargarYo(); });
        }
      }
    });
    var salirB = $("#cuentaSalir");
    if (salirB) salirB.addEventListener("click", salir);
    document.addEventListener("nl:pago-abierto", pintarPagoCuenta);
    document.addEventListener("nl:ticket", function (e) {
      var d = e.detail || {};
      if (d.id) guardarLlave(d.id, d.llave);
      revisarTickets();
    });
    // abrir el cuadro de "Entrar" pinta lo de Google
    var bc = $("#btnCuenta");
    if (bc) bc.addEventListener("click", function () { setTimeout(pintarCuentaMas, 0); });
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest(".js-soporte, a[href='#soporte']");
      if (a) { e.preventDefault(); abrirSoporte(); return; }
      var t = e.target.closest && e.target.closest(".js-tutorial");
      if (t) { e.preventDefault(); empezarTutorial(true); return; }
      var pr = e.target.closest && e.target.closest("#listo a[href='#practica']");
      if (pr) { var l = $("#listo"); if (l) l.hidden = true; }
    });
    window.addEventListener("hashchange", function () {
      if (/^#panel/.test(location.hash)) abrirPanel();
      if (location.hash === "#soporte") abrirSoporte();
    });
    if (location.hash === "#soporte") abrirSoporte();
    if (GOOGLE_CLIENT_ID) cargarGoogle();
    cargarYo();
    cargarAvisos().then(puntos);
    revisarTickets();
    setInterval(function () { if (!document.hidden) revisarTickets(); }, 60000);
    window.NLX = { abrirSoporte: abrirSoporte, abrirPanel: abrirPanel, empezarTutorial: empezarTutorial, sesion: function () { return S; } };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar); else arrancar();
})();
