import { templateImageCounts } from './types';
import type { Asset, Deck, Slide, TemplateId, Theme, Voice } from './types';

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createSlide(template: TemplateId): Slide {
  return {
    id: newId(),
    template,
    images: Array.from({ length: templateImageCounts[template] }, () => null),
    texts: {},
  };
}

/**
 * Change template preserving all texts and images (plan §9): slots beyond the new
 * template's count are kept in the model (renderers only draw the template's boxes),
 * so they reappear when switching back.
 */
export function withTemplate(slide: Slide, template: TemplateId): Slide {
  const count = templateImageCounts[template];
  const images = [...slide.images];
  while (images.length < count) images.push(null);
  return {
    ...slide,
    template,
    images,
    anchor: template === 'titulo' ? slide.anchor : undefined,
    swapped: template.startsWith('imagen-texto') ? slide.swapped : undefined,
    sectionStyle: template === 'seccion' ? slide.sectionStyle : undefined,
  };
}

export function createDeck(opts?: { title?: string; theme?: Theme; voice?: Voice }): Deck {
  return {
    schemaVersion: 1,
    id: newId(),
    title: opts?.title ?? 'Untitled deck',
    theme: opts?.theme ?? 'dark',
    voice: opts?.voice ?? 'syne',
    slides: [createSlide('titulo')],
    assets: {},
  };
}

export function emptyAsset(id: string, mime: string, width: number, height: number): Asset {
  return { id, mime, width, height };
}
