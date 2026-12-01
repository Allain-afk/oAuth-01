/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Google OAuth 2.0 Web Client ID. Optional so the app can report a helpful error when unset. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
