import { describe, expect, it } from 'vitest';
import { panBy, sourcePointAt, zoomAtCursor } from './imageGesture';
import type { Framing } from './imageGesture';

const cover = { iw: 1600, ih: 1000, bw: 924, bh: 1032, fit: 'cover' as const };
const contain = { iw: 1400, ih: 900, bw: 1872, bh: 696, fit: 'contain' as const };
const base: Framing = { zoom: 1, focusX: 0.5, focusY: 0.5 };

describe('zoomAtCursor', () => {
  it('keeps the source point under the cursor fixed (cover, interior)', () => {
    const cursor = { x: 300, y: 700 };
    const before = sourcePointAt(cover, base, cursor);
    const zoomed = zoomAtCursor(cover, base, cursor, 2.5);
    expect(zoomed.zoom).toBeCloseTo(2.5, 6);
    const after = sourcePointAt(cover, zoomed, cursor);
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
  });

  it('keeps the point fixed in contain mode as well', () => {
    const cursor = { x: 900, y: 300 };
    const before = sourcePointAt(contain, base, cursor);
    const zoomed = zoomAtCursor(contain, base, cursor, 3);
    const after = sourcePointAt(contain, zoomed, cursor);
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
  });

  it('clamps zoom to [1, 8] and focus to the image', () => {
    expect(zoomAtCursor(cover, base, { x: 0, y: 0 }, 40).zoom).toBe(8);
    expect(zoomAtCursor(cover, base, { x: 924, y: 1032 }, 0.2).zoom).toBe(1);
    const z = zoomAtCursor(cover, base, { x: 0, y: 1032 }, 8);
    expect(z.focusX).toBeGreaterThanOrEqual(0);
    expect(z.focusX).toBeLessThanOrEqual(1);
    expect(z.focusY).toBeGreaterThanOrEqual(0);
    expect(z.focusY).toBeLessThanOrEqual(1);
  });

  it('zooming back out to the same cursor returns (near) the original framing', () => {
    const cursor = { x: 460, y: 516 };
    const zoomed = zoomAtCursor(cover, base, cursor, 4);
    const back = zoomAtCursor(cover, zoomed, cursor, 1);
    expect(back.focusX).toBeCloseTo(0.5, 3);
    expect(back.focusY).toBeCloseTo(0.5, 3);
  });
});

describe('panBy', () => {
  it('moves the visible window opposite to the drag direction', () => {
    const panned = panBy(cover, base, { x: 100, y: 0 });
    expect(panned.focusX).toBeLessThan(0.5);
    expect(panned.focusY).toBeCloseTo(0.5, 6);
    // At zoom 1 the cover crop already fills the height; pan vertically from zoom 2.
    const down = panBy(cover, { ...base, zoom: 2 }, { x: 0, y: 100 });
    expect(down.focusY).toBeLessThan(0.5);
  });

  it('clamps at the edges and recenters focus so dragging back responds immediately (no dead zone)', () => {
    const far = panBy(cover, base, { x: 100000, y: 100000 });
    expect(far.focusX).toBeGreaterThan(0);
    expect(far.focusX).toBeLessThan(1);
    const back = panBy(cover, far, { x: -10, y: 0 });
    expect(back.focusX).not.toBeCloseTo(far.focusX, 6);
    // Opposite pan from the clamped state moves the focus again right away.
    const backMore = panBy(cover, far, { x: -100, y: 0 });
    expect(backMore.focusX).toBeGreaterThan(far.focusX);
  });

  it('does not move focus on the axis that already fills the box in contain', () => {
    // contain 1400x900 in 1872x696 at zoom 1: height fills, width is centered with margins.
    const panned = panBy(contain, base, { x: 0, y: 200 });
    expect(panned.focusY).toBeCloseTo(0.5, 6);
  });
});
