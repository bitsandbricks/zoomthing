import { useEffect, useState } from 'react';
import { themeColors } from '../design/tokens';
import type { Deck } from '../model/types';
import { filteredImageKey, getFilteredImageUrl } from '../render/filteredImage';
import { getAssetBlob } from '../storage/assetRegistry';

/** Resolves processed (bw/duotone) preview URLs for every filtered slot in the deck. */
export function useFilteredImageUrls(deck: Deck, assetUrls: Record<string, string>): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});

  const wanted = new Set<string>();
  const accent = themeColors(deck.theme).accent;
  for (const slide of deck.slides) {
    for (const slot of slide.images) {
      if (slot && slot.filter !== 'none' && assetUrls[slot.assetId]) {
        wanted.add(filteredImageKey(slot.assetId, slot.filter, accent));
      }
    }
  }
  const wantedKey = [...wanted].sort().join(',');

  useEffect(() => {
    let cancelled = false;
    const missing = wantedKey.split(',').filter(Boolean).filter((k) => !urls[k]);
    if (!missing.length) return;
    void (async () => {
      const entries: Array<[string, string]> = [];
      for (const key of missing) {
        const [assetId, filter, acc] = key.split('|') as [string, 'bw' | 'duotone', string];
        const blob = getAssetBlob(assetId);
        if (!blob) continue;
        const url = await getFilteredImageUrl(assetId, blob, filter, acc).catch(() => undefined);
        if (url) entries.push([key, url]);
      }
      if (!cancelled && entries.length) {
        setUrls((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, deck.theme]);

  return urls;
}
