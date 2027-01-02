"""Une todo: escucha el Ctrl + clic, corre el motor en segundo plano y avisa a la interfaz."""

import logging
import os
import queue
import re
import threading
import time
import traceback
import uuid
from datetime import datetime

from . import cerebro, entrada, licencia, motor, plataforma, rutas, sabor
from .escucha import EscuchaCtrlClic
from .ocr import OCR
from .proveedores import ClienteIA, ErrorIA, PROVEEDORES, buscar_modelo
from .version import VERSION

log = logging.getLogger("clw")


# modelo ligero de cada proveedor (para ubicar la pregunta y revisar como quedo)
LIGEROS = {"gemini": "gemini-flash-lite-latest", "claude": "claude-haiku-5-5", "openai": "gpt-6-luna"}

# (Mac EXCLUSIVE) la captura Retina trae el doble de pixeles; el OCR lee igual de bien una copia
# reducida a este lado maximo y el resto del flujo sigue trabajando en pixeles reales.
LADO_OCR_MAC = 1600


def _escalar_cajas(lista, factor):
    """Copia las cajas/campos/controles escalando 'caja', 'cx' y 'cy' (para OCR en una copia reducida).

    Los controles de accesibilidad (menu, casilla, circulo...) solo traen 'caja': 'cx' y 'cy' se
    escalan cuando existen, para no reventar con KeyError 'cx' en la copia reducida de Mac EXCLUSIVE.
    Tambien escala los rectangulos 'marco' (x, y, ancho, alto) y las 'palabras' de cada caja OCR si
    vienen, para que el OCR reducido y el resultado a pixeles reales usen las mismas coordenadas."""
    salida = []
    for c in lista:
        d = dict(c)
        caja = d.get("caja")
        if caja is not None:
            x0, y0, x1, y1 = caja
            d["caja"] = (x0 * factor, y0 * factor, x1 * factor, y1 * factor)
        elif d.get("marco") is not None:
            x, y, w, h = d["marco"]
            d["marco"] = (x * factor, y * factor, w * factor, h * factor)
        for clave in ("cx", "cy"):
            if d.get(clave) is not None:
                d[clave] = d[clave] * factor
        palabras = d.get("palabras")
        if palabras:
            d["palabras"] = [(t, x * factor, y * factor, w * factor, h * factor)
                             for (t, x, y, w, h) in palabras]
        salida.append(d)
    return salida


def _completar_estructuras(lista):
    """Copia cajas/campos/controles asegurando 'caja', 'cx' y 'cy' en todos (EXCLUSIVE Mac y Windows).

    En la ruta de Mac las cajas del OCR traen 'caja', 'cx' y 'cy', pero los controles de la
    accesibilidad solo traen 'caja' (o 'marco' de x, y, ancho, alto): se completan los centros para
    que cualquier acceso a c['cx'] / c['cy'] aguas abajo nunca lance KeyError 'cx'."""
    salida = []
    for c in lista or ():
        if not isinstance(c, dict):
            salida.append(c)
            continue
        d = dict(c)
        caja = d.get("caja")
        if caja is None and d.get("marco") is not None:
            x, y, w, h = d["marco"]
            caja = (min(x, x + w), min(y, y + h), max(x, x + w), max(y, y + h))
        if caja is not None:
            x0, y0, x1, y1 = caja
            if x1 < x0:
                x0, x1 = x1, x0
            if y1 < y0:
                y0, y1 = y1, y0
            d["caja"] = (x0, y0, x1, y1)
        if d.get("caja") is not None:
            x0, y0, x1, y1 = d["caja"]
            if d.get("cx") is None:
                d["cx"] = (x0 + x1) / 2
            if d.get("cy") is None:
                d["cy"] = (y0 + y1) / 2
        salida.append(d)
    return salida


def _lectura_pobre(cajas, campos):
    """True si la copia reducida del OCR no dejo texto util (para releer a resolucion real en Mac)."""
    if not cajas:
        return True
    letras = sum(sum(ch.isalnum() for ch in str(c.get("texto") or "")) for c in cajas)
    return letras < 8 and not campos


def configurar_registro():
    try:
        from logging.handlers import RotatingFileHandler
        ruta = os.path.join(rutas.carpeta_datos(), "registro.txt")
        h = RotatingFileHandler(ruta, maxBytes=400_000, backupCount=1, encoding="utf-8")
        h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        log.addHandler(h)
        log.setLevel(logging.INFO)
    except Exception:
        pass


def _corto(texto, n=60):
    texto = " ".join(str(texto or "").split())
    texto = re.sub(r"^(?:[©®°@•·*.]{1,4}\s+)+(?=\S)", "", texto)   # circulitos de opcion leidos como simbolos
    return texto if len(texto) <= n else texto[: n - 1] + "…"



TIEMPO_MAX = 180          # segundos: una pregunta que tarda mas que esto se da por trabada y se suelta

# Ruta enfocada de EXCLUSIVE: lo que se contesta directo, sin la deteccion pesada del flujo general. Lo demas
# cae al respaldo controlado (prompt general y plano, pero sobre la MISMA captura).
TIPOS_SIMPLES_EXCLUSIVE = {"opcion_unica", "opcion_multiple", "verdadero_falso", "abierta", "completar",
                           "numerica", "matematica", "zona_clic", "audio_video", "otra", ""}


class _Turno:
    """Quien tiene la pregunta en curso. A diferencia de un Lock, se puede soltar desde otro hilo (Esc,
    Detener o el tiempo maximo) sin esperar a que el hilo trabado regrese."""
    class _T:
        __slots__ = ("cancelar",)
        def __init__(self):
            self.cancelar = threading.Event()

    def __init__(self):
        self._m = threading.Lock()
        self._t = None

    def tomar(self, forzar=False):
        with self._m:
            if self._t is not None and not forzar:
                return None
            self._t = _Turno._T()
            return self._t

    def soltar(self, t):
        with self._m:
            if t is not None and self._t is t:
                self._t = None
                return True
            return False

    def es(self, t):
        return self._t is t

    def actual(self):
        return self._t

    def locked(self):
        return self._t is not None

class Bot:
    """Eventos que manda a la interfaz por la cola:
       ("estado", "apagado" | "activo" | "leyendo" | "pensando" | "escribiendo")
       ("actividad", texto, "ok" | "error" | "info")
       ("falta_clave", proveedor)
    """

    def __init__(self, config, eventos=None, ocr=None, cliente=None, acciones=entrada):
        self.config = config
        self.eventos = eventos or queue.Queue()
        self.ocr = ocr if ocr is not None else OCR()
        self.cliente = cliente or ClienteIA()
        self.acciones = acciones
        self.activo = False
        self._ocupado = _Turno()                   # la pregunta en curso (se puede soltar aunque su hilo siga trabado)
        self._cancelar = threading.Event()
        self._hilo = threading.local()             # en el hilo de cada pregunta: su id y su propio "cancelar"
        self.hwnd_propio = None
        self.escucha = EscuchaCtrlClic(self._disparo, es_propia=self._es_propia, al_ignorar=self._ignorado)
        if sabor.es_exclusive():
            # EXCLUSIVE (Windows y Mac): el clic sostenido solo dispara en la franja gris del encabezado de
            # una pregunta de Canvas dentro de Respondus LockDown Browser.
            self.escucha.al_validar = self._solo_encabezado_canvas
        self.ignorados = {"ctrl_sostenido": 0, "pantalla_completa": 0}
        self._pregunta = uuid.uuid4().hex          # id de la pregunta en curso (el servidor cuenta preguntas, no llamadas)

    # ------------------------------------------------ control
    def _emitir(self, *evento):
        mio = getattr(self._hilo, "turno", None)
        if mio is not None and not self._ocupado.es(mio):
            return                                 # pregunta ya soltada (Esc, Detener o se trabo): no toca nada
        self.eventos.put(evento)

    def _es_propia(self, x, y):
        if not self.hwnd_propio:
            return False
        return entrada.ventana_raiz_en(x, y) == self.hwnd_propio

    def modelo(self):
        propio = self.config["modelos_propios"]
        m = buscar_modelo(licencia.modelo_efectivo(self.config))
        if licencia.servidor():
            return m, m.id                     # (el servidor solo acepta los ids de verdad)
        return m, propio.get(m.id, m.id)

    def _clave(self, m):
        """La clave para ese modelo. Con la IA incluida no hay clave: el codigo, la compu y la pregunta van al
        servidor de NO LIMIT, que pone la del dueno."""
        url = licencia.servidor()
        if not url:
            return self.config.clave(m.proveedor)
        return {"servidor": url, "codigo": licencia.formatear(self.config.get("licencia") or ""),
                "equipo": licencia.equipo(), "pregunta": self._pregunta, "version": VERSION,
                "peso": licencia.peso(m.id), "permitidos": licencia.permitidos(self.config)}

    def puede_iniciar(self):
        m, _ = self.modelo()
        return self.config.tiene_clave(m.proveedor)

    def iniciar(self):
        m, _ = self.modelo()
        if not self.config.tiene_clave(m.proveedor):
            self._emitir("falta_clave", m.proveedor)
            return False
        # Candado por plan: el instalador EXCLUSIVE solo arranca con un codigo EXCLUSIVE; el general, con
        # Básico/Pro/Premium. Si no cuadra, se avisa claro y no se prende (ni ruta enfocada ni disfraz activo).
        est = licencia.estado(self.config)
        aviso = licencia.aviso_sabor(est.plan)
        if aviso:
            log.info("sabor %s: plan %s no corresponde; no arranca", sabor.SABOR, est.plan)
            self._emitir("actividad", aviso, "error")
            self._emitir("estado", "apagado")
            return False
        self._cancelar.clear()
        if self.escucha.iniciar() is False:      # Mac sin permiso de Accesibilidad
            self._emitir("actividad", "Falta el permiso de Accesibilidad de macOS", "error")
            self._emitir("estado", "apagado")
            return False
        self.activo = True
        self._emitir("estado", "activo")
        log.info("activado con %s", m.id)
        return True

    def detener(self):
        self.activo = False
        self._cancelar.set()
        self.escucha.detener()
        self._soltar(self._ocupado.actual(), "Cancelado")
        self.eventos.put(("estado", "apagado"))
        log.info("detenido")

    # ------------------------------------------------ trabajo
    def _ignorado(self, motivo):
        self.ignorados[motivo] = self.ignorados.get(motivo, 0) + 1

    def _disparo(self, x, y):
        if not self.activo:
            return
        est = licencia.estado(self.config)
        if not est.activa:                         # se vencio el mes (o lo bloquearon) mientras estaba prendida
            self._emitir("actividad", est.mensaje, "error")
            self.detener()
            return
        turno = self._ocupado.tomar()
        if turno is None:
            self._emitir("actividad", "Espera, sigo con la anterior (Esc para cancelarla)", "info")
            return
        threading.Thread(target=self._trabajo, args=(x, y, turno), name="trabajo", daemon=True).start()

    def _soltar(self, turno, aviso, tipo="info"):
        """Da por terminada la pregunta 'turno' ya: la interfaz queda libre para otra aunque su hilo siga
        atorado (una llamada que no regresa). Ese hilo ya no puede dar clics ni escribir: su cancelar queda
        puesto y lo que emita se ignora."""
        if turno is None:
            return False
        turno.cancelar.set()
        if not self._ocupado.soltar(turno):
            return False
        self.eventos.put(("actividad", aviso, tipo))
        self.eventos.put(("estado", "activo" if self.activo else "apagado"))
        return True

    def _avisar_restantes(self, antes):
        """Lo que dijo el servidor de cuantas preguntas le quedan: a la interfaz, y aviso cuando ya son pocas."""
        n = getattr(self.cliente, "restantes", None)
        if n is None:
            return
        licencia.anotar_uso(restantes=n)
        self._emitir("uso", n)
        if n != antes and n in (50, 20, 10, 5, 0):
            self._emitir("actividad", "Ya no te quedan preguntas este mes" if n == 0 else
                         f"Te quedan {n} preguntas este mes", "info")

    def _esperar_que_suelte_ctrl(self, max_seg=3.0):
        """Tras el disparo se espera a que suelten el boton del mouse: si no, los clics de la IA pelearian
        con el mouse del usuario."""
        fin = time.time() + max_seg
        while time.time() < fin:
            try:
                if entrada.tecla_abajo(entrada.boton_izquierdo()):
                    time.sleep(0.03)
                    continue
            except Exception:
                pass
            break
        time.sleep(0.12)

    def _vigilar_esc(self, fin, turno):
        """Mientras lee y piensa: si presionan Esc se cancela al instante (no da clic ni escribe nada), aunque
        el trabajo este atorado en algo que no regresa. Y si pasa de TIEMPO_MAX, se suelta solo."""
        entrada.bajar_prioridad_hilo()
        inicio = time.time()
        while not fin.is_set():
            try:
                esc = self.acciones.tecla_abajo(entrada.VK_ESCAPE)
            except Exception:
                esc = False
            if esc:
                self._cancelar.set()
                self._soltar(turno, "Cancelado")
                return
            if time.time() - inicio > TIEMPO_MAX:
                log.warning("pregunta trabada %.0fs: se suelta", time.time() - inicio)
                self._soltar(turno, "Se trabó esa pregunta y la cancelé. Intenta otra vez.", "error")
                return
            fin.wait(0.025)

    def _trabajo(self, x, y, turno=None):
        if turno is None:                          # (llamado directo, sin _disparo)
            turno = self._ocupado.tomar(forzar=True)
        self._hilo.turno = turno
        self._cancelar = turno.cancelar
        self._pregunta = uuid.uuid4().hex
        entrada.bajar_prioridad_hilo()
        fin = threading.Event()
        threading.Thread(target=self._vigilar_esc, args=(fin, turno), name="esc", daemon=True).start()
        try:
            self._emitir("estado", "leyendo")
            self._esperar_que_suelte_ctrl()
            if self._cancelar_mio().is_set():
                raise entrada.Cancelado()
            img, left, top = motor.capturar(x, y)
            self._tapar_ventana_propia(img, left, top)
            antes = getattr(self.cliente, "restantes", None)
            self.contestar(img, left, top, x - left, y - top, motor.factor_zoom())
            self._avisar_restantes(antes)
        except entrada.Cancelado:
            self._emitir("actividad", "Cancelado", "info")
        except ErrorIA as e:
            log.warning("IA: %s | %s", e.mensaje, e.detalle[:300])
            self._emitir("actividad", e.mensaje, "error")
            if e.tipo == "clave":
                m, _ = self.modelo()
                self._emitir("falta_clave", m.proveedor)
            elif e.tipo == "licencia" and e.detalle in ("vencido", "bloqueado", "sin_activar", "codigo"):
                self.detener()
        except Exception as e:
            log.error("fallo: %s\n%s", e, traceback.format_exc())
            self._emitir("actividad", f"Algo falló: {_corto(e, 70)}", "error")
        finally:
            fin.set()
            self._emitir("estado", "activo" if self.activo else "apagado")
            self._ocupado.soltar(turno)

    def _tapar_ventana_propia(self, img, left, top, paso=16):
        """Pinta de negro solo la parte VISIBLE de la ventana de NO LIMIT en la captura
        (si esta detras del navegador no se tapa nada)."""
        if not self.hwnd_propio:
            return
        r = entrada.rect_ventana(self.hwnd_propio)
        if not r:
            return
        from PIL import ImageDraw
        dib = ImageDraw.Draw(img)
        for y in range(r[1], r[3], paso):
            for x in range(r[0], r[2], paso):
                cx, cy = min(x + paso // 2, r[2] - 1), min(y + paso // 2, r[3] - 1)
                if entrada.ventana_raiz_en(cx, cy) == self.hwnd_propio:
                    dib.rectangle((x - left, y - top, min(x + paso, r[2]) - 1 - left, min(y + paso, r[3]) - 1 - top),
                                  fill=(0, 0, 0))

    # ------------------------------------------------ NO LIMIT 2.0: ubicar, leer de cerca, contestar y revisar
    def _preguntador(self, exclusive=False):
        m, id_real = self.modelo()
        clave = self._clave(m)
        # el modo preciso es del plan Pro y Premium; la ruta EXCLUSIVE nunca piensa: va contra reloj
        preciso = (bool(self.config["modo_preciso"]) and licencia.estado(self.config).plan != "basico"
                   and not exclusive)
        # ubicar y revisar van con el modelo ligero del mismo proveedor: es rapido y (en Gemini gratis) usa
        # otro cupo, asi el del modelo que contesta alcanza para mas preguntas
        ligero = self.config["modelos_propios"].get(LIGEROS.get(m.proveedor, ""), LIGEROS.get(m.proveedor)) or id_real
        if licencia.servidor():
            ligero = LIGEROS.get(m.proveedor) or id_real
        sistemas = cerebro.SISTEMAS_EXCLUSIVE if exclusive else cerebro.SISTEMAS

        def preguntar(b64, mime, texto, fase="contestar", esfuerzo=None):
            p = False
            if fase == "contestar" and preciso:
                p = "alto" if esfuerzo == "alto" else True
            modelo = id_real if fase == "contestar" else ligero
            return self.cliente.preguntar(m.proveedor, modelo, clave, sistemas[fase], b64, mime, texto, p)
        return preguntar, id_real

    def _foto(self, left, top, region):
        try:
            return motor.capturar_zona(left + region[0], top + region[1], region[2] - region[0], region[3] - region[1])
        except Exception as e:
            log.info("no se pudo volver a ver la pantalla: %s", e)
            return None

    def _cancelar_mio(self):
        t = getattr(self._hilo, "turno", None)
        return t.cancelar if t is not None else self._cancelar

    def _cancelado(self):
        if self._cancelar_mio().is_set():
            raise entrada.Cancelado()

    def contestar(self, img, left, top, px, py, zoom=1.0):
        """Contesta segun el sabor. Devuelve (plan, ejecutor) o None."""
        lic = licencia.estado(self.config)
        if sabor.es_exclusive():
            # el candado tambien se revisa al contestar, por si el plan cambio con la app prendida
            aviso = licencia.aviso_sabor(lic.plan)
            if aviso:
                self._emitir("actividad", aviso, "error")
                return None
            return self._contestar_exclusive(img, left, top, px, py, zoom)
        return self._contestar_general(img, left, top, px, py, zoom)

    # ------------------------------------------------ sabor EXCLUSIVE: ruta enfocada y rapida
    def _contestar_exclusive(self, img, left, top, px, py, zoom=1.0):
        """Una sola captura, dos llamadas a la IA (ubicar y contestar), prompts cortos y sin revision.

        No hace capturas extra de la ventana del examen: reutiliza la imagen inicial. Si el tipo no es de
        opcion multiple o abierta simple, usa el prompt general y el plano como respaldo controlado, pero
        sobre la MISMA captura."""
        preguntar, id_real = self._preguntador(exclusive=True)
        t0 = time.time()
        self._accesibilidad("preparar_accesibilidad", left + px, top + py)
        ub = cerebro.ubicar(img, px, py, preguntar, zoom, lado=1280, tokens=1280)
        self._cancelado()
        if not ub.hay:
            log.info("exclusive ubicar: sin pregunta | %s", ub.salida[:200])
            oculta = motor.casi_negra(img) and bool(self._accesibilidad("examen_en_lockdown"))
            if oculta and plataforma.MAC:
                aviso = ("LockDown oculta la pantalla y no pude leerla. Da a NO LIMIT los permisos de "
                         "Accesibilidad y de Grabación de pantalla.")
            else:
                aviso = ("LockDown oculta la pantalla y no pude leerla. Abre NO LIMIT como administrador."
                         if oculta else "No vi ninguna pregunta ahí")
            self._emitir("actividad", aviso, "error" if oculta else "info")
            return None
        lic = licencia.estado(self.config)
        aviso = licencia.aviso_sabor(lic.plan)
        if aviso:
            self._emitir("actividad", aviso, "error")
            return None
        region = ub.region
        recorte = img.crop(region)
        cpx, cpy = px - region[0], py - region[1]
        controles = self._controles(left, top, region, (left + px, top + py))
        if sabor.es_exclusive() and (plataforma.MAC or plataforma.WINDOWS):
            controles = _completar_estructuras(controles)
        # (Mac EXCLUSIVE) el OCR sobre la captura Retina completa es la etapa local mas lenta. Se lee una
        # copia reducida (misma precision: el texto ya viene a 2x) y las cajas se devuelven a pixeles
        # reales, asi el recorte, la imagen para la IA y el plan no cambian.
        escala_ocr = 1.0
        recorte_ocr, cpx_ocr, cpy_ocr, zoom_ocr, controles_ocr = recorte, cpx, cpy, zoom, controles
        if plataforma.MAC and sabor.es_exclusive():
            lado = max(recorte.width, recorte.height)
            if lado > LADO_OCR_MAC:
                from PIL import Image
                escala_ocr = LADO_OCR_MAC / lado
                recorte_ocr = recorte.resize((max(1, int(recorte.width * escala_ocr)),
                                              max(1, int(recorte.height * escala_ocr))), Image.LANCZOS)
                cpx_ocr, cpy_ocr, zoom_ocr = cpx * escala_ocr, cpy * escala_ocr, zoom * escala_ocr
                controles_ocr = _escalar_cajas(controles, escala_ocr)
        cajas, campos = cerebro.leer(recorte_ocr, cpx_ocr, cpy_ocr, zoom_ocr, self.ocr, controles_ocr)
        if escala_ocr != 1.0:
            cajas, campos = _escalar_cajas(cajas, 1.0 / escala_ocr), _escalar_cajas(campos, 1.0 / escala_ocr)
        if plataforma.MAC and sabor.es_exclusive():
            if escala_ocr != 1.0 and _lectura_pobre(cajas, campos):
                # la copia reducida dejo la lectura vacia o incompleta (Canvas con texto chico o
                # recortes muy anchos): se relee la region a resolucion real, sin cambiar el resto.
                cajas, campos = cerebro.leer(recorte, cpx, cpy, zoom, self.ocr, controles)
            cajas, campos = _completar_estructuras(cajas), _completar_estructuras(campos)
            controles = _completar_estructuras(controles)
        elif plataforma.WINDOWS and sabor.es_exclusive():
            # (Windows EXCLUSIVE) los controles de UIA tambien traen solo 'caja': se completan
            # cx/cy para que cualquier acceso aguas abajo sea tan tolerante como en Mac.
            cajas, campos = _completar_estructuras(cajas), _completar_estructuras(campos)
            controles = _completar_estructuras(controles)
        tipo = cerebro.tipo_canonico(ub.tipo)
        complejo = self._complejo_exclusive(ub)
        plano = cerebro.plano_de(recorte, cajas, zoom, self.ocr) if complejo else None
        t_ubicar = time.time() - t0
        self._cancelado()

        self._emitir("estado", "pensando")
        t1 = time.time()
        b64, mime, s, tam = cerebro.preparar_imagen(recorte, campos, puntero=(cpx, cpy), cajas=cajas,
                                                     controles=controles, lado=1280, tokens=1280)
        if complejo:
            # respaldo controlado: aunque el tipo sea raro, se contesta con el prompt completo (ALEKS,
            # graficas, menus...), sin pedir otra captura ni una segunda opinion.
            preguntar, id_real = self._preguntador(exclusive=False)
            pista = (f"Tipo probable: {ub.tipo or 'no se sabe'}. Se contesta con: {ub.controles or 'no se sabe'}.\n")
            exacta = cerebro.instruccion_de_tipo(ub.tipo)
            if exacta:
                pista += f"INSTRUCCION EXACTA PARA ESTE TIPO ({tipo}): {exacta}\n"
        else:
            pista = f"Tipo: {ub.tipo or 'opcion_unica'}. Se contesta con: {ub.controles or 'clic o escribir'}.\n"
        texto = "FASE: CONTESTAR\n" + pista + cerebro.texto_cajas(cajas, campos, s, tam, (cpx, cpy), controles)
        if plano and motor.describir_plano(plano, s):
            texto += "\n" + motor.describir_plano(plano, s)
        texto += self._texto_pagina(left, top, region, (left + px, top + py), s)
        esfuerzo = "alto" if tipo in cerebro.TIPOS_CALCULO else None
        salida, cortado = cerebro.llamar(preguntar, b64, mime, texto, "contestar", esfuerzo)
        t_ia = time.time() - t1
        if not salida and cortado:
            self._emitir("actividad", "La IA se quedó sin espacio. Prueba otra vez.", "error")
            return None
        datos = motor.interpretar(salida)
        plan = cerebro.planear(datos, cajas, campos, s, recorte, zoom, controles, self.ocr, plano)
        if not licencia.permite_plan(lic.plan, plan, plan.tipo or ub.tipo):
            self._emitir("actividad", licencia.MENSAJE_PRO, "info")
            return None
        log.info("EXCLUSIVE modelo=%s ubicar=%.1fs ia=%.1fs region=%s tipo=%s/%s complejo=%s cajas=%d "
                 "campos=%d controles=%d pasos=%d salida=%s", id_real, t_ubicar, t_ia, region, ub.tipo, plan.tipo,
                 complejo, len(cajas), len(campos), len(controles), len(plan.pasos), salida[:500])
        if self.config["guardar_capturas"]:
            cerebro.guardar_revision(os.path.join(rutas.carpeta_datos(), "revision"), img, region, cajas, campos,
                                     plan.pasos)
        self._cancelado()
        # Opcion multiple / abierta simple: el ejecutor NO vuelve a capturar la ventana del examen (la
        # imagen inicial y los controles reales bastan). En el respaldo complejo (menus, graficas, arrastrar)
        # si hace falta ver como queda el menu o la grafica, y ahi se permite la foto. En Mac los menus
        # van por la ruta corta pero conservan la foto de respaldo: si la accesibilidad no enumera las
        # opciones, la vista de siempre los puede abrir y leer (sin capturar nada si la AX si responde).
        if complejo or tipo in ("desplegable", "relacionar"):
            foto = lambda: self._foto(left, top, region)
            foto_todo = lambda: self._foto(left, top, (0, 0, img.width, img.height))
        else:
            foto = foto_todo = lambda: None
        ej = cerebro.Ejecutor(self.acciones, left, top, region, cancelar=self._cancelar_mio().is_set,
                              foto=foto, foto_todo=foto_todo, ocr=self.ocr, zoom=zoom)
        if plan.pasos:
            self._emitir("estado", "escribiendo")
            ej.correr(plan.pasos)
        log.info("EXCLUSIVE hecho=%s fallas=%s total=%.1fs", ej.hecho, [m for _, m in ej.fallas][:4], time.time() - t0)
        self._reportar_plan(plan, ej)
        return plan, ej

    @staticmethod
    def _complejo_exclusive(ub):
        """True si la pregunta no es de las simples de Canvas y toca el respaldo controlado (prompt general
        y plano, sobre la misma captura). Los menus desplegables y el matching de Canvas (Windows y Mac) van
        por la ruta corta: dentro de LockDown se eligen con la accesibilidad, sin capturas extra."""
        tipo = cerebro.tipo_canonico(ub.tipo)
        if bool(ub.respaldo):
            return True
        if tipo in TIPOS_SIMPLES_EXCLUSIVE:
            return False
        if tipo in ("desplegable", "relacionar"):
            try:
                return not entrada.menus_por_accesibilidad()
            except Exception:
                return True
        return True

    def _solo_encabezado_canvas(self, x, y):
        """EXCLUSIVE (Windows y Mac): True solo si se mantiene presionado en la franja gris del encabezado
        de una pregunta de Canvas dentro de Respondus LockDown Browser. Fuera de ahi no responde (ni cae al
        flujo general)."""
        return entrada.encabezado_pregunta_canvas(x, y)

    # ------------------------------------------------ sabor general: el flujo amplio de siempre
    def _contestar_general(self, img, left, top, px, py, zoom=1.0):
        """Las tres fases del flujo general. Devuelve (plan, ejecutor) o None."""
        preguntar, id_real = self._preguntador()
        t0 = time.time()
        # (Mac) que la app de enfrente prenda su accesibilidad web mientras la IA ubica la pregunta
        self._accesibilidad("preparar_accesibilidad", left + px, top + py)
        ub = cerebro.ubicar(img, px, py, preguntar, zoom)
        self._cancelado()
        if not ub.hay:
            log.info("ubicar: sin pregunta | %s", ub.salida[:200])
            oculta = motor.casi_negra(img) and bool(self._accesibilidad("examen_en_lockdown"))
            if oculta and plataforma.MAC:
                aviso = ("LockDown oculta la pantalla y no pude leerla. Da a NO LIMIT los permisos de "
                         "Accesibilidad y de Grabación de pantalla.")
            else:
                aviso = ("LockDown oculta la pantalla y no pude leerla. Abre NO LIMIT como administrador."
                         if oculta else "No vi ninguna pregunta ahí")
            self._emitir("actividad", aviso, "error" if oculta else "info")
            return None
        lic = licencia.estado(self.config)
        tipo_ub = cerebro.tipo_canonico(ub.tipo) or str(ub.tipo or "").strip().lower()
        if lic.plan == "basico" and tipo_ub in licencia.TIPOS_SOLO_PRO:
            log.info("plan basico: %s no incluido (antes de resolver)", ub.tipo)
            self._emitir("actividad", licencia.MENSAJE_PRO, "info")
            return None
        region = ub.region
        recorte = img.crop(region)
        cpx, cpy = px - region[0], py - region[1]
        # (los controles de la pagina van antes del OCR: si hay circulos/casillas que el OCR nativo
        # no alcanzo a leer, se apoya en Tesseract)
        controles = self._controles(left, top, region, (left + px, top + py))
        cajas, campos = cerebro.leer(recorte, cpx, cpy, zoom, self.ocr, controles)
        plano = cerebro.plano_de(recorte, cajas, zoom, self.ocr)
        t_ubicar = time.time() - t0
        self._cancelado()

        self._emitir("estado", "pensando")
        t1 = time.time()
        b64, mime, s, tam = cerebro.preparar_imagen(recorte, campos, puntero=(cpx, cpy), cajas=cajas, controles=controles)
        pista = f"Tipo probable: {ub.tipo or 'no se sabe'}. Se contesta con: {ub.controles or 'no se sabe'}.\n"
        exacta = cerebro.instruccion_de_tipo(ub.tipo)
        if exacta:
            pista += f"INSTRUCCION EXACTA PARA ESTE TIPO ({cerebro.tipo_canonico(ub.tipo)}): {exacta}\n"
        texto = "FASE: CONTESTAR\n" + pista + cerebro.texto_cajas(cajas, campos, s, tam, (cpx, cpy), controles)
        if motor.describir_plano(plano, s):
            texto += "\n" + motor.describir_plano(plano, s)
        texto += self._texto_pagina(left, top, region, (left + px, top + py), s)
        esfuerzo = "alto" if ub.tipo in cerebro.TIPOS_CALCULO else None
        salida, cortado = cerebro.llamar(preguntar, b64, mime, texto, "contestar", esfuerzo)
        t_ia = time.time() - t1
        if not salida and cortado:
            self._emitir("actividad", "La IA se quedó sin espacio. Prueba otra vez.", "error")
            return None
        datos = motor.interpretar(salida)
        if self._segunda_opinion(ub.tipo, datos):
            # preguntas de calcular: se resuelve otra vez desde cero y, si no da lo mismo, se desempata
            self._cancelado()
            t2 = time.time()
            datos, nota = cerebro.segunda_opinion(preguntar, b64, mime, texto, datos, esfuerzo)
            t_ia += time.time() - t2
            log.info("segunda opinion: %s (%.1fs)", nota, time.time() - t2)
            self._cancelado()
        plan = cerebro.planear(datos, cajas, campos, s, recorte, zoom, controles, self.ocr, plano)
        if not licencia.permite_plan(lic.plan, plan, plan.tipo or ub.tipo):
            # el plan Basico contesta lo esencial; lo demas es del Pro (ni se toca ni se dice la respuesta)
            log.info("plan basico: %s no incluido (pasos %s)", plan.tipo, [p["hacer"] for p in plan.pasos])
            self._emitir("actividad", licencia.MENSAJE_PRO, "info")
            return None
        log.info("modelo=%s ubicar=%.1fs ia=%.1fs region=%s tipo=%s/%s cajas=%d campos=%d controles=%d pasos=%d "
                 "rechazadas=%s cuentas=%s plano=%s salida=%s", id_real, t_ubicar, t_ia, region, ub.tipo, plan.tipo,
                 len(cajas), len(campos), len(controles), len(plan.pasos), [m for _, m in plan.rechazadas][:4],
                 plan.correcciones, plano.get("rango"), salida[:500])
        if self.config["guardar_capturas"]:
            cerebro.guardar_revision(os.path.join(rutas.carpeta_datos(), "revision"), img, region, cajas, campos,
                                     plan.pasos)
        self._cancelado()

        ej = cerebro.Ejecutor(self.acciones, left, top, region, cancelar=self._cancelar_mio().is_set,
                              foto=lambda: self._foto(left, top, region),
                              foto_todo=lambda: self._foto(left, top, (0, 0, img.width, img.height)),
                              ocr=self.ocr, zoom=zoom)
        if plan.pasos:
            self._emitir("estado", "escribiendo")
            ej.correr(plan.pasos)
            pendiente = cerebro.necesita_revision(plan, ej)
            for _ in range(2):
                if not pendiente:
                    break
                self._cancelado()
                self._emitir("estado", "revisando")
                foto = self._foto(left, top, region)
                if foto is None:
                    break
                correccion, sal = cerebro.revisar(foto, plan, preguntar, self.ocr, zoom,
                                                  self._controles(left, top, region, (left + px, top + py)))
                log.info("revisar: %s", sal[:300])
                if not correccion.pasos:
                    break
                self._emitir("estado", "escribiendo")
                ej.correr(correccion.pasos)
        log.info("hecho=%s fallas=%s total=%.1fs", ej.hecho, [m for _, m in ej.fallas][:4], time.time() - t0)
        self._reportar_plan(plan, ej)
        return plan, ej

    def _segunda_opinion(self, tipo_ubicar, datos):
        """Las de calcular (numericas, problemas, graficas) se comprueban con una segunda solucion."""
        if not self.config.get("comprobar", True) or licencia.estado(self.config).plan == "basico":
            return False
        tipos = {str(tipo_ubicar or "").strip().lower(), str(datos.get("tipo") or "").strip().lower()}
        if not tipos & set(cerebro.TIPOS_CALCULO):
            return False
        if str(datos.get("seguro") or "alto").strip().lower() == "bajo" or datos.get("no_se_puede"):
            return False
        return cerebro.hay_respuesta(datos)

    def _accesibilidad(self, nombre, *args):
        f = getattr(self.acciones, nombre, None)
        if not f:
            return None
        try:
            return f(*args)
        except Exception as e:
            log.info("accesibilidad %s: %s", nombre, e)
            return None

    def _controles(self, left, top, region, punto):
        """Controles de la pagina dentro de la pregunta, en pixeles de la region (en Windows: ninguno)."""
        x0, y0 = left + region[0], top + region[1]
        w, h = region[2] - region[0], region[3] - region[1]
        lista = self._accesibilidad("controles_en", x0, y0, w, h, punto) or []
        out = []
        for c in lista:
            if not isinstance(c, dict):
                continue
            caja0 = c.get("caja")
            if caja0 is None and sabor.es_exclusive() and (plataforma.MAC or plataforma.WINDOWS):
                m = c.get("marco")
                if m is not None:
                    x, y, ww, hh = m
                    caja0 = (x, y, x + ww, y + hh)
            if caja0 is None:
                continue
            try:
                a, b, cc, d = caja0
            except (TypeError, ValueError):
                continue
            caja = (max(0.0, a - x0), max(0.0, b - y0), min(float(w), cc - x0), min(float(h), d - y0))
            if caja[2] - caja[0] < 3 or caja[3] - caja[1] < 3:
                continue
            c = dict(c)
            c["caja"] = caja
            out.append(c)
        return out[:60]

    def _texto_pagina(self, left, top, region, punto, s):
        """Se le da a la IA el texto real de la pagina, con coordenadas en pixeles de la imagen (ya
        escaladas por 's'), para que no dependa solo de los pixeles. Hace falta dentro de LockDown
        Browser: en Windows la captura sale negra y en Mac se lee por accesibilidad."""
        f = getattr(self.acciones, "texto_pagina", None)
        if not f:
            return ""
        try:
            x0, y0 = left + region[0], top + region[1]
            w, h = region[2] - region[0], region[3] - region[1]
            lineas = f(x0, y0, w, h, punto) or []
        except Exception as e:
            log.info("texto de la pagina: %s", e)
            return ""
        if not lineas:
            return ""
        filas = ["", "TEXTO REAL DE LA PANTALLA (lo que la pagina dice de si misma). "
                     "Coordenadas en pixeles de la imagen:"]
        for linea in lineas[:160]:
            a, b, c, d = linea["caja"]
            x = ((a + c) / 2 - x0) * s
            y = ((b + d) / 2 - y0) * s
            filas.append(f"({int(x)},{int(y)}) {linea['texto']}")
        return "\n".join(filas)

    def _reportar_plan(self, plan, ej):
        h = ej.hecho
        total = sum(h.values())
        respuesta = _corto(plan.respuesta, 70)
        if total == 0:
            if plan.no_se_puede:
                extra = f" Respuesta: {respuesta}" if respuesta else ""
                self._emitir("actividad", f"No pude con esta: {_corto(plan.no_se_puede, 50)}.{extra}", "info")
            elif plan.tipo == "ninguna":
                self._emitir("actividad", "No vi ninguna pregunta ahí", "info")
            elif ej.no_escritos:
                self._emitir("actividad", f"No encontré dónde escribir. Respuesta: {respuesta or _corto(ej.no_escritos[0], 60)}",
                             "info")
            elif respuesta:
                self._emitir("actividad", f"No la marqué para no picar algo mal. Respuesta: {respuesta}", "info")
            else:
                self._emitir("actividad", "No supe cómo contestarla", "info")
            return
        partes = []
        if h["clic"]:
            nombre = respuesta if h["clic"] == 1 and respuesta else ""
            partes.append(f"Marcó: {nombre}" if nombre else ("Marcó 1 opción" if h["clic"] == 1 else f"Marcó {h['clic']}"))
        if h["escribir"]:
            partes.append(f"Escribió: {_corto(ej.escritos[0], 50)}" if h["escribir"] == 1 else f"Escribió {h['escribir']}")
        if h["elegir"]:
            partes.append(f"Eligió {h['elegir']} en menús")
        if h["arrastrar"]:
            partes.append(f"Acomodó {h['arrastrar']}")
        if h["ordenar"]:
            partes.append("Ordenó la lista")
        tipo = "info" if ej.fallas else "ok"
        texto = " · ".join(partes)
        if ej.fallas:
            texto += " · revisa, algo no quedó"
        self._emitir("actividad", texto, tipo)

    def analizar(self, img, px, py, zoom=1.0):
        """Lee la captura y pregunta a la IA. Devuelve motor.Resultado (lanza ErrorIA si falla)."""
        m, id_real = self.modelo()
        clave = self._clave(m)
        preciso = bool(self.config["modo_preciso"])

        def preguntar(b64, mime, texto):
            return self.cliente.preguntar(m.proveedor, id_real, clave, motor.SISTEMA, b64, mime, texto, preciso)

        res = motor.procesar(img, px, py, preguntar, zoom, self.ocr,
                             avisar=lambda e: self._emitir("estado", e))
        log.info("modelo=%s lectura=%.1fs ia=%.1fs cajas=%d campos=%d salida=%s",
                 id_real, res.t_lectura, res.t_ia, len(res.cajas), len(res.campos), res.salida[:400])
        if self.config["guardar_capturas"]:
            motor.guardar_revision(os.path.join(rutas.carpeta_datos(), "revision"),
                                   img, res.cajas, res.campos, px, py, res.pasos)
        if not res.salida and res.cortado:
            self._emitir("actividad", "La IA se quedó sin espacio. Prueba otra vez.", "error")
            return None
        return res

    def _reportar(self, res, hecho, n):
        if hecho == "clic":
            textos = [p["punto"][2] for p in res.pasos if p["punto"]]
            if n == 1:
                nombre = res.datos.get("respuesta") if isinstance(res.datos.get("respuesta"), str) else ""
                self._emitir("actividad", f"Marcó: {_corto(nombre or (textos[0] if textos else 'la opción'))}", "ok")
            else:
                self._emitir("actividad", f"Marcó {n} opciones", "ok")
        elif hecho == "escrita":
            if n == 1:
                texto = next(p["texto"] for p in res.pasos if p["punto"])
                self._emitir("actividad", f"Escribió: {_corto(texto)}", "ok")
            else:
                self._emitir("actividad", f"Escribió {n} respuestas", "ok")
        elif hecho == "solo_mostrar":
            texto = " | ".join(p["texto"] for p in res.pasos)
            self._emitir("actividad", f"No vi dónde escribir. Respuesta: {_corto(texto, 80)}", "info")
        else:
            if res.tipo == "ninguna":
                self._emitir("actividad", "No vi ninguna pregunta ahí", "info")
            else:
                self._emitir("actividad", "No supe dónde dar clic", "info")


def hora():
    return datetime.now().strftime("%H:%M")


__all__ = ["Bot", "configurar_registro", "hora", "PROVEEDORES"]
