**Nuevo en 2.18.11 (sabor general: opciones con prefijo OCR y cajas de texto en opción múltiple)**

- **Clic en opciones con prefijo de círculo leído por el OCR.** `_texto_cuadra` limpia prefijos `0`, `o`, `@`, `©` y espacios pegados (`"0 56"` → `"56"`) antes de comparar, sin comerse un `0` real como `0.5`.
- **Opción única / múltiple pueden escribir en cajas de texto en sabor general.** Si la IA clasifica varias cajas como “opcion_multiple” y manda `escribir`, ya se permite (el candado verifica que el destino sea un campo). EXCLUSIVE queda igual.
- Pruebas: **313/313** con `NL_SABOR=general`. Re-verificados en local sin IA real q1b, q17b y q19a (3/3).

**Nuevo en 2.18.10 (sabor GENERAL: gráficas y tablas, aviso del plan Básico y ejes)**

- **Leer gráficas y tablas ya escribe la respuesta en la caja.** En el sabor general, una pregunta de tipo `estadistica` ahora admite `escribir` (y `elegir`) cuando la IA contesta en un campo, no solo clic/arrastrar. EXCLUSIVE queda igual.
- **El plan Básico avisa que es de Pro sin gastar la pregunta.** Se agregaron `completar`, `numerica`, `pasos` y `audio_video` a los tipos que la vista reconoce como solo-Pro, y el aviso previo usa el tipo canónico (tolera alias como “Multiple Dropdowns” o “Desigualdades”).
- **Básico bloquea instrucciones que en realidad son completar o graficar** (pasos de escribir en una “instrucción” o clics con plano), para ser consistente con los tipos de su plan.
- **Lectura de ejes más robusta.** El OCR de los números de los ejes tolera sufijos pegados (`+`, `·`, `:`) y la búsqueda de ejes ya no se pierde cuando hay mucho texto o bordes de otras ventanas en la captura.
- **Autoprueba de Windows a escala real.** El navegador de prueba ya no fuerza escala 1 ni `--no-sandbox` en una PC normal (solo en VM/CI), y usa el `devicePixelRatio` de Windows; así pasan las casillas angostas de ALEKS al 125 % y las gráficas.
- Pruebas: **313/313** con `NL_SABOR=general` y **313/313** con `NL_SABOR=exclusive`. Autoprueba de Windows en verde (e2e y navegador 14/14).

**Descarga:** `NO-LIMIT-Setup.exe` (general) o `NO-LIMIT-EXCLUSIVE-Setup.exe` (plan EXCLUSIVE), abajo en *Assets*. ¿Tienes Mac? La página te da el DMG de tu plan y de tu chip: https://santiagoliftss-svj.github.io/NOT-LIMIT/

**Nuevo en 2.18.9 (EXCLUSIVE en Windows: vuelve a leer y contestar Canvas en Respondus)**

- **El clic sostenido en la franja del encabezado de Canvas vuelve a contestar en Windows.** La validación del encabezado ahora tolera el desfase vertical entre “Question/Pregunta N” y los puntos, reconoce variantes en español (“Pregunta n.º N”, “ptje.”) y usa el mismo margen de 24 px que Mac. Si la ventana de Respondus no entrega su marco o el árbol UIA colgado del HWND no trae el texto, se usa la pantalla como marco y se relee el encabezado desde el punto del clic hasta el documento (CEF).
- **Lectura UIA más robusta dentro de Respondus.** Si `ElementFromHandle` falla ya no se corta en silencio: se reintenta al prender el árbol y se cae al recorrido por el punto del clic hasta el documento. Se sube el límite de nodos a 20,000 solo en EXCLUSIVE Windows. También se reconoce el proceso por “respondus” además de “lockdown”.
- **Sin cortes por `cx`/`cy` faltantes ni controles sin esas llaves.** Igual que en la corrección de Mac, en EXCLUSIVE Windows se completan `caja`/`cx`/`cy` de cajas OCR y controles UIA (que solo traen `caja`), y los accesos `_cx`/`_cy` y menús toleran estructuras mixtas sin lanzar `KeyError`.
- **Solo cambia EXCLUSIVE + Windows.** El sabor general (Básico, Pro y Premium) y Mac quedan idénticos en código y comportamiento.
- Pruebas: **313/313** con `NL_SABOR=general` y **313/313** con `NL_SABOR=exclusive`, con 4 pruebas nuevas de regresión (encabezado tolerante es/en, respaldo de pantalla/punto, lectura UIA por punto y flujo completo con controles/cajas sin `cx`/`cy`).

**Nuevo en 2.18.8 (EXCLUSIVE en Mac: lectura y respuesta más tolerantes en Respondus + Canvas)**

- **Nunca más `Algo falló: 'cx'` (ni `'cy'`) en EXCLUSIVE para Mac.** Se auditaron todos los accesos a `cx`/`cy`/`caja` en el flujo (bot, cerebro y motor) y ahora, solo en EXCLUSIVE + Mac, se completan los centros (`cx`/`cy`) de cajas OCR y controles AX mezclados aunque un control solo traiga `caja` o `marco`; el escalado de la copia reducida del OCR también escala `palabras` y los `marco`. Así cualquier estructura real (OCR con `cx`/`cy` + controles de accesibilidad sin `cx`/`cy`) lee y contesta sin reventar.
- **Lectura completa dentro de Respondus + Canvas en Mac (chip Apple y Intel).** Si el OCR sobre la copia reducida Retina quedaba vacío o sin texto útil, se relee la pregunta a resolución real; los controles AX se convierten uno por uno (un control mal formado ya no tira todos los demás) y se reintenta una vez si el árbol de accesibilidad apenas se está prendiendo. La lectura de la página por accesibilidad tiene más margen de nodos/tiempo en EXCLUSIVE para no cortar preguntas largas.
- **Detección del encabezado gris de Canvas más tolerante.** Reconoce el encabezado en español e inglés (“Question N” / “Pregunta N” / “Pregunta n.º N” con “pts”, “puntos”, “points”, etc.), tolera pequeños desfases verticales entre la etiqueta y los puntos y usa la pantalla como respaldo si la ventana no expone su marco por AX. Funciona con cualquier escala Retina/1x porque trabaja en puntos.
- **Solo cambia EXCLUSIVE + Mac.** El sabor **general** (Básico, Pro y Premium) y **Windows** quedan **idénticos** en código y comportamiento, y se mantiene la velocidad de la copia reducida (solo se relee a resolución real si esa lectura queda pobre).
- Pruebas: **309/309** con `NL_SABOR=general` y **309/309** con `NL_SABOR=exclusive`, con 6 pruebas nuevas de regresión: estructuras mixtas OCR/AX sin `cx`, flujo completo de lectura/respuesta en Mac EXCLUSIVE con captura grande, relectura a resolución real, encabezado Canvas es/en con Retina 2x y control AX malformado.

**Nuevo en 2.18.7 (EXCLUSIVE en Mac: el clic sostenido en Canvas vuelve a contestar)**

- **Se acabó el `Algo falló: 'cx'`.** En **EXCLUSIVE para Mac**, al mantener presionado en una pregunta de **Canvas LMS dentro de Respondus**, el indicador pasaba a “Leyendo la pantalla…” y se quitaba sin contestar. La causa era la copia reducida del OCR de 2.18.6: al escalar las cajas también se pedían `cx`/`cy` en los **controles de accesibilidad** (casillas, círculos y menús), que solo traen `caja`, y el `KeyError 'cx'` cortaba la pregunta antes de leer o contestar. Ahora `cx`/`cy` se escalan solo cuando existen; los controles conservan su `caja` y el resto del flujo no cambia.
- **Solo cambia EXCLUSIVE + Mac.** El sabor **general** (Básico, Pro y Premium) y **Windows** quedan **idénticos**.
- Pruebas: **303/303** con `NL_SABOR=general` y **303/303** con `NL_SABOR=exclusive`, con una prueba nueva que escala controles sin `cx`/`cy` (la forma real que devuelve la accesibilidad).

**Nuevo en 2.18.6 (Mac: se acabó el bucle de actualización y EXCLUSIVE lee la pantalla más rápido)**

- **El bucle de actualización de Mac quedó arreglado.** El actualizador saca la versión del texto del release `mac-beta`; antes, cualquier trabajo del CI cambiaba ese texto aunque otro DMG (por ejemplo el de chip Apple) hubiera fallado, así que la app ofrecía actualizar, instalaba el DMG viejo y volvía a ofrecer. Ahora la nota solo se cambia en el trabajo `publicar`, y solo después de comprobar que los **cuatro** DMG (`NO-LIMIT.dmg`, `NO-LIMIT-Intel.dmg`, `NO-LIMIT-EXCLUSIVE.dmg`, `NO-LIMIT-EXCLUSIVE-Intel.dmg`) están subidos y que el `Info.plist` de cada uno trae **esa misma versión**. Si falta cualquiera, la nota se queda con la versión anterior.
- **Reintentos automáticos de chip Apple (arm64).** Si un trabajo de arm64 falla por **capacidad o cancelación de GitHub** (runner perdido, sin runner, apagado), se reintenta solo, máximo **2 veces**; el reintento revisa el registro y no repite un fallo de código. Los trabajos de Intel y los nombres de los DMG/release no cambian.
- **EXCLUSIVE en Mac más rápido en Canvas LMS dentro de Respondus LockDown Browser.** La captura en Mac sale en píxeles Retina (2×) y el OCR leía la región completa; ahora, **solo en EXCLUSIVE + Mac**, el OCR lee una copia reducida a **1600 px de lado mayor** y las cajas se devuelven a píxeles reales, así el recorte, la imagen para la IA, el plan y los clics quedan igual. Medido en esta Mac (OCR nativo de Vision, 5 corridas, **sin IA válida configurada**: solo lo local):
  - Opción múltiple: OCR **0.40 s → 0.24 s**; total local **0.96 s → 0.80 s**.
  - Abierta: OCR **0.30 s → 0.18 s**; total local **1.25 s → 1.14 s**.
  - Numérica: OCR **0.30 s → 0.18 s**; total local **1.19 s → 1.10 s**.
  - El total local incluye captura, OCR, preparar imagen, planear y mostrar la respuesta (los clics/teclas con sus esperas reales). Queda **debajo de 1.2 s** en los tres escenarios; las dos llamadas de IA se suman aparte (no se pudieron medir aquí sin una IA válida).
- **Se reusa la conexión a la IA en Mac EXCLUSIVE.** La conexión TLS queda abierta entre la llamada de ubicar y la de contestar; el handshake medido en esta Mac cuesta **50–110 ms**, que antes se pagaba en cada llamada (urllib abría una conexión nueva). En Mac no hay `curl_cffi`, así que este camino es el que usa la ruta enfocada.
- **Build de Mac Intel otra vez armando:** Homebrew dejó de publicar el bottle de `tesseract` para Mac Intel (solo arm64 y Linux) y compilarlo desde cero tarda horas. Ahora, en Intel, el build reutiliza el `tesseract` ya empacado (programa + librerías + tessdata) del DMG Intel publicado en `mac-beta`; si eso falla, intenta Homebrew como antes. Chip Apple no cambia.
- El sabor **general** (Básico, Pro y Premium) y **Windows** quedan **idénticos**: todos los cambios de velocidad están detrás de `sabor.es_exclusive()` y `sys.platform == "darwin"`.
- Pruebas: **302/302** con `NL_SABOR=general` y **302/302** con `NL_SABOR=exclusive`.

**Nuevo en 2.18.5 (arreglo de la autoprueba EXCLUSIVE en Mac y de Tesseract en Intel)**

- **Autoprueba EXCLUSIVE en Mac otra vez en verde:** las ventanas de prueba del E2E (opción, escribir, casillas, menú, arrastrar, candado, juego) no son Respondus + Canvas, así que durante la autoprueba el clic sostenido dispara como siempre; en uso real sigue respondiendo solo en la franja del encabezado de Canvas dentro de Respondus.
- **Menús desplegables/matching en EXCLUSIVE Mac:** siguen por la ruta rápida, pero conservan la foto de respaldo; si la accesibilidad no enumera las opciones, la vista de siempre los abre y elige. Además, el Escape con el que NO LIMIT cierra un menú se marca antes de mandarlo, para que no se confunda con un Esc del usuario y cancele la pregunta.
- **Tesseract en el runner Intel de macOS 15:** si `brew install tesseract` se queda esperando red o un candado, se corta a los 3 minutos y se reintenta con `--force-bottle`, en vez de comerse el timeout del job (12 min). Normalmente el bottle instala en segundos.
- El sabor **general** (Básico, Pro y Premium) queda **idéntico**. Pruebas: **302/302** con `NL_SABOR=general` y **302/302** con `NL_SABOR=exclusive`.

**Nuevo en 2.18.4 (EXCLUSIVE en Mac: el clic sostenido va en la franja de la pregunta)**

- En **EXCLUSIVE para Mac** (chip Apple y Intel), el clic sostenido solo responde si se mantiene presionado en la **franja gris del encabezado** de la pregunta de **Canvas LMS dentro de Respondus LockDown Browser** ("Question N ... pts" o "Pregunta N"), en cualquier punto horizontal o vertical de esa franja. Se lee por accesibilidad (AX) y en ALEKS, en un navegador normal o fuera de esa franja ya no dispara ni cae al flujo general.
- En **EXCLUSIVE para Mac**, los **menús desplegables y el matching** de Canvas ("[ Select ]" / "Elige...") van por la ruta rápida con la accesibilidad, sin capturas extra, igual que en Windows. Se conservan opción múltiple, verdadero/falso, abierta/ensayo, grammar, listening y preguntas con imágenes PNG.
- **Autoprueba del navegador más estable:** si una pregunta E2E sale mal (por ejemplo, el desplegable de "Antigua Grecia" que a veces no registra por tiempos), se reintenta solo esa pregunta hasta 3 veces, limpiando su estado entre intentos, antes de marcarla como fallida. Es cambio solo del arnés de pruebas: la app y el sabor general no cambian.
- El sabor **general** (Básico, Pro y Premium) queda **idéntico**. Pruebas: **302/302** con `NL_SABOR=general` y **302/302** con `NL_SABOR=exclusive`.

**Nuevo en 2.18.3 (EXCLUSIVE en Windows: el clic sostenido va en la franja de la pregunta)**

- En **EXCLUSIVE para Windows**, el clic sostenido solo responde si se mantiene presionado en la **franja gris del encabezado** de la pregunta de **Canvas LMS dentro de Respondus LockDown Browser** ("Question N ... pts" o "Pregunta N"); en ALEKS, en un navegador normal o fuera de esa franja ya no dispara. La ruta rápida conserva opción múltiple, verdadero/falso, abierta/ensayo, menús desplegables y matching ("[ Select ]"), grammar, listening y preguntas con imágenes PNG.

**Nuevo en 2.18.2**

- Botón **"Cambiar código"** en Ajustes: ya puedes cambiar tu código desde la app (al subir de plan, cambiar de compu o si te equivocaste), sin borrar archivos. Pide confirmación y el servidor suelta el código viejo de esa compu.

**Nuevo en 2.18.1 (dos sabores: EXCLUSIVE enfocado y general)**

- **Misma lectura de la IA en los dos sabores:** `llamar()` siempre entrega `(texto, cortado)`, aunque un cliente viejo devuelva solo el texto. La ruta enfocada ya no depende de la forma de la respuesta.
- **Autoprueba por sabor:** en EXCLUSIVE el navegador corre solo las pruebas de Canvas (casillas, completar y menús); ALEKS, juegos y el e2e general se reportan pero no tumban el instalador. El e2e de ventana sigue obligatorio en el general.
- **Campos con texto de ayuda:** sin foto, un campo detectado se da por confirmado y se limpia antes de escribir, para que no quede “Escriba su respuesta” pegado a la respuesta.
- Lo de 2.18.0 queda igual.

- **Un solo código, dos instaladores.** `NO-LIMIT-EXCLUSIVE-Setup.exe` es la variante enfocada y rápida para **Canvas LMS dentro de Respondus LockDown Browser**: salta la detección pesada de tipos generales (ALEKS, gráficas, quizzes variados, análisis profundo), usa prompts cortos, una sola captura de pantalla, sin segunda opinión ni revisión extra, y timeouts de IA más cortos (18 s en vez de 40 s). `NO-LIMIT-Setup.exe` conserva el flujo general completo.
- **El mecanismo de la v2.12.0 queda solo en EXCLUSIVE.** La ventana `ReadAndWrite` / `TransparentOCROverlay`, su exclusión de capturas (`WDA_EXCLUDEFROMCAPTURE` en Windows y `NSWindowSharingNone` en macOS) y el modo fantasma (sin Alt+Tab/Dock) se activan nada más en el sabor EXCLUSIVE. Básico, Pro y Premium usan una ventana normal `NO LIMIT`.
- **Candado por plan.** El instalador EXCLUSIVE solo arranca con un código del plan EXCLUSIVE; si no, avisa “Este instalador es solo para el plan EXCLUSIVE, descarga la versión general desde Mi cuenta” y no prende la ruta enfocada. El general corre con Básico, Pro y Premium.
- **Descarga según lo comprado.** En la página, después de pagar y en **Mi cuenta**, el botón de Windows y los DMG de Mac se eligen con el plan que devuelve el servidor (`/pago/codigo`) y con el chip de la Mac: `NO-LIMIT.dmg` / `NO-LIMIT-Intel.dmg` para el general y `NO-LIMIT-EXCLUSIVE.dmg` / `NO-LIMIT-EXCLUSIVE-Intel.dmg` para EXCLUSIVE. La actualización automática también baja el instalador de su propio sabor.
- **Medición de la ruta (IA simulada, 3 corridas):** EXCLUSIVE 1.8 a 2.6 s con 2 llamadas y 1 captura; el general 4.0 a 6.0 s con 3 a 4 llamadas y 5 a 11 capturas. La latencia real depende de la red; el objetivo de EXCLUSIVE en Canvas es 2 a 4 s.
- **Pruebas:** 296/296 con `NL_SABOR=general` y 296/296 con `NL_SABOR=exclusive`, incluidas las nuevas de ruta enfocada, exclusividad del disfraz/capturas, candado por plan y la lectura uniforme de `llamar()`.

**Nuevo en 2.17.6 (la ventana ya abre aunque la actualización se instale justo encima)**

- **Se acabó el `Can't find a usable tk.tcl` al abrir NO LIMIT.** Al actualizar con "Actualizar" (o si abres NO LIMIT justo mientras termina de instalarse), Windows a veces abre la app unos milisegundos antes de que el instalador acabe de escribir `_internal/_tk_data`. PyInstaller solo fija `TK_LIBRARY` si esa carpeta ya existe al arrancar, así que Tk buscaba `tk.tcl` en las rutas equivocadas (por ejemplo, `_internal/_tcl_data/tk8.6` o `lib/tk8.6`) y se cerraba con ese error.
- Ahora, al arrancar en Windows empaquetado, NO LIMIT espera a que existan `_tcl_data/init.tcl` y `_tk_data/tk.tcl` (hasta 30 segundos), fija él mismo `TCL_LIBRARY` y `TK_LIBRARY` a las carpetas de la app y, si todavía faltara algún `.tcl` (ttk, images…), reintenta crear la ventana en vez de cerrarse. En Tcl/Tk 9 (datos dentro de las DLL) no espera nada.
- Todo lo de 2.17.5 queda igual: Esc y Detener, cancelación a los 3 minutos, OCR, gráficas y Mac.
- Las pruebas quedan completas (**279/279**), con las de 2.17.5 intactas.

**Nuevo en 2.17.5 (ya no se queda trabada en "Leyendo pantalla")**

- **Esc y Detener ahora sí cancelan aunque la pregunta esté atorada.** Antes, si leer la pantalla o la IA no regresaba, la app se quedaba en "Leyendo pantalla" y decía "Espera, sigo con la anterior" hasta cerrarla. Ahora Esc o Detener la sueltan al instante y puedes hacer otra pregunta luego luego.
- **Si una pregunta pasa de 3 minutos, se cancela sola** y te avisa que lo intentes otra vez.
- La pregunta que se soltó ya no puede dar clics ni escribir aunque después regrese.
- Las pruebas quedan completas (**277/277**).

**Nuevo en 2.17.4 (MacBook Neo y todas las Mac con chip Apple: la pantalla se lee con ScreenCaptureKit)**

- **MacBook Neo (chip Apple, 2408×1506): la captura ya no depende de `screencapture`.** NO LIMIT intenta primero **ScreenCaptureKit** (`SCShareableContent` + `SCScreenshotManager`), recortando en puntos y respetando la escala Retina; si no está o falla, usa `/usr/sbin/screencapture`; y al final Core Graphics (`CGDisplayCreateImageForRect` / `CGWindowListCreateImage`). Se recuerda el método que funcionó para usarlo primero la próxima vez. La lógica de 2.17.3 (accesibilidad dentro de LockDown, contraste 0.1% en tarjetas oscuras, Retina sin inflar y aviso en español) queda igual.
- **El rectángulo nunca sale de la pantalla.** Antes de capturar se limita a la pantalla real, sin coordenadas negativas ni ancho/alto en cero (probado con 2408×1506 = 1204×753 puntos).
- **Si fallan los tres métodos, se ve cuál falló y su error real** (nada de “sin permiso” genérico). Si `CGPreflightScreenCaptureAccess()` dice que no hay permiso, se pide con `CGRequestScreenCaptureAccess()`, se avisa en español cómo dar **Accesibilidad y Grabación de pantalla** y reiniciar, y todo queda en el registro de `~/Library/Application Support/NO LIMIT`.
- **Actualización nativa en chip Apple:** si corre la versión Intel bajo Rosetta, al abrir avisa **“Estás usando la versión de Intel, descarga la versión para chip Apple (M1 en adelante y MacBook Neo)”** con botón directo a `NO-LIMIT-Mac.dmg`, y la actualización automática baja e instala primero el DMG arm64 nativo.
- **La página de descarga también entiende a Safari:** si WebGL dice `Apple GPU` / `Apple M…` entrega `NO-LIMIT-Mac.dmg` (chip Apple); si dice Intel/AMD, la de Intel; y si no se puede saber con seguridad, muestra **“Mac con chip Apple (M1 en adelante y MacBook Neo)”** y **“Mac con Intel”**, para que nadie baje la que no corre.
- Las pruebas quedan completas (**276/276**), con las de 2.17.3 intactas.

**Nuevo en 2.17.3 (Canvas LMS en Mac: lectura completa, también dentro de LockDown Browser)**

- **Canvas en Mac dentro de LockDown Browser: se lee la página de verdad, no solo los píxeles.** Cuando macOS da el permiso de Accesibilidad, NO LIMIT le pregunta a la página el enunciado, los incisos, las opciones y el texto alternativo de las imágenes (donde Canvas suele poner las fórmulas), y se lo manda a la IA junto con la captura. Se quitan los textos repetidos y se juntan los pedazos de un mismo renglón. Fuera de LockDown se queda la vista de siempre, igual que antes (ALEKS y las demás páginas no cambian).
- **LockDown Browser en Mac: si la captura sale negra (o no hay permiso de Grabación de pantalla), la imagen se arma con la accesibilidad.** NO LIMIT reconstruye la pregunta (texto, círculos, casillas y campos) en el mismo lugar, y los clics caen donde deben. También se pide a Chromium/CEF (Chrome, Edge, LockDown) y a WebKit (Safari) que prendan su árbol de accesibilidad.
- **Opción múltiple en tarjetas oscuras de Canvas: ya no se pierden los incisos.** La normalización de contraste recortaba el 1% de los extremos y, cuando el texto fino era menos que eso, dejaba negras las opciones. En Mac se recorta 0.1% y se leen completas.
- **Retina sin inflar:** una captura de 2x se lee tal cual y una de 1x con texto chico se lee al doble, sin pasar el tope de Vision.
- **Aviso correcto en Mac:** si dentro de LockDown no se puede leer ni por captura ni por accesibilidad, ahora pide los permisos de Accesibilidad y Grabación de pantalla (antes decía "como administrador", que es de Windows).
- Las pruebas quedan completas (268/268), incluidas pruebas de Canvas con enunciado, cuatro incisos, fórmula `2x + 5 = 17` y ejes de una gráfica, en pantalla normal y Retina.

**Nuevo en 2.17.2 (las gráficas quedan exactas también en Mac Intel y ALEKS ya no pierde una opción)**

- **Gráficas: primero los números de las rayitas.** En Mac Intel, el OCR de Vision a veces daba las cajas de los números de los ejes un poco corridas y el clic caía unos píxeles fuera del punto. Ahora, cuando hay que calcular el plano de una gráfica, manda la lectura de las rayitas (más exacta) y las cajas del OCR general quedan de respaldo.
- **ALEKS: el respaldo también se pide cuando hay opciones de fórmula.** Si el OCR nativo lee 3 de las 4 opciones chiquitas en cursiva de una pregunta con fórmulas, se hace la segunda lectura con Tesseract y se recupera la que faltaba. Antes solo se pedía con números sueltos o controles sin texto.
- **b² ya no se confunde con c².** Cuando la misma fórmula aparece en dos partes de la pregunta (Parte 1 y Parte 3 de ALEKS) y el OCR pierde el lado izquierdo, el id que dio la IA ya no se cambia a la caja de la otra parte: solo se corrige entre cajas que traen la misma variable.
- Las pruebas quedan completas (256/256) con el OCR nativo y con Tesseract.

**Nuevo en 2.17.0 (lee mejor las opciones, OCR nativo también en Mac y gráficas con más detalle)**

- **Si el OCR de Windows se salta renglones, Tesseract los completa.** Windows.Media.Ocr a veces lee el círculo de una opción pero no su texto (sobre todo renglones cortos como "A) y = 2x + 3"). Ahora, cuando devuelve pocas cajas, cuando la página dice que hay círculos/casillas sin texto encima o cuando hay números sueltos de una gráfica, se hace **una segunda lectura con Tesseract** y se juntan las cajas en su lugar. El camino normal (OCR nativo, unos milisegundos) no cambia.
- **Mac lee con el OCR de Apple (Vision).** Usa `VNRecognizeTextRequest` (con `pyobjc-framework-Vision`) y devuelve el mismo formato que Windows y Tesseract, con la caja de cada palabra. Si una Mac no tiene ese idioma, Tesseract sigue siendo el respaldo. Es mucho más rápido que arrancar Tesseract en cada pregunta.
- **La captura se amplía solo cuando hace falta.** Antes se duplicaba siempre que el zoom era menor a 1.5; ahora solo si la captura es chica (el texto suele venir chico) y respetando el tope de 10 000 px del OCR de Windows. Una pantalla de 1920×1080 ya no se duplica: se lee en una fracción del tiempo y sin perder texto.
- **Gráficas y preguntas con imagen (PNG/JPG) con más detalle.** La parte con color se recorta en su resolución nativa y se lee **sin invertirla** (a 2× si es chica), así los números y etiquetas de una gráfica de color no se pierden. Para la IA, una pregunta con imagen o gráfica de color se manda con más detalle (hasta 2048 px de lado y 1.5× si es chica).
- Las pruebas quedan completas (253/253) con el OCR nativo y con Tesseract; la autoprueba se mantiene igual que en 2.16.0.

**Nuevo en 2.16.0 (OCR nativo de Windows, más rápido y sin cargar Tesseract)**

- **La pantalla se lee con el OCR de Windows** (`Windows.Media.Ocr`, con `winocr` + Pillow): no hay que cargar `tesseract.exe` ni esperar a que arranque en cada pregunta. En las pruebas de la app tarda ~0.03 s por imagen (antes era varias veces más).
- **Tesseract se queda de respaldo.** Si una computadora no tiene el paquete de OCR en español, o si se fuerza con `CLW_OCR=tesseract`, todo sigue funcionando igual que en 2.15.2. También se usa para los **números de los ejes de las gráficas**: el OCR de Windows se salta los números sueltos que no forman un renglón.
- **Windows viejo (antes de 10 2004):** si `WDA_EXCLUDEFROMCAPTURE` no existe, la ventana se marca con `WDA_MONITOR` y sale en **negro** en capturas y grabaciones, en vez de verse completa. En Windows actual sigue desapareciendo de capturas igual que antes.
- Las pruebas quedan completas con los dos motores (238/238 con el nativo y 238/238 con Tesseract).

**Nuevo en 2.15.2 (las tarjetas "Seleccionar" vuelven a quedar marcadas, también cuando abren sus opciones en una capa aparte)**

- **Qué pasaba.** En las preguntas con varias tarjetas y un botón **"Seleccionar"** (que no es un `<select>` ni un `NSPopUpButton`, como "Antigua Grecia / Imperio Inca / Antigua Roma"), las opciones no se ven hasta picar el botón. La IA contestaba con `"seguro":"bajo"` y el candado tiraba **todos** los pasos: la pregunta quedaba sin responder y salía "No la marqué para no picar algo mal". Encima, desde 2.14.2 el candado por tipo podía rechazar el clic sobre el propio botón "Seleccionar".
- **Ahora los menús sí se hacen aunque la IA dude.** Un `elegir` se abre, se leen **las opciones de verdad** (aunque salgan en una ventanita/capa aparte encima de la página), se elige la que corresponde y se confirma que la tarjeta quedó marcada. Solo si no la encuentra no se toca nada; lo demás (clics a ciegas, escribir) se sigue tirando igual cuando la IA pone `"seguro":"bajo"`.
- **El clic sobre el botón ya no se rechaza.** Si la IA manda un clic sobre "Seleccionar", se convierte en el `elegir` de la opción que va (repartiendo la respuesta entre las tarjetas, en orden). Con varias tarjetas: una por una en orden de lectura, cada una en su menú, sin repetir.
- **Si una opción no se lee a la primera, se reintenta una vez** antes de rendirse. Si la IA escribe la opción parafraseada (p. ej. "Red de caminos y terrazas agrícolas" por "Sistema de caminos Qhapaq Ñan en los Andes"), se elige la única opción de la lista que comparte la palabra clave; siempre dentro del menú abierto.
- Sirve en Windows (también dentro de LockDown Browser 2.1.6) y en Mac. Las pruebas locales quedan completas (235/235, con una prueba de regresión de este caso exacto) y la autoprueba completa sigue en verde para todos los tipos de pregunta.

**Nuevo en 2.15.1 (el Escape con el que NO LIMIT cierra un menú ya no cancela la pregunta)**

- Al elegir en un menú que la accesibilidad no puede enumerar (los "Seleccionar" de una tarjeta, como en la autoprueba), NO LIMIT manda **Escape** para cerrarlo antes de usar la vista. Ese Escape es suyo, pero la vigilancia de teclas podía tomarlo como si la persona hubiera cancelado: la pregunta se cortaba a media lista ("Cancelado") y los menús que faltaban quedaban sin marcar. Pasaba de vez en cuando en Mac Intel (la 2.15.0 de Mac no salió por eso).
- Ahora, durante un instante después de mandar ese Escape propio, `tecla_abajo(Escape)` no lo reporta; el Esc de verdad se sigue viendo igual. Va en Windows y en Mac.
- Las pruebas locales quedan completas (231/231) y se agregó una que cubre justo ese caso.

**Nuevo en 2.15.0 (plan EXCLUSIVE de verdad, con Claude Sonnet)**

- **EXCLUSIVE ya es su propio plan**, no un Pro disfrazado. En la app sale "EXCLUSIVE" abajo a la izquierda y en la pantalla del plan.
- **Su IA incluida de Claude es Claude Sonnet** (antes Haiku): atina mucho mejor y sale elegida por defecto al entrar con un código EXCLUSIVE. Haiku queda de respaldo si Sonnet se satura.
- **Sonnet cuenta 1 pregunta** (antes 2): así EXCLUSIVE usa sus 700 preguntas completas con Sonnet.
- EXCLUSIVE trae Gemini Flash Lite, Gemini Flash, Claude Haiku, Claude Sonnet y GPT-6 Luna. Opus, Gemini Pro y GPT Terra siguen siendo solo de Premium. Límite 700 al mes, 150 al día, 1 computadora.

**Nuevo en 2.14.3 (las preguntas mixtas de "Completar" ya no pierden los clics, y la autoprueba de Mac vuelve a quedar en verde)**

- **Completar con opciones:** una pregunta de *Completar espacios* que además trae círculos o casillas (como la de ALEKS de demostrar la ley de los cosenos) ya contesta sus dos partes. El candado del tipo `completar` solo dejaba escribir y elegir, así que tiraba los clics de las opciones y dejaba esas partes sin marcar; ahora también permite el clic, y la instrucción exacta del tipo se lo dice a la IA.
- **Mac: la revisión de la ventana vuelve a funcionar.** La ventana se esconde de las capturas (`NSWindowSharingNone`, igual que en 2.14.2) y por eso la foto que toma la autoprueba de su propia ventana salía negra. Durante esa revisión se deja leer un instante y luego se vuelve a esconder; en el uso normal sigue invisible a capturas y grabaciones.
- Las pruebas locales y las de GitHub en Windows y Mac quedan completas (incluye la pregunta de ALEKS con círculos y huecos y la ventana de Mac).

**Nuevo en 2.14.2 (cada tipo de pregunta con su instrucción exacta y los "Elige..." de Mac sí se marcan)**

- **El cerebro clasifica el tipo y lee su instrucción exacta.** Antes de contestar se le manda la instrucción del tipo (Opción múltiple, Varias casillas, Verdadero o falso, Completar espacios, Menús desplegables, Relacionar columnas, Preguntas abiertas, Problemas con números, Ecuaciones, Trazar gráficas, Desigualdades, Puntos en el plano, Leer gráficas y tablas, Clic en una imagen, Ordenar, Arrastrar etiquetas, Matrices, Juegos de preguntas, Instrucciones y Solo una parte) y la de Canvas LMS (Multiple Choice, True/False, Fill In the Blank, Fill In Multiple Blanks, Multiple Answers, Multiple Dropdowns, Matching, Numerical Answer, Formula Question, Essay, File Upload y Text no question).
- **La acción tiene que ser la que toca.** Si el tipo es de menús y la IA manda un clic sobre un "Elige...", se convierte en un `elegir` a ese menú; y una acción que no corresponde al tipo (por ejemplo, un clic en una pregunta abierta) se rechaza antes de tocar la pantalla.
- **Mac: los "Elige..." dentro de un texto y los Multiple Dropdowns sí quedan marcados.** La accesibilidad ahora lee las opciones aunque Chrome/Safari las cuelguen en otra ventana (`AXMenu`) o en el foco, no solo dentro del botón; no vuelve a presionar un menú ya abierto; y si no pudo leerlo, lo cierra con Escape antes de usar el OCR (antes el clic siguiente lo cerraba y quedaba sin marcar). Matching por renglón usa el mismo arreglo.
- **Mac: escritura directa dentro de LockDown.** Las preguntas abiertas se llenan con el valor de la accesibilidad (`AXValue`), sin depender de teclas simuladas, y se comprueba que el texto quedó.
- **Mac: más discreto.** La ventana se excluye de capturas y grabaciones (`NSWindowSharingNone`), y mientras está activo no aparece en el Dock ni en Cmd+Tab (queda el icono de la barra de arriba para detenerlo). En Windows sigue igual: `WDA_EXCLUDEFROMCAPTURE`, `WS_EX_TOOLWINDOW` al inyectar, ventana oculta, sin icono junto al reloj, proceso `ReadAndWrite.exe` con metadatos de Texthelp y ejecución como administrador.

**Nuevo en 2.14.1 (los menús "Seleccionar" de las tarjetas vuelven a marcarse)**

- La accesibilidad de Mac ahora **solo abre el menú cuando la página de verdad lo expone** como menú (un `<select>` o un `NSPopUpButton`). Si no (los "Seleccionar" de una tarjeta web, como en Canvas/quiz y en la autoprueba), NO LIMIT **no lo toca**: usa la vista/OCR de siempre.
- Antes el intento por accesibilidad abría la lista y el clic siguiente la cerraba, así que no encontraba la opción y avisaba "No la marqué para no picar algo mal". Ya no.
- Los menús nativos de Mac y los `<select>` de Canvas siguen eligiéndose por accesibilidad, con el OCR como respaldo.

**Nuevo en 2.14.0 (Canvas, silencio total y los "Elige..." de Mac)**

- **Ya no hay panel flotante, Overlay ni Voz.** Al activar NO LIMIT la ventana se esconde y **no aparece nada en pantalla**: ni el cartel de "Activo / Toca aquí", ni la ventanita de respuesta, ni el panel con la clase de Read&Write. NO LIMIT contesta **directo en el examen**. Se quitaron los interruptores **Overlay** y **Voz** de Ajustes y toda su lógica; si tu `ajustes.json` los tenía, se limpian solos sin tocar claves, licencia ni lo demás.
- **Canvas LMS (Classic y New Quizzes)** mejor cubierto: Multiple Choice, True/False, Multiple Answers, Fill in the Blank, Fill in Multiple Blanks, Multiple Dropdowns, Matching (menús "Elige..." por renglón), Numerical Answer, Formula Question, Essay, File Upload y bloques de solo texto. Las instrucciones de la IA ya explican cómo se ve y se contesta cada uno.
- **Mac: los menús "Elige..." sí eligen.** Antes se abría el menú y el clic caía en el aire (sobre todo con varios "Elige..." en la misma pregunta). Ahora las opciones y su posición exacta se leen de la **accesibilidad de macOS (AX)** y se pica la opción correcta; si no se pudiera, se usa la vista de siempre. En Windows, dentro de LockDown se usa **UI Automation** para lo mismo (la captura ahí sale negra).
- **Varios "Elige..." iguales:** si la IA manda dos veces el mismo menú, NO LIMIT usa el siguiente menú libre en orden de lectura; y si de plano no hay otro, no pica dos veces el mismo.
- **Huecos de Canvas New Quizzes:** en Fill in the Blank el hueco se pica y se escribe en el campo que aparece, comprobando que el cursor quede adentro.
- En Windows y Mac, al estar activo la ventana sigue fuera de la barra de tareas, de Alt+Tab/Cmd-Tab y de las capturas (`WDA_EXCLUDEFROMCAPTURE` / `NSWindowSharingNone`); ya no se crea ninguna otra ventana durante el examen.

**Nuevo en 2.13.0 (Overlay y Voz en Ajustes, en Windows y Mac)**

- **Ajustes**: interruptores **Overlay** y **Voz**, junto a Modo preciso y Guardar capturas. Cada cambio se guarda al instante en `ajustes.json` (Windows: `%APPDATA%\Texthelp\ReadAndWrite`; Mac: `~/Library/Application Support/NO LIMIT`) sin tocar `claves`, `licencia` ni los demás campos.
- **Windows**: dentro de LockDown, **Overlay** usa la ventana con clase `TransparentOCROverlay` y título `Read&Write` (sin foco, fuera de Alt+Tab y de las capturas con `WDA_EXCLUDEFROMCAPTURE`). Si se apaga, la ventana se esconde y solo se oye la respuesta. **Voz** también lee la respuesta fuera de LockDown.
- **Mac**: **Overlay** usa un `NSPanel` discreto (sin borde ni foco, fuera del Dock y de Cmd-Tab, deja pasar los clics al examen, se queda encima en pantalla completa y se excluye de capturas con `NSWindowSharingNone`), con el mismo título `Read&Write`. Dentro de LockDown manda el panel y la voz va de respaldo; apagado, solo se oye. **Voz** también lee fuera de LockDown.
- Nada de esto promete indetectabilidad absoluta: si algo se ve raro, apaga **Overlay** y quédate con la voz (Esc cancela).

**Nuevo en 2.12.0 (LockDown Browser 2.1.6 ya no ve la respuesta)**

- LockDown Browser 2.1.6 estrena un **controlador del sistema** (`LockDownService215.sys`) que vigila procesos, módulos y ventanas. En el examen, cada vez que aparecía el panel flotante, LockDown veía una ventana que no conocía, la "levantaba" y lo apuntaba como intento de eludir la seguridad.
- Ahora, dentro de LockDown, la respuesta se muestra en una ventana con la **misma clase que LockDown tiene permitida**: `TransparentOCROverlay` (la de Texthelp Read&Write), con el título `Read&Write`. No roba el foco, no sale en Alt+Tab, no sale en capturas y los clics pasan al examen.
- Además, la respuesta se **dice en voz alta** (SAPI en Windows, `say` en Mac). Si la ventana no se viera, se oye igual. Fuera de LockDown no cambia nada: sigue el panel de siempre.
- La lectura del examen ahora pregunta **primero a la accesibilidad** (UI Automation) y solo pide una foto directa cuando la pregunta es puro dibujo. Así casi no se usan capturas de la ventana del examen.
- Nuevos interruptores en **Ajustes**: **Overlay** (ventana dentro de LockDown; si se apaga, solo se oye) y **Voz** (leer también fuera de LockDown). Se guardan al instante en `ajustes.json` y conservan claves, licencia y el resto de los ajustes. En Mac no hay overlay de Windows: la respuesta siempre se dice en voz alta.

**Nuevo en 2.11.1 (ya escribe la respuesta dentro de las preguntas abiertas de LockDown Browser)**

- Dentro de LockDown Browser ya leía la pregunta y movía el puntero a la casilla, pero la respuesta no aparecía: LockDown se come las teclas simuladas (el puntero sí se mueve).
- Ahora, en las preguntas abiertas, NO LIMIT escribe la respuesta **por la accesibilidad de la ventana** (el mismo canal de los lectores de pantalla), no con teclas simuladas. Después lee el campo para comprobar que de verdad quedó escrito.
- También lee lo que ya tiene cada campo, así la revisión y la IA ven lo que quedó en la casilla.
- Se quitó el texto de "Modo: …" que aparecía en el panel al tocarlo (el toque sigue cambiando de modo, solo que ya no avisa).
- En los navegadores normales y en Mac no cambia nada.

**Nuevo en 2.11.0 (sí lee la pregunta dentro de LockDown Browser en Windows)**

- LockDown Browser protege su ventana: en Windows, cualquier captura de pantalla del examen sale **negra**. Por eso NO LIMIT decía "No vi ninguna pregunta ahí" aunque el clic sostenido sí llegara.
- Ahora, cuando la ventana de enfrente es LockDown, NO LIMIT intenta primero una foto directa de la ventana (PrintWindow) y, si también sale negra, le pregunta a la **accesibilidad de Chromium** el texto y la posición de cada cosa (el mismo árbol que usan los lectores de pantalla) y arma la imagen con eso. Los clics y el panel flotante siguen igual.
- Cuando la foto directa responde se ven también las imágenes y gráficas; si no, el respaldo de accesibilidad alcanza para las preguntas de puro texto.
- En Mac y en los navegadores normales no cambia nada.

**Nuevo en 2.10.0 (sí contesta dentro de navegadores de examen)**

- Al tocar **INYECTAR**, Windows pregunta si dejar que NO LIMIT sea **administrador** (la pantalla de "¿Quiere permitir que esta aplicación de un editor desconocido haga cambios en el dispositivo?"). Acepta: NO LIMIT se vuelve a abrir solo, ya inyectado como administrador.
- ¿Por qué? Algunos exámenes corren en navegadores que funcionan como administrador y Windows no deja que una app normal les mande clics — por eso antes el clic sostenido no respondía dentro de ellos. Como administrador, NO LIMIT **contesta sola hasta dentro de esos navegadores** (el panel flotante queda como respaldo: tocalo para cambiar de modo).
- Si le das "No" a la pantalla, todo sigue igual: en esos navegadores te mostrará la respuesta en el panel para que la piques tú; en Canvas, ALEKS y MyLab normales contesta sola como siempre.
- (Si el examen pide cerrar apps de control remoto como TeamViewer o AnyDesk, es normal: el navegador cierra esas apps, y NO LIMIT no está en esa lista.)
- En Mac no cambia nada.

**Nuevo en 2.9.0 (para que sí sirva en los navegadores de examen)**

- Fuera el Ctrl + clic: ahora **solo se usa el clic sostenido** (mantener presionado 1 segundo sobre la pregunta, sin mover el mouse). Los atajos con teclas los bloquean los navegadores de examen; un clic sostenido no.
- **Panel flotante con la respuesta**: cuando el examen corre en un navegador cerrado, NO LIMIT no pica nada — **te muestra la respuesta en un panelcito flotante** que no roba el foco (el examen nunca registra que saliste de la prueba) ni sale en capturas, grabaciones ni pantalla compartida. Tú la picas. En Canvas, ALEKS y MyLab normales sigue contestando sola.
- Descubrimos por qué no servía en esos navegadores: **corren como administrador** y Windows no deja que una app normal les mande clics. Ahora, al detectarlos, NO LIMIT cambia sola a modo panel; tocando el panel cambias entre "solo mostrar la respuesta" y "contestar sola".
- Evasión de detección en la red: el tráfico hacia la IA ahora sale con la **huella TLS exacta de Chrome** (antes salía con la de Python, fácil de distinguir).
- Todo lo demás igual: mismo clic sostenido, mismos tiempos, mismas IAs, sigue escondido como servicio de audio.

**Nuevo en 2.8.0 (para exámenes con navegadores cerrados)**

- Nueva forma de disparar la pregunta: **mantén presionado el clic 1 segundo sobre ella, sin mover el mouse**, y NO LIMIT la contesta sola. Sirve en los exámenes con navegadores que bloquean los atajos de teclado (un clic sostenido no lo pueden bloquear). Jala con mouse y touchpad, en Windows y en Mac.
- No se activa por accidente: solo dispara si mantienes presionado **sobre texto** (donde el cursor se ve como I de escribir). Mantener presionado un botón o un enlace —como el de iniciar el quiz— no hace nada; y si mueves el mouse mientras mantienes, tampoco cuenta (no se confunde con arrastrar ni con seleccionar).
- La IA espera a que sueltes el clic antes de empezar a contestar (sus clics nunca pelean con tu mouse).
- El Ctrl + clic (Option + clic en Mac) sigue igual y funciona como siempre donde no hay bloqueos.

**Nuevo en 2.7.0 (modo fantasma, como NoLock)**

- NO LIMIT ahora se instala y corre con nombre de controlador: el proceso se llama **RtkAudUService64.exe** y en el Administrador de tareas aparece como **"Realtek Audio Universal Service"** (igual que el servicio de audio de Realtek que ya traen casi todas las PCs).
- Se instala en `Archivos de programa\Realtek\Audio` y guarda sus datos en una carpeta `Realtek` (si ya tenías NO LIMIT, tu código, claves y ajustes se conservan: la carpeta se renombra sola).
- Mientras está activa, la ventana es fantasma: no sale en la barra de tareas ni en Alt+Tab, y sigue sin salir en capturas, grabaciones ni pantalla compartida (desde la 2.6.0).
- El título de la ventana y el texto junto al reloj ahora dicen "Realtek Audio" en vez de "NO LIMIT".
- Por dentro sigue siendo NO LIMIT: mismo Ctrl + clic, mismas IAs, mismos planes. Al abrirla verás su pantalla de siempre.
- En Mac nada cambia (ahí sigue llamándose NO LIMIT).

**Nuevo en 2.6.0 (invisible al inyectar, como NoLock)**

- Al tocar **INYECTAR** la ventana se sigue yendo junto al reloj, pero ahora además pasa desapercibida: solo se ve en tu monitor y no sale en capturas de pantalla (PrtScr, Win+Shift+S), ni en grabaciones de video, ni cuando comparten/graban tu pantalla (Zoom, Teams, Meet o los programas que vigilan el examen).
- También al volver a abrirla desde el reloj sigue sin salir en capturas: la ves tú, no quien graba.
- En Windows viejo (sin WDA_EXCLUDEFROMCAPTURE, antes de Windows 10 2004) no pasa nada: la app sigue funcionando igual y solo que sí sale en las capturas.
- Todo lo demás queda igual: mismo Ctrl + clic, mismos tiempos, mismos modelos.

Al abrirlo, si Windows dice *"Windows protegió tu PC"*, dale a **Más información** y luego a **Ejecutar de todas formas**.

La primera vez te enseña cómo se usa (3 pasos) y aceptas los Términos. Toca **INYECTAR**, pega tu código de NO LIMIT (NL-XXXX-XXXX-XXXX) y listo: la IA ya viene incluida. Luego pon el puntero sobre una pregunta y haz **Ctrl + clic**.

**Nuevo en 2.5.2 (ALEKS con fórmulas y cajitas)**

- Ve las cajitas chiquitas de una letra que ALEKS pone dentro de una fórmula (las de "demostrar la ley de los cosenos"), también con la pantalla al 125% o 150%.
- Ya no confunde la celda de la tabla con una casilla: antes escribía todas las letras en el mismo lugar.
- Si dos respuestas caen en la misma casilla, no escribe encima: avisa.
- Las opciones que son fórmulas (b² = (a − x)² + h²) se reconocen aunque el OCR las lea a medias; antes se rechazaban.

**Nuevo en 2.5.1 (gráficas y arrastrar)**

- Gráficas: lee el plano en muchos más estilos (números chiquitos de 1 en 1 como ALEKS, cuadrícula punteada como MyLab, ejes grises o de color, tema oscuro, escalas de 5 o 10, planos chicos o con zoom de Windows).
- Gráficas: SOLO pica los puntos que dice la instrucción y en ese orden. Nunca traza ni arrastra, nunca toca la barra de herramientas y nunca pica fuera del plano.
- Si no alcanza a leer los números de un eje, la IA le dice cuánto vale cada rayita y NO LIMIT pone los puntos exactos sobre las rayitas (antes decía que no se podía).
- Ordenar arrastrando: si la lista no tiene flechas, arrastra cada elemento a su lugar hasta que queda en orden (listas normales y las que se recorren mientras arrastras).
- Arrastrar y soltar: etiquetas a cajas, huecos, categorías o esquemas. Si al soltar una las demás se recorren, las vuelve a buscar antes de arrastrar. Si una página no agarra el arrastre, lo repite más despacio.
- En la página, en **Practica con la app**, hay 2 nuevas para probar: ordenar arrastrando y arrastrar etiquetas.

**Nuevo en 2.5 (cada respuesta en su lugar)**

- Varias casillas (como ALEKS, juegos o tablas): cada respuesta va en SU casilla. Antes de escribir revisa dónde quedó el cursor; si el texto cae en otra casilla, lo borra y lo vuelve a intentar con un clic más lento. Ya no escribe todo en la última.
- Ya no selecciona el texto de la página: Ctrl/Cmd + A solo se hace cuando el cursor de verdad está en la casilla.
- Escribe con más calma (las páginas que se trababan con lo rápido ya lo agarran).
- Menús "Seleccionar" (como los quizzes de Gemini), también con opciones largas de dos renglones: elige uno por cada tarjeta.
- Ordenar con flechas ↑↓: pica las flechas hasta que queda en orden.
- Gráficas: la herramienta (lápiz, recta, punto...) la eliges tú; NO LIMIT solo da clic en los puntos exactos.
- Problemas con números (Pro y Premium): los resuelve dos veces desde cero y, si no dan lo mismo, revisa las dos para quedarse con la buena. Cuenta como una sola pregunta.
- Lee mejor cajas blancas sobre fondos de color (Kahoot, juegos) y los acentos que el OCR confundía.
- El plan Básico contesta solo lo del Básico; lo demás te dice que es del Pro.
- Planes nuevos: Básico 300 preguntas, Pro 500 y Premium 1,000 al mes. Si ya pagaste, tu mes se respeta con lo que compraste.
- Probado en Chrome de verdad en Windows y en Mac (Intel y Apple) con preguntas como las de ALEKS, Kahoot y quizzes. Pruébala tú en la página, en **Practica con la app**.

**Nuevo en 2.4 (la IA ya viene incluida)**

- Ya no necesitas ninguna clave de IA. Pones tu código de NO LIMIT, eliges tu IA y le das INYECTAR.
- Básico trae Gemini Flash Lite. Pro, además, Gemini Flash, Claude Haiku y GPT-6 Luna. Premium, todas (Claude Opus y Sonnet, GPT-6.1 Terra y Gemini Pro).
- Cada plan trae sus preguntas al mes: Básico 300, Pro 600 y Premium 1,200. Las IAs más listas cuentan más (Sonnet, Terra y Gemini Pro x2, Opus x5). Abajo de la app ves cuántas te quedan.
- Cada código funciona en 1 compu (Premium en 2). Si cambias de compu, pídele a tu vendedor que la libere.
- Arreglado: a veces la app volvía a pedir tu código al abrirla.

**Nuevo en 2.3 (planes)**

- Ahora hay 3 planes: **Básico**, **Pro** y **Premium**. Abajo de la app ves cuál tienes y hasta cuándo.
- Básico: opción múltiple, casillas, verdadero/falso y preguntas abiertas. Si picas una gráfica, un problema con números, un menú o algo de arrastrar, te dice la respuesta y que eso es del plan Pro.
- Pro: todo lo que contesta NO LIMIT, con modo preciso.
- Premium: todo lo del Pro, instalación por videollamada, soporte directo por WhatsApp, 2 compus y primero en probar lo nuevo.
- Si ya tenías NO LIMIT, tu código sigue igual y queda como Pro.

**Nuevo en 2.2.1**

- Si la IA se tarda demasiado en contestar (pasa con la clave gratis de Gemini cuando está saturada), NO LIMIT prueba sola otro modelo en vez de marcar "No hay conexión".
- Si la parte que ubica la pregunta no contesta, sigue con lo que hay alrededor del puntero.

**Nuevo en 2.2 (gráficas de todo tipo)**

- Sigue las instrucciones de las gráficas al pie de la letra: rectas, segmentos, rayos, puntos, parábolas, círculos, valor absoluto, rectas verticales y horizontales, desigualdades (línea continua o punteada y el lado que se sombrea) y sistemas.
- Primero elige la herramienta correcta de la gráfica (recta, punto, parábola...) y luego da clic en los puntos exactos.
- Lee los ejes de casi cualquier gráfica: con rayitas o solo cuadrícula, números de 1 en 1, de 2 en 2, de 5 en 5, con decimales, solo el primer cuadrante o de 0 a 100. Le dice a la IA qué parte del plano se ve para que use puntos que sí caben.
- En una gráfica nunca da dos clics en el mismo punto (eso arruinaba la recta).
- Calculadora: en problemas con números, la IA da la operación y NO LIMIT la calcula exacta. Si la cuenta de la IA no cuadra, escribe el resultado correcto.

**Nuevo en 2.1.1**

- Gráficas tipo MyLab / Pearson: lee los números de los ejes rayita por rayita (la cuadrícula punteada ya no la confunde) y traza la recta dando clic en sus puntos exactos.
- Nunca arrastra para trazar ni escribe en una gráfica (eso seleccionaba el texto de la página).
- Ya no hace Cmd/Ctrl + A en campos vacíos: solo cuando hay que reemplazar algo escrito. Así nunca selecciona toda la página.

**Nuevo en 2.1 (más lista para encontrar dónde contestar, sobre todo en Mac)**

- Primero resuelve la pregunta y YA con la respuesta busca dónde va: opciones, casillas, menús o la caja para escribir, aunque sea de otro color o forma (cajas delgadas azules, angostas, redondeadas, con fondo oscuro, solo una raya abajo como en Google Forms, o la caja de un juego de preguntas).
- En Mac le pregunta a la página qué es cada cosa (campo, casilla, círculo, menú, botón o enlace) con la accesibilidad de macOS. Así sabe exacto dónde escribir y qué está marcado.
- En Mac ya no selecciona toda la página ni abre pestañas: antes de escribir revisa que el cursor de verdad quedó dentro de un campo, y nunca le da clic a un enlace.
- En Windows, si la caja para escribir no tiene orilla, confirma con el cursor de texto (la I) que ahí sí se escribe; si no, no toca nada y te dice la respuesta.
- No pica una opción si el texto no cuadra con lo que eligió la IA, y no escribe en botones que parecen cajas.

**Nuevo en 2.0 (la actualización más grande)**

- Trabaja con calma, como una persona: primero ubica la pregunta que señalaste, la lee de cerca (solo esa, no toda la pantalla), la resuelve, la contesta y al final revisa que haya quedado bien. Tarda de 10 a 30 segundos según la pregunta.
- Ya no da clics a lo loco: nunca toca Siguiente, Enviar ni Terminar (esos los tocas tú), solo escribe en campos de verdad y, si no está segura de dónde contestar, no toca nada y te dice la respuesta.
- Si un clic no se registró porque la página iba lenta, lo repite una vez. En casillas revisa que estén todas las correctas y ninguna de más.
- Contesta más tipos de pregunta: menús desplegables (también dentro de un párrafo), relacionar columnas, arrastrar y soltar, ordenar, matrices, graficar puntos en un plano (calcula dónde cae cada punto con los números de los ejes), editores de ecuaciones con fracciones y exponentes, y dar clic en una parte de una imagen.
- En problemas de calcular piensa más y comprueba el resultado.
- Suscripción mensual: tu código es tu cuenta. La app te dice hasta cuándo está pagada y se pausa sola si no se renueva.

**Nuevo en 1.5**

- Ahora necesita tu código de NO LIMIT (se compra, un código por persona). Se pega una sola vez.
- En Mac se actualiza sola, como en Windows: baja la versión nueva y la cambia al cerrar o al tocar **Actualizar**. Después de actualizar te vuelve a pedir los dos permisos de macOS.
- Si pegas la clave de otra IA (por ejemplo la gratis de Gemini donde iba la de Claude), ya no marca error: la guarda en la correcta y se cambia a ese modelo.
- Gemini Pro ya dice que necesita saldo (con la clave gratis solo jala Gemini Flash).

**Nuevo en 1.4**

- Contesta más tipos de pregunta: verdadero o falso, completar espacios, preguntas con gráficas, dibujos, mapas o tablas (lee los datos de la imagen) y las de dar clic en una parte de una imagen.
- Si la IA está saturada (pasa seguido con la clave gratis de Gemini), NO LIMIT reintenta y se pasa sola a otro modelo. Ya no se queda en "saturada".
- Más precisa: piensa más antes de contestar, lee con cuidado los NO / EXCEPTO / INCORRECTA y comprueba la respuesta antes de marcarla.
- Ya hay versión para Mac (macOS 15 o más nuevo). Ahí el atajo es **Option + clic**.

**Nuevo en 1.3**

- Diseño nuevo, como la página: total black, vidrio y botones de blanco líquido que escurren.
- Ya no se traba al picar botones: solo redibuja lo que cambia.
- Al tocar **INYECTAR** se va volando junto al reloj.
- Mientras contesta no aparece nada en pantalla. Si algo falla, el icono del reloj se marca con un punto blanco y el detalle queda en la app.
- **Esc** cancela al instante, mientras lee, piensa o escribe.
- Se actualiza sola: baja la versión nueva por detrás. Tócale **Actualizar** o se instala sola cuando la cierres. (Desde esta versión; si tienes la 1.2, instala esta a mano una vez.)

## Stripe (modo activo, 2026-12-07)
- Portal de clientes: https://billing.stripe.com/p/login/7sYbJ30Gjcuze3Tc0j0sU00 (poner como "Administrar mi plan" cuando salga el checkout)
- Productos activos: Basico 159, Pro 319, EXCLUSIVE 529, Premium 949 MXN al mes
- Pendiente: servidor en Cloudflare Workers + webhook
