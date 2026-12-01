import { useId, useState, type FormEvent } from 'react';
import {
  evaluatePassphraseStrength,
  MAX_PASSPHRASE_HINT_LENGTH,
  MIN_PASSPHRASE_LENGTH,
} from '../lib/crypto';
import { isWebAuthnSupported } from '../lib/passkey';
import type { VaultMeta, VaultStatus } from '../types/vault';
import { ButtonSpinner } from './ButtonSpinner';

interface VaultGateProps {
  status: VaultStatus;
  vaultMeta: VaultMeta | null;
  pendingRecoveryKey: string | null;
  hasPasskeyOnCurrentDomain: boolean;
  error: string | null;
  notice: string | null;
  isBusy: boolean;
  onRetry: () => Promise<void>;
  onAcknowledgeRecoveryKey: () => void;
  onSetup: (passphrase: string, passphraseHint?: string) => Promise<boolean>;
  onUnlock: (passphrase: string) => Promise<boolean>;
  onUnlockWithPasskey: () => Promise<boolean>;
  onRecoverWithRecoveryKey: (
    recoveryKey: string,
    newPassphrase: string,
    newHint?: string,
  ) => Promise<boolean>;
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
  vaultMeta,
  pendingRecoveryKey,
  hasPasskeyOnCurrentDomain,
  error,
  notice,
  isBusy,
  onRetry,
  onAcknowledgeRecoveryKey,
  onSetup,
  onUnlock,
  onUnlockWithPasskey,
  onRecoverWithRecoveryKey,
}: VaultGateProps) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [passphraseHint, setPassphraseHint] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');

  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);
  const [recoveryCopied, setRecoveryCopied] = useState(false);
  const [recoveryDownloaded, setRecoveryDownloaded] = useState(false);
  const [activeAction, setActiveAction] = useState<'passkey' | 'submit' | null>(null);

  const [localError, setLocalError] = useState<string | null>(null);

  const passphraseId = useId();
  const confirmId = useId();
  const hintId = useId();
  const helpId = useId();
  const recoveryKeyId = useId();
  const recoveryCheckId = useId();

  const displayedError = localError ?? error;
  const strength = evaluatePassphraseStrength(passphrase);

  const handleCopyRecoveryKey = async (): Promise<void> => {
    if (!pendingRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(pendingRecoveryKey);
      setRecoveryCopied(true);
      window.setTimeout(() => setRecoveryCopied(false), 2500);
    } catch {
      setLocalError('Clipboard access was blocked. Copy the Recovery Key manually or download it.');
    }
  };

  const handleDownloadRecoveryKey = (): void => {
    if (!pendingRecoveryKey) return;
    const content = [
      'Very Safe Web - Emergency Recovery Key',
      `Created: ${new Date().toISOString()}`,
      '',
      `Recovery Key: ${pendingRecoveryKey}`,
      '',
      'Store this file somewhere safe offline. Anyone with this key and your Google account',
      'can reset your Master Passphrase and decrypt your vault.',
      '',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `very-safe-web-recovery-key-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setRecoveryDownloaded(true);
    window.setTimeout(() => setRecoveryDownloaded(false), 2000);
  };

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

    setActiveAction('submit');
    try {
      const ok = await onSetup(passphrase, passphraseHint);
      if (ok) {
        setPassphrase('');
        setConfirmPassphrase('');
        setPassphraseHint('');
        setRecoveryConfirmed(false);
      }
    } finally {
      setActiveAction(null);
    }
  };

  const handleUnlockSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);

    if (!passphrase) {
      setLocalError('Enter your Master Passphrase to unlock your vault.');
      return;
    }

    setActiveAction('submit');
    try {
      const ok = await onUnlock(passphrase);
      if (ok) {
        setPassphrase('');
      }
    } finally {
      setActiveAction(null);
    }
  };

  const handleRecoverySubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);

    if (!recoveryKeyInput.trim()) {
      setLocalError('Enter your Emergency Recovery Key.');
      return;
    }
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      setLocalError(`New Master Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setLocalError('New passphrases do not match.');
      return;
    }

    setActiveAction('submit');
    try {
      const ok = await onRecoverWithRecoveryKey(recoveryKeyInput, passphrase, passphraseHint);
      if (ok) {
        setRecoveryKeyInput('');
        setPassphrase('');
        setConfirmPassphrase('');
        setPassphraseHint('');
        setIsRecoveryMode(false);
      }
    } finally {
      setActiveAction(null);
    }
  };

  // Mandatory Emergency Recovery Key save gate right after creating a v2 vault
  if (pendingRecoveryKey) {
    return (
      <section
        aria-labelledby="recovery-key-heading"
        className="mx-auto mt-2 max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs sm:mt-6"
      >
        <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-5">
          <h1 id="recovery-key-heading" className="text-lg font-semibold text-slate-900">
            Save your Emergency Recovery Key
          </h1>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            If you ever forget your Master Passphrase, this one-time key is the only way to unlock
            your vault and reset your passphrase. Store it offline (paper, USB, or printed copy).
          </p>
        </div>

        <div className="space-y-5 px-6 py-6">
          {localError ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {localError}
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Emergency Recovery Key
            </p>
            <p className="mt-2 font-mono text-sm font-semibold break-all text-slate-900 select-all">
              {pendingRecoveryKey}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopyRecoveryKey()}
                className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                  recoveryCopied
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {recoveryCopied ? 'Copied ✓' : 'Copy key'}
              </button>
              <button
                type="button"
                onClick={handleDownloadRecoveryKey}
                className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                  recoveryDownloaded
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {recoveryDownloaded ? 'Downloaded ✓' : 'Download .txt'}
              </button>
            </div>
          </div>

          <label htmlFor={recoveryCheckId} className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
            <input
              id={recoveryCheckId}
              type="checkbox"
              checked={recoveryConfirmed}
              onChange={(event) => setRecoveryConfirmed(event.target.checked)}
              className="mt-1 size-4 rounded border-slate-300 accent-slate-900"
            />
            <span>I have saved my Emergency Recovery Key somewhere safe offline.</span>
          </label>

          <button
            type="button"
            disabled={!recoveryConfirmed}
            onClick={() => {
              setRecoveryConfirmed(false);
              onAcknowledgeRecoveryKey();
            }}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-medium text-white shadow-2xs transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Continue to my vault
          </button>
        </div>
      </section>
    );
  }

  if (status === 'loading') {
    return (
      <section
        aria-busy="true"
        aria-label="Loading your encrypted vault"
        className="mx-auto mt-4 max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
      >
        <div className="animate-pulse space-y-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-slate-200" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-44 rounded bg-slate-200" />
              <div className="h-3 w-64 rounded bg-slate-100" />
            </div>
          </div>
          <div className="h-11 w-full rounded-xl bg-slate-100" />
          <div className="ml-auto h-10 w-32 rounded-xl bg-slate-200" />
        </div>
      </section>
    );
  }

  if (status === 'error') {
    return (
      <section
        aria-label="Accounts vault error"
        className="mx-auto mt-4 max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-2xs"
      >
        <h1 className="text-lg font-semibold text-slate-900">Unable to load your vault</h1>
        <p role="alert" className="mt-2 text-sm leading-6 text-red-700">
          {error ?? 'Could not connect to Cloud Firestore.'}
        </p>
        <button
          type="button"
          onClick={() => void onRetry()}
          className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-slate-900 px-4 text-sm font-medium text-white shadow-2xs transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          Retry connection
        </button>
      </section>
    );
  }

  const isSetup = status === 'needs-setup';
  const storedHint = vaultMeta?.version === 2 ? vaultMeta.passphraseHint : '';
  const canRecover = vaultMeta?.version === 2;
  const canUsePasskey = !isSetup && !isRecoveryMode && hasPasskeyOnCurrentDomain && isWebAuthnSupported();

  return (
    <section
      aria-labelledby="vault-gate-heading"
      className="mx-auto mt-2 max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs sm:mt-6"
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
            <h1 id="vault-gate-heading" className="text-lg font-semibold text-slate-900">
              {isSetup
                ? 'Create your Master Passphrase'
                : isRecoveryMode
                  ? 'Reset forgotten Master Passphrase'
                  : 'Unlock your Saved Accounts'}
            </h1>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              {isSetup
                ? 'Your saved usernames and passwords are encrypted in your browser before syncing across devices. You will also receive an Emergency Recovery Key.'
                : isRecoveryMode
                  ? 'Enter your Emergency Recovery Key to unwrap your vault and set a brand-new Master Passphrase without losing any saved accounts.'
                  : 'Unlock with your Master Passphrase or a registered Passkey to decrypt your saved logins in memory.'}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-5 px-6 py-6">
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

        {canUsePasskey ? (
          <div className="space-y-4">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setLocalError(null);
                setActiveAction('passkey');
                void onUnlockWithPasskey().finally(() => setActiveAction(null));
              }}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 shadow-2xs transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60"
            >
              {isBusy && activeAction === 'passkey' ? (
                <ButtonSpinner className="size-4 text-slate-700" />
              ) : (
                <svg className="size-4 text-slate-700" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    d="M10 2a5 5 0 0 0-5 5v1a2 2 0 0 0-2 2v5a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-5a2 2 0 0 0-2-2V7a5 5 0 0 0-5-5Zm-3.5 5a3.5 3.5 0 1 1 7 0v1h-7V7Zm3.5 4.25a1.25 1.25 0 0 1 .75 2.25v1.25a.75.75 0 0 1-1.5 0V13.5A1.25 1.25 0 0 1 10 11.25Z"
                    clipRule="evenodd"
                  />
                </svg>
              )}
              {isBusy && activeAction === 'passkey' ? 'Waiting for passkey…' : 'Unlock with Passkey'}
            </button>

            <div className="relative flex items-center">
              <div className="w-full border-t border-slate-200" />
              <span className="shrink-0 bg-white px-3 text-xs text-slate-400">
                or use passphrase
              </span>
              <div className="w-full border-t border-slate-200" />
            </div>
          </div>
        ) : null}

        <form
          onSubmit={(event) =>
            void (isSetup
              ? handleSetupSubmit(event)
              : isRecoveryMode
                ? handleRecoverySubmit(event)
                : handleUnlockSubmit(event))
          }
          className="space-y-4"
        >
          {isRecoveryMode ? (
            <div>
              <label htmlFor={recoveryKeyId} className="block text-sm font-medium text-slate-700">
                Emergency Recovery Key
              </label>
              <input
                id={recoveryKeyId}
                name="recoveryKey"
                type="text"
                required
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={recoveryKeyInput}
                onChange={(event) => {
                  setRecoveryKeyInput(event.target.value);
                  if (localError) setLocalError(null);
                }}
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-base text-slate-900 shadow-2xs placeholder:font-sans placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
              />
            </div>
          ) : null}

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={passphraseId} className="block text-sm font-medium text-slate-700">
                {isRecoveryMode ? 'New Master Passphrase' : 'Master Passphrase'}
              </label>
              {!isSetup && !isRecoveryMode && storedHint ? (
                <button
                  type="button"
                  aria-pressed={showHint}
                  onClick={() => setShowHint((prev) => !prev)}
                  className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                    showHint
                      ? 'bg-slate-200 text-slate-900'
                      : 'text-slate-600 underline decoration-slate-300 underline-offset-2 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {showHint ? 'Hide hint' : 'Show hint'}
                </button>
              ) : null}
            </div>

            {!isSetup && !isRecoveryMode && storedHint && showHint ? (
              <p className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold">Hint:</span> {storedHint}
              </p>
            ) : null}

            <div className="relative mt-1.5">
              <input
                id={passphraseId}
                name="passphrase"
                type={showPassphrase ? 'text' : 'password'}
                autoComplete={isSetup || isRecoveryMode ? 'new-password' : 'current-password'}
                required
                minLength={isSetup || isRecoveryMode ? MIN_PASSPHRASE_LENGTH : undefined}
                value={passphrase}
                onChange={(event) => {
                  setPassphrase(event.target.value);
                  if (localError) setLocalError(null);
                }}
                aria-describedby={helpId}
                placeholder={
                  isSetup || isRecoveryMode
                    ? `At least ${MIN_PASSPHRASE_LENGTH} characters`
                    : 'Enter passphrase'
                }
                className="block min-h-11 w-full rounded-xl border border-slate-300 bg-white pr-20 pl-3.5 text-base text-slate-900 shadow-2xs transition-colors placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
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

            {isSetup || isRecoveryMode ? (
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
                Your passphrase never leaves this browser and auto-locks after 10 minutes of
                inactivity.
              </p>
            )}
          </div>

          {isSetup || isRecoveryMode ? (
            <>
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
                  className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 shadow-2xs transition-colors placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor={hintId} className="block text-sm font-medium text-slate-700">
                  Passphrase Hint <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id={hintId}
                  name="passphraseHint"
                  type="text"
                  maxLength={MAX_PASSPHRASE_HINT_LENGTH}
                  value={passphraseHint}
                  onChange={(event) => setPassphraseHint(event.target.value)}
                  placeholder="A personal memory cue (never put your actual password)"
                  className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 shadow-2xs transition-colors placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:text-sm"
                />
              </div>
            </>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
            {!isSetup && canRecover ? (
              <button
                type="button"
                onClick={() => {
                  setIsRecoveryMode((prev) => !prev);
                  setLocalError(null);
                  setPassphrase('');
                  setConfirmPassphrase('');
                }}
                className="text-left text-xs font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
              >
                {isRecoveryMode ? 'Back to passphrase unlock' : 'Forgot Master Passphrase?'}
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-medium text-white shadow-2xs transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {isBusy && activeAction === 'submit' ? <ButtonSpinner /> : null}
              {isBusy && activeAction === 'submit'
                ? isSetup
                  ? 'Creating vault…'
                  : isRecoveryMode
                    ? 'Resetting passphrase…'
                    : 'Unlocking…'
                : isSetup
                  ? 'Create encrypted vault'
                  : isRecoveryMode
                    ? 'Reset passphrase & unlock'
                    : 'Unlock vault'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
