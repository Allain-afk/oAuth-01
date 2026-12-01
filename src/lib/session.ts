import type { GoogleIdTokenClaims, SessionUser } from '../types/auth';

/**
 * Key for the active session. Cleared on logout.
 * The per-account "first sign-in" index lives under a separate key so the
 * Account Creation Date survives a logout/sign-in cycle.
 */
const SESSION_KEY = 'oauth-dashboard.session.v1';
const ACCOUNT_CREATED_AT_KEY = 'oauth-dashboard.account-created-at.v1';

type AccountCreatedAtIndex = Record<string, string>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Decode a Google ID token (JWT) payload.
 *
 * The signature is verified by Google when the token is issued; this client
 * only decodes the profile claims it displays. Never trust these values for
 * server-side authorization - verify the token on a backend instead.
 */
export function decodeGoogleCredential(credential: string): GoogleIdTokenClaims {
  const segments = credential.split('.');
  if (segments.length !== 3) {
    throw new Error('Google returned a malformed credential. Please try again.');
  }

  const payloadSegment = segments[1];
  if (!payloadSegment) {
    throw new Error('Google returned a malformed credential. Please try again.');
  }

  let payload: unknown;
  try {
    const base64 = payloadSegment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    payload = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new Error('Google returned a credential that could not be read. Please try again.');
  }

  if (!isRecord(payload)) {
    throw new Error('Google returned an unexpected profile. Please try again.');
  }

  const { sub, email, name, picture, email_verified: emailVerified, exp, iat } = payload;

  if (!isNonEmptyString(sub) || !isNonEmptyString(email) || !isNonEmptyString(name)) {
    throw new Error('Your Google profile is missing required details (name or email).');
  }

  if (typeof exp === 'number' && exp * 1000 <= Date.now()) {
    throw new Error('The Google sign-in credential has expired. Please try again.');
  }

  return {
    sub,
    email,
    name,
    picture: isNonEmptyString(picture) ? picture : undefined,
    email_verified: typeof emailVerified === 'boolean' ? emailVerified : undefined,
    exp: typeof exp === 'number' ? exp : undefined,
    iat: typeof iat === 'number' ? iat : undefined,
  };
}

function isSessionUser(value: unknown): value is SessionUser {
  if (!isRecord(value)) return false;

  const { id, name, email, picture, accountCreatedAt } = value;

  return (
    isNonEmptyString(id) &&
    isNonEmptyString(name) &&
    isNonEmptyString(email) &&
    (picture === null || typeof picture === 'string') &&
    typeof accountCreatedAt === 'string' &&
    !Number.isNaN(Date.parse(accountCreatedAt))
  );
}

/** Read and validate a persisted session. Invalid or corrupted data is removed. */
export function readStoredSession(): SessionUser | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isSessionUser(parsed)) {
      window.localStorage.removeItem(SESSION_KEY);
      return null;
    }

    return parsed;
  } catch {
    // Storage can be unavailable (disabled site data, private mode, quota).
    return null;
  }
}

/** Persist the session. Returns false when the browser refuses the write. */
export function writeStoredSession(user: SessionUser): boolean {
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clean up if storage is unavailable.
  }
}

function readAccountCreatedAtIndex(): AccountCreatedAtIndex {
  try {
    const raw = window.localStorage.getItem(ACCOUNT_CREATED_AT_KEY);
    if (!raw) return {};

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};

    const index: AccountCreatedAtIndex = {};
    for (const [accountId, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) {
        index[accountId] = value;
      }
    }
    return index;
  } catch {
    return {};
  }
}

/**
 * Return the timestamp this app first saw the Google account, creating it on
 * first sign-in.
 *
 * Google's standard OpenID Connect profile payload does not include the
 * user's original Google Account creation timestamp, so this value is an
 * app-local approximation and is labelled as such in the UI.
 */
export function getOrCreateAccountCreatedAt(accountId: string): string {
  const index = readAccountCreatedAtIndex();
  const existing = index[accountId];
  if (existing) return existing;

  const createdAt = new Date().toISOString();
  try {
    window.localStorage.setItem(
      ACCOUNT_CREATED_AT_KEY,
      JSON.stringify({ ...index, [accountId]: createdAt }),
    );
  } catch {
    // If storage is blocked the session write will fail too and the login
    // screen will surface the error; the in-memory timestamp still works.
  }
  return createdAt;
}

/** Remove the first-sign-in timestamp this app recorded for an account. */
export function clearAccountCreatedAt(accountId: string): void {
  const index = readAccountCreatedAtIndex();
  if (!(accountId in index)) return;

  delete index[accountId];
  try {
    window.localStorage.setItem(ACCOUNT_CREATED_AT_KEY, JSON.stringify(index));
  } catch {
    // The session is cleared separately; a stale timestamp alone is harmless.
  }
}
