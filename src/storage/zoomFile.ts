import { unzipSync, zipSync } from 'fflate';
import { migrateDeck } from '../model/migrations';
import type { Deck } from '../model/types';
import { validateDeck } from '../model/validate';

export class ZoomFileError extends Error {}

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

function extForMime(mime: string): string {
  return EXT_BY_MIME[mime] ?? 'bin';
}

/** Serialize a deck to a `.zoom` zip: `deck.json` + `assets/<hash>.<ext>` (plan §11). */
export async function serializeZoom(deck: Deck, blobs: ReadonlyMap<string, Blob>): Promise<Blob> {
  const files: Record<string, Uint8Array> = {
    'deck.json': new TextEncoder().encode(JSON.stringify(deck, null, 2)),
  };
  for (const asset of Object.values(deck.assets)) {
    const blob = blobs.get(asset.id);
    if (!blob) throw new ZoomFileError(`Missing image data for asset ${asset.id}.`);
    files[`assets/${asset.id}.${extForMime(asset.mime)}`] = new Uint8Array(await blob.arrayBuffer());
  }
  const bytes = zipSync(files);
  return new Blob([bytes], { type: 'application/zip' });
}

export interface ParsedZoom {
  deck: Deck;
  blobs: Map<string, Blob>;
}

/** Parse and validate a `.zoom` file. Throws ZoomFileError; callers must not touch current state on error. */
export async function parseZoom(data: ArrayBuffer): Promise<ParsedZoom> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(data));
  } catch {
    throw new ZoomFileError('Not a valid .zoom file (could not unzip).');
  }
  const deckJson = files['deck.json'];
  if (!deckJson) throw new ZoomFileError('Not a valid .zoom file (missing deck.json).');

  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(deckJson));
  } catch {
    throw new ZoomFileError('Not a valid .zoom file (deck.json is not valid JSON).');
  }

  let migrated: unknown;
  try {
    migrated = migrateDeck(raw);
  } catch (err) {
    throw new ZoomFileError(err instanceof Error ? err.message : 'Unsupported deck version.');
  }
  const validation = validateDeck(migrated);
  if (!validation.ok) {
    throw new ZoomFileError(`Invalid deck: ${validation.errors.join('; ')}`);
  }
  const deck = validation.deck;

  const blobs = new Map<string, Blob>();
  for (const [name, bytes] of Object.entries(files)) {
    if (!name.startsWith('assets/')) continue;
    const file = name.slice('assets/'.length);
    const id = file.replace(/\.[^.]+$/, '');
    const asset = deck.assets[id];
    if (!asset) continue;
    blobs.set(id, new Blob([bytes as unknown as BlobPart], { type: asset.mime }));
  }
  return { deck, blobs };
}

export function zoomFileName(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'deck'}.zoom`;
}
