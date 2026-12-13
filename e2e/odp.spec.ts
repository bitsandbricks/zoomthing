import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function canvasPng(page: Page, paint: string): Promise<Buffer> {
  const b64 = await page.evaluate(async (src) => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 240;
    const ctx = c.getContext('2d')!;
    // eslint-disable-next-line no-new-func
    new Function('ctx', src)(ctx);
    const blob = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), 'image/png'));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
    return btoa(bin);
  }, paint);
  return Buffer.from(b64, 'base64');
}

const stageBox = (page: Page) => page.locator('.zt-stage .zt-image-box[data-image-slot="0"]');

async function addImage(page: Page, buffer: Buffer, name: string) {
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles({
    name,
    mimeType: 'image/png',
    buffer,
  });
  await expect(stageBox(page).locator('img')).toBeVisible({ timeout: 30_000 });
}

test('ODP export of the current deck (text, image+caption, fit chart, code)', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });

  // Slide 1: title with accents.
  const title = page.locator('.zt-stage .zt-editable').first();
  await title.click();
  await page.keyboard.type('Título con tildes y eñes');
  await page.keyboard.press('Escape');

  // Slide 2: full image with caption.
  await page.keyboard.press('Alt+n');
  await page.getByLabel('Template').selectOption('full-image');
  await addImage(
    page,
    await canvasPng(
      page,
      "ctx.fillStyle='#466479';ctx.fillRect(0,0,320,240);ctx.fillStyle='#ffffff';ctx.fillRect(40,40,240,160);",
    ),
    'foto.png',
  );
  const box = stageBox(page);
  await box.hover();
  await page.getByRole('button', { name: 'Caption' }).click();
  await page.locator('.zt-image-captionpanel input').first().fill('Foto de prueba');
  await page.locator('.zt-image-captionpanel button[type="submit"]').click();

  // Slide 3: transparent chart in Fit mode.
  await page.keyboard.press('Alt+n');
  await page.getByLabel('Template').selectOption('image-text-vertical');
  await addImage(
    page,
    await canvasPng(
      page,
      "ctx.fillStyle='#466479';ctx.fillRect(20,120,60,100);ctx.fillStyle='#223746';ctx.fillRect(120,60,60,160);ctx.fillStyle='#5e849d';ctx.fillRect(220,90,60,130);",
    ),
    'chart.png',
  );
  await stageBox(page).hover();
  await page.getByRole('button', { name: 'Fit' }).click();
  await expect(page.getByRole('button', { name: 'Fit' })).toHaveAttribute('aria-pressed', 'true');

  // Slide 4: code with a tab-indented line.
  await page.keyboard.press('Alt+n');
  await page.getByLabel('Template').selectOption('code');
  const codeTitle = page.locator('.zt-stage .zt-editable').first();
  await codeTitle.click();
  await page.keyboard.type('Ejemplo');
  await page.keyboard.press('Escape');
  const codeBody = page.locator('.zt-stage .zt-editable').nth(1);
  await codeBody.click();
  await page.keyboard.type('const x = 1;\n\treturn x;');
  await page.keyboard.press('Escape');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('menuitem', { name: 'ODP', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.odp$/);
  mkdirSync('captures', { recursive: true });
  await download.saveAs('captures/m6-test.odp');

  const files = (() => {
    const bytes = readFileSync('captures/m6-test.odp');
    expect(bytes.length).toBeLessThanOrEqual(100_000_000);
    return bytes;
  })();
  expect(files.subarray(0, 2).toString()).toBe('PK');

  const { unzipSync } = await import('fflate');
  const entries = unzipSync(files);
  const names = Object.keys(entries);
  expect(names[0]).toBe('mimetype');
  expect(names.filter((n) => n.startsWith('Pictures/')).length).toBeGreaterThanOrEqual(2);

  const content = new TextDecoder().decode(entries['content.xml']!);
  expect(content).toContain('Título');
  expect(content).toContain('con tildes');
  expect(content).toContain('y eñes');
  expect(content).toContain('Foto de prueba'); // caption exported as editable text
  expect(content).toContain('return x;');
  expect(content).toContain('<text:tab/>'); // code indentation preserved
  expect(content).toContain('style:family="paragraph"');
});
