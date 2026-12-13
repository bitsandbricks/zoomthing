import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';

test('editor loads and the current deck exports to ODP with expected structure', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.zt-brand')).toContainText('ZOOMthing');
  await expect(page.locator('[data-slide-ready="true"]').first()).toBeAttached();
  // Without VITE_GOOGLE_CLIENT_ID there is no Drive entry anywhere.
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Google Drive' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const editable = page.locator('.zt-stage .zt-editable').first();
  await editable.click();
  await page.keyboard.type('Smoke title');
  await page.keyboard.press('Escape'); // blur commits the text to the model

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('menuitem', { name: 'ODP', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('untitled-deck.odp');

  mkdirSync('captures', { recursive: true });
  const path = 'captures/current-deck.odp';
  await download.saveAs(path);

  const bytes = readFileSync(path);
  const files = unzipSync(bytes);
  const names = Object.keys(files);
  expect(names[0]).toBe('mimetype');
  expect(new TextDecoder().decode(files['mimetype']!)).toBe(
    'application/vnd.oasis.opendocument.presentation',
  );
  const content = new TextDecoder().decode(files['content.xml']!);
  expect(content).toContain('Smoke'); // wrapped onto its own exported line
  expect(content).toContain('title');
  expect(content).toContain('Syne');
  // Regression guards from M0: paragraph text styles and quoted multi-word families.
  expect(content).toContain('style:family="paragraph"');
  expect(content).not.toContain('style:family="text"');
  expect(content).toContain('fo:font-weight="800"'); // Syne ExtraBold must not degrade silently
  // Dark page background is a direct draw:rect shape.
  expect(content).toContain('<draw:rect draw:style-name="BG');
  const styles = new TextDecoder().decode(files['styles.xml']!);
  expect(styles).toContain('<office:automatic-styles><style:page-layout'); // ODF schema placement
  const manifest = new TextDecoder().decode(files['META-INF/manifest.xml']!);
  expect(manifest).toContain('<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.presentation"/>');
  expect(manifest).toContain('content.xml');
});
