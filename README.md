# Very Safe Web

A React + Vite + TypeScript personal **Zero-Knowledge Saved Accounts Vault** backed by Firebase Authentication (Google Sign-In) and Cloud Firestore, styled with Tailwind CSS and ready to deploy on Vercel.

## Features

- **Firebase Authentication (Google Sign-In)** using `GoogleAuthProvider` and `signInWithPopup`, with automatic token refresh and multi-device session sync.
- **Zero-Knowledge Key-Wrapping Encryption (Vault v2)** via the browser Web Crypto API:
  - A random 256-bit `AES-256-GCM` Vault Key encrypts every account entry with a fresh 12-byte random IV.
  - **Master Passphrase** (`PBKDF2-SHA256`, `600,000` iterations) + optional **Passphrase Hint**.
  - **One-Time Emergency Recovery Key** (160-bit offline key) to unlock and reset a forgotten Master Passphrase without losing any entries.
  - **Passkey Biometric Unlock (`WebAuthn PRF` + `HKDF-SHA256`)** for supported devices/browsers, bound per domain.
  - **Memory-only unlock** that clears on logout/lock and **auto-locks after 10 minutes of inactivity**.
- **Responsive Sidebar + Swipeable Mobile Drawer** separating **All Accounts / Categories**, **Backup & Security**, and **Account & Profile**.
- **Saved Accounts Vault** synced in real time via Cloud Firestore (with persistent multi-tab offline cache), built-in password generator, masked password reveal, one-click copy (30s clipboard auto-clear), and encrypted JSON backup export/import.
- **Firestore Security Rules** ([firestore.rules](firestore.rules)) enforcing default-deny, verified-email owner-only access (`request.auth.uid == userId`), strict Vault v1/v2 + immutable passkey schema validation, and immutable `createdAt` timestamps.
- **Hardened Vercel Headers** in [vercel.json](vercel.json).
- **Strict TypeScript** (`strict: true`), no `any` in application code.

## Tech stack

| Concern    | Choice                                                       |
| ---------- | ------------------------------------------------------------ |
| Framework  | React 19 + Vite 7                                            |
| Language   | TypeScript 5.9 (`strict: true`)                              |
| Styling    | Tailwind CSS 4 (`@tailwindcss/vite`)                         |
| Auth       | Firebase Authentication (Google Sign-In)                     |
| Database   | Cloud Firestore (with persistent local cache)                |
| Encryption | Web Crypto (`AES-256-GCM`, `PBKDF2-SHA256`, `HKDF`, `WebAuthn PRF`) |
| Deployment | Vercel (static build with security headers & SPA rewrites)   |

## 1. Run locally

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Open `.env` and fill in your Firebase Web App config values from Firebase Console (**Project Settings → Your apps → Web app**), then run:

```bash
npm run dev
```

Other scripts:

```bash
npm run typecheck   # tsc -b
npm run build       # typecheck + production build into dist/
npm run preview     # serve the production build locally
```

## 2. Configure Firebase Console

1. **Authentication → Sign-in method**: enable **Google** and set a project support email.
2. **Authentication → Settings → Authorized domains**: confirm `localhost` is listed and add your Vercel production domain (without `https://`).
3. **Firestore Database**: create a database (Standard edition, Production mode) and publish [firestore.rules](firestore.rules) under **Firestore Database → Rules** (or run `npx firebase-tools deploy --only firestore:rules`).

## 3. Deploy to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket and import it in Vercel.
2. **Project Settings → Environment Variables**: add all `VITE_FIREBASE_*` keys from `.env` and redeploy.
3. Add your `.vercel.app` domain to **Firebase Authentication → Settings → Authorized domains**.
