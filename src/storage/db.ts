import { openDB } from 'idb';
import type { IDBPDatabase } from 'idb';
import type { Deck } from '../model/types';

export interface StoredDeck {
  id: string;
  updatedAt: number;
  deck: Deck;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  dbPromise ??= openDB('zoomthing', 1, {
    upgrade(db) {
      db.createObjectStore('decks', { keyPath: 'id' });
      db.createObjectStore('assets');
    },
  });
  return dbPromise;
}

export async function saveDeck(deck: Deck): Promise<void> {
  const db = await getDb();
  await db.put('decks', { id: deck.id, updatedAt: Date.now(), deck } satisfies StoredDeck);
}

export async function listDecks(): Promise<StoredDeck[]> {
  const db = await getDb();
  const all = (await db.getAll('decks')) as StoredDeck[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveAssetBlob(id: string, blob: Blob): Promise<void> {
  const db = await getDb();
  await db.put('assets', blob, id);
}

export async function getAssetBlob(id: string): Promise<Blob | undefined> {
  const db = await getDb();
  return (await db.get('assets', id)) as Blob | undefined;
}
