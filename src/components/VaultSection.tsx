import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ToastTone } from '../hooks/useToasts';
import type {
  AccountCategory,
  AccountSecretPayload,
  DecryptedAccountEntry,
} from '../types/vault';
import { AccountCard } from './AccountCard';
import { AccountModal } from './AccountModal';
import { ButtonSpinner } from './ButtonSpinner';

interface VaultSectionProps {
  entries: DecryptedAccountEntry[];
  selectedCategory: 'All' | AccountCategory;
  showV1UpgradeBanner?: boolean;
  error: string | null;
  isBusy: boolean;
  onResetCategory: () => void;
  onOpenSecurity?: () => void;
  onNotify: (message: string, tone?: ToastTone) => void;
  onAddEntry: (payload: AccountSecretPayload) => Promise<boolean>;
  onUpdateEntry: (id: string, payload: AccountSecretPayload) => Promise<boolean>;
  onDeleteEntry: (id: string) => Promise<boolean>;
  onDeleteCorruptedEntries: () => Promise<number>;
}

const CLIPBOARD_CLEAR_MS = 30_000;

export function VaultSection({
  entries,
  selectedCategory,
  showV1UpgradeBanner = false,
  error,
  isBusy,
  onResetCategory,
  onOpenSecurity,
  onNotify,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onDeleteCorruptedEntries,
}: VaultSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedFeedback, setCopiedFeedback] = useState<{ id: string; field: 'user' | 'pass' } | null>(
    null,
  );

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DecryptedAccountEntry | null>(null);

  const [entryToDelete, setEntryToDelete] = useState<DecryptedAccountEntry | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement | null>(null);

  const [isDeleteCorruptedOpen, setIsDeleteCorruptedOpen] = useState(false);
  const deleteCorruptedDialogRef = useRef<HTMLDialogElement | null>(null);

  const searchInputId = useId();
  const deleteHeadingId = useId();
  const deleteDescId = useId();
  const deleteCorruptedHeadingId = useId();
  const deleteCorruptedDescId = useId();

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

  useEffect(() => {
    const dialog = deleteCorruptedDialogRef.current;
    if (!dialog) return;
    if (isDeleteCorruptedOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isDeleteCorruptedOpen]);

  const corruptedCount = useMemo(
    () => entries.filter((entry) => entry.corrupted).length,
    [entries],
  );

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
      onNotify(
        field === 'pass'
          ? 'Password copied (auto-clears in 30s while active).'
          : 'Username copied to clipboard.',
        'success',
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
      onNotify('Clipboard access was blocked by your browser.', 'error');
    }
  };

  const handleSaveEntry = async (
    payload: AccountSecretPayload,
    existingId?: string,
  ): Promise<boolean> => {
    if (existingId) {
      const ok = await onUpdateEntry(existingId, payload);
      if (ok) {
        window.setTimeout(() => onNotify(`Updated ${payload.service}.`, 'success'), 50);
      }
      return ok;
    }

    const ok = await onAddEntry(payload);
    if (ok) {
      window.setTimeout(() => onNotify(`Saved ${payload.service} to your vault.`, 'success'), 50);
    }
    return ok;
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (!entryToDelete) return;
    const serviceName = entryToDelete.service;
    const ok = await onDeleteEntry(entryToDelete.id);
    if (ok) {
      setEntryToDelete(null);
      window.setTimeout(() => onNotify(`Removed ${serviceName} from your vault.`, 'info'), 50);
    }
  };

  const handleConfirmDeleteCorrupted = async (): Promise<void> => {
    const removed = await onDeleteCorruptedEntries();
    if (removed > 0) {
      setIsDeleteCorruptedOpen(false);
      window.setTimeout(
        () =>
          onNotify(
            `Removed ${removed} unreadable ${removed === 1 ? 'entry' : 'entries'} from your vault.`,
            'info',
          ),
        50,
      );
    }
  };

  const headingTitle = selectedCategory === 'All' ? 'All Accounts' : selectedCategory;

  return (
    <div className="space-y-5">
      {/* Focused Workspace Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {headingTitle}
            </h1>
            <span className="inline-flex items-center rounded-full bg-slate-200/70 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              {filteredEntries.length}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            End-to-end encrypted in your browser and synced across devices.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingEntry(null);
            setIsEditorOpen(true);
          }}
          className="inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 sm:w-auto"
        >
          <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
          </svg>
          Add account
        </button>
      </div>

      {showV1UpgradeBanner && onOpenSecurity ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5">
            <span className="font-semibold">Upgrade recommended:</span> Upgrade to Vault v2 to
            enable an Emergency Recovery Key, Passkey biometric unlock, and a Passphrase Hint.
          </p>
          <button
            type="button"
            onClick={onOpenSecurity}
            className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-white px-3 text-xs font-medium text-amber-900 hover:bg-amber-100"
          >
            Upgrade in Security
          </button>
        </div>
      ) : null}

      {corruptedCount > 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-xs leading-5">
            <span className="font-semibold">
              {corruptedCount} {corruptedCount === 1 ? 'entry' : 'entries'} cannot be decrypted
            </span>{' '}
            with the current vault key. If you have an earlier JSON backup, restore it after
            clearing unreadable entries.
          </p>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setIsDeleteCorruptedOpen(true)}
            className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-lg border border-red-300 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-60"
          >
            Remove unreadable entries
          </button>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {/* Clean Search Bar + Active Category Reset Pill */}
      {entries.length > 0 ? (
        <search className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <label htmlFor={searchInputId} className="sr-only">
              Search saved accounts
            </label>
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
                clipRule="evenodd"
              />
            </svg>
            <input
              id={searchInputId}
              type="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search site, username, URL, or notes…"
              className="block min-h-11 w-full rounded-xl border border-slate-200 bg-white pr-16 pl-10 text-base text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:min-h-10 sm:text-sm"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                Clear
              </button>
            ) : null}
          </div>

          {selectedCategory !== 'All' ? (
            <button
              type="button"
              onClick={onResetCategory}
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <span>Category: {selectedCategory}</span>
              <span aria-hidden="true" className="text-slate-400">
                &times;
              </span>
            </button>
          ) : null}
        </search>
      ) : null}

      {/* Account Cards or Meaningful Empty States */}
      {entries.length === 0 ? (
        <div
          role="status"
          className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center"
        >
          <p className="text-sm font-semibold text-slate-900">Your vault is empty</p>
          <p className="mt-1 text-sm text-slate-500">
            Save your first login so you can securely check it from any device.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingEntry(null);
              setIsEditorOpen(true);
            }}
            className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-slate-900 px-4 text-sm font-medium text-white shadow-xs hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Add first account
          </button>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div
          role="status"
          className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center"
        >
          <p className="text-sm font-semibold text-slate-900">No matching accounts</p>
          <p className="mt-1 text-sm text-slate-500">
            Try another search term or switch back to All Accounts.
          </p>
          {selectedCategory !== 'All' || searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onResetCategory();
              }}
              className="mt-4 inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset filters
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEntries.map((entry) => (
            <AccountCard
              key={entry.id}
              entry={entry}
              isRevealed={Boolean(revealedIds[entry.id])}
              copiedField={copiedFeedback?.id === entry.id ? copiedFeedback.field : null}
              onToggleReveal={() =>
                setRevealedIds((prev) => ({
                  ...prev,
                  [entry.id]: !prev[entry.id],
                }))
              }
              onCopy={(field, value) => void handleCopy(entry.id, field, value)}
              onEdit={() => {
                setEditingEntry(entry);
                setIsEditorOpen(true);
              }}
              onDelete={() => setEntryToDelete(entry)}
            />
          ))}
        </div>
      )}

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
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleConfirmDelete()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-red-600 px-3.5 text-sm font-medium text-white shadow-xs hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-60"
          >
            {isBusy ? <ButtonSpinner /> : null}
            {isBusy ? 'Deleting…' : 'Delete account entry'}
          </button>
        </div>
      </dialog>

      {/* Remove all unreadable/corrupted entries native <dialog> */}
      <dialog
        ref={deleteCorruptedDialogRef}
        aria-labelledby={deleteCorruptedHeadingId}
        aria-describedby={deleteCorruptedDescId}
        onCancel={(event) => {
          if (isBusy) {
            event.preventDefault();
            return;
          }
          setIsDeleteCorruptedOpen(false);
        }}
        className="m-auto w-[min(100%-2rem,28rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h1
          id={deleteCorruptedHeadingId}
          className="text-base font-semibold tracking-tight text-slate-900"
        >
          Remove unreadable entries?
        </h1>
        <p id={deleteCorruptedDescId} className="mt-2 text-sm leading-6 text-slate-500">
          This will permanently delete the {corruptedCount} unreadable{' '}
          {corruptedCount === 1 ? 'entry' : 'entries'} from Cloud Firestore across all devices.
          This cannot be undone.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            autoFocus
            disabled={isBusy}
            onClick={() => setIsDeleteCorruptedOpen(false)}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleConfirmDeleteCorrupted()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-red-600 px-3.5 text-sm font-medium text-white shadow-xs hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-60"
          >
            {isBusy ? <ButtonSpinner /> : null}
            {isBusy ? 'Removing…' : 'Remove unreadable entries'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
