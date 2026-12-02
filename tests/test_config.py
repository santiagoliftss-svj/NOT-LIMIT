import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw import config  # noqa: E402


def prueba_guardar_y_leer():
    d = tempfile.mkdtemp()
    ruta = os.path.join(d, "a.json")
    c = config.Config(ruta)
    assert c["modelo"] == "claude-haiku-5-5" and not c.tiene_clave("claude")
    c.poner_clave("claude", "  sk-ant-secreta  ")
    c["modo_preciso"] = True
    c2 = config.Config(ruta)
    assert c2.clave("claude") == "sk-ant-secreta" and c2["modo_preciso"] is True
    with open(ruta, encoding="utf-8") as f:
        assert "sk-ant-secreta" not in f.read()
    c2.poner_clave("claude", "")
    assert not config.Config(ruta).tiene_clave("claude")


def prueba_archivo_roto():
    d = tempfile.mkdtemp()
    ruta = os.path.join(d, "a.json")
    with open(ruta, "w") as f:
        f.write("{roto")
    c = config.Config(ruta)
    assert c["modelo"] == "claude-haiku-5-5"
    with open(ruta, "w") as f:
        f.write('{"modelo": 5, "modo_preciso": true}')
    c = config.Config(ruta)
    assert c["modelo"] == "claude-haiku-5-5" and c["modo_preciso"] is True


def prueba_el_codigo_se_queda_al_reabrir():
    d = tempfile.mkdtemp()
    ruta = os.path.join(d, "a.json")
    c = config.Config(ruta)
    c["licencia"] = "NL-AAAA-BBBB-CCCC"
    assert config.Config(ruta).get("licencia") == "NL-AAAA-BBBB-CCCC"


def prueba_desproteger_basura():
    assert config.desproteger("dpapi:@@@") == ""
    assert config.desproteger("otra") == ""


def prueba_overlay_y_voz_se_guardan_sin_tocar_lo_demas():
    """Los interruptores de Ajustes guardan de inmediato y conservan claves, licencia y el resto del JSON.
    Todo en una carpeta temporal: no toca los ajustes reales del usuario."""
    d = tempfile.mkdtemp()
    ruta = os.path.join(d, "a.json")
    original = {
        "version_ajustes": 3,
        "modelo": "claude-haiku-5-5",
        "licencia": "NL-AAAA-BBBB-CCCC",
        "claves": {"claude": "dpapi:AAAA", "gemini": "b64:QUJD"},
        "modo_preciso": True,
        "guardar_capturas": False,
        "voz": True,
        "overlay": True,
        "campo_de_otra_version": {"x": 1},
    }
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(original, f)

    c = config.Config(ruta)
    c["overlay"] = False               # lo mismo que hace el interruptor "Overlay"
    c["voz"] = False                   # lo mismo que hace el interruptor "Voz"

    with open(ruta, encoding="utf-8") as f:
        guardado = json.load(f)
    assert guardado["overlay"] is False and guardado["voz"] is False
    for k in ("licencia", "claves", "modo_preciso", "guardar_capturas", "campo_de_otra_version"):
        assert guardado[k] == original[k], k

    c2 = config.Config(ruta)
    assert c2["overlay"] is False and c2["voz"] is False
    assert c2["licencia"] == "NL-AAAA-BBBB-CCCC"
    assert c2["claves"] == {"claude": "dpapi:AAAA", "gemini": "b64:QUJD"}
    assert c2["campo_de_otra_version"] == {"x": 1}


def prueba_los_terminos_se_quedan_al_reabrir():
    """Antes, 'acepto_terminos' no estaba en los predeterminados y se perdia al reabrir (volvia la bienvenida)."""
    d = tempfile.mkdtemp()
    ruta = os.path.join(d, "a.json")
    c = config.Config(ruta)
    c["acepto_terminos"] = "2026-11"
    assert config.Config(ruta).get("acepto_terminos") == "2026-11"
