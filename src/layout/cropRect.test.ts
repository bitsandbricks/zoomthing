import { describe, expect, it } from 'vitest';
import { cropRect } from './cropRect';

describe('cropRect cover', () => {
  it('always fills the box (no empty borders)', () => {
    const cases: Array<[number, number, number, number, number, number, number]> = [
      // iw, ih, bw, bh, zoom, fx, fy
      [1600, 1000, 1872, 1032, 1, 0.5, 0.5],
      [1000, 1400, 1872, 1032, 1, 0.5, 0.5],
      [800, 600, 924, 1032, 2.5, 0.2, 0.9],
      [4000, 3000, 1116, 1032, 1, 0, 0],
      [4000, 3000, 1116, 1032, 8, 1, 1],
      [300, 300, 1872, 504, 1.7, 0.83, 0.1],
    ];
    for (const [iw, ih, bw, bh, z, fx, fy] of cases) {
      const r = cropRect(iw, ih, bw, bh, z, fx, fy, 'cover');
      expect(r.dw).toBeCloseTo(bw, 6);
      expect(r.dh).toBeCloseTo(bh, 6);
      expect(r.sw).toBeLessThanOrEqual(iw + 1e-6);
      expect(r.sh).toBeLessThanOrEqual(ih + 1e-6);
      expect(r.sx).toBeGreaterThanOrEqual(0);
      expect(r.sy).toBeGreaterThanOrEqual(0);
      expect(r.sx + r.sw).toBeLessThanOrEqual(iw + 1e-6);
      expect(r.sy + r.sh).toBeLessThanOrEqual(ih + 1e-6);
    }
  });

  it('centers the source rect on the focus at zoom 1', () => {
    const r = cropRect(1600, 1000, 924, 1032, 1, 0.5, 0.5, 'cover');
    expect(r.sx + r.sw / 2).toBeCloseTo(800, 6);
    expect(r.sy + r.sh / 2).toBeCloseTo(500, 6);
  });

  it('clamps the focus at the corners without dead zones', () => {
    const r = cropRect(1600, 1000, 924, 1032, 1, 0, 1, 'cover');
    expect(r.sx).toBe(0);
    expect(r.sy + r.sh).toBeCloseTo(1000, 6);
  });
});

describe('cropRect contain (Fit)', () => {
  it('at zoom 1 shows the complete image', () => {
    const r = cropRect(1400, 900, 1872, 696, 1, 0.5, 0.5, 'contain');
    expect(r.sw).toBeCloseTo(1400, 6);
    expect(r.sh).toBeCloseTo(900, 6);
    expect(r.sx).toBeCloseTo(0, 6);
    expect(r.sy).toBeCloseTo(0, 6);
  });

  it('centers on the axis that does not fill the box', () => {
    // 1400x900 into 1872x696: height is the limiting axis, so dh fills and dw is centered.
    const r = cropRect(1400, 900, 1872, 696, 1, 0.5, 0.5, 'contain');
    expect(r.dh).toBeCloseTo(696, 6);
    expect(r.dw).toBeLessThan(1872);
    expect(r.dx).toBeCloseTo((1872 - r.dw) / 2, 6);
    expect(r.dy).toBeCloseTo(0, 6);
  });

  it('keeps growing with zoom until it fills and then crops', () => {
    const z1 = cropRect(1400, 900, 1872, 696, 1, 0.5, 0.5, 'contain');
    const z2 = cropRect(1400, 900, 1872, 696, 2, 0.5, 0.5, 'contain');
    expect(z2.dw).toBeGreaterThan(z1.dw);
    const z8 = cropRect(1400, 900, 1872, 696, 8, 0.5, 0.5, 'contain');
    expect(z8.dw).toBeCloseTo(1872, 6);
    expect(z8.dh).toBeCloseTo(696, 6);
    expect(z8.sw).toBeLessThan(1400);
  });
});
