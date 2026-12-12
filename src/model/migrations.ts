/** Bring older payloads up to the current schemaVersion. Currently only v1 exists. */
export function migrateDeck(input: unknown): unknown {
  if (typeof input !== 'object' || input === null) {
    throw new Error('Deck file is not an object.');
  }
  const version = (input as { schemaVersion?: unknown }).schemaVersion;
  if (version === 1) return input;
  if (typeof version === 'number' && version > 1) {
    throw new Error(`Unsupported deck schemaVersion ${version}.`);
  }
  throw new Error('Deck file has no valid schemaVersion.');
}
