import type { ImageSlot } from '../model/types';

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Duotone shadows use the slide accent darkened toward black (plan §8: "un acento oscurecido"). */
export function darkenedAccent(accentHex: string): [number, number, number] {
  return hexToRgb(accentHex).map((c) => Math.round(c * 0.45)) as [number, number, number];
}

/**
 * Pixel filters shared by preview and every export (plan §8). Applied in place on a canvas.
 * `bw`: Rec.709 luminance. `duotone`: luminance mapped dark-accent -> white.
 */
export function applyImageFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filter: ImageSlot['filter'],
  accentHex: string,
): void {
  if (filter === 'none' || width === 0 || height === 0) return;
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const [dr, dg, db] = darkenedAccent(accentHex);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const lum = 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
    if (filter === 'bw') {
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
    } else {
      const t = lum / 255;
      data[i] = dr + (255 - dr) * t;
      data[i + 1] = dg + (255 - dg) * t;
      data[i + 2] = db + (255 - db) * t;
    }
  }
  ctx.putImageData(image, 0, 0);
}
