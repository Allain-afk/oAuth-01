/**
 * Google OAuth 2.0 Web Client ID, injected at build time from
 * `VITE_GOOGLE_CLIENT_ID`. It is never hardcoded in source.
 *
 * Vite inlines `import.meta.env.*` values during the build, so the variable
 * must be present both locally (`.env`) and in the Vercel project settings.
 */
export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

/** Whether a client ID is available for rendering the Google sign-in button. */
export const isGoogleAuthConfigured = GOOGLE_CLIENT_ID.length > 0;
