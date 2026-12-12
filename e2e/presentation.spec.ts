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

const stageBox = (page: Page) => page.locator('.zt-stage .zt-image-box[data-image-slot="0"]');

/** Dispatches a wheel event at the box center (CDP mouse.wheel is unreliable in fullscreen).
 * Retries until the framing changes (the listener attaches right as a transition ends). */
async function wheelZoom(page: Page, loc: ReturnType<typeof stageBox>, deltaY = -900) {
  const bb = await loc.boundingBox();
  const before = await loc.getAttribute('data-framing-zoom');
  for (let attempt = 0; attempt < 12; attempt++) {
    await loc.evaluate(
      (el, point) =>
        el.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: point.deltaY,
            bubbles: true,
            cancelable: true,
            clientX: point.x,
            clientY: point.y,
          }),
        ),
      { x: bb!.x + bb!.width / 2, y: bb!.y + bb!.height / 2, deltaY },
    );
    await page.waitForTimeout(200);
    // Not merely "changed": an ongoing transition also changes the value.
    // A real wheel zoom multiplies it by ~3.9x (deltaY -900), clamped at 8.
    if (Number(await loc.getAttribute('data-framing-zoom')) > Number(before) * 1.3) break;
  }
}
async function setCaption(page: Page, text: string) {
  const box = stageBox(page);
  await box.hover();
  await page.getByRole('button', { name: 'Caption' }).click();
  await page.locator('.zt-image-captionpanel input').first().fill(text);
  await page.locator('.zt-image-captionpanel button[type="submit"]').click();
  await expect(box).toContainText(text);
}

async function addPng(page: Page, png: Buffer) {
  await page.locator('input[type="file"][accept^="image/"]').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(stageBox(page).locator('img')).toBeVisible({ timeout: 30_000 });
}

test('present: keyboard nav, zoom transition, live zoom does not modify the deck', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-slide-ready="true"]').first().waitFor({ timeout: 20_000 });
  const png = await pngBuffer(page);

  // Slide 1: full image, framing zoom 1, caption "First".
  await page.getByLabel('Template').selectOption('imagen-full');
  await addPng(page, png);
  await setCaption(page, 'First');

  // Slide 2: same image (deduped), editor-zoomed framing, caption "Second".
  await page.keyboard.press('Alt+n');
  await page.getByLabel('Template').selectOption('imagen-full');
  await addPng(page, png);
  await setCaption(page, 'Second');
  const box2 = stageBox(page);
  await box2.hover();
  await page.getByRole('button', { name: 'Zoom', exact: true }).click();
  const bb2 = await box2.boundingBox();
  await page.mouse.move(bb2!.x + bb2!.width / 2, bb2!.y + bb2!.height / 2);
  await page.mouse.wheel(0, -600);
  await expect
    .poll(() => box2.getAttribute('data-framing-zoom').then(Number))
    .toBeGreaterThan(2);
  await page.keyboard.press('Escape');
  const storedZoom2 = Number(await box2.getAttribute('data-framing-zoom'));
  expect(storedZoom2).toBeGreaterThan(2);

  // Back to slide 1 and present with the button.
  await page.locator('.zt-thumb').first().click();
  await page.getByRole('button', { name: 'Present' }).click();
  const present = page.locator('.zt-present');
  await expect(present).toBeVisible({ timeout: 10_000 });
  await expect(present).toContainText('First');
  await expect.poll(() => present.locator('.zt-image-box').getAttribute('data-framing-zoom').then(Number)).toBeLessThan(1.1);

  // ArrowRight: zoom transition to slide 2 (600ms), ending at its stored framing.
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(() => present.locator('.zt-image-box').getAttribute('data-framing-zoom').then(Number))
    .toBeGreaterThan(1.05);
  await expect(present).toContainText('Second', { timeout: 5_000 });
  await expect
    .poll(() => present.locator('.zt-image-box').getAttribute('data-framing-zoom').then(Number))
    .toBeCloseTo(storedZoom2, 1);

  // Live zoom in presentation: wheel zooms, 0 resets to the stored framing.
  const pbox = present.locator('.zt-image-box');
  await wheelZoom(page, pbox);
  await expect
    .poll(() => pbox.getAttribute('data-framing-zoom').then(Number))
    .toBeGreaterThan(storedZoom2 + 0.3);
  await page.keyboard.press('0');
  await expect
    .poll(() => pbox.getAttribute('data-framing-zoom').then(Number))
    .toBeCloseTo(storedZoom2, 1);

  // Space at the end does nothing; ArrowLeft transitions back in reverse.
  await page.keyboard.press(' ');
  await expect(present).toContainText('Second');
  await page.keyboard.press('ArrowLeft');
  await expect(present).toContainText('First', { timeout: 5_000 });
  await expect
    .poll(() => present.locator('.zt-image-box').getAttribute('data-framing-zoom').then(Number))
    .toBeCloseTo(1, 1);

  // Live-zoom slide 1, then exit: the deck framing must be untouched.
  await wheelZoom(page, present.locator('.zt-image-box'));
  await expect
    .poll(() => present.locator('.zt-image-box').getAttribute('data-framing-zoom').then(Number))
    .toBeGreaterThan(1.5);
  // No custom exit button: leaving fullscreen (Esc here) closes the presentation.
  await page.keyboard.press('Escape');
  await expect(present).toHaveCount(0, { timeout: 10_000 });
  const editorZoom = Number(await stageBox(page).getAttribute('data-framing-zoom'));
  expect(editorZoom).toBeLessThan(1.1);

  // F5 reopens the presentation from the keyboard; Esc exits it.
  await page.keyboard.press('F5');
  await expect(page.locator('.zt-present')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.zt-present')).toHaveCount(0, { timeout: 10_000 });
});
