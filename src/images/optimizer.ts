/**
 * Runs the WASM optimizers (MozJPEG / Oxipng) in a Web Worker when possible,
 * falling back to main-thread dynamic imports if the worker cannot start.
 */

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: ArrayBuffer;
  error?: string;
}

type Payload =
  | { kind: 'jpeg'; data: ArrayBuffer; width: number; height: number; quality: number }
  | { kind: 'png'; data: ArrayBuffer };

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<number, { resolve: (v: ArrayBuffer) => void; reject: (e: Error) => void }>();

function handleMessage(e: MessageEvent<WorkerResponse>) {
  const entry = pending.get(e.data.id);
  if (!entry) return;
  pending.delete(e.data.id);
  if (e.data.ok && e.data.result) entry.resolve(e.data.result);
  else entry.reject(new Error(e.data.error ?? 'Optimizer worker failed.'));
}

function getWorker(): Worker | null {
  if (worker || workerFailed) return worker;
  try {
    worker = new Worker(new URL('./optimize.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = handleMessage;
    worker.onerror = () => {
      workerFailed = true;
      for (const entry of pending.values()) entry.reject(new Error('Optimizer worker error.'));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

async function runInWorker(payload: Payload): Promise<ArrayBuffer> {
  const w = getWorker();
  if (!w) throw new Error('Worker unavailable.');
  const id = nextId++;
  const transfer = payload.kind === 'jpeg' ? [payload.data] : [payload.data];
  return new Promise<ArrayBuffer>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, ...payload }, transfer);
  });
}

async function runOnMainThread(payload: Payload): Promise<ArrayBuffer> {
  if (payload.kind === 'jpeg') {
    const { encode: encodeJpeg } = await import('@jsquash/jpeg');
    const imageData = new ImageData(new Uint8ClampedArray(payload.data), payload.width, payload.height);
    return encodeJpeg(imageData, { quality: payload.quality });
  }
  const { optimise: optimisePng } = await import('@jsquash/oxipng');
  return optimisePng(payload.data);
}

export async function optimizeJpeg(data: ImageData, quality = 82): Promise<ArrayBuffer> {
  const payload: Payload = {
    kind: 'jpeg',
    data: data.data.buffer.slice(0) as ArrayBuffer,
    width: data.width,
    height: data.height,
    quality,
  };
  try {
    return await runInWorker(payload);
  } catch {
    // The worker consumed the transferable buffer; rebuild before main-thread fallback.
    return runOnMainThread({
      kind: 'jpeg',
      data: data.data.buffer.slice(0) as ArrayBuffer,
      width: data.width,
      height: data.height,
      quality,
    });
  }
}

export async function optimizePng(data: ArrayBuffer): Promise<ArrayBuffer> {
  try {
    return await runInWorker({ kind: 'png', data: data.slice(0) });
  } catch {
    return runOnMainThread({ kind: 'png', data: data.slice(0) });
  }
}
