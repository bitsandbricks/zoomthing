import { CODE_LINE_HEIGHT } from '../design/tokens';
import { maxLineWidth, wrapText } from './textMeasure';
import type { MeasureFn } from './textMeasure';

export interface FitResult {
  size: number;
  lines: string[];
  /** True when the text does not fit even at the minimum size (shown as a warning; never shrunk below min). */
  overflow: boolean;
}

export interface FitOptions {
  text: string;
  width: number;
  height: number;
  minSize: number;
  maxSize: number;
  family: string;
  weight: number;
  lineHeight: number;
  measure?: MeasureFn;
}

/**
 * Safety factor: canvas measurement and DOM layout can differ by a few px.
 * Fitting at 100% of the width can still wrap in the browser (see big-number capture),
 * so search within 99% of the box width.
 */
const WIDTH_SAFETY = 0.99;

function fitsAt(opts: FitOptions, size: number): string[] | null {
  const availW = opts.width * WIDTH_SAFETY;
  const lines = wrapText(opts.text, availW, size, opts.family, opts.weight, opts.measure);
  const height = lines.length * size * opts.lineHeight;
  const width = maxLineWidth(lines, size, opts.family, opts.weight, opts.measure);
  return height <= opts.height + 0.5 && width <= availW + 0.5 ? lines : null;
}

/** Binary search for the largest integer size in [min, max] that fits the box. Computed, never stored in the model. */
export function fitText(opts: FitOptions): FitResult {
  if (!opts.text.trim()) return { size: opts.maxSize, lines: [], overflow: false };
  const minLines = fitsAt(opts, opts.minSize);
  if (!minLines) {
    return {
      size: opts.minSize,
      lines: wrapText(opts.text, opts.width * WIDTH_SAFETY, opts.minSize, opts.family, opts.weight, opts.measure),
      overflow: true,
    };
  }
  let lo = opts.minSize;
  let hi = opts.maxSize;
  let best = opts.minSize;
  let bestLines = minLines;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const lines = fitsAt(opts, mid);
    if (lines) {
      best = mid;
      bestLines = lines;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return { size: best, lines: bestLines, overflow: false };
}

export interface CodeFitResult extends FitResult {
  lineHeight: number;
}

/** Code: a single size between 28 and 40px; lines are never wrapped or split. */
export function fitCode(opts: Omit<FitOptions, 'minSize' | 'maxSize' | 'lineHeight'>): CodeFitResult {
  const lines = opts.text.split('\n');
  const fits = (size: number) =>
    lines.length * size * CODE_LINE_HEIGHT <= opts.height + 0.5 &&
    maxLineWidth(lines, size, opts.family, opts.weight, opts.measure) <= opts.width * WIDTH_SAFETY + 0.5;
  if (!opts.text) return { size: 40, lines: [], overflow: false, lineHeight: CODE_LINE_HEIGHT };
  let lo = 28;
  let hi = 40;
  let best = 28;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid)) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return { size: best, lines, overflow: !fits(28), lineHeight: CODE_LINE_HEIGHT };
}

/** Fixed-size text (36px small / 24px labels): wrap and report overflow against the box. */
export function layoutFixedText(opts: {
  text: string;
  width: number;
  height: number;
  size: number;
  family: string;
  weight: number;
  lineHeight: number;
  measure?: MeasureFn;
}): FitResult {
  if (!opts.text) return { size: opts.size, lines: [], overflow: false };
  const lines = wrapText(opts.text, opts.width * WIDTH_SAFETY, opts.size, opts.family, opts.weight, opts.measure);
  const overflow =
    lines.length * opts.size * opts.lineHeight > opts.height + 0.5 ||
    maxLineWidth(lines, opts.size, opts.family, opts.weight, opts.measure) > opts.width * WIDTH_SAFETY + 0.5;
  return { size: opts.size, lines, overflow };
}
