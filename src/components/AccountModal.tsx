import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { generateStrongPassword } from '../lib/crypto';
import {
  ACCOUNT_CATEGORIES,
  type AccountCategory,
  type AccountSecretPayload,
  type DecryptedAccountEntry,
} from '../types/vault';
import { ButtonSpinner } from './ButtonSpinner';

interface AccountModalProps {
  isOpen: boolean;
  entry: DecryptedAccountEntry | null;
  isBusy: boolean;
  onClose: () => void;
  onSave: (payload: AccountSecretPayload, existingId?: string) => Promise<boolean>;
}

const MAX_NOTES_LENGTH = 4000;

export function AccountModal({
  isOpen,
  entry,
  isBusy,
  onClose,
  onSave,
}: AccountModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [service, setService] = useState('');
  const [category, setCategory] = useState<AccountCategory>('Personal');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [justGenerated, setJustGenerated] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const generateTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (generateTimerRef.current !== undefined) window.clearTimeout(generateTimerRef.current);
    };
  }, []);

  const headingId = useId();
  const serviceId = useId();
  const categoryId = useId();
  const usernameId = useId();
  const passwordId = useId();
  const urlId = useId();
  const notesId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setService(entry?.service ?? '');
      setCategory(entry?.category ?? 'Personal');
      setUsername(entry?.username ?? '');
      setPassword(entry?.password ?? '');
      setUrl(entry?.url ?? '');
      setNotes(entry?.notes ?? '');
      setShowPassword(false);
      setJustGenerated(false);
      setFormError(null);

      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, entry]);

  const isEditing = Boolean(entry);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const trimmedService = service.trim();
    const trimmedUsername = username.trim();

    if (!trimmedService) {
      setFormError('Enter a service or site name (e.g., GitHub, Gmail).');
      return;
    }
    if (!trimmedUsername) {
      setFormError('Enter the username or email used for this account.');
      return;
    }
    if (!password) {
      setFormError('Enter or generate a password for this account.');
      return;
    }

    const ok = await onSave(
      {
        service: trimmedService,
        category,
        username: trimmedUsername,
        password,
        url: url.trim(),
        notes: notes.trim(),
      },
      entry?.id,
    );

    if (ok) {
      onClose();
    }
  };

  const isOutsideRect = (clientX: number, clientY: number, element: HTMLElement): boolean => {
    const rect = element.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onCancel={(event) => {
        if (isBusy) {
          event.preventDefault();
          return;
        }
        onClose();
      }}
      onPointerDown={(event) => {
        const dialog = dialogRef.current;
        pressedOutsideRef.current = dialog ? isOutsideRect(event.clientX, event.clientY, dialog) : false;
      }}
      onPointerUp={(event) => {
        const dialog = dialogRef.current;
        if (
          !isBusy &&
          pressedOutsideRef.current &&
          dialog &&
          isOutsideRect(event.clientX, event.clientY, dialog)
        ) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className="m-auto w-[min(100%-2rem,34rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="flex max-h-[88dvh] flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h1 id={headingId} className="text-base font-semibold tracking-tight text-slate-900">
            {isEditing ? 'Edit saved account' : 'Add account to vault'}
          </h1>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50"
          >
            <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {formError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor={serviceId} className="block text-sm font-medium text-slate-700">
                Service / Website <span aria-hidden="true">*</span>
              </label>
              <input
                id={serviceId}
                name="service"
                type="text"
                autoFocus
                required
                maxLength={120}
                value={service}
                onChange={(event) => setService(event.target.value)}
                placeholder="e.g., GitHub, Netflix, Bank"
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor={categoryId} className="block text-sm font-medium text-slate-700">
                Category
              </label>
              <select
                id={categoryId}
                name="category"
                value={category}
                onChange={(event) => setCategory(event.target.value as AccountCategory)}
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none sm:text-sm"
              >
                {ACCOUNT_CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={usernameId} className="block text-sm font-medium text-slate-700">
              Username or Email <span aria-hidden="true">*</span>
            </label>
            <input
              id={usernameId}
              name="username"
              type="text"
              required
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="name@example.com or handle"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={passwordId} className="block text-sm font-medium text-slate-700">
                Password <span aria-hidden="true">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setPassword(generateStrongPassword(20));
                  setShowPassword(true);
                  setJustGenerated(true);
                  if (generateTimerRef.current !== undefined) {
                    window.clearTimeout(generateTimerRef.current);
                  }
                  generateTimerRef.current = window.setTimeout(() => setJustGenerated(false), 1500);
                }}
                className={`rounded-md px-2 py-0.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                  justGenerated
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-700 underline decoration-slate-300 underline-offset-2 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {justGenerated ? 'Generated ✓' : 'Generate strong password'}
              </button>
            </div>
            <div className="relative mt-1.5">
              <input
                id={passwordId}
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={512}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter or generate a password"
                className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-20 pl-3.5 font-mono text-base text-slate-900 shadow-xs placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor={urlId} className="block text-sm font-medium text-slate-700">
              Website URL <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id={urlId}
              name="url"
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={500}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor={notesId} className="block text-sm font-medium text-slate-700">
                Notes <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <span className="text-xs text-slate-400">
                {notes.length}/{MAX_NOTES_LENGTH}
              </span>
            </div>
            <textarea
              id={notesId}
              name="notes"
              rows={3}
              maxLength={MAX_NOTES_LENGTH}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Backup codes, 2FA method, login hint (e.g., Signed in with Google)..."
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isBusy}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isBusy ? <ButtonSpinner /> : null}
            {isBusy ? 'Encrypting & saving…' : isEditing ? 'Save changes' : 'Save encrypted'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
