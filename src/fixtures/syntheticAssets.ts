import type { Asset } from '../model/types';

/** Deterministic synthetic images (no personal data) for tests and the M1 capture deck. */
export interface SyntheticAssets {
  assets: Record<string, Asset>;
  blobs: Map<string, Blob>;
  urls: Record<string, string>;
}

function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas.toBlob failed'))), type),
  );
}

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintPhoto(w: number, h: number, seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#7fb2d9');
  grad.addColorStop(0.55, '#cfe3ee');
  grad.addColorStop(1, '#466479');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const rnd = mulberry(seed);
  // Sun
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.28, Math.min(w, h) * 0.09, 0, Math.PI * 2);
  ctx.fill();
  // Mountain layers
  const layer = (base: number, amp: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    let y = base + (rnd() - 0.5) * amp;
    ctx.lineTo(0, y);
    for (let x = 0; x <= w; x += 90) {
      y = Math.max(h * 0.15, Math.min(h * 0.85, y + (rnd() - 0.5) * amp));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  };
  layer(h * 0.55, h * 0.22, '#5e849d');
  layer(h * 0.7, h * 0.2, '#2f4a5e');
  layer(h * 0.85, h * 0.16, '#16262f');
  // Grain
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 900; i++) ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
  return c;
}

function paintChart(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const values = [0.42, 0.68, 0.55, 0.9, 0.74, 1];
  const colors = ['#5e849d', '#466479', '#5e849d', '#223746', '#466479', '#5e849d'];
  const baseY = h * 0.82;
  const maxH = h * 0.58;
  const gap = w * 0.045;
  const bw = (w * 0.84 - gap * (values.length - 1)) / values.length;
  const x0 = w * 0.08;
  ctx.strokeStyle = 'rgba(70,100,121,0.6)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0 - 12, baseY);
  ctx.lineTo(x0 + w * 0.84 + 12, baseY);
  ctx.stroke();
  values.forEach((v, i) => {
    const bh = v * maxH;
    ctx.fillStyle = colors[i]!;
    ctx.fillRect(x0 + i * (bw + gap), baseY - bh, bw, bh);
  });
  ctx.fillStyle = '#223746';
  ctx.font = `600 ${Math.round(h * 0.045)}px sans-serif`;
  ctx.fillText('Resultados por trimestre', x0, h * 0.12);
  return c;
}

export async function createSyntheticAssets(): Promise<SyntheticAssets> {
  const wide = paintPhoto(1600, 1000, 7);
  const tall = paintPhoto(1000, 1400, 19);
  const chart = paintChart(1400, 900);
  const defs: Array<{ id: string; canvas: HTMLCanvasElement; mime: string }> = [
    { id: 'synthetic-photo-wide', canvas: wide, mime: 'image/png' },
    { id: 'synthetic-photo-tall', canvas: tall, mime: 'image/png' },
    { id: 'synthetic-chart', canvas: chart, mime: 'image/png' },
  ];
  const assets: Record<string, Asset> = {};
  const blobs = new Map<string, Blob>();
  const urls: Record<string, string> = {};
  for (const d of defs) {
    const blob = await canvasToBlob(d.canvas, d.mime);
    assets[d.id] = { id: d.id, mime: d.mime, width: d.canvas.width, height: d.canvas.height };
    blobs.set(d.id, blob);
    urls[d.id] = URL.createObjectURL(blob);
  }
  return { assets, blobs, urls };
}
