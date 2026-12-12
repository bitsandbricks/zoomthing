# Decisiones y defaults adoptados

Registro de las decisiones tomadas antes de M0/M1 (2026-12-12) y de los
defaults que se definieron donde el plan es ambiguo. El plan (§1) pide
preguntar ante ambigüedades; el usuario eligió para este alcance
«proponé y documentá»: cada default de abajo puede revertirse en un commit.

## Decisiones del usuario

1. **Runtime:** Node 22 (`.nvmrc`) + npm, versiones fijadas en `package-lock.json`.
2. **Ritmo de hitos:** se avanza de M0 a M1 **sin pausa**, sin esperar la
   importación manual en Google Slides.
3. **Prueba en Google Slides postergada:** el criterio de aceptación original
   de M0 exigía importar el spike en Google Slides (¿Syne 800 llega como 700?).
   Queda como riesgo abierto; ver `docs/m0-odp-notes.md`. No se cambia el peso
   de Syne ni se rasterizan títulos sin volver a consultar (§12 del plan).
4. **Fuentes:** descargar estáticas oficiales de `google/fonts` (estáticas
   cuando existen; instanciadas desde la variable con `fontTools` cuando no):
   Syne 800 (`wght=800`), Space Grotesk 700, Manrope 400/500/600,
   Newsreader 400 (`opsz=36`, peso de texto), JetBrains Mono 400 e Instrument
   Serif 400 (ya estática). Sin itálicas. Nunca sintetizar pesos (§5).
5. **Git:** repo inicializado con remote
   `https://github.com/bitsandbricks/zoomthing.git`.
6. **Assets de prueba:** sintéticos generados (`src/fixtures/`), sin datos
   personales; incluye foto vertical y gráfico con transparencia en modo Fit.

## Defaults ante ambigüedades

### Deck nuevo y mapeo de textos

- Deck nuevo: tema `dark`, voz `syne`, una slide `titulo` vacía.
- `titulo`: `title` (display) + `body` (bajada 36px), apilados en el bloque anclado.
- `imagen-texto-h/v`: `title` (display) + `body` (36px) apilados en la caja de texto.
- `frase`: `title` (display) + `source` (atribución, 36px texto).
- `dato`: `title` (número display) + `body` (contexto 36px) + `source` (fuente, 24px mono).
- `codigo`: `title` (display 56–72) + `code` (mono, tamaño único buscado entre 28–40).
- `seccion`: `title` (display, anclado abajo).
- Templates de imagen: sin textos; epígrafe y crédito viven en `ImageSlot`.

### Texto y layout

- Interlineados: display según voz (Syne 1.05, Instrument Serif 1.12,
  Space Grotesk 1.05); texto chico 1.25; etiquetas 1.3; código 1.4.
- El aviso de desborde en el editor es un chip + contorno discontinuo
  (solo en modo edición; nunca en presentación/impresión).
  La acción «partir la slide» (§7) se implementa en M3.
- Filtros: blanco y negro = luminancia Rec.709; duotono = luminancia mapeada
  del acento oscurecido (×0.45 hacia negro) a blanco. En M1 la vista previa
  del editor usa aproximaciones CSS (`grayscale` + mezcla de color);
  la función en canvas compartida (`render/applyFilter.ts`) ya se usa al
  hornear para ODP y pasa a ser la vista previa en M2.

### Editor / estado / persistencia

- Fuente de la UI: Manrope 400/500/600 (solo interfaz; no es una voz de slide).
  Manrope reemplazó a Inter también como texto de las voces `syne` e
  `instrument` por decisión del usuario (post-M6).
- Selector de template: 10 entradas; las variantes horizontales/verticales se
  distinguen en la etiqueta i18n (`Image pair · Horizontal`, etc.).
- IndexedDB con la librería `idb`; autoguardado con debounce de 600ms.
- Historial: snapshots manuales de `Deck` sobre Zustand (sin librería extra),
  con tope de 100 pasos. El Deshacer global ignora eventos originados dentro
  de un texto editable (manda el undo del navegador mientras se escribe).

### Imágenes (M2)

- Destino al cargar: soltar asigna a la caja destino (varios archivos se
  reparten en orden desde esa caja); pegar usa la caja bajo el cursor o la
  primera vacía (o la primera si están todas ocupadas). Reemplazar conserva
  Fit/zoom/filtro/epígrafe del slot.
- `assetId` = SHA-256 hex de los bytes ya optimizados (dedupe). SVG sin
  tamaño intrínseco: atributos → viewBox → 1920×1080. WebP se guarda tal cual.
- Optimización: MozJPEG q82 en worker solo si pesa al menos 10% menos;
  Oxipng solo si pesa menos; si el worker falla se reintenta en el hilo
  principal y, en última instancia, se guarda el archivo original.
- Zoom/pan: el encuadre se edita como override local y se confirma **una**
  entrada de historial al salir del modo zoom. La preview filtrada se
  rasteriza con tope de 4096px por lado (caché de sesión); las exportaciones
  hornean siempre desde el original a resolución completa.

### Edición y archivos (M3)

- Pegar una lista (≥2 líneas con marcador `-`/`•`/`*`/`N.`) crea una slide
  `frase` por ítem, sin marcador, en un solo paso de Deshacer. Si la slide
  actual está vacía la reemplaza; si no, inserta después de la actual. Sin
  marcadores, el paste es texto plano normal (incluido en `codigo`).
- Partir por desborde (§7): la segunda slide conserva template, opciones e
  imágenes, pero solo lleva el resto del campo partido; el primero conserva
  todo lo demás.
- Atajos: `Alt+N` nueva slide y `Ctrl+D` duplicar (funcionan también con foco
  en el texto de la slide, no en inputs de formulario); `Ctrl+C`/`Ctrl+V`
  copian/pegan la slide fuera de la edición de texto (portapapeles interno);
  Deshacer dentro de un texto editable sigue siendo el del navegador hasta
  salir del campo. La barra superior no lleva botones de deshacer/duplicar.
- `.zoom`: al abrir se valida y migra antes de tocar el estado; un archivo
  inválido muestra error y no pisa el deck actual. Cambiar de deck (nuevo,
  reciente o `.zoom`) primero fuerza el autoguardado del saliente.

### Presentación (M4)

- Entrada con el botón Present o `F5` / `Ctrl+Shift+Enter`; pantalla completa
  con fallback a ventana si el navegador la niega. Salir del fullscreen con
  Esc cierra también la presentación (el Esc del navegador no llega a la página).
- En presentación la rueda/pinch hace zoom en vivo directamente sobre la
  imagen (sin modo previo) y arrastrar panea; nada de eso se guarda. La tecla
  `0` descarta el zoom en vivo y vuelve al encuadre guardado de la slide.
- Transición de zoom (§10): interpola desde el encuadre efectivo (incluido el
  zoom en vivo) al guardado destino, 600ms ease-in-out, zoom en escala
  logarítmica; solo si template, imágenes y Fit coinciden.

### PDF (M5)

- La vista de impresión reutiliza el componente `Slide` a resolución nativa
  (1920×1080 por página, `@page` sin márgenes), montada vía portal en el
  body y visible solo en `@media print`.
- Las imágenes se hornean como en ODP pero a hasta 2× la caja (sin superar la
  resolución fuente), con MozJPEG q85 para fotos y PNG si el asset original
  es PNG/SVG. Los epígrafes quedan como texto DOM seleccionable, no horneados.
- Antes de `window.print()` se esperan fuentes y el `decode()` de las
  imágenes fuente y horneadas; la vista se desmonta en `afterprint`.

### ODP completo (M6)

- El botón ODP exporta el deck actual. Las imágenes se hornean a ≤1.5× la
  caja (PNG si el asset original es PNG/SVG o el slot está en Fit; JPEG en
  el resto); si el resultado supera los 100 MB de Google Slides se baja la
  resolución (1×, 0.75×, 0.5×) y se avisa.
- Los epígrafes se exportan como cajas de texto editables con relleno oscuro
  (CAP), no horneados en la imagen.
- `styles.xml` sigue el esquema ODF: `page-layout` en
  `<office:automatic-styles>` y `master-page` en `<office:master-styles>`
  (verificado con el ODF Validator oficial, sin errores).
- Pulido tras la primera importación real: pesos pesados como familias con
  nombre de estilo (`Syne ExtraBold`, `Space Grotesk Bold`) porque el peso
  numérico solo se perdía en Google Slides; interlineado explícito por
  párrafo y cajas de texto ajustadas a la altura del contenido (antes el
  texto largo se desplazaba y desbordaba); y corrección de la escala de
  horneado (salía con el factor invertido y las imágenes Fit se veían
  pixeladas en Slides); y cero inset de texto vía `fo:padding-*="0cm"` en el
  estilo de las cajas (el default del importador desplazaba todo a la
  derecha/abajo; medido con `pdftotext -bbox`: xMin = 39.7pt = 1.4cm exactos).

### ODP (spike M0)

- El generador comparte geometría, `cropRect`, cortes de línea y filtros con
  el renderer; las imágenes se hornean (JPEG sobre fondo en cover, PNG
  transparente en Fit) a hasta 1.5× la caja sin superar la resolución fuente.
- Los epígrafes todavía no se exportan como forma de texto en ODP (pendiente M6).
