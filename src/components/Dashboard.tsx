import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useVault } from '../hooks/useVault';
import { formatDate } from '../lib/format';
import { Avatar } from './Avatar';
import { BrandMark } from './BrandMark';
import { VaultGate } from './VaultGate';
import { VaultSection } from './VaultSection';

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
  const { user, signOut, deleteAccountData, sessionError } = useAuth();
  const vault = useVault(user);

  const [isDeletionDialogOpen, setDeletionDialogOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const deletionDialogRef = useRef<HTMLDialogElement | null>(null);
  const deleteHeadingId = useId();
  const deleteDescId = useId();

  useEffect(() => {
    const dialog = deletionDialogRef.current;
    if (!dialog) return;

    if (isDeletionDialogOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isDeletionDialogOpen]);

  // App only renders the dashboard for an authenticated user; this narrows the type.
  if (!user) return null;

  const firstName = user.name.trim().split(/\s+/)[0] ?? user.name;

  const handleSignOut = async (): Promise<void> => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      vault.lockVault();
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleDeleteAccount = async (): Promise<void> => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      const deleted = await deleteAccountData();
      if (deleted) {
        setDeletionDialogOpen(false);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-sm font-semibold text-slate-900">Very Safe Web</span>
            {vault.status === 'unlocked' ? (
              <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                Vault unlocked
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm leading-tight font-medium text-slate-900">{user.name}</p>
              <p className="text-xs leading-tight text-slate-500">{user.email}</p>
            </div>
            <Avatar name={user.name} src={user.picture} size="sm" />
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={isSigningOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M3 4.75A1.75 1.75 0 0 1 4.75 3h4.5a.75.75 0 0 1 0 1.5h-4.5a.25.25 0 0 0-.25.25v10.5c0 .138.112.25.25.25h4.5a.75.75 0 0 1 0 1.5h-4.5A1.75 1.75 0 0 1 3 15.25V4.75Zm9.47 2.22a.75.75 0 0 1 1.06 0l3 3a.75.75 0 0 1 0 1.06l-3 3a.75.75 0 1 1-1.06-1.06l1.72-1.72H8.75a.75.75 0 0 1 0-1.5h5.44l-1.72-1.72a.75.75 0 0 1 0-1.06Z"
                  clipRule="evenodd"
                />
              </svg>
              {isSigningOut ? 'Logging out…' : 'Logout'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Welcome, {firstName}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Access your encrypted accounts across any device where you sign in with Google.
        </p>

        {/* Saved Accounts Vault */}
        {vault.status === 'unlocked' ? (
          <VaultSection
            entries={vault.entries}
            error={vault.error}
            isBusy={vault.isBusy}
            onAddEntry={vault.addEntry}
            onUpdateEntry={vault.updateEntry}
            onDeleteEntry={vault.deleteEntry}
            onLockVault={() => vault.lockVault('Vault locked.')}
            onExportBackup={vault.exportEncryptedBackup}
            onImportBackup={vault.importEncryptedBackup}
          />
        ) : (
          <VaultGate
            status={vault.status}
            error={vault.error}
            notice={vault.notice}
            isBusy={vault.isBusy}
            onRetry={vault.reloadVaultMeta}
            onSetup={vault.setupVault}
            onUnlock={vault.unlockVault}
          />
        )}

        {/* Profile Summary */}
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
              label="Account Created"
              value={formatDate(user.accountCreatedAt)}
              hint="Synced across devices via Firebase Authentication"
            />
          </dl>
        </section>

        {/* Account Deletion */}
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
                Permanently remove your profile, stored vault entries, and Firebase account for this
                app. Your Google Account itself is never affected.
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

      <dialog
        ref={deletionDialogRef}
        aria-labelledby={deleteHeadingId}
        aria-describedby={deleteDescId}
        onCancel={(event) => {
          if (isDeleting) {
            event.preventDefault();
            return;
          }
          setDeletionDialogOpen(false);
        }}
        className="m-auto w-[min(100%-2rem,28rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h1
          id={deleteHeadingId}
          className="text-base font-semibold tracking-tight text-slate-900"
        >
          Delete your account data?
        </h1>
        <p id={deleteDescId} className="mt-2 text-sm leading-6 text-slate-500">
          This app will permanently delete your Firebase user record and any saved vault entries,
          then sign you out. Your Google Account and everything Google holds are not touched. This
          cannot be undone.
        </p>
        {sessionError ? (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {sessionError}
          </p>
        ) : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            autoFocus
            disabled={isDeleting}
            onClick={() => setDeletionDialogOpen(false)}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => void handleDeleteAccount()}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-red-600 px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDeleting ? 'Deleting…' : 'Delete my data'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
