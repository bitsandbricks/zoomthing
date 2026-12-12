/// <reference lib="webworker" />
import { encode as encodeJpeg } from '@jsquash/jpeg';
import { optimise as optimisePng } from '@jsquash/oxipng';

export type OptimizeRequest =
  | { id: number; kind: 'jpeg'; data: ArrayBuffer; width: number; height: number; quality: number }
  | { id: number; kind: 'png'; data: ArrayBuffer };

const ctx = self as unknown as Worker;

ctx.onmessage = async (e: MessageEvent<OptimizeRequest>) => {
  const req = e.data;
  try {
    let result: ArrayBuffer;
    if (req.kind === 'jpeg') {
      const imageData = new ImageData(new Uint8ClampedArray(req.data), req.width, req.height);
      result = await encodeJpeg(imageData, { quality: req.quality });
    } else {
      result = await optimisePng(req.data);
    }
    ctx.postMessage({ id: req.id, ok: true, result }, [result]);
  } catch (err) {
    ctx.postMessage({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
