import type { ImageSlot } from '../model/types';
import { applyImageFilter } from './applyFilter';

export function filteredImageKey(assetId: string, filter: ImageSlot['filter'], accent: string): string {
  return `${assetId}|${filter}|${accent}`;
}

const PREVIEW_MAX_DIM = 4096;
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | undefined>>();

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas.toBlob failed'))), 'image/png'),
  );
}

async function loadBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    return createImageBitmap(blob);
  }
}

/**
 * Processed preview variant of an asset (plan §8: same pixel function as export).
 * Cached per asset+filter+accent for the session. The source is rasterized for
 * preview at most 4096px per side; exports always bake from the original.
 */
export function getFilteredImageUrl(
  assetId: string,
  blob: Blob,
  filter: ImageSlot['filter'],
  accent: string,
): Promise<string | undefined> {
  const key = filteredImageKey(assetId, filter, accent);
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const running = pending.get(key);
  if (running) return running;

  const job = (async () => {
    if (filter === 'none') return undefined;
    const bitmap = await loadBitmap(blob).catch(() => null);
    if (!bitmap) return undefined;
    try {
      const scale = Math.min(1, PREVIEW_MAX_DIM / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0, w, h);
      applyImageFilter(ctx, w, h, filter, accent);
      const out = await canvasBlob(canvas);
      const url = URL.createObjectURL(out);
      cache.set(key, url);
      return url;
    } finally {
      bitmap.close();
    }
  })();

  pending.set(key, job);
  void job.finally(() => pending.delete(key));
  return job;
}
