"""Mouse y teclado de Windows: clics, escribir texto y leer teclas."""

import ctypes
import os
import sys
import time


def _user32():
    try:
        return ctypes.windll.user32
    except Exception:
        return None


U32 = _user32()


class _POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


class _KEYBDINPUT(ctypes.Structure):
    _fields_ = [("wVk", ctypes.c_uint16), ("wScan", ctypes.c_uint16), ("dwFlags", ctypes.c_uint32),
                ("time", ctypes.c_uint32), ("dwExtraInfo", ctypes.c_size_t)]


class _MOUSEINPUT(ctypes.Structure):
    _fields_ = [("dx", ctypes.c_int32), ("dy", ctypes.c_int32), ("mouseData", ctypes.c_uint32),
                ("dwFlags", ctypes.c_uint32), ("time", ctypes.c_uint32), ("dwExtraInfo", ctypes.c_size_t)]


class _UNION_INPUT(ctypes.Union):
    _fields_ = [("ki", _KEYBDINPUT), ("mi", _MOUSEINPUT)]


class _INPUT(ctypes.Structure):
    _fields_ = [("type", ctypes.c_uint32), ("u", _UNION_INPUT)]


if U32 is not None:
    U32.GetAsyncKeyState.restype = ctypes.c_short
    U32.GetAsyncKeyState.argtypes = [ctypes.c_int]
    U32.WindowFromPoint.argtypes = [_POINT]
    U32.WindowFromPoint.restype = ctypes.c_void_p
    U32.GetAncestor.argtypes = [ctypes.c_void_p, ctypes.c_uint]
    U32.GetAncestor.restype = ctypes.c_void_p
    U32.GetForegroundWindow.restype = ctypes.c_void_p
    U32.SendInput.argtypes = [ctypes.c_uint, ctypes.c_void_p, ctypes.c_int]

VK_LBUTTON, VK_RBUTTON, VK_CONTROL, VK_ESCAPE = 0x01, 0x02, 0x11, 0x1B
VK_ATAJO = VK_CONTROL      # la tecla que va con el clic (en Mac es Option)
_TECLA_ARRIBA = 0x0002
_UNICODE = 0x0004


class Cancelado(Exception):
    pass


_propia_esc = 0.0              # cuando NO LIMIT mismo mando Escape (no cuenta como si lo presionaran)
PROPIA_SEG = 0.4               # ... y por cuanto tiempo no se confunde con un Esc de la persona


def tecla_abajo(vk):
    if U32 is None:
        return False
    if vk == VK_ESCAPE and time.time() - _propia_esc < PROPIA_SEG:
        return False
    try:
        return bool(U32.GetAsyncKeyState(vk) & 0x8000)
    except Exception:
        return False


def boton_izquierdo():
    """El boton 'principal' fisico (respeta si el mouse esta configurado para zurdos)."""
    try:
        return VK_RBUTTON if U32.GetSystemMetrics(23) else VK_LBUTTON
    except Exception:
        return VK_LBUTTON


def posicion_mouse():
    p = _POINT()
    U32.GetCursorPos(ctypes.byref(p))
    return p.x, p.y


def ventana_al_frente():
    try:
        return U32.GetForegroundWindow()
    except Exception:
        return None


def proceso_al_frente():
    """Nombre del .exe de la ventana al frente, en minusculas ('' si no se sabe). Sirve para reconocer
    examenes que corren en Respondus LockDown Browser: ahi no se pueden mandar clics (corre como
    administrador y Windows se los bloquea a las apps normales) y la respuesta solo se muestra."""
    try:
        h = U32.GetForegroundWindow()
        if not h:
            return ""
        pid = ctypes.c_ulong()
        U32.GetWindowThreadProcessId(ctypes.c_void_p(h), ctypes.byref(pid))
        k32 = ctypes.windll.kernel32
        k32.OpenProcess.restype = ctypes.c_void_p
        ph = k32.OpenProcess(0x1000, False, pid)             # PROCESS_QUERY_LIMITED_INFORMATION
        if not ph:
            return ""
        try:
            buf = ctypes.create_unicode_buffer(512)
            tam = ctypes.c_ulong(512)
            if k32.QueryFullProcessImageNameW(ctypes.c_void_p(ph), 0, buf, ctypes.byref(tam)):
                return buf.value.rsplit("\\", 1)[-1].rsplit("/", 1)[-1].lower()
        finally:
            k32.CloseHandle(ctypes.c_void_p(ph))
    except Exception:
        pass
    return ""


def examen_en_lockdown():
    """True si al frente esta el Respondus LockDown Browser (o su version de la escuela)."""
    nombre = proceso_al_frente()
    if "lockdown" in nombre:
        return True
    if "respondus" in nombre and sys.platform == "win32":
        try:
            from . import sabor
            return sabor.es_exclusive()
        except Exception:
            return False
    return False


def es_administrador():
    """True si NO LIMIT corre como administrador. LockDown Browser corre asi: para poder contestarle
    dentro de el, NO LIMIT tambien tiene que correr como administrador (si no, Windows le bloquea
    los clics hacia ventanas de administrador)."""
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def relanzar_como_administrador(args=()):
    """Abre otra copia de NO LIMIT como administrador (sale la pantalla de Windows: '¿Quiere permitir que
    esta aplicacion de un editor desconocido haga cambios en el dispositivo?'). True si el usuario acepto."""
    try:
        exe = sys.executable
        if not getattr(sys, "frozen", False):        # en desarrollo: python app\clw_gang.py ...
            args = (os.path.abspath(sys.argv[0]),) + tuple(args)
        params = " ".join(str(a) for a in args)
        return int(ctypes.windll.shell32.ShellExecuteW(None, "runas", exe, params, None, 1)) > 32
    except Exception:
        return False


def ventana_raiz_en(x, y):
    try:
        h = U32.WindowFromPoint(_POINT(int(x), int(y)))
        return U32.GetAncestor(h, 2) if h else None   # GA_ROOT
    except Exception:
        return None


class _RECT(ctypes.Structure):
    _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long), ("right", ctypes.c_long), ("bottom", ctypes.c_long)]


def rect_ventana(hwnd):
    """(x0, y0, x1, y1) de una ventana visible, o None si esta oculta o minimizada."""
    try:
        h = ctypes.c_void_p(hwnd)
        if not U32.IsWindowVisible(h) or U32.IsIconic(h):
            return None
        r = _RECT()
        try:
            if ctypes.windll.dwmapi.DwmGetWindowAttribute(h, 9, ctypes.byref(r), ctypes.sizeof(r)) == 0:
                return r.left, r.top, r.right, r.bottom
        except Exception:
            pass
        if U32.GetWindowRect(h, ctypes.byref(r)):
            return r.left, r.top, r.right, r.bottom
    except Exception:
        pass
    return None


class _MONITORINFO(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_ulong), ("rcMonitor", _RECT), ("rcWork", _RECT), ("dwFlags", ctypes.c_ulong)]


# ventanas de navegador: aunque esten en pantalla completa (F11) si se contestan
_NAVEGADORES = ("Chrome_WidgetWin_1", "MozillaWindowClass", "ApplicationFrameWindow", "OperaWindowClass")
_ESCRITORIO = ("Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd")


def clase_ventana(hwnd):
    buf = ctypes.create_unicode_buffer(256)
    try:
        U32.GetClassNameW(ctypes.c_void_p(hwnd), buf, 256)
    except Exception:
        return ""
    return buf.value


def juego_en_pantalla_completa():
    """True si al frente hay una app en pantalla completa que no es navegador (casi siempre un juego).
    El LockDown Browser no cuenta: es el examen, no un juego (y su ventana no tiene clase de navegador)."""
    try:
        if examen_en_lockdown():
            return False
        h = U32.GetForegroundWindow()
        if not h:
            return False
        clase = clase_ventana(h)
        if clase in _ESCRITORIO or clase in _NAVEGADORES:
            return False
        U32.GetWindowLongW.restype = ctypes.c_long
        estilo = U32.GetWindowLongW(ctypes.c_void_p(h), -16) & 0xFFFFFFFF   # GWL_STYLE
        if estilo & 0x00C00000 == 0x00C00000:   # tiene barra de titulo: es una ventana maximizada, no un juego
            return False
        r = _RECT()
        if not U32.GetWindowRect(ctypes.c_void_p(h), ctypes.byref(r)):
            return False
        U32.MonitorFromWindow.restype = ctypes.c_void_p
        mon = U32.MonitorFromWindow(ctypes.c_void_p(h), 2)
        mi = _MONITORINFO()
        mi.cbSize = ctypes.sizeof(_MONITORINFO)
        if not U32.GetMonitorInfoW(ctypes.c_void_p(mon), ctypes.byref(mi)):
            return False
        m = mi.rcMonitor
        return r.left <= m.left and r.top <= m.top and r.right >= m.right and r.bottom >= m.bottom
    except Exception:
        return False


def bajar_prioridad_hilo():
    """El hilo actual corre con prioridad baja (para no robarle fuerza a un juego)."""
    try:
        k32 = ctypes.windll.kernel32
        k32.GetCurrentThread.restype = ctypes.c_void_p
        k32.SetThreadPriority(ctypes.c_void_p(k32.GetCurrentThread()), -1)   # BELOW_NORMAL
    except Exception:
        pass


def clic(x, y, lento=False):
    """Clic izquierdo. lento: primero se pone encima, espera y deja el boton abajo un poquito mas (paginas que
    necesitan ver el mouse llegar antes del clic, como algunos editores de matematicas)."""
    U32.SetCursorPos(int(round(x)), int(round(y)))
    _mover_abs(x, y)
    time.sleep(0.14 if lento else 0.05)
    U32.mouse_event(0x0002, 0, 0, 0, 0)  # izquierdo abajo
    time.sleep(0.09 if lento else 0.03)
    U32.mouse_event(0x0004, 0, 0, 0, 0)  # izquierdo arriba


# teclas especiales que se pueden mandar (editores de ecuaciones, menus)
TECLAS = {"derecha": 0x27, "izquierda": 0x25, "arriba": 0x26, "abajo": 0x28, "retroceso": 0x08, "escape": 0x1B,
          "enter": 0x0D}
_EXTENDIDA = 0x0001
_FLECHAS = (0x25, 0x26, 0x27, 0x28)


def tecla(nombre, veces=1):
    """Presiona una tecla especial (derecha, izquierda, arriba, abajo, retroceso, escape, enter)."""
    global _propia_esc
    vk = TECLAS[nombre]
    ext = _EXTENDIDA if vk in _FLECHAS else 0
    for _ in range(max(1, int(veces))):
        _enviar([(vk, 0, ext), (vk, 0, ext | _TECLA_ARRIBA)])
        if vk == VK_ESCAPE:
            _propia_esc = time.time()   # (para cerrar un menu sin que parezca que cancelaron)
        time.sleep(0.03)


def _virtual():
    try:
        x, y = U32.GetSystemMetrics(76), U32.GetSystemMetrics(77)
        w, h = U32.GetSystemMetrics(78), U32.GetSystemMetrics(79)
        if w > 0 and h > 0:
            return x, y, w, h
    except Exception:
        pass
    return 0, 0, 1920, 1080


def _mover_abs(x, y):
    """Mueve el mouse con un evento de 'movimiento' de verdad (las paginas web lo necesitan para arrastrar)."""
    vx, vy, vw, vh = _virtual()
    dx = int(round((x - vx) * 65535 / max(1, vw - 1)))
    dy = int(round((y - vy) * 65535 / max(1, vh - 1)))
    ev = (_INPUT * 1)()
    ev[0].type = 0
    ev[0].u.mi = _MOUSEINPUT(dx, dy, 0, 0x0001 | 0x8000 | 0x4000, 0, 0)   # MOVE | ABSOLUTE | VIRTUALDESK
    U32.SendInput(1, ev, ctypes.sizeof(_INPUT))


def mover(x, y):
    """Solo pone el mouse encima (sin clic)."""
    U32.SetCursorPos(int(round(x)), int(round(y)))
    _mover_abs(x, y)


def arrastrar(x0, y0, x1, y1, pasos=24, cancelar=None, lento=False):
    """Presiona en (x0, y0), se mueve poco a poco y suelta en (x1, y1). lento: se detiene un rato al presionar y
    antes de soltar (hay listas y quizzes que piden "mantener presionado" para empezar a arrastrar)."""
    x0, y0, x1, y1 = (int(round(v)) for v in (x0, y0, x1, y1))
    U32.SetCursorPos(x0, y0)
    _mover_abs(x0, y0)
    time.sleep(0.25 if lento else 0.08)
    U32.mouse_event(0x0002, 0, 0, 0, 0)          # izquierdo abajo
    time.sleep(0.45 if lento else 0.15)
    try:
        for dx in (3, 6, 9):                        # primero poquito: asi la pagina sabe que empieza a arrastrar
            _mover_abs(x0 + dx, y0 + dx // 3)
            time.sleep(0.06 if lento else 0.03)
        for i in range(1, pasos + 1):
            if cancelar and cancelar():
                break
            t = i / pasos
            t = t * t * (3 - 2 * t)                 # arranca y frena suave
            _mover_abs(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
            time.sleep(0.025 if lento else 0.016)
        _mover_abs(x1, y1)
        time.sleep(0.3 if lento else 0.12)
        _mover_abs(x1 + 1, y1)
        time.sleep(0.06)
        _mover_abs(x1, y1)
        time.sleep(0.25 if lento else 0.1)
    finally:
        U32.mouse_event(0x0004, 0, 0, 0, 0)       # izquierdo arriba


def eventos_texto(texto):
    """Cada letra como caracter Unicode: acentos, ñ, ¿ y √ salen bien con cualquier teclado."""
    eventos = []
    datos = texto.encode("utf-16-le")
    for i in range(0, len(datos), 2):
        unidad = datos[i] | (datos[i + 1] << 8)
        eventos.append((0, unidad, _UNICODE))
        eventos.append((0, unidad, _UNICODE | _TECLA_ARRIBA))
    return eventos


def _enviar(eventos):
    arreglo = (_INPUT * len(eventos))()
    for i, (vk, scan, flags) in enumerate(eventos):
        arreglo[i].type = 1
        arreglo[i].u.ki = _KEYBDINPUT(vk, scan, flags, 0, 0)
    return U32.SendInput(len(eventos), arreglo, ctypes.sizeof(_INPUT))


def seleccionar_todo():
    _enviar([(VK_CONTROL, 0, 0), (0x41, 0, 0), (0x41, 0, _TECLA_ARRIBA), (VK_CONTROL, 0, _TECLA_ARRIBA)])


def deshacer():
    """Ctrl + Z: quita lo que se acaba de escribir (cuando cayo en la casilla equivocada)."""
    _enviar([(VK_CONTROL, 0, 0), (0x5A, 0, 0), (0x5A, 0, _TECLA_ARRIBA), (VK_CONTROL, 0, _TECLA_ARRIBA)])


def soltar_ctrl_si_hace_falta():
    """Si quedo Ctrl 'pegado' en el estado del sistema, lo suelta."""
    if tecla_abajo(VK_CONTROL):
        _enviar([(VK_CONTROL, 0, _TECLA_ARRIBA)])


def escribir(texto, cancelar=None):
    """Teclea el texto letra por letra, con calma (las paginas pesadas, los editores de matematicas y los juegos se
    comen letras si llegan de golpe). Los textos largos (ensayos) van un poco mas rapido.
    Si 'cancelar()' devuelve True (o se presiona Esc) se detiene."""
    eventos = eventos_texto(texto)
    largo = len(eventos) > 240
    paso = 4 if largo else 2                         # (cada letra son 2 eventos: abajo y arriba)
    enviados = 0
    for i in range(0, len(eventos), paso):
        if (cancelar and cancelar()) or tecla_abajo(VK_ESCAPE):
            raise Cancelado()
        enviados += _enviar(eventos[i:i + paso])
        time.sleep(0.008 if largo else 0.018)
    return enviados == len(eventos)


def escribir_en(x, y, texto):
    """Escribe en el campo de ese punto con la accesibilidad (sin teclas). Sirve dentro de LockDown Browser,
    donde SendInput mueve el puntero pero las teclas no siempre llegan a la pagina. True si quedo escrito."""
    try:
        from . import uia
        return uia.escribir_en(x, y, texto)
    except Exception:
        return False


def tam_input():
    return ctypes.sizeof(_INPUT)


__all__ = ["Cancelado", "tecla_abajo", "boton_izquierdo", "posicion_mouse", "ventana_raiz_en", "clic", "tecla",
           "arrastrar", "mover", "TECLAS", "deshacer", "foco_caja",
           "eventos_texto", "seleccionar_todo", "escribir", "escribir_en", "soltar_ctrl_si_hace_falta",
           "juego_en_pantalla_completa",
           "bajar_prioridad_hilo", "rect_ventana", "clase_ventana", "ventana_al_frente",
           "valor_en", "opciones_en", "menus_por_accesibilidad"]

# ---------------------------------------------------------------- accesibilidad (UI Automation: ver uia.py)

def preparar_accesibilidad(x, y):
    """Chrome y Edge prenden su accesibilidad cuando alguien les pregunta: se hace al empezar cada pregunta."""
    try:
        from . import uia
        return uia.preparar(x, y)
    except Exception:
        return False


def foco_caja():
    """Donde esta el cursor del teclado: {'editable': True/False/None, 'caja': (x0, y0, x1, y1)} o None."""
    try:
        from . import uia
        return uia.foco()
    except Exception:
        return None


def foco_editable():
    """True si el cursor del teclado esta en un campo para escribir; False si seguro que no; None si no se sabe."""
    f = foco_caja()
    return None if f is None else f.get("editable")


def controles_en(left, top, w, h, punto=None):
    """Controles reales de la pagina (campo, casilla, circulo, menu, boton). En Windows solo se consultan
    dentro de LockDown Browser, donde la captura de pantalla sale negra y hacen falta mas que nunca."""
    try:
        if not examen_en_lockdown():
            return []
        from . import uia
        return uia.controles_en(ventana_al_frente(), left, top, w, h, punto)
    except Exception:
        return []


def texto_pagina(left, top, w, h, punto=None):
    """El texto real de la pagina, con su posicion (LockDown Browser no sale en las capturas)."""
    try:
        if not examen_en_lockdown():
            return []
        from . import uia
        return uia.texto_en(ventana_al_frente(), left, top, w, h, punto)
    except Exception:
        return []


def encabezado_pregunta_canvas(x, y):
    """True si (x, y) esta en la franja gris del encabezado de una pregunta de Canvas LMS ('Question N ...
    N pts' / 'Pregunta N') DENTRO de Respondus LockDown Browser. Fuera de Respondus o de Canvas es False."""
    try:
        if not examen_en_lockdown():
            return False
        from . import uia
        hwnd = ventana_al_frente() or ventana_raiz_en(x, y)
        return uia.encabezado_pregunta_canvas(hwnd, x, y)
    except Exception:
        return False


def que_hay_en(x, y):
    """Que hay en ese punto: {'rol', 'campo': True/False/None, 'enlace': bool, 'caja'} o None si no se sabe."""
    try:
        from . import uia
        return uia.que_hay_en(x, y)
    except Exception:
        return None


def valor_en(x, y):
    """Lo que muestra el menu o campo que esta en ese punto (el valor real de la pagina), o None."""
    try:
        from . import uia
        return uia.valor_en(x, y)
    except Exception:
        return None


def opciones_en(x, y):
    """Opciones del menu desplegable que esta en ese punto: [{'texto', 'caja'}]."""
    try:
        from . import uia
        return uia.opciones_en(x, y) or []
    except Exception:
        return []


def menus_por_accesibilidad():
    """Dentro de LockDown Browser los menus se eligen por accesibilidad (la pantalla sale negra)."""
    try:
        return bool(examen_en_lockdown())
    except Exception:
        return False


class _CURSORINFO(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_uint32), ("flags", ctypes.c_uint32), ("hCursor", ctypes.c_void_p),
                ("ptScreenPos", _POINT)]


_IDC = {32513: "texto", 32649: "mano", 32512: "flecha"}      # IDC_IBEAM, IDC_HAND, IDC_ARROW
_cursores = {}


def forma_cursor():
    """El cursor que se ve ahorita: 'texto' (la I de escribir: hay un campo o texto), 'mano', 'flecha', 'otra',
    o None si no se puede saber. Los navegadores usan los cursores del sistema, asi que se comparan directo."""
    if U32 is None:
        return None
    try:
        if not _cursores:
            U32.LoadCursorW.restype = ctypes.c_void_p
            U32.LoadCursorW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
            for idc, nombre in _IDC.items():
                h = U32.LoadCursorW(None, ctypes.c_void_p(idc))
                if h:
                    _cursores[h] = nombre
        ci = _CURSORINFO()
        ci.cbSize = ctypes.sizeof(_CURSORINFO)
        if not U32.GetCursorInfo(ctypes.byref(ci)) or not ci.hCursor:
            return None
        return _cursores.get(ci.hCursor, "otra")
    except Exception:
        return None


if sys.platform == "darwin":             # Mac: mismos nombres, hechos con Quartz
    from .mac.entrada import *  # noqa: F401,F403,E402
