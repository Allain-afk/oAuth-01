import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { FirebaseError } from 'firebase/app';
import {
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { isFirebaseConfigured, missingFirebaseEnvVars } from '../lib/config';
import { auth, db, googleProvider } from '../lib/firebase';
import type { AuthStatus, SessionUser } from '../types/auth';

export interface AuthContextValue {
  status: AuthStatus;
  user: SessionUser | null;
  /** True when all required `VITE_FIREBASE_*` environment variables are set. */
  isConfigured: boolean;
  /** Names of any missing required `VITE_FIREBASE_*` environment variables. */
  missingEnvVars: readonly string[];
  /** True while a Google sign-in popup flow is in progress. */
  isSigningIn: boolean;
  /** Reason the last auth or account action failed, if any. */
  sessionError: string | null;
  /** Sign in with Google via Firebase Authentication. */
  signIn: () => Promise<boolean>;
  /** Sign out of Firebase Authentication. */
  signOut: () => Promise<void>;
  /** Delete stored Firestore vault data and the Firebase Auth user, then sign out. */
  deleteAccountData: () => Promise<boolean>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

function toSessionUser(fbUser: User): SessionUser {
  const creationTime = fbUser.metadata.creationTime;
  const parsedCreation = creationTime ? new Date(creationTime) : null;
  const accountCreatedAt =
    parsedCreation && !Number.isNaN(parsedCreation.getTime())
      ? parsedCreation.toISOString()
      : new Date().toISOString();

  return {
    id: fbUser.uid,
    name: fbUser.displayName?.trim() || fbUser.email || 'User',
    email: fbUser.email ?? '',
    picture: fbUser.photoURL ?? null,
    accountCreatedAt,
  };
}

function getReadableAuthError(error: unknown, fallback: string): string {
  if (!(error instanceof FirebaseError)) {
    return error instanceof Error ? error.message : fallback;
  }

  switch (error.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled. You can try again whenever you are ready.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in pop-up. Allow pop-ups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google sign-in in Firebase Authentication. Add it under Authentication > Settings > Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is not enabled in Firebase Authentication yet. Enable the Google provider in Firebase Console.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Firebase. Check your connection and try again.';
    default:
      return error.message || fallback;
  }
}

async function syncUserProfile(fbUser: User): Promise<void> {
  if (!db) return;

  try {
    const profileName = fbUser.displayName?.trim() || fbUser.email || 'User';
    await setDoc(
      doc(db, 'users', fbUser.uid),
      {
        email: fbUser.email ?? '',
        name: profileName,
        lastSignInAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch {
    // Best-effort sync: allow sign-in to succeed even if Firestore database
    // or security rules have not been provisioned in the console yet.
  }
}

async function deleteFirestoreUserData(uid: string): Promise<void> {
  if (!db) return;

  try {
    const [accountsSnapshot, passkeysSnapshot] = await Promise.all([
      getDocs(collection(db, 'users', uid, 'accounts')),
      getDocs(collection(db, 'users', uid, 'passkeys')),
    ]);
    const docsToDelete = [...accountsSnapshot.docs, ...passkeysSnapshot.docs];

    // Commit deletes in batches of 450 to stay safely below Firestore's 500-op limit.
    for (let i = 0; i < docsToDelete.length; i += 450) {
      const batch = writeBatch(db);
      for (const itemDoc of docsToDelete.slice(i, i + 450)) {
        batch.delete(itemDoc.ref);
      }
      await batch.commit();
    }

    await deleteDoc(doc(db, 'users', uid));
  } catch {
    // Best-effort cleanup in case Firestore is not yet enabled or is empty.
  }
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>(auth ? 'loading' : 'unauthenticated');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth) {
      setStatus('unauthenticated');
      setUser(null);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setUser(toSessionUser(fbUser));
        setStatus('authenticated');
        void syncUserProfile(fbUser);
      } else {
        setUser(null);
        setStatus('unauthenticated');
      }
    });

    return unsubscribe;
  }, []);

  const signIn = useCallback(async (): Promise<boolean> => {
    if (!auth) {
      setSessionError('Firebase Authentication is not configured.');
      return false;
    }

    if (isSigningIn) return false;

    setIsSigningIn(true);
    setSessionError(null);

    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (error) {
      setSessionError(getReadableAuthError(error, 'Google sign-in failed. Please try again.'));
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, [isSigningIn]);

  const signOut = useCallback(async (): Promise<void> => {
    setSessionError(null);
    if (!auth) {
      setUser(null);
      setStatus('unauthenticated');
      return;
    }

    try {
      await firebaseSignOut(auth);
    } catch (error) {
      setSessionError(getReadableAuthError(error, 'Sign-out failed. Please try again.'));
    }
  }, []);

  const deleteAccountData = useCallback(async (): Promise<boolean> => {
    if (!auth?.currentUser) {
      setUser(null);
      setStatus('unauthenticated');
      return true;
    }

    const currentUser = auth.currentUser;
    setSessionError(null);

    try {
      await deleteFirestoreUserData(currentUser.uid);

      try {
        await deleteUser(currentUser);
      } catch (error) {
        if (error instanceof FirebaseError && error.code === 'auth/requires-recent-login') {
          await reauthenticateWithPopup(currentUser, googleProvider);
          await deleteUser(currentUser);
        } else {
          throw error;
        }
      }

      return true;
    } catch (error) {
      setSessionError(
        getReadableAuthError(
          error,
          'Could not delete your account data right now. Please try again.',
        ),
      );
      return false;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isConfigured: isFirebaseConfigured,
      missingEnvVars: missingFirebaseEnvVars,
      isSigningIn,
      sessionError,
      signIn,
      signOut,
      deleteAccountData,
    }),
    [status, user, isSigningIn, sessionError, signIn, signOut, deleteAccountData],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
