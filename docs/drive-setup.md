# Hosting + Google Drive setup

ZOOMthing is a static web app: hosting it means serving the production build
(`dist/`) over HTTPS. Decks stay in your browser's local storage; Google Drive
is an optional place to save/open `.zoom` files, in a `ZOOMthing` folder that
the app creates in your Drive.

## 1. Deploy (any static host)

1. Pick any static hosting provider and connect this GitHub repository
   (or upload a locally built `dist/`).
2. Build command `npm run build`, output directory `dist`, Node 22
   (via `.nvmrc`). The resulting site is served over HTTPS at your
   provider's domain (or a custom domain of your own).

## 2. Google Cloud project (once, ~5 minutes)

1. Create a project in [Google Cloud Console](https://console.cloud.google.com).
2. **Enable the Google Drive API** (APIs & Services → Library).
3. **OAuth consent screen**: External, app name `ZOOMthing`, add yourself as a
   test user. Scopes:
   - `https://www.googleapis.com/auth/drive.file` — only files the app creates
     or you open with it, plus the app folder.
   - `https://www.googleapis.com/auth/drive.metadata.readonly` — find/list the
     app folder.
4. **Credentials → Create OAuth client ID (Web application)**:
   - Authorized JavaScript origins: your production origin
     (`https://your-domain.example`) and, for local development,
     `http://localhost:5173`.
   - Copy the **Client ID** (it is public — safe to expose in the frontend).

> While the consent screen is in “Testing” mode, the access token expires
> after 7 days and Google will simply ask you to sign in again when you next
> use Drive. Publishing the consent screen (external apps need verification
> for production use of broad scopes) is optional for personal use.

## 3. Configure the app

Set the environment variable in your hosting provider's settings
(Production scope) and in `.env.local` for local dev:

```bash
VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
```

Redeploy after changing it (Vite bakes env vars at build time).
When the variable is absent, Drive UI never appears and the app behaves
exactly as before (fully local).

## 4. Using Drive in the app

- **Save ▾ → Google Drive**: creates a `ZOOMthing` folder in your Drive (once)
  and saves `<deck title>.zoom` there. Saving again updates the same file.
- **Recent → Open from Google Drive…**: lists the `.zoom` files in that
  folder; click one to open it. Opening a file also links it, so the next
  Drive save updates the same file instead of creating a copy.

Nothing leaves your browser except the Drive requests you trigger and the
static app files themselves. The OAuth token is kept only in memory.

## Troubleshooting

- **No Drive UI anywhere**: `VITE_GOOGLE_CLIENT_ID` must be present **at build
  time** (Vite bakes it into the bundle; a runtime-only variable does nothing
  for a static deploy). Set it in the host's build environment, redeploy
  (bypassing the build cache if needed), and restart `npm run dev` locally
  after creating/editing `.env.local`. Quick check: search the deployed JS
  bundle for `apps.googleusercontent.com` — the Client ID is public.
- **Sign-in popup complains about origin**: add the exact origin
  (`https://your-domain.example`, `http://localhost:5173`) to the OAuth
  client's *Authorized JavaScript origins* in Google Cloud.
