"""Sabor de compilacion: valor horneado, mecanismo de discrecion solo en EXCLUSIVE, prompts, tiempos y candado."""

import importlib
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw import licencia, proveedores, sabor  # noqa: E402


def _sabor(valor):
    viejo = sabor.SABOR
    sabor.SABOR = valor
    return viejo


def prueba_sabor_por_defecto_y_por_entorno():
    """Sin NL_SABOR se hornea general; con NL_SABOR se respeta (en desarrollo/pruebas)."""
    viejo = os.environ.get("NL_SABOR")
    try:
        os.environ.pop("NL_SABOR", None)
        mod = importlib.reload(sabor)
        # sin variable manda lo horneado (general en el repo, exclusive si el CI acaba de hornear ese sabor)
        assert mod.SABOR == (mod._horneado() or "general"), mod.SABOR
        os.environ["NL_SABOR"] = "exclusive"
        mod = importlib.reload(sabor)
        assert mod.es_exclusive() and not mod.es_general(), mod.SABOR
        os.environ["NL_SABOR"] = "lo-que-sea"
        mod = importlib.reload(sabor)
        assert mod.SABOR == (mod._horneado() or "general"), mod.SABOR
    finally:
        if viejo is None:
            os.environ.pop("NL_SABOR", None)
        else:
            os.environ["NL_SABOR"] = viejo
        importlib.reload(sabor)


def prueba_empaquetada_ignora_la_variable_de_entorno():
    """Ya compilada manda lo horneado: NL_SABOR del usuario no cambia el sabor del paquete."""
    viejo_frozen = getattr(sys, "frozen", None)
    viejo_env = os.environ.get("NL_SABOR")
    try:
        sys.frozen = True
        os.environ["NL_SABOR"] = "exclusive" if sabor._horneado() != "exclusive" else "general"
        assert sabor._leer() == (sabor._horneado() or "general")
    finally:
        if viejo_frozen is None:
            del sys.frozen
        else:
            sys.frozen = viejo_frozen
        if viejo_env is None:
            os.environ.pop("NL_SABOR", None)
        else:
            os.environ["NL_SABOR"] = viejo_env


def prueba_llamar_siempre_devuelve_texto_y_cortado():
    """Un cliente viejo que regresa solo el texto no rompe ubicar/contestar/revisar (mismo contrato en los dos sabores)."""
    from PIL import Image
    from clw import cerebro
    assert cerebro.llamar(lambda b, m, t: "texto", "", "", "", "ubicar") == ("texto", False)
    assert cerebro.llamar(lambda b, m, t, fase=None, esfuerzo=None: ("x", True), "", "", "", "ubicar") == ("x", True)
    viejo = _sabor("exclusive")
    try:
        img = Image.new("RGB", (800, 600), "white")
        ub = cerebro.ubicar(img, 400, 300,
                            lambda b, m, t: '{"hay_pregunta": true, "caja": [100, 100, 500, 300], "tipo": "opcion_unica"}')
        assert ub.hay and ub.tipo == "opcion_unica"
    finally:
        sabor.SABOR = viejo


def prueba_el_disfraz_es_solo_de_exclusive():
    viejo = _sabor("exclusive")
    try:
        assert sabor.clase_ventana() == "TransparentOCROverlay"
        assert sabor.titulo_ventana() == "Read&Write"
        assert sabor.excluir_de_capturas() and sabor.fantasma()
        sabor.SABOR = "general"
        assert sabor.clase_ventana() == ""
        assert sabor.titulo_ventana() == "NO LIMIT"
        assert not sabor.excluir_de_capturas() and not sabor.fantasma()
    finally:
        sabor.SABOR = viejo


def prueba_nombres_exactos_de_los_instaladores():
    from clw import actualizar
    from clw.mac import actualizar_mac as A
    viejo = _sabor("exclusive")
    try:
        assert actualizar.instalador_del_sabor() == "NO-LIMIT-EXCLUSIVE-Setup.exe"
        assert A.nombres() == ("NO-LIMIT-EXCLUSIVE.dmg", "NO-LIMIT-EXCLUSIVE-Intel.dmg")
        sabor.SABOR = "general"
        assert actualizar.instalador_del_sabor() == "NO-LIMIT-Setup.exe"
        assert A.nombres() == ("NO-LIMIT.dmg", "NO-LIMIT-Intel.dmg")
    finally:
        sabor.SABOR = viejo


def prueba_prompts_de_exclusive_son_cortos_y_sin_aleks():
    from clw import cerebro
    assert "ALEKS" in cerebro.SISTEMA_CONTESTAR                 # el general si trae los casos amplios
    assert "ALEKS" not in cerebro.SISTEMA_EXCLUSIVE
    assert "ALEKS" not in cerebro.SISTEMA_UBICAR_EXCLUSIVE
    assert len(cerebro.SISTEMA_EXCLUSIVE) < len(cerebro.SISTEMA_CONTESTAR) * 0.55
    assert len(cerebro.SISTEMA_UBICAR_EXCLUSIVE) < len(cerebro.SISTEMA_UBICAR) * 0.55
    assert cerebro.SISTEMAS_EXCLUSIVE["contestar"] is cerebro.SISTEMA_EXCLUSIVE


def prueba_tiempos_de_ia_mas_cortos_en_exclusive():
    viejo = _sabor("general")
    try:
        rapido_general = proveedores.tiempo_de_espera(False)
        alto_general = proveedores.tiempo_de_espera("alto")
        sabor.SABOR = "exclusive"
        rapido = proveedores.tiempo_de_espera(False)
        alto = proveedores.tiempo_de_espera("alto")
        assert rapido < rapido_general and alto < alto_general, (rapido, alto)
        assert rapido == proveedores.TIEMPO_EXCLUSIVE
    finally:
        sabor.SABOR = viejo


def prueba_candado_por_plan():
    viejo = _sabor("exclusive")
    try:
        assert licencia.plan_compatible("exclusive")
        assert not licencia.plan_compatible("pro")
        assert licencia.aviso_sabor("pro") == licencia.MENSAJE_SABOR_EXCLUSIVE
        assert licencia.aviso_sabor("exclusive") == ""
        sabor.SABOR = "general"
        for plan in ("basico", "pro", "premium"):
            assert licencia.plan_compatible(plan), plan
        assert not licencia.plan_compatible("exclusive")
        assert licencia.aviso_sabor("exclusive") == licencia.MENSAJE_SABOR_GENERAL
    finally:
        sabor.SABOR = viejo


def prueba_la_ventana_de_windows_usa_el_disfraz_solo_en_exclusive():
    from clw.ui import ventana as V
    llamadas = []

    class TkFalso:
        @classmethod
        def Tk(cls, className=None):
            llamadas.append(className)
            return object()

    viejo = (V.tk, V._esperar_tk, V.rutas.CONGELADO, V.rutas.WINDOWS, sabor.SABOR)
    try:
        V.tk, V._esperar_tk = TkFalso, lambda: None
        V.rutas.CONGELADO = V.rutas.WINDOWS = True
        sabor.SABOR = "exclusive"
        V._crear_raiz()
        assert llamadas[-1] == "TransparentOCROverlay", llamadas
        sabor.SABOR = "general"
        V._crear_raiz()
        assert llamadas[-1] is None, llamadas
    finally:
        V.tk, V._esperar_tk, V.rutas.CONGELADO, V.rutas.WINDOWS, sabor.SABOR = viejo


def prueba_la_ventana_de_mac_condiciona_el_disfraz():
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "clw", "mac", "ventana.py")
    codigo = open(ruta, encoding="utf-8").read()
    assert "w.setTitle_(sabor.titulo_ventana())" in codigo
    assert "if sabor.excluir_de_capturas():" in codigo
    assert "setSharingType_(0)" in codigo
    assert "self.bot.activo and sabor.fantasma()" in codigo
