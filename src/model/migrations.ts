/**
 * Template IDs were renamed from Spanish to English. v1 payloads written with
 * the old IDs migrate on load (IndexedDB decks and .zoom files alike).
 */
const LEGACY_TEMPLATE_IDS: Record<string, string> = {
  titulo: 'title',
  'imagen-full': 'full-image',
  'par-horizontal': 'image-pair-horizontal',
  'par-vertical': 'image-pair-vertical',
  'imagen-texto-h': 'image-text-horizontal',
  'imagen-texto-v': 'image-text-vertical',
  frase: 'big-quote',
  dato: 'big-number',
  codigo: 'code',
  seccion: 'section',
};

/** Bring older payloads up to the current schemaVersion. Currently only v1 exists. */
export function migrateDeck(input: unknown): unknown {
  if (typeof input !== 'object' || input === null) {
    throw new Error('Deck file is not an object.');
  }
  const version = (input as { schemaVersion?: unknown }).schemaVersion;
  if (version === 1) {
    const slides = (input as { slides?: unknown }).slides;
    if (!Array.isArray(slides)) return input;
    let changed = false;
    const migrated = slides.map((slide) => {
      if (typeof slide !== 'object' || slide === null) return slide;
      const template = (slide as { template?: unknown }).template;
      if (typeof template === 'string' && template in LEGACY_TEMPLATE_IDS) {
        changed = true;
        return { ...slide, template: LEGACY_TEMPLATE_IDS[template] };
      }
      return slide;
    });
    return changed ? { ...input, slides: migrated } : input;
  }
  if (typeof version === 'number' && version > 1) {
    throw new Error(`Unsupported deck schemaVersion ${version}.`);
  }
  throw new Error('Deck file has no valid schemaVersion.');
}
