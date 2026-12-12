const blobs = new Map<string, Blob>();
const urls = new Map<string, string>();

export function registerAssetBlob(id: string, blob: Blob): string {
  const old = urls.get(id);
  if (old) URL.revokeObjectURL(old);
  blobs.set(id, blob);
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

export function getAssetBlob(id: string): Blob | undefined {
  return blobs.get(id);
}

export function assetUrl(id: string): string | undefined {
  return urls.get(id);
}

export function assetUrlsRecord(ids: Iterable<string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of ids) {
    const url = urls.get(id);
    if (url) out[id] = url;
  }
  return out;
}
