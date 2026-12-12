import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function pngBuffer(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 240;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#466479';
    ctx.fillRect(0, 0, 320, 240);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(40, 40, 240, 160);
    const blob = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), 'image/png'));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
    return btoa(bin);
  });
  return Buffer.from(b64, 'base64');
}

test('PDF: print view has one page per slide, selectable text and baked images', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });

  // Slide 1: titulo with Spanish text.
  const title = page.locator('.zt-stage .zt-editable').first();
  await title.click();
  await page.keyboard.type('Título con tildes y eñes');
  await page.keyboard.press('Escape');

  // Slide 2: full image.
  await page.keyboard.press('Alt+n');
  await page.getByLabel('Template').selectOption('imagen-full');
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: await pngBuffer(page),
  });
  await expect(page.locator('.zt-stage .zt-image-box img')).toBeVisible({ timeout: 30_000 });

  // Slide 3: code with indentation.
  await page.keyboard.press('Alt+n');
  await page.getByLabel('Template').selectOption('codigo');
  const codeTitle = page.locator('.zt-stage .zt-editable').first();
  await codeTitle.click();
  await page.keyboard.type('Ejemplo');
  await page.keyboard.press('Escape');
  const codeBody = page.locator('.zt-stage .zt-editable').nth(1);
  await codeBody.click();
  await page.keyboard.type('const x = 1;\n\treturn x;');
  await page.keyboard.press('Escape');

  // Stub window.print so the prepared print view stays mounted for assertions.
  await page.evaluate(() => {
    (window as unknown as { __printed: boolean }).__printed = false;
    window.print = () => {
      (window as unknown as { __printed: boolean }).__printed = true;
    };
  });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('menuitem', { name: 'PDF', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __printed: boolean }).__printed))
    .toBe(true);

  const pages = page.locator('.zt-print-page');
  await expect(pages).toHaveCount(3);
  // Text stays real (selectable) DOM text in the print view.
  await expect(pages.nth(0)).toContainText('Título con tildes y eñes');
  await expect(pages.nth(2)).toContainText('return x;');
  // Images are pre-baked pictures in the print view.
  await expect(pages.nth(1).locator('img[data-baked], img')).toHaveCount(1);
  await expect(pages.nth(1).locator('[data-baked="true"]')).toHaveCount(1);

  // Real PDF output via Chromium print rendering.
  await page.pdf({ path: 'captures/m5-test.pdf', preferCSSPageSize: true, printBackground: true });
  const pdf = readFileSync('captures/m5-test.pdf');
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  expect(pdf.length).toBeGreaterThan(10_000);
});
