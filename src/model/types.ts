export type Theme = 'dark' | 'light';
export type Voice = 'syne' | 'instrument' | 'grotesk';

export const TEMPLATE_IDS = [
  'title',
  'full-image',
  'image-pair-horizontal',
  'image-pair-vertical',
  'image-text-horizontal',
  'image-text-vertical',
  'big-quote',
  'big-number',
  'code',
  'section',
] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const templateImageCounts: Record<TemplateId, number> = {
  title: 0,
  'full-image': 1,
  'image-pair-horizontal': 2,
  'image-pair-vertical': 2,
  'image-text-horizontal': 1,
  'image-text-vertical': 1,
  'big-quote': 0,
  'big-number': 0,
  code: 0,
  section: 0,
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
