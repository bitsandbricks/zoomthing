export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), Math.max(min, max));
}

/**
 * Single source of truth for image cropping (plan §8).
 * (iw, ih): original image size. (bw, bh): box size on the 1920x1080 canvas.
 * (zoom, fx, fy): user framing; fx/fy over the original image.
 * Returns the source rect visible in the box and where the scaled image lands in the box.
 */
export function cropRect(
  iw: number,
  ih: number,
  bw: number,
  bh: number,
  zoom: number,
  fx: number,
  fy: number,
  fit: 'cover' | 'contain',
): CropRect {
  const base = fit === 'cover' ? Math.max : Math.min;
  const s = base(bw / iw, bh / ih) * zoom;
  const dw = Math.min(bw, iw * s);
  const dh = Math.min(bh, ih * s);
  const dx = (bw - dw) / 2;
  const dy = (bh - dh) / 2;
  const sw = dw / s;
  const sh = dh / s;
  const sx = clamp(fx * iw - sw / 2, 0, iw - sw);
  const sy = clamp(fy * ih - sh / 2, 0, ih - sh);
  return { sx, sy, sw, sh, dx, dy, dw, dh };
}
