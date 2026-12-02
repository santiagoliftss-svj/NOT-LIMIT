"""Politica de sigilo de Mac, sin AppKit: se puede probar en cualquier sistema.

Es la misma que la de Windows:
- dentro de LockDown manda el overlay (si el interruptor esta prendido). La voz va siempre como
  respaldo/doble canal; si el overlay esta apagado, solo se oye.
- fuera de LockDown se usa la ventanita discreta y la voz solo si el interruptor de Voz esta prendido.
"""


def decidir(config, texto, en_examen, mostrar, decir, esconder=None):
    """Aplica la politica y devuelve que se uso: 'overlay', 'voz' o 'nada'.

    mostrar(texto) -> True si de verdad se dibujo; decir(texto) habla o encola la voz;
    esconder() oculta el overlay cuando el interruptor se apago en caliente."""
    texto = str(texto or "")
    if en_examen and texto.startswith("Activo."):
        return "nada"                      # el aviso de encendido no necesita ventana ni voz
    if en_examen and not config.get("overlay", True):
        if esconder is not None:
            esconder()                     # se apago Overlay durante el examen
        decir(texto)
        return "voz"
    if mostrar(texto):
        if en_examen or config.get("voz"):
            decir(texto)                   # dentro del examen: doble canal, igual que Windows
        return "overlay"
    if en_examen or config.get("voz"):
        decir(texto)
        return "voz"
    return "nada"


__all__ = ["decidir"]
