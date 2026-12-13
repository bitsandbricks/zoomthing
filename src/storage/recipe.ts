import { createDeck, createSlide } from '../model/factory';
import { TEMPLATE_IDS } from '../model/types';
import type { Deck, ImageSlot, Slide, TemplateId, TextField, Theme, Voice } from '../model/types';
import { ingestImage } from '../images/ingest';
import type { ParsedZoom } from './zoomFile';

export class RecipeError extends Error {}

export interface RecipeImageRef {
  file: string;
  fit: 'cover' | 'contain';
  zoom: number;
  focusX: number;
  focusY: number;
  filter: ImageSlot['filter'];
  caption?: string;
  credit?: string;
}

export interface ParsedRecipeSlide {
  template: TemplateId;
  anchor?: Slide['anchor'];
  swapped?: boolean;
  sectionStyle?: Slide['sectionStyle'];
  texts: Partial<Record<TextField, string>>;
  images: RecipeImageRef[];
}

export interface ParsedRecipe {
  title?: string;
  theme: Theme;
  voice: Voice;
  slides: ParsedRecipeSlide[];
}

const THEMES: Theme[] = ['dark', 'light'];
const VOICES: Voice[] = ['syne', 'instrument', 'grotesk'];
const TEXT_FIELDS: TextField[] = ['title', 'body', 'source', 'code'];

const TEMPLATE_ALIASES: Record<string, string> = {
  // Legacy Spanish IDs (pre-rename decks/recipes).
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
  title: 'title',
  'full-image': 'full-image',
  'image-pair-horizontal': 'image-pair-horizontal',
  'image-pair-vertical': 'image-pair-vertical',
  'pair-horizontal': 'image-pair-horizontal',
  'pair-vertical': 'image-pair-vertical',
  'image-text-horizontal': 'image-text-horizontal',
  'image-text-vertical': 'image-text-vertical',
  'image-plus-text-horizontal': 'image-text-horizontal',
  'image-plus-text-vertical': 'image-text-vertical',
  'big-quote': 'big-quote',
  quote: 'big-quote',
  'big-number': 'big-number',
  number: 'big-number',
  code: 'code',
  section: 'section',
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
function asString(v: unknown, path: string): string {
  if (typeof v !== 'string') throw new RecipeError(`${path} must be a string.`);
  return v;
}
function optNumber(v: unknown, path: string, fallback: number): number {
  if (v === undefined) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new RecipeError(`${path} must be a number.`);
  return v;
}

/** Find a zip entry by exact name, or the shortest path ending with `/name`. */
export function findEntryKey(entries: Record<string, Uint8Array>, name: string): string | undefined {
  if (name in entries) return name;
  const suffix = `/${name}`;
  const matches = Object.keys(entries).filter((k) => k.endsWith(suffix));
  matches.sort((a, b) => a.length - b.length);
  return matches[0];
}

function resolveTemplate(raw: unknown, index: number, orientation: unknown): TemplateId {
  const path = `slides[${index}].template`;
  if (typeof raw !== 'string') throw new RecipeError(`${path} is required and must be a string.`);
  const normalized = raw.trim().toLowerCase().replace(/[\s_]+/g, '-');
  if ((TEMPLATE_IDS as readonly string[]).includes(normalized)) return normalized as TemplateId;
  if (normalized === 'image-pair' || normalized === 'image-plus-text' || normalized === 'image-text') {
    const vertical = orientation === 'vertical';
    if (normalized === 'image-pair') return vertical ? 'image-pair-vertical' : 'image-pair-horizontal';
    return vertical ? 'image-text-vertical' : 'image-text-horizontal';
  }
  const alias = TEMPLATE_ALIASES[normalized];
  if (alias) return alias as TemplateId;
  throw new RecipeError(
    `${path} "${raw}" is not recognized. Valid templates: ${TEMPLATE_IDS.join(', ')} ` +
      `(or English names like "title", "full-image", "big-quote").`,
  );
}

function parseImageRef(raw: unknown, slideLevel: Record<string, unknown>, path: string, available: ReadonlySet<string>): RecipeImageRef {
  const obj: Record<string, unknown> = typeof raw === 'string' ? { file: raw } : isRecord(raw) ? raw : {};
  if (typeof obj.file !== 'string' || !obj.file) {
    throw new RecipeError(`${path} must be a file name or an object with a "file" field.`);
  }
  const file = obj.file;
  if (!available.has(file) && ![...available].some((k) => k.endsWith(`/${file}`))) {
    throw new RecipeError(`${path} "${file}" is not in the package.`);
  }
  const pick = (key: string) => (obj[key] !== undefined ? obj[key] : slideLevel[key]);

  const fitRaw = pick('fit') ?? (pick('entire') === true ? 'contain' : undefined);
  let fit: 'cover' | 'contain' = 'cover';
  if (fitRaw !== undefined) {
    const f = String(fitRaw).toLowerCase();
    if (f === 'cover') fit = 'cover';
    else if (f === 'contain' || f === 'entire' || f === 'fit') fit = 'contain';
    else throw new RecipeError(`${path}.fit must be "cover" or "contain".`);
  }

  const filterRaw = pick('filter');
  let filter: ImageSlot['filter'] = 'none';
  if (filterRaw !== undefined) {
    const f = String(filterRaw).toLowerCase().replace(/[\s-]+/g, '-');
    if (f === 'none') filter = 'none';
    else if (f === 'bw' || f === 'black-and-white' || f === 'grayscale' || f === 'greyscale') filter = 'bw';
    else if (f === 'duotone') filter = 'duotone';
    else throw new RecipeError(`${path}.filter must be "none", "bw" or "duotone".`);
  }

  let focusX = optNumber(pick('focusX'), `${path}.focusX`, 0.5);
  let focusY = optNumber(pick('focusY'), `${path}.focusY`, 0.5);
  const focus = pick('focus');
  if (focus !== undefined) {
    if (!Array.isArray(focus) || focus.length !== 2 || focus.some((n) => typeof n !== 'number')) {
      throw new RecipeError(`${path}.focus must be [x, y] numbers between 0 and 1.`);
    }
    [focusX, focusY] = focus as [number, number];
  }

  return {
    file,
    fit,
    zoom: clamp(optNumber(pick('zoom'), `${path}.zoom`, 1), 1, 8),
    focusX: clamp(focusX, 0, 1),
    focusY: clamp(focusY, 0, 1),
    filter,
    caption: typeof pick('caption') === 'string' ? (pick('caption') as string) : undefined,
    credit: typeof pick('credit') === 'string' ? (pick('credit') as string) : undefined,
  };
}

/** Parse and validate a recipe document (pure; no image decoding). */
export function parseRecipe(text: string, availableFiles: ReadonlySet<string>): ParsedRecipe {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new RecipeError('slides.json is not valid JSON.');
  }
  if (!isRecord(raw)) throw new RecipeError('slides.json must be a JSON object.');

  const theme = (raw.theme ?? 'dark') as Theme;
  if (!THEMES.includes(theme)) throw new RecipeError(`theme must be "dark" or "light", got "${String(raw.theme)}".`);
  const voice = (raw.voice ?? 'syne') as Voice;
  if (!VOICES.includes(voice)) throw new RecipeError(`voice must be one of ${VOICES.join(', ')}, got "${String(raw.voice)}".`);
  const title = raw.title === undefined ? undefined : asString(raw.title, 'title');

  if (!Array.isArray(raw.slides) || raw.slides.length === 0) {
    throw new RecipeError('slides must be a non-empty array.');
  }

  const slides: ParsedRecipeSlide[] = raw.slides.map((entry, i) => {
    const path = `slides[${i}]`;
    if (!isRecord(entry)) throw new RecipeError(`${path} must be an object.`);
    const template = resolveTemplate(entry.template, i, entry.orientation);

    const texts: Partial<Record<TextField, string>> = {};
    for (const field of TEXT_FIELDS) {
      if (entry[field] !== undefined) texts[field] = asString(entry[field], `${path}.${field}`);
    }

    let anchor: Slide['anchor'];
    if (entry.anchor !== undefined) {
      if (!['top', 'middle', 'bottom'].includes(entry.anchor as string)) {
        throw new RecipeError(`${path}.anchor must be "top", "middle" or "bottom".`);
      }
      anchor = entry.anchor as Slide['anchor'];
    }
    let sectionStyle: Slide['sectionStyle'];
    if (entry.sectionStyle !== undefined) {
      if (!['inverted', 'accent'].includes(entry.sectionStyle as string)) {
        throw new RecipeError(`${path}.sectionStyle must be "inverted" or "accent".`);
      }
      sectionStyle = entry.sectionStyle as Slide['sectionStyle'];
    }

    const slideLevel: Record<string, unknown> = entry;
    let refsRaw: unknown[] = [];
    if (entry.images !== undefined) {
      if (!Array.isArray(entry.images)) throw new RecipeError(`${path}.images must be an array.`);
      refsRaw = entry.images;
    } else if (entry.image !== undefined) {
      refsRaw = [entry.image];
    }
    const cap = { title: 0, 'full-image': 1, 'image-pair-horizontal': 2, 'image-pair-vertical': 2, 'image-text-horizontal': 1, 'image-text-vertical': 1, 'big-quote': 0, 'big-number': 0, code: 0, section: 0 }[template];
    if (refsRaw.length > cap) {
      throw new RecipeError(`${path} (${template}) takes at most ${cap} image(s), got ${refsRaw.length}.`);
    }
    const images = refsRaw.map((r, j) =>
      parseImageRef(r, slideLevel, `${path}.images[${j}]`, availableFiles),
    );

    return {
      template,
      anchor: template === 'title' ? anchor : undefined,
      swapped: template.startsWith('image-text') && typeof entry.swapped === 'boolean' ? entry.swapped : undefined,
      sectionStyle: template === 'section' ? sectionStyle : undefined,
      texts,
      images,
    };
  });

  return { title, theme, voice, slides };
}

/** Compile recipe zip entries into a deck (ingesting each referenced image once). */
export async function compileRecipe(
  entries: Record<string, Uint8Array>,
  recipeName = 'slides.json',
): Promise<ParsedZoom> {
  const recipeKey = findEntryKey(entries, recipeName);
  if (!recipeKey) throw new RecipeError(`Package does not contain ${recipeName}.`);
  const parsed = parseRecipe(new TextDecoder().decode(entries[recipeKey]), new Set(Object.keys(entries)));

  const deck: Deck = createDeck({ title: parsed.title, theme: parsed.theme, voice: parsed.voice });
  deck.slides = [];
  const blobs = new Map<string, Blob>();
  const ingestedByEntry = new Map<string, { id: string; blob: Blob }>();

  for (let i = 0; i < parsed.slides.length; i++) {
    const recipeSlide = parsed.slides[i]!;
    const slide = createSlide(recipeSlide.template);
    slide.texts = { ...recipeSlide.texts };
    if (recipeSlide.anchor) slide.anchor = recipeSlide.anchor;
    if (recipeSlide.swapped !== undefined) slide.swapped = recipeSlide.swapped;
    if (recipeSlide.sectionStyle) slide.sectionStyle = recipeSlide.sectionStyle;

    for (let j = 0; j < recipeSlide.images.length; j++) {
      const ref = recipeSlide.images[j]!;
      const entryKey = findEntryKey(entries, ref.file)!;
      let ingested = ingestedByEntry.get(entryKey);
      if (!ingested) {
        const bytes = entries[entryKey]!;
        const fileName = entryKey.split('/').pop() ?? ref.file;
        const file = new File([bytes as unknown as BlobPart], fileName);
        try {
          const result = await ingestImage(file);
          ingested = { id: result.asset.id, blob: result.blob };
          deck.assets[result.asset.id] = result.asset;
          blobs.set(result.asset.id, result.blob);
        } catch (err) {
          throw new RecipeError(
            `slides[${i}].image "${ref.file}": ${err instanceof Error ? err.message : 'could not decode image'}`,
          );
        }
        ingestedByEntry.set(entryKey, ingested);
      }
      slide.images[j] = {
        assetId: ingested.id,
        fit: ref.fit,
        zoom: ref.zoom,
        focusX: ref.focusX,
        focusY: ref.focusY,
        filter: ref.filter,
        ...(ref.caption ? { caption: ref.caption } : {}),
        ...(ref.credit ? { credit: ref.credit } : {}),
      };
    }
    deck.slides.push(slide);
  }

  return { deck, blobs };
}
