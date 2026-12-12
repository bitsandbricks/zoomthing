import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Paints a noisy test image in the page and returns its bytes as base64. */
async function makeImage(page: Page, mime: 'image/jpeg' | 'image/png', base: string): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ([m, b]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      const ctx = canvas.getContext('2d')!;
      const img = ctx.createImageData(320, 240);
      let seed = Number(b);
      const rnd = () => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      for (let i = 0; i < img.data.length; i += 4) {
        img.data[i] = Math.floor(rnd() * 255);
        img.data[i + 1] = Math.floor(rnd() * 255);
        img.data[i + 2] = Math.floor(rnd() * 255);
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const blob = await new Promise<Blob>((res) => canvas.toBlob((x) => res(x!), m, m === 'image/jpeg' ? 1 : undefined));
      const buf = await blob.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return btoa(binary);
    },
    [mime, base] as const,
  );
  return Buffer.from(b64, 'base64');
}

async function storedAssets(page: Page) {
  return page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((resolve, reject) => {
      const req = indexedDB.open('zoomthing', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const getAll = (store: string) =>
      new Promise<unknown[]>((resolve, reject) => {
        const tx = db.transaction(store).objectStore(store).getAll();
        tx.onsuccess = () => resolve(tx.result);
        tx.onerror = () => reject(tx.error);
      });
    const blobs = (await getAll('assets')) as Blob[];
    const decks = (await getAll('decks')) as Array<{ deck: { assets: Record<string, { width: number; height: number; mime: string }> } }>;
    return {
      sizes: blobs.map((b) => b.size),
      types: blobs.map((b) => b.type),
      assets: Object.values(decks[0]?.deck.assets ?? {}),
    };
  });
}

async function gotoFullImage(page: Page) {
  await page.goto('/');
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
  await page.getByLabel('Template').selectOption('imagen-full');
  await expect(page.locator('.zt-stage .zt-image-box[data-image-slot="0"]')).toBeVisible();
}

test('browse: JPEG loads via file input, keeps dimensions, never grows, persists', async ({ page }) => {
  await gotoFullImage(page);
  const jpeg = await makeImage(page, 'image/jpeg', '42');
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles({
    name: 'noise.jpg',
    mimeType: 'image/jpeg',
    buffer: jpeg,
  });

  const img = page.locator('.zt-stage .zt-image-box[data-image-slot="0"] img');
  await expect(img).toBeVisible({ timeout: 30_000 });
  const natural = await img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight]);
  expect(natural).toEqual([320, 240]);

  await expect.poll(() => storedAssets(page).then((s) => s.sizes.length)).toBe(1);
  await expect.poll(() => storedAssets(page).then((s) => s.assets.length)).toBe(1); // deck autosave debounce
  const stored = await storedAssets(page);
  expect(stored.sizes[0]).toBeLessThanOrEqual(jpeg.length);
  expect(stored.assets[0]).toMatchObject({ width: 320, height: 240 });

  // Toolbar: Fit toggle + filter cycle + caption.
  const box = page.locator('.zt-stage .zt-image-box[data-image-slot="0"]');
  await box.hover();
  await page.getByRole('button', { name: 'Fit' }).click();
  await expect(page.getByRole('button', { name: 'Fit' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Filter:/ }).click();
  await expect(img).toHaveAttribute('data-filtered', 'true', { timeout: 15_000 });

  await box.hover();
  await page.getByRole('button', { name: 'Caption' }).click();
  await page.locator('.zt-image-captionpanel input').first().fill('Test caption');
  await page.locator('.zt-image-captionpanel button[type="submit"]').click();
  await expect(page.locator('.zt-stage .zt-image-box[data-image-slot="0"]')).toContainText('Test caption');

  // Zoom mode: wheel over the image zooms, Esc commits and leaves the mode.
  await box.hover();
  await page.getByRole('button', { name: 'Zoom', exact: true }).click();
  await expect(box).toHaveAttribute('data-zoom-mode', 'true');
  const bb = await box.boundingBox();
  await page.mouse.move(bb!.x + bb!.width / 2, bb!.y + bb!.height / 2);
  await page.mouse.wheel(0, -600);
  await expect
    .poll(() => box.getAttribute('data-framing-zoom').then(Number))
    .toBeGreaterThan(1.2);
  await page.keyboard.press('Escape');
  await expect(box).toHaveAttribute('data-zoom-mode', 'false');
  await page.waitForTimeout(900); // autosave debounce

  // Reload: image, caption and zoom survive.
  await page.reload();
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
  const img2 = page.locator('.zt-stage .zt-image-box[data-image-slot="0"] img');
  await expect(img2).toBeVisible({ timeout: 20_000 });
  expect(await img2.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([320, 240]);
  await expect(page.locator('.zt-stage .zt-image-box[data-image-slot="0"]')).toContainText('Test caption');
  const zoomAfter = Number(await page.locator('.zt-stage .zt-image-box[data-image-slot="0"]').getAttribute('data-framing-zoom'));
  expect(zoomAfter).toBeGreaterThan(1.2);
  await page.screenshot({ path: 'captures/m2-editor.png' });
});

test('drop and paste load images into the target slot', async ({ page }) => {
  await gotoFullImage(page);

  // Drop a PNG file onto the empty image box.
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 150;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#466479';
    ctx.fillRect(0, 0, 200, 150);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(40, 40, 120, 70);
    const blob = await new Promise<Blob>((res) => canvas.toBlob((x) => res(x!), 'image/png'));
    const file = new File([blob], 'drop.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const box = document.querySelector('.zt-stage .zt-image-box[data-image-slot="0"]')!;
    box.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await expect(page.locator('.zt-stage .zt-image-box[data-image-slot="0"] img')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => storedAssets(page).then((s) => s.sizes.length)).toBe(1);

  // Paste a different image (replaces the filled slot).
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 120;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#b45309';
    ctx.fillRect(0, 0, 180, 120);
    const blob = await new Promise<Blob>((res) => canvas.toBlob((x) => res(x!), 'image/png'));
    const file = new File([blob], 'paste.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
  });
  await expect.poll(() => storedAssets(page).then((s) => s.sizes.length)).toBe(2);
  await expect
    .poll(async () => {
      const s = await storedAssets(page);
      return s.assets.some((a) => a.width === 180 && a.height === 120);
    })
    .toBe(true);
});

test('unsupported file shows an error and loads nothing', async ({ page }) => {
  await gotoFullImage(page);
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  });
  await expect(page.locator('.zt-image-error')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.zt-stage .zt-image-box[data-image-slot="0"] img')).toHaveCount(0);
});
