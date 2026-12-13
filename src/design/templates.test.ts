import { describe, expect, it } from 'vitest';
import { TEMPLATES, templateDef } from './templates';
import { CANVAS_H, CANVAS_W, IMAGE_MARGIN, TEXT_MARGIN } from './tokens';
import { TEMPLATE_IDS, templateImageCounts } from '../model/types';
import type { Slide } from '../model/types';

const blank = (template: Slide['template'], extra: Partial<Slide> = {}): Slide => ({
  id: 'x',
  template,
  texts: {},
  images: [],
  ...extra,
});

describe('template geometry (plan §6)', () => {
  it('every box lies inside the 1920x1080 canvas', () => {
    for (const id of TEMPLATE_IDS) {
      for (const swapped of [false, true]) {
        const g = templateDef(id).boxesForSlide(blank(id, { swapped }));
        for (const b of [...g.images, ...g.texts.map((t) => t.box)]) {
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.y).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w).toBeLessThanOrEqual(CANVAS_W);
          expect(b.y + b.h).toBeLessThanOrEqual(CANVAS_H);
          expect(b.w).toBeGreaterThan(0);
          expect(b.h).toBeGreaterThan(0);
        }
      }
    }
  });

  it('image box counts match the model', () => {
    for (const id of TEMPLATE_IDS) {
      expect(templateDef(id).boxesForSlide(blank(id)).images).toHaveLength(templateImageCounts[id]);
      expect(TEMPLATES[id]!.imageCount).toBe(templateImageCounts[id]);
    }
  });

  it('full-bleed image respects the 24px margin', () => {
    const [b] = templateDef('full-image').boxesForSlide(blank('full-image')).images;
    expect(b).toEqual({ x: IMAGE_MARGIN, y: IMAGE_MARGIN, w: 1872, h: 1032 });
  });

  it('text boxes start at the 96px text margin', () => {
    for (const id of TEMPLATE_IDS) {
      const g = templateDef(id).boxesForSlide(blank(id));
      for (const t of g.texts) expect(t.box.x).toBeGreaterThanOrEqual(TEXT_MARGIN);
    }
  });

  it('display ranges match the plan table', () => {
    const range = (id: Slide['template'], field = 'title') =>
      templateDef(id)
        .boxesForSlide(blank(id))
        .texts.find((t) => t.field === field);
    expect(range('title')).toMatchObject({ min: 96, max: 240 });
    expect(range('image-text-horizontal')).toMatchObject({ min: 64, max: 128 });
    expect(range('image-text-vertical')).toMatchObject({ min: 64, max: 96 });
    expect(range('big-quote')).toMatchObject({ min: 72, max: 160 });
    expect(range('big-number')).toMatchObject({ min: 200, max: 480 });
    expect(range('code')).toMatchObject({ min: 56, max: 72 });
    expect(range('code', 'code')).toMatchObject({ min: 28, max: 40 });
    expect(range('section')).toMatchObject({ min: 120, max: 240 });
  });

  it('swapped image-texto-h mirrors the columns exactly', () => {
    const normal = templateDef('image-text-horizontal').boxesForSlide(blank('image-text-horizontal'));
    const swapped = templateDef('image-text-horizontal').boxesForSlide(blank('image-text-horizontal', { swapped: true }));
    expect(normal.images[0]).toEqual({ x: 24, y: 24, w: 1116, h: 1032 });
    expect(swapped.images[0]).toEqual({ x: 780, y: 24, w: 1116, h: 1032 });
    expect(swapped.texts[0]!.box).toEqual({ x: 96, y: 96, w: 588, h: 888 });
  });
});
