import { TEMPLATE_IDS } from './types';
import type { Deck } from './types';

const THEMES = ['dark', 'light'];
const VOICES = ['syne', 'instrument', 'grotesk'];
const TEXT_FIELDS = ['title', 'body', 'source', 'code'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}
function inRange(v: unknown, min: number, max: number): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

export type ValidationResult = { ok: true; deck: Deck } | { ok: false; errors: string[] };

export function validateDeck(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['Deck is not an object.'] };
  if (input.schemaVersion !== 1) errors.push('schemaVersion must be 1.');
  if (!isNonEmptyString(input.id)) errors.push('Deck id must be a non-empty string.');
  if (typeof input.title !== 'string') errors.push('Deck title must be a string.');
  if (!THEMES.includes(input.theme as string)) errors.push('Deck theme must be dark or light.');
  if (!VOICES.includes(input.voice as string)) errors.push('Deck voice is invalid.');
  if (!Array.isArray(input.slides)) errors.push('Deck slides must be an array.');
  if (!isRecord(input.assets)) errors.push('Deck assets must be an object.');

  if (Array.isArray(input.slides)) {
    input.slides.forEach((slide, i) => {
      const at = `slides[${i}]`;
      if (!isRecord(slide)) return void errors.push(`${at} is not an object.`);
      if (!isNonEmptyString(slide.id)) errors.push(`${at}.id must be a non-empty string.`);
      if (!TEMPLATE_IDS.includes(slide.template as never)) errors.push(`${at}.template is invalid.`);
      if (slide.anchor !== undefined && !['top', 'middle', 'bottom'].includes(slide.anchor as string))
        errors.push(`${at}.anchor is invalid.`);
      if (slide.swapped !== undefined && typeof slide.swapped !== 'boolean')
        errors.push(`${at}.swapped must be a boolean.`);
      if (slide.sectionStyle !== undefined && !['inverted', 'accent'].includes(slide.sectionStyle as string))
        errors.push(`${at}.sectionStyle is invalid.`);
      if (slide.texts !== undefined) {
        if (!isRecord(slide.texts)) errors.push(`${at}.texts must be an object.`);
        else
          for (const [k, v] of Object.entries(slide.texts)) {
            if (!TEXT_FIELDS.includes(k)) errors.push(`${at}.texts.${k} is not a known field.`);
            if (typeof v !== 'string') errors.push(`${at}.texts.${k} must be a string.`);
          }
      }
      if (!Array.isArray(slide.images)) errors.push(`${at}.images must be an array.`);
      else
        slide.images.forEach((img, j) => {
          if (img === null) return;
          const iat = `${at}.images[${j}]`;
          if (!isRecord(img)) return void errors.push(`${iat} is not an object or null.`);
          if (!isNonEmptyString(img.assetId)) errors.push(`${iat}.assetId must be a non-empty string.`);
          if (img.fit !== 'cover' && img.fit !== 'contain') errors.push(`${iat}.fit is invalid.`);
          if (!inRange(img.zoom, 1, 8)) errors.push(`${iat}.zoom must be between 1 and 8.`);
          if (!inRange(img.focusX, 0, 1)) errors.push(`${iat}.focusX must be between 0 and 1.`);
          if (!inRange(img.focusY, 0, 1)) errors.push(`${iat}.focusY must be between 0 and 1.`);
          if (!['none', 'bw', 'duotone'].includes(img.filter as string)) errors.push(`${iat}.filter is invalid.`);
          if (img.caption !== undefined && typeof img.caption !== 'string') errors.push(`${iat}.caption must be a string.`);
          if (img.credit !== undefined && typeof img.credit !== 'string') errors.push(`${iat}.credit must be a string.`);
        });
    });
  }

  if (isRecord(input.assets)) {
    for (const [key, asset] of Object.entries(input.assets)) {
      const at = `assets.${key}`;
      if (!isRecord(asset)) errors.push(`${at} is not an object.`);
      else {
        if (asset.id !== key) errors.push(`${at}.id must match its key.`);
        if (!isNonEmptyString(asset.mime)) errors.push(`${at}.mime must be a non-empty string.`);
        if (!(typeof asset.width === 'number' && asset.width > 0)) errors.push(`${at}.width must be positive.`);
        if (!(typeof asset.height === 'number' && asset.height > 0)) errors.push(`${at}.height must be positive.`);
      }
    }
  }

  return errors.length ? { ok: false, errors } : { ok: true, deck: input as unknown as Deck };
}
