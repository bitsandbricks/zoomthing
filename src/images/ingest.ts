import type { Asset } from '../model/types';
import { optimizeJpeg, optimizePng } from './optimizer';

export interface IngestedImage {
  asset: Asset;
  blob: Blob;
}

export class UnsupportedImageError extends Error {}
export class ImageDecodeError extends Error {}

const SUPPORTED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']);

export function classifyImageType(blob: Blob): string | null {
  const type = blob.type.toLowerCase();
  if (SUPPORTED.has(type)) return type;
  const name = (blob as File).name?.toLowerCase() ?? '';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.svg')) return 'image/svg+xml';
  return null;
}

function numberAttr(tag: string, attr: string): number | undefined {
  const m = new RegExp(`${attr}="([0-9.]+)"`).exec(tag);
  return m ? Number(m[1]) : undefined;
}

/** Intrinsic size of an SVG document: attributes win, then viewBox, then a 1920x1080 fallback canvas. */
export function svgDimensions(text: string): { width: number; height: number } {
  const tag = /<svg[^>]*>/i.exec(text)?.[0] ?? '';
  const width = numberAttr(tag, 'width');
  const height = numberAttr(tag, 'height');
  if (width && height) return { width: Math.round(width), height: Math.round(height) };
  const viewBox = /viewBox="([0-9.\s-]+)"/i.exec(tag)?.[1].trim().split(/\s+/).map(Number);
  if (viewBox && viewBox.length === 4 && viewBox[2] && viewBox[3]) {
    const w = Math.round(viewBox[2]);
    const h = Math.round(viewBox[3]);
    if (width && !height) return { width: Math.round(width), height: Math.round((width * h) / w) };
    if (height && !width) return { width: Math.round((height * w) / h), height: Math.round(height) };
    return { width: w, height: h };
  }
  return { width: 1920, height: 1080 };
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  if (crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Insecure-context fallback (dedupe still works, just not cryptographic).
  const view = new Uint8Array(bytes);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (const b of view) {
    h1 = Math.imul(h1 ^ b, 2654435761);
    h2 = Math.imul(h2 ^ b, 1597334677);
  }
  return `fnv-${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}

async function decodeBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    return createImageBitmap(blob);
  }
}

function orientedImageData(bitmap: ImageBitmap): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}

/**
 * Ingest one user image (plan §8): decode with EXIF orientation applied,
 * optimize JPEG (MozJPEG q82, same pixel dimensions, keep only if >=10% smaller)
 * or PNG (Oxipng lossless, keep only if smaller), never store a larger file.
 * The asset id is the SHA-256 of the stored bytes, for deduplication.
 */
export async function ingestImage(input: Blob): Promise<IngestedImage> {
  const type = classifyImageType(input);
  if (!type) throw new UnsupportedImageError(`Unsupported image type: ${input.type || '(unknown)'}`);

  if (type === 'image/svg+xml') {
    const text = await input.text();
    const { width, height } = svgDimensions(text);
    const bytes = await input.arrayBuffer();
    const blob = new Blob([bytes], { type });
    return { asset: { id: await sha256Hex(bytes), mime: type, width, height }, blob };
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await decodeBitmap(input);
  } catch {
    throw new ImageDecodeError('Could not decode image.');
  }
  const width = bitmap.width;
  const height = bitmap.height;
  const originalBytes = await input.arrayBuffer();
  let chosen: Blob = new Blob([originalBytes], { type });

  try {
    if (type === 'image/jpeg') {
      const optimized = await optimizeJpeg(orientedImageData(bitmap));
      if (optimized.byteLength <= originalBytes.byteLength * 0.9) {
        chosen = new Blob([optimized], { type: 'image/jpeg' });
      }
    } else if (type === 'image/png') {
      const optimized = await optimizePng(originalBytes);
      if (optimized.byteLength < originalBytes.byteLength) {
        chosen = new Blob([optimized], { type: 'image/png' });
      }
    }
  } catch {
    // Optimization is best-effort: the original file is kept on any failure.
  } finally {
    bitmap.close();
  }

  const chosenBytes = await chosen.arrayBuffer();
  return {
    asset: { id: await sha256Hex(chosenBytes), mime: chosen.type, width, height },
    blob: chosen,
  };
}
