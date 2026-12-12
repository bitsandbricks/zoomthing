import { SMALL_LINE_HEIGHT, SMALL_TEXT_PX, LABEL_PX } from '../design/tokens';
import { templateDef } from '../design/templates';
import type { TextSlotDef } from '../design/templates';
import { MONO_FAMILY, MONO_WEIGHT, VOICES } from '../design/voices';
import { fitCode, fitText, layoutFixedText } from './autofit';
import type { Deck, Slide, TextField } from '../model/types';

export interface SlideSplit {
  field: TextField;
  first: string;
  rest: string;
}

type FitsPrefix = (prefix: string) => boolean;

/** Candidate cut points (prefix end indexes), best-effort order: sentence → line → word → middle. */
function candidateCuts(text: string): number[] {
  const cuts: number[] = [];
  const sentence = /[.!?…]+["»”)]?(?=\s|$)/g;
  let m: RegExpExecArray | null;
  while ((m = sentence.exec(text)) !== null) cuts.push(m.index + m[0].length);
  const byKind = (predicate: (i: number) => boolean) => {
    const found: number[] = [];
    for (let i = text.length - 1; i > 0; i--) if (predicate(i)) found.push(i);
    return found;
  };
  return [
    ...cuts.sort((a, b) => b - a),
    ...byKind((i) => text[i] === '\n'),
    ...byKind((i) => text[i] === ' ' || text[i] === '\t'),
    ...(cuts.length ? [] : [Math.floor(text.length / 2)]),
  ];
}

/** Largest prefix that fits, cut at the latest sentence/line/word boundary that works. */
export function splitTextValue(text: string, fits: FitsPrefix): { first: string; rest: string } | null {
  for (const cut of candidateCuts(text)) {
    const first = text.slice(0, cut).trim();
    const rest = text.slice(cut).trim();
    if (!first || !rest) continue;
    if (fits(first)) return { first, rest };
  }
  return null;
}

function slotOverflow(slot: TextSlotDef, text: string, fitHeight: number, deck: Deck): FitsPrefix | null {
  const voice = VOICES[deck.voice];
  const make = (value: string) => {
    switch (slot.kind) {
      case 'display':
      case 'codeTitle':
        return fitText({
          text: value,
          width: slot.box.w,
          height: fitHeight,
          minSize: slot.min ?? 24,
          maxSize: slot.max ?? 96,
          family: voice.displayFamily,
          weight: voice.displayWeight,
          lineHeight: voice.displayLineHeight,
        }).overflow;
      case 'small':
        return layoutFixedText({
          text: value,
          width: slot.box.w,
          height: slot.box.h,
          size: SMALL_TEXT_PX,
          family: voice.textFamily,
          weight: voice.textWeight,
          lineHeight: SMALL_LINE_HEIGHT,
        }).overflow;
      case 'label':
        return layoutFixedText({
          text: value,
          width: slot.box.w,
          height: slot.box.h,
          size: LABEL_PX,
          family: MONO_FAMILY,
          weight: MONO_WEIGHT,
          lineHeight: 1.3,
        }).overflow;
      case 'code':
        return fitCode({ text: value, width: slot.box.w, height: slot.box.h, family: MONO_FAMILY, weight: MONO_WEIGHT })
          .overflow;
    }
  };
  return make(text) ? (prefix) => !make(prefix) : null;
}

/**
 * Find how to split an overflowing slide (plan §7): the first overflowing text field,
 * cut at a sentence/line end so the first part fits its box.
 */
export function findSlideSplit(deck: Deck, slide: Slide): SlideSplit | null {
  const geom = templateDef(slide.template).boxesForSlide(slide);
  const isStacked =
    slide.template === 'titulo' ||
    slide.template === 'seccion' ||
    slide.template.startsWith('imagen-texto');

  for (const slot of geom.texts) {
    const text = slide.texts[slot.field] ?? '';
    if (!text.trim()) continue;
    let fitHeight = slot.box.h;
    if (isStacked && slot.field === 'title') {
      const bodyText = slide.texts.body ?? '';
      if (bodyText) {
        const voice = VOICES[deck.voice];
        const bodyLines = layoutFixedText({
          text: bodyText,
          width: slot.box.w,
          height: slot.box.h,
          size: SMALL_TEXT_PX,
          family: voice.textFamily,
          weight: voice.textWeight,
          lineHeight: SMALL_LINE_HEIGHT,
        }).lines.length;
        fitHeight = Math.max(48, slot.box.h - (bodyLines * SMALL_TEXT_PX * SMALL_LINE_HEIGHT + 40));
      }
    }
    const fits = slotOverflow(slot, text, fitHeight, deck);
    if (!fits) continue;
    const parts = splitTextValue(text, fits);
    if (parts) return { field: slot.field, ...parts };
  }
  return null;
}
