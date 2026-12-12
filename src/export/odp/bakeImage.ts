import { IMAGE_RADIUS } from '../../design/tokens';
import { cropRect } from '../../layout/cropRect';
import { applyImageFilter } from '../../render/applyFilter';
import type { Box } from '../../design/templates';
import type { ImageSlot } from '../../model/types';
import { optimizeJpeg } from '../../images/optimizer';

export interface BakeOptions {
  /** Max upscale factor over the box size (ODP: 1.5, PDF: 2). Never above source resolution. */
  maxScale?: number;
  /** Force PNG (PDF: when the original asset is PNG or SVG). Default: PNG only for Fit slots. */
  preferPng?: boolean;
  /** Encode JPEGs with MozJPEG instead of the browser canvas encoder. */
  useMozJpeg?: boolean;
  jpegQuality?: number;
}

export interface BakedImage {
  data: Uint8Array;
  ext: 'jpg' | 'png';
  mime: string;
  /** Placement of the baked picture inside the box, in canvas px. */
  frame: { x: number; y: number; w: number; h: number };
}

/**
 * Output pixel size for a baked crop: at most `maxScale`× the on-screen size,
 * but never more pixels than the source crop (no upscale beyond the original).
 */
export function bakedOutputSize(
  dw: number,
  dh: number,
  sw: number,
  sh: number,
  maxScale: number,
): { w: number; h: number; k: number } {
  const k = Math.min(maxScale, sw / dw, sh / dh);
  return { w: Math.max(1, Math.round(dw * k)), h: Math.max(1, Math.round(dh * k)), k };
}

function canvasBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas.toBlob failed'))), mime, quality),
  );
}

/**
 * Bake an image slot: crop per cropRect, apply the pixel filter, round the corners.
 * Cover photos become JPEG composed over the slide background; Fit graphics become
 * PNG with transparency. Output never exceeds 1.5x the box nor the source resolution.
 */
export async function bakeImage(
  img: HTMLImageElement,
  slot: ImageSlot,
  box: Box,
  bgColor: string,
  accentHex: string,
  opts: BakeOptions = {},
): Promise<BakedImage> {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const crop = cropRect(iw, ih, box.w, box.h, slot.zoom, slot.focusX, slot.focusY, slot.fit);
  const { w, h, k } = bakedOutputSize(crop.dw, crop.dh, crop.sw, crop.sh, opts.maxScale ?? 1.5);
  const isPng = opts.preferPng ?? slot.fit === 'contain';
  const mime = isPng ? 'image/png' : 'image/jpeg';

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  if (!isPng) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);
  }
  // Filter the cropped pixels first (shared with the preview), then clip to rounded corners
  // so the composed background in the corners is never tinted by the filter.
  const filtered = document.createElement('canvas');
  filtered.width = w;
  filtered.height = h;
  const fctx = filtered.getContext('2d')!;
  fctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  applyImageFilter(fctx, w, h, slot.filter, accentHex);

  const r = Math.min(IMAGE_RADIUS * k, w / 2, h / 2);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, r);
  ctx.clip();
  ctx.drawImage(filtered, 0, 0);
  ctx.restore();

  let blob: Blob;
  if (!isPng && opts.useMozJpeg) {
    try {
      const bytes = await optimizeJpeg(ctx.getImageData(0, 0, w, h), opts.jpegQuality ?? 85);
      blob = new Blob([bytes], { type: 'image/jpeg' });
    } catch {
      blob = await canvasBlob(canvas, mime, 0.85);
    }
  } else {
    blob = await canvasBlob(canvas, mime, isPng ? undefined : 0.85);
  }
  return {
    data: new Uint8Array(await blob.arrayBuffer()),
    ext: isPng ? 'png' : 'jpg',
    mime,
    frame: { x: box.x + crop.dx, y: box.y + crop.dy, w: crop.dw, h: crop.dh },
  };
}
