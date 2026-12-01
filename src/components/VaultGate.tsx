import { useId, useState, type FormEvent } from 'react';
import { evaluatePassphraseStrength, MIN_PASSPHRASE_LENGTH } from '../lib/crypto';
import type { VaultStatus } from '../types/vault';

interface VaultGateProps {
  status: Exclude<VaultStatus, 'unlocked'>;
  error: string | null;
  notice: string | null;
  isBusy: boolean;
  onRetry: () => Promise<void>;
  onSetup: (passphrase: string) => Promise<boolean>;
  onUnlock: (passphrase: string) => Promise<boolean>;
}

const STRENGTH_BAR_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'w-0 bg-slate-200',
  1: 'w-1/4 bg-red-500',
  2: 'w-2/4 bg-amber-500',
  3: 'w-3/4 bg-emerald-500',
  4: 'w-full bg-emerald-600',
};

export function VaultGate({
  status,
  error,
  notice,
  isBusy,
  onRetry,
  onSetup,
  onUnlock,
}: VaultGateProps) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const passphraseId = useId();
  const confirmId = useId();
  const helpId = useId();

  const displayedError = localError ?? error;
  const strength = evaluatePassphraseStrength(passphrase);

  const handleSetupSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);

    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      setLocalError(`Master Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
      return;
    }

    if (passphrase !== confirmPassphrase) {
      setLocalError('Passphrases do not match. Check both fields and try again.');
      return;
    }

    const ok = await onSetup(passphrase);
    if (ok) {
      setPassphrase('');
      setConfirmPassphrase('');
    }
  };

  const handleUnlockSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);

    if (!passphrase) {
      setLocalError('Enter your Master Passphrase to unlock your vault.');
      return;
    }

    const ok = await onUnlock(passphrase);
    if (ok) {
      setPassphrase('');
    }
  };

  if (status === 'loading') {
    return (
      <section
        aria-label="Accounts vault loading"
        className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm shadow-slate-200/50"
      >
        <div role="status" aria-live="polite" className="flex items-center gap-3 text-sm text-slate-600">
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
          Loading your encrypted vault…
        </div>
      </section>
    );
  }

  if (status === 'error') {
    return (
      <section
        aria-label="Accounts vault error"
        className="mt-8 rounded-2xl border border-red-200 bg-white p-6 shadow-sm shadow-red-100/60"
      >
        <h2 className="text-base font-semibold text-slate-900">Unable to load your vault</h2>
        <p role="alert" className="mt-2 text-sm leading-6 text-red-700">
          {error ?? 'Could not connect to Cloud Firestore.'}
        </p>
        <button
          type="button"
          onClick={() => void onRetry()}
          className="mt-4 inline-flex h-10 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          Retry connection
        </button>
      </section>
    );
  }

  const isSetup = status === 'needs-setup';

  return (
    <section
      aria-labelledby="vault-gate-heading"
      className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/50"
    >
      <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-5">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
            <svg className="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <div>
            <h2 id="vault-gate-heading" className="text-base font-semibold text-slate-900">
              {isSetup ? 'Create your Master Passphrase' : 'Unlock your Saved Accounts Vault'}
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              {isSetup
                ? 'Your saved usernames and passwords are encrypted in your browser before syncing across devices. Only this passphrase can decrypt them.'
                : 'Enter your Master Passphrase to decrypt your saved usernames and passwords in memory on this device.'}
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={(event) => void (isSetup ? handleSetupSubmit(event) : handleUnlockSubmit(event))}
        className="space-y-5 px-6 py-6"
      >
        {notice ? (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
          >
            {notice}
          </div>
        ) : null}

        {displayedError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {displayedError}
          </div>
        ) : null}

        {isSetup ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs leading-5 text-amber-900">
            <span className="font-semibold">Important:</span> Because encryption is zero-knowledge,
            there is no passphrase recovery. Choose something memorable and store a backup copy
            safely offline.
          </div>
        ) : null}

        <div>
          <label htmlFor={passphraseId} className="block text-sm font-medium text-slate-700">
            Master Passphrase
          </label>
          <div className="relative mt-1.5">
            <input
              id={passphraseId}
              name="passphrase"
              type={showPassphrase ? 'text' : 'password'}
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              required
              minLength={isSetup ? MIN_PASSPHRASE_LENGTH : undefined}
              value={passphrase}
              onChange={(event) => {
                setPassphrase(event.target.value);
                if (localError) setLocalError(null);
              }}
              aria-describedby={helpId}
              placeholder={isSetup ? `At least ${MIN_PASSPHRASE_LENGTH} characters` : 'Enter passphrase'}
              className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-20 pl-3.5 text-base text-slate-900 shadow-xs transition-colors placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
            />
            <button
              type="button"
              aria-pressed={showPassphrase}
              aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
              onClick={() => setShowPassphrase((prev) => !prev)}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {showPassphrase ? 'Hide' : 'Show'}
            </button>
          </div>

          {isSetup ? (
            <div id={helpId} className="mt-2 space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full transition-all duration-200 ${STRENGTH_BAR_CLASSES[strength.score]}`}
                />
              </div>
              <p className="text-xs text-slate-500">{strength.label}</p>
            </div>
          ) : (
            <p id={helpId} className="mt-1.5 text-xs text-slate-500">
              Your passphrase never leaves this browser and clears automatically after 10 minutes of
              inactivity.
            </p>
          )}
        </div>

        {isSetup ? (
          <div>
            <label htmlFor={confirmId} className="block text-sm font-medium text-slate-700">
              Confirm Master Passphrase
            </label>
            <input
              id={confirmId}
              name="confirmPassphrase"
              type={showPassphrase ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={MIN_PASSPHRASE_LENGTH}
              value={confirmPassphrase}
              onChange={(event) => {
                setConfirmPassphrase(event.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Re-enter your Master Passphrase"
              className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 shadow-xs transition-colors placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
            />
          </div>
        ) : null}

        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={isBusy}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isBusy
              ? isSetup
                ? 'Encrypting & creating vault…'
                : 'Deriving key & unlocking…'
              : isSetup
                ? 'Create encrypted vault'
                : 'Unlock vault'}
          </button>
        </div>
      </form>
    </section>
  );
}
