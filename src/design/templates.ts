import { templateImageCounts } from '../model/types';
import type { Slide, TemplateId, TextField } from '../model/types';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type TextKind =
  | 'display' // autofit between min/max in the voice's display face
  | 'small' // fixed 36px in the voice's text face
  | 'label' // fixed 24px JetBrains Mono (captions, credits, data sources)
  | 'codeTitle' // autofit 56-72 in the display face
  | 'code'; // autofit 28-40 JetBrains Mono, never wraps

export interface TextSlotDef {
  field: TextField;
  box: Box;
  kind: TextKind;
  min?: number;
  max?: number;
}

export interface TemplateDef {
  id: TemplateId;
  /** i18n key suffix under `templates.` */
  nameKey: string;
  imageCount: number;
  boxesForSlide: (slide: Slide) => { images: Box[]; texts: TextSlotDef[] };
}

const FULL_IMG: Box = { x: 24, y: 24, w: 1872, h: 1032 };

export const TEMPLATES: Record<TemplateId, TemplateDef> = {
  title: {
    id: 'title',
    nameKey: 'title',
    imageCount: templateImageCounts.title,
    boxesForSlide: () => ({
      images: [],
      texts: [
        { field: 'title', box: { x: 96, y: 96, w: 1728, h: 888 }, kind: 'display', min: 96, max: 240 },
        { field: 'body', box: { x: 96, y: 96, w: 1728, h: 888 }, kind: 'small' },
      ],
    }),
  },
  'full-image': {
    id: 'full-image',
    nameKey: 'fullImage',
    imageCount: templateImageCounts['full-image'],
    boxesForSlide: () => ({ images: [FULL_IMG], texts: [] }),
  },
  'image-pair-horizontal': {
    id: 'image-pair-horizontal',
    nameKey: 'imagePairHorizontal',
    imageCount: templateImageCounts['image-pair-horizontal'],
    boxesForSlide: () => ({
      images: [
        { x: 24, y: 24, w: 924, h: 1032 },
        { x: 972, y: 24, w: 924, h: 1032 },
      ],
      texts: [],
    }),
  },
  'image-pair-vertical': {
    id: 'image-pair-vertical',
    nameKey: 'imagePairVertical',
    imageCount: templateImageCounts['image-pair-vertical'],
    boxesForSlide: () => ({
      images: [
        { x: 24, y: 24, w: 1872, h: 504 },
        { x: 24, y: 552, w: 1872, h: 504 },
      ],
      texts: [],
    }),
  },
  'image-text-horizontal': {
    id: 'image-text-horizontal',
    nameKey: 'imageTextHorizontal',
    imageCount: templateImageCounts['image-text-horizontal'],
    boxesForSlide: (slide) =>
      slide.swapped
        ? {
            images: [{ x: 780, y: 24, w: 1116, h: 1032 }],
            texts: [
              { field: 'title', box: { x: 96, y: 96, w: 588, h: 888 }, kind: 'display', min: 64, max: 128 },
              { field: 'body', box: { x: 96, y: 96, w: 588, h: 888 }, kind: 'small' },
            ],
          }
        : {
            images: [{ x: 24, y: 24, w: 1116, h: 1032 }],
            texts: [
              { field: 'title', box: { x: 1236, y: 96, w: 588, h: 888 }, kind: 'display', min: 64, max: 128 },
              { field: 'body', box: { x: 1236, y: 96, w: 588, h: 888 }, kind: 'small' },
            ],
          },
  },
  'image-text-vertical': {
    id: 'image-text-vertical',
    nameKey: 'imageTextVertical',
    imageCount: templateImageCounts['image-text-vertical'],
    boxesForSlide: (slide) =>
      slide.swapped
        ? {
            images: [{ x: 24, y: 360, w: 1872, h: 696 }],
            texts: [
              { field: 'title', box: { x: 96, y: 96, w: 1728, h: 192 }, kind: 'display', min: 64, max: 96 },
              { field: 'body', box: { x: 96, y: 96, w: 1728, h: 192 }, kind: 'small' },
            ],
          }
        : {
            images: [{ x: 24, y: 24, w: 1872, h: 696 }],
            texts: [
              { field: 'title', box: { x: 96, y: 792, w: 1728, h: 192 }, kind: 'display', min: 64, max: 96 },
              { field: 'body', box: { x: 96, y: 792, w: 1728, h: 192 }, kind: 'small' },
            ],
          },
  },
  'big-quote': {
    id: 'big-quote',
    nameKey: 'bigQuote',
    imageCount: templateImageCounts['big-quote'],
    boxesForSlide: () => ({
      images: [],
      texts: [
        { field: 'title', box: { x: 96, y: 96, w: 1728, h: 792 }, kind: 'display', min: 72, max: 160 },
        { field: 'source', box: { x: 96, y: 936, w: 1728, h: 48 }, kind: 'small' },
      ],
    }),
  },
  'big-number': {
    id: 'big-number',
    nameKey: 'bigNumber',
    imageCount: templateImageCounts['big-number'],
    boxesForSlide: () => ({
      images: [],
      texts: [
        { field: 'title', box: { x: 96, y: 96, w: 1728, h: 624 }, kind: 'display', min: 200, max: 480 },
        { field: 'body', box: { x: 96, y: 744, w: 1728, h: 168 }, kind: 'small' },
        { field: 'source', box: { x: 96, y: 936, w: 1728, h: 48 }, kind: 'label' },
      ],
    }),
  },
  code: {
    id: 'code',
    nameKey: 'code',
    imageCount: templateImageCounts.code,
    boxesForSlide: () => ({
      images: [],
      texts: [
        { field: 'title', box: { x: 96, y: 96, w: 1728, h: 96 }, kind: 'codeTitle', min: 56, max: 72 },
        { field: 'code', box: { x: 96, y: 240, w: 1728, h: 744 }, kind: 'code', min: 28, max: 40 },
      ],
    }),
  },
  section: {
    id: 'section',
    nameKey: 'section',
    imageCount: templateImageCounts.section,
    boxesForSlide: () => ({
      images: [],
      texts: [
        { field: 'title', box: { x: 96, y: 96, w: 1728, h: 888 }, kind: 'display', min: 120, max: 240 },
      ],
    }),
  },
};

export function templateDef(id: TemplateId): TemplateDef {
  return TEMPLATES[id];
}
