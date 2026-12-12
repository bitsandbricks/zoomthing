import type { Voice } from '../model/types';

export interface VoiceDef {
  displayFamily: string;
  displayWeight: number;
  textFamily: string;
  textWeight: number;
  displayLineHeight: number;
}

export const VOICES: Record<Voice, VoiceDef> = {
  syne: {
    displayFamily: "'Syne', sans-serif",
    displayWeight: 800,
    textFamily: "'Manrope', sans-serif",
    textWeight: 400,
    displayLineHeight: 1.05,
  },
  instrument: {
    displayFamily: "'Instrument Serif', Georgia, serif",
    displayWeight: 400,
    textFamily: "'Manrope', sans-serif",
    textWeight: 400,
    displayLineHeight: 1.12,
  },
  grotesk: {
    displayFamily: "'Space Grotesk', sans-serif",
    displayWeight: 700,
    textFamily: "'Newsreader', Georgia, serif",
    textWeight: 400,
    displayLineHeight: 1.05,
  },
};

export const MONO_FAMILY = "'JetBrains Mono', ui-monospace, monospace";
export const MONO_WEIGHT = 400;

export function fontString(sizePx: number, family: string, weight: number): string {
  return `${weight} ${sizePx}px ${family}`;
}
