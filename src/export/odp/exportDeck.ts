import type { Deck } from '../../model/types';
import { generateOdp } from './generateOdp';
import type { OdpPageInput } from './generateOdp';

/** Google Slides converts presentations up to 100 MB (plan §12). */
export const ODP_SIZE_LIMIT = 100_000_000;

export interface ExportedOdp {
  blob: Blob;
  /** True when the image resolution had to be lowered to fit the size limit. */
  reduced: boolean;
}

/**
 * Export the current deck to ODP (plan §12/M6). Pictures bake at most 1.5x their
 * box; if the result still exceeds the Google Slides limit, resolution is
 * lowered step by step and the caller is told via `reduced`.
 */
export async function exportDeckToOdp(
  deck: Deck,
  assetUrls: Record<string, string>,
): Promise<ExportedOdp> {
  const images = new Map<string, HTMLImageElement>();
  const assetMimes = new Map<string, string>();
  for (const asset of Object.values(deck.assets)) {
    assetMimes.set(asset.id, asset.mime);
    const url = assetUrls[asset.id];
    if (!url) continue;
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => undefined);
    if (img.naturalWidth > 0) images.set(asset.id, img);
  }

  const pages: OdpPageInput[] = deck.slides.map((slide) => ({
    theme: deck.theme,
    voice: deck.voice,
    slide,
    images,
    assetMimes,
  }));

  let blob: Blob | null = null;
  for (const scale of [1.5, 1, 0.75, 0.5]) {
    blob = await generateOdp(pages, { maxImageScale: scale });
    if (blob.size <= ODP_SIZE_LIMIT) {
      return { blob, reduced: scale < 1.5 };
    }
  }
  return { blob: blob!, reduced: true };
}
