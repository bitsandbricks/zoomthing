import { describe, expect, it, vi } from 'vitest';
import {
  ensureDriveFolder,
  getDriveLink,
  listZoomFiles,
  saveDriveLink,
  uploadDriveFile,
} from './driveFiles';

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    map,
  };
}

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
    arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer,
  } as unknown as Response;
}

describe('ensureDriveFolder', () => {
  it('reuses a stored folder id after verifying it', async () => {
    const storage = fakeStorage({ 'zoomthing.driveFolderId': 'fld1' });
    const fetchFn = vi.fn(async () => jsonResponse({ id: 'fld1', mimeType: 'application/vnd.google-apps.folder' }));
    await expect(ensureDriveFolder('tok', fetchFn as never, storage)).resolves.toBe('fld1');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('finds an existing folder by name and stores its id', async () => {
    const storage = fakeStorage();
    const fetchFn = vi.fn(async () =>
      jsonResponse({ files: [{ id: 'fld9', name: 'ZOOMthing' }] }),
    );
    await expect(ensureDriveFolder('tok', fetchFn as never, storage)).resolves.toBe('fld9');
    expect(storage.map.get('zoomthing.driveFolderId')).toBe('fld9');
  });

  it('creates the folder when missing', async () => {
    const storage = fakeStorage();
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ files: [] }))
      .mockResolvedValueOnce(jsonResponse({ id: 'new1' }));
    await expect(ensureDriveFolder('tok', fetchFn as never, storage)).resolves.toBe('new1');
    const init = (fetchFn.mock.calls[1] as unknown[])[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(String(init.body)).toContain('ZOOMthing');
  });
});

describe('listZoomFiles', () => {
  it('filters to .zoom files only', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({
        files: [
          { id: '1', name: 'a.zoom' },
          { id: '2', name: 'notes.txt' },
          { id: '3', name: 'b.ZOOM' },
        ],
      }),
    );
    const files = await listZoomFiles('tok', 'fld', fetchFn as never);
    expect(files.map((f) => f.id)).toEqual(['1', '3']);
  });
});

describe('drive links', () => {
  it('round-trips deck links and survives corrupt storage', () => {
    const storage = fakeStorage();
    saveDriveLink('deck1', { fileId: 'f1', name: 'a.zoom' }, storage);
    expect(getDriveLink('deck1', storage)).toEqual({ fileId: 'f1', name: 'a.zoom' });
    const corrupt = fakeStorage({ 'zoomthing.driveLinks': '{oops' });
    expect(getDriveLink('deck1', corrupt)).toBeUndefined();
  });
});

describe('uploadDriveFile', () => {
  it('updates an existing linked file with PATCH media upload', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ id: 'f1', name: 'a.zoom' }));
    const blob = new Blob(['zip'], { type: 'application/zip' });
    const out = await uploadDriveFile('tok', 'fld', 'a.zoom', blob, 'f1', fetchFn as never);
    expect(out.id).toBe('f1');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/upload/drive/v3/files/f1?uploadType=media');
    expect(init.method).toBe('PATCH');
  });
});
