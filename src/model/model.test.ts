import { describe, expect, it } from 'vitest';
import { createDeck, createSlide, withTemplate } from './factory';
import { migrateDeck } from './migrations';
import { validateDeck } from './validate';
import type { ImageSlot } from './types';

const slot: ImageSlot = {
  assetId: 'a1',
  fit: 'contain',
  zoom: 2,
  focusX: 0.25,
  focusY: 0.75,
  filter: 'duotone',
  caption: 'Hola',
};

describe('factory', () => {
  it('creates the documented default deck', () => {
    const deck = createDeck();
    expect(deck).toMatchObject({ schemaVersion: 1, theme: 'dark', voice: 'syne' });
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0]!.template).toBe('title');
  });

  it('pads image slots to the template count', () => {
    expect(createSlide('image-pair-vertical').images).toEqual([null, null]);
    expect(createSlide('big-quote').images).toEqual([]);
  });
});

describe('withTemplate preserves content (plan §9)', () => {
  it('keeps all texts and images even when they do not fit the new template', () => {
    const slide = createSlide('image-pair-horizontal');
    slide.images = [slot, slot];
    slide.texts = { title: 'T', body: 'B' };
    const narrowed = withTemplate(slide, 'full-image');
    expect(narrowed.images).toEqual([slot, slot]); // second slot kept in the model, not rendered
    expect(narrowed.texts).toEqual({ title: 'T', body: 'B' });
    const back = withTemplate(narrowed, 'image-pair-horizontal');
    expect(back.images).toEqual([slot, slot]);
  });

  it('drops template-only options that no longer apply', () => {
    const slide = { ...createSlide('title'), anchor: 'bottom' as const };
    expect(withTemplate(slide, 'big-quote').anchor).toBeUndefined();
    expect(withTemplate(slide, 'title').anchor).toBe('bottom');
  });
});

describe('validateDeck', () => {
  it('accepts a factory deck', () => {
    expect(validateDeck(createDeck()).ok).toBe(true);
  });

  it('rejects bad schema, zoom out of range and asset id mismatch', () => {
    const deck = createDeck();
    deck.slides[0] = {
      ...createSlide('full-image'),
      images: [{ ...slot, zoom: 99 }],
    };
    deck.assets = { a1: { id: 'other', mime: 'image/png', width: 10, height: 10 } };
    const schema = validateDeck({ ...deck, schemaVersion: 2 });
    expect(schema.ok).toBe(false);
    const res = validateDeck(deck);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.join(' ')).toContain('zoom');
      expect(res.errors.join(' ')).toContain('match its key');
    }
  });
});

describe('migrateDeck', () => {
  it('passes v1 through and rejects future versions', () => {
    const deck = createDeck();
    expect(migrateDeck(deck)).toBe(deck);
  });

  it('migrates legacy Spanish template IDs to English', () => {
    const deck = createDeck();
    deck.slides[0] = { ...deck.slides[0]!, template: 'titulo' as never };
    deck.slides.push({ ...createSlide('big-quote'), template: 'frase' as never });
    const migrated = migrateDeck(deck) as typeof deck;
    expect(migrated.slides.map((s) => s.template)).toEqual(['title', 'big-quote']);
    expect(validateDeck(migrated).ok).toBe(true);
    expect(() => migrateDeck({ schemaVersion: 99 })).toThrow(/Unsupported/);
    expect(() => migrateDeck({})).toThrow(/schemaVersion/);
    expect(() => migrateDeck(null)).toThrow(/not an object/);
  });
});
