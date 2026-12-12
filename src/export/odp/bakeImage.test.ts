import { describe, expect, it } from 'vitest';
import { bakedOutputSize } from './bakeImage';

describe('bakedOutputSize', () => {
  it('keeps full source resolution for a large image in a smaller box (Fit chart case)', () => {
    // 1400x900 chart displayed in a 1082x696 visible rect: bake at source pixels, not below.
    const { w, h } = bakedOutputSize(1082, 696, 1400, 900, 1.5);
    expect(w).toBeGreaterThan(1390);
    expect(h).toBeGreaterThan(890);
  });

  it('caps a huge photo at maxScale times the box, regardless of source size', () => {
    // 4000x3000 photo cropped to 2000x1500 source, shown at 1000x750: 1.5x box.
    const { w, h } = bakedOutputSize(1000, 750, 2000, 1500, 1.5);
    expect(w).toBe(1500);
    expect(h).toBe(1125);
  });

  it('never upscales beyond the source for small images', () => {
    // 320x240 image cover-cropped to 320x176, shown at 1872x1032: output source pixels, not 2x box.
    const { w, h } = bakedOutputSize(1872, 1032, 320, 176, 2);
    expect(w).toBeLessThanOrEqual(320);
    expect(w).toBeGreaterThan(310);
    expect(h).toBeLessThanOrEqual(176);
    expect(h).toBeGreaterThan(170);
  });

  it('uses 2x for PDF when the source allows it', () => {
    const { w, h } = bakedOutputSize(1872, 1032, 4000, 2200, 2);
    expect(w).toBe(3744);
    expect(h).toBe(2064);
  });
});
