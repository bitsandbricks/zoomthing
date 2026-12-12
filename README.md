# ZOOMthing

Editor y visor local de slide decks (16:9, 1920×1080) para el Taller Alsina:
templates fijos y opinionados, temas dark/light, tres voces tipográficas e
imágenes con zoom/pan no destructivo. Sin backend, sin red en runtime:
las fuentes van empaquetadas en el repo.

El plan completo está en [`development_plan.md`](./development_plan.md).
Este repo implementa ese plan por hitos.

## Estado

| Hito | Estado |
| --- | --- |
| **M0** Scaffold, modelo, render escalado, spike ODP | ✅ Implementado (ver nota sobre Google Slides abajo) |
| **M1** Diez templates, temas, voces, autoajuste | ✅ Implementado + capturas de verificación |
| **M2** Imágenes: carga, zoom/pan, Fit, filtros, epígrafes | ✅ Implementado (drop/browse/paste, optimización MozJPEG/Oxipng, persistencia en IndexedDB) |
| **M3** Edición completa, i18n, deshacer, autoguardado, `.zoom` | ✅ Implementado (round-trip `.zoom` verificado, recientes, listas al pegar, partir slide, atajos) |
| **M4** Presentación y transición de zoom | ✅ Implementado (pantalla completa, teclado, zoom en vivo descartable, transición 600ms) |
| **M5** PDF | ✅ Implementado (página 1920×1080 por slide, texto seleccionable, imágenes horneadas 2×/MozJPEG q85) |
| **M6** ODP completo | ✅ Implementado (export del deck actual, epígrafes editables, pasa el ODF Validator; confirmación visual en Google Slides pendiente) |

### Nota M0 / Google Slides

Por decisión del usuario (2026-12-12) la prueba manual de importación en
Google Slides quedó **postergada**: se avanzó a M1 sin pausa. El spike genera
un `.odp` de una slide por voz (imagen horneada con esquinas redondeadas +
texto) y su estructura fue verificada automáticamente, pero todavía hay que
abrirlo en Google Slides y confirmar fuentes/pesos/posiciones/esquinas.
Queda registrado en [`docs/decisions.md`](./docs/decisions.md) y
[`docs/m0-odp-notes.md`](./docs/m0-odp-notes.md).

## Desarrollo

Requiere Node 22 (ver `.nvmrc`) y npm. Objetivo: Chrome/Chromium de escritorio.

```bash
nvm use            # o cualquier Node 22
npm install
npm run dev        # http://localhost:5173 (o el puerto que elija Vite)
```

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Typecheck estricto + build de producción |
| `npm run typecheck` | Solo chequeo de tipos |
| `npm test` | Tests unitarios (Vitest): `cropRect`, autoajuste, geometría de templates, modelo/validación |
| `npm run capture:m1` | Capturas Playwright de cada template × tema × voz en `captures/m1/` (con chequeo de desbordes). Usa el puerto 5174 (`ZOOMTHING_PORT` para cambiarlo) y el Chrome del sistema |
| `npx playwright test e2e/smoke.spec.ts` | Editor + descarga del ODP de prueba de M0 (`captures/m0-spike.odp`) |
| `npx playwright test e2e/images.spec.ts` | Carga de imágenes M2: browse/drop/paste, persistencia, filtros, epígrafes y zoom |
| `npx playwright test e2e/editing.spec.ts` | Edición M3: round-trip `.zoom`, recientes, paste de listas, partir slide, atajos |
| `npx playwright test e2e/presentation.spec.ts` | Presentación M4: teclado-only, transición de zoom, zoom en vivo no persistido, F5/Esc |
| `npx playwright test e2e/pdf.spec.ts` | PDF M5: vista de impresión, páginas 16:9, texto seleccionable, imágenes horneadas |
| `npx playwright test e2e/odp.spec.ts` | ODP M6: export del deck actual (texto, imagen+epígrafe, Fit, código con tabs) |

La vista de capturas es solo un arnés de test: `/?fixture=templates&theme=dark&voice=syne&slide=titulo`
renderiza una slide del deck de prueba fijo ocupando la ventana.

## Arquitectura

Un solo modelo de slide: editor, presentación, PDF y ODP leen la misma
geometría (`src/design/templates.ts`) y el mismo recorte (`src/layout/cropRect.ts`).

```
src/
  model/       tipos (§4), validación, migraciones, factory
  design/      tokens 1920×1080, temas, voces, templates, @font-face
  layout/      cropRect, gestos de imagen, medición/wrap de texto, autoajuste
  images/      ingesta (EXIF/hash) y optimización WASM en worker
  render/      Slide (único renderer), escalado, filtros en canvas
  editor/      UI mínima M0/M1 + store Zustand con historial
  present/     M4 (pendiente)
  i18n/        claves en inglés (en.json es el único idioma en v1)
  storage/     IndexedDB (idb) + registro de blobs de imágenes
  fixtures/    assets sintéticos y deck de prueba fijo (§13)
  export/pdf/  M5 (pendiente)
  export/odp/  generador ODP: bake de imágenes + XML/zip, spike M0
```

## Fuentes

TTF **estáticos** OFL en `public/fonts/` (sin dependencia de red). Como varias
familias se publican como fuente variable, cada peso se instanció localmente
con `fontTools` desde el repo oficial `google/fonts` (ver
[`docs/decisions.md`](./docs/decisions.md)): Syne 800, Instrument Serif 400,
Space Grotesk 700, Manrope 400/500/600 (UI + texto), Newsreader 400 (opsz 36),
JetBrains Mono 400. Licencias en `public/fonts/licenses/`.

## Decisiones

Las decisiones confirmadas, los defaults adoptados ante ambigüedades del plan
y las desviaciones aceptadas están en [`docs/decisions.md`](./docs/decisions.md).
