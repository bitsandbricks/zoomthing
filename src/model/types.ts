export type Theme = 'dark' | 'light';
export type Voice = 'syne' | 'instrument' | 'grotesk';

export const TEMPLATE_IDS = [
  'titulo',
  'imagen-full',
  'par-horizontal',
  'par-vertical',
  'imagen-texto-h',
  'imagen-texto-v',
  'frase',
  'dato',
  'codigo',
  'seccion',
] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const templateImageCounts: Record<TemplateId, number> = {
  titulo: 0,
  'imagen-full': 1,
  'par-horizontal': 2,
  'par-vertical': 2,
  'imagen-texto-h': 1,
  'imagen-texto-v': 1,
  frase: 0,
  dato: 0,
  codigo: 0,
  seccion: 0,
};

export type TextField = 'title' | 'body' | 'source' | 'code';

export interface Deck {
  schemaVersion: 1;
  id: string;
  title: string;
  theme: Theme;
  voice: Voice;
  slides: Slide[];
  assets: Record<string, Asset>;
}

export interface Slide {
  id: string;
  template: TemplateId;
  anchor?: 'top' | 'middle' | 'bottom';
  swapped?: boolean;
  sectionStyle?: 'inverted' | 'accent';
  texts: Partial<Record<TextField, string>>;
  images: (ImageSlot | null)[];
}

export interface ImageSlot {
  assetId: string;
  fit: 'cover' | 'contain';
  zoom: number;
  focusX: number;
  focusY: number;
  filter: 'none' | 'bw' | 'duotone';
  caption?: string;
  credit?: string;
}

export interface Asset {
  id: string;
  mime: string;
  width: number;
  height: number;
}
