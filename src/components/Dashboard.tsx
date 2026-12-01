import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { formatDate } from '../lib/format';
import { Avatar } from './Avatar';
import { BrandMark } from './BrandMark';

interface DetailRowProps {
  label: string;
  value: string;
  hint?: string;
}

function DetailRow({ label, value, hint }: DetailRowProps) {
  return (
    <div className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className="min-w-0 text-sm font-medium break-words text-slate-900 sm:text-right">
        {value}
        {hint ? <span className="mt-0.5 block text-xs font-normal text-slate-400">{hint}</span> : null}
      </dd>
    </div>
  );
}

export function Dashboard() {
  const { user, signOut, deleteAccountData } = useAuth();
  const [isDeletionDialogOpen, setDeletionDialogOpen] = useState(false);

  // Close the confirmation dialog with Escape, matching native modal behaviour.
  useEffect(() => {
    if (!isDeletionDialogOpen) return;

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setDeletionDialogOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isDeletionDialogOpen]);

  // App only renders the dashboard for an authenticated user; this narrows the type.
  if (!user) return null;

  const firstName = user.name.trim().split(/\s+/)[0] ?? user.name;

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-sm font-semibold text-slate-900">Very Safe Web</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm leading-tight font-medium text-slate-900">{user.name}</p>
              <p className="text-xs leading-tight text-slate-500">{user.email}</p>
            </div>
            <Avatar name={user.name} src={user.picture} size="sm" />
            <button
              type="button"
              onClick={signOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M3 4.75A1.75 1.75 0 0 1 4.75 3h4.5a.75.75 0 0 1 0 1.5h-4.5a.25.25 0 0 0-.25.25v10.5c0 .138.112.25.25.25h4.5a.75.75 0 0 1 0 1.5h-4.5A1.75 1.75 0 0 1 3 15.25V4.75Zm9.47 2.22a.75.75 0 0 1 1.06 0l3 3a.75.75 0 0 1 0 1.06l-3 3a.75.75 0 1 1-1.06-1.06l1.72-1.72H8.75a.75.75 0 0 1 0-1.5h5.44l-1.72-1.72a.75.75 0 0 1 0-1.06Z"
                  clipRule="evenodd"
                />
              </svg>
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Welcome, {firstName}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Here is the Google account you are signed in with.
        </p>

        <section
          aria-labelledby="profile-heading"
          className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/50"
        >
          <h2 id="profile-heading" className="sr-only">
            Profile summary
          </h2>

          <div className="flex items-center gap-4 border-b border-slate-100 px-6 py-6">
            <Avatar name={user.name} src={user.picture} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-slate-900">{user.name}</p>
              <p className="truncate text-sm text-slate-500">{user.email}</p>
            </div>
            <span className="ml-auto hidden shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Signed in
            </span>
          </div>

          <dl className="divide-y divide-slate-100">
            <DetailRow label="Name" value={user.name} />
            <DetailRow label="Email Address" value={user.email} />
            <DetailRow
              label="Account Creation Date"
              value={formatDate(user.accountCreatedAt)}
              hint="First sign-in recorded by this app"
            />
          </dl>

          <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-4">
            <p className="flex gap-2 text-xs leading-5 text-slate-500">
              <svg
                className="mt-0.5 size-4 shrink-0 text-slate-400"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.253a.25.25 0 0 1 .244.304l-.459 2.066A1.75 1.75 0 0 0 10.747 15H11a.75.75 0 0 0 0-1.5h-.253a.25.25 0 0 1-.244-.304l.459-2.066A1.75 1.75 0 0 0 9.253 9H9Z"
                  clipRule="evenodd"
                />
              </svg>
              <span>
                <span className="font-medium text-slate-600">About this date:</span> Google&rsquo;s
                standard profile response does not include the original Google Account creation
                date. This date is recorded when you first sign in to this app and is saved in this
                browser.
              </span>
            </p>
          </div>
        </section>

        <p className="mt-6 text-xs text-slate-400">
          Your session is stored locally in this browser. Logging out clears it.
        </p>

        <section
          aria-labelledby="deletion-heading"
          className="mt-8 rounded-2xl border border-red-200 bg-white px-6 py-6 shadow-sm shadow-red-100/60"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="deletion-heading" className="text-sm font-semibold text-slate-900">
                Account Deletion
              </h2>
              <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">
                Request removal of the name, email, profile picture and first sign-in date this app
                saved for you. Your Google Account itself is never affected.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDeletionDialogOpen(true)}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-white px-3 text-sm font-medium text-red-700 shadow-sm transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              Request account deletion
            </button>
          </div>
        </section>
      </main>

      {isDeletionDialogOpen ? (
        <div
          className="fixed inset-0 z-20 flex items-end justify-center bg-slate-900/50 p-4 backdrop-blur-sm sm:items-center"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDeletionDialogOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deletion-dialog-heading"
            aria-describedby="deletion-dialog-description"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2
              id="deletion-dialog-heading"
              className="text-base font-semibold tracking-tight text-slate-900"
            >
              Delete your account data?
            </h2>
            <p
              id="deletion-dialog-description"
              className="mt-2 text-sm leading-6 text-slate-500"
            >
              This app will forget your name, email, profile picture and first sign-in date, and
              sign you out. It only stores that data in this browser. Your Google Account and
              everything Google holds are not touched. This cannot be undone.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                autoFocus
                onClick={() => setDeletionDialogOpen(false)}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={deleteAccountData}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-red-600 px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
              >
                Delete my data
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
