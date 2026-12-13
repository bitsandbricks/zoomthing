import { mkdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const TEMPLATES = [
  'title',
  'full-image',
  'image-pair-horizontal',
  'image-pair-vertical',
  'image-text-horizontal',
  'image-text-vertical',
  'big-quote',
  'big-number',
  'code',
  'section',
] as const;
const THEMES = ['dark', 'light'] as const;
const VOICES = ['syne', 'instrument', 'grotesk'] as const;

mkdirSync('captures/m1', { recursive: true });

test.describe('M1 template captures', () => {
  for (const theme of THEMES) {
    for (const voice of VOICES) {
      for (const template of TEMPLATES) {
        test(`${template} / ${theme} / ${voice}`, async ({ page }) => {
          await page.setViewportSize({ width: 1280, height: 720 });
          await page.goto(
            `/?fixture=templates&theme=${theme}&voice=${voice}&slide=${template}`,
          );
          await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
          const overflow = await page.locator('[data-overflow="true"]').count();
          expect(overflow, `${template}/${theme}/${voice} must not overflow`).toBe(0);
          await page.screenshot({ path: `captures/m1/${template}-${theme}-${voice}.png` });
        });
      }
    }
  }
});
