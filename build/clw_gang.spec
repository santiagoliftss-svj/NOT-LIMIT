# -*- mode: python ; coding: utf-8 -*-
# PyInstaller: pyinstaller build/clw_gang.spec --noconfirm
import os

RAIZ = os.path.abspath(os.path.join(SPECPATH, ".."))
APP = os.path.join(RAIZ, "app")

a = Analysis(
    [os.path.join(APP, "clw_gang.py")],
    pathex=[APP],
    datas=[(os.path.join(APP, "assets"), "assets")],
    hiddenimports=["PIL.ImageTk", "PIL._tkinter_finder", "pystray._win32", "pystray._util.win32", "clw.sabor",
                   "clw.sabor_horneado", "clw.uia", "clw.servidor_local",
                   "clw.prueba_navegador", "curl_cffi", "curl_cffi.requests",
                   "winocr", "winrt.windows.foundation", "winrt.windows.foundation.collections",
                   "winrt.windows.globalization", "winrt.windows.graphics.imaging",
                   "winrt.windows.media.ocr", "winrt.windows.storage.streams"],
    excludes=["numpy", "matplotlib", "pytest", "IPython", "pystray._gtk", "pystray._appindicator",
              "pystray._xorg", "pystray._darwin", "gi", "Xlib", "AppKit", "Foundation"],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="ReadAndWrite",
    console=False,
    icon=os.path.join(APP, "assets", "icono.ico"),
    version=os.path.join(SPECPATH, "version_info.txt"),
    upx=False,
)

coll = COLLECT(exe, a.binaries, a.datas, upx=False, name="NO LIMIT")
