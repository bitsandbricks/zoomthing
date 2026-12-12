import { templateDef } from '../design/templates';
import type { Framing } from '../layout/imageGesture';
import type { ImageSlot, Slide } from '../model/types';

export function slotFraming(slot: ImageSlot): Framing {
  return { zoom: slot.zoom, focusX: slot.focusX, focusY: slot.focusY };
}

export function storedFramings(slide: Slide): Framing[] {
  const count = templateDef(slide.template).boxesForSlide(slide).images.length;
  const out: Framing[] = [];
  for (let i = 0; i < count; i++) {
    const slot = slide.images[i];
    out.push(slot ? slotFraming(slot) : { zoom: 1, focusX: 0.5, focusY: 0.5 });
  }
  return out;
}

/**
 * Zoom transition eligibility (plan §10): same template, same images in the
 * same slots, same fit mode. The caller checks that the framing actually differs.
 */
export function canTransition(a: Slide, b: Slide): boolean {
  if (a.template !== b.template) return false;
  const count = templateDef(a.template).boxesForSlide(a).images.length;
  if (count === 0) return false;
  for (let i = 0; i < count; i++) {
    const sa = a.images[i];
    const sb = b.images[i];
    if (!sa || !sb) return false;
    if (sa.assetId !== sb.assetId || sa.fit !== sb.fit) return false;
  }
  return true;
}

export function framingsDiffer(a: Framing[], b: Framing[]): boolean {
  if (a.length !== b.length) return true;
  return a.some(
    (f, i) =>
      Math.abs(f.zoom - b[i]!.zoom) > 1e-6 ||
      Math.abs(f.focusX - b[i]!.focusX) > 1e-6 ||
      Math.abs(f.focusY - b[i]!.focusY) > 1e-6,
  );
}

export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Interpolate framing: zoom in log scale, focus linearly, with ease-in-out timing. */
export function interpolateFraming(from: Framing, to: Framing, t: number): Framing {
  const e = easeInOutCubic(t);
  return {
    zoom: Math.exp(Math.log(from.zoom) + (Math.log(to.zoom) - Math.log(from.zoom)) * e),
    focusX: from.focusX + (to.focusX - from.focusX) * e,
    focusY: from.focusY + (to.focusY - from.focusY) * e,
  };
}

export const TRANSITION_MS = 600;
