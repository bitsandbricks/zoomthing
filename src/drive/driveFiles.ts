export class DriveError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface DriveFileInfo {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
}

type FetchFn = typeof fetch;
const API = 'https://www.googleapis.com/drive/v3';
export const FOLDER_NAME = 'ZOOMthing';
const FOLDER_ID_KEY = 'zoomthing.driveFolderId';
const LINKS_KEY = 'zoomthing.driveLinks';

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}
function defaultStorage(): StorageLike {
  return localStorage;
}

async function driveJson(
  fetchFn: FetchFn,
  token: string,
  url: string,
  init: RequestInit = {},
): Promise<Record<string, unknown>> {
  const res = await fetchFn(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new DriveError(`Drive request failed (${res.status}).`, res.status);
  return (await res.json()) as Record<string, unknown>;
}

/** Find (or create) the app folder, remembering its id locally. */
export async function ensureDriveFolder(
  token: string,
  fetchFn: FetchFn = fetch,
  storage: StorageLike = defaultStorage(),
): Promise<string> {
  const storedId = storage.getItem(FOLDER_ID_KEY);
  if (storedId) {
    try {
      const meta = await driveJson(
        fetchFn,
        token,
        `${API}/files/${storedId}?fields=id,mimeType,trashed`,
      );
      if (meta.mimeType === 'application/vnd.google-apps.folder' && meta.trashed !== true) {
        return storedId;
      }
    } catch {
      // fall through to search/create
    }
  }

  const q = encodeURIComponent(
    `name = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const found = await driveJson(
    fetchFn,
    token,
    `${API}/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=1`,
  );
  const existing = (found.files as Array<{ id: string }> | undefined)?.[0];
  if (existing) {
    storage.setItem(FOLDER_ID_KEY, existing.id);
    return existing.id;
  }

  const created = await driveJson(fetchFn, token, `${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  });
  const id = created.id as string;
  storage.setItem(FOLDER_ID_KEY, id);
  return id;
}

export async function listZoomFiles(
  token: string,
  folderId: string,
  fetchFn: FetchFn = fetch,
): Promise<DriveFileInfo[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const data = await driveJson(
    fetchFn,
    token,
    `${API}/files?q=${q}&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime desc&pageSize=100`,
  );
  const files = (data.files as DriveFileInfo[] | undefined) ?? [];
  return files.filter((f) => f.name.toLowerCase().endsWith('.zoom'));
}

export async function downloadDriveFile(
  token: string,
  fileId: string,
  fetchFn: FetchFn = fetch,
): Promise<ArrayBuffer> {
  const res = await fetchFn(`${API}/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new DriveError(`Drive download failed (${res.status}).`, res.status);
  return res.arrayBuffer();
}

export interface DriveLink {
  fileId: string;
  name: string;
}

export function loadDriveLinks(storage: StorageLike = defaultStorage()): Record<string, DriveLink> {
  try {
    const raw = storage.getItem(LINKS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, DriveLink>) : {};
  } catch {
    return {};
  }
}

export function getDriveLink(deckId: string, storage: StorageLike = defaultStorage()): DriveLink | undefined {
  return loadDriveLinks(storage)[deckId];
}

export function saveDriveLink(
  deckId: string,
  link: DriveLink,
  storage: StorageLike = defaultStorage(),
): void {
  const links = loadDriveLinks(storage);
  links[deckId] = link;
  storage.setItem(LINKS_KEY, JSON.stringify(links));
}

/** Create a new file in the folder, or update/replace an existing linked file. */
export async function uploadDriveFile(
  token: string,
  folderId: string,
  name: string,
  blob: Blob,
  existingFileId: string | undefined,
  fetchFn: FetchFn = fetch,
): Promise<DriveFileInfo> {
  if (existingFileId) {
    const res = await fetchFn(
      `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=media&fields=id,name,modifiedTime`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/zip' },
        body: blob,
      },
    );
    if (!res.ok) throw new DriveError(`Drive upload failed (${res.status}).`, res.status);
    const data = (await res.json()) as DriveFileInfo;
    if (data.name !== name) {
      await driveJson(fetchFn, token, `${API}/files/${existingFileId}?fields=id,name`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      data.name = name;
    }
    return data;
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify({ name, parents: [folderId] })], { type: 'application/json' }),
  );
  form.append('file', blob, name);
  const res = await fetchFn('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw new DriveError(`Drive upload failed (${res.status}).`, res.status);
  return (await res.json()) as DriveFileInfo;
}
