# M0 — Spike ODP: notas y verificación pendiente

## Qué genera el spike

Históricamente, `generateSpikeOdp()` producía un `.odp` con una slide por voz
(Syne, Instrument Serif, Space Grotesk), cada una con una imagen horneada
(recorte cover + esquinas redondeadas sobre el fondo) y texto en caja editable,
descargado con el botón **Export test ODP**. En M6 ese botón pasó a exportar el
deck actual completo (el generador compartido `generateOdp()` quedó como base;
el archivo del spike fue eliminado).

Estructura del paquete: `mimetype` primero y sin comprimir,
`content.xml`, `styles.xml`, `meta.xml`, `META-INF/manifest.xml`, `Pictures/`.
Página 28 × 15,75 cm; 1 px = 28/1920 cm; fuente en pt = px × 0,4134 (§12).

## Verificación automática ya hecha

- El zip abre, `mimetype` es la primera entrada y está almacenada (sin comprimir).
- `content.xml` es XML bien formado y referencia Syne, Instrument Serif,
  Space Grotesk y Manrope por nombre con su peso (`fo:font-weight`).
- **Fix de fuentes (2026-12-12):** la primera importación en Google Slides
  perdió todas las fuentes (las imágenes redondeadas sí funcionaron). Causa:
  los estilos de texto se declaraban `style:family="text"` aplicándose a
  `<text:p>`, que espera paragraph styles; los importadores los ignoraban.
  Corregido a `family="paragraph"` + familias entrecomilladas. Verificado:
  LibreOffice re-exporta el spike conservando familias, pesos (Syne 800) y
  tamaños, y `e2e/smoke.spec.ts` aserta la estructura. Falta re-confirmar en
  Google Slides.
- **Fix de fondo (2026-12-12):** con las fuentes corregidas, las slides dark
  importaron con fondo blanco: el rectángulo de fondo se emitía como
  `<draw:frame><draw:rect/></draw:frame>`, pero en ODF las formas llevan su
  propia geometría (`<draw:rect draw:style-name="…" svg:x="…"/>` directo) y
  los importadores descartaban la envuelta. Corregido en el generador;
  verificado renderizando con LibreOffice (esquinas negras en págs. dark).
- **ODF Validator (M6):** el validador oficial (`org.odftoolkit:odfvalidator`)
  encontró que `<style:page-layout>` y `<style:master-page>` no pertenecen a
  `<office:styles>` de `styles.xml`: el primero va en
  `<office:automatic-styles>` y el segundo en `<office:master-styles>`.
  Corregido; el validador ahora pasa sin errores sobre los archivos generados.
- El botón de la UI ahora exporta **el deck actual** (el spike quedó como
  código histórico del generador, sin botón propio).

## Pendiente (postergado por decisión del usuario, 2026-12-12)

Importar el spike corregido en **Google Slides** y documentar ahí qué se conserva:

- [ ] ¿Syne **800** llega como 800 o se degrada a 700? (riesgo principal, §12)
- [ ] Pesos de Space Grotesk 700 e Instrument Serif 400.
- [ ] Posiciones/tamaños de las cajas (redondeo px→cm) y del título.
- [ ] Esquinas redondeadas de la imagen horneada y color compuesto en las esquinas.
- [ ] Fondo de página (rectángulo a sangre completa) e imagen de fondo en tema claro.

Si Syne se degrada, consultar antes de cambiar el peso o rasterizar títulos.
Recién con esa importación se podrá dar por cumplido el criterio de
aceptación original de M0; hasta entonces queda como riesgo abierto
(decisión: avanzar a M1 sin pausa).
