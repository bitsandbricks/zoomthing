import { describe, expect, it } from 'vitest';
import { createDeck, createSlide } from '../model/factory';
import type { Asset } from '../model/types';
import { parseZoom, serializeZoom, zoomFileName, ZoomFileError } from './zoomFile';

const asset: Asset = { id: 'abc123', mime: 'image/png', width: 640, height: 480 };

function deckWithImage() {
  const deck = createDeck({ title: 'Mi presentación' });
  const slide = createSlide('imagen-full');
  slide.images[0] = { assetId: asset.id, fit: 'cover', zoom: 1.5, focusX: 0.4, focusY: 0.6, filter: 'bw', caption: 'Hola' };
  deck.slides[0] = slide;
  deck.assets[asset.id] = asset;
  return deck;
}

describe('zoomFile round-trip', () => {
  it('serializes and parses back to an identical deck with its blobs', async () => {
    const deck = deckWithImage();
    const blobBytes = new Uint8Array([1, 2, 3, 4, 5]);
    const blob = new Blob([blobBytes], { type: 'image/png' });
    const file = await serializeZoom(deck, new Map([[asset.id, blob]]));
    const parsed = await parseZoom(await file.arrayBuffer());
    expect(parsed.deck).toEqual(deck);
    const back = parsed.blobs.get(asset.id);
    expect(back).toBeDefined();
    expect(new Uint8Array(await back!.arrayBuffer())).toEqual(blobBytes);
    expect(back!.type).toBe('image/png');
  });

  it('throws when an asset blob is missing', async () => {
    await expect(serializeZoom(deckWithImage(), new Map())).rejects.toBeInstanceOf(ZoomFileError);
  });
});

describe('parseZoom rejects invalid files', () => {
  it('rejects non-zip data', async () => {
    await expect(parseZoom(new TextEncoder().encode('not a zip').buffer)).rejects.toBeInstanceOf(ZoomFileError);
  });

  it('rejects a future schemaVersion', async () => {
    const deck = { ...deckWithImage(), schemaVersion: 99 };
    const file = await serializeZoom(deck as never, new Map([[asset.id, new Blob([])]]));
    await expect(parseZoom(await file.arrayBuffer())).rejects.toBeInstanceOf(ZoomFileError);
  });

  it('rejects a deck that fails validation (zoom out of range)', async () => {
    const deck = deckWithImage();
    deck.slides[0]!.images[0] = { ...deck.slides[0]!.images[0]!, zoom: 99 };
    const file = await serializeZoom(deck, new Map([[asset.id, new Blob([])]]));
    await expect(parseZoom(await file.arrayBuffer())).rejects.toBeInstanceOf(ZoomFileError);
  });
});

describe('zoomFileName', () => {
  it('slugifies titles', () => {
    expect(zoomFileName('Mi presentación')).toBe('mi-presentacion.zoom');
    expect(zoomFileName('Taller Alsina — Clase 3')).toBe('taller-alsina-clase-3.zoom');
    expect(zoomFileName('   ')).toBe('deck.zoom');
  });
});
