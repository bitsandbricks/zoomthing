import { createSyntheticAssets } from './syntheticAssets';
import type { SyntheticAssets } from './syntheticAssets';
import type { Deck, ImageSlot, Slide, TemplateId, Theme, Voice } from '../model/types';

function slot(assetId: string, extra: Partial<ImageSlot> = {}): ImageSlot {
  return { assetId, fit: 'cover', zoom: 1, focusX: 0.5, focusY: 0.5, filter: 'none', ...extra };
}

export interface FixtureDeck {
  deck: Deck;
  synthetic: SyntheticAssets;
}

/**
 * Fixed test deck (plan §13): every template, Spanish text with accents,
 * indented code, a chart in Fit mode and a vertical photo.
 */
export async function createTestDeck(opts: { theme: Theme; voice: Voice }): Promise<FixtureDeck> {
  const synthetic = await createSyntheticAssets();
  const wide = 'synthetic-photo-wide';
  const tall = 'synthetic-photo-tall';
  const chart = 'synthetic-chart';

  const slides: Slide[] = [
    {
      id: 'fixture-titulo',
      template: 'titulo',
      anchor: 'middle',
      texts: {
        title: 'El título también puede decir algo importante',
        body: 'Una bajada breve para empezar la conversación',
      },
      images: [],
    },
    {
      id: 'fixture-imagen-full',
      template: 'imagen-full',
      texts: {},
      images: [slot(tall, { zoom: 1.3, focusX: 0.45, focusY: 0.4, caption: 'La montaña al amanecer', credit: 'Foto sintética' })],
    },
    {
      id: 'fixture-par-horizontal',
      template: 'par-horizontal',
      texts: {},
      images: [slot(wide, { caption: 'Ancho' }), slot(wide, { filter: 'bw', caption: 'En blanco y negro' })],
    },
    {
      id: 'fixture-par-vertical',
      template: 'par-vertical',
      texts: {},
      images: [slot(wide, { filter: 'duotone' }), slot(tall)],
    },
    {
      id: 'fixture-imagen-texto-h',
      template: 'imagen-texto-h',
      texts: { title: 'Texto junto a la imagen', body: 'Un apoyo breve, sin vueltas.' },
      images: [slot(tall, { zoom: 1.15 })],
    },
    {
      id: 'fixture-imagen-texto-v',
      template: 'imagen-texto-v',
      texts: { title: 'Un gráfico entero', body: 'Se lee completo, sin recortar.' },
      images: [slot(chart, { fit: 'contain' })],
    },
    {
      id: 'fixture-frase',
      template: 'frase',
      texts: {
        title: '«La claridad es una forma de respeto por quien escucha»',
        source: 'Atribución de ejemplo',
      },
      images: [],
    },
    {
      id: 'fixture-dato',
      template: 'dato',
      texts: {
        title: '72 %',
        body: 'de las presentaciones se entiende mejor con una sola idea por slide',
        source: 'Fuente: datos sintéticos, 2026',
      },
      images: [],
    },
    {
      id: 'fixture-codigo',
      template: 'codigo',
      texts: {
        title: 'Ejemplo mínimo',
        code: '// así se ve el código\nfunction saludar(nombre) {\n\tif (nombre) {\n\t\treturn `Hola, ${nombre}`;\n\t}\n\treturn "Hola";\n}',
      },
      images: [],
    },
    {
      id: 'fixture-seccion',
      template: 'seccion',
      sectionStyle: 'accent',
      texts: { title: 'Sección nueva' },
      images: [],
    },
  ];

  const deck: Deck = {
    schemaVersion: 1,
    id: 'fixture-deck',
    title: 'Test deck',
    theme: opts.theme,
    voice: opts.voice,
    slides,
    assets: synthetic.assets,
  };
  return { deck, synthetic };
}

export function fixtureSlideIndex(slides: Slide[], key: string | null): number {
  if (!key) return 0;
  const byId = slides.findIndex((s) => s.id === key);
  if (byId >= 0) return byId;
  const byTemplate = slides.findIndex((s) => (s.template as TemplateId) === key);
  if (byTemplate >= 0) return byTemplate;
  const n = Number.parseInt(key, 10);
  return Number.isInteger(n) && n >= 0 && n < slides.length ? n : 0;
}
