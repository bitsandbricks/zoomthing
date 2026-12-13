/**
 * Lazy Google Identity Services token flow. Scripts are loaded only when the
 * user actually uses Drive, so the app stays fully local by default.
 */

const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.metadata.readonly';

export function isDriveConfigured(): boolean {
  return Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
}

interface GoogleOid2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (resp: TokenResponse) => void;
    error_callback?: (err: { type?: string }) => void;
  }): { requestAccessToken: (opts?: { prompt?: string }) => void };
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2: GoogleOid2 } };
  }
}

let scriptPromise: Promise<void> | null = null;
let cachedToken: { token: string; expiresAt: number } | null = null;
let tokenClient: ReturnType<GoogleOid2['initTokenClient']> | null = null;
let pending: { resolve: (t: string) => void; reject: (e: Error) => void } | null = null;

function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Google sign-in.'));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export async function getAccessToken(): Promise<string> {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  if (!clientId) throw new Error('Google Drive is not configured (missing client ID).');
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;

  await loadGisScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new Error('Google sign-in failed to load.');

  tokenClient ??= oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES,
    callback: (resp) => {
      cachedToken = { token: resp.access_token, expiresAt: Date.now() + resp.expires_in * 1000 };
      pending?.resolve(resp.access_token);
      pending = null;
    },
    error_callback: () => {
      pending?.reject(new Error('Google sign-in was cancelled or failed.'));
      pending = null;
    },
  });

  return new Promise<string>((resolve, reject) => {
    pending = { resolve, reject };
    tokenClient!.requestAccessToken({ prompt: '' });
  });
}
