import { describe, expect, it } from 'vitest';
import { parseRecipe, RecipeError } from './recipe';

const files = new Set(['slides.json', 'foto.jpg', 'grafico.png', 'img/a.jpg', 'img/b.jpg']);
const recipe = (obj: unknown) => JSON.stringify(obj);

describe('parseRecipe', () => {
  it('parses a minimal recipe with defaults', () => {
    const r = parseRecipe(recipe({ slides: [{ template: 'titulo', title: 'Hola' }] }), files);
    expect(r.theme).toBe('dark');
    expect(r.voice).toBe('syne');
    expect(r.slides[0]).toMatchObject({ template: 'titulo', texts: { title: 'Hola' }, images: [] });
  });

  it('accepts English template aliases', () => {
    const r = parseRecipe(
      recipe({
        slides: [
          { template: 'Full Image', image: 'foto.jpg' },
          { template: 'Big Quote', title: '…', source: 'Anónimo' },
          { template: 'image pair', orientation: 'vertical', images: ['foto.jpg', 'grafico.png'] },
        ],
      }),
      files,
    );
    expect(r.slides.map((s) => s.template)).toEqual(['imagen-full', 'frase', 'par-vertical']);
  });

  it('parses per-image objects and slide-level framing, with clamping', () => {
    const r = parseRecipe(
      recipe({
        theme: 'light',
        voice: 'grotesk',
        slides: [
          {
            template: 'imagen-texto-h',
            title: 'T',
            images: [{ file: 'foto.jpg', zoom: 99, focus: [2, -1], filter: 'black-and-white', caption: 'C' }],
          },
          { template: 'imagen-full', image: 'grafico.png', entire: true },
        ],
      }),
      files,
    );
    expect(r.slides[0]!.images[0]).toMatchObject({
      file: 'foto.jpg',
      zoom: 8,
      focusX: 1,
      focusY: 0,
      filter: 'bw',
      caption: 'C',
    });
    expect(r.slides[1]!.images[0]!.fit).toBe('contain');
  });

  it('resolves images in subfolders by bare file name', () => {
    const r = parseRecipe(recipe({ slides: [{ template: 'imagen-full', image: 'a.jpg' }] }), files);
    expect(r.slides[0]!.images[0]!.file).toBe('a.jpg');
  });

  it('rejects unknown templates, themes, filters and missing images with paths', () => {
    expect(() =>
      parseRecipe(recipe({ slides: [{ template: 'diapositiva-magia' }] }), files),
    ).toThrowError(/slides\[0\]\.template/);
    expect(() => parseRecipe(recipe({ theme: 'sepia', slides: [{ template: 'titulo' }] }), files)).toThrowError(
      /theme/,
    );
    expect(() =>
      parseRecipe(
        recipe({ slides: [{ template: 'imagen-full', image: 'foto.jpg', filter: 'sepia' }] }),
        files,
      ),
    ).toThrowError(/filter/);
    expect(() =>
      parseRecipe(recipe({ slides: [{ template: 'imagen-full', image: 'nope.jpg' }] }), files),
    ).toThrowError(/slides\[0\]\.images\[0\].*not in the package/);
  });

  it('rejects empty slides and too many images for a template', () => {
    expect(() => parseRecipe(recipe({ slides: [] }), files)).toThrowError(/non-empty/);
    expect(() =>
      parseRecipe(
        recipe({ slides: [{ template: 'imagen-full', images: ['foto.jpg', 'grafico.png'] }] }),
        files,
      ),
    ).toThrowError(/at most 1/);
    expect(() => parseRecipe('not json', files)).toThrowError(RecipeError);
  });

  it('keeps anchor/swap/sectionStyle only where they apply', () => {
    const r = parseRecipe(
      recipe({
        slides: [
          { template: 'titulo', anchor: 'bottom' },
          { template: 'frase', anchor: 'top', title: 'x' },
          { template: 'seccion', sectionStyle: 'accent', title: 'S' },
        ],
      }),
      files,
    );
    expect(r.slides[0]!.anchor).toBe('bottom');
    expect(r.slides[1]!.anchor).toBeUndefined();
    expect(r.slides[2]!.sectionStyle).toBe('accent');
  });
});
