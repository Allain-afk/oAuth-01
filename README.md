# Very Safe Web

A small, production-ready React + Vite + TypeScript app that signs users in with
Google, keeps the session across reloads, and shows a minimal profile dashboard.
Styled with Tailwind CSS and ready to deploy on Vercel.

## Features

- **Google Identity Services sign-in** via `@react-oauth/google`, using a Google
  OAuth 2.0 **Web Client ID** read from `VITE_GOOGLE_CLIENT_ID` (never hardcoded).
- **Login page** with a prominent "Continue with Google" button, a loading state
  while the Google script initializes, and readable errors for cancelled logins,
  denied access, blocked scripts, and a missing client ID.
- **Session persistence** in `localStorage`, validated on mount so a reload never
  flashes the login screen or accepts corrupted data.
- **Account Creation Date** recorded by the app on first sign-in (see
  [About the account date](#about-the-account-date)).
- **Dashboard** with avatar (initials fallback), name, email, account date, and a
  one-click logout that clears the session, calls `googleLogout()`, and returns
  to the login page immediately.
- **Account Deletion request** on the dashboard: a confirmation dialog that
  erases this app's stored profile data (including the recorded account date)
  and signs the user out. The Google Account itself is never modified.
- **Strict TypeScript** (`strict: true`), no `any` in application code.
- **SPA fallback** rewrite in `vercel.json`.

## Tech stack

| Concern    | Choice                                    |
| ---------- | ----------------------------------------- |
| Framework  | React 19 + Vite 7                         |
| Language   | TypeScript 5.9 (`strict: true`)           |
| Styling    | Tailwind CSS 4 (`@tailwindcss/vite`)      |
| Auth       | `@react-oauth/google` (Google Identity Services) |
| Deployment | Vercel (static build with SPA rewrites)   |

## Project structure

```
.
├── index.html
├── vercel.json                  # SPA fallback rewrite
├── vite.config.ts
├── tsconfig.json                # project references
├── tsconfig.app.json            # strict app config
├── tsconfig.node.json
├── .env.example
└── src
    ├── main.tsx                 # providers + root render
    ├── App.tsx                  # login vs. dashboard switch
    ├── index.css                # Tailwind entry + base styles
    ├── components
    │   ├── LoginPage.tsx
    │   ├── Dashboard.tsx
    │   └── Avatar.tsx           # image with initials fallback
    ├── context
    │   └── AuthContext.tsx      # session state, signIn/signOut
    ├── hooks
    │   ├── useAuth.ts
    │   └── useGoogleIdentityReady.ts
    ├── lib
    │   ├── config.ts            # reads VITE_GOOGLE_CLIENT_ID
    │   ├── format.ts            # date + initials helpers
    │   └── session.ts           # JWT decode, storage, validation
    └── types
        └── auth.ts              # TypeScript interfaces
```

## 1. Run locally

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Open `.env` and set your client ID:

```bash
VITE_GOOGLE_CLIENT_ID=1234567890-abc123def456.apps.googleusercontent.com
```

Then start the dev server:

```bash
npm run dev
```

Open <http://localhost:5173>. Other scripts:

```bash
npm run typecheck   # tsc -b
npm run build       # typecheck + production build into dist/
npm run preview     # serve the production build locally
```

> `.env` is git-ignored. Only `VITE_`-prefixed variables are exposed to the
> browser, and they are inlined at build time — a change requires a restart of
> the dev server (or a new build).

## 2. Configure Google Cloud Console

1. Go to <https://console.cloud.google.com/> and create (or select) a project.
2. **APIs & Services → OAuth consent screen**
   - Choose **External** (or Internal for a Workspace-only app).
   - Fill in the app name, support email and developer contact email.
   - Add the scopes `openid`, `email`, and `profile`.
   - While the app is in **Testing**, add every Google account that should be
     able to sign in under **Test users** (up to 100), otherwise Google blocks
     the login with "Access blocked".
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Application type: **Web application**.
   - **Authorized JavaScript origins** (no trailing slash, no path):
     - `http://localhost:5173`
     - `https://your-project.vercel.app` (your production domain)
     - `https://your-project-git-branch.vercel.app` if you need preview deploys
   - **Authorized redirect URIs**: not needed for this app — the Google button
     uses the popup flow and returns an ID token without redirecting.
4. Copy the generated **Client ID** (ends in `.apps.googleusercontent.com`).
   The client *secret* is not used by this frontend app — keep it private.

Common errors:

| Symptom | Fix |
| --- | --- |
| `origin_mismatch` / "The given origin is not allowed" | Add the exact scheme + host + port to **Authorized JavaScript origins**. |
| "Access blocked: This app's request is invalid" | App still in testing and the account is not a **Test user**. |
| "Google sign-in could not load" | Script blocked by an extension or network; allow `accounts.google.com`. |
| Login button never appears, configuration message | `VITE_GOOGLE_CLIENT_ID` missing or empty at build time. |

## 3. Deploy to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. In Vercel: **Add New → Project**, import the repository. Vercel detects Vite
   (build `npm run build`, output `dist`) — settings from `vercel.json` are used
   automatically.
3. **Project Settings → Environment Variables**: add
   - Name: `VITE_GOOGLE_CLIENT_ID`
   - Value: your client ID
   - Environments: Production (and Preview/Development if needed)
4. Deploy. Environment variables are baked in at build time, so **redeploy**
   after adding or changing the client ID.
5. Copy the production URL (e.g. `https://your-project.vercel.app`), add it to
   **Authorized JavaScript origins** in Google Cloud Console, and add it to the
   **Authorized domains** section of the OAuth consent screen.

`vercel.json` rewrites non-asset paths to `/index.html`, so deep links work,
while `/assets/*` keeps being served as static files.

### CLI alternative

```bash
npm i -g vercel
vercel link
vercel env add VITE_GOOGLE_CLIENT_ID production
vercel --prod
```

## About the account date

Google's standard OpenID Connect profile payload (`sub`, `name`, `email`,
`picture`) does **not** include the user's original Google Account creation
timestamp, and the Google Account API that could expose it is not part of this
flow.

This app therefore records `accountCreatedAt` itself on the user's **first
sign-in** and persists it under a separate `localStorage` key
(`oauth-dashboard.account-created-at.v1`, keyed by Google account `sub`), so the
date stays stable across logins on the same browser. The dashboard labels it
"First sign-in recorded by this app" and explains this in a note.

Limitations of this approach:

- It is per-browser and per-device; it does not sync across devices.
- Clearing site data resets it.
- It tracks first use of *this app*, not the Google Account's real creation date.

For a real "member since" date, store it server-side on first authenticated
request (Google ID token → verified user row → `created_at`).

## Security notes

- This is a **client-side** session: the profile is decoded from the ID token and
  stored in `localStorage`. Any JavaScript on the page could read it. Do not use
  it to gate sensitive server resources.
- For protected APIs, send the Google credential to your backend and verify the
  ID token's signature, `aud` (client ID), `iss`, and `exp` with Google's public
  keys before trusting it.
- No client secret or refresh token is used or stored here.
- Logout clears the app session and Google's session hint (`googleLogout()`),
  but does not revoke Google's own account session in the browser.
