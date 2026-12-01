import type { ReactNode } from 'react';
import { useAuth } from '../hooks/useAuth';
import { BrandMark } from './BrandMark';

function Spinner() {
  return (
    <svg
      className="size-4 animate-spin text-slate-500"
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

function GoogleIcon() {
  return (
    <svg className="size-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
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
  const { signIn, isConfigured, missingEnvVars, isSigningIn, sessionError } = useAuth();

  let body: ReactNode;

  if (!isConfigured) {
    body = (
      <div className="w-full rounded-xl border border-amber-200 bg-amber-50 p-4 text-left text-sm leading-6 text-amber-900">
        <p className="font-medium">Firebase configuration is missing</p>
        <p className="mt-1">
          Set the following variables in your <code className="font-mono text-xs">.env</code> file
          (and in Vercel Project Settings &rarr; Environment Variables), then restart or redeploy:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-xs">
          {missingEnvVars.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </div>
    );
  } else {
    body = (
      <div className="flex w-full flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => void signIn()}
          disabled={isSigningIn}
          className="inline-flex h-11 w-full max-w-xs items-center justify-center gap-3 rounded-full border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSigningIn ? <Spinner /> : <GoogleIcon />}
          <span>{isSigningIn ? 'Signing in with Google…' : 'Continue with Google'}</span>
        </button>
        <p className="text-xs text-slate-500">
          Use your Google account to access your multi-device dashboard.
        </p>
      </div>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/50 sm:p-10">
          <div className="flex flex-col items-center text-center">
            <BrandMark size="lg" />
            <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">
              Sign in to Very Safe Web
            </h1>
            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
              Continue with Google to open your personal dashboard and sync across your devices.
            </p>
          </div>

          <div className="mt-8 flex flex-col items-center gap-4">
            {sessionError ? <Alert>{sessionError}</Alert> : null}
            {body}
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          Secured by Firebase Authentication &middot; Google Sign-In
        </p>
      </div>
    </main>
  );
}
