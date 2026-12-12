import { create } from 'zustand';
import { createDeck, createSlide, newId, withTemplate } from '../model/factory';
import type { Asset, Deck, ImageSlot, Slide, TemplateId, TextField, Theme, Voice } from '../model/types';

export interface ImageAssignment {
  slotIndex: number;
  asset: Asset;
  url: string;
}

export function defaultImageSlot(assetId: string): ImageSlot {
  return { assetId, fit: 'cover', zoom: 1, focusX: 0.5, focusY: 0.5, filter: 'none' };
}
import { getAssetBlob, listDecks } from '../storage/db';
import { assetUrlsRecord, registerAssetBlob } from '../storage/assetRegistry';
import { migrateDeck } from '../model/migrations';
import { validateDeck } from '../model/validate';
import { findSlideSplit } from '../layout/splitSlide';

const HISTORY_LIMIT = 100;

interface EditorState {
  deck: Deck;
  selectedSlideId: string;
  assetUrls: Record<string, string>;
  past: Deck[];
  future: Deck[];
  ready: boolean;
  init: () => Promise<void>;
  newDeck: () => void;
  selectSlide: (id: string) => void;
  setDeckTitle: (title: string) => void;
  setTheme: (theme: Theme) => void;
  setVoice: (voice: Voice) => void;
  updateSlideText: (slideId: string, field: TextField, value: string) => void;
  changeTemplate: (slideId: string, template: TemplateId) => void;
  setAnchor: (slideId: string, anchor: Slide['anchor']) => void;
  setSwapped: (slideId: string, swapped: boolean) => void;
  setSectionStyle: (slideId: string, style: Slide['sectionStyle']) => void;
  updateImageSlot: (slideId: string, index: number, patch: Partial<ImageSlot>) => void;
  assignImages: (slideId: string, assignments: ImageAssignment[]) => void;
  loadDeck: (deck: Deck, assetUrls: Record<string, string>) => void;
  insertSlidesAfter: (afterId: string, slides: Slide[]) => void;
  replaceSlideWithSlides: (slideId: string, slides: Slide[]) => void;
  splitSlide: (slideId: string) => boolean;
  addSlide: () => void;
  duplicateSlide: (slideId: string) => void;
  deleteSlide: (slideId: string) => void;
  moveSlide: (from: number, to: number) => void;
  undo: () => void;
  redo: () => void;
}

function replaceSlide(deck: Deck, slideId: string, next: Slide): Deck {
  return { ...deck, slides: deck.slides.map((s) => (s.id === slideId ? next : s)) };
}

export const useEditorStore = create<EditorState>()((set, get) => {
  const commit = (next: Deck) => {
    const { deck, selectedSlideId } = get();
    const selected = next.slides.some((s) => s.id === selectedSlideId)
      ? selectedSlideId
      : (next.slides[0]?.id ?? '');
    set({
      deck: next,
      selectedSlideId: selected,
      past: [...get().past.slice(-(HISTORY_LIMIT - 1)), deck],
      future: [],
    });
  };

  const patchSlide = (slideId: string, patch: (s: Slide) => Slide) => {
    const { deck } = get();
    const slide = deck.slides.find((s) => s.id === slideId);
    if (!slide) return;
    commit(replaceSlide(deck, slideId, patch(slide)));
  };

  return {
    deck: createDeck(),
    selectedSlideId: '',
    assetUrls: {},
    past: [],
    future: [],
    ready: false,

    init: async () => {
      try {
        const stored = await listDecks();
        const first = stored[0];
        if (first) {
          const migrated = migrateDeck(first.deck);
          const validated = validateDeck(migrated);
          if (!validated.ok) throw new Error(`Stored deck is invalid: ${validated.errors.join('; ')}`);
          const deck = validated.deck;
          for (const assetId of Object.keys(deck.assets)) {
            const blob = await getAssetBlob(assetId);
            if (blob) registerAssetBlob(assetId, blob);
          }
          set({
            deck,
            selectedSlideId: deck.slides[0]?.id ?? '',
            assetUrls: assetUrlsRecord(Object.keys(deck.assets)),
            past: [],
            future: [],
            ready: true,
          });
          return;
        }
      } catch {
        // IndexedDB unavailable: fall through to an in-memory deck.
      }
      const deck = createDeck();
      set({ deck, selectedSlideId: deck.slides[0]!.id, assetUrls: {}, past: [], future: [], ready: true });
    },

    newDeck: () => {
      const deck = createDeck();
      set({ deck, selectedSlideId: deck.slides[0]!.id, assetUrls: {}, past: [], future: [] });
    },

    selectSlide: (id) => set({ selectedSlideId: id }),

    setDeckTitle: (title) => commit({ ...get().deck, title }),
    setTheme: (theme) => commit({ ...get().deck, theme }),
    setVoice: (voice) => commit({ ...get().deck, voice }),

    updateSlideText: (slideId, field, value) =>
      patchSlide(slideId, (s) => ({ ...s, texts: { ...s.texts, [field]: value } })),

    changeTemplate: (slideId, template) => patchSlide(slideId, (s) => withTemplate(s, template)),
    setAnchor: (slideId, anchor) => patchSlide(slideId, (s) => ({ ...s, anchor })),
    setSwapped: (slideId, swapped) => patchSlide(slideId, (s) => ({ ...s, swapped })),
    setSectionStyle: (slideId, style) => patchSlide(slideId, (s) => ({ ...s, sectionStyle: style })),

    updateImageSlot: (slideId, index, patch) =>
      patchSlide(slideId, (s) => {
        const existing = s.images[index];
        if (!existing) return s;
        const images = [...s.images];
        images[index] = { ...existing, ...patch };
        return { ...s, images };
      }),

    assignImages: (slideId, assignments) => {
      if (!assignments.length) return;
      const { deck, assetUrls } = get();
      const slide = deck.slides.find((s) => s.id === slideId);
      if (!slide) return;
      const images = [...slide.images];
      const assets = { ...deck.assets };
      const urls = { ...assetUrls };
      for (const a of assignments) {
        assets[a.asset.id] = a.asset;
        urls[a.asset.id] = a.url;
        const existing = images[a.slotIndex];
        images[a.slotIndex] = existing
          ? { ...existing, assetId: a.asset.id }
          : defaultImageSlot(a.asset.id);
      }
      commit({
        ...deck,
        assets,
        slides: deck.slides.map((s) => (s.id === slideId ? { ...s, images } : s)),
      });
      set({ assetUrls: urls });
    },

    loadDeck: (deck, assetUrls) => {
      set({
        deck,
        selectedSlideId: deck.slides[0]?.id ?? '',
        assetUrls,
        past: [],
        future: [],
      });
    },

    insertSlidesAfter: (afterId, slides) => {
      if (!slides.length) return;
      const { deck } = get();
      const at = deck.slides.findIndex((s) => s.id === afterId);
      const next = [...deck.slides];
      next.splice(at >= 0 ? at + 1 : next.length, 0, ...slides);
      commit({ ...deck, slides: next });
      set({ selectedSlideId: slides[0]!.id });
    },

    replaceSlideWithSlides: (slideId, slides) => {
      if (!slides.length) return;
      const { deck } = get();
      const at = deck.slides.findIndex((s) => s.id === slideId);
      if (at < 0) return;
      const first = { ...slides[0]!, id: slideId };
      const next = [...deck.slides];
      next[at] = first;
      next.splice(at + 1, 0, ...slides.slice(1));
      commit({ ...deck, slides: next });
      set({ selectedSlideId: slideId });
    },

    splitSlide: (slideId) => {
      const { deck } = get();
      const slide = deck.slides.find((s) => s.id === slideId);
      if (!slide) return false;
      const split = findSlideSplit(deck, slide);
      if (!split) return false;
      const first: Slide = { ...slide, texts: { ...slide.texts, [split.field]: split.first } };
      const second: Slide = {
        ...structuredClone(slide),
        id: newId(),
        texts: { [split.field]: split.rest },
      };
      const at = deck.slides.findIndex((s) => s.id === slideId);
      const slides = [...deck.slides];
      slides[at] = first;
      slides.splice(at + 1, 0, second);
      commit({ ...deck, slides });
      set({ selectedSlideId: second.id });
      return true;
    },

    addSlide: () => {
      const { deck, selectedSlideId } = get();
      const slide = createSlide('titulo');
      const at = deck.slides.findIndex((s) => s.id === selectedSlideId);
      const slides = [...deck.slides];
      slides.splice(at >= 0 ? at + 1 : slides.length, 0, slide);
      commit({ ...deck, slides });
      set({ selectedSlideId: slide.id });
    },

    duplicateSlide: (slideId) => {
      const { deck } = get();
      const at = deck.slides.findIndex((s) => s.id === slideId);
      if (at < 0) return;
      const copy: Slide = { ...structuredClone(deck.slides[at]!), id: newId() };
      const slides = [...deck.slides];
      slides.splice(at + 1, 0, copy);
      commit({ ...deck, slides });
      set({ selectedSlideId: copy.id });
    },

    deleteSlide: (slideId) => {
      const { deck, selectedSlideId } = get();
      const at = deck.slides.findIndex((s) => s.id === slideId);
      if (at < 0) return;
      let slides = deck.slides.filter((s) => s.id !== slideId);
      if (!slides.length) slides = [createSlide('titulo')];
      commit({ ...deck, slides });
      if (selectedSlideId === slideId) {
        set({ selectedSlideId: slides[Math.min(at, slides.length - 1)]!.id });
      }
    },

    moveSlide: (from, to) => {
      const { deck } = get();
      if (from === to || from < 0 || to < 0 || from >= deck.slides.length || to >= deck.slides.length) return;
      const slides = [...deck.slides];
      const [moved] = slides.splice(from, 1);
      slides.splice(to, 0, moved!);
      commit({ ...deck, slides });
    },

    undo: () => {
      const { deck, past, future, selectedSlideId } = get();
      const prev = past[past.length - 1];
      if (!prev) return;
      set({
        deck: prev,
        past: past.slice(0, -1),
        future: [deck, ...future],
        selectedSlideId: prev.slides.some((s) => s.id === selectedSlideId)
          ? selectedSlideId
          : (prev.slides[0]?.id ?? ''),
      });
    },

    redo: () => {
      const { deck, past, future, selectedSlideId } = get();
      const next = future[0];
      if (!next) return;
      set({
        deck: next,
        past: [...past, deck],
        future: future.slice(1),
        selectedSlideId: next.slides.some((s) => s.id === selectedSlideId)
          ? selectedSlideId
          : (next.slides[0]?.id ?? ''),
      });
    },
  };
});
