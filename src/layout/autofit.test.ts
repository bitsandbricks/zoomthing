import { describe, expect, it } from 'vitest';
import { fitCode, fitText, layoutFixedText } from './autofit';
import { wrapText } from './textMeasure';
import type { MeasureFn } from './textMeasure';

/** Fake metric: every glyph is 0.5em wide. */
const measure: MeasureFn = (text, font) => {
  const size = Number(/(\d+)px/.exec(font)?.[1] ?? 16);
  return text.length * size * 0.5;
};

const base = { family: 'Test', weight: 400, lineHeight: 1, measure };

describe('wrapText', () => {
  it('wraps greedily at word boundaries', () => {
    // At 100px, each char is 50px wide: "aa bb" = 5 chars = 250 > 200, so wrap.
    expect(wrapText('aa bb cc', 200, 100, 'Test', 400, measure)).toEqual(['aa', 'bb', 'cc']);
  });

  it('honours explicit line breaks', () => {
    expect(wrapText('aa\nbb', 1000, 100, 'Test', 400, measure)).toEqual(['aa', 'bb']);
  });
});

describe('fitText', () => {
  it('finds the largest size that fits (binary search)', () => {
    // One line at 90px (11 chars * 45px = 495 <= 500); above that it wraps to 2 lines,
    // and 2 lines fit the 300px height up to 150px (2*150=300).
    const r = fitText({ ...base, text: 'hello world', width: 500, height: 300, minSize: 10, maxSize: 400 });
    expect(r.size).toBe(150);
    expect(r.overflow).toBe(false);
    expect(r.lines).toEqual(['hello', 'world']);
  });

  it('wraps when one line does not fit and can still fit in height', () => {
    const r = fitText({ ...base, text: 'hello world again', width: 500, height: 1000, minSize: 10, maxSize: 400 });
    expect(r.size).toBeGreaterThan(10);
    expect(r.lines.length).toBeGreaterThanOrEqual(2);
    expect(r.overflow).toBe(false);
  });

  it('reports overflow at minimum size and does not shrink below it', () => {
    const manyWords = Array.from({ length: 60 }, () => 'word').join(' ');
    const r = fitText({ ...base, text: manyWords, width: 200, height: 100, minSize: 96, maxSize: 240 });
    expect(r.size).toBe(96);
    expect(r.overflow).toBe(true);
  });

  it('empty text returns max size, no lines', () => {
    const r = fitText({ ...base, text: '', width: 500, height: 300, minSize: 96, maxSize: 240 });
    expect(r).toEqual({ size: 240, lines: [], overflow: false });
  });
});

describe('fitCode', () => {
  it('picks a single size in 28..40 and never wraps', () => {
    const code = 'short();\n\taMuchLongerLineHere();\nreturn 1;';
    const r = fitCode({ text: code, width: 2000, height: 1000, family: 'Mono', weight: 400, measure });
    expect(r.size).toBe(40);
    expect(r.lines).toEqual(code.split('\n'));
    expect(r.overflow).toBe(false);
  });

  it('shrinks only down to 28 and then reports overflow', () => {
    const code = 'x'.repeat(80);
    const r = fitCode({ text: code, width: 1000, height: 200, family: 'Mono', weight: 400, measure });
    expect(r.size).toBe(28);
    expect(r.overflow).toBe(true);
    expect(r.lines).toEqual([code]);
  });
});

describe('layoutFixedText', () => {
  it('keeps the fixed size and reports box overflow', () => {
    const ok = layoutFixedText({
      text: 'hola mundo',
      width: 1000,
      height: 100,
      size: 36,
      family: 'Test',
      weight: 400,
      lineHeight: 1.25,
      measure,
    });
    expect(ok).toEqual({ size: 36, lines: ['hola mundo'], overflow: false });
    const bad = layoutFixedText({
      text: 'hola mundo hola mundo hola mundo',
      width: 300,
      height: 50,
      size: 36,
      family: 'Test',
      weight: 400,
      lineHeight: 1.25,
      measure,
    });
    expect(bad.overflow).toBe(true);
    expect(bad.size).toBe(36);
  });
});
