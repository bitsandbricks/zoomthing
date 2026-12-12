import { unzipSync } from 'fflate';
import { compileRecipe, findEntryKey, RecipeError } from './recipe';
import { parseZoom, ZoomFileError } from './zoomFile';
import type { ParsedZoom } from './zoomFile';

export { RecipeError, ZoomFileError };

/**
 * Import either a `.zoom` package (deck.json with schemaVersion) or an LLM recipe
 * package (slides.json + image files). Throws ZoomFileError/RecipeError with
 * actionable messages; callers must not touch current state on error.
 */
export async function importDeckFile(data: ArrayBuffer): Promise<ParsedZoom> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(data));
  } catch {
    throw new ZoomFileError('Not a valid .zoom file (could not unzip).');
  }

  const slidesKey = findEntryKey(entries, 'slides.json');
  if (slidesKey) return compileRecipe(entries, 'slides.json');

  const deckKey = findEntryKey(entries, 'deck.json');
  if (deckKey) {
    // A deck.json without schemaVersion but with slides[] is a recipe in disguise.
    try {
      const peek: unknown = JSON.parse(new TextDecoder().decode(entries[deckKey]));
      if (
        typeof peek === 'object' &&
        peek !== null &&
        !('schemaVersion' in peek) &&
        Array.isArray((peek as { slides?: unknown }).slides)
      ) {
        return compileRecipe(entries, 'deck.json');
      }
    } catch (err) {
      if (err instanceof RecipeError) throw err;
      // fall through to the strict .zoom parser for a precise error
    }
    return parseZoom(data);
  }

  throw new ZoomFileError('Package contains neither deck.json nor slides.json.');
}
