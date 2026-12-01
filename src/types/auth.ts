/**
 * Claims we read from the Google ID token (OpenID Connect profile).
 * Google's ID token also carries other fields (iss, aud, exp, ...) that this
 * client does not need; they are validated server-side when available.
 */
export interface GoogleIdTokenClaims {
  /** Stable Google account identifier. */
  sub: string;
  email: string;
  name: string;
  picture?: string;
  email_verified?: boolean | string;
  exp?: number;
  iat?: number;
}

/**
 * The authenticated user as persisted in this browser.
 *
 * `accountCreatedAt` is recorded locally by this app on the user's first
 * sign-in. Google's standard OpenID Connect profile payload does not include
 * the original Google account creation timestamp, so this value represents
 * "first seen by this app", not the date the Google Account was created.
 */
export interface SessionUser {
  /** Google account ID (`sub` claim). */
  id: string;
  name: string;
  email: string;
  picture: string | null;
  /** ISO-8601 timestamp of this app's first sign-in for the account. */
  accountCreatedAt: string;
}

export type AuthStatus = 'authenticated' | 'unauthenticated';
