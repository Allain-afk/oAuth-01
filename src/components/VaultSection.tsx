import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { ImportBackupResult } from '../hooks/useVault';
import { formatDate } from '../lib/format';
import {
  ACCOUNT_CATEGORIES,
  type AccountCategory,
  type AccountSecretPayload,
  type DecryptedAccountEntry,
  type EncryptedVaultBackup,
} from '../types/vault';
import { AccountModal } from './AccountModal';

interface VaultSectionProps {
  entries: DecryptedAccountEntry[];
  error: string | null;
  isBusy: boolean;
  onAddEntry: (payload: AccountSecretPayload) => Promise<boolean>;
  onUpdateEntry: (id: string, payload: AccountSecretPayload) => Promise<boolean>;
  onDeleteEntry: (id: string) => Promise<boolean>;
  onLockVault: () => void;
  onExportBackup: () => EncryptedVaultBackup | null;
  onImportBackup: (rawBackup: unknown, backupPassphrase?: string) => Promise<ImportBackupResult>;
}

const CLIPBOARD_CLEAR_MS = 30_000;

function toSafeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function VaultSection({
  entries,
  error,
  isBusy,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onLockVault,
  onExportBackup,
  onImportBackup,
}: VaultSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | AccountCategory>('All');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedFeedback, setCopiedFeedback] = useState<{ id: string; field: 'user' | 'pass' } | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Add / edit modal state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DecryptedAccountEntry | null>(null);

  // Delete entry confirmation modal state
  const [entryToDelete, setEntryToDelete] = useState<DecryptedAccountEntry | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement | null>(null);

  // Backup import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackupData, setPendingBackupData] = useState<unknown>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupError, setBackupError] = useState<string | null>(null);

  const searchInputId = useId();
  const deleteHeadingId = useId();
  const deleteDescId = useId();
  const backupPassId = useId();

  const clipboardTimerRef = useRef<number | undefined>(undefined);
  const copyFeedbackTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (clipboardTimerRef.current !== undefined) window.clearTimeout(clipboardTimerRef.current);
      if (copyFeedbackTimerRef.current !== undefined) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (entryToDelete) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [entryToDelete]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (selectedCategory !== 'All' && entry.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        entry.service.toLowerCase().includes(q) ||
        entry.username.toLowerCase().includes(q) ||
        entry.url.toLowerCase().includes(q) ||
        entry.notes.toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery, selectedCategory]);

  const handleCopy = async (id: string, field: 'user' | 'pass', value: string): Promise<void> => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedFeedback({ id, field });
      setStatusMessage(
        field === 'pass'
          ? 'Password copied to clipboard (auto-clears in 30s while this tab is active).'
          : 'Username copied to clipboard.',
      );

      if (copyFeedbackTimerRef.current !== undefined) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        setCopiedFeedback(null);
      }, 2500);

      if (field === 'pass') {
        if (clipboardTimerRef.current !== undefined) {
          window.clearTimeout(clipboardTimerRef.current);
        }
        clipboardTimerRef.current = window.setTimeout(() => {
          if (!document.hasFocus()) return;
          void navigator.clipboard
            .readText()
            .then((current) => {
              if (current === value) {
                return navigator.clipboard.writeText('');
              }
              return undefined;
            })
            .catch(() => {
              // Clipboard read permission may be denied; skip silent clear.
            });
        }, CLIPBOARD_CLEAR_MS);
      }
    } catch {
      setStatusMessage('Clipboard access was blocked by your browser.');
    }
  };

  const handleSaveEntry = async (
    payload: AccountSecretPayload,
    existingId?: string,
  ): Promise<boolean> => {
    if (existingId) {
      return onUpdateEntry(existingId, payload);
    }
    return onAddEntry(payload);
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!entryToDelete) return;
    const ok = await onDeleteEntry(entryToDelete.id);
    if (ok) {
      setEntryToDelete(null);
    }
  };

  const handleExport = (): void => {
    const backup = onExportBackup();
    if (!backup) return;

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `very-safe-web-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
    setStatusMessage(`Exported encrypted backup (${backup.entries.length} entries).`);
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBackupError(null);
    setPendingBackupData(null);
    setBackupPassphrase('');

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const result = await onImportBackup(parsed);
      if (result.needsPassphrase) {
        setPendingBackupData(parsed);
        if (result.error) setBackupError(result.error);
        return;
      }
      if (result.error) {
        setBackupError(result.error);
        return;
      }
      setStatusMessage(`Imported ${result.imported} encrypted account(s) into your vault.`);
    } catch {
      setBackupError('Could not read that file. Choose a valid JSON backup.');
    }
  };

  const handleImportWithPassphrase = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!pendingBackupData) return;

    setBackupError(null);
    const result = await onImportBackup(pendingBackupData, backupPassphrase);
    if (result.error) {
      setBackupError(result.error);
      return;
    }

    setPendingBackupData(null);
    setBackupPassphrase('');
    setStatusMessage(`Imported ${result.imported} encrypted account(s) into your vault.`);
  };

  return (
    <section
      aria-labelledby="vault-heading"
      className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/50"
    >
      {/* Vault header & actions */}
      <div className="flex flex-col gap-4 border-b border-slate-100 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 id="vault-heading" className="text-base font-semibold text-slate-900">
              Saved Accounts Vault
            </h2>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              {entries.length} {entries.length === 1 ? 'account' : 'accounts'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            End-to-end encrypted in your browser &middot; synced across your devices
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingEntry(null);
              setIsEditorOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
            </svg>
            Add account
          </button>

          <button
            type="button"
            disabled={entries.length === 0}
            onClick={handleExport}
            className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Export backup
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50"
          >
            Import
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(event) => void handleFileSelected(event)}
            className="sr-only"
          />

          <button
            type="button"
            onClick={onLockVault}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                clipRule="evenodd"
              />
            </svg>
            Lock
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {error ? (
        <div role="alert" className="mx-6 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {backupError ? (
        <div role="alert" className="mx-6 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {backupError}
        </div>
      ) : null}

      {pendingBackupData ? (
        <form
          onSubmit={(event) => void handleImportWithPassphrase(event)}
          className="mx-6 mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <p className="text-sm font-medium text-slate-900">
            Enter the Master Passphrase used when this backup was created
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label htmlFor={backupPassId} className="sr-only">
              Backup Master Passphrase
            </label>
            <input
              id={backupPassId}
              type="password"
              required
              value={backupPassphrase}
              onChange={(event) => setBackupPassphrase(event.target.value)}
              placeholder="Backup passphrase"
              className="min-h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              Decrypt & import
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingBackupData(null);
                setBackupPassphrase('');
                setBackupError(null);
              }}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <div aria-live="polite" className="sr-only">
        {statusMessage ?? ''}
      </div>
      {statusMessage ? (
        <div className="mx-6 mt-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="font-medium text-emerald-900 underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Search & Category filters */}
      {entries.length > 0 ? (
        <search className="border-b border-slate-100 bg-slate-50/50 px-6 py-4">
          <div className="flex flex-col gap-3">
            <div>
              <label htmlFor={searchInputId} className="sr-only">
                Search saved accounts
              </label>
              <input
                id={searchInputId}
                type="search"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search by site, username, email, URL, or notes…"
                className="block min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
              {(['All', ...ACCOUNT_CATEGORIES] as const).map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        </search>
      ) : null}

      {/* Entries list */}
      <div className="divide-y divide-slate-100">
        {entries.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">No saved accounts yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Add your first login so you can securely check it from any of your devices.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingEntry(null);
                setIsEditorOpen(true);
              }}
              className="mt-4 inline-flex h-10 items-center rounded-xl bg-slate-900 px-4 text-sm font-medium text-white shadow-xs hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Add first account
            </button>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-900">No matching accounts</p>
            <p className="mt-1 text-sm text-slate-500">
              Try a different search term or reset the category filter.
            </p>
          </div>
        ) : (
          filteredEntries.map((entry) => {
            const isRevealed = Boolean(revealedIds[entry.id]);
            const safeUrl = toSafeHttpUrl(entry.url);
            const isUserCopied =
              copiedFeedback?.id === entry.id && copiedFeedback.field === 'user';
            const isPassCopied =
              copiedFeedback?.id === entry.id && copiedFeedback.field === 'pass';

            return (
              <article key={entry.id} className="px-6 py-5 transition-colors hover:bg-slate-50/50">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{entry.service}</h3>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                        {entry.category}
                      </span>
                      {entry.corrupted ? (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                          Decryption failed
                        </span>
                      ) : null}
                    </div>
                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-block max-w-full truncate text-xs text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-800"
                      >
                        {safeUrl}
                      </a>
                    ) : entry.url ? (
                      <p className="mt-0.5 truncate text-xs text-slate-400">{entry.url}</p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={entry.corrupted}
                      onClick={() => {
                        setEditingEntry(entry);
                        setIsEditorOpen(true);
                      }}
                      className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryToDelete(entry)}
                      className="inline-flex h-8 items-center rounded-lg border border-red-200 bg-white px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {!entry.corrupted ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                          Username / Email
                        </p>
                        <p className="truncate text-sm font-medium text-slate-900">
                          {entry.username}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(entry.id, 'user', entry.username)}
                        className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                      >
                        {isUserCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                          Password
                        </p>
                        <p className="truncate font-mono text-sm text-slate-900">
                          {isRevealed ? entry.password : '••••••••••••'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          aria-pressed={isRevealed}
                          aria-label={isRevealed ? `Hide password for ${entry.service}` : `Show password for ${entry.service}`}
                          onClick={() =>
                            setRevealedIds((prev) => ({
                              ...prev,
                              [entry.id]: !prev[entry.id],
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                        >
                          {isRevealed ? 'Hide' : 'Show'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(entry.id, 'pass', entry.password)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                        >
                          {isPassCopied ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {entry.notes ? (
                  <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 whitespace-pre-wrap text-slate-600">
                    {entry.notes}
                  </p>
                ) : null}

                <p className="mt-2.5 text-[11px] text-slate-400">
                  Updated {formatDate(entry.updatedAt)}
                </p>
              </article>
            );
          })
        )}
      </div>

      {/* Add / Edit modal */}
      <AccountModal
        isOpen={isEditorOpen}
        entry={editingEntry}
        isBusy={isBusy}
        onClose={() => {
          setIsEditorOpen(false);
          setEditingEntry(null);
        }}
        onSave={handleSaveEntry}
      />

      {/* Delete entry confirmation native <dialog> */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby={deleteHeadingId}
        aria-describedby={deleteDescId}
        onCancel={(event) => {
          if (isBusy) {
            event.preventDefault();
            return;
          }
          setEntryToDelete(null);
        }}
        className="m-auto w-[min(100%-2rem,28rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h1 id={deleteHeadingId} className="text-base font-semibold tracking-tight text-slate-900">
          Delete saved account?
        </h1>
        <p id={deleteDescId} className="mt-2 text-sm leading-6 text-slate-500">
          Remove <span className="font-medium text-slate-800">{entryToDelete?.service}</span> from
          your encrypted vault across all devices? This cannot be undone.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            autoFocus
            disabled={isBusy}
            onClick={() => setEntryToDelete(null)}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleConfirmDelete()}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-red-600 px-3.5 text-sm font-medium text-white shadow-xs hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-60"
          >
            {isBusy ? 'Deleting…' : 'Delete account entry'}
          </button>
        </div>
      </dialog>
    </section>
  );
}
