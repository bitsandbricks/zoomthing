# ZOOMthing

> Slides that look designed - without designing them.

ZOOMthing is a slide editor that runs online in your browser, with a simple
promise: pick a template, add your words and images, and get bold, minimal
slides that look right instantly. No layout decisions, no font menus, no
blank-canvas paralysis. Decks autosave locally in your browser, and you can
connect Google Drive (optional) to save and open them from a `ZOOMthing`
folder in your Drive, from any computer.

![Six ZOOMthing slides - title, full image, image and text, big number, big quote and section](assets/showcase.png)

## Why ZOOMthing

- **Opinionated by default.** Fixed templates, two themes (dark and light) and
  three typographic voices produce striking slides from plain content.
- **Images are the centerpiece.** Drop a photo in, zoom and pan it
  non-destructively, check the whole picture in *Fit* mode, or apply a
  black-and-white / duotone treatment and a caption - all without ever
  modifying the original file.
- **It helps you write.** Paste a list and it becomes one slide per item.
  Text that overflows offers to split the slide at a sentence end.
- **Made for presenting.** Fullscreen mode with keyboard navigation, live
  zoom on any image, and smooth zoom transitions between consecutive slides.

## Templates

| Template | Best for |
| --- | --- |
| **Title** | Opening slides, with a subtitle line |
| **Full image** | A photo that fills the screen |
| **Image pair** | Two images, side by side or stacked |
| **Image + text** | Photo with a headline next to (or below) it |
| **Big quote** | One sentence that deserves the whole screen |
| **Big number** | A statistic, huge, with its source |
| **Code** | Snippets with indentation preserved |
| **Section** | Chapter dividers, inverted or in accent color |

## Making a deck

1. Click **`+`** (or press `Alt+N`) to add a slide and choose its template.
2. Click any text and type. Sizes auto-fit - you only write.
3. Drag images onto a slide, paste them with `Ctrl+V`, or click an empty
   image area to choose a file (JPEG, PNG, WebP, SVG). Hover an image for
   **Zoom**, **Replace**, **Fit**, **Filter** and **Caption**.
4. Switch theme and voice from the top bar - the whole deck restyles at once.
5. Copy and paste whole slides with `Ctrl+C` / `Ctrl+V`. Everything autosaves
   locally in your browser; **Recent** lists your decks, and **Save ▾ →
   Google Drive** keeps the current deck in your Drive folder.

Press **`F5`** to present: arrows, space and `Esc` drive the show, the wheel
zooms into any image live (`0` restores it), and moving between two slides
that share the same image at different zooms animates the zoom itself.

## Saving and sharing

- **Google Drive** - connect once, then save and open `.zoom` decks directly
  in a `ZOOMthing` folder in your Google Drive, from any computer. Setup:
  [`docs/drive-setup.md`](docs/drive-setup.md).
- **Save / Open** - your deck as a `.zoom` file: one portable file with the
  deck and its (automatically optimized) images inside, to move around or
  keep as backups.
- **PDF** - a faithful print/PDF export, one 16:9 page per slide, with
  selectable text.
- **ODP** - an editable export that imports cleanly into Google Slides.

## Let an AI build your deck

You can also skip the editor: ask a language model to make you a deck, save
its answer as a zip with a `slides.json` and the images it references, and
drop the zip onto ZOOMthing. That's it - the app builds the deck for you.

```json
{
  "title": "Clase 3: sistemas",
  "theme": "dark",
  "voice": "syne",
  "slides": [
    { "template": "title", "title": "Sistemas y entorno", "body": "Una bajada breve" },
    { "template": "full-image", "image": "aula.jpg", "caption": "El aula" },
    { "template": "big-quote", "title": "«La claridad es una forma de respeto»", "source": "Anónimo" }
  ]
}
```

The full recipe format - templates, fields and writing tips - is documented
in [`docs/llm.md`](docs/llm.md).

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Alt+N` | New slide |
| `Ctrl+C` / `Ctrl+V` | Copy / paste slide |
| `Ctrl+D` | Duplicate slide |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `F5` | Present |
| `←` `→` `Space` | Previous / next slide (presenting) |
| `0` | Reset live zoom (presenting) |
| `Esc` | Stop zooming / leave presentation |

## Use it online

Open ZOOMthing in Chrome or Chromium from its hosted address and start
making decks - no install needed. Decks autosave in your browser on this
device; connect Google Drive from the **Save** menu to also keep them in
your Drive folder, synced across computers.

Prefer to run it yourself? It is a standard Vite app:

```bash
nvm use        # Node 22
npm install
npm run dev    # then open the local URL it prints
```
