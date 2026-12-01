import { createContext, useCallback, useMemo, useState, type ReactNode } from 'react';
import { googleLogout } from '@react-oauth/google';
import { isGoogleAuthConfigured } from '../lib/config';
import {
  clearAccountCreatedAt,
  clearStoredSession,
  decodeGoogleCredential,
  getOrCreateAccountCreatedAt,
  readStoredSession,
  writeStoredSession,
} from '../lib/session';
import type { AuthStatus, SessionUser } from '../types/auth';

export interface AuthContextValue {
  status: AuthStatus;
  user: SessionUser | null;
  /** True when `VITE_GOOGLE_CLIENT_ID` was provided at build time. */
  isConfigured: boolean;
  /** Reason the last sign-in attempt failed, if any. */
  sessionError: string | null;
  /** Validate and persist a Google credential. Returns false when rejected. */
  signIn: (credential: string) => boolean;
  /** Clear the local session and revoke Google's session hint. */
  signOut: () => void;
  /** Forget everything this app stored for the account, then sign out. */
  deleteAccountData: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  // Validate any persisted session during the first render so reloading never
  // flashes the login screen for a signed-in user.
  const [user, setUser] = useState<SessionUser | null>(() => readStoredSession());
  const [sessionError, setSessionError] = useState<string | null>(null);

  const signIn = useCallback((credential: string): boolean => {
    try {
      const claims = decodeGoogleCredential(credential);

      const nextUser: SessionUser = {
        id: claims.sub,
        name: claims.name,
        email: claims.email,
        picture: claims.picture ?? null,
        // Recorded on this app's first sign-in for the account; Google does not
        // expose the original Google Account creation date.
        accountCreatedAt: getOrCreateAccountCreatedAt(claims.sub),
      };

      if (!writeStoredSession(nextUser)) {
        setSessionError(
          'Your browser blocked local storage, so the session could not be saved. Allow site data and try again.',
        );
        return false;
      }

      setUser(nextUser);
      setSessionError(null);
      return true;
    } catch (error) {
      setSessionError(
        error instanceof Error ? error.message : 'Sign-in failed. Please try again.',
      );
      return false;
    }
  }, []);

  const signOut = useCallback((): void => {
    clearStoredSession();
    setUser(null);
    setSessionError(null);

    // Also clear Google's own session hint so the next sign-in asks which
    // account to use. Safe to call even when Google Identity Services never
    // loaded (for example when the client ID is missing).
    try {
      googleLogout();
    } catch {
      // Nothing to revoke when the GIS library is unavailable.
    }
  }, []);

  const deleteAccountData = useCallback((): void => {
    if (user) clearAccountCreatedAt(user.id);
    signOut();
  }, [signOut, user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status: user ? 'authenticated' : 'unauthenticated',
      user,
      isConfigured: isGoogleAuthConfigured,
      sessionError,
      signIn,
      signOut,
      deleteAccountData,
    }),
    [user, sessionError, signIn, signOut, deleteAccountData],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
