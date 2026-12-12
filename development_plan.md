# ZOOMthing — Plan de desarrollo


## 1. Instrucciones 

- Implementá los hitos en orden y no pases al siguiente hasta cumplir sus criterios de aceptación.
- No agregues funciones que no estén en este documento. Las restricciones son parte del producto.
- Si algo es ambiguo, preguntá antes de implementarlo.
- Usá las versiones estables actuales de las dependencias y fijalas en el lockfile.

## 2. Producto y alcance

ZOOMthing es un editor y visor de slide decks para las clases y presentaciones del Taller Alsina. Es minimalista y *opinionated*: por default produce slides llamativas, minimalistas y bold. La función central son las imágenes con recorte automático y zoom y pan no destructivos.

**En la v1:** templates fijos, temas dark y light, tres voces tipográficas, imágenes con zoom, modo presentación, guardado local y exportación a PDF y ODP (para Google Slides). Interfaz en inglés, preparada para sumar otros idiomas.

**Fuera de la v1:** posicionamiento libre, selector de tamaño o de fuente, bullets, video, tablas, generación de gráficos, animaciones (salvo la transición de zoom), colaboración, nube, cuentas y exportación a PPTX.

## 3. Stack y arquitectura

- Web app local sin backend: Vite, TypeScript (strict) y React.
- Estado: Zustand, con historial para deshacer y rehacer.
- Internacionalización: react-i18next, con `en.json` como único idioma en la v1.
- Zip para `.zoom` y ODP: fflate.
- Autoguardado: IndexedDB.
- Tests: Vitest y Playwright.
- Fuentes incluidas en el repo como TTF **estáticos** (licencia OFL). La app no depende de la red.

Principio de arquitectura: **un solo modelo de slide**. Editor, presentación, PDF y ODP leen el mismo modelo y la misma geometría de templates. Ningún renderer define posiciones propias.

```
src/
  model/       tipos, validación, migraciones
  design/      tokens, temas, voces, templates
  layout/      autofit, cortes de línea, cropRect
  render/      componente Slide (editor, presentación, impresión)
  editor/      UI de edición
  present/     modo presentación
  i18n/        textos de interfaz por idioma
  storage/     IndexedDB, .zoom
  export/pdf/
  export/odp/
```

## 4. Modelo de datos

```ts
type Theme = 'dark' | 'light';
type Voice = 'syne' | 'instrument' | 'grotesk';
type TemplateId =
  | 'titulo' | 'imagen-full' | 'par-horizontal' | 'par-vertical'
  | 'imagen-texto-h' | 'imagen-texto-v'
  | 'frase' | 'dato' | 'codigo' | 'seccion';

interface Deck {
  schemaVersion: 1;
  id: string;
  title: string;
  theme: Theme;
  voice: Voice;
  slides: Slide[];
  assets: Record<string, Asset>;
}

interface Slide {
  id: string;
  template: TemplateId;
  anchor?: 'top' | 'middle' | 'bottom';   // titulo
  swapped?: boolean;                      // imagen-texto: invierte el orden
  sectionStyle?: 'inverted' | 'accent';   // seccion
  texts: Partial<Record<'title' | 'body' | 'source' | 'code', string>>;
  images: (ImageSlot | null)[];
}

interface ImageSlot {
  assetId: string;
  fit: 'cover' | 'contain';   // contain = modo "entera"
  zoom: number;               // 1 a 8
  focusX: number;             // 0 a 1, sobre la imagen original
  focusY: number;
  filter: 'none' | 'bw' | 'duotone';
  caption?: string;
  credit?: string;
}

interface Asset {
  id: string;                 // hash del contenido, para deduplicar
  mime: string;
  width: number;              // ya aplicada la orientación EXIF
  height: number;
}
```

## 5. Sistema de diseño

Lienzo virtual de **1920×1080**, escalado a la ventana con una transformación CSS. Todas las medidas están en px del lienzo.

| Token | Valor |
| --- | --- |
| Margen de imágenes | 24 |
| Separación entre imágenes (gutter) | 24 |
| Margen de texto | 96 |
| Radio de esquinas de imagen | 32 |
| Fondo / texto, dark | #000000 / #FFFFFF |
| Fondo / texto, light | #FFFFFF / #000000 |
| Acento (azul pizarra), light / dark | #466479 / #5E849D |

El acento es el único color adicional y es opcional. Usa el valor del tema efectivo de la slide: #466479 en light y #5E849D en dark.

| Voz | Display | Texto |
| --- | --- | --- |
| `syne` | Syne 800 | Manrope 400 |
| `instrument` | Instrument Serif 400 | Manrope 400 |
| `grotesk` | Space Grotesk 700 | Newsreader 400 |

Código, epígrafes y fuentes de datos usan JetBrains Mono. Instrument Serif no tiene negrita: nunca sintetizar pesos.

**Escala:** cada slide tiene como máximo dos tamaños, uno enorme (display, con autoajuste) y uno chico (36 px). Las etiquetas de 24 px (epígrafe, crédito, fuente) son la única excepción.

**Alineación:** siempre a la izquierda.

## 6. Templates

Cajas como (x, y, ancho, alto).

| Template | Cajas | Display (mín–máx) |
| --- | --- | --- |
| `titulo` | bloque título + bajada: (96,96,1728,888), anclado arriba, medio o abajo | 96–240 |
| `imagen-full` | imagen (24,24,1872,1032): margen visible para las esquinas redondeadas; admite zoom y pan | — |
| `par-horizontal` | (24,24,924,1032) y (972,24,924,1032) | — |
| `par-vertical` | (24,24,1872,504) y (24,552,1872,504) | — |
| `imagen-texto-h` | imagen (24,24,1116,1032), texto (1236,96,588,888). Swapped: texto (96,96,588,888), imagen (780,24,1116,1032) | 64–128 |
| `imagen-texto-v` | imagen (24,24,1872,696), texto (96,792,1728,192). Swapped: texto (96,96,1728,192), imagen (24,360,1872,696) | 64–96 |
| `frase` | frase (96,96,1728,792), atribución (96,936,1728,48) | 72–160 |
| `dato` | número (96,96,1728,624), contexto (96,744,1728,168), fuente (96,936,1728,48) | 200–480 |
| `codigo` | título (96,96,1728,96), código (96,240,1728,744) | título 56–72 |
| `seccion` | título (96,96,1728,888), anclado abajo | 120–240 |

- `seccion` usa el tema invertido del deck o el acento pleno como fondo (con texto blanco).
- `codigo` usa un solo tamaño entre 28 y 40 px, respeta espacios y tabs y no parte líneas. Sin resaltado de sintaxis en la v1.
- Los epígrafes son una pastilla con radio completo sobre la esquina inferior izquierda de la imagen, a 24 px del borde. El crédito va en la misma pastilla.

## 7. Reglas de texto

- **Autoajuste:** búsqueda binaria del mayor tamaño que entra en la caja, entre el mínimo y el máximo, después de `document.fonts.ready`. No se guarda en el modelo: se calcula.
- **Desborde:** si no entra al mínimo, no achicar más. Mostrar un aviso y ofrecer partir la slide en dos, cortando en un fin de oración o de línea.
- **Sin bullets:** al pegar una lista de dos o más ítems, crear una slide `frase` por ítem, sin el marcador. Un solo Deshacer revierte todo.
- **Cortes de línea:** `layout/` expone las líneas resultantes de cada caja. El ODP usa esas mismas líneas.

## 8. Imágenes

**Carga:** drag and drop sobre el contenedor, clic para elegir archivo, o pegar desde el portapapeles. Formatos: JPEG, PNG, WebP y SVG (rasterizar al exportar). Guardar siempre la imagen completa, sin recortar.

**Optimización al cargar**, automática y sin opciones:

- JPEG: recomprimir en un Web Worker con MozJPEG ([`@jsquash/jpeg`](https://github.com/jamsinclair/jSquash)), calidad 82, **con las mismas dimensiones en píxeles**.
- Aplicar antes la orientación EXIF. El archivo optimizado no lleva metadatos, tampoco la ubicación GPS.
- Usar la versión optimizada solo si pesa al menos 10 % menos; si no, dejar el archivo como está. Se optimiza una sola vez.
- PNG: optimizar sin pérdida con `@jsquash/oxipng`, sin convertir a JPEG.
- Se guarda solo la versión elegida, no una copia adicional del original.

**Recorte**, única fuente de verdad para todos los renderers:

```ts
function cropRect(iw, ih, bw, bh, zoom, fx, fy, fit) {
  const base = fit === 'cover' ? Math.max : Math.min;
  const s = base(bw / iw, bh / ih) * zoom;
  // rectángulo visible dentro de la caja, centrado
  const dw = Math.min(bw, iw * s), dh = Math.min(bh, ih * s);
  const dx = (bw - dw) / 2, dy = (bh - dh) / 2;
  // porción de la imagen original
  const sw = dw / s, sh = dh / s;
  const sx = clamp(fx * iw - sw / 2, 0, iw - sw);
  const sy = clamp(fy * ih - sh / 2, 0, ih - sh);
  return { sx, sy, sw, sh, dx, dy, dw, dh };
}
```

**Interacción:**

- Un ícono de zoom sobre el contenedor activa el modo; Esc o un clic afuera salen. Vale para todos los templates con imagen, incluido imagen-full.
- La rueda o el pinch hacen zoom hacia el cursor (el punto bajo el cursor queda fijo).
- Arrastrar hace pan. Dividir el desplazamiento por la escala de la ventana y por `s`.
- Después de cada gesto, recalcular el foco a partir del rectángulo ya limitado, para que no queden zonas muertas al volver a arrastrar.
- Doble clic restablece zoom 1 y foco central.

**Modo "entera" (`contain`):** para gráficos, mapas y capturas. Con zoom 1 muestra la imagen completa sobre el fondo. Admite zoom y pan: al acercar, la imagen crece hasta llenar la caja y después se recorta. En un eje donde no llena la caja, queda centrada. Las esquinas redondeadas se aplican al rectángulo visible.

**Filtros:** blanco y negro, o duotono entre un acento oscurecido y blanco. Procesar los píxeles en canvas, con la misma función para vista previa y exportación.

## 9. Interfaz de edición

- Columna izquierda: miniaturas, con arrastre para reordenar, duplicar y borrar.
- Centro: la slide, editable en el lugar (clic en un texto y escribir).
- Barra mínima: template, ancla o swap, tema y voz del deck, presentar, exportar.
- Controles de imagen solo al pasar el mouse: zoom, reemplazar, entera, filtro, epígrafe.
- Atajos: deshacer, rehacer, duplicar slide, nueva slide y presentar.
- Al cambiar de template se conservan textos e imágenes. El contenido que no entra queda guardado y reaparece si se vuelve atrás.

**Idioma:** toda la interfaz va en inglés, sin textos escritos en los componentes (todo pasa por claves de i18n). Templates: *Title, Full image, Image pair, Image + text, Big quote, Big number, Code, Section*; el modo "entera" se llama *Fit*. El idioma de la interfaz no afecta el contenido de las slides.

## 10. Modo presentación

- Pantalla completa; navegación con flechas, espacio y Esc.
- Zoom y pan en vivo sobre cualquier imagen, en `cover` o en `contain`. No se guarda; la tecla 0 restablece.
- **Transición de zoom:** si dos slides consecutivas tienen el mismo template y las mismas imágenes con distinto encuadre, interpolar entre ambos en 600 ms con ease-in-out (zoom en escala logarítmica). Funciona en los dos sentidos.
- Todo lo demás es corte seco.

## 11. Guardado

- Autoguardado en IndexedDB con debounce, y lista de decks recientes.
- Archivo `.zoom`: zip con `deck.json` y `assets/<hash>.<ext>`.
- Validar al abrir y migrar según `schemaVersion`. Un archivo inválido muestra un error y no pisa el deck actual.

## 12. Exportación

### PDF

- Vista de impresión con todas las slides, usando el mismo componente `Slide`.
- `@page { size: 1920px 1080px; margin: 0 }` y `print-color-adjust: exact`.
- Antes de `window.print()`, esperar las fuentes y el `decode()` de todas las imágenes.
- Pre-recortar en canvas a hasta 2× el tamaño de la caja, sin escalar por encima del original. Fotos en JPEG con MozJPEG, calidad 85; PNG si el original es PNG o SVG.
- El texto tiene que quedar vectorial y seleccionable. Navegador objetivo: Chrome o Chromium. Verificar que Chrome incruste los JPEG sin volver a inflarlos.

### ODP (para Google Slides)

Generarlo directamente (XML + zip). El destino es la importación en **Google Slides**: lo que cuenta es cómo se ve ahí.

- Paquete: `mimetype` como primera entrada y sin comprimir, `content.xml`, `styles.xml`, `meta.xml`, `META-INF/manifest.xml`, `Pictures/`.
- Página de 28 × 15,75 cm. Conversión: 1 px = 28/1920 cm; tamaño de fuente en pt = px × 0,4134.
- Fuentes: no embeberlas. Referenciarlas por su nombre en Google Fonts (`Syne`, `Manrope`, etc.) con `fo:font-family` y `fo:font-weight`. Google Slides [ignora las fuentes embebidas](https://help.gamma.app/en/articles/8022861-what-s-the-easiest-way-to-export-my-gamma) (documentado para PPTX; verificar con ODP).
- Riesgo a probar en M0: que Syne 800 llegue como 700. Si pasa, consultar antes de cambiar de peso o de rasterizar títulos.
- Imágenes horneadas con recorte, filtro y esquinas redondeadas. Fotos en JPEG, con las esquinas compuestas sobre el color de fondo de la slide; gráficos y capturas en PNG con transparencia.
- Peso: Google Slides convierte [hasta 100 MB](https://support.google.com/drive/answer/37603). Recortar a no más de 1,5× la caja; si aun así se excede, bajar la resolución y avisar.
- Textos en cajas editables (`draw:text-box`) con `text:line-break` explícitos, sin autoajuste y con un pequeño margen de ancho.
- Código: preservar espacios con `text:s` y tabs con `text:tab`.
- La transición de zoom queda como dos slides estáticas.

## 13. Hitos y criterios de aceptación

| Hito | Entrega | Se acepta cuando |
| --- | --- | --- |
| M0 | Scaffold, modelo, render escalado y prueba técnica de ODP en Google Slides (una slide por voz, con imagen redondeada y texto) | Importado en Google Slides conserva fuentes, pesos, posiciones y esquinas; lo que no se conserve queda documentado |
| M1 | Diez templates, temas, voces, autoajuste | Capturas de cada template × tema × voz sin desbordes |
| M2 | Carga de imágenes, zoom, pan, entera, filtros, epígrafes | Las fotos conservan sus dimensiones y nunca pesan más que el original. Tests de `cropRect` en los límites (en entera, zoom 1 muestra la imagen completa); nunca aparecen bordes vacíos en `cover` |
| M3 | Edición completa, i18n, deshacer, autoguardado, `.zoom` | Guardar, recargar y abrir devuelve un deck idéntico; no hay textos de interfaz fuera de i18n |
| M4 | Modo presentación y transición de zoom | Un deck se presenta entero solo con teclado y el zoom en vivo no modifica el deck |
| M5 | PDF | Una página 16:9 por slide, texto seleccionable, sin diferencias visibles con el editor |
| M6 | ODP completo | Pasa el ODF Validator; importado en Google Slides mantiene fuentes, cortes de línea y posiciones, y pesa menos de 100 MB |

Para M5 y M6, usar un deck de prueba fijo que incluya todos los templates, texto con tildes y eñes, código indentado, un gráfico en modo entera y una foto vertical con EXIF.

## 14. Decisiones confirmadas

1. Solo escritorio, con Chrome o Chromium.
2. El modo "entera" (*Fit*) usa zoom y pan.
3. Sin notas del orador en la v1.
