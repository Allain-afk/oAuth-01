import { useEffect, useState, type ReactNode } from 'react';
import { GoogleLogin, type CredentialResponse } from '@react-oauth/google';
import { useAuth } from '../hooks/useAuth';
import { useGoogleIdentityReady } from '../hooks/useGoogleIdentityReady';

const CANCELLED_MESSAGE = 'Sign-in was cancelled. You can try again whenever you are ready.';

function Spinner() {
  return (
    <svg
      className="size-4 animate-spin text-slate-400"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path
        d="M22 12a10 10 0 0 0-10-10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex w-full items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-left text-sm leading-5 text-red-700"
    >
      <svg
        className="mt-0.5 size-4 shrink-0"
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
      >
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM9 5a1 1 0 1 1 2 0v5a1 1 0 1 1-2 0V5Zm1 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
          clipRule="evenodd"
        />
      </svg>
      <span>{children}</span>
    </div>
  );
}

export function LoginPage() {
  const { signIn, isConfigured, sessionError } = useAuth();
  const googleStatus = useGoogleIdentityReady(isConfigured);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const errorMessage = googleError ?? sessionError;

  // Google Identity Services opens the account chooser in a popup and does not
  // emit an error callback when the user simply closes it. The window loses
  // focus while the popup is open and regains it on close, so use that signal to
  // surface a cancellation message. A successful sign-in unmounts this page and
  // clears the pending timer.
  useEffect(() => {
    if (googleStatus !== 'ready') return;

    let popupWasOpened = false;
    let timer: number | undefined;

    const handleBlur = (): void => {
      popupWasOpened = true;
      setGoogleError(null);
    };

    const handleFocus = (): void => {
      if (!popupWasOpened) return;
      popupWasOpened = false;
      timer = window.setTimeout(() => {
        setGoogleError((current) => current ?? CANCELLED_MESSAGE);
      }, 700);
    };

    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [googleStatus]);

  const handleSuccess = (response: CredentialResponse): void => {
    setGoogleError(null);
    if (!response.credential) {
      setGoogleError('Google did not return an ID token. Please try again.');
      return;
    }
    // Validates the credential, stores the session and swaps in the dashboard.
    signIn(response.credential);
  };

  const handleError = (): void => {
    setGoogleError(
      'Google sign-in failed. This usually means the pop-up was blocked or this account is not allowed to use the app yet. Please try again.',
    );
  };

  let body: ReactNode;

  if (!isConfigured) {
    body = (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-left text-sm leading-6 text-amber-900">
        <p className="font-medium">Google sign-in is not configured</p>
        <p className="mt-1">
          Set{' '}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
            VITE_GOOGLE_CLIENT_ID
          </code>{' '}
          in your <code className="font-mono text-xs">.env</code> file and restart the dev server.
          On Vercel, add it under Project Settings &rarr; Environment Variables and redeploy.
        </p>
      </div>
    );
  } else if (googleStatus === 'loading') {
    body = (
      <div
        role="status"
        aria-live="polite"
        className="flex h-11 w-72 items-center justify-center gap-2 rounded-full border border-slate-200 bg-slate-50 text-sm text-slate-500"
      >
        <Spinner />
        Loading Google sign-in…
      </div>
    );
  } else if (googleStatus === 'unavailable') {
    body = (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-left text-sm leading-6 text-red-700">
        <p className="font-medium">Google sign-in could not load</p>
        <p className="mt-1">
          The Google Identity Services script was blocked or the network request failed. Check your
          connection, allow scripts from accounts.google.com, then reload the page.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-3 inline-flex h-9 items-center rounded-lg bg-red-600 px-3 text-sm font-medium text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
        >
          Reload page
        </button>
      </div>
    );
  } else {
    body = (
      <div className="flex w-full flex-col items-center gap-3">
        <GoogleLogin
          onSuccess={handleSuccess}
          onError={handleError}
          theme="outline"
          size="large"
          shape="pill"
          text="continue_with"
          width={320}
        />
        <p className="text-xs text-slate-500">Use the Google account you want to sign in with.</p>
      </div>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/50 sm:p-10">
          <div className="flex flex-col items-center text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-slate-900 text-lg font-semibold text-white">
              A
            </div>
            <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">
              Sign in to your account
            </h1>
            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
              Continue with Google to open your personal dashboard. Your name, email and profile
              picture are stored only in this browser.
            </p>
          </div>

          <div className="mt-8 flex flex-col items-center gap-4">
            {errorMessage ? <Alert>{errorMessage}</Alert> : null}
            {body}
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          Secured by Google Identity Services &middot; OAuth 2.0
        </p>
      </div>
    </main>
  );
}
