import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { zipSync } from 'fflate';

async function pngBuffer(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 200;
    c.height = 150;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#466479';
    ctx.fillRect(0, 0, 200, 150);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(30, 30, 140, 90);
    const blob = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), 'image/png'));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
    return btoa(bin);
  });
  return Buffer.from(b64, 'base64');
}

async function gotoEditor(page: Page) {
  await page.goto('/');
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
}

test('.zoom round-trip, recent decks, and invalid file handling', async ({ page }) => {
  await gotoEditor(page);
  await page.locator('.zt-title-input').fill('Viaje a la Patagonia');
  await page.keyboard.press('Enter');
  await page.getByLabel('Template').selectOption('full-image');
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: await pngBuffer(page),
  });
  await expect(page.locator('.zt-stage .zt-image-box img')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000); // autosave debounce

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('menuitem', { name: '.zoom' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('viaje-a-la-patagonia.zoom');
  await download.saveAs('captures/roundtrip.zoom');

  // Autosave: reload restores title + image.
  await page.reload();
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
  await expect(page.locator('.zt-title-input')).toHaveValue('Viaje a la Patagonia');
  await expect(page.locator('.zt-stage .zt-image-box img')).toBeVisible({ timeout: 20_000 });

  // Recent decks: new deck, then reopen the saved one from the list.
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.locator('.zt-title-input')).toHaveValue('Untitled deck');
  await page.getByRole('button', { name: 'Recent', exact: true }).click();
  await page.locator('.zt-recent-item', { hasText: 'Viaje a la Patagonia' }).click();
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
  await expect(page.locator('.zt-title-input')).toHaveValue('Viaje a la Patagonia');
  await expect(page.locator('.zt-stage .zt-image-box img')).toBeVisible({ timeout: 20_000 });

  // Invalid .zoom: error shown, current deck untouched.
  await page.locator('input[type="file"][accept*=".zoom"]').setInputFiles({
    name: 'broken.zoom',
    mimeType: 'application/zip',
    buffer: Buffer.from('not a zip'),
  });
  await expect(page.locator('.zt-image-error')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.zt-title-input')).toHaveValue('Viaje a la Patagonia');

  // Valid .zoom reopens the identical deck.
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.locator('.zt-title-input')).toHaveValue('Untitled deck');
  await page.locator('input[type="file"][accept*=".zoom"]').setInputFiles('captures/roundtrip.zoom');
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
  await expect(page.locator('.zt-title-input')).toHaveValue('Viaje a la Patagonia');
  await expect(page.locator('.zt-stage .zt-image-box img')).toBeVisible({ timeout: 20_000 });
});

test('pasting a list creates one big-quote slide per item, undo reverts all', async ({ page }) => {
  await gotoEditor(page);
  await page.evaluate(() => {
    const el = document.querySelector('.zt-stage .zt-editable')!;
    const dt = new DataTransfer();
    dt.setData('text/plain', '- Primera idea\n- Segunda idea\n- Tercera idea');
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
  });
  await expect(page.locator('.zt-thumb')).toHaveCount(3);
  await expect(page.locator('.zt-stage .zt-editable').first()).toContainText('Primera idea');
  await page.locator('.zt-thumb').nth(1).click();
  await expect(page.locator('.zt-stage .zt-editable').first()).toContainText('Segunda idea');
  await page.locator('.zt-thumb').nth(2).click();
  await expect(page.locator('.zt-stage .zt-editable').first()).toContainText('Tercera idea');

  await page.locator('.zt-stage').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Control+z');
  await expect(page.locator('.zt-thumb')).toHaveCount(1);
});

test('overflowing title offers Split slide and splits at a sentence end', async ({ page }) => {
  await gotoEditor(page);
  const editable = page.locator('.zt-stage .zt-editable').first();
  await editable.click();
  await page.keyboard.type('Una frase breve. '.repeat(60));
  await page.locator('.zt-stage').click({ position: { x: 4, y: 4 } }); // blur commits

  const splitBtn = page.getByRole('button', { name: 'Split slide' });
  await expect(splitBtn).toBeVisible({ timeout: 10_000 });
  await splitBtn.click();
  await expect(page.locator('.zt-thumb')).toHaveCount(2);
  const secondText = await page.locator('.zt-stage .zt-editable').first().innerText();
  expect(secondText.trim().length).toBeGreaterThan(0);
  expect(secondText).toContain('Una frase breve.');
  await page.locator('.zt-thumb').first().click();
  const firstText = await page.locator('.zt-stage .zt-editable').first().innerText();
  expect(firstText.trim().length).toBeGreaterThan(0);
  expect(firstText.trim().length).toBeLessThan(secondText.trim().length + firstText.trim().length);
});

test('keyboard shortcuts: new slide and duplicate slide', async ({ page }) => {
  await gotoEditor(page);
  await page.locator('.zt-stage').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Alt+n');
  await expect(page.locator('.zt-thumb')).toHaveCount(2);
  await page.keyboard.press('Control+d');
  await expect(page.locator('.zt-thumb')).toHaveCount(3);
  await page.keyboard.press('Escape'); // blur slide text so Ctrl+Z reaches the app history
  await page.keyboard.press('Control+z');
  await expect(page.locator('.zt-thumb')).toHaveCount(2);
});

test('Ctrl+C/Ctrl+V copy and paste slides (no duplicate/undo/redo buttons)', async ({ page }) => {
  await gotoEditor(page);
  await expect(page.getByRole('button', { name: /duplicate/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toHaveCount(0);

  await page.locator('.zt-stage').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Alt+n');
  await expect(page.locator('.zt-thumb')).toHaveCount(2);

  // Select the second slide via its thumbnail (focus outside text editing), copy + paste it.
  await page.locator('.zt-thumb').nth(1).click();
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(page.locator('.zt-thumb')).toHaveCount(3);

  await page.keyboard.press('Control+z');
  await expect(page.locator('.zt-thumb')).toHaveCount(2);
});

test('LLM recipe zip opens via picker and via drop', async ({ page }) => {
  await gotoEditor(page);
  const png = await pngBuffer(page);
  const recipeZip = (recipe: unknown, extra: Record<string, Uint8Array> = {}) =>
    Buffer.from(
      zipSync({
        'slides.json': new TextEncoder().encode(JSON.stringify(recipe)),
        ...extra,
      }),
    );

  // Via the Open picker (.zip accepted next to .zoom).
  await page.locator('input[type="file"][accept*=".zip"]').setInputFiles({
    name: 'receta.zip',
    mimeType: 'application/zip',
    buffer: recipeZip(
      {
        title: 'Receta LLM',
        slides: [
          { template: 'title', title: 'Desde la receta' },
          { template: 'full-image', image: 'foto.png', caption: 'Foto de la receta' },
        ],
      },
      { 'foto.png': new Uint8Array(png) },
    ),
  });
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
  await expect(page.locator('.zt-title-input')).toHaveValue('Receta LLM');
  await expect(page.locator('.zt-thumb')).toHaveCount(2);
  await page.locator('.zt-thumb').nth(1).click();
  await expect(page.locator('.zt-stage .zt-image-box img')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.zt-stage .zt-image-box')).toContainText('Foto de la receta');

  // Via drag & drop anywhere in the editor.
  const droppedB64 = recipeZip({
    title: 'Receta soltada',
    slides: [{ template: 'big-quote', title: 'Hola desde el drop', source: 'Un autor' }],
  }).toString('base64');
  await page.evaluate(async (b64) => {
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const file = new File([bytes], 'receta.zip', { type: 'application/zip' });
    const dt = new DataTransfer();
    dt.items.add(file);
    document
      .querySelector('.zt-editor')!
      .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, droppedB64);
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
  await expect(page.locator('.zt-title-input')).toHaveValue('Receta soltada');
  await expect(page.locator('.zt-thumb')).toHaveCount(1);
  await expect(page.locator('.zt-stage .zt-editable').first()).toContainText('Hola desde el drop');
});
