import { describe, expect, it } from 'vitest';
import { splitTextValue } from './splitSlide';

/** Prefix fits when it is at most 10 "words" long (stand-in for a box-fit check). */
const fits10 = (prefix: string) => prefix.trim().split(/\s+/).filter(Boolean).length <= 10;

describe('splitTextValue', () => {
  it('cuts at the latest sentence boundary that fits', () => {
    const text = 'Uno dos tres. Cuatro cinco seis. Siete ocho nueve. Diez once doce.';
    const parts = splitTextValue(text, fits10);
    expect(parts?.first).toBe('Uno dos tres. Cuatro cinco seis. Siete ocho nueve.');
    expect(parts?.rest).toBe('Diez once doce.');
  });

  it('falls back to line breaks when no sentence boundary fits', () => {
    const text = 'palabra '.repeat(8).trim() + '\n' + 'otra '.repeat(8).trim();
    const parts = splitTextValue(text, fits10);
    expect(parts?.first.split('\n')).toHaveLength(1);
    expect(parts?.rest).toContain('otra');
  });

  it('falls back to word boundaries', () => {
    const text = Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ');
    const parts = splitTextValue(text, fits10);
    expect(parts?.first.trim().split(/\s+/)).toHaveLength(10);
    expect(parts?.rest.trim().split(/\s+/)).toHaveLength(20);
  });

  it('splits a single long word in the middle', () => {
    const text = 'x'.repeat(40);
    const parts = splitTextValue(text, (p) => p.length <= 25);
    expect(parts).not.toBeNull();
    expect(parts!.first.length).toBeLessThan(40);
    expect(parts!.rest.length).toBeLessThan(40);
    expect(parts!.first.length + parts!.rest.length).toBe(40);
  });

  it('returns null when nothing fits', () => {
    expect(splitTextValue('Hola mundo. Adiós mundo.', () => false)).toBeNull();
  });
});
