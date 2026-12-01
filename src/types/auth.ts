/**
 * The authenticated user backed by Firebase Authentication.
 */
export interface SessionUser {
  /** Firebase Auth UID. */
  id: string;
  name: string;
  email: string;
  picture: string | null;
  /** ISO-8601 timestamp from Firebase Auth user creation metadata. */
  accountCreatedAt: string;
}

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
