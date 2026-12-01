"""Ventana de respuesta que LockDown Browser ignora (Windows).

LockDown Browser 2.1.6 enumera las ventanas y "levanta" las que no conoce. Su lista de ventanas
permitidas trae la de Texthelp Read&Write: clase ``TransparentOCROverlay`` y titulo ``Read&Write``.
Aqui se crea una ventana de esa misma clase, sin foco, sin barra, sin salir en capturas y sin
aparecer en Alt+Tab, para que LockDown la trate como la herramienta de accesibilidad y no la voltee
ni la reporte.

No usa Tk ni un proceso aparte: es una ventana Win32 en el mismo hilo de la app. Si algo falla,
``Overlay()`` queda no disponible y la ventana normal (o la voz) sigue funcionando.
"""

import ctypes
import sys
from ctypes import wintypes

CLASE = "TransparentOCROverlay"   # clase que LockDown Browser tiene en su lista de permitidas
TITULO = "Read&Write"             # titulo que tambien reconoce (Texthelp Read&Write)

WINDOWS = sys.platform == "win32"

if WINDOWS:
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
else:                              # (Mac y Linux: la app usa su ventana normal)
    user32 = gdi32 = kernel32 = None

PAD = 12
ANCHO_MAX = 320
ALTO_MIN = 38
WM_PAINT, WM_ERASEBKGND, WM_NCHITTEST, WM_MOUSEACTIVATE, WM_TIMER, WM_DESTROY = 15, 20, 132, 33, 275, 2
WM_APP = 0x8000
CS_HREDRAW, CS_VREDRAW = 0x0002, 0x0001
WS_POPUP = 0x80000000
WS_EX_TOPMOST, WS_EX_TOOLWINDOW, WS_EX_NOACTIVATE = 0x00000008, 0x00000080, 0x08000000
WS_EX_TRANSPARENT, WS_EX_LAYERED = 0x00000020, 0x00080000
SW_HIDE, SW_SHOWNOACTIVATE = 0, 4
HWND_TOPMOST = -1
SWP_NOMOVE, SWP_NOSIZE, SWP_NOACTIVATE, SWP_SHOWWINDOW = 0x0002, 0x0001, 0x0010, 0x0040
SPI_GETWORKAREA = 0x0030
LWA_ALPHA = 0x0002
GWL_EXSTYLE = -20
GWLP_WNDPROC = -4
DT_LEFT, DT_WORDBREAK, DT_NOPREFIX, DT_CALCRECT = 0x0000, 0x0010, 0x0800, 0x0400
TRANSPARENT, DEFAULT_CHARSET = 1, 1
OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY = 0, 0, 5
DEFAULT_PITCH, FF_DONTCARE, FW_NORMAL = 0, 0, 400
COLOR_FONDO, COLOR_TEXTO, COLOR_BORDE = 0x000A0A0A, 0x00FFFFFF, 0x00303030   # COLORREF (BGR)


class _RECT(ctypes.Structure):
    _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long),
                ("right", ctypes.c_long), ("bottom", ctypes.c_long)]


class _PAINTSTRUCT(ctypes.Structure):
    _fields_ = [("hdc", wintypes.HDC), ("fErase", wintypes.BOOL), ("rcPaint", _RECT),
                ("fRestore", wintypes.BOOL), ("fIncUpdate", wintypes.BOOL),
                ("rgbReserved", ctypes.c_byte * 32)]


if WINDOWS:
    LRESULT = ctypes.c_ssize_t
    WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, ctypes.c_uint, wintypes.WPARAM, wintypes.LPARAM)

    class _WNDCLASSEXW(ctypes.Structure):
        _fields_ = [("cbSize", ctypes.c_uint), ("style", ctypes.c_uint), ("lpfnWndProc", WNDPROC),
                    ("cbClsExtra", ctypes.c_int), ("cbWndExtra", ctypes.c_int),
                    ("hInstance", wintypes.HINSTANCE), ("hIcon", wintypes.HICON),
                    ("hCursor", wintypes.HANDLE), ("hbrBackground", wintypes.HBRUSH),
                    ("lpszMenuName", wintypes.LPCWSTR), ("lpszClassName", wintypes.LPCWSTR),
                    ("hIconSm", wintypes.HICON)]


# ---------------------------------------------------------------- estado (una sola ventana)
_texto = ""
_fuente = None
_pincel_fondo = None
_pincel_borde = None
_hwnd = None
_proc = None
_nuestra_clase = False       # True si RegisterClassExW creo la clase (no si ya existia)


def _firma():
    """Declara los tipos de las funciones que se usan (en Windows de 64 bits los punteros se cortan si no)."""
    u, g, k = user32, gdi32, kernel32
    u.RegisterClassExW.argtypes = [ctypes.POINTER(_WNDCLASSEXW)]
    u.RegisterClassExW.restype = ctypes.c_ushort
    u.CreateWindowExW.restype = wintypes.HWND
    u.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
                                   ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                   wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID]
    u.DefWindowProcW.restype = LRESULT
    u.DefWindowProcW.argtypes = [wintypes.HWND, ctypes.c_uint, wintypes.WPARAM, wintypes.LPARAM]
    u.SetWindowLongPtrW.restype = ctypes.c_void_p
    u.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_void_p]
    u.GetWindowLongPtrW.restype = ctypes.c_void_p
    u.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
    u.LoadCursorW.restype = wintypes.HANDLE
    u.LoadCursorW.argtypes = [wintypes.HINSTANCE, ctypes.c_void_p]
    u.GetDC.restype = wintypes.HDC
    u.GetDC.argtypes = [wintypes.HWND]
    u.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
    u.BeginPaint.restype = wintypes.HDC
    u.BeginPaint.argtypes = [wintypes.HWND, ctypes.POINTER(_PAINTSTRUCT)]
    u.EndPaint.argtypes = [wintypes.HWND, ctypes.POINTER(_PAINTSTRUCT)]
    u.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(_RECT)]
    u.FillRect.argtypes = [wintypes.HDC, ctypes.POINTER(_RECT), wintypes.HBRUSH]
    u.DrawTextW.restype = ctypes.c_int
    u.DrawTextW.argtypes = [wintypes.HDC, wintypes.LPCWSTR, ctypes.c_int, ctypes.POINTER(_RECT), ctypes.c_uint]
    u.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int,
                               ctypes.c_int, ctypes.c_int, ctypes.c_uint]
    u.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    u.InvalidateRect.argtypes = [wintypes.HWND, ctypes.POINTER(_RECT), wintypes.BOOL]
    u.UpdateWindow.argtypes = [wintypes.HWND]
    u.SetTimer.argtypes = [wintypes.HWND, ctypes.c_size_t, ctypes.c_uint, ctypes.c_void_p]
    u.KillTimer.argtypes = [wintypes.HWND, ctypes.c_size_t]
    u.SetLayeredWindowAttributes.argtypes = [wintypes.HWND, wintypes.COLORREF, ctypes.c_ubyte, wintypes.DWORD]
    u.SetWindowDisplayAffinity.argtypes = [wintypes.HWND, wintypes.DWORD]
    u.SystemParametersInfoW.argtypes = [wintypes.UINT, wintypes.UINT, ctypes.c_void_p, wintypes.UINT]
    u.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    u.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(_RECT)]
    u.IsWindowVisible.argtypes = [wintypes.HWND]
    u.DestroyWindow.argtypes = [wintypes.HWND]
    g.CreateFontW.restype = wintypes.HANDLE
    g.CreateFontW.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                               wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD,
                               wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD,
                               wintypes.LPCWSTR]
    g.CreateSolidBrush.restype = wintypes.HBRUSH
    g.CreateSolidBrush.argtypes = [wintypes.COLORREF]
    g.SelectObject.restype = wintypes.HANDLE
    g.SelectObject.argtypes = [wintypes.HDC, wintypes.HANDLE]
    g.DeleteObject.argtypes = [wintypes.HANDLE]
    g.SetBkMode.argtypes = [wintypes.HDC, ctypes.c_int]
    g.SetTextColor.argtypes = [wintypes.HDC, wintypes.COLORREF]
    k.GetModuleHandleW.restype = wintypes.HMODULE
    k.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]


def _pintar(hwnd):
    ps = _PAINTSTRUCT()
    hdc = user32.BeginPaint(hwnd, ctypes.byref(ps))
    try:
        rc = _RECT()
        user32.GetClientRect(hwnd, ctypes.byref(rc))
        user32.FillRect(hdc, ctypes.byref(rc), _pincel_fondo)
        # borde de 1 px (un rectangulo hueco)
        borde = _RECT(0, 0, rc.right, rc.bottom)
        user32.FillRect(hdc, ctypes.byref(borde), _pincel_borde)
        dentro = _RECT(1, 1, rc.right - 1, rc.bottom - 1)
        user32.FillRect(hdc, ctypes.byref(dentro), _pincel_fondo)
        if _texto and _fuente:
            viejo = gdi32.SelectObject(hdc, _fuente)
            gdi32.SetBkMode(hdc, TRANSPARENT)
            gdi32.SetTextColor(hdc, COLOR_TEXTO)
            area = _RECT(PAD, PAD, rc.right - PAD, rc.bottom - PAD)
            user32.DrawTextW(hdc, _texto, -1, ctypes.byref(area), DT_LEFT | DT_WORDBREAK | DT_NOPREFIX)
            gdi32.SelectObject(hdc, viejo)
    finally:
        user32.EndPaint(hwnd, ctypes.byref(ps))


if WINDOWS:
    @WNDPROC
    def _wndproc(hwnd, msg, wparam, lparam):
        try:
            if msg == WM_PAINT:
                _pintar(hwnd)
                return 0
            if msg == WM_ERASEBKGND:
                return 1
            if msg == WM_NCHITTEST:
                return -1                 # HTTRANSPARENT: los clics pasan al examen
            if msg == WM_MOUSEACTIVATE:
                return 3                  # MA_NOACTIVATE: nunca le roba el foco
            if msg == WM_TIMER:
                # LockDown "levanta" su ventana de vez en cuando; esta se vuelve a poner encima sin robar foco
                user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)
                return 0
            if msg == WM_DESTROY:
                user32.KillTimer(hwnd, 1)
                return 0
        except Exception:
            pass
        return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

    _proc = _wndproc


def _registrar(clase):
    """Registra la clase. Si ya existe (otra copia/Read&Write de verdad), se usa esa."""
    global _nuestra_clase
    hinst = kernel32.GetModuleHandleW(None)
    wc = _WNDCLASSEXW()
    wc.cbSize = ctypes.sizeof(_WNDCLASSEXW)
    wc.style = CS_HREDRAW | CS_VREDRAW
    wc.lpfnWndProc = _proc
    wc.hInstance = hinst
    wc.hCursor = user32.LoadCursorW(None, ctypes.c_void_p(32512))   # IDC_ARROW
    wc.hbrBackground = gdi32.CreateSolidBrush(COLOR_FONDO)
    wc.lpszClassName = clase
    atom = user32.RegisterClassExW(ctypes.byref(wc))
    _nuestra_clase = bool(atom)
    if not atom and ctypes.get_last_error() != 1410:                # 1410 = clase ya registrada
        return False
    return True


def _crear():
    global _hwnd, _fuente, _pincel_fondo, _pincel_borde
    if _hwnd:
        return _hwnd
    if not WINDOWS:
        return None
    try:
        _firma()
        clase = CLASE
        if not _registrar(clase):
            clase = "#32770"          # dialogo estandar: tambien esta en la lista de LockDown
        hinst = kernel32.GetModuleHandleW(None)
        estilo = WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED
        hwnd = user32.CreateWindowExW(estilo, clase, TITULO, WS_POPUP, 0, 0, ANCHO_MAX, ALTO_MIN,
                                      None, None, hinst, None)
        if not hwnd:
            return None
        if not _nuestra_clase:
            # la clase ya existia con otro WndProc: se subclasifica para pintar nosotros
            user32.SetWindowLongPtrW(hwnd, GWLP_WNDPROC, ctypes.cast(_proc, ctypes.c_void_p))
        user32.SetLayeredWindowAttributes(hwnd, 0, 236, LWA_ALPHA)
        user32.SetWindowDisplayAffinity(hwnd, 0x11)          # WDA_EXCLUDEFROMCAPTURE
        _fuente = gdi32.CreateFontW(-15, 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET,
                                    OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY,
                                    DEFAULT_PITCH | FF_DONTCARE, "Segoe UI")
        _pincel_fondo = gdi32.CreateSolidBrush(COLOR_FONDO)
        _pincel_borde = gdi32.CreateSolidBrush(COLOR_BORDE)
        user32.SetTimer(hwnd, 1, 1500, None)
        _hwnd = hwnd
        return hwnd
    except Exception:
        _hwnd = None
        return None


def _medir(texto):
    """(ancho, alto) en pixeles para el texto, con el mismo ancho maximo."""
    if not WINDOWS or not _fuente:
        return ANCHO_MAX, ALTO_MIN
    try:
        hdc = user32.GetDC(None)
        viejo = gdi32.SelectObject(hdc, _fuente)
        rc = _RECT(0, 0, ANCHO_MAX - 2 * PAD, 0)
        user32.DrawTextW(hdc, texto, -1, ctypes.byref(rc),
                         DT_LEFT | DT_WORDBREAK | DT_NOPREFIX | DT_CALCRECT)
        gdi32.SelectObject(hdc, viejo)
        user32.ReleaseDC(None, hdc)
        alto = max(ALTO_MIN, rc.bottom + 2 * PAD)
        return ANCHO_MAX, alto
    except Exception:
        return ANCHO_MAX, ALTO_MIN


def _area_trabajo():
    r = _RECT()
    try:
        if user32.SystemParametersInfoW(SPI_GETWORKAREA, 0, ctypes.byref(r), 0):
            return r
    except Exception:
        pass
    return _RECT(0, 0, 1920, 1080)


class Overlay:
    """Ventana flotante con la respuesta, con la clase que LockDown Browser ignora."""

    def __init__(self):
        self.hwnd = _crear()
        self.visible = False

    @property
    def disponible(self):
        return bool(self.hwnd)

    def mostrar(self, texto):
        """Pone el texto y la muestra abajo a la derecha. True si de verdad se pudo."""
        global _texto
        if not self.hwnd or not texto:
            return False
        try:
            _texto = " ".join(str(texto).split())[:280]
            ancho, alto = _medir(_texto)
            area = _area_trabajo()
            x = max(area.left, area.right - ancho - 14)
            y = max(area.top, area.bottom - alto - 14)
            user32.SetWindowPos(self.hwnd, HWND_TOPMOST, x, y, ancho, alto,
                                SWP_NOACTIVATE | SWP_SHOWWINDOW)
            user32.InvalidateRect(self.hwnd, None, True)
            user32.UpdateWindow(self.hwnd)
            self.visible = True
            return True
        except Exception:
            return False

    def esconder(self):
        if self.hwnd:
            try:
                user32.ShowWindow(self.hwnd, SW_HIDE)
            except Exception:
                pass
        self.visible = False

    def cerrar(self):
        global _hwnd, _fuente, _pincel_fondo, _pincel_borde
        if self.hwnd:
            try:
                user32.DestroyWindow(self.hwnd)
            except Exception:
                pass
            self.hwnd = None
            _hwnd = None
        for h in (_fuente, _pincel_fondo, _pincel_borde):
            if h:
                try:
                    gdi32.DeleteObject(h)
                except Exception:
                    pass
        _fuente = _pincel_fondo = _pincel_borde = None
        self.visible = False

    # ---------------------------------------------------------------- para pruebas / diagnostico
    def clase(self):
        if not self.hwnd:
            return ""
        b = ctypes.create_unicode_buffer(128)
        user32.GetClassNameW(self.hwnd, b, 128)
        return b.value

    def rect(self):
        if not self.hwnd:
            return None
        r = _RECT()
        user32.GetWindowRect(self.hwnd, ctypes.byref(r))
        return r.left, r.top, r.right, r.bottom

    def visible_ahora(self):
        return bool(self.hwnd and user32.IsWindowVisible(self.hwnd))


__all__ = ["Overlay", "CLASE", "TITULO"]
