import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';

test('editor loads and M0 spike ODP downloads with expected structure', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.zt-brand')).toContainText('ZOOMthing');
  await expect(page.locator('[data-slide-ready="true"]').first()).toBeAttached();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export test ODP' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('zoomthing-m0-spike.odp');

  mkdirSync('captures', { recursive: true });
  const path = 'captures/m0-spike.odp';
  await download.saveAs(path);

  const bytes = readFileSync(path);
  const files = unzipSync(bytes);
  const names = Object.keys(files);
  expect(names[0]).toBe('mimetype');
  expect(new TextDecoder().decode(files['mimetype'])).toBe(
    'application/vnd.oasis.opendocument.presentation',
  );
  const content = new TextDecoder().decode(files['content.xml']!);
  for (const family of ['Syne', 'Instrument Serif', 'Space Grotesk']) {
    expect(content).toContain(family);
  }
  // Regression (Google Slides dropped all fonts): text styles applied to <text:p>
  // must be paragraph styles, and multi-word families must be quoted.
  expect(content).toContain('style:family="paragraph"');
  expect(content).not.toContain('style:family="text"');
  expect(content).toContain(`fo:font-family="'Instrument Serif'"`);
  expect(content).toContain(`fo:font-family="'Space Grotesk'"`);
  expect(content).toContain('fo:font-weight="800"'); // Syne ExtraBold must not degrade silently
  // Regression (dark slides imported white): the page background is a direct
  // <draw:rect> shape, not a rect wrapped in <draw:frame>.
  expect(content).toContain('<draw:rect draw:style-name="BG');
  expect(content).not.toContain('<draw:frame draw:style-name="BG');
  expect(names.some((n) => n.startsWith('Pictures/'))).toBe(true);
});
