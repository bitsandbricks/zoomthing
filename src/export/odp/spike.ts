import type { Slide, Voice } from '../../model/types';
import { generateOdp } from './generateOdp';
import type { OdpPageInput } from './generateOdp';

/** Paints a synthetic landscape used as the rounded-image probe (one slide per voice). */
function paintProbeImage(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 800;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 800);
  grad.addColorStop(0, '#7fb2d9');
  grad.addColorStop(1, '#223746');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1200, 800);
  ctx.fillStyle = '#16262f';
  ctx.beginPath();
  ctx.moveTo(0, 800);
  ctx.lineTo(260, 430);
  ctx.lineTo(520, 640);
  ctx.lineTo(760, 380);
  ctx.lineTo(1200, 660);
  ctx.lineTo(1200, 800);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(920, 190, 64, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function imageFromCanvas(canvas: HTMLCanvasElement): HTMLImageElement {
  const img = new Image();
  img.src = canvas.toDataURL('image/png');
  return img;
}

/**
 * M0 technical probe (plan §13): one slide per voice with a rounded baked image and text,
 * to check in Google Slides whether fonts, weights, positions and corners survive.
 * The manual Google Slides import is intentionally postponed (see docs/decisions.md).
 */
export async function generateSpikeOdp(): Promise<Blob> {
  const img = imageFromCanvas(paintProbeImage());
  await img.decode();
  const voices: Voice[] = ['syne', 'instrument', 'grotesk'];
  const pages: OdpPageInput[] = voices.map((voice, i) => {
    const slide: Slide = {
      id: `spike-${voice}`,
      template: 'imagen-texto-h',
      texts: {
        title: 'Big ideas, clearly framed.',
        body: `Voice probe ${i + 1} of 3 — weights and corners are what matter here.`,
      },
      images: [
        {
          assetId: 'spike-photo',
          fit: 'cover',
          zoom: 1,
          focusX: 0.5,
          focusY: 0.5,
          filter: 'none',
          caption: 'Rounded corners probe',
        },
      ],
    };
    return {
      theme: i === 1 ? 'light' : 'dark',
      voice,
      slide,
      images: new Map([['spike-photo', img]]),
    };
  });
  return generateOdp(pages);
}
