import { describe, expect, it } from 'vitest';
import { classifyImageType, svgDimensions } from './ingest';

describe('classifyImageType', () => {
  it('accepts the supported types by MIME', () => {
    expect(classifyImageType(new Blob([], { type: 'image/jpeg' }))).toBe('image/jpeg');
    expect(classifyImageType(new Blob([], { type: 'image/png' }))).toBe('image/png');
    expect(classifyImageType(new Blob([], { type: 'image/webp' }))).toBe('image/webp');
    expect(classifyImageType(new Blob([], { type: 'image/svg+xml' }))).toBe('image/svg+xml');
  });

  it('falls back to the file extension when MIME is missing (clipboard items)', () => {
    const file = new File([], 'foto.JPG');
    expect(classifyImageType(file)).toBe('image/jpeg');
    const svg = new File([], 'mapa.svg', { type: '' });
    expect(classifyImageType(svg)).toBe('image/svg+xml');
  });

  it('rejects unsupported types', () => {
    expect(classifyImageType(new Blob([], { type: 'image/gif' }))).toBeNull();
    expect(classifyImageType(new Blob([], { type: 'text/plain' }))).toBeNull();
  });
});

describe('svgDimensions', () => {
  it('uses width/height attributes', () => {
    expect(svgDimensions('<svg width="800" height="600"></svg>')).toEqual({ width: 800, height: 600 });
  });

  it('uses the viewBox when there are no width/height attributes', () => {
    expect(svgDimensions('<svg viewBox="0 0 1200 675"></svg>')).toEqual({ width: 1200, height: 675 });
  });

  it('derives the missing side proportionally', () => {
    expect(svgDimensions('<svg width="400" viewBox="0 0 1000 500"></svg>')).toEqual({ width: 400, height: 200 });
  });

  it('falls back to 1920x1080', () => {
    expect(svgDimensions('<svg></svg>')).toEqual({ width: 1920, height: 1080 });
  });
});
