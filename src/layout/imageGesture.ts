import { cropRect } from './cropRect';
import type { CropRect } from './cropRect';

export interface Framing {
  zoom: number;
  focusX: number;
  focusY: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Re-derive the focus from the clamped crop rect so gestures never leave dead zones. */
export function focusFromCrop(iw: number, ih: number, crop: CropRect): { focusX: number; focusY: number } {
  return {
    focusX: clamp((crop.sx + crop.sw / 2) / iw, 0, 1),
    focusY: clamp((crop.sy + crop.sh / 2) / ih, 0, 1),
  };
}

export interface GestureParams {
  iw: number;
  ih: number;
  bw: number;
  bh: number;
  fit: 'cover' | 'contain';
}

/** Source-image point currently under a box-space cursor position. */
export function sourcePointAt(
  p: GestureParams,
  framing: Framing,
  cursor: { x: number; y: number },
): { x: number; y: number } {
  const crop = cropRect(p.iw, p.ih, p.bw, p.bh, framing.zoom, framing.focusX, framing.focusY, p.fit);
  const s = crop.dw / crop.sw;
  return { x: crop.sx + (cursor.x - crop.dx) / s, y: crop.sy + (cursor.y - crop.dy) / s };
}

/**
 * Zoom keeping the source point under the cursor fixed on screen.
 * Two correction passes handle the clamping inside cropRect near the edges.
 */
export function zoomAtCursor(
  p: GestureParams,
  framing: Framing,
  cursor: { x: number; y: number },
  newZoom: number,
): Framing {
  const zoom = clamp(newZoom, MIN_ZOOM, MAX_ZOOM);
  const anchor = sourcePointAt(p, framing, cursor);
  let fx = clamp(anchor.x / p.iw, 0, 1);
  let fy = clamp(anchor.y / p.ih, 0, 1);
  for (let i = 0; i < 3; i++) {
    const crop = cropRect(p.iw, p.ih, p.bw, p.bh, zoom, fx, fy, p.fit);
    const s = crop.dw / crop.sw;
    const onScreenX = crop.dx + (anchor.x - crop.sx) * s;
    const onScreenY = crop.dy + (anchor.y - crop.sy) * s;
    fx = clamp(fx - (cursor.x - onScreenX) / (s * p.iw), 0, 1);
    fy = clamp(fy - (cursor.y - onScreenY) / (s * p.ih), 0, 1);
  }
  const crop = cropRect(p.iw, p.ih, p.bw, p.bh, zoom, fx, fy, p.fit);
  return { zoom, ...focusFromCrop(p.iw, p.ih, crop) };
}

/** Pan by a box-space delta: the image follows the cursor (content moves with the drag). */
export function panBy(
  p: GestureParams,
  framing: Framing,
  delta: { x: number; y: number },
): Framing {
  const crop = cropRect(p.iw, p.ih, p.bw, p.bh, framing.zoom, framing.focusX, framing.focusY, p.fit);
  const s = crop.dw / crop.sw;
  const fx = clamp(framing.focusX - delta.x / (s * p.iw), 0, 1);
  const fy = clamp(framing.focusY - delta.y / (s * p.ih), 0, 1);
  const next = cropRect(p.iw, p.ih, p.bw, p.bh, framing.zoom, fx, fy, p.fit);
  return { zoom: framing.zoom, ...focusFromCrop(p.iw, p.ih, next) };
}

export function resetFraming(): Framing {
  return { zoom: 1, focusX: 0.5, focusY: 0.5 };
}
