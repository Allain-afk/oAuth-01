# Very Safe Web

A React + Vite + TypeScript personal **Zero-Knowledge Saved Accounts Vault** backed by Firebase Authentication (Google Sign-In) and Cloud Firestore, styled with Tailwind CSS and ready to deploy on Vercel.

## Features

- **Firebase Authentication (Google Sign-In)** using `GoogleAuthProvider` and `signInWithPopup`, with automatic token refresh and multi-device session sync.
- **Zero-Knowledge Client-Side Encryption** via the browser Web Crypto API:
  - **Key derivation:** `PBKDF2-SHA256` with **600,000 iterations** and a random 16-byte per-user salt.
  - **Authenticated encryption:** `AES-256-GCM` with a fresh 12-byte random IV on every save/edit.
  - **Memory-only unlock:** The non-extractable `CryptoKey` stays strictly in React state, clears on logout/lock, and **auto-locks after 10 minutes of inactivity**.
- **Saved Accounts Vault** synced in real time across devices via Cloud Firestore (with persistent multi-tab offline cache):
  - Store service name, category, username/email, password, optional website URL, and notes.
  - Built-in cryptographic password generator (`crypto.getRandomValues`), masked password reveal toggle, one-click copy (with 30-second clipboard auto-clear when active), and client-side search + category filters.
  - **Encrypted JSON Backup Export & Import** (supports re-encrypting entries from backups encrypted with a previous passphrase).
- **Firestore Security Rules** ([firestore.rules](firestore.rules)) enforcing default-deny, verified-email owner-only access (`request.auth.uid == userId`), strict field/type/size validation, and immutable `createdAt` timestamps.
- **Hardened Vercel Headers** in [vercel.json](vercel.json) (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, and `Content-Security-Policy` frame/base/object/form protections).
- **Account Deletion confirmation dialog** that wipes Firestore user/vault documents and deletes the Firebase Auth account.
- **Strict TypeScript** (`strict: true`), no `any` in application code.

## Tech stack

| Concern    | Choice                                        |
| ---------- | --------------------------------------------- |
| Framework  | React 19 + Vite 7                             |
| Language   | TypeScript 5.9 (`strict: true`)               |
| Styling    | Tailwind CSS 4 (`@tailwindcss/vite`)          |
| Auth       | Firebase Authentication (Google Sign-In)      |
| Database   | Cloud Firestore (with persistent local cache) |
| Encryption | Web Crypto API (`PBKDF2-SHA256` + `AES-256-GCM`) |
| Deployment | Vercel (static build with security headers & SPA rewrites) |

## Project structure

```
.
├── .firebaserc                  # Default Firebase project alias
├── firebase.json                # Points Firestore rules to firestore.rules
├── firestore.rules              # Owner-only Firestore Security Rules
├── vercel.json                  # Security headers + SPA fallback rewrite
├── .env.example                 # Template for VITE_FIREBASE_* env vars
└── src
    ├── main.tsx                 # Root render + AuthProvider
    ├── App.tsx                  # Loading, login, and dashboard switch
    ├── index.css                # Tailwind entry + modal scroll containment
    ├── components
    │   ├── LoginPage.tsx        # Google sign-in screen
    │   ├── Dashboard.tsx        # Vault container, profile summary, account deletion
    │   ├── VaultGate.tsx        # Master Passphrase setup & unlock gate
    │   ├── VaultSection.tsx     # Search, filters, encrypted cards, backup export/import
    │   ├── AccountModal.tsx     # Native <dialog> form for adding/editing accounts
    │   ├── Avatar.tsx           # Image with initials fallback
    │   └── BrandMark.tsx
    ├── context
    │   └── AuthContext.tsx      # Firebase Auth state, Firestore profile sync
    ├── hooks
    │   ├── useAuth.ts
    │   └── useVault.ts          # In-memory key management, auto-lock, real-time sync
    ├── lib
    │   ├── config.ts            # Reads and validates VITE_FIREBASE_* env vars
    │   ├── crypto.ts            # PBKDF2 + AES-GCM encryption & password generator
    │   ├── firebase.ts          # Initializes Firebase App, Auth, Firestore
    │   ├── vaultService.ts      # Firestore CRUD & batch import helpers
    │   └── format.ts            # Date + initials helpers
    └── types
        ├── auth.ts              # Auth TypeScript interfaces
        └── vault.ts             # Vault & encrypted backup interfaces
```

## 1. Run locally

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Open `.env` and fill in your Firebase Web App config values from Firebase Console (**Project Settings → Your apps → Web app**):

```bash
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...firebaseapp.com
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_MEASUREMENT_ID=...   # Optional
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
> browser, and they are inlined at build time — changing `.env` requires
> restarting the dev server (or triggering a new build).

## 2. Configure Firebase Console

1. **Authentication → Sign-in method**:
   - Enable **Google** as a sign-in provider and set a project support email.
2. **Authentication → Settings → Authorized domains**:
   - Confirm `localhost` is listed for local dev.
   - Add your Vercel production domain (e.g. `your-project.vercel.app`) without protocol or trailing slash.
3. **Firestore Database**:
   - Click **Create database** (Standard edition, Production mode) and pick a region close to you.
4. **Deploy Security Rules**:
   - Paste [firestore.rules](firestore.rules) into **Firestore Database → Rules** and click **Publish**, or deploy with the Firebase CLI:
     ```bash
     npx firebase-tools login
     npx firebase-tools deploy --only firestore:rules
     ```

## 3. Deploy to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. In Vercel: **Add New → Project**, import the repository. Vercel detects Vite (`npm run build`, output `dist`) and uses `vercel.json` automatically.
3. **Project Settings → Environment Variables**: add all `VITE_FIREBASE_*` keys from `.env` for Production (and Preview/Development if needed).
4. Redeploy so Vite inlines the environment variables, then add your `.vercel.app` domain to **Firebase Authentication → Settings → Authorized domains**.
