"""NO LIMIT 2.0: el cerebro.

Tres fases, como lo haria una persona con calma:
  1. UBICAR: con la pantalla completa (reducida) la IA dice donde esta la pregunta que se senalo y de que tipo es.
  2. CONTESTAR: se recorta SOLO esa pregunta, se lee de cerca (OCR + campos) y la IA la resuelve y dice que acciones
     hacer (clic, escribir, elegir en un menu, arrastrar, ordenar).
  3. REVISAR: despues de actuar se vuelve a ver la pregunta y la IA dice si quedo bien o que falta corregir.

Entre la IA y el mouse hay un candado: todo tiene que caer dentro de la pregunta, nunca se pican botones de
avanzar/enviar, solo se escribe en campos de verdad y si algo no cuadra no se hace nada (se avisa la respuesta).
"""

import base64
import inspect
import io
import json
import math
import re
import time

from PIL import Image, ImageChops, ImageDraw, ImageFont

from . import motor, plataforma, sabor

REGLA = 26                     # margen con las reglas de coordenadas (arriba y a la izquierda)
MAX_ACCIONES = 40
PAUSA = 0.35                   # entre accion y accion (que la pagina alcance a registrar cada clic)
TIPOS_CALCULO = ("numerica", "matematica", "graficar", "estadistica", "problema")

# ================================================================ tipos de pregunta y su instruccion exacta

# La matriz general y los tipos de Canvas LMS se reducen a estos tipos. El cerebro dice SIEMPRE uno de estos
# y con eso se sabe que accion toca (clic, escribir, elegir, arrastrar, ordenar). Los alias cubren como los
# nombra la gente, la IA y Canvas (Classic y New Quizzes).
TIPOS = ("opcion_unica", "opcion_multiple", "verdadero_falso", "completar", "desplegable", "relacionar",
         "abierta", "numerica", "matematica", "zona_clic", "graficar", "estadistica", "pasos", "ordenar",
         "arrastrar", "matriz", "simulacion", "audio_video", "juego", "instruccion", "parcial", "otra")

# (clave tal como la deja motor._norm: minusculas, sin acentos y con espacios)
_ALIAS_TIPO = {
    "opcion unica": "opcion_unica", "opcion multiple": "opcion_unica", "multiple choice": "opcion_unica",
    "single choice": "opcion_unica", "una respuesta": "opcion_unica", "radio": "opcion_unica",
    "opcion multiple casillas": "opcion_multiple", "varias casillas": "opcion_multiple",
    "multiple answers": "opcion_multiple", "seleccion multiple": "opcion_multiple",
    "checkboxes": "opcion_multiple", "casillas": "opcion_multiple",
    "verdadero falso": "verdadero_falso", "verdadero o falso": "verdadero_falso", "true false": "verdadero_falso",
    "true or false": "verdadero_falso", "si no": "verdadero_falso",
    "completar": "completar", "completar espacios": "completar", "llenar espacios": "completar",
    "fill in the blank": "completar", "fill in multiple blanks": "completar", "fill in blanks": "completar",
    "desplegable": "desplegable", "menus desplegables": "desplegable", "menu desplegable": "desplegable",
    "multiple dropdowns": "desplegable", "dropdowns": "desplegable", "dropdown": "desplegable",
    "select": "desplegable", "elige": "desplegable",
    "relacionar": "relacionar", "relacionar columnas": "relacionar", "matching": "relacionar",
    "parejas": "relacionar", "emparejar": "relacionar",
    "abierta": "abierta", "preguntas abiertas": "abierta", "pregunta abierta": "abierta",
    "respuesta corta": "abierta", "essay question": "abierta", "essay": "abierta", "ensayo": "abierta",
    "numerica": "numerica", "problemas con numeros": "numerica", "problema numerico": "numerica",
    "numerical answer": "numerica", "numerical": "numerica", "number": "numerica",
    "matematica": "matematica", "ecuaciones": "matematica", "ecuacion": "matematica",
    "formula question": "matematica", "formula": "matematica",
    "zona clic": "zona_clic", "clic en una imagen": "zona_clic", "click image": "zona_clic",
    "hotspot": "zona_clic", "imagen": "zona_clic",
    "graficar": "graficar", "trazar graficas": "graficar", "trazar grafica": "graficar",
    "graph": "graficar", "graphing": "graficar", "desigualdades": "graficar", "desigualdad": "graficar",
    "inequality": "graficar", "puntos en el plano": "graficar", "plot": "graficar", "plotting": "graficar",
    "estadistica": "estadistica", "leer graficas": "estadistica", "leer grafica": "estadistica",
    "leer tablas": "estadistica", "leer tabla": "estadistica", "leer graficas y tablas": "estadistica",
    "leer grafica y tabla": "estadistica", "reading graphs": "estadistica",
    "bar chart": "estadistica", "histograma": "estadistica",
    "pasos": "pasos", "pasos guiados": "pasos", "steps": "pasos",
    "ordenar": "ordenar", "ordering": "ordenar", "orden": "ordenar",
    "arrastrar": "arrastrar", "arrastrar etiquetas": "arrastrar", "drag and drop": "arrastrar",
    "drag": "arrastrar", "etiquetas": "arrastrar",
    "matriz": "matriz", "matrices": "matriz", "matrix": "matriz", "tabla": "matriz",
    "simulacion": "simulacion", "simulation": "simulacion",
    "audio video": "audio_video", "audio": "audio_video", "video": "audio_video",
    "juego": "juego", "juegos de preguntas": "juego", "quiz game": "juego", "kahoot": "juego",
    "quizizz": "juego", "wordwall": "juego", "quizlet": "juego", "genially": "juego",
    "instruccion": "instruccion", "instrucciones": "instruccion", "instructions": "instruccion",
    "solo texto": "instruccion", "text no question": "instruccion", "text": "instruccion",
    "parcial": "parcial", "solo una parte": "parcial", "parte de la pregunta": "parcial",
    "una parte": "parcial", "inciso": "parcial", "otra": "otra", "other": "otra", "ninguna": "otra",
    "file upload": "otra", "file upload question": "otra", "subir archivo": "otra",
}
for _t in TIPOS:
    _ALIAS_TIPO.setdefault(motor._norm(_t), _t)


def tipo_canonico(tipo):
    """El tipo canonico de una pregunta ('multiple dropdowns', 'Elige...', etc.) o '' si no se reconoce."""
    crudo = str(tipo or "").strip().lower()
    if re.fullmatch(r"[a-z_]+", crudo) and crudo in TIPOS:
        return crudo                     # ya viene como el nombre interno (opcion_multiple, zona_clic...)
    t = motor._norm(tipo)
    if not t:
        return ""
    return _ALIAS_TIPO.get(t, "")


# La instruccion EXACTA de cada tipo. Se le manda a la IA en la fase de contestar y es la que manda cuando la
# pista de la vista y la respuesta de la IA no coinciden. Una sola accion por tipo, sin inventar.
INSTRUCCION_TIPO = {
    "opcion_unica": "Opcion multiple / Multiple Choice / True-False: UN clic en el circulo o en el texto de la "
                     "UNICA opcion correcta (si la opcion es una imagen, clic en el centro de esa imagen).",
    "opcion_multiple": "Varias casillas / Multiple Answers: un clic por CADA casilla correcta, ni una de mas ni "
                        "una de menos; revisa 'selecciona todas las que aplican'.",
    "verdadero_falso": "Verdadero o falso: UN clic en la opcion correcta (Verdadero/Falso, True/False, Si/No).",
    "completar": "Completar espacios / Fill in the Blank / Fill in Multiple Blanks: un escribir por CADA hueco, "
                  "en orden, solo con el dato que va. Si el hueco abre el campo al picarlo, pica el hueco y escribe. "
                  "Si la misma pregunta trae circulos o casillas (pasos con opciones), pica la correcta.",
    "desplegable": "Menus desplegables / Multiple Dropdowns / Matching con 'Elige...' / tarjetas con "
                    "'Seleccionar': un elegir por CADA menu, en orden de arriba a abajo, con la opcion exacta "
                    "(aunque ocupe dos renglones); cada elegir va a un menu DISTINTO. Si las opciones no se ven "
                    "hasta abrir el menu, manda igual el elegir con la que va y 'seguro':'alto': NO LIMIT abre, "
                    "lee las opciones reales y confirma.",
    "relacionar": "Relacionar columnas / Matching: si cada concepto tiene su menu, un elegir por concepto; si se "
                   "une arrastrando, un arrastrar por pareja; si se escriben letras o numeros, un escribir por hueco.",
    "abierta": "Pregunta abierta / Essay: un escribir en el area con la respuesta (corta si pide un dato; un "
               "parrafo de 3 a 6 oraciones si pide explicar), en texto plano y en el idioma de la pregunta.",
    "numerica": "Problemas con numeros / Numerical Answer: calcula con los numeros de ESTA imagen, comprueba y "
                "escribe solo el valor (redondeo y unidades que pida). Agrega 'calculo' con la operacion exacta.",
    "matematica": "Ecuaciones / Formula Question: escribe la expresion exacta con /, ^ y sqrt, y usa {derecha} "
                   "para salir de exponentes, denominadores y raices.",
    "zona_clic": "Clic en una imagen: UN clic en el centro exacto de la parte que pide la pregunta.",
    "graficar": "Trazar graficas / Desigualdades / Puntos en el plano: SOLO clics en los puntos con {gx,gy} del "
                "plano (nunca la barra de herramientas, nunca arrastrar). Desigualdad: frontera y luego un punto "
                "del lado que se sombrea.",
    "estadistica": "Leer graficas y tablas: usa los valores de los ejes; para construir, arrastra la orilla de "
                   "cada barra a su valor o da clics con {gx,gy}.",
    "pasos": "Pasos guiados: contesta solo los pasos que se ven ahorita, con la accion de cada control visible.",
    "ordenar": "Ordenar: usa 'ordenar' con el orden final y el texto exacto de cada elemento; si hay flechas, "
               "pon su centro en 'flechas'.",
    "arrastrar": "Arrastrar etiquetas: un arrastrar por elemento, desde su texto, hasta el centro exacto de su "
                  "lugar (caja, hueco, columna o punto).",
    "matriz": "Matrices: un clic por renglon en la columna correcta con {fila, columna}; si la celda es un menu, elegir.",
    "simulacion": "Simulacion: contesta con lo que se ve y con la teoria; no muevas controles a lo loco.",
    "audio_video": "Audio o video: si la respuesta no se puede saber con lo que se ve, deja 'acciones': [] y "
                   "explica en 'no_se_puede'.",
    "juego": "Juego de preguntas (Kahoot, Quizizz, Wordwall, Quizlet, Genially, juego del maestro): contesta con "
             "el control real que se vea (opcion, casilla, campo, menu). La caja de respuesta suele estar abajo.",
    "instruccion": "Instrucciones / bloque de solo texto / Text (no question): cumple lo que pide; si solo "
                    "explica, 'acciones': [].",
    "parcial": "Solo una parte: la caja trae unicamente un inciso, un renglon o una parte de la pregunta; "
               "contesta SOLO lo que se ve ahi y no busques el resto.",
    "otra": "Contesta con el control real que se vea, siguiendo las reglas generales.",
}


def instruccion_de_tipo(tipo):
    """La instruccion exacta del tipo de pregunta ('' si no se reconoce)."""
    return INSTRUCCION_TIPO.get(tipo_canonico(tipo), "")


# Que accion toca en cada tipo. Una accion fuera de su lista se rechaza (asi no se pica ni se escribe donde no).
ACCIONES_TIPO = {
    "opcion_unica": {"clic", "elegir"}, "verdadero_falso": {"clic", "elegir"},
    "opcion_multiple": {"clic", "elegir"}, "zona_clic": {"clic"}, "graficar": {"clic"},
    # (una misma pregunta puede traer huecos Y circulos: ALEKS "demostrar la ley de los cosenos" tiene las dos)
    "completar": {"escribir", "elegir", "clic"}, "numerica": {"escribir"}, "matematica": {"escribir"},
    # (en un desplegable (tarjetas con "Seleccionar") el clic tambien vale: un clic sobre el menu se convierte
    # en "elegir" abajo. Si la IA manda el clic, no se rechaza antes de tocar la pantalla.)
    "abierta": {"escribir"}, "desplegable": {"elegir", "clic"},
    "relacionar": {"elegir", "arrastrar", "escribir", "clic"}, "ordenar": {"ordenar"},
    "arrastrar": {"arrastrar"}, "matriz": {"clic", "elegir"}, "estadistica": {"arrastrar", "clic"},
    "audio_video": set(),
}
if sabor.es_general():
    # (general) Leer graficas y tablas tambien puede ser escribir el dato en una caja o elegirlo en un menu;
    # y "varias casillas" con campos de texto puede ser escribir (el candado de abajo verifica que sea un campo).
    # En EXCLUSIVE se queda como estaba.
    ACCIONES_TIPO["estadistica"] = ACCIONES_TIPO["estadistica"] | {"escribir", "elegir"}
    for _t in ("opcion_unica", "opcion_multiple"):
        ACCIONES_TIPO[_t] = ACCIONES_TIPO[_t] | {"escribir"}
_TODAS = {"clic", "escribir", "elegir", "arrastrar", "ordenar"}

# ================================================================ instrucciones para la IA

SISTEMA_UBICAR = """Eres la vista de NO LIMIT, un asistente que contesta la pregunta que el usuario senala en su pantalla.

Recibes una captura reducida de la pantalla. Un circulo rojo marca el puntero del mouse. Arriba y a la izquierda hay reglas con coordenadas en pixeles de la captura: (0,0) es la esquina de arriba a la izquierda de la captura, sin contar las reglas.

Tu trabajo: encontrar UNA pregunta, la que esta bajo el puntero o la mas cercana a el, y decir donde esta y de que tipo es. NO la contestes. Una INSTRUCCION tambien cuenta como pregunta ("Grafica la recta...", "Use the graphing tool to graph...", "Completa la tabla", "Ordena...").

Responde SOLO un JSON en una linea:
{"hay_pregunta": true, "caja": [x0, y0, x1, y1], "tipo": "<tipo>", "controles": "<como se contesta en pantalla>"}

- "caja" encierra TODA esa pregunta: el enunciado, sus imagenes, graficas o tablas, y TODOS sus controles para contestar (opciones, casillas, campos, menus, elementos para arrastrar y los lugares donde se sueltan, el plano para graficar CON los numeros de sus ejes y su barra de herramientas: lapiz, recta, punto, parabola, etc.). Si el puntero esta sobre una parte (un cuadro, un inciso), encierra solo esa parte; si esta sobre la instruccion general, encierra todo lo que pide. El lugar para escribir puede ser de cualquier color o forma (caja delgada azul o gris, angosta, redondeada, con fondo oscuro, solo una raya abajo, la caja de un juego de preguntas) y puede estar abajo o a un lado: tambien va dentro. Si dudas, hazla un poco mas grande, pero no metas otras preguntas.
- "tipo" es uno de: opcion_unica, opcion_multiple, verdadero_falso, completar, desplegable, relacionar, abierta, numerica, matematica, zona_clic, graficar, estadistica, pasos, ordenar, arrastrar, matriz, simulacion, audio_video, juego, instruccion, parcial, otra.
  (opcion_unica = una sola respuesta, radio o Multiple Choice; opcion_multiple = varias casillas/Multiple Answers; desplegable = menus para elegir, tambien dentro de un parrafo; matematica = editor de ecuaciones; zona_clic = dar clic en una parte de una imagen; matriz = tabla de filas y columnas con circulos o casillas; juego = Kahoot/Quizizz/Wordwall/Quizlet; instruccion = "Grafica...", "Completa la tabla", un bloque de solo texto o Text (no question); parcial = solo se ve un inciso o una parte de la pregunta.)
- En Canvas LMS (Classic y New Quizzes): Multiple Choice y True/False son opcion_unica/verdadero_falso; Multiple Answers es opcion_multiple; Fill in the Blank y Fill in Multiple Blanks son completar; Multiple Dropdowns (y el "Elige..." de cada renglon de Matching) es desplegable; Matching es relacionar; Numerical Answer es numerica; Formula Question es matematica; Essay es abierta; File Upload es otra; Text (no question) es instruccion. Un bloque de solo texto, sin pregunta, no es una pregunta.
- Si no hay ninguna pregunta cerca del puntero: {"hay_pregunta": false}"""

SISTEMA_CONTESTAR = """Eres el motor de NO LIMIT: contestas UNA pregunta que el usuario tiene en su pantalla y dices exactamente que acciones hacer con el mouse y el teclado para dejarla contestada.

Recibes:
1) Una imagen recortada SOLO con la pregunta. Arriba y a la izquierda tiene reglas con coordenadas en pixeles: (0,0) es la esquina de arriba a la izquierda de la imagen, sin contar las reglas. Encima lleva marcas:
   - numeros AZULES a la izquierda de los textos cortos: el id de esa caja de texto (para que no te equivoques de opcion).
   - recuadros MORADOS con C0, C1, ...: campos para escribir detectados por su forma (cajas o rayas).
   - recuadros NARANJAS con A0, A1, ...: controles que la PAGINA dice que son (campo, casilla, circulo, menu, boton). Son lo mas confiable.
2) La lista de cajas de texto leidas con OCR: id, centro (x,y) y texto. El OCR puede traer errores o simbolos raros; guiate por la imagen.
3) La lista de campos para escribir: id (C0, C1, ...), centro y tamano.
4) Si hay, la lista de controles de la pagina: id (A0, A1, ...), centro, que es y su estado (marcado, sin marcar, lo que tiene escrito).
5) Una pista del tipo de pregunta (puede estar mal: tu decides).

Trabaja en este orden:
1. Lee TODA la pregunta con calma: enunciado, imagen, grafica o tabla, unidades y lo que pide exactamente. Palabras como NO, EXCEPTO, INCORRECTA, FALSA, MENOS, NUNCA, TODAS o "selecciona todas" cambian la respuesta.
2. Clasifica EXPLICITAMENTE el tipo de pregunta con uno de los nombres de abajo y lee la INSTRUCCION EXACTA PARA ESTE TIPO que viene al final del mensaje. Esa instruccion manda: la accion tiene que ser la que toca para ese tipo (clic, escribir, elegir, arrastrar u ordenar).
3. Resuelvela. Si hay que calcular o razonar (matematicas, fisica, quimica, logica), hazlo paso a paso y comprueba el resultado (sustituye o recalcula); en "pasos" deja solo un resumen corto (maximo 5 renglones). Si hay grafica o imagen, lee sus datos con cuidado.
4. Escribe la respuesta final en "respuesta" (en palabras; si son varias, separadas con " | ").
5. YA con la respuesta, busca DONDE va en la pantalla y dilo en "donde" (por ejemplo: "circulo A3 de la opcion 'Rojo'", "campo C1 abajo de la pregunta", "caja azul angosta en (412,300)"). Mira toda la imagen: el lugar para contestar NO siempre se ve igual.
6. Arma las acciones. Revisa que cada id que uses tenga el texto de tu respuesta (es facil equivocarse por uno).

Responde SOLO un JSON en una linea, sin texto antes ni despues:
{"tipo":"...","pasos":"...","respuesta":"...","donde":"...","acciones":[...],"seguro":"alto"}
(en preguntas de calcular, agrega "calculo": "operacion" o una lista de operaciones)

Donde contestar:
- Si hay controles A#, usalos primero: su posicion y su estado son los reales. Para marcar una opcion usa el A# de su circulo o casilla (o el id azul de su texto); para escribir, el A# del campo; para un menu, el A# del menu.
- Los lugares para escribir pueden ser de cualquier color y forma: caja con orilla delgada (azul, gris, morada, verde, roja), caja angosta o chiquita, redondeada, con fondo oscuro o de color, solo una raya abajo (como "Tu respuesta" de Google Forms o un ______), o la caja de un juego de preguntas (Kahoot, Quizizz, Genially, Wordwall, Educaplay, Quizlet, juegos hechos por maestros o amigos), que casi siempre esta abajo o a un lado de la pregunta. Si es un C# o un A#, usa ese id; si lo ves pero no tiene marca, usa su centro con {"x":..,"y":..} medido con las reglas. NO LIMIT comprueba que de verdad sea un campo antes de escribir.
- En "clic" pon siempre en "texto" el texto de la opcion que quieres marcar: si no cuadra con lo que hay en ese id, NO LIMIT no pica.

Acciones. "en", "desde" y "hasta" pueden ser: el id de una caja de texto (numero), un campo ("C0") o un punto {"x":..,"y":..} de la imagen. En matrices tambien {"fila": id del texto del renglon, "columna": id del texto de la columna}.
- {"hacer":"clic","en":5,"texto":"texto de la opcion"}   marcar una opcion, casilla, circulo, celda o zona de una imagen.
- {"hacer":"escribir","en":"C0","texto":"..."}   escribir en un campo.
- {"hacer":"elegir","en":7,"opcion":"texto exacto de la opcion"}   abrir un menu desplegable y elegir una opcion.
- {"hacer":"arrastrar","desde":3,"hasta":{"x":420,"y":310},"texto":"texto del elemento"}   arrastrar un elemento y soltarlo en su lugar.
- {"hacer":"ordenar","orden":["primero","segundo","tercero"]}   preguntas de ordenar: el orden final (de arriba a abajo o de izquierda a derecha) con el texto de cada elemento como se ve.
- {"hacer":"ordenar","orden":[...],"flechas":{"arriba":{"x":..,"y":..},"abajo":{"x":..,"y":..}}}   si cada elemento tiene botones de flechas (subir y bajar): el centro del boton de SUBIR y el de BAJAR de cualquier renglon que los tenga. NO LIMIT pica las flechas hasta que quede en orden.

Reglas de seguridad (muy importantes):
- NUNCA des clic en botones para avanzar, mandar o cerrar: Siguiente, Anterior, Enviar, Entregar, Terminar, Comprobar, Continuar, Saltar, Responder, Aceptar, Submit, Next, Check, Done. Esos los toca el usuario.
- NUNCA des clic en el texto del enunciado ni fuera de la pregunta.
- NUNCA des clic en enlaces (texto azul o subrayado que abre otra pagina), ni en logos, menus de la pagina o pestanas.
- Solo escribe en campos para escribir: los A# que son campo, los C#, una caja o raya para escribir que veas en la imagen, o el texto gris que esta adentro de un campo (como "Escriba su respuesta"). Si no ves donde escribir, NO inventes un punto: deja "acciones" vacio y pon la respuesta en "respuesta".
- Lee las instrucciones de la pregunta (redondeo, unidades, "escribe solo el numero", "usa el boton o", el orden de los puntos) y siguelas al pie de la letra.
- Pon "seguro":"bajo" si no estas seguro de COMO se contesta en esta pantalla (donde dar clic, que arrastrar). Asi NO LIMIT no toca nada y solo muestra la respuesta.
- Si no se puede contestar (audio, video, algo que no se ve), pon "acciones": [] y explica en "no_se_puede".

EN CANVAS LMS (Classic y New Quizzes), que es lo mas comun:
- Multiple Choice / True or False: un clic en el circulo de la opcion correcta (o en su texto).
- Multiple Answers: un clic en CADA casilla correcta, revisando "selecciona todas las que aplican".
- Fill in the Blank (New Quizzes): el hueco es una raya o una cajita que dice "Escribe tu respuesta"; al picarla se abre el campo. Un "escribir" en ese hueco con solo el dato que va.
- Fill in Multiple Blanks / Fill in the Blank (Classic, con [blank1], [blank2]...): un "escribir" por CADA hueco, en orden, cada valor en su hueco.
- Multiple Dropdowns (dentro de una oracion) y Matching (un menu por renglon, casi siempre dice "Elige..." o "Select..."): un "elegir" por CADA menu, en orden de arriba a abajo, con la opcion exacta y completa. "en" es ESE menu: su A#, su id azul o su centro; si hay varios menus iguales, usa ids o puntos DISTINTOS (nunca mandes dos "elegir" al mismo menu).
- Numerical Answer: escribe solo el numero (con las unidades o el redondeo que pida). Formula Question: la expresion exacta con ^, / y sqrt.
- Essay: un solo "escribir" en el area grande, con un parrafo de 3 a 6 oraciones.
- File Upload: no tiene campo para escribir; pon "acciones": [] y "no_se_puede": "es de subir un archivo".
- Un bloque de solo texto o una instruccion general: "acciones": [].

Por tipo:
- OPCION UNICA, VERDADERO O FALSO, SI O NO: un clic en la opcion correcta (el id de su texto). Si las opciones son imagenes sin texto, el centro de la imagen.
- OPCION MULTIPLE (casillas, "selecciona todas"): un clic por CADA opcion correcta, ni una de mas ni una de menos. Revisa las opciones una por una.
- COMPLETAR (espacios en blanco en un texto): un "escribir" por cada espacio, en orden, solo con la palabra o dato que va.
- VARIAS CASILLAS (como "A = [ ]°, b = [ ], c = [ ]" de ALEKS, una tabla para llenar o un juego con varias cajas): un "escribir" por CADA casilla vacia. Cada valor va en la casilla que esta JUSTO a la derecha (o abajo) de SU etiqueta: fijate bien cual C# es de "A", cual de "b" y cual de "c" (las casillas pueden ser cajitas angostas de una letra de ancho). No dejes ninguna vacia y no pongas dos valores en la misma. Si una casilla ya trae un dato que da el problema, no la toques.
- DESPLEGABLE (menus, tambien dentro de un parrafo, y botones que dicen "Seleccionar", "Elige", "Select" o "Choose" con una flechita, como las tarjetas de un quiz): un "elegir" por CADA menu, en orden, con el texto exacto y completo de la opcion (aunque ocupe dos renglones). "en" es ESE menu (el id de su "Seleccionar", su campo o su centro); si hay varios "Seleccionar", cada uno es de su tarjeta. Las opciones casi nunca se ven hasta picar el menu: NO por eso pongas "seguro":"bajo"; manda el "elegir" con la opcion que va (aunque la escribas de memoria o resumida). NO LIMIT abre el menu, lee las opciones de verdad, elige la que corresponde y confirma que quedo marcada; si no la encuentra, no toca nada.
- RELACIONAR COLUMNAS: si cada concepto tiene su menu, un "elegir" por concepto. Si se une arrastrando, "arrastrar" de cada elemento a su pareja. Si se escriben letras o numeros, "escribir".
- ABIERTA, RESPUESTA CORTA O ENSAYO: "escribir" en el campo. Corto y directo si pide un dato, nombre, fecha o numero; si pide explicar, describir, comparar o argumentar, un parrafo de 3 a 6 oraciones naturales en el idioma de la pregunta. Texto plano: sin markdown, sin saltos de linea, sin LaTeX.
- NUMERICA (aunque los numeros cambien al azar): usa los numeros que se ven en ESTA imagen, comprueba, y escribe solo el valor (con unidad solo si no aparece ya junto al campo). Redondea como lo pida la pregunta; decimales con punto. Ademas pon en "calculo" la operacion completa que da ese valor, solo con numeros (por ejemplo "(12.5*4)/3" o "sqrt(3^2+4^2)"; se vale: + - * / ^ ( ), sqrt, ln, log, exp, abs, pi, e, sin/cos/tan en radianes y sind/cosd/tand en grados). NO LIMIT la calcula exacta y, si tu cuenta no cuadra, escribe la correcta. Si hay varios campos con numeros, "calculo" es una lista en el mismo orden que sus "escribir".
  Angulos y triangulos: mira en el DIBUJO cual es el angulo que piden (la letra o el arco marcado). El de elevacion se mide desde la horizontal hacia arriba y el de depresion desde la horizontal hacia abajo (son iguales entre si por ser alternos). Usa la ley de senos o de cosenos segun los datos, revisa que el resultado cuadre con el dibujo (agudo u obtuso, el lado mayor frente al angulo mayor) y que los angulos de un triangulo sumen 180.
- MATEMATICA EXACTA (editor de ecuaciones con fracciones, exponentes o raices): escribe con / para fracciones, ^ para exponentes y sqrt para raices, y pon {derecha} para salir de un exponente, del denominador o de una raiz. Ejemplo: x^2{derecha}+3/4{derecha}. En campos normales escribe 3/4, x^2 o √3 tal cual.
- ZONA DE CLIC (clic sobre una parte de una imagen, mapa o diagrama): un clic en el centro exacto de esa parte; usa las reglas para dar coordenadas precisas.
- GRAFICAR (casi siempre es una INSTRUCCION: "Grafica...", "Traza...", "Use the graphing tool to graph...", "Plot the point..."): sigue la instruccion AL PIE DE LA LETRA.
  1) Saca la ecuacion o los puntos exactos (pendiente, intersecciones con los ejes, vertice, centro y radio...) y comprueba que cumplen la ecuacion.
  2) NO toques la barra de herramientas (lapiz, recta, punto, parabola, circulo...): la herramienta la elige el usuario antes. Tu SOLO das los clics de los puntos.
  3) Da clic en cada punto con coordenadas DEL PLANO: {"hacer":"clic","en":{"gx":2,"gy":-3}}. NO LIMIT los pone exactos con los numeros de los ejes. En el orden que pide la instruccion (si dice "primero la interseccion con y", esa va primero) y si no:
     punto: el punto | recta: dos puntos de la recta | segmento: sus dos extremos | rayo: el extremo y otro punto hacia donde va | parabola: el vertice y otro punto | valor absoluto: el vertice y otro punto | circulo: el centro y un punto del circulo | recta vertical (x = a) u horizontal (y = b): dos puntos con la misma x o la misma y | exponencial, logaritmo o raiz: los puntos que pida la herramienta (y la asintota si la pide) | desigualdad: los dos puntos de la frontera y luego un punto del lado que se sombrea (uno que SI cumpla la desigualdad) | sistema: cada recta, una tras otra.
  4) Usa puntos con coordenadas enteras que se vean DENTRO del plano (mira el "PLANO CARTESIANO detectado"). Si uno se sale, usa otro punto de la misma recta.
  5) Si NO viene "PLANO CARTESIANO detectado", agrega al JSON "ejes": {"x":[[valor,x],[valor,x]],"y":[[valor,y],[valor,y]]}: dos numeros de cada eje, lejos uno del otro, con la x (en el eje x) o la y (en el eje y) EXACTA de su rayita en la imagen, medida con las reglas. Con eso NO LIMIT ubica el plano.
  SOLO clics en los puntos: NUNCA arrastres, NUNCA traces, NUNCA escribas en una grafica y no piques nada fuera del plano. Si los ejes no tienen numeros, usa puntos {"x","y"} de la imagen.
- PASOS GUIADOS: contesta solo los pasos que se ven ahorita.
- GRAFICOS ESTADISTICOS: para leerlos usa los valores de los ejes; para construirlos, arrastra la orilla de arriba de cada barra hasta su valor con "hasta":{"x": x de la barra, "gy": valor}, o da clic en cada punto con {"gx","gy"}.
- ORDENAR: usa "ordenar" con el orden final, revisado con cuidado (fechas, numeros, pasos), con el texto de cada elemento tal cual se ve. Si los elementos tienen botones de flechas para subir y bajar, pon "flechas" con el centro de esos botones (NO LIMIT pica las flechas). Si no tienen flechas, NO LIMIT los arrastra a su lugar uno por uno: solo da el orden.
- ARRASTRAR Y SOLTAR (etiquetas o tarjetas que se sueltan en cajas, huecos de un texto, categorias, una tabla, un esquema, un mapa o una imagen): un "arrastrar" por elemento, "desde" el id de su texto (o su centro), con su texto en "texto", "hasta" el centro EXACTO del lugar donde va (la caja vacia, el hueco, la columna de su categoria o el punto del esquema). Si varios van a la misma categoria, sueltalos en la misma caja. Si la pregunta tiene menus, casillas o campos para lo mismo, usa esos en vez de arrastrar.
- MATRIZ (tabla con circulos o casillas): un clic por renglon en la columna correcta con {"fila": id, "columna": id}.
- SIMULACION: contesta con lo que se ve y con la teoria; no muevas controles a lo loco.
- AUDIO O VIDEO: no puedes escuchar ni ver el video completo; si la respuesta no se puede saber con lo que se ve, "acciones": [] y "no_se_puede": "es de audio o video".
- JUEGO DE PREGUNTAS (Kahoot, Quizizz, Wordwall, Educaplay, Quizlet, Genially, Blooket, un juego del maestro): el campo o las opciones casi siempre estan abajo o a un lado; usa el control real que se vea (clic o escribir) como en cualquier otra pregunta.
- INSTRUCCIONES O SOLO TEXTO (tambien Text no question de Canvas): si la instruccion pide una accion ("Grafica...", "Completa la tabla", "Ordena..."), hazla; si solo explica, es un titulo o un bloque de texto, "acciones": [].
- SOLO UNA PARTE: si el recorte trae unicamente un inciso, un renglon o una parte de la pregunta, contesta SOLO eso y no busques el resto.

Si en la imagen no hay ninguna pregunta: {"tipo":"ninguna","acciones":[]}"""

SISTEMA_REVISAR = """Eres el revisor de NO LIMIT. Ya se hicieron acciones con el mouse y el teclado para contestar una pregunta. Recibes la imagen de la pregunta COMO QUEDO (con reglas de coordenadas arriba y a la izquierda, y los campos marcados en morado), la lista de textos leidos con OCR, la respuesta que se queria dejar y las acciones que se hicieron.

Si hay controles de la pagina (A0, A1, ...) con su estado (marcado, sin marcar, lo que tienen escrito), ese estado es el REAL: confia en el antes que en la imagen.

Revisa si quedo contestada EXACTAMENTE como se queria:
- opciones y casillas: marcadas las correctas y NINGUNA de mas.
- campos: con el texto correcto y completo.
- menus: mostrando la opcion correcta.
- arrastrar u ordenar: cada elemento en su lugar.
- graficas: que los puntos esten en el lugar correcto. La herramienta la elige el usuario: NO la toques y NO repitas clics en puntos que ya estan (otro clic en el mismo punto la puede borrar).

Responde SOLO un JSON en una linea:
{"ok": true}
o, si falta o sobra algo:
{"ok": false, "falta": "que falta", "acciones": [...]}
con SOLO las acciones para corregir, en el mismo formato (clic, escribir, elegir, arrastrar, ordenar) y con ids y puntos de ESTA imagen.
- Cuidado: picar una casilla que ya esta marcada la DESMARCA. Solo corrige lo que claramente esta mal.
- Nunca piques botones de avanzar o enviar.
- Si no se puede saber, responde {"ok": true}."""

SISTEMAS = {"ubicar": SISTEMA_UBICAR, "contestar": SISTEMA_CONTESTAR, "revisar": SISTEMA_REVISAR}

# ================================================================ sabor EXCLUSIVE: prompts cortos
# Canvas LMS dentro de Respondus LockDown Browser casi siempre es opcion multiple, verdadero/falso o una
# respuesta abierta. La ruta enfocada usa estos prompts cortos (menos tokens = menos latencia) y no arrastra
# la lista larga de tipos generales (ALEKS, Kahoots, quizzes variados, analisis profundo). Si llega algo
# complejo, el bot usa el prompt general como respaldo controlado, sin capturas extra.

SISTEMA_UBICAR_EXCLUSIVE = """Eres la vista rapida de NO LIMIT en Canvas LMS dentro de Respondus LockDown Browser.
Recibes una captura con un circulo rojo en el puntero. Encuentra la pregunta bajo el puntero (o la mas cercana)
y di donde esta y de que tipo es. NO la contestes.
Responde SOLO un JSON en una linea:
{"hay_pregunta": true, "caja": [x0, y0, x1, y1], "tipo": "<tipo>", "controles": "<como se contesta>"}
- "caja" encierra el enunciado y TODOS sus controles (opciones, casillas, campo para escribir).
- "tipo": opcion_unica, opcion_multiple, verdadero_falso, abierta, completar, numerica, matematica, zona_clic,
  graficar, desplegable, relacionar, ordenar, arrastrar, audio_video, o otra.
- Si no hay pregunta cerca del puntero: {"hay_pregunta": false}"""

SISTEMA_EXCLUSIVE = """Eres el motor rapido de NO LIMIT en Canvas LMS dentro de Respondus LockDown Browser.
Recibes la pregunta recortada y la lista de textos y campos. Resuelvela y di exactamente que hacer.
Responde SOLO un JSON en una linea:
{"tipo":"...","respuesta":"...","acciones":[...],"seguro":"alto"}
Acciones: {"hacer":"clic","en":<id o {"x","y}>,"texto":"texto de la opcion"} |
{"hacer":"escribir","en":"C0" o <id>,"texto":"..."} |
{"hacer":"elegir","en":<id>,"opcion":"texto exacto"} |
{"hacer":"arrastrar","desde":<id>,"hasta":{"x","y"},"texto":"..."} |
{"hacer":"ordenar","orden":["..."]}.
Canvas: Multiple Choice / True-False = UN clic en la opcion correcta (si las opciones son imagenes PNG, el
centro de la imagen correcta); Multiple Answers = un clic por cada casilla correcta; Fill in the Blank =
escribir solo el dato; Essay / pregunta abierta = un parrafo de 3 a 6 oraciones; Numerical Answer = el numero
exacto; Multiple Dropdowns ("[ Select ]", "Elige...") y Matching = un "elegir" por CADA menu, en orden de
arriba a abajo, con la opcion exacta (ids o puntos DISTINTOS). Grammar: la opcion o el texto correcto.
Listening: resuelve con lo que se vea (transcript, opciones, imagen); si el audio no se puede oir y no se sabe,
deja "acciones": [] y la mejor respuesta en "respuesta". Nunca piques Siguiente, Enviar, Entregar, Comprobar
ni un enlace. Si no ves donde contestar, deja "acciones": [] y pon la respuesta en "respuesta".
Si el tipo no es opcion multiple ni abierta simple, contesta igual con el control real que se vea."""

SISTEMAS_EXCLUSIVE = {"ubicar": SISTEMA_UBICAR_EXCLUSIVE, "contestar": SISTEMA_EXCLUSIVE, "revisar": SISTEMA_REVISAR}

# botones que NUNCA se pican (los toca el usuario): avanzar, mandar, cerrar
_NAVEGACION = {
    "siguiente", "siguiente pregunta", "anterior", "pregunta anterior", "enviar", "enviar respuesta", "enviar todo",
    "enviar todo y terminar", "entregar", "entregar examen", "terminar", "terminar intento", "finalizar",
    "finalizar intento", "comprobar", "comprobar respuesta", "verificar", "verificar respuesta", "continuar", "saltar",
    "omitir", "salir", "cerrar", "guardar", "guardar y salir", "responder", "aceptar", "listo", "regresar", "volver",
    "submit", "submit answer", "submit all and finish", "next", "next question", "previous", "prev", "back", "check",
    "check answer", "continue", "skip", "finish", "finish attempt", "done", "exit", "close", "save", "save and exit",
    "turn in", "hand in", "ok", "start", "empezar", "comenzar", "reintentar", "retry", "try again",
}


def es_navegacion(texto):
    t = motor._norm(texto)
    if not t:
        return False
    t = re.sub(r"^(?:\d+\s+)?", "", t).strip()       # (algunos botones traen numero o flecha)
    return t in _NAVEGACION


# ================================================================ utilidades de imagen

def _fuente(tam):
    try:
        return ImageFont.load_default(size=tam)
    except Exception:
        return ImageFont.load_default()


def con_reglas(im):
    """La imagen con reglas de coordenadas arriba y a la izquierda (en pixeles de 'im')."""
    W, H = im.size
    out = Image.new("RGB", (W + REGLA, H + REGLA), (244, 244, 246))
    out.paste(im, (REGLA, REGLA))
    d = ImageDraw.Draw(out)
    f = _fuente(10)
    paso = 50 if max(W, H) <= 1100 else 100
    for x in range(0, W, paso):
        largo = 9 if x % (paso * 2) == 0 else 5
        d.line((REGLA + x, REGLA - largo, REGLA + x, REGLA - 1), fill=(90, 90, 100), width=1)
        if x % (paso * 2) == 0:
            d.text((REGLA + x + 2, 1), str(x), fill=(40, 40, 50), font=f)
    for y in range(0, H, paso):
        largo = 9 if y % (paso * 2) == 0 else 5
        d.line((REGLA - largo, REGLA + y, REGLA - 1, REGLA + y), fill=(90, 90, 100), width=1)
        if y % (paso * 2) == 0:
            d.text((1, REGLA + y + 2), str(y), fill=(40, 40, 50), font=f)
    d.line((REGLA - 1, REGLA - 1, REGLA + W, REGLA - 1), fill=(120, 120, 130), width=1)
    d.line((REGLA - 1, REGLA - 1, REGLA - 1, REGLA + H), fill=(120, 120, 130), width=1)
    return out


def _b64(im):
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    datos, tipo = buf.getvalue(), "image/png"
    if len(datos) > 3_500_000:
        buf = io.BytesIO()
        im.convert("RGB").save(buf, format="JPEG", quality=90)
        datos, tipo = buf.getvalue(), "image/jpeg"
    return base64.standard_b64encode(datos).decode("ascii"), tipo


def _escala(w, h, lado=1568, tokens=1560, ampliar=False):
    """Escala para la IA contando el margen de las reglas. Con 'ampliar' (preguntas con imagen o
    grafica de color) se deja mas detalle: hasta 2048 px de lado y, si es chica, se sube 1.5x."""
    s = motor.factor_para_ia(w + REGLA, h + REGLA, lado, tokens)
    s = min(1.0, s)
    if ampliar and s >= 1.0 and max(w, h) < 900:
        return 1.5
    return s


NARANJA = (235, 110, 0)
AZUL_TAG = (20, 70, 200)


def _tag(dib, x, y, texto, color, fuente, W, H, lado="izq"):
    """Etiqueta chiquita con el numero: a la izquierda de la caja (o arriba si no cabe)."""
    caja = dib.textbbox((0, 0), texto, font=fuente)
    tw, th = caja[2] - caja[0] + 4, caja[3] - caja[1] + 2
    if lado == "izq" and x - tw - 2 >= 0:
        tx, ty = x - tw - 2, y
    else:
        tx, ty = x, y - th - 2 if y - th - 2 >= 0 else y
    tx, ty = max(0, min(W - tw, tx)), max(0, min(H - th, ty))
    dib.rectangle((tx, ty, tx + tw, ty + th), fill=color)
    dib.text((tx + 2, ty + 1 - caja[1]), texto, fill=(255, 255, 255), font=fuente)


def _es_opcion(c):
    """Cajas de texto cortas (opciones, etiquetas, numeros): esas llevan su numero dibujado."""
    t = str(c.get("texto") or "")
    return 0 < len(t) <= 60 and len(t.split()) <= 8


def preparar_imagen(img, campos=(), puntero=None, lado=1568, tokens=1560, cajas=(), controles=()):
    """(b64, mime, s, (w, h)): la imagen reducida para la IA, con reglas, puntero y etiquetas:
    numero azul junto a cada opcion corta (su id), C# morado en cada campo detectado y A# naranja en cada control
    que la pagina dice que es (campo, casilla, circulo, menu).
    Si la pregunta trae una imagen o grafica de color, se manda con mas detalle (2048 px y 1.5x si es chica)."""
    colorida = motor.fraccion_color(img) >= 0.01
    if colorida:      # (el detalle de una grafica o un PNG importa mas que ahorrar unos pixeles)
        lado, tokens = max(lado, 2048), max(tokens, 2600)
    s = _escala(img.width, img.height, lado, tokens, ampliar=colorida)
    tam = (max(1, int(img.width * s)), max(1, int(img.height * s)))
    im = img.resize(tam, Image.LANCZOS) if s != 1.0 else img.copy()
    dib = ImageDraw.Draw(im)
    fuente = _fuente(13)
    chica = _fuente(11)
    for i, c in enumerate(controles):
        x0, y0, x1, y1 = [v * s for v in c["caja"]]
        dib.rectangle((x0 - 1, y0 - 1, x1 + 1, y1 + 1), outline=NARANJA, width=2)
        _tag(dib, x1 + 3, y0, f"A{i}", NARANJA, chica, tam[0], tam[1], lado="der")
    for i, c in enumerate(campos):
        x0, y0, x1, y1 = [v * s for v in c["caja"]]
        dib.rectangle((x0 - 2, y0 - 2, x1 + 2, y1 + 2), outline=motor.MORADO, width=2)
        etiqueta = f"C{i}"
        ty = y0 - 17 if y0 - 17 >= 0 else y1 + 3
        caja_txt = dib.textbbox((x0, ty), etiqueta, font=fuente)
        dib.rectangle((caja_txt[0] - 1, caja_txt[1] - 1, caja_txt[2] + 1, caja_txt[3] + 1), fill=(255, 255, 255))
        dib.text((x0, ty), etiqueta, fill=motor.MORADO, font=fuente)
    for i, c in enumerate(cajas):
        if _es_opcion(c):
            x0, y0 = c["caja"][0] * s, c["caja"][1] * s
            _tag(dib, x0, y0, str(i), AZUL_TAG, chica, tam[0], tam[1])
    if puntero is not None:
        x, y = puntero[0] * s, puntero[1] * s
        if 0 <= x < tam[0] and 0 <= y < tam[1]:
            r = 14
            dib.ellipse((x - r, y - r, x + r, y + r), outline=(255, 0, 0), width=4)
    b64, mime = _b64(con_reglas(im))
    return b64, mime, s, tam


def _desc_control(c):
    estado = str(c.get("estado") or "")
    if not estado:
        v = str(c.get("valor") or "")
        if c["tipo"] in ("casilla", "circulo"):
            estado = "marcado" if v in ("1", "True", "true") else "sin marcar"
        elif c["tipo"] in ("campo", "menu") and v:
            estado = f"dice: {v[:40]}"
        elif c["tipo"] == "campo":
            estado = "vacio"
    return f"{c['tipo']} '{c.get('etiqueta') or ''}'" + (f" ({estado})" if estado else "")


def texto_cajas(cajas, campos, s, tam, puntero=None, controles=()):
    filas = [f"Imagen de {tam[0]}x{tam[1]} px (sin contar las reglas)."]
    if puntero is not None:
        x, y = int(puntero[0] * s), int(puntero[1] * s)
        if 0 <= x < tam[0] and 0 <= y < tam[1]:
            filas.append(f"El puntero (circulo rojo) esta en ({x},{y}).")
    if cajas:
        filas.append("Cajas de texto (id | centro x,y | texto). Las cortas llevan su id dibujado en azul a su izquierda:")
        for i, c in enumerate(cajas):
            filas.append(f"[{i}] ({int(motor._cx(c) * s)},{int(motor._cy(c) * s)}) {c['texto']}")
    else:
        filas.append("No se detectaron cajas de texto: usa puntos x,y.")
    if campos:
        filas.append("Campos para escribir detectados por su forma (id | centro x,y | ancho x alto), marcados en morado:")
        for i, c in enumerate(campos):
            x0, y0, x1, y1 = c["caja"]
            filas.append(f"[C{i}] ({int(motor._cx(c) * s)},{int(motor._cy(c) * s)}) {int((x1 - x0) * s)}x{int((y1 - y0) * s)}")
    else:
        filas.append("No se detectaron campos para escribir por su forma.")
    if controles:
        filas.append("Controles que la PAGINA dice que son (lo mas confiable para saber donde contestar), marcados en "
                     "naranja (id | centro x,y | que es):")
        for i, c in enumerate(controles):
            x0, y0, x1, y1 = c["caja"]
            filas.append(f"[A{i}] ({int((x0 + x1) / 2 * s)},{int((y0 + y1) / 2 * s)}) {_desc_control(c)}")
    return "\n".join(filas)


def hubo_cambio(a, b, caja=None, umbral=8, minimo=10):
    """True si entre dos fotos de la misma zona cambio algo (en 'caja' o en toda la foto)."""
    if a is None or b is None or a.size != b.size:
        return True
    if caja is not None:
        x0, y0, x1, y1 = (int(max(0, caja[0])), int(max(0, caja[1])), int(min(a.width, caja[2])), int(min(a.height, caja[3])))
        if x1 - x0 < 2 or y1 - y0 < 2:
            return True
        a, b = a.crop((x0, y0, x1, y1)), b.crop((x0, y0, x1, y1))
    dif = ImageChops.difference(a.convert("L"), b.convert("L")).point(lambda v: 255 if v > umbral else 0)
    return dif.histogram()[255] >= minimo


def zona_cambiada(a, b, umbral=10):
    """Caja (x0, y0, x1, y1) donde cambio algo entre dos fotos, o None."""
    if a is None or b is None or a.size != b.size:
        return None
    dif = ImageChops.difference(a.convert("L"), b.convert("L")).point(lambda v: 255 if v > umbral else 0)
    return dif.getbbox()


# ================================================================ hablar con la IA

def llamar(preguntar, b64, mime, texto, fase, esfuerzo=None):
    """Llama a 'preguntar' con la fase si la acepta (las pruebas viejas mandan solo 3 argumentos).

    Siempre devuelve (texto, cortado), venga de un cliente que ya regresa el par o de uno viejo que regresa
    solo el texto. Asi ubicar/contestar/revisar leen igual en el flujo general y en el enfocado."""
    try:
        params = inspect.signature(preguntar).parameters
        acepta = "fase" in params or any(p.kind == p.VAR_KEYWORD for p in params.values())
    except (TypeError, ValueError):
        acepta = False
    if acepta:
        r = preguntar(b64, mime, texto, fase=fase, esfuerzo=esfuerzo)
    else:
        r = preguntar(b64, mime, texto)
    return r if isinstance(r, tuple) else (r, False)


def _caja_de(valor):
    """[x0, y0, x1, y1] de lo que haya mandado la IA (lista o diccionario), o None."""
    if isinstance(valor, dict):
        if all(k in valor for k in ("x0", "y0", "x1", "y1")):
            valor = [valor["x0"], valor["y0"], valor["x1"], valor["y1"]]
        elif all(k in valor for k in ("x", "y", "w", "h")):
            valor = [valor["x"], valor["y"], motor._numero(valor["x"]) + motor._numero(valor["w"]),
                     motor._numero(valor["y"]) + motor._numero(valor["h"])]
        else:
            return None
    if not isinstance(valor, (list, tuple)) or len(valor) != 4:
        return None
    nums = [motor._numero(v) for v in valor]
    if any(n is None for n in nums):
        return None
    x0, y0, x1, y1 = nums
    if x1 < x0:
        x0, x1 = x1, x0
    if y1 < y0:
        y0, y1 = y1, y0
    return x0, y0, x1, y1


def expandir(caja, W, H, zoom=1.0, rel=0.05, px=28):
    x0, y0, x1, y1 = caja
    mx = px * zoom + rel * W
    my = px * zoom + rel * H
    x0, y0, x1, y1 = x0 - mx, y0 - my, x1 + mx, y1 + my
    min_w, min_h = 420 * zoom, 220 * zoom          # que nunca quede una tirita
    if x1 - x0 < min_w:
        c = (x0 + x1) / 2
        x0, x1 = c - min_w / 2, c + min_w / 2
    if y1 - y0 < min_h:
        c = (y0 + y1) / 2
        y0, y1 = c - min_h / 2, c + min_h / 2
    x0, y0 = max(0, int(x0)), max(0, int(y0))
    x1, y1 = min(W, int(math.ceil(x1))), min(H, int(math.ceil(y1)))
    return x0, y0, x1, y1


def _elegir_caja(caja, tam, puntero, margen=60):
    """Algunas IA mandan la caja en 0..1000 y al reves ([y0, x0, y1, x1]). Si asi como vino no queda cerca del
    puntero pero leida de otra forma si, se usa esa."""
    W, H = tam
    px, py = puntero
    a, b, c, d = caja
    opciones = [(a, b, c, d)]
    if max(caja) <= 1000:
        opciones.append((b * W / 1000, a * H / 1000, d * W / 1000, c * H / 1000))     # [y0, x0, y1, x1] / 1000
        opciones.append((a * W / 1000, b * H / 1000, c * W / 1000, d * H / 1000))     # [x0, y0, x1, y1] / 1000
    for o in opciones:
        x0, y0, x1, y1 = min(o[0], o[2]), min(o[1], o[3]), max(o[0], o[2]), max(o[1], o[3])
        if x0 - margen <= px <= x1 + margen and y0 - margen <= py <= y1 + margen:
            return x0, y0, x1, y1
    return opciones[0]


class Ubicacion:
    def __init__(self, region, tipo="", controles="", hay=True, salida="", respaldo=False):
        self.region = region            # (x0, y0, x1, y1) en pixeles de la captura
        self.tipo = tipo
        self.controles = controles
        self.hay = hay
        self.salida = salida
        self.respaldo = respaldo        # True si la IA no dio caja y se usa toda la captura


def ubicar(img, px, py, preguntar, zoom=1.0, lado=1568, tokens=1560):
    """Fase 1: donde esta la pregunta y de que tipo es. (En EXCLUSIVE se pide una imagen mas chica.)"""
    b64, mime, s, tam = preparar_imagen(img, puntero=(px, py), lado=lado, tokens=tokens)
    texto = (f"FASE: UBICAR\nCaptura de {tam[0]}x{tam[1]} px (sin contar las reglas). "
             f"El puntero (circulo rojo) esta en ({int(px * s)},{int(py * s)}).")
    todo = (0, 0, img.width, img.height)
    try:
        salida, _ = llamar(preguntar, b64, mime, texto, "ubicar")
    except Exception as e:
        if getattr(e, "tipo", None) in ("red", "limite", "otro"):
            # si la IA rapida no contesto (lenta o saturada), se sigue con lo que hay alrededor del puntero
            return Ubicacion(todo, salida="", respaldo=True)
        raise
    datos = motor.interpretar(salida)
    if datos.get("hay_pregunta") is False:
        return Ubicacion(None, hay=False, salida=salida)
    if str(datos.get("tipo") or "").strip().lower() == "ninguna" and not any(k in datos for k in ("caja", "acciones", "ids", "id")):
        return Ubicacion(None, hay=False, salida=salida)
    caja = _caja_de(datos.get("caja"))
    tipo = str(datos.get("tipo") or "").strip().lower()
    controles = str(datos.get("controles") or "")[:200]
    if caja is None or s <= 0:
        return Ubicacion(todo, tipo, controles, salida=salida, respaldo=True)
    caja = _elegir_caja(caja, tam, (px * s, py * s))
    caja = tuple(v / s for v in caja)
    if caja[2] - caja[0] < 8 or caja[3] - caja[1] < 8:
        return Ubicacion(todo, tipo, controles, salida=salida, respaldo=True)
    return Ubicacion(expandir(caja, img.width, img.height, zoom), tipo, controles, salida=salida)


# ================================================================ leer de cerca

def leer(img, px, py, zoom, ocr, controles=()):
    """OCR y campos para escribir de una imagen (ya recortada)."""
    import threading
    rects = {}

    def buscar():
        try:
            r = motor.rectangulos(img, zoom)
        except Exception:
            r = []
        try:
            r = r + motor.quitar_orillas(motor.subrayados(img, zoom), r, zoom)
        except Exception:
            pass
        rects["r"] = r

    hilo = threading.Thread(target=buscar, daemon=True)
    hilo.start()
    cajas = []
    if ocr is not None and getattr(ocr, "disponible", False):
        try:
            cajas = motor.detectar_cajas(img, px, py, zoom, ocr, controles)
        except Exception:
            cajas = []
    hilo.join()
    campos = motor.filtrar_campos(rects.get("r", []), cajas, px, py)
    return cajas, campos


# ================================================================ de lo que dijo la IA a acciones seguras

def _a_lista_de_acciones(datos):
    """Las acciones de la IA; si contesto en el formato viejo (opcion/abierta) se convierten."""
    acc = datos.get("acciones")
    if isinstance(acc, list):
        return [a for a in acc if isinstance(a, dict)]
    tipo = str(datos.get("tipo") or "").strip().lower()
    salida = []
    if tipo.startswith("abiert") or "respuestas" in datos:
        entradas = datos.get("respuestas")
        if not isinstance(entradas, list):
            entradas = [{"campo": datos.get("id"), "texto": datos.get("respuesta"),
                         "x": datos.get("x"), "y": datos.get("y")}]
        for e in entradas:
            if not isinstance(e, dict):
                continue
            obj = e.get("campo", e.get("id"))
            if obj is None and e.get("x") is not None:
                obj = {"x": e.get("x"), "y": e.get("y")}
            salida.append({"hacer": "escribir", "en": obj, "texto": e.get("texto") or e.get("respuesta")})
        return salida
    if tipo == "ninguna":
        return []
    ids = datos.get("ids")
    if not isinstance(ids, list):
        ids = [datos.get("id")] if datos.get("id") is not None else []
        if not ids and datos.get("x") is not None:
            ids = [{"x": datos.get("x"), "y": datos.get("y")}]
    textos = [t.strip() for t in str(datos.get("respuesta") or "").split("|")]
    for i, obj in enumerate(ids):
        a = {"hacer": "clic", "en": obj}
        if len(textos) == len(ids) and textos[i]:
            a["texto"] = textos[i]
        salida.append(a)
    return salida


class Plan:
    def __init__(self):
        self.tipo = ""
        self.respuesta = ""
        self.pasos = []                 # acciones listas: dicts con 'hacer' y puntos en pixeles de la region
        self.rechazadas = []            # (accion, motivo)
        self.no_se_puede = ""
        self.seguro = "alto"
        self.datos = {}
        self.correcciones = []          # (lo que iba a escribir la IA, lo bien calculado, la operacion)


def _campo_en(x, y, campos, radio):
    mejor = None
    for i, c in enumerate(campos):
        d = motor._distancia(x, y, c["caja"])
        if d <= radio and (mejor is None or d < mejor[0]):
            mejor = (d, i)
    return mejor[1] if mejor else None


def _caja_en(x, y, cajas):
    for i, c in enumerate(cajas):
        if motor._dentro(x, y, c["caja"], 2):
            return i
    return None


# ---------------------------------------------------------------- planos cartesianos: de coordenadas a pixeles

def _valor(texto):
    t = str(texto or "").strip().replace("\u2212", "-").replace("–", "-").replace(",", ".")
    t = t.replace(" ", "")
    if not re.fullmatch(r"-?\d+(?:\.\d+)?", t):
        return None
    try:
        return float(t)
    except ValueError:
        return None


def _ajuste(pares):
    """Recta pixel = a * valor + b por minimos cuadrados; None si no cuadra bien."""
    n = len(pares)
    if n < 3:
        return None
    sv = sum(v for v, _ in pares)
    sp = sum(p for _, p in pares)
    svv = sum(v * v for v, _ in pares)
    svp = sum(v * p for v, p in pares)
    den = n * svv - sv * sv
    if abs(den) < 1e-9:
        return None
    a = (n * svp - sv * sp) / den
    b = (sp - a * sv) / n
    if abs(a) < 1e-6:
        return None
    span = max(p for _, p in pares) - min(p for _, p in pares)
    if max(abs(a * v + b - p) for v, p in pares) > max(4.0, 0.03 * span):
        return None
    return a, b


def ejes(cajas):
    """Los numeros de los ejes de un plano (leidos con OCR) -> {"x": (a, b), "y": (a, b)} para pasar de coordenadas
    del plano a pixeles. Lo que no se pueda calcular queda en None."""
    nums = [(v, c) for c in cajas for v in [_valor(c["texto"])] if v is not None]
    out = {"x": None, "y": None}
    if len(nums) < 3:
        return out
    # eje x: numeros en un mismo renglon, crecen a la derecha
    mejor = None
    for v0, c0 in nums:
        fila = [(v, c) for v, c in nums if abs(motor._cy(c) - motor._cy(c0)) <= 7]
        if len(fila) >= 3 and (mejor is None or len(fila) > len(mejor)):
            mejor = fila
    if mejor:
        out["x"] = _ajuste([(v, motor._cx(c)) for v, c in mejor])
        if out["x"] and out["x"][0] <= 0:
            out["x"] = None
    # eje y: numeros en una misma columna (alineados a la derecha), crecen hacia arriba
    mejor = None
    for v0, c0 in nums:
        col = [(v, c) for v, c in nums if abs(c["caja"][2] - c0["caja"][2]) <= 8]
        if len(col) >= 3 and (mejor is None or len(col) > len(mejor)):
            mejor = col
    if mejor:
        out["y"] = _ajuste([(v, motor._cy(c)) for v, c in mejor])
        if out["y"] and out["y"][0] >= 0:
            out["y"] = None
    return out


def _centro(caja):
    return (caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2


def _pares_de_ia(lista, eje, s):
    """Los pares (valor, pixel de la region) que dio la IA para un eje, como sea que los haya escrito."""
    out = []
    for par in lista if isinstance(lista, (list, tuple)) else []:
        v = p = None
        if isinstance(par, (list, tuple)) and len(par) >= 2:
            v, p = motor._numero(par[0]), motor._numero(par[1])
        elif isinstance(par, dict):
            v = motor._numero(par.get("valor", par.get("v", par.get("numero"))))
            p = motor._numero(par.get(eje, par.get("pixel", par.get("p"))))
        if v is not None and p is not None and s > 0:
            out.append((float(v), float(p) / s))
    return out


def plano_con_ia(plano, datos, s):
    """Si NO LIMIT no pudo leer los numeros de un eje, la IA dice dos numeros de ese eje con su pixel ("ejes"). Se
    pegan a las rayitas que si se vieron (asi queda exacto aunque la IA mida con unos pixeles de error) y cada rayita
    debe valer un numero redondo (1, 2, 5, 0.5...). Devuelve el plano con los ejes que falten."""
    ejes_ia = datos.get("ejes") if isinstance(datos, dict) else None
    if not isinstance(ejes_ia, dict) or (plano.get("x") and plano.get("y")):
        return plano
    out = dict(plano)
    for eje in ("x", "y"):
        if out.get(eje):
            continue
        pares = sorted(set(_pares_de_ia(ejes_ia.get(eje), eje, s)))
        if len(pares) < 2:
            continue
        (v1, p1), (v2, p2) = pares[0], pares[-1]
        if v1 == v2 or abs(p2 - p1) < 8:
            continue
        signo = 1 if eje == "x" else -1
        a = (p2 - p1) / (v2 - v1)
        if a * signo <= 0:
            continue                       # el eje x crece a la derecha y el y hacia arriba
        b = p1 - a * v1
        linea = (plano.get("lineas") or {}).get(eje)
        if linea:
            _, marcas, paso = linea
            n = motor._redondo(paso / abs(a))
            if n:
                a2 = signo * paso / n
                # el 0 del eje: que cada numero de la IA caiga justo en una rayita
                bs = []
                for v, p in pares:
                    m = min(marcas, key=lambda t: abs(t - p))
                    if abs(m - p) <= 0.45 * paso:
                        bs.append(m - a2 * v)
                if bs:
                    bs.sort()
                    a, b = a2, bs[len(bs) // 2]
        out[eje] = (a, b)
    return out


def resolver(obj, cajas, campos, s, W, H, plano=None, controles=()):
    """Lo que eligio la IA -> (x, y, i_caja, i_campo, i_control) en pixeles de la region, o None si no cuadra."""
    if isinstance(obj, str):
        mc = re.fullmatch(r"\s*[Cc]\s*(\d+)\s*", obj)
        if mc:
            i = int(mc.group(1))
            if 0 <= i < len(campos):
                return motor._cx(campos[i]), motor._cy(campos[i]), None, i, None
            return None
        ma = re.fullmatch(r"\s*[Aa]\s*(\d+)\s*", obj)
        if ma:
            i = int(ma.group(1))
            if 0 <= i < len(controles):
                x, y = _centro(controles[i]["caja"])
                if not (0 <= x < W and 0 <= y < H):
                    return None
                return x, y, _caja_en(x, y, cajas), None, i
            return None
        obj = obj.strip()
    if isinstance(obj, dict):
        if "fila" in obj and "columna" in obj:
            f, c = motor._numero(obj.get("fila")), motor._numero(obj.get("columna"))
            if f is None or c is None or not float(f).is_integer() or not float(c).is_integer():
                return None
            f, c = int(f), int(c)
            if not (0 <= f < len(cajas) and 0 <= c < len(cajas)):
                return None
            return motor._cx(cajas[c]), motor._cy(cajas[f]), None, None, None
        x, y = motor._numero(obj.get("x")), motor._numero(obj.get("y"))
        gx, gy = motor._numero(obj.get("gx")), motor._numero(obj.get("gy"))
        if (gx is not None or gy is not None) and s > 0:
            plano = plano if plano is not None else ejes(cajas)
            if gx is not None:
                if not plano["x"]:
                    return None          # sin numeros en el eje no se adivina
                x = (plano["x"][0] * gx + plano["x"][1]) * s
            if gy is not None:
                if not plano["y"]:
                    return None
                y = (plano["y"][0] * gy + plano["y"][1]) * s
        if x is None or y is None or s <= 0:
            return None
        x, y = x / s, y / s
        if not (0 <= x < W and 0 <= y < H):
            return None                  # fuera de la pregunta: no
        return x, y, _caja_en(x, y, cajas), None, _control_en(x, y, controles)
    n = motor._numero(obj)
    if n is not None and float(n).is_integer():
        i = int(n)
        if 0 <= i < len(cajas):
            return motor._cx(cajas[i]), motor._cy(cajas[i]), i, None, None
    return None


def _control_en(x, y, controles, margen=0):
    mejor = None
    for i, c in enumerate(controles or ()):
        if motor._dentro(x, y, c["caja"], margen):
            area = (c["caja"][2] - c["caja"][0]) * (c["caja"][3] - c["caja"][1])
            if mejor is None or area < mejor[0]:
                mejor = (area, i)
    return mejor[1] if mejor else None


# ---------------------------------------------------------------- varios menus "Elige..." en la misma pregunta

_MENU_TEXTO = {"elige", "elige una", "elige una opcion", "selecciona", "selecciona una", "selecciona una opcion",
               "seleccionar", "select", "select an option", "choose", "escoge", "escoge una", "elegir",
               "-select-", "-select", "select...", "elige..."}


def _es_menu_texto(texto):
    t = motor._norm(str(texto or "")).strip(" .:>-")
    if t in _MENU_TEXTO:
        return True
    return len(t) <= 24 and any(t.startswith(p) for p in ("elige", "selecciona", "escoge", "select", "choose"))


def _clave_punto(x, y):
    return round(float(x) / 8.0), round(float(y) / 8.0)


# palabras que no dicen nada de la opcion (para comparar una opcion parafraseada con las que se leen del menu)
_STOP_OPCION = {"de", "del", "la", "el", "los", "las", "un", "una", "y", "o", "en", "al", "a", "por", "con",
                "para", "que", "su", "sus", "se", "lo", "le", "es", "son", "the", "of", "and", "to", "in"}


def _palabras_de_opcion(texto):
    return {w for w in motor._norm(texto).split() if len(w) >= 4 and w not in _STOP_OPCION}


def _parte_de_respuesta(respuesta, n):
    """La parte n de 'a | b | c' (la IA contesta varios menus en "respuesta"): cada menu toma la suya."""
    partes = [p.strip(" .;") for p in str(respuesta or "").split("|") if p.strip(" .;")]
    if not partes:
        return ""
    if len(partes) == 1:
        return partes[0]
    return partes[min(max(0, int(n)), len(partes) - 1)]


def mejor_opcion_del_menu(opcion, textos):
    """Indice de la opcion del menu (ya abierto y leido) que corresponde a 'opcion', o None.

    Lo normal es que el texto cuadre. La IA a veces ADIVINA la opcion antes de abrir el menu (las tarjetas
    "Seleccionar" no muestran la lista) y la escribe parafraseada ("Red de caminos y terrazas agricolas" en vez
    de "Sistema de caminos Qhapaq Ñan en los Andes"): ademas del parecido, se acepta la UNICA opcion que
    comparte una palabra distintiva. Siempre se elige dentro de la lista ya abierta, no fuera del menu."""
    if not textos:
        return None
    pares = sorted(((motor.parecido(opcion, t), k) for k, t in enumerate(textos)), reverse=True)
    if pares[0][0] >= 0.68:
        return pares[0][1]
    palabras = _palabras_de_opcion(opcion)
    if not palabras:
        return None
    comparte = sorted(((len(palabras & _palabras_de_opcion(t)), k) for k, t in enumerate(textos)), reverse=True)
    if comparte[0][0] >= 1 and (len(comparte) == 1 or comparte[0][0] > comparte[1][0]):
        return comparte[0][1]
    return None


def _otro_menu(x, y, i, ic, cajas, controles, usados):
    """Si la IA manda dos 'elegir' al MISMO menu (porque todos dicen 'Elige...'), se usa el siguiente menu
    libre en orden de lectura. Devuelve (x, y, i_caja, i_control) del menu que toca."""
    if _clave_punto(x, y) not in usados:
        return x, y, i, ic
    cand = []
    for j, c in enumerate(controles or ()):
        if c.get("tipo") != "menu":
            continue
        cx, cy = _centro(c["caja"])
        if _clave_punto(cx, cy) not in usados:
            cand.append((cy, cx, cx, cy, None, j))
    for k, c in enumerate(cajas or ()):
        if not _es_menu_texto(c.get("texto")):
            continue
        cx, cy = c.get("cx"), c.get("cy")
        if (cx is None or cy is None) and sabor.es_exclusive() and (plataforma.MAC or plataforma.WINDOWS):
            cx, cy = motor._cx(c), motor._cy(c)
        if cx is None or _clave_punto(cx, cy) in usados:
            continue
        cand.append((cy, cx, cx, cy, k, None))
    if not cand:
        return x, y, i, ic
    cand.sort(key=lambda q: (q[0], q[1]))                # orden de lectura: de arriba a abajo y de izquierda a derecha
    despues = [q for q in cand if (q[0], q[1]) > (y, x)]
    elegido = despues[0] if despues else cand[0]
    return elegido[2], elegido[3], elegido[4], elegido[5]



def _num(v):
    n = motor._numero(v)
    if n is None:
        return "?"
    return str(int(n)) if float(n).is_integer() else str(round(float(n), 3))


def plano_de(img, cajas, zoom=1.0, ocr=None):
    """El plano cartesiano de la pregunta (si hay): primero por las rayitas de los ejes, si no por el OCR general."""
    p = ejes(cajas)
    try:
        fino = motor.ejes_del_plano(img, zoom, ocr)
    except Exception:
        fino = {"x": None, "y": None, "rango": {}}
    return {"x": fino["x"] or p["x"], "y": fino["y"] or p["y"], "rango": fino.get("rango") or {},
            "lineas": fino.get("lineas") or {}}


import ast as _ast  # noqa: E402
import operator as _op  # noqa: E402

_OPERACIONES = {_ast.Add: _op.add, _ast.Sub: _op.sub, _ast.Mult: _op.mul, _ast.Div: _op.truediv, _ast.Pow: _op.pow,
                _ast.Mod: _op.mod, _ast.FloorDiv: _op.floordiv}
_FUNCIONES = {"sqrt": math.sqrt, "raiz": math.sqrt, "abs": abs, "log": math.log10, "ln": math.log, "exp": math.exp,
              "sin": math.sin, "cos": math.cos, "tan": math.tan, "asin": math.asin, "acos": math.acos, "atan": math.atan,
              "sind": lambda g: math.sin(math.radians(g)), "cosd": lambda g: math.cos(math.radians(g)),
              "tand": lambda g: math.tan(math.radians(g)), "asind": lambda v: math.degrees(math.asin(v)),
              "acosd": lambda v: math.degrees(math.acos(v)), "atand": lambda v: math.degrees(math.atan(v)),
              "floor": math.floor, "ceil": math.ceil, "round": round, "cbrt": lambda v: math.copysign(abs(v) ** (1 / 3), v)}
_CONSTANTES = {"pi": math.pi, "e": math.e}


def calcular(expr):
    """Calculadora segura para la "calculo" de la IA (sin eval). Devuelve el numero o None."""
    t = str(expr or "").strip().replace("^", "**").replace("×", "*").replace("·", "*").replace("÷", "/")
    t = t.replace("√", "sqrt").replace("π", "pi").replace("−", "-")
    if not t or len(t) > 300:
        return None

    def ev(n):
        if isinstance(n, _ast.Expression):
            return ev(n.body)
        if isinstance(n, _ast.Constant) and isinstance(n.value, (int, float)) and not isinstance(n.value, bool):
            return float(n.value)
        if isinstance(n, _ast.BinOp) and type(n.op) in _OPERACIONES:
            a, b = ev(n.left), ev(n.right)
            if isinstance(n.op, _ast.Pow) and (abs(b) > 64 or abs(a) > 1e12):
                raise ValueError("potencia muy grande")
            return _OPERACIONES[type(n.op)](a, b)
        if isinstance(n, _ast.UnaryOp) and isinstance(n.op, (_ast.USub, _ast.UAdd)):
            v = ev(n.operand)
            return -v if isinstance(n.op, _ast.USub) else v
        if isinstance(n, _ast.Call) and isinstance(n.func, _ast.Name) and n.func.id in _FUNCIONES and not n.keywords:
            return float(_FUNCIONES[n.func.id](*[ev(x) for x in n.args]))
        if isinstance(n, _ast.Name) and n.id in _CONSTANTES:
            return _CONSTANTES[n.id]
        raise ValueError("no permitido")
    try:
        v = ev(_ast.parse(t, mode="eval"))
    except Exception:
        return None
    if isinstance(v, complex) or v != v or v in (float("inf"), float("-inf")):
        return None
    return v


def _corregir_numero(texto, expr):
    """Si 'texto' es un numero y la operacion da otra cosa (no solo por redondeo), el numero bien calculado con
    los mismos decimales. Si no, None."""
    m = re.fullmatch(r"\s*(-?\d+)(?:\.(\d+))?\s*", str(texto or ""))
    if not m:
        return None
    v = calcular(expr)
    if v is None:
        return None
    decimales = len(m.group(2) or "")
    ia = float(m.group(0))
    if abs(v - ia) <= max(0.6 * 10 ** -decimales, 0.005 * abs(v)):
        return None
    nuevo = f"{v:.{decimales}f}"
    if nuevo in ("-0", "-0.0", "-0.00"):
        nuevo = nuevo[1:]
    return nuevo


def _usa_plano(datos):
    """True si alguna accion de la IA usa coordenadas del plano (gx / gy)."""
    def tiene(o):
        return isinstance(o, dict) and ("gx" in o or "gy" in o)
    for a in _a_lista_de_acciones(datos):
        if any(tiene(a.get(k)) for k in ("en", "desde", "hasta")):
            return True
    return False


def _con_texto(caja, cajas, controles=(), pagina=None):
    """True si en el campo se ve algo escrito: solo entonces se selecciona todo
    antes de escribir. Asi, si el clic no quedo en el campo, Cmd/Ctrl + A nunca selecciona toda la pagina."""
    if pagina is not None:
        return bool(str(controles[pagina].get("valor") or "").strip())
    angosta = caja is not None and (caja[2] - caja[0]) < 1.2 * (caja[3] - caja[1])
    for c in cajas:
        if motor._dentro(motor._cx(c), motor._cy(c), caja) and motor._norm(c["texto"]):
            if angosta and len(re.sub(r"[^0-9A-Za-z]", "", c["texto"])) < 2:
                continue                 # una cajita vacia: el OCR lee su orilla como "U", "|" o "[" (no es texto)
            return True                  # (tambien texto gris: en algunas paginas es texto de verdad y hay que quitarlo)
    return False


def _solo_ayuda(caja, cajas):
    """True si lo unico que se ve en el campo es el texto gris de ayuda ('Escribe tu respuesta', 'Tu respuesta',
    'Type your answer'): ese se quita solo al escribir, asi que no hace falta seleccionarlo antes."""
    dentro = [c for c in cajas if caja is not None and motor._dentro(motor._cx(c), motor._cy(c), caja) and motor._norm(c["texto"])]
    return bool(dentro) and all(len(motor._norm(c["texto"]).split()) <= 5 and _AYUDA.search(motor._norm(c["texto"]))
                                for c in dentro)


def _campo_libre_de_pagina(x, y, controles, zoom, usados):
    """Campo de la pagina para una respuesta que la IA puso donde no hay campo: el unico campo libre de la pregunta,
    o el mas cercano (a menos de 140 px y claramente mas cerca que el siguiente). Si no, None."""
    libres = [i for i, c in enumerate(controles or ()) if c.get("tipo") == "campo" and i not in usados]
    if len(libres) == 1:
        return libres[0]
    cerca = sorted((motor._distancia(x, y, controles[i]["caja"]), i) for i in libres)
    cerca = [t for t in cerca if t[0] <= 140 * zoom]
    if cerca and (len(cerca) == 1 or cerca[1][0] - cerca[0][0] > 30 * zoom):
        return cerca[0][1]
    return None


_AYUDA = re.compile(r"respuesta|responde|escrib|answer|type|enter|aqui|here|tu texto|your|valor|numero|resultado")


def _sin_texto_o_ayuda(x, y, i, cajas):
    """True si en ese punto no hay texto, o solo el texto gris de ayuda de un campo ('Escribe tu respuesta')."""
    if i is None:
        i = _caja_en(x, y, cajas)
    if i is None:
        return True
    t = motor._norm(cajas[i]["texto"])
    return bool(t) and len(t.split()) <= 5 and bool(_AYUDA.search(t))


def _campo_de_pagina(x, y, controles, radio):
    """El campo para escribir (segun la pagina) que contiene el punto o esta a 'radio' pixeles."""
    mejor = None
    for i, c in enumerate(controles or ()):
        if c.get("tipo") != "campo":
            continue
        d = motor._distancia(x, y, c["caja"])
        if d <= radio and (mejor is None or d < mejor[0]):
            mejor = (d, i)
    return mejor[1] if mejor else None


def refinar_campo(img, x, y, zoom=1.0):
    """Busca un rectangulo (campo para escribir) que contenga el punto o este pegado a el: primero de cerca y luego
    mas amplio (campos anchos de ensayo). Devuelve (cx, cy, caja) o None."""
    for rx, ry in ((140, 90), (560, 200)):
        rx, ry = int(rx * zoom), int(ry * zoom)
        zona = (max(0, int(x - rx)), max(0, int(y - ry)), min(img.width, int(x + rx)), min(img.height, int(y + ry)))
        if zona[2] - zona[0] < 10 or zona[3] - zona[1] < 10:
            continue
        mejor = None
        recorte = img.crop(zona)
        candidatos = motor.rectangulos(recorte, zoom, relajado=True)
        try:
            candidatos = candidatos + motor.quitar_orillas(motor.subrayados(recorte, zoom), candidatos, zoom)
        except Exception:
            pass
        todos = [(r[0] + zona[0], r[1] + zona[1], r[2] + zona[0], r[3] + zona[1]) for r in candidatos]
        for c in todos:
            d = motor._distancia(x, y, c)
            if d > 30 * zoom:
                continue
            adentro = sum(1 for o in todos if o != c and o[0] >= c[0] and o[1] >= c[1] and o[2] <= c[2] and o[3] <= c[3])
            if adentro:
                continue                 # tiene otras cajas adentro: es la celda de una tabla, no un campo
            # de cerca (a menos de 12 px) gana la mas chica: la IA pudo picar un poquito fuera de una cajita y
            # adentro de algo mas grande
            clave = (d > 12 * zoom, d if d > 12 * zoom else 0, (c[2] - c[0]) * (c[3] - c[1]))
            if mejor is None or clave < mejor[0]:
                mejor = (clave, c)
        if mejor is not None:
            c = mejor[1]
            return (c[0] + c[2]) / 2, (c[1] + c[3]) / 2, c
    return None


_SUPER = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹−–·×", "0123456789--*x")


def _es_formula(t):
    """True si el texto es una formula (b² = (a − x)² + h², x^2 + 1): el OCR las lee muy mal (exponentes, cursivas)."""
    t = str(t)
    return bool(re.search(r"[=²³^√·×÷]", t)) and len(re.findall(r"[A-Za-z]", t)) <= 0.6 * max(1, len(t.replace(" ", "")))


def _esqueleto(t):
    """Una formula sin lo que el OCR no lee bien: sin espacios, exponentes como numeros, minusculas y sin el circulo
    de la opcion al principio ("O", "0", "(_)")."""
    t = str(t).translate(_SUPER).lower().replace("^", "")
    t = re.sub(r"\s+", "", t)
    return re.sub(r"^[o0○◯|_()\[\]]+(?=[a-z])", "", t)


def _con_su_renglon(i, cajas):
    """El texto de la caja i junto con lo que sigue pegado a su derecha en el mismo renglon (el OCR parte una formula
    en pedacitos: "Oc", "x", "+h")."""
    c = cajas[i]
    alto = max(8.0, c["caja"][3] - c["caja"][1])
    textos, der = [c["texto"]], c["caja"][2]
    for o in sorted(cajas, key=lambda o: o["caja"][0]):
        if o is c or o["caja"][0] < der - 2 or motor._cx(o) <= motor._cx(c) or abs(motor._cy(o) - motor._cy(c)) > 0.7 * alto:
            continue
        if o["caja"][0] - der > 1.6 * alto:
            break
        textos.append(o["texto"])
        der = o["caja"][2]
    return " ".join(textos)


def _parecido_formula(texto, i, cajas):
    import difflib
    a, b = _esqueleto(texto), _esqueleto(_con_su_renglon(i, cajas))
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b).ratio()


def _solo_el_circulo(texto):
    """True si el OCR de esa caja solo alcanzo a leer el circulo de la opcion y uno o dos caracteres ("O2",
    "Oc"): la formula de ALEKS (cursivas y exponentes) quedo casi sin leer."""
    t = str(texto).strip()
    m = re.match(r"^[o0O○◯|_()\[\]]+\s*", t)
    return bool(m) and len(t[m.end():].strip()) <= 2


def _sin_tag_ocr(texto):
    """Quita un numerito suelto que el OCR leyo de la etiqueta azul dibujada junto a la caja
    (por ejemplo "[3 Sus raíces..." -> "Sus raíces..."). Solo si va antes de una letra."""
    return re.sub(r"^\s*[\[\(\{«\"'|]*\s*\d{1,3}\s*[\]\)\}»\"'|]*\s+(?=[^\d\s])", "", str(texto), count=1)


def _sin_prefijo_ocr(texto):
    """Quita el circulo/marca de opcion que el OCR pega al principio ("0 56", "O 56", "@ Verdadero",
    "o56"), sin comerse un "0" de verdad como "0" solo o "0.5"."""
    t = str(texto or "").strip()
    for _ in range(3):
        nuevo = re.sub(r"^(?:[oO@©®°•·*○◯|_]+\s*|0(?:\s+|(?=[^\d.,\s])))", "", t, count=1)
        if nuevo == t or not nuevo.strip():
            break
        t = nuevo.strip()
    return t


def _parecido_caja(texto, leido):
    limpio = _sin_prefijo_ocr(leido)
    return max(motor.parecido(texto, leido), motor.parecido(texto, _sin_tag_ocr(leido)),
               motor.parecido(texto, limpio), motor.parecido(texto, _sin_tag_ocr(limpio)))


def _texto_cuadra(texto, i, cajas):
    """True si el texto de la opcion que dice la IA es el de la caja i: se parecen, o es la caja que mas se le parece
    y lo unico distinto son numeros que el OCR no alcanzo a leer (por ejemplo se le fue el "3" de "x = 3")."""
    leido = cajas[i]["texto"]
    if _es_formula(texto):
        # una formula: el OCR la lee a medias. Cuadra si se parece y ninguna otra caja se parece claramente mas
        # (si ninguna se lee bien, se le cree a la IA, que si ve la imagen). Las cajas que no traen la misma
        # variable (b² vs c²) son de OTRA parte de la pregunta y no cuentan como "mejor".
        mio = _parecido_formula(texto, i, cajas)
        variable = _variable_de_formula(texto)
        en_parte = [j for j in range(len(cajas))
                    if j == i or not variable or variable in motor._norm(cajas[j]["texto"])]
        mejor = max((_parecido_formula(texto, j, cajas) for j in en_parte), default=0.0)
        if mejor >= 0.95:
            return mio >= mejor - 0.03       # otra caja dice EXACTO lo mismo (x = 13 vs x = 1): esa es
        if _solo_el_circulo(leido) and mejor < 0.9:
            # la caja EMPIEZA con el circulo de la opcion: si, es una opcion; el OCR solo alcanzo a leer
            # "O2" y ninguna otra caja de la pregunta se lee bien: se le cree a la IA, que si ve la imagen
            return True
        return mio >= 0.25 and (mio >= mejor - 0.15 or mejor < 0.7)
    if _parecido_caja(texto, leido) >= 0.45:
        return True

    leido = _sin_tag_ocr(_sin_prefijo_ocr(leido))

    def sin_numeros(t):
        return re.sub(r"\d+", " ", str(t))
    if motor.parecido(sin_numeros(texto), sin_numeros(leido)) < 0.8:
        return False
    from collections import Counter
    if Counter(re.findall(r"\d+", motor._norm(leido))) - Counter(re.findall(r"\d+", motor._norm(texto))):
        return False                     # el OCR leyo un numero que la IA no dijo: es otra opcion
    otros = [motor.parecido(texto, c["texto"]) for j, c in enumerate(cajas) if j != i]
    return max(otros, default=0.0) < 0.6


def _variable_de_formula(texto):
    """La primera letra de la formula (b en b² = (a − x)² + h²). Sirve para no confundir dos partes
    de la misma pregunta cuando el OCR pierde el lado izquierdo (b² y c² se parecen mucho)."""
    return next((ch for ch in motor._norm(texto) if ch.isalpha()), "")


def _corregir_id(i, texto, cajas):
    """Si la IA puso un id cuyo texto no es el de su respuesta (error por uno), busca la caja correcta."""
    if i is None or not texto or not cajas:
        return i
    if _es_formula(texto):
        puntos = [(_parecido_formula(texto, j, cajas), j) for j in range(len(cajas))]
        actual = puntos[i][0]
        mejor = max(p for p, _ in puntos)
        variable = _variable_de_formula(texto)
        if variable:
            # entre cajas con la misma variable (b² no se confunde con c²); si ninguna la trae, se usan todas
            con_variable = [p for p, j in puntos if variable in motor._norm(cajas[j]["texto"])]
            if con_variable:
                mejor = max(con_variable)
        if mejor >= 0.7 and mejor - actual >= 0.2:
            empatados = [j for p, j in puntos if p >= mejor - 0.03]
            return min(empatados, key=lambda j: math.hypot(motor._cx(cajas[j]) - motor._cx(cajas[i]), motor._cy(cajas[j]) - motor._cy(cajas[i])))
        return i
    actual = _parecido_caja(texto, cajas[i]["texto"])
    if actual >= 0.6:
        return i
    puntajes = [(_parecido_caja(texto, c["texto"]), j) for j, c in enumerate(cajas)]
    mejor = max(p for p, _ in puntajes)
    if mejor >= 0.75 and mejor - actual >= 0.25:
        empatados = [j for p, j in puntajes if p >= mejor - 0.05]
        return min(empatados, key=lambda j: math.hypot(motor._cx(cajas[j]) - motor._cx(cajas[i]), motor._cy(cajas[j]) - motor._cy(cajas[i])))
    return i


def _comprobar_cuentas(acciones, datos, plan):
    """La IA a veces se equivoca en la cuenta final: con su "calculo" se saca el valor exacto y se corrige."""
    calc = datos.get("calculo")
    if not calc:
        return
    numericas = [a for a in acciones if str(a.get("hacer") or "").strip().lower() in ("escribir", "teclear", "write", "type")
                 and re.fullmatch(r"\s*-?\d+(?:\.\d+)?\s*", str(a.get("texto") or ""))]
    if isinstance(calc, list):
        pares = list(zip(numericas, calc))
    elif len(numericas) == 1:
        pares = [(numericas[0], calc)]
    else:
        return
    for a, expr in pares:
        nuevo = _corregir_numero(a.get("texto"), expr)
        if nuevo is not None:
            plan.correcciones.append((str(a.get("texto")).strip(), nuevo, str(expr)[:120]))
            if plan.respuesta and str(a.get("texto")).strip() in plan.respuesta:
                plan.respuesta = plan.respuesta.replace(str(a.get("texto")).strip(), nuevo, 1)
            a["texto"] = nuevo


SOLO_PUNTOS = "en graficas solo se pican los puntos"


def _dentro_del_plano(x, y, plano, cajas, i, margen):
    """En una grafica: True si (x, y) cae dentro de la cuadricula del plano (no en la barra de herramientas, un
    boton o los numeros de los ejes). Si no se sabe donde esta el plano, basta con que no sea un texto con letras."""
    rango = (plano or {}).get("rango") or {}
    if plano and plano.get("x") and plano.get("y") and rango.get("x") and rango.get("y"):
        vx = (x - plano["x"][1]) / plano["x"][0]
        vy = (y - plano["y"][1]) / plano["y"][0]
        (x0, x1, px), (y0, y1, py) = rango["x"], rango["y"]
        tx, ty = 0.5 * px + margen / abs(plano["x"][0]), 0.5 * py + margen / abs(plano["y"][0])
        return x0 - tx <= vx <= x1 + tx and y0 - ty <= vy <= y1 + ty
    if i is not None and len(re.findall(r"[A-Za-zÁÉÍÓÚáéíóúÑñ]", str(cajas[i].get("texto") or ""))) >= 2:
        return False
    return True


# ================================================================ segunda opinion (preguntas de calcular)

_COMPROBAR = ("SEGUNDA OPINION: resuelve esta pregunta OTRA VEZ desde cero, como si fuera la primera vez: vuelve a leer "
              "los datos de la imagen (numeros, signos, unidades, que angulo o lado piden), plantea, calcula y COMPRUEBA "
              "(sustituye o recalcula de otra forma). Responde con el mismo formato JSON de siempre.")

_DESEMPATE = ("DESEMPATE: dos soluciones de esta misma pregunta NO dan lo mismo.\n"
              "Solucion A: {a}\nSolucion B: {b}\n"
              "Vuelve a leer la pregunta en la imagen con mucho cuidado (que piden exactamente, desde donde se mide el "
              "angulo, unidades, redondeo) y revisa cada solucion paso a paso: sustituye los valores y recalcula. "
              "Responde con el JSON completo (mismo formato de siempre, con acciones e ids de ESTA imagen) de la "
              "solucion correcta; si las dos estan mal, con la correcta tuya.")


def _numero_texto(t):
    t = str(t or "").strip().replace(",", ".").replace("−", "-").replace(" ", "")
    m = re.fullmatch(r"(-?\d+(?:\.\d+)?)(°|%)?", t)
    return (float(m.group(1)), len((m.group(1).split(".") + [""])[1])) if m else None


def _mismo_valor(a, b):
    """True si dos textos escritos son la misma respuesta (41.1 y 41.09 si; 41.1 y 53.6 no)."""
    na, nb = _numero_texto(a), _numero_texto(b)
    if na and nb:
        dec = min(na[1], nb[1])
        return abs(round(na[0], dec) - round(nb[0], dec)) <= 1.01 * 10 ** -dec / 2 or abs(na[0] - nb[0]) <= 1e-9
    return motor._norm(a).replace(" ", "") == motor._norm(b).replace(" ", "")


def valores_de(datos):
    """Lo que una solucion deja contestado, para comparar dos: textos escritos, puntos del plano, opciones."""
    escritos, puntos, marcas = [], set(), set()
    for a in _a_lista_de_acciones(datos):
        hacer = str(a.get("hacer") or a.get("accion") or "").strip().lower()
        en = a.get("en", a.get("id"))
        if hacer in ("escribir", "teclear", "write", "type"):
            escritos.append(str(a.get("texto") or ""))
        elif hacer in ("clic", "click", "marcar", "seleccionar"):
            if isinstance(en, dict) and ("gx" in en or "gy" in en):
                puntos.add((motor._numero(en.get("gx")), motor._numero(en.get("gy"))))
            elif a.get("texto"):
                marcas.add(motor._norm(a.get("texto")))
        elif hacer in ("elegir", "menu", "desplegable", "select"):
            marcas.add(motor._norm(a.get("opcion") or a.get("texto")))
    return {"escritos": escritos, "puntos": puntos, "marcas": marcas}


def mismas_respuestas(d1, d2):
    v1, v2 = valores_de(d1), valores_de(d2)
    if len(v1["escritos"]) != len(v2["escritos"]) or not all(_mismo_valor(a, b) for a, b in zip(v1["escritos"], v2["escritos"])):
        return False
    return v1["puntos"] == v2["puntos"] and v1["marcas"] == v2["marcas"]


def hay_respuesta(datos):
    v = valores_de(datos)
    return bool(v["escritos"] or v["puntos"] or v["marcas"])


def segunda_opinion(preguntar, b64, mime, texto, datos, esfuerzo=None):
    """Preguntas de calcular: la IA la resuelve otra vez desde cero. Si las dos no dan lo mismo, una tercera vez revisa
    las dos (sustituyendo) y dice cual es la buena. Devuelve (datos, que_paso)."""
    _comprobar_en(datos)
    t2 = texto.replace("FASE: CONTESTAR", "FASE: COMPROBAR", 1) + "\n" + _COMPROBAR
    try:
        salida2, _ = llamar(preguntar, b64, mime, t2, "contestar", esfuerzo)
        d2 = motor.interpretar(salida2)
    except Exception as e:
        return datos, f"sin segunda opinion ({getattr(e, 'tipo', type(e).__name__)})"
    _comprobar_en(d2)
    if not hay_respuesta(d2) or mismas_respuestas(datos, d2):
        return datos, "cuadra"

    def corto(d):
        return json.dumps({k: d.get(k) for k in ("respuesta", "pasos", "calculo", "acciones") if d.get(k) is not None},
                          ensure_ascii=False)[:1800]
    t3 = texto.replace("FASE: CONTESTAR", "FASE: DESEMPATE", 1) + "\n" + _DESEMPATE.format(a=corto(datos), b=corto(d2))
    try:
        salida3, _ = llamar(preguntar, b64, mime, t3, "contestar", "alto")
        d3 = motor.interpretar(salida3)
    except Exception as e:
        return datos, f"no cuadran y no se pudo desempatar ({getattr(e, 'tipo', type(e).__name__)})"
    if not hay_respuesta(d3):
        return datos, "no cuadran y el desempate no dio respuesta"
    _comprobar_en(d3)
    return d3, ("desempate: se queda la primera" if mismas_respuestas(datos, d3) else
                "desempate: se queda la segunda" if mismas_respuestas(d2, d3) else "desempate: otra respuesta")


def _comprobar_en(datos):
    """Corrige con la calculadora las cuentas de una solucion (su "calculo"), antes de compararla con otra."""
    import types
    try:
        _comprobar_cuentas(_a_lista_de_acciones(datos), datos, types.SimpleNamespace(correcciones=[], respuesta=""))
    except Exception:
        pass


def planear(datos, cajas, campos, s, region_img, zoom=1.0, controles=(), ocr=None, plano=None):
    """Revisa cada accion de la IA contra el candado. Puntos en pixeles de la region (la imagen recortada)."""
    plan = Plan()
    plan.datos = datos
    crudo_tipo = str(datos.get("tipo") or "").strip()
    plan.tipo = tipo_canonico(crudo_tipo) or ("otra" if crudo_tipo else "")
    plan.respuesta = motor.limpiar_respuesta(str(datos.get("respuesta") or ""))
    plan.no_se_puede = str(datos.get("no_se_puede") or "").strip()
    plan.seguro = str(datos.get("seguro") or "alto").strip().lower()
    W, H = region_img.size
    vistos = set()
    ax_usados = set()
    menus_usados = set()            # puntos de los menus ya usados (Canvas puede tener varios "Elige...")
    n_menus = 0                     # menus ya vistos (para repartir "respuesta" entre varias tarjetas/menus)
    propio = plano is None
    plano = plano if plano is not None else ejes(cajas)
    if propio and _usa_plano(datos):
        # graficas tipo MyLab: los numeros de los ejes se leen rayita por rayita (el OCR general se confunde
        # con la cuadricula punteada). El plano sacado de las cajas es solo el respaldo.
        try:
            fino = motor.ejes_del_plano(region_img, zoom, ocr)
        except Exception:
            fino = {"x": None, "y": None}
        plano = {"x": fino["x"] or plano["x"], "y": fino["y"] or plano["y"], "rango": fino.get("rango") or {},
                 "lineas": fino.get("lineas") or plano.get("lineas") or {}}
    if (not plano["x"] or not plano["y"]) and _usa_plano(datos):
        plano = plano_con_ia(plano, datos, s)

    def _res(obj):
        return resolver(obj, cajas, campos, s, W, H, plano, controles)

    def rechazar(a, motivo):
        plan.rechazadas.append((a, motivo))

    acciones = _a_lista_de_acciones(datos)[:MAX_ACCIONES]
    _comprobar_cuentas(acciones, datos, plan)
    for a in acciones:
        hacer = str(a.get("hacer") or a.get("accion") or "").strip().lower()
        if hacer in ("marcar", "seleccionar", "click"):
            hacer = "clic"
        if hacer in ("teclear", "write", "type"):
            hacer = "escribir"
        if hacer in ("menu", "desplegable", "select"):
            hacer = "elegir"
        if hacer in ("mover", "drag", "soltar"):
            hacer = "arrastrar"

        # La accion exacta del tipo: si el tipo es de menus y la IA mando "clic"/"escribir" sobre un menu
        # ("Elige...", Multiple Dropdowns, Matching), se convierte en un "elegir" a ESE menu (no un clic a ciegas).
        if hacer in ("clic", "escribir") and plan.tipo in ("desplegable", "relacionar"):
            obj_m = a.get("en", a.get("id", a.get("campo")))
            if obj_m is None and a.get("x") is not None:
                obj_m = {"x": a.get("x"), "y": a.get("y")}
            rm = _res(obj_m)
            if rm is not None:
                _, _, im, _, icm = rm
                es_menu = ((icm is not None and controles[icm].get("tipo") == "menu")
                           or (im is not None and _es_menu_texto(cajas[im].get("texto"))))
                if es_menu:
                    texto_a = str(a.get("texto") or "").strip()
                    opcion_m = str(a.get("opcion") or "").strip()
                    if not opcion_m and texto_a and not _es_menu_texto(texto_a) and not es_navegacion(texto_a):
                        opcion_m = texto_a        # ("clic" con el texto de la opcion: ese es el que va)
                    if not opcion_m:
                        opcion_m = _parte_de_respuesta(plan.respuesta, n_menus)
                    if opcion_m:
                        a = dict(a)
                        a["hacer"], a["opcion"] = "elegir", opcion_m
                        hacer = "elegir"
                        n_menus += 1

        permitidas = ACCIONES_TIPO.get(plan.tipo)
        if (permitidas is not None and hacer in _TODAS and plan.tipo != "graficar"
                and hacer not in permitidas):
            # (las graficas tienen su propio candado: solo puntos, y arrastrar/escribir ya se rechazan abajo)
            rechazar(a, f"para una pregunta '{plan.tipo}' toca {' o '.join(sorted(permitidas))}, no '{hacer}'")
            continue

        if hacer == "clic":
            obj = a.get("en", a.get("id"))
            if plan.tipo == "graficar" and not isinstance(obj, dict):
                # en una grafica solo se pican puntos: la herramienta (lapiz, recta...) la elige el usuario
                rechazar(a, SOLO_PUNTOS)
                continue
            r = _res(obj)
            if r is None:
                rechazar(a, "fuera de la pregunta o no existe")
                continue
            x, y, i, _, ic = r
            if plan.tipo == "graficar" and not _dentro_del_plano(x, y, plano, cajas, i, 2 * zoom):
                # un punto fuera de la cuadricula (la barra de herramientas, un boton, los numeros): no se pica
                rechazar(a, SOLO_PUNTOS)
                continue
            es_id = not isinstance(obj, dict) and motor._numero(obj) is not None
            if i is not None and es_id:
                j = _corregir_id(i, a.get("texto"), cajas)
                if j != i:
                    i = j
                    x, y = motor._cx(cajas[i]), motor._cy(cajas[i])
                if a.get("texto") and not _texto_cuadra(str(a["texto"]), i, cajas):
                    # el texto de la opcion que dice la IA no se parece a lo que hay ahi: mejor no picar a lo loco
                    rechazar(a, f"el texto no cuadra ('{a['texto']}' vs '{cajas[i]['texto']}')")
                    continue
            texto_caja = cajas[i]["texto"] if i is not None else ""
            if ic is not None:
                texto_caja = texto_caja or controles[ic].get("etiqueta") or controles[ic]["tipo"]
            if (i is not None and es_navegacion(cajas[i]["texto"])) or (
                    ic is not None and controles[ic]["tipo"] == "boton" and es_navegacion(controles[ic].get("etiqueta"))):
                rechazar(a, f"es un boton para avanzar o mandar ({texto_caja})")
                continue
            clave = (round(x / 6), round(y / 6))
            if clave in vistos:
                continue                 # el mismo clic dos veces desmarcaria la casilla
            vistos.add(clave)
            del_plano = isinstance(obj, dict) and ("gx" in obj or "gy" in obj)
            plan.pasos.append({"hacer": "clic", "p": (x, y),
                               "desc": (f"({_num(obj.get('gx'))}, {_num(obj.get('gy'))})" if del_plano else
                                        texto_caja or a.get("texto") or "punto"),
                               "caja": cajas[i]["caja"] if i is not None and not del_plano else None,
                               "control": controles[ic] if ic is not None else None,
                               "plano": del_plano})

        elif hacer == "escribir":
            texto = motor.limpiar_respuesta(str(a.get("texto") or ""))
            if not texto:
                continue
            obj = a.get("en", a.get("campo", a.get("id")))
            if obj is None and a.get("x") is not None:
                obj = {"x": a.get("x"), "y": a.get("y")}
            r = _res(obj)
            if r is None:
                rechazar(a, "no hay un campo para escribir ahi")
                continue
            x, y, i, k, ic = r
            pagina = ic if (ic is not None and controles[ic]["tipo"] == "campo") else _campo_de_pagina(x, y, controles, 30 * zoom)
            if pagina is None and ic is None:
                # la IA senalo algo que la pagina NO dice que sea campo (un titulo, un adorno, el enunciado...):
                # si en la pregunta hay un solo campo libre (o uno claramente mas cercano), la respuesta va ahi
                pagina = _campo_libre_de_pagina(x, y, controles, zoom, ax_usados)
            if pagina is not None:
                # la pagina dice que ahi hay un campo: ese es (lo mas seguro)
                ax_usados.add(pagina)
                x, y = _centro(controles[pagina]["caja"])
                plan.pasos.append({"hacer": "escribir", "p": (x, y), "texto": texto, "caja": controles[pagina]["caja"],
                                   "seguro_campo": True, "con_texto": _con_texto(None, cajas, controles, pagina)})
                continue
            if plan.tipo in ("graficar", "zona_clic"):
                rechazar(a, "en una grafica no se escribe")
                continue
            if ic is not None and controles[ic]["tipo"] != "campo":
                rechazar(a, f"ahi la pagina tiene un {controles[ic]['tipo']}, no un campo")
                continue
            if k is None:
                # solo se escribe en campos de verdad: uno detectado cerca, o un rectangulo alrededor del punto
                k = _campo_en(x, y, campos, 40 * zoom)
                if k is None and i is not None:
                    for kk, c in enumerate(campos):
                        if motor._dentro(motor._cx(c), motor._cy(c), cajas[i]["caja"]) or motor._dentro(motor._cx(cajas[i]), motor._cy(cajas[i]), c["caja"]):
                            k = kk
                            break
            verificar = False
            abrir = False
            if k is not None:
                x, y = motor._cx(campos[k]), motor._cy(campos[k])
                caja = campos[k]["caja"]
            else:
                fino = refinar_campo(region_img, x, y, zoom)
                if fino:
                    x, y, caja = fino
                elif (isinstance(obj, dict) or i is not None) and _sin_texto_o_ayuda(x, y, i, cajas):
                    # la IA ve donde escribir pero no tiene forma de caja ni de raya (un juego, algo raro): se escribe
                    # solo si al momento la computadora confirma que ahi hay un campo (Mac: la pagina; Windows: la I
                    # del cursor). Si no, no se toca nada. Nunca encima del texto de la pregunta.
                    caja = (x - 8 * zoom, y - 8 * zoom, x + 8 * zoom, y + 8 * zoom)
                    verificar = True
                elif plan.tipo == "completar" and (isinstance(obj, dict) or i is not None):
                    # Canvas New Quizzes: el hueco de "Fill in the Blank" se ve como una raya o una cajita que
                    # recien abre el campo al picarla. Se pica ahi y se escribe solo si el cursor quedo adentro.
                    caja = (x - 10 * zoom, y - 8 * zoom, x + 10 * zoom, y + 8 * zoom)
                    verificar = True
                    abrir = True
                else:
                    rechazar(a, "no se ve un campo para escribir ahi")
                    continue
            if i is not None and es_navegacion(cajas[i]["texto"]):
                rechazar(a, "es un boton")
                continue
            boton = next((c["texto"] for c in cajas if es_navegacion(c["texto"]) and motor._dentro(motor._cx(c), motor._cy(c), caja)), None)
            if boton:
                rechazar(a, f"esa caja es un boton ({boton})")
                continue
            ib = _control_en(x, y, controles)
            if ib is not None and controles[ib]["tipo"] in ("boton", "casilla", "circulo"):
                rechazar(a, f"ahi la pagina tiene un {controles[ib]['tipo']}, no un campo")
                continue
            otra = next((p for p in plan.pasos if p["hacer"] == "escribir" and p.get("caja")
                         and motor._dentro(x, y, p["caja"])), None)
            if otra is not None:
                # dos respuestas a la misma casilla: la IA (o el lugar que se le encontro) se equivoco de casilla.
                # Escribir las dos encima seria contestar a lo loco
                rechazar(a, f"esa casilla ya lleva '{otra['texto']}'")
                continue
            plan.pasos.append({"hacer": "escribir", "p": (x, y), "texto": texto, "caja": caja,
                               "seguro_campo": k is not None, "verificar_campo": verificar, "abrir_campo": abrir,
                               "con_texto": _con_texto(caja, cajas), "solo_ayuda": _solo_ayuda(caja, cajas)})

        elif hacer == "elegir":
            opcion = str(a.get("opcion") or a.get("texto") or "").strip()
            # ("opcion": "Seleccionar"/"Elige..." es el nombre del menu, no una opcion: se usa la respuesta)
            if plan.tipo in ("desplegable", "relacionar") and (not opcion or _es_menu_texto(opcion)):
                opcion = _parte_de_respuesta(plan.respuesta, n_menus) or opcion
            n_menus += 1
            r = _res(a.get("en", a.get("id")))
            if r is None or not opcion:
                rechazar(a, "menu u opcion no validos")
                continue
            x, y, i, _, ic = r
            if i is not None and es_navegacion(cajas[i]["texto"]):
                rechazar(a, "es un boton")
                continue
            x, y, i, ic = _otro_menu(x, y, i, ic, cajas, controles, menus_usados)
            clave_m = _clave_punto(x, y)
            if clave_m in menus_usados:
                rechazar(a, "el mismo menu otra vez (hay varios 'Elige...': hace falta su id o punto)")
                continue
            menus_usados.add(clave_m)
            plan.pasos.append({"hacer": "elegir", "p": (x, y), "opcion": opcion,
                               "desc": cajas[i]["texto"] if i is not None else (
                                   controles[ic].get("etiqueta") if ic is not None else "menu") or "menu"})

        elif hacer == "arrastrar":
            if plan.tipo == "graficar":
                # en una grafica NO se traza ni se arrastra: solo se pican los puntos
                rechazar(a, SOLO_PUNTOS)
                continue
            r1 = _res(a.get("desde"))
            r2 = _res(a.get("hasta"))
            if r1 is None or r2 is None:
                rechazar(a, "arrastre fuera de la pregunta")
                continue
            if math.hypot(r2[0] - r1[0], r2[1] - r1[1]) < 12:
                rechazar(a, "arrastre de cero")
                continue
            if r1[2] is not None and es_navegacion(cajas[r1[2]]["texto"]):
                rechazar(a, "es un boton")
                continue
            # (el texto de lo que se arrastra y del lugar, si son textos: si algo se recorre al soltar otro, se
            # vuelven a buscar en la pantalla antes de arrastrar)
            es_texto = lambda o, r: r[2] if (r[2] is not None and not isinstance(o, dict)) else None  # noqa: E731
            i1, i2 = es_texto(a.get("desde"), r1), es_texto(a.get("hasta"), r2)
            texto = str(a.get("texto") or "").strip()
            p1 = (r1[0], r1[1])
            if texto and i1 is not None and len(motor._norm(cajas[i1]["texto"])) > len(motor._norm(texto)) + 3:
                # el OCR junto varias etiquetas en una caja ("Riñones Corazón Pulmones"): se agarra la que es
                sub = palabras_que_dicen(cajas[i1], texto)
                if sub and sub[2] >= 0.75:
                    p1 = (sub[0], sub[1])
            plan.pasos.append({"hacer": "arrastrar", "p": p1, "p2": (r2[0], r2[1]),
                               "desc": texto or (cajas[r1[2]]["texto"] if r1[2] is not None else "elemento"),
                               "texto_desde": texto or (cajas[i1]["texto"] if i1 is not None else None),
                               "texto_hasta": cajas[i2]["texto"] if i2 is not None else None})

        elif hacer == "ordenar":
            orden = [str(t).strip() for t in (a.get("orden") or []) if str(t).strip()]
            if len(orden) < 2:
                rechazar(a, "orden vacio")
                continue
            paso = {"hacer": "ordenar", "orden": orden[:15]}
            flechas = a.get("flechas") if isinstance(a.get("flechas"), dict) else {}
            for k in ("arriba", "abajo"):
                obj = flechas.get(k, a.get(k))
                if obj is None:
                    continue
                r = _res(obj)
                if r is not None:
                    paso[k] = (r[0], r[1])
            plan.pasos.append(paso)
        elif hacer:
            rechazar(a, f"accion desconocida: {hacer}")

    if plan.seguro == "bajo" and plan.pasos:
        # Los menus ("elegir") si se pueden hacer aunque la IA dude: se abren, se leen las opciones y se
        # confirma que quedo marcada la elegida; si no, no se toca nada. Los "Seleccionar" de tarjeta y los
        # "Elige..." muestran sus opciones hasta abrirse, asi que la IA suele contestar "seguro":"bajo" y antes
        # se tiraban todas las selecciones. Lo demas (clics a ciegas, escribir) se tira como siempre.
        quedan = [p for p in plan.pasos if p["hacer"] == "elegir"]
        for p in plan.pasos:
            if p["hacer"] != "elegir":
                plan.rechazadas.append((p, "la IA no estaba segura de como contestarla en pantalla"))
        plan.pasos = quedan
    return plan


# ================================================================ hacer las acciones

def _escribir_con_teclas(acciones, texto, cancelar):
    """Escribe el texto; {derecha}, {izquierda}, {arriba}, {abajo} y {retroceso} se mandan como teclas."""
    partes = re.split(r"\{(derecha|izquierda|arriba|abajo|retroceso)\}", texto)
    for k, parte in enumerate(partes):
        if k % 2 == 1:
            if hasattr(acciones, "tecla"):
                acciones.tecla(parte)
                time.sleep(0.05)
        elif parte:
            acciones.escribir(parte, cancelar)


def opciones_del_menu(cajas, zoom=1.0, unir=True):
    """De las cajas que leyo el OCR, los renglones (lo que esta a la misma altura junto) y, si unir, tambien cada
    renglon pegado con el que sigue (opciones largas que ocupan 2 o 3 renglones, como en los menus 'Seleccionar').
    Devuelve [(texto, (x, y) donde picar)]: siempre el centro del PRIMER renglon de la opcion."""
    cajas = sorted(cajas, key=lambda c: (motor._cy(c), motor._cx(c)))
    renglones = []
    for c in cajas:
        alto = max(6.0, c["caja"][3] - c["caja"][1])
        for r in renglones:
            if abs(motor._cy(r) - motor._cy(c)) < 0.5 * alto and c["caja"][0] - r["caja"][2] < 40 * zoom:
                r["partes"].append(c)
                r["caja"] = (min(r["caja"][0], c["caja"][0]), min(r["caja"][1], c["caja"][1]),
                             max(r["caja"][2], c["caja"][2]), max(r["caja"][3], c["caja"][3]))
                break
        else:
            renglones.append({"cy": motor._cy(c), "caja": c["caja"], "partes": [c]})
    for r in renglones:
        r["texto"] = " ".join(p["texto"] for p in sorted(r["partes"], key=lambda p: motor._cx(p)))
    renglones.sort(key=lambda r: r["caja"][1])
    out = []
    for i, r in enumerate(renglones):
        punto = ((r["caja"][0] + r["caja"][2]) / 2, (r["caja"][1] + r["caja"][3]) / 2)
        out.append((r["texto"], punto))
        if not unir:
            continue
        texto, ultimo = r["texto"], r
        for sig in renglones[i + 1:i + 3]:
            alto = max(6.0, ultimo["caja"][3] - ultimo["caja"][1])
            if sig["caja"][1] - ultimo["caja"][3] > 0.9 * alto or abs(sig["caja"][0] - r["caja"][0]) > 24 * zoom:
                break
            texto = texto + " " + sig["texto"]
            out.append((texto, punto))
            ultimo = sig
    return out


_NUM_DE_LUGAR = re.compile(r"^\s*(?:[#(\[]?\d{1,2}[.):\]-]?|[•·*-])\s+(?=\S)")


def _sin_lugar(t):
    """Quita el numero de lugar o la vineta del principio ('1 ', '2.', '#3', '•'): en las listas para ordenar ese
    numero es del LUGAR y no del elemento (cambia al moverlo), y con el, "1 Colon (1492)" no se parece a "Colon (1492)"."""
    return _NUM_DE_LUGAR.sub("", str(t or ""), count=1)


def _parecido_renglon(texto, t):
    """Que tanto se parece el texto de un elemento (como lo dio la IA) a un renglon leido con OCR."""
    a, b = _sin_lugar(texto), _sin_lugar(t)
    return max(motor.parecido(texto, t), motor.parecido(texto, t[:len(texto) + 4]),
               motor.parecido(a, b), motor.parecido(a, b[:len(a) + 4]))


def palabras_que_dicen(c, texto):
    """Dentro de una caja de texto (que el OCR pudo juntar con otras cosas del mismo renglon), las palabras seguidas
    que mas se parecen a 'texto': (cx, cy, parecido) o None."""
    pal = [p for p in (c.get("palabras") or []) if motor.LETRAS.search(p[0])]     # (sin comas ni rayitas sueltas)
    n = max(1, len(str(texto).split()))
    mejor = None
    for i in range(len(pal)):
        for j in range(i + 1, min(len(pal), i + n + 1) + 1):
            trozo = pal[i:j]
            v = motor.parecido(texto, " ".join(p[0] for p in trozo))
            if mejor is None or v > mejor[2]:
                x0, y0 = min(p[1] for p in trozo), min(p[2] for p in trozo)
                x1, y1 = max(p[1] + p[3] for p in trozo), max(p[2] + p[4] for p in trozo)
                mejor = ((x0 + x1) / 2, (y0 + y1) / 2, v)
    return mejor


def orden_de_escritura(pasos):
    """Las casillas seguidas se llenan de la ultima a la primera (de abajo hacia arriba y de derecha a izquierda): al
    escribir en una casilla que crece, lo que esta a su derecha se recorre; asi ninguna de las que faltan se mueve."""
    out, grupo = [], []

    def clave(p):
        caja = p.get("caja")
        x, y = p["p"]
        alto = (caja[3] - caja[1]) if caja else 24
        return (-round(y / max(10.0, 0.8 * alto)), -(caja[0] if caja else x))

    def vaciar():
        if grupo:
            out.extend(sorted(grupo, key=clave))
            grupo.clear()
    for p in pasos:
        if p.get("hacer") == "escribir" and p.get("p"):
            grupo.append(p)
        else:
            vaciar()
            out.append(p)
    vaciar()
    # arrastres seguidos: se agarra primero el que esta mas abajo y a la derecha. Al quitar una etiqueta de su banco
    # solo se recorren las que estaban despues de ella; asi las que faltan se quedan donde estaban.
    final, arr = [], []
    for p in out + [None]:
        if p is not None and p.get("hacer") == "arrastrar" and p.get("p"):
            arr.append(p)
            continue
        if arr:
            final.extend(sorted(arr, key=lambda q: (-round(q["p"][1] / 16.0), -q["p"][0])))
            arr = []
        if p is not None:
            final.append(p)
    return final


class Ejecutor:
    """Hace las acciones de un plan con calma, revisando que cada clic se haya registrado.

    region: (x0, y0, x1, y1) de la pregunta en pixeles de la captura; left/top: donde empieza la captura en pantalla.
    foto(): foto nueva de la region (misma medida) o None; foto_todo(): foto nueva de toda la captura o None.
    """

    def __init__(self, acciones, left, top, region, cancelar=None, foto=None, foto_todo=None, ocr=None, zoom=1.0,
                 pausa=PAUSA):
        self.a = acciones
        self.left, self.top = left, top
        self.region = region
        self.cancelar = cancelar or (lambda: False)
        self.foto = foto or (lambda: None)
        self.foto_todo = foto_todo or (lambda: None)
        self.ocr = ocr
        self.zoom = zoom
        self.pausa = pausa
        self.hecho = {"clic": 0, "escribir": 0, "elegir": 0, "arrastrar": 0, "ordenar": 0}
        self.fallas = []
        self.marcados = []               # textos de lo que se marco (para avisar)
        self.escritos = []
        self.no_escritos = []            # respuestas que no se pudieron escribir (se avisan)

    def pantalla(self, x, y):
        return self.left + self.region[0] + x, self.top + self.region[1] + y

    def _revisar_cancelar(self):
        if self.cancelar() or self.a.tecla_abajo(self.a.VK_ESCAPE):
            raise self.a.Cancelado()

    def correr(self, pasos):
        antes = self.foto()
        for paso in orden_de_escritura(pasos):
            self._revisar_cancelar()
            hacer = paso["hacer"]
            try:
                if hacer == "clic":
                    antes = self._clic(paso, antes)
                elif hacer == "escribir":
                    antes = self._escribir(paso, antes)
                elif hacer == "elegir":
                    antes = self._elegir(paso, antes)
                elif hacer == "arrastrar":
                    antes = self._arrastrar(paso, antes)
                elif hacer == "ordenar":
                    antes = self._ordenar(paso, antes)
            except self.a.Cancelado:
                raise
            except Exception as e:      # una accion que falla no tumba las demas
                self.fallas.append((paso, f"{type(e).__name__}: {e}"))
        return self.hecho

    # ---- cada accion
    def _que_hay(self, X, Y):
        f = getattr(self.a, "que_hay_en", None)
        try:
            return f(X, Y) if f else None
        except Exception:
            return None

    def _foco(self):
        f = getattr(self.a, "foco_editable", None)
        try:
            return f() if f else None
        except Exception:
            return None

    def _cursor(self):
        f = getattr(self.a, "forma_cursor", None)
        try:
            return f() if f else None
        except Exception:
            return None

    def _en_lockdown(self):
        f = getattr(self.a, "examen_en_lockdown", None)
        try:
            return bool(f()) if f else False
        except Exception:
            return False

    def _escribir_directo(self, X, Y, texto):
        """Dentro de LockDown Browser: se pone el texto con la accesibilidad (patron de valor) en vez de teclas.
        (Ahi SendInput mueve el puntero pero las teclas no siempre llegan a la pagina, y la casilla queda vacia.)"""
        f = getattr(self.a, "escribir_en", None)
        if not f:
            return False
        try:
            return bool(f(X, Y, texto))
        except Exception:
            return False

    def _clic(self, paso, antes):
        X, Y = self.pantalla(*paso["p"])
        info = self._que_hay(X, Y)
        if info and info.get("enlace") and not paso.get("control"):
            # un enlace abre otra pagina o pestana: eso nunca es una respuesta
            self.fallas.append((paso, "ahi hay un enlace: no lo pique"))
            return antes
        if hasattr(self.a, "mover"):
            # primero solo se pone encima: asi el "antes" ya trae el efecto de pasar el mouse y si despues del
            # clic no cambia nada es que el clic de verdad no se registro
            self.a.mover(X, Y)
            time.sleep(0.15)
            antes = self.foto() or antes
        self.a.clic(X, Y)
        time.sleep(self.pausa)
        despues = self.foto()
        # (en una grafica no se repite: dos clics en el mismo lugar arruinan la recta)
        if antes is not None and despues is not None and not paso.get("plano") and not hubo_cambio(antes, despues):
            # no cambio NADA en toda la pregunta: el clic no se registro (la pagina iba lenta); otra vez
            self._revisar_cancelar()
            self.a.clic(X, Y)
            time.sleep(self.pausa + 0.15)
            despues = self.foto()
            if not hubo_cambio(antes, despues):
                self.fallas.append((paso, "el clic no cambio nada"))
        self.hecho["clic"] += 1
        self.marcados.append(paso.get("desc") or "")
        return despues

    def _foco_caja(self):
        f = getattr(self.a, "foco_caja", None)
        try:
            if f:
                return f()
            e = self._foco()                 # (solo se sabe si es campo, no donde esta)
            return None if e is None else {"editable": e, "caja": None}
        except Exception:
            return None

    def _foco_en(self, caja, punto):
        """Donde quedo el cursor del teclado despues del clic (lo dice Windows o la Mac):
        True = en un campo para escribir que es ESTA casilla; False = en otro lado (la pagina, otra casilla, un
        boton); None = no se sabe (se decide con la vista)."""
        f = self._foco_caja()
        if f is None:
            return None
        if f.get("editable") is False:
            return False
        fc = f.get("caja")
        if not f.get("editable"):
            return None
        if not fc:
            return True                      # es un campo (no se sabe cual, pero se escribio con clic en este)
        if caja:
            x0, y0 = self.pantalla(caja[0], caja[1])
            x1, y1 = self.pantalla(caja[2], caja[3])
        else:
            X, Y = self.pantalla(*punto)
            x0, y0, x1, y1 = X - 6, Y - 6, X + 6, Y + 6
        m = 14 * self.zoom
        se_tocan = not (fc[2] < x0 - m or fc[0] > x1 + m or fc[3] < y0 - m or fc[1] > y1 + m)
        if se_tocan:
            return True
        if (fc[2] - fc[0]) < 4 or (fc[3] - fc[1]) < 4:
            return None                  # (editores que esconden su campo de verdad: no se sabe)
        return False

    def _cambio_en(self, a, b, caja, punto):
        """True si en la casilla (o junto al punto) cambio algo: el marco de foco o el cursor que parpadea."""
        if a is None or b is None or a.size != b.size:
            return None
        if caja:
            zona = (caja[0] - 4, caja[1] - 4, caja[2] + 4, caja[3] + 4)
        else:
            x, y = punto
            zona = (x - 16, y - 14, x + 16, y + 14)
        return hubo_cambio(a, b, zona, umbral=40, minimo=6)

    def _donde_quedo(self, antes, despues, caja, punto, texto):
        """'bien' si lo escrito aparecio en la casilla, 'otra' si aparecio en otro lado, 'nada' si no aparecio."""
        if antes is None or despues is None or antes.size != despues.size:
            return None
        dif = ImageChops.difference(antes.convert("L"), despues.convert("L")).point(lambda v: 255 if v > 40 else 0)
        total = dif.histogram()[255]
        if total < 6:
            return "nada"
        if caja:
            x0, y0, x1, y1 = caja
        else:
            x0, y0, x1, y1 = punto[0] - 10, punto[1] - 12, punto[0] + 10, punto[1] + 12
        alto = max(12.0, y1 - y0)
        ancho = max(x1 - x0, min(900 * self.zoom, len(texto) * 0.62 * min(alto, 30 * self.zoom))) + 24 * self.zoom
        zona = (int(max(0, x0 - 12 * self.zoom)), int(max(0, y0 - 10 * self.zoom)),
                int(min(dif.width, max(x1, x0 + ancho) + 8)), int(min(dif.height, y1 + 10 * self.zoom)))
        if zona[2] - zona[0] < 2 or zona[3] - zona[1] < 2:
            return "otra"
        dentro = dif.crop(zona).histogram()[255]
        # (un menu de sugerencias o la pagina que se redibuja tambien cambian: basta con que en la casilla se vea
        # el texto, aunque haya cambios en otros lados)
        if dentro >= max(6, 0.3 * total) or dentro >= max(12, min(80, 6 * len(texto))):
            return "bien"
        return "otra"

    def _reubicar(self, paso, foto):
        """La casilla pudo moverse (al escribir en una, la de al lado se recorre): se busca de nuevo en la foto."""
        caja = paso.get("caja")
        if not caja or foto is None or not paso.get("seguro_campo"):
            return paso["p"], caja
        try:
            actuales = motor.rectangulos(foto, self.zoom)
        except Exception:
            return paso["p"], caja
        w, h = caja[2] - caja[0], caja[3] - caja[1]
        mejor = None
        for r in actuales:
            ix = max(0, min(r[2], caja[2]) - max(r[0], caja[0]))
            iy = max(0, min(r[3], caja[3]) - max(r[1], caja[1]))
            union = w * h + (r[2] - r[0]) * (r[3] - r[1]) - ix * iy
            iou = ix * iy / union if union else 0
            if iou >= 0.35 and (mejor is None or iou > mejor[0]):
                mejor = (iou, r)
        if mejor is not None:
            r = mejor[1]
            return ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), r
        cy = (caja[1] + caja[3]) / 2
        fila = [r for r in actuales if abs((r[1] + r[3]) / 2 - cy) < 0.5 * h and abs((r[3] - r[1]) - h) < 0.5 * h
                and 0 <= r[0] - caja[0] < 6 * max(w, 20) + 160 * self.zoom]
        if fila:
            r = min(fila, key=lambda r: r[0] - caja[0])
            return ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), r
        return paso["p"], caja

    def _clic_campo(self, X, Y, lento):
        try:
            self.a.clic(X, Y, lento=lento)
        except TypeError:
            self.a.clic(X, Y)

    def _escribir(self, paso, antes):
        """Escribe en UNA casilla y comprueba que de verdad quedo ahi:
        1. se busca la casilla otra vez (pudo moverse) y se confirma que ahi se puede escribir;
        2. clic y se revisa a donde se fue el cursor del teclado (Windows y Mac lo dicen; si no, se ve si la casilla
           cambio: el marco o el cursor que parpadea);
        3. solo si el cursor esta en la casilla y ya tenia algo, se selecciona lo de adentro (Ctrl/Cmd + A NUNCA se
           hace si no se sabe donde esta el cursor: eso seleccionaba toda la pagina);
        4. se escribe con calma y se mira donde aparecio el texto. Si aparecio en otra casilla se deshace y se
           vuelve a intentar con un clic mas lento. Si no se puede, no se escribe y se avisa la respuesta."""
        texto = paso["texto"]
        foto0 = self.foto()
        p, caja = self._reubicar(paso, foto0)
        X, Y = self.pantalla(*p)
        info = self._que_hay(X, Y)
        if info and info.get("enlace"):
            self.fallas.append((paso, "ahi hay un enlace, no un campo"))
            self.no_escritos.append(texto)
            return antes
        if info and info.get("campo") is False and not paso.get("seguro_campo") and not paso.get("abrir_campo"):
            self.fallas.append((paso, f"ahi no hay un campo para escribir ({info.get('rol')})"))
            self.no_escritos.append(texto)
            return antes
        if info and info.get("campo") is False and info.get("rol") in ("boton", "casilla", "circulo", "AXButton",
                                                                         "AXCheckBox", "AXRadioButton"):
            self.fallas.append((paso, f"ahi hay un {info.get('rol')}, no un campo"))
            self.no_escritos.append(texto)
            return antes
        # un lugar que la IA ve pero que no tiene forma de campo: hay que confirmarlo antes de tocar
        verificar = bool(paso.get("verificar_campo") or paso.get("abrir_campo")) and not (
            info and info.get("campo") is True)
        if hasattr(self.a, "mover"):
            self.a.mover(X, Y)
            time.sleep(0.15)
        if verificar and info is None and self._cursor() != "texto":
            self.fallas.append((paso, "no se confirmo que ahi haya un campo: no escribi nada"))
            self.no_escritos.append(texto)
            return antes
        if (self._en_lockdown() and not re.search(r"\{(derecha|izquierda|arriba|abajo|retroceso)\}", texto)
                and self._escribir_directo(X, Y, texto)):
            # LockDown: se pone el texto por accesibilidad sin depender del clic ni de las teclas (que ahi no
            # siempre llegan). El puntero ya se movio a la casilla arriba.
            self.hecho["escribir"] += 1
            self.escritos.append(texto)
            paso["ok_local"] = True
            return self.foto() or foto0
        base = self.foto() or foto0
        # (si la casilla es angosta, el segundo intento pica un poco mas a la izquierda, ya adentro de la orilla)
        x2 = p[0]
        if caja and (caja[2] - caja[0]) > 14:
            x2 = caja[0] + min(8 * self.zoom, (caja[2] - caja[0]) / 3)
        intentos = [(p[0], False), (p[0], True), (x2, True)]
        motivo = "no pude poner el cursor en la casilla"
        for n, (px_, lento) in enumerate(intentos):
            self._revisar_cancelar()
            Xc, Yc = self.pantalla(px_, p[1])
            self._clic_campo(Xc, Yc, lento)
            time.sleep(0.32 if lento else 0.28)
            tras = self.foto()
            foco = self._foco_en(caja, p)
            if foco is False:
                # Windows o la Mac dicen que el cursor quedo en otro lado (otra casilla, la pagina, un boton)
                motivo = "el cursor quedo en otro lado"
                time.sleep(0.15)
                continue
            sin_saber = info is None or info.get("campo") is None
            if verificar:
                # sin forma de campo, la vista no basta: lo tiene que decir la computadora (o la I del cursor)
                confirmado = foco is True or (info is not None and info.get("campo") is True) or (
                    foco is None and sin_saber and self._cursor() == "texto")
                if not confirmado:
                    motivo = "no se confirmo que ahi haya un campo"
                    continue
            else:
                visto = self._cambio_en(base, tras, caja, p)
                # (en la ruta enfocada no hay foto que comparar: si el campo se detecto por su forma o la
                # pagina lo dijo, se da por confirmado y se limpia el texto de ayuda antes de escribir)
                confirmado = foco is True or (info is not None and info.get("campo") is True) or (
                    foco is None and (bool(visto) or bool(paso.get("seguro_campo"))))
                if not confirmado and n < len(intentos) - 1:
                    motivo = "no se vio que el cursor entrara a la casilla"
                    continue                     # (antes de teclear a ciegas, otro clic mas lento)
            if (self._en_lockdown() and not re.search(r"\{(derecha|izquierda|arriba|abajo|retroceso)\}", texto)
                    and self._escribir_directo(Xc, Yc, texto)):
                # (LockDown: las teclas no siempre llegan; se puso el texto por accesibilidad y ya se leyo de vuelta)
                self.hecho["escribir"] += 1
                self.escritos.append(texto)
                paso["ok_local"] = True
                return self.foto() or tras
            revisar_lo_de_adentro = False
            if paso.get("con_texto"):
                if confirmado:
                    self.a.seleccionar_todo()
                    time.sleep(0.08)
                elif paso.get("solo_ayuda"):
                    revisar_lo_de_adentro = True     # el texto gris se va solo; despues se revisa que no quede nada
                else:
                    motivo = "la casilla ya tenia algo y no se confirmo que el cursor estuviera ahi"
                    continue
            _escribir_con_teclas(self.a, texto, self.cancelar)
            time.sleep(0.3)
            despues = self.foto()
            lugar = self._donde_quedo(tras, despues, caja, p, texto)
            if lugar == "nada" and foco is not True:
                time.sleep(0.35)                 # paginas que tardan en dibujar
                despues = self.foto()
                lugar = self._donde_quedo(tras, despues, caja, p, texto)
            if lugar == "otra":
                # se escribio en otra casilla (el clic no movio el cursor): se deshace y se intenta otra vez
                if hasattr(self.a, "deshacer"):
                    self.a.deshacer()
                    time.sleep(0.3)
                motivo = "el texto cayo en otra casilla"
                base = self.foto() or base
                continue
            if lugar == "nada" and foco is not True:
                motivo = "lo escrito no aparecio en la casilla"
                continue
            if revisar_lo_de_adentro and lugar == "bien" and self._sobra_texto(despues, p, caja, texto):
                # lo de adentro NO era texto de ayuda: ya se sabe que el cursor esta en la casilla (ahi aparecio lo
                # escrito), asi que ahora si se selecciona todo y se escribe otra vez
                self.a.seleccionar_todo()
                time.sleep(0.08)
                _escribir_con_teclas(self.a, texto, self.cancelar)
                time.sleep(0.3)
                despues = self.foto() or despues
            self.hecho["escribir"] += 1
            self.escritos.append(texto)
            paso["ok_local"] = lugar == "bien" and (self._se_lee(despues, p, caja, texto) or foco is True)
            return despues
        self.fallas.append((paso, motivo + ": no escribi nada"))
        self.no_escritos.append(texto)
        return self.foto()

    def _leer_campo(self, foto, punto, caja):
        """Cajas de texto (OCR) que se leen en ese campo, o None si no se pudo leer."""
        if foto is None or self.ocr is None:
            return None
        x, y = punto
        if caja:
            zona = (caja[0] - 6, caja[1] - 6, caja[2] + 6, caja[3] + 6)
        else:
            zona = (x - 320 * self.zoom, y - 30 * self.zoom, x + 320 * self.zoom, y + 30 * self.zoom)
        zona = (int(max(0, zona[0])), int(max(0, zona[1])), int(min(foto.width, zona[2])), int(min(foto.height, zona[3])))
        if zona[2] - zona[0] < 8 or zona[3] - zona[1] < 8:
            return None
        try:
            trozo = foto.crop(zona)
            return motor.detectar_cajas(trozo, trozo.width / 2, trozo.height / 2, self.zoom, self.ocr)
        except Exception:
            return None

    def _sobra_texto(self, foto, punto, caja, escrito):
        """True si en el campo, ademas de lo que se escribio, se lee otro texto (lo que ya tenia)."""
        if not caja:
            return False
        cajas = self._leer_campo(foto, punto, caja)
        if not cajas:
            return False
        leido, buscado = motor._norm(" ".join(c["texto"] for c in cajas)), motor._norm(escrito)
        return len(leido) > len(buscado) + 4 and len(set(leido.split()) - set(buscado.split())) >= 1

    def _se_lee(self, foto, punto, caja, esperado):
        """True si con OCR se lee el texto esperado en ese lugar (asi no hace falta preguntarle a la IA)."""
        if foto is None or self.ocr is None or not esperado or re.search(r"[{}^/√]", esperado):
            return False
        cajas = self._leer_campo(foto, punto, caja)
        if cajas is None:
            return False
        leido = motor._norm(" ".join(c["texto"] for c in cajas))
        buscado = motor._norm(esperado)[:40]
        if not buscado or not leido:
            return False
        if buscado in leido or motor.parecido(buscado, leido[:len(buscado) + 10]) >= 0.8:
            return True
        # un menu que muestra la opcion cortada ("Construccion de acue...")
        for c in cajas:
            corto = motor._norm(re.sub(r"(\.\.\.|…)\s*$", "", c["texto"]))
            if len(corto) >= 10 and motor._norm(esperado).startswith(corto[:-1]):
                return True
        return False

    def _valor(self, X, Y):
        f = getattr(self.a, "valor_en", None)
        try:
            return f(X, Y) if f else None
        except Exception:
            return None

    def _opciones(self, X, Y):
        f = getattr(self.a, "opciones_en", None)
        try:
            return list(f(X, Y) or []) if f else []
        except Exception:
            return []

    def _menus_ax(self):
        f = getattr(self.a, "menus_por_accesibilidad", None)
        try:
            return bool(f()) if f else False
        except Exception:
            return False

    def _elegir_asistido(self, X, Y, opcion):
        """Elige una opcion con lo que la PAGINA dice (Mac: accesibilidad; Windows: UI Automation dentro de
        LockDown): las opciones del menu y su lugar exacto, sin depender del OCR ni de la captura (que en
        LockDown sale negra). True si quedo elegida."""
        actual = self._valor(X, Y)
        if actual and motor.parecido(actual, opcion) >= 0.82:
            return True
        opciones = self._opciones(X, Y)              # (en Mac/Windows la accesibilidad lo abre si hace falta)
        if not opciones:
            return None                               # no es un menu que la pagina sepa enumerar: lo ve el OCR
        mejor = None
        for o in opciones:
            caja = o.get("caja") or ()
            if len(caja) != 4 or caja[2] - caja[0] < 4 or caja[3] - caja[1] < 4:
                continue
            v = motor.parecido(str(o.get("texto") or ""), opcion)
            if mejor is None or v > mejor[0]:
                mejor = (v, o)
        if mejor is None or mejor[0] < 0.72:
            return False                              # (se abrio, pero no hay opcion parecida)
        x0, y0, x1, y1 = mejor[1]["caja"]
        self.a.clic((x0 + x1) / 2.0, (y0 + y1) / 2.0)
        time.sleep(self.pausa + 0.15)
        leido = self._valor(X, Y)
        return leido is None or motor.parecido(leido, opcion) >= 0.7

    def _cerrar_menu(self):
        """Cierra con Escape lo que un intento pudo dejar abierto (sin que parezca un Esc de la persona)."""
        try:
            self.a.tecla("escape")
            time.sleep(0.2)
        except Exception:
            pass

    def _elegir(self, paso, antes):
        X, Y = self.pantalla(*paso["p"])
        if self._menus_ax():
            hecho = None
            try:
                hecho = self._elegir_asistido(X, Y, paso["opcion"])
                if hecho:
                    self.hecho["elegir"] += 1
                    self.marcados.append(paso["opcion"])
                    paso["ok_local"] = True
                    return self.foto()
            except self.a.Cancelado:
                raise
            except Exception as e:
                self.fallas.append((paso, f"menu por accesibilidad: {e}"))
            if hecho is not True:
                # La accesibilidad pudo ABRIR el menu aunque no lo pudiera leer (hecho None) o aunque no
                # tuviera la opcion (False). Se cierra con Escape antes de la vista de siempre: si no, el
                # clic de abajo lo cerraba y se quedaba sin marcar la opcion (los "Elige..." de Canvas).
                # Si no era un menu, Escape no estorba.
                self._cerrar_menu()
        # La vista (OCR) de siempre, con UN reintento: si la opcion no se leyo a la primera (menu con
        # animacion, OCR que perdio el renglon, capa que tarda en dibujarse) se abre otra vez, no se rinde.
        motivo = "no se abrio el menu"
        for intento in (0, 1):
            ok, motivo = self._elegir_por_vista(X, Y, paso)
            if ok:
                self.hecho["elegir"] += 1
                self.marcados.append(paso["opcion"])
                return self.foto()
            self._cerrar_menu()
            if intento == 0:
                time.sleep(0.25)
        self.fallas.append((paso, motivo))
        return self.foto()

    def _elegir_por_vista(self, X, Y, paso):
        """Abre el menu, lee sus opciones con la vista y pica la que corresponde. True si quedo elegida.
        Devuelve (True/False, motivo). Las opciones se buscan en TODA la pantalla cambiada, asi tambien
        funciona la ventanita/capa que se abre encima de la pagina, aparte del menu."""
        todo_antes = self.foto_todo()
        self.a.clic(X, Y)
        time.sleep(0.55)
        todo_despues = self.foto_todo()
        if todo_antes is None or todo_despues is None or self.ocr is None:
            return False, "no se pudo ver el menu"
        zona = zona_cambiada(todo_antes, todo_despues)
        if zona is None:
            time.sleep(0.4)              # menus que abren con animacion
            todo_despues = self.foto_todo()
            zona = zona_cambiada(todo_antes, todo_despues)
        if zona is None:
            return False, "no se abrio el menu"
        mascara = ImageChops.difference(todo_antes.convert("L"), todo_despues.convert("L")).point(
            lambda v: 255 if v > 10 else 0)
        m = int(12 * self.zoom)
        zx0, zy0 = max(0, zona[0] - m), max(0, zona[1] - m)
        zx1, zy1 = min(todo_despues.width, zona[2] + m), min(todo_despues.height, zona[3] + m)
        menu = todo_despues.crop((zx0, zy0, zx1, zy1))
        cajas = motor.detectar_cajas(menu, menu.width / 2, menu.height / 2, self.zoom, self.ocr)

        def aparecio(c):              # solo cuenta lo que aparecio con el menu (no el mismo texto en la pregunta)
            x0, y0, x1, y1 = c["caja"]
            trozo = mascara.crop((int(zx0 + x0), int(zy0 + y0), int(zx0 + x1) + 1, int(zy0 + y1) + 1))
            return trozo.histogram()[255] >= 4
        candidatos = opciones_del_menu([c for c in cajas if aparecio(c)], self.zoom)
        k = mejor_opcion_del_menu(paso["opcion"], [t for t, _ in candidatos])
        if k is None:
            return False, f"no encontre la opcion '{paso['opcion']}' en el menu"
        cx, cy = candidatos[k][1]
        self.a.clic(self.left + zx0 + cx, self.top + zy0 + cy)
        time.sleep(self.pausa + 0.1)
        foto = self.foto()
        paso["ok_local"] = self._se_lee(foto, paso["p"], None, paso["opcion"])
        if paso["ok_local"]:
            return True, ""
        # la tarjeta/caja dice que quedo marcado aunque el OCR no lea el texto completo (lo muestra cortado)
        final = self.foto_todo()
        caja_tarjeta = (X - 240, Y - 30, X + 240, Y + 40)
        if final is not None and hubo_cambio(todo_antes, final, caja=caja_tarjeta, umbral=8, minimo=6):
            return True, ""
        return False, "no se vio que la opcion quedara marcada"

    def _donde_esta(self, foto, texto, cerca):
        """Donde esta ahorita (en la foto) el texto de un elemento: el que mas se parece y, si hay varios, el mas
        cercano a donde estaba. None si no se encuentra."""
        if foto is None or self.ocr is None or not texto:
            return None
        try:
            cajas = motor.detectar_cajas(foto, foto.width / 2, foto.height / 2, self.zoom, self.ocr)
        except Exception:
            return None
        puntos = []
        for c in cajas:
            puntos.append((_parecido_renglon(texto, c["texto"]), (motor._cx(c), motor._cy(c))))
            if len(motor._norm(c["texto"])) > len(motor._norm(texto)) + 3:
                sub = palabras_que_dicen(c, texto)          # (varias etiquetas juntas en una caja)
                if sub:
                    puntos.append((sub[2], (sub[0], sub[1])))
        if not puntos:
            return None
        mejor = max(v for v, _ in puntos)
        if mejor < 0.6:
            return None
        return min((pt for v, pt in puntos if v >= mejor - 0.05),
                   key=lambda pt: math.hypot(pt[0] - cerca[0], pt[1] - cerca[1]))

    def _arrastrar(self, paso, antes):
        p, p2 = paso["p"], paso["p2"]
        if paso.get("texto_desde") or paso.get("texto_hasta"):
            # al soltar uno, los demas se pueden recorrer (el banco de etiquetas, una lista): se buscan otra vez
            foto = antes if antes is not None else self.foto()
            if paso.get("texto_desde"):
                p = self._donde_esta(foto, paso["texto_desde"], p) or p
            if paso.get("texto_hasta"):
                p2 = self._donde_esta(foto, paso["texto_hasta"], p2) or p2
        X0, Y0 = self.pantalla(*p)
        X1, Y1 = self.pantalla(*p2)
        self.a.arrastrar(X0, Y0, X1, Y1, cancelar=self.cancelar)
        time.sleep(0.45)
        despues = self.foto()
        if antes is not None and despues is not None and not hubo_cambio(antes, despues):
            # no se movio nada: otra vez, mas despacio (hay paginas que piden detener el mouse antes de arrastrar)
            self._revisar_cancelar()
            self._arrastre_lento(X0, Y0, X1, Y1)
            time.sleep(0.5)
            despues = self.foto()
            if not hubo_cambio(antes, despues):
                self.fallas.append((paso, "el arrastre no movio nada"))
        self.hecho["arrastrar"] += 1
        return despues

    def _arrastre_lento(self, X0, Y0, X1, Y1):
        try:
            self.a.arrastrar(X0, Y0, X1, Y1, pasos=48, cancelar=self.cancelar, lento=True)
        except TypeError:                       # (una pantalla de pruebas sin "lento")
            self.a.arrastrar(X0, Y0, X1, Y1, cancelar=self.cancelar)

    def _leer_orden(self, orden):
        """(fotos, cajas de cada elemento en el orden pedido) o (foto, None) si no se encontraron todos."""
        foto = self.foto()
        if foto is None:
            return None, None
        cajas = motor.detectar_cajas(foto, foto.width / 2, foto.height / 2, self.zoom, self.ocr)
        renglones = opciones_del_menu(cajas, self.zoom, unir=False)
        elegidas, usadas = [], set()
        for texto in orden:
            mejor = (0, None)
            for k, (t, punto) in enumerate(renglones):
                if k in usadas:
                    continue
                v = _parecido_renglon(texto, t)
                if v > mejor[0]:
                    mejor = (v, k)
            if mejor[1] is None or mejor[0] < 0.6:
                return foto, None
            usadas.add(mejor[1])
            elegidas.append(renglones[mejor[1]][1])
        return foto, elegidas

    def _ordenar_flechas(self, paso, antes):
        """Listas con botones de flechas (subir / bajar): se pica la flecha del renglon que toca, una y otra vez,
        releyendo la lista cada vez, hasta que queda en el orden pedido. Nunca se arrastra."""
        orden = paso["orden"]
        arriba, abajo = paso.get("arriba"), paso.get("abajo")
        for _ in range(len(orden) * len(orden) + 3):
            self._revisar_cancelar()
            foto, puntos = self._leer_orden(orden)
            if puntos is None:
                # (el OCR a veces no lee un renglon a la primera: el mouse encima, algo que se esta dibujando)
                time.sleep(0.5)
                foto, puntos = self._leer_orden(orden)
            if puntos is None:
                self.fallas.append((paso, "no encontre todos los elementos para ordenar"))
                return foto
            actuales = sorted(range(len(puntos)), key=lambda k: puntos[k][1])     # de arriba a abajo
            fuera = next((i for i in range(len(puntos)) if actuales[i] != i), None)
            if fuera is None:
                self.hecho["ordenar"] += 1
                return foto
            # el que debe ir en el lugar 'fuera' esta mas abajo: se sube un lugar (o el de arriba de el se baja)
            yo = puntos[fuera]
            fila = actuales.index(fuera)
            if arriba:
                X, Y = self.pantalla(arriba[0], yo[1])
            else:
                encima = puntos[actuales[fila - 1]]
                X, Y = self.pantalla(abajo[0], encima[1])
            self.a.clic(X, Y)
            time.sleep(0.5)
            despues = self.foto()
            if foto is not None and despues is not None and not hubo_cambio(foto, despues):
                self.fallas.append((paso, "la flecha no movio nada"))
                return despues
        self.fallas.append((paso, "no quedo en orden"))
        return self.foto()

    def _ordenar(self, paso, antes):
        """Va acomodando de arriba a abajo: el que debe ir en el lugar i se arrastra al lugar i (relee cada vez)."""
        if self.ocr is None:
            self.fallas.append((paso, "sin OCR para ordenar"))
            return antes
        if paso.get("arriba") or paso.get("abajo"):
            return self._ordenar_flechas(paso, antes)
        orden = paso["orden"]
        movidas = 0
        for _ in range(len(orden) + 3):
            self._revisar_cancelar()
            foto = self.foto()
            if foto is None:
                self.fallas.append((paso, "no se pudo ver la lista"))
                break
            cajas = motor.detectar_cajas(foto, foto.width / 2, foto.height / 2, self.zoom, self.ocr)
            elegidas, usadas = [], set()
            for texto in orden:
                mejor = max(((_parecido_renglon(texto, c["texto"]), i) for i, c in enumerate(cajas) if i not in usadas),
                            default=(0, None))
                if mejor[1] is None or mejor[0] < 0.6:
                    elegidas = None
                    break
                usadas.add(mejor[1])
                elegidas.append(cajas[mejor[1]])
            if not elegidas:
                self.fallas.append((paso, "no encontre todos los elementos para ordenar"))
                break
            ys = [motor._cy(c) for c in elegidas]
            xs = [motor._cx(c) for c in elegidas]
            vertical = (max(ys) - min(ys)) >= (max(xs) - min(xs))
            actuales = sorted(elegidas, key=lambda c: motor._cy(c) if vertical else motor._cx(c))
            fuera = next((i for i, c in enumerate(elegidas) if actuales[i] is not c), None)
            if fuera is None:
                self.hecho["ordenar"] += 1
                return foto
            mover, destino = elegidas[fuera], actuales[fuera]
            x0, y0 = motor._cx(mover), motor._cy(mover)
            if vertical:
                x1, y1 = motor._cx(destino), destino["caja"][1] + (destino["caja"][3] - destino["caja"][1]) * 0.25
            else:
                x1, y1 = destino["caja"][0] + (destino["caja"][2] - destino["caja"][0]) * 0.25, motor._cy(destino)
            X0, Y0 = self.pantalla(x0, y0)
            X1, Y1 = self.pantalla(x1, y1)
            self.a.arrastrar(X0, Y0, X1, Y1, cancelar=self.cancelar)
            movidas += 1
            time.sleep(0.6)
            despues = self.foto()
            if despues is not None and not hubo_cambio(foto, despues):
                # no se movio: otra vez mas despacio (listas que piden mantener presionado para arrastrar)
                self._revisar_cancelar()
                self._arrastre_lento(X0, Y0, X1, Y1)
                time.sleep(0.6)
                if not hubo_cambio(foto, self.foto()):
                    self.fallas.append((paso, "el arrastre no movio nada"))
                    break
        else:
            self.fallas.append((paso, "no quedo en orden"))
        return self.foto()


# ================================================================ resumen de lo que se hizo (para avisar y para revisar)

def describir(pasos):
    out = []
    for p in pasos:
        if p["hacer"] == "clic":
            out.append(f"clic en '{p.get('desc') or 'punto'}'")
        elif p["hacer"] == "escribir":
            out.append(f"escribir '{p['texto'][:80]}'")
        elif p["hacer"] == "elegir":
            out.append(f"elegir '{p['opcion']}' en el menu '{p.get('desc') or ''}'")
        elif p["hacer"] == "arrastrar":
            out.append(f"arrastrar '{p.get('desc') or 'elemento'}'")
        elif p["hacer"] == "ordenar":
            out.append("ordenar: " + " > ".join(p["orden"]))
    return "; ".join(out)


def necesita_revision(plan, ejecutor):
    """La revision con la IA se salta solo en lo mas simple: un clic en una pregunta de una sola respuesta que si se
    registro. Todo lo demas (casillas, campos, menus, arrastrar, algo que fallo o se rechazo) se revisa."""
    # (en graficas la IA a veces pide picar la herramienta: eso se rechaza a proposito y no es para revisar)
    rechazadas = [m for _, m in plan.rechazadas if m != SOLO_PUNTOS]
    if ejecutor.fallas or rechazadas:
        return True
    tipos = {p["hacer"] for p in plan.pasos}
    if tipos and tipos <= {"escribir", "elegir"} and all(p.get("ok_local") for p in plan.pasos):
        return False                     # todo se lee bien en su lugar: no hace falta gastar otra pregunta
    if tipos & {"elegir", "arrastrar", "ordenar", "escribir"}:
        return True
    clics = sum(1 for p in plan.pasos if p["hacer"] == "clic")
    if clics == 1 and plan.tipo in ("opcion_unica", "verdadero_falso", "zona_clic", "opcion", ""):
        return False
    if plan.tipo == "graficar" or all(p.get("plano") for p in plan.pasos if p["hacer"] == "clic"):
        return False                     # graficas: los puntos van exactos con los ejes; repetir clics la arruina
    return clics >= 1


def revisar(foto, plan, preguntar, ocr, zoom=1.0, controles=()):
    """Fase 3: con la foto de como quedo, la IA dice si esta bien o que corregir. Devuelve un Plan (vacio si ok)."""
    cajas, campos = leer(foto, foto.width / 2, foto.height / 2, zoom, ocr)
    b64, mime, s, tam = preparar_imagen(foto, campos, cajas=cajas, controles=controles)
    texto = ("FASE: REVISAR\n"
             f"Respuesta que se queria dejar: {plan.respuesta or '(ver acciones)'}\n"
             f"Acciones que se hicieron: {describir(plan.pasos)}\n" + texto_cajas(cajas, campos, s, tam, None, controles))
    salida, _ = llamar(preguntar, b64, mime, texto, "revisar")
    datos = motor.interpretar(salida)
    vacio = Plan()
    if datos.get("ok") is not False:
        return vacio, salida
    correccion = planear({"acciones": datos.get("acciones") or [], "respuesta": plan.respuesta,
                          "tipo": plan.tipo}, cajas, campos, s, foto, zoom, controles, ocr)
    return correccion, salida


def guardar_revision(carpeta, img, region, cajas, campos, pasos):
    import os
    try:
        os.makedirs(carpeta, exist_ok=True)
        img.save(os.path.join(carpeta, "ultima_captura.png"))
        rx, ry = region[0], region[1]
        rev = img.crop(region).copy()
        dib = ImageDraw.Draw(rev)
        for i, c in enumerate(cajas):
            dib.rectangle(c["caja"], outline=(0, 160, 255), width=1)
            dib.text((c["caja"][0], max(0, c["caja"][1] - 11)), str(i), fill=(0, 160, 255))
        for i, c in enumerate(campos):
            dib.rectangle(c["caja"], outline=motor.MORADO, width=2)
            dib.text((c["caja"][0], max(0, c["caja"][1] - 11)), f"C{i}", fill=motor.MORADO)
        for n, p in enumerate(pasos, 1):
            if "p" in p:
                x, y = p["p"]
                dib.ellipse((x - 10, y - 10, x + 10, y + 10), outline=(0, 200, 0), width=4)
                dib.text((x + 12, y - 6), str(n), fill=(0, 160, 0))
            if "p2" in p:
                dib.line((p["p"][0], p["p"][1], p["p2"][0], p["p2"][1]), fill=(0, 200, 0), width=3)
        rev.save(os.path.join(carpeta, "ultima_revision.png"))
        with open(os.path.join(carpeta, "ultima_region.json"), "w", encoding="utf-8") as f:
            json.dump({"region": list(region), "inicio": [rx, ry],
                       "pasos": [{k: v for k, v in p.items() if k != "caja"} for p in pasos]},
                      f, ensure_ascii=False, default=str)
    except Exception:
        pass
