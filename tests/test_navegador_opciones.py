"""Opciones de ALEKS cuando el OCR se come un "=" (lo que pasó en la autoprueba de Mac arm64).

En la Mac, Tesseract leyó una de las cuatro fórmulas de la Parte 3 como "O2" (sin el "=").
Antes, esa opción no se contaba y NO LIMIT no marcaba la Parte 3; ahora la banda entre los dos
títulos cuenta las líneas de texto y solo descarta los exponentes sueltos ("2"). En la Mac Intel
el OCR además sacó aparte pedacitos del exponente ("2", "_X"): esos van pegados a la opción de
su izquierda, no son otra opción."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from clw.prueba_navegador import _opciones_de  # noqa: E402

TEXTO = "\n".join([
    "[17] (519,159) Parte 1: Utilizar el teorema de Pitágoras para calcular .",
    "[18] (399,191) OFR=2+4",
    "[19] (657,191) Ob=ad2-e",
    "[20] (399,227) Ob=d?-x",
    "[21] (679,230) Ob=(a-x +7",
    "[22] (548,276) Parte 2: Utilizar la respuesta obtenida en la Parte 1 para llenar los",
    "[27] (518,363) Parte 3: Utilizar el teorema de Pitágoras para calcular 2.",
    "[28] (420,396) Oe=(a-X+\"",
    "[29] (657,395) O2=a-b",
    "[30] (399,431) O2",              # (el OCR se comió el "=")
    "[31] (656,431) O2=d-x",
    "[32] (578,480) Parte 4: Utilizar las respuestas obtenidas en las Partes 2 y 3 para llenar los",
])


def prueba_opciones_con_ocr_ruidoso():
    p1 = _opciones_de(TEXTO, "parte 1", "parte 2")
    p3 = _opciones_de(TEXTO, "parte 3", "parte 4")
    assert [k[0] for k in p1] == [18, 19, 20, 21], p1
    # la tercera opción (izquierda, abajo) es la que OCR leyó como "O2"
    assert [k[0] for k in p3] == [28, 29, 30, 31], p3


def prueba_un_exponente_suelto_no_es_opcion():
    texto = TEXTO.replace("[30] (399,431) O2", "[30] (399,431) 2")
    assert [k[0] for k in _opciones_de(texto, "parte 3", "parte 4")] == [28, 29, 31]


# lo que leyó el OCR en la Mac Intel: la fila de abajo de la Parte 3 salió en pedacitos
TEXTO_INTEL = "\n".join([
    "[26] (518,363) Parte 3: Utilizar el teorema de Pitágoras para calcular 2.",
    "[27] (421,397) O 2=(a-xX +",
    "[28] (657,395) O2=d-b",
    "[29] (399,431) O2=2+",
    "[30] (635,431) Od=a",
    "[31] (672,427) 2",
    "[32] (707,427) 2",
    "[33] (692,434) _X",
    "[34] (578,480) Parte 4: Utilizar las respuestas obtenidas en las Partes 2 y 3 para llenar los",
])


def prueba_los_pedacitos_del_exponente_no_son_opciones():
    p3 = _opciones_de(TEXTO_INTEL, "parte 3", "parte 4")
    assert [k[0] for k in p3] == [27, 28, 29, 30], p3
    # la tercera es la de abajo a la izquierda (c² = x² + h²), el clic que hace la autoprueba
    assert p3[2][0] == 29
