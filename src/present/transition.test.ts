import { describe, expect, it } from 'vitest';
import { interpolateFraming, easeInOutCubic, canTransition, framingsDiffer } from './transition';
import { createSlide } from '../model/factory';
import type { ImageSlot } from '../model/types';

const slot = (assetId: string, extra: Partial<ImageSlot> = {}): ImageSlot => ({
  assetId,
  fit: 'cover',
  zoom: 1,
  focusX: 0.5,
  focusY: 0.5,
  filter: 'none',
  ...extra,
});

describe('canTransition', () => {
  it('accepts same template and same images with different framing', () => {
    const a = createSlide('imagen-full');
    a.images[0] = slot('asset1', { zoom: 1 });
    const b = createSlide('imagen-full');
    b.images[0] = slot('asset1', { zoom: 3, focusX: 0.2 });
    expect(canTransition(a, b)).toBe(true);
  });

  it('rejects different templates, images, fits or missing images', () => {
    const a = createSlide('imagen-full');
    a.images[0] = slot('asset1');
    const diffTpl = createSlide('imagen-texto-h');
    diffTpl.images[0] = slot('asset1');
    expect(canTransition(a, diffTpl)).toBe(false);

    const diffAsset = createSlide('imagen-full');
    diffAsset.images[0] = slot('asset2');
    expect(canTransition(a, diffAsset)).toBe(false);

    const diffFit = createSlide('imagen-full');
    diffFit.images[0] = slot('asset1', { fit: 'contain' });
    expect(canTransition(a, diffFit)).toBe(false);

    const empty = createSlide('imagen-full');
    expect(canTransition(a, empty)).toBe(false);
    expect(canTransition(createSlide('titulo'), createSlide('titulo'))).toBe(false);
  });
});

describe('interpolateFraming', () => {
  const from = { zoom: 1, focusX: 0.5, focusY: 0.5 };
  const to = { zoom: 4, focusX: 0.1, focusY: 0.9 };

  it('hits the endpoints', () => {
    const at0 = interpolateFraming(from, to, 0);
    expect(at0.zoom).toBeCloseTo(from.zoom, 9);
    expect(at0.focusX).toBeCloseTo(from.focusX, 9);
    const at1 = interpolateFraming(from, to, 1);
    expect(at1.zoom).toBeCloseTo(to.zoom, 9);
    expect(at1.focusX).toBeCloseTo(to.focusX, 9);
    expect(at1.focusY).toBeCloseTo(to.focusY, 9);
  });

  it('zoom interpolates in log scale (midpoint is the geometric mean)', () => {
    const mid = interpolateFraming(from, to, 0.5);
    expect(mid.zoom).toBeCloseTo(2, 6); // sqrt(1*4), not 2.5
    expect(mid.focusX).toBeCloseTo(0.3, 6);
    expect(mid.focusY).toBeCloseTo(0.7, 6);
  });

  it('works in reverse', () => {
    const mid = interpolateFraming(to, from, 0.5);
    expect(mid.zoom).toBeCloseTo(2, 6);
    expect(mid.focusX).toBeCloseTo(0.3, 6);
  });

  it('ease-in-out cubic shapes the timing', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75);
  });
});

describe('framingsDiffer', () => {
  it('detects equal and different framings', () => {
    const a = [{ zoom: 1, focusX: 0.5, focusY: 0.5 }];
    expect(framingsDiffer(a, [{ zoom: 1, focusX: 0.5, focusY: 0.5 }])).toBe(false);
    expect(framingsDiffer(a, [{ zoom: 1.01, focusX: 0.5, focusY: 0.5 }])).toBe(true);
    expect(framingsDiffer(a, [{ zoom: 1, focusX: 0.4, focusY: 0.5 }])).toBe(true);
  });
});
