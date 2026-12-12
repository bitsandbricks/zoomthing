import { fontString } from '../design/voices';

export type MeasureFn = (text: string, font: string) => number;

let ctx: CanvasRenderingContext2D | null = null;
function defaultMeasure(text: string, font: string): number {
  if (!ctx) {
    const canvas = document.createElement('canvas');
    ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable.');
  }
  ctx.font = font;
  return ctx.measureText(text).width;
}

function splitLongWord(
  word: string,
  maxWidth: number,
  font: string,
  measure: MeasureFn,
): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const ch of word) {
    if (current && measure(current + ch, font) > maxWidth) {
      chunks.push(current);
      current = ch;
    } else {
      current += ch;
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [''];
}

/** Greedy word wrap. Explicit `\n` in the text always breaks the line. Returns the resulting lines (used by ODP too). */
export function wrapText(
  text: string,
  maxWidth: number,
  sizePx: number,
  family: string,
  weight: number,
  measure: MeasureFn = defaultMeasure,
): string[] {
  const font = fontString(sizePx, family, weight);
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (paragraph.trim() === '') {
      lines.push('');
      continue;
    }
    const words = paragraph.split(/\s+/).filter(Boolean);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate, font) <= maxWidth || !current) {
        if (measure(candidate, font) <= maxWidth) {
          current = candidate;
          continue;
        }
        // Single word wider than the box: break it by characters.
        const chunks = splitLongWord(word, maxWidth, font, measure);
        current = chunks[chunks.length - 1] ?? '';
        for (let i = 0; i < chunks.length - 1; i++) lines.push(chunks[i]!);
        continue;
      }
      lines.push(current);
      if (measure(word, font) <= maxWidth) {
        current = word;
      } else {
        const chunks = splitLongWord(word, maxWidth, font, measure);
        for (let i = 0; i < chunks.length - 1; i++) lines.push(chunks[i]!);
        current = chunks[chunks.length - 1] ?? '';
      }
    }
    lines.push(current);
  }
  return lines;
}

export function maxLineWidth(
  lines: string[],
  sizePx: number,
  family: string,
  weight: number,
  measure: MeasureFn = defaultMeasure,
): number {
  const font = fontString(sizePx, family, weight);
  return lines.reduce((m, l) => Math.max(m, measure(l, font)), 0);
}
