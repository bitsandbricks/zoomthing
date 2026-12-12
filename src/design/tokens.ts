import type { Theme } from '../model/types';

export const CANVAS_W = 1920;
export const CANVAS_H = 1080;
export const IMAGE_MARGIN = 24;
export const GUTTER = 24;
export const TEXT_MARGIN = 96;
export const IMAGE_RADIUS = 32;

export const SMALL_TEXT_PX = 36;
export const LABEL_PX = 24;
export const SMALL_LINE_HEIGHT = 1.25;
export const CODE_LINE_HEIGHT = 1.4;

export const PX_TO_CM = 28 / 1920;
export const PX_TO_PT = 0.4134;

export interface ThemeColors {
  bg: string;
  fg: string;
  accent: string;
}

export const THEMES: Record<Theme, ThemeColors> = {
  dark: { bg: '#000000', fg: '#FFFFFF', accent: '#5E849D' },
  light: { bg: '#FFFFFF', fg: '#000000', accent: '#466479' },
};

export function themeColors(theme: Theme): ThemeColors {
  return THEMES[theme];
}

/** Effective colors for a slide: `seccion` can invert the deck theme or use the accent as full background. */
export function sectionColors(theme: Theme, style: 'inverted' | 'accent'): ThemeColors {
  const base = THEMES[theme];
  if (style === 'accent') return { bg: base.accent, fg: '#FFFFFF', accent: base.accent };
  const inverted: Theme = theme === 'dark' ? 'light' : 'dark';
  return THEMES[inverted];
}
