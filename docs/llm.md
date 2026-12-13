# Making decks with an LLM

ZOOMthing decks can be authored by a language model: you give it this document
and the image files, it returns a **zip containing `slides.json` plus the
images**, and you drop that zip onto the app (or open it with **Open**).
The app compiles the recipe into a deck using its normal image pipeline
(orientation, optimization, deduplication) — you never deal with coordinates,
because templates are fixed.

## Recipe format (`slides.json`)

```json
{
  "title": "Clase 3: sistemas",
  "theme": "dark",
  "voice": "syne",
  "slides": [
    { "template": "title", "title": "Sistemas y entorno", "body": "Una bajada breve" },
    { "template": "image-text-horizontal", "image": "aula.jpg", "zoom": 1.4,
      "focus": [0.4, 0.5], "filter": "bw", "caption": "El aula", "title": "Texto junto a la imagen" },
    { "template": "big-quote", "title": "«La claridad es una forma de respeto»", "source": "Anónimo" }
  ]
}
```

- `theme`: `"dark"` (default) or `"light"`. `voice`: `"syne"` (default),
  `"instrument"` or `"grotesk"`. `title`: deck title (default “Untitled deck”).
- `slides`: non-empty array, in presentation order.
- Image file names in the recipe must match files in the zip **exactly**
  (same folder path, e.g. `imagenes/foto.jpg`, or just `foto.jpg` at the root).
  Referencing the same file twice dedupes it automatically.

### Templates and their text fields

Text fields are `title`, `body`, `source`, `code`. Only the listed ones are shown.

| `template` | Text fields | Notes |
| --- | --- | --- |
| `title` | `title`, `body` | `anchor`: `"top"` \| `"middle"` \| `"bottom"` |
| `full-image` | — | one image |
| `image-pair-horizontal` | — | `images: ["a.jpg", "b.jpg"]` |
| `image-pair-vertical` | — | `images: ["a.jpg", "b.jpg"]` |
| `image-text-horizontal` | `title`, `body` | `swapped: true` puts text left of the image |
| `image-text-vertical` | `title`, `body` | `swapped: true` puts text above the image |
| `big-quote` | `title`, `source` (attribution) | — |
| `big-number` | `title` (the number), `body` (context), `source` (data source) | — |
| `code` | `title`, `code` | `code` keeps indentation (spaces/tabs), never wraps |
| `section` | `title` | `sectionStyle`: `"inverted"` (default) or `"accent"` |

English aliases also work: `title`, `full-image`, `image-pair` (+ `orientation`),
`big-quote`, `big-number`, `code`, `section`.

### Image fields

Use `image` for single-image templates, `images` (array) for pairs. Each entry
is either a file name or an object:

```json
{ "file": "grafico.png", "fit": "contain", "caption": "Resultados" }
```

| Field | Values | Default |
| --- | --- | --- |
| `fit` | `"cover"` (fill/crop) or `"contain"` (whole image, “Fit” mode for charts) | `"cover"` |
| `zoom` | `1`–`8` | `1` |
| `focus` | `[x, y]`, each `0`–`1` over the original image (`[0.5, 0.5]` = center) | `[0.5, 0.5]` |
| `filter` | `"none"`, `"bw"`, `"duotone"` | `"none"` |
| `caption` / `credit` | strings, shown together in a pill on the image | — |

Slide-level `fit`/`zoom`/`focus`/`filter`/`caption`/`credit` also work and apply
to the (single) image. Supported images: JPEG, PNG, WebP, SVG.

### Writing good slide text

Templates auto-fit text, so **length is the constraint**, not layout:

- `title` titles: up to ~8 words fit largest; long titles shrink to fit.
  `body` is one short supporting line (36px).
- `big-number`: the number is huge (up to 480px) — keep it to a few characters
  (`72 %`, `3,2×`, `12000`); context `body` is 1–2 lines.
- `big-quote`: a short quote works best (auto-fits 72–160px); keep `source` to one line.
- `code`: keep lines short (< ~45 characters) so they stay readable at 28–40px.
- `image-text-*`: short title + optionally one short `body` line.
- If text overflows even at minimum size, the editor offers **Split slide** —
  but better to write shorter from the start.

## Errors and iteration

Opening a bad package shows the error with its JSON path
(e.g. `slides[2].template "…" is not recognized`, `slides[0].image "x.jpg" is not
in the package`). Fix the recipe and re-open — the current deck is never
modified by a failed import.

## Alternative: `.zoom` directly

A `.zoom` file is a zip with `deck.json` (the full model) and
`assets/<hash>.<ext>`, where the hash is the SHA-256 of the image bytes and
`deck.json` declares each asset's `mime`, `width` and `height`. Prefer the
recipe format above unless you have a script that computes hashes/dimensions;
the app validates `.zoom` files on open (with migration by `schemaVersion`).

## Minimal complete example

Zip these two files (plus the images):

```text
slides.json
foto.jpg
grafico.png
```

```json
{
  "title": "Ejemplo",
  "theme": "dark",
  "voice": "grotesk",
  "slides": [
    { "template": "title", "anchor": "middle", "title": "Un título claro", "body": "Y una bajada breve" },
    { "template": "full-image", "image": "foto.jpg", "zoom": 1.3, "focus": [0.5, 0.4], "caption": "Foto de ejemplo", "credit": "Archivo propio" },
    { "template": "image-text-vertical", "image": "grafico.png", "fit": "contain", "title": "El gráfico entero" },
    { "template": "code", "title": "Ejemplo de código", "code": "function hola() {\n\treturn 'mundo';\n}" },
    { "template": "section", "sectionStyle": "accent", "title": "Sección nueva" }
  ]
}
```
