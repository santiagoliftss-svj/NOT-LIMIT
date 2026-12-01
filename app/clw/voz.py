"""La respuesta en voz alta: otra salida que LockDown Browser no puede ver.

En Windows usa SAPI (el sintetizador que ya trae Windows) por COM, sin abrir ventanas ni
procesos. En Mac usa ``/usr/bin/say``, que es de Apple. Si SAPI falla, se usa PowerShell
(System.Speech) como respaldo. Todo corre en un hilo aparte para no trabar la ventana.
"""

import ctypes
import logging
import os
import queue
import subprocess
import sys
import threading

log = logging.getLogger("clw")

WINDOWS = sys.platform == "win32"
MAC = sys.platform == "darwin"
MAX_TEXTO = 300


# ---------------------------------------------------------------- COM / SAPI (Windows)

class _GUID(ctypes.Structure):
    _fields_ = [("Data1", ctypes.c_uint32), ("Data2", ctypes.c_ushort), ("Data3", ctypes.c_ushort),
                ("Data4", ctypes.c_ubyte * 8)]


class _VARIANT_UNION(ctypes.Union):
    _fields_ = [("llVal", ctypes.c_longlong), ("bstrVal", ctypes.c_void_p),
                ("punkVal", ctypes.c_void_p), ("_pad", ctypes.c_byte * 16)]


class _VARIANT(ctypes.Structure):
    _fields_ = [("vt", ctypes.c_ushort), ("wReserved1", ctypes.c_ushort),
                ("wReserved2", ctypes.c_ushort), ("wReserved3", ctypes.c_ushort),
                ("u", _VARIANT_UNION)]


class _DISPPARAMS(ctypes.Structure):
    _fields_ = [("rgvarg", ctypes.POINTER(_VARIANT)),
                ("rgdispidNamedArgs", ctypes.POINTER(ctypes.c_long)),
                ("cArgs", ctypes.c_uint), ("cNamedArgs", ctypes.c_uint)]


def _guid(texto):
    import uuid
    u = uuid.UUID(texto)
    g = _GUID()
    g.Data1, g.Data2, g.Data3 = u.fields[0], u.fields[1], u.fields[2]
    for i, b in enumerate(u.bytes[8:]):
        g.Data4[i] = b
    return g


_CLSID_SPVOICE = "{96749377-3391-11D2-9EE3-00C04F797396}"
_IID_IDISPATCH = "{00020400-0000-0000-C000-000000000046}"
_VT_I4, _VT_BSTR = 3, 8
_DISPATCH_METHOD = 1
_CLSCTX_INPROC_SERVER = 1
_COINIT_APARTMENTTHREADED = 0x2
_SPF_ASYNC, _SPF_PURGEBEFORESPEAK = 1, 2


def _hablar_sapi(texto):
    """Speak(texto, SPF_ASYNC|SPF_PURGEBEFORESPEAK, 0) por IDispatch. True si SAPI lo acepto."""
    try:
        ole = ctypes.windll.ole32
        ole.CoInitializeEx(None, _COINIT_APARTMENTTHREADED)
    except Exception:
        pass
    p = ctypes.c_void_p()
    try:
        hr = ctypes.windll.ole32.CoCreateInstance(
            ctypes.byref(_guid(_CLSID_SPVOICE)), None, _CLSCTX_INPROC_SERVER,
            ctypes.byref(_guid(_IID_IDISPATCH)), ctypes.byref(p))
        if hr != 0 or not p.value:
            return False
        tabla = ctypes.cast(p, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
        get_ids = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(_GUID),
                                      ctypes.POINTER(ctypes.c_wchar_p), ctypes.c_uint, ctypes.c_uint,
                                      ctypes.POINTER(ctypes.c_long))(tabla[5])
        invoke = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, ctypes.c_long, ctypes.POINTER(_GUID),
                                     ctypes.c_uint, ctypes.c_ushort, ctypes.POINTER(_DISPPARAMS),
                                     ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)(tabla[6])
        nulo = _GUID()
        disp = ctypes.c_long(0)
        nombre = ctypes.c_wchar_p("Speak")
        if get_ids(p, ctypes.byref(nulo), ctypes.byref(nombre), 1, 0, ctypes.byref(disp)) != 0:
            return False
        oleaut = ctypes.windll.oleaut32
        oleaut.SysAllocString.restype = ctypes.c_void_p
        oleaut.SysAllocString.argtypes = [ctypes.c_wchar_p]
        bstr = oleaut.SysAllocString(texto)
        if not bstr:
            return False
        # los argumentos van al reves: ultimo primero (flags, texto). StreamNumber queda por omision.
        args = (_VARIANT * 2)()
        args[0].vt = _VT_I4
        args[0].u.llVal = _SPF_PURGEBEFORESPEAK      # sincrono: el objeto vive hasta que termina
        args[1].vt = _VT_BSTR
        args[1].u.bstrVal = bstr
        params = _DISPPARAMS(args, None, 2, 0)
        hr = invoke(p, disp.value, ctypes.byref(nulo), 0, _DISPATCH_METHOD,
                    ctypes.byref(params), None, None, None)
        try:
            oleaut.SysFreeString(ctypes.c_void_p(bstr))
        except Exception:
            pass
        return hr == 0
    except Exception as ex:
        log.info("SAPI: %s", ex)
        return False
    finally:
        if p.value:
            try:
                tabla = ctypes.cast(p, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
                ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(tabla[2])(p)
            except Exception:
                pass
        try:
            ctypes.windll.ole32.CoUninitialize()
        except Exception:
            pass


def _hablar_powershell(texto):
    """Respaldo: un PowerShell escondido. Es un proceso firmado por Microsoft, sin ventana."""
    texto = texto.replace("'", "''").replace("\n", " ")
    comando = ("Add-Type -AssemblyName System.Speech; "
               "$v=New-Object System.Speech.Synthesis.SpeechSynthesizer; $v.Rate=-1; "
               f"$v.Speak('{texto}')")
    banderas = 0x08000000 if WINDOWS else 0          # CREATE_NO_WINDOW
    for exe in ("powershell", "pwsh"):
        try:
            subprocess.run([exe, "-NoProfile", "-WindowStyle", "Hidden", "-Command", comando],
                           creationflags=banderas, timeout=45,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return True
        except Exception:
            continue
    return False


def _hablar_windows(texto):
    if _hablar_sapi(texto):
        return True
    return _hablar_powershell(texto)


# ---------------------------------------------------------------- Mac

def _hablar_mac(texto):
    try:
        subprocess.run(["/usr/bin/say", "-r", "185", texto], timeout=120,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True
    except Exception:
        return False


# ---------------------------------------------------------------- el hilo que habla

class Voz:
    def __init__(self):
        self._cola = queue.Queue(maxsize=4)
        self._hilo = None
        self._parar = threading.Event()

    def decir(self, texto):
        """Encola el texto (no espera a que termine de hablar)."""
        texto = " ".join(str(texto or "").split())
        if not texto:
            return
        if len(texto) > MAX_TEXTO:
            texto = texto[:MAX_TEXTO - 1] + "…"
        if self._hilo is None or not self._hilo.is_alive():
            self._parar.clear()
            self._hilo = threading.Thread(target=self._bucle, name="voz", daemon=True)
            self._hilo.start()
        try:
            self._cola.put_nowait(texto)
        except queue.Full:                 # se tira la respuesta vieja: importa la de ahorita
            try:
                self._cola.get_nowait()
            except queue.Empty:
                pass
            try:
                self._cola.put_nowait(texto)
            except queue.Full:
                pass

    def _bucle(self):
        while not self._parar.is_set():
            try:
                texto = self._cola.get(timeout=0.5)
            except queue.Empty:
                continue
            if texto is None:
                break
            try:
                if MAC:
                    _hablar_mac(texto)
                elif WINDOWS:
                    _hablar_windows(texto)
            except Exception as ex:
                log.info("voz: %s", ex)

    def detener(self):
        self._parar.set()
        try:
            while True:
                self._cola.get_nowait()
        except queue.Empty:
            pass
        try:
            self._cola.put_nowait(None)
        except queue.Full:
            pass
        if self._hilo is not None:
            self._hilo.join(timeout=3)
        self._hilo = None


_voz = None
_candado = threading.Lock()


def decir(texto):
    """Habla en voz alta sin bloquear (una sola voz para toda la app)."""
    global _voz
    if not (WINDOWS or MAC):
        return
    if _voz is None:
        with _candado:
            if _voz is None:
                _voz = Voz()
    _voz.decir(texto)


def detener():
    global _voz
    if _voz is not None:
        _voz.detener()
        _voz = None


__all__ = ["decir", "detener", "Voz"]
