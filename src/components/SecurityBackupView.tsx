import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import type { ToastTone } from '../hooks/useToasts';
import type { ImportBackupResult } from '../hooks/useVault';
import {
  evaluatePassphraseStrength,
  MAX_PASSPHRASE_HINT_LENGTH,
  MIN_PASSPHRASE_LENGTH,
} from '../lib/crypto';
import { formatDate } from '../lib/format';
import { isWebAuthnSupported } from '../lib/passkey';
import type {
  EncryptedVaultBackup,
  PasskeyRecord,
  VaultMeta,
  VaultStatus,
} from '../types/vault';
import { ButtonSpinner } from './ButtonSpinner';

type SecurityBusyAction =
  | 'upgrade'
  | 'passkey-add'
  | 'passkey-remove'
  | 'passphrase'
  | 'rotate'
  | 'import'
  | null;

interface SecurityBackupViewProps {
  vaultStatus: VaultStatus;
  vaultMeta: VaultMeta | null;
  passkeys: PasskeyRecord[];
  entryCount: number;
  error: string | null;
  isBusy: boolean;
  onNotify: (message: string, tone?: ToastTone) => void;
  onLockVault: () => void;
  onGoToVault: () => void;
  onChangeMasterPassphrase: (
    currentPassphrase: string,
    newPassphrase: string,
    newHint: string,
  ) => Promise<boolean>;
  onRotateRecoveryKey: (currentPassphrase: string) => Promise<string | null>;
  onRegisterPasskey: (currentPassphrase: string, label: string) => Promise<boolean>;
  onRemovePasskey: (passkeyId: string) => Promise<boolean>;
  onUpgradeV1ToV2: (currentPassphrase: string, passphraseHint?: string) => Promise<string | null>;
  onExportBackup: () => EncryptedVaultBackup | null;
  onImportBackup: (rawBackup: unknown, backupPassphrase?: string) => Promise<ImportBackupResult>;
}

export function SecurityBackupView({
  vaultStatus,
  vaultMeta,
  passkeys,
  entryCount,
  error,
  isBusy,
  onNotify,
  onLockVault,
  onGoToVault,
  onChangeMasterPassphrase,
  onRotateRecoveryKey,
  onRegisterPasskey,
  onRemovePasskey,
  onUpgradeV1ToV2,
  onExportBackup,
  onImportBackup,
}: SecurityBackupViewProps) {
  const [localError, setLocalError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<SecurityBusyAction>(null);
  const [removingPasskeyId, setRemovingPasskeyId] = useState<string | null>(null);

  // V1 upgrade state
  const [upgradePassphrase, setUpgradePassphrase] = useState('');
  const [upgradeHint, setUpgradeHint] = useState('');

  // Change passphrase / hint state
  const [curPassForChange, setCurPassForChange] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [confirmNewPassphrase, setConfirmNewPassphrase] = useState('');
  const [newHint, setNewHint] = useState(vaultMeta?.version === 2 ? vaultMeta.passphraseHint : '');

  // Rotate recovery key state
  const [curPassForRotate, setCurPassForRotate] = useState('');
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState<string | null>(null);
  const [recoveryCopied, setRecoveryCopied] = useState(false);
  const [recoveryDownloaded, setRecoveryDownloaded] = useState(false);

  // Passkey registration state
  const [passkeyLabel, setPasskeyLabel] = useState('');
  const [passkeyPassphrase, setPasskeyPassphrase] = useState('');

  // Encrypted backup export / import state
  const [justExported, setJustExported] = useState(false);
  const [pendingBackupData, setPendingBackupData] = useState<unknown>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');

  const curHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const isUnlocked = vaultStatus === 'unlocked';
  const webAuthnAvailable = isWebAuthnSupported();
  const newPassStrength = evaluatePassphraseStrength(newPassphrase);

  const upgradePassId = useId();
  const upgradeHintId = useId();
  const curPassChangeId = useId();
  const newPassId = useId();
  const confirmNewPassId = useId();
  const newHintId = useId();
  const rotatePassId = useId();
  const passkeyLabelId = useId();
  const passkeyPassId = useId();
  const backupPassId = useId();

  const displayedError = localError ?? error;

  const downloadRecoveryKeyFile = (keyText: string): void => {
    const content = [
      'Very Safe Web - Emergency Recovery Key',
      `Created: ${new Date().toISOString()}`,
      '',
      `Recovery Key: ${keyText}`,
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
    onNotify('Downloaded Emergency Recovery Key.', 'success');
    window.setTimeout(() => setRecoveryDownloaded(false), 2000);
  };

  const copyRecoveryKey = async (keyText: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(keyText);
      setRecoveryCopied(true);
      onNotify('Copied Emergency Recovery Key.', 'success');
      window.setTimeout(() => setRecoveryCopied(false), 2500);
    } catch {
      setLocalError('Clipboard access was blocked. Copy the Recovery Key manually or download it.');
    }
  };

  const handleUpgradeSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);
    setBusyAction('upgrade');
    try {
      const key = await onUpgradeV1ToV2(upgradePassphrase, upgradeHint);
      if (key) {
        setUpgradePassphrase('');
        setUpgradeHint('');
        setGeneratedRecoveryKey(key);
        onNotify('Vault upgraded to v2. Save your new Recovery Key.', 'success');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangePassphraseSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);

    if (newPassphrase.length < MIN_PASSPHRASE_LENGTH) {
      setLocalError(`New Master Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
      return;
    }
    if (newPassphrase !== confirmNewPassphrase) {
      setLocalError('New passphrases do not match.');
      return;
    }

    setBusyAction('passphrase');
    try {
      const ok = await onChangeMasterPassphrase(curPassForChange, newPassphrase, newHint);
      if (ok) {
        setCurPassForChange('');
        setNewPassphrase('');
        setConfirmNewPassphrase('');
        onNotify('Master Passphrase and hint updated.', 'success');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRotateRecoverySubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);
    setBusyAction('rotate');
    try {
      const newKey = await onRotateRecoveryKey(curPassForRotate);
      if (newKey) {
        setCurPassForRotate('');
        setGeneratedRecoveryKey(newKey);
        onNotify('Generated a new Emergency Recovery Key.', 'success');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegisterPasskeySubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setLocalError(null);
    setBusyAction('passkey-add');
    try {
      const ok = await onRegisterPasskey(passkeyPassphrase, passkeyLabel || 'This Device');
      if (ok) {
        setPasskeyLabel('');
        setPasskeyPassphrase('');
        onNotify('Passkey registered for biometric unlock.', 'success');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemovePasskey = async (passkey: PasskeyRecord): Promise<void> => {
    setLocalError(null);
    setBusyAction('passkey-remove');
    setRemovingPasskeyId(passkey.id);
    try {
      const ok = await onRemovePasskey(passkey.id);
      if (ok) {
        onNotify(`Removed passkey "${passkey.label}".`, 'info');
      }
    } finally {
      setRemovingPasskeyId(null);
      setBusyAction(null);
    }
  };

  const handleExport = (): void => {
    setLocalError(null);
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

    setJustExported(true);
    window.setTimeout(() => setJustExported(false), 2000);
    onNotify(`Exported encrypted backup (${backup.entries.length} entries).`, 'success');
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setLocalError(null);
    setPendingBackupData(null);
    setBackupPassphrase('');
    setBusyAction('import');

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const result = await onImportBackup(parsed);
      if (result.needsPassphrase) {
        setPendingBackupData(parsed);
        if (result.error) setLocalError(result.error);
        return;
      }
      if (result.error) {
        setLocalError(result.error);
        return;
      }
      onNotify(`Imported ${result.imported} encrypted account(s).`, 'success');
    } catch {
      setLocalError('Could not read that file. Choose a valid JSON backup.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportWithPassphrase = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!pendingBackupData) return;

    setLocalError(null);
    setBusyAction('import');
    try {
      const result = await onImportBackup(pendingBackupData, backupPassphrase);
      if (result.error) {
        setLocalError(result.error);
        return;
      }

      setPendingBackupData(null);
      setBackupPassphrase('');
      onNotify(`Imported ${result.imported} encrypted account(s).`, 'success');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Backup &amp; Security
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your Master Passphrase, Emergency Recovery Key, Passkeys, and offline backups.
        </p>
      </div>

      {displayedError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {displayedError}
        </div>
      ) : null}

      {generatedRecoveryKey ? (
        <section
          aria-labelledby="new-recovery-heading"
          className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6"
        >
          <h2 id="new-recovery-heading" className="text-base font-semibold text-slate-900">
            Save your new Emergency Recovery Key
          </h2>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            Store this offline right away. Once dismissed, it will not be shown again.
          </p>
          <p className="mt-3 rounded-xl border border-amber-200 bg-white px-4 py-3 font-mono text-sm font-semibold break-all text-slate-900 select-all">
            {generatedRecoveryKey}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copyRecoveryKey(generatedRecoveryKey)}
              className={`inline-flex min-h-9 items-center rounded-lg border px-3 text-xs font-medium ${
                recoveryCopied
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {recoveryCopied ? 'Copied ✓' : 'Copy key'}
            </button>
            <button
              type="button"
              onClick={() => downloadRecoveryKeyFile(generatedRecoveryKey)}
              className={`inline-flex min-h-9 items-center rounded-lg border px-3 text-xs font-medium ${
                recoveryDownloaded
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {recoveryDownloaded ? 'Downloaded ✓' : 'Download .txt'}
            </button>
            <button
              type="button"
              onClick={() => setGeneratedRecoveryKey(null)}
              className="ml-auto inline-flex min-h-9 items-center rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800"
            >
              I&apos;ve saved it
            </button>
          </div>
        </section>
      ) : null}

      {/* Vault Encryption & Auto-Lock */}
      <section
        aria-labelledby="encryption-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 id="encryption-heading" className="text-base font-semibold text-slate-900">
                Vault Protection
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  isUnlocked
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${
                    isUnlocked ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                {isUnlocked ? 'Unlocked in memory' : 'Locked'}
              </span>
              {vaultMeta ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  Vault v{vaultMeta.version}
                </span>
              ) : null}
            </div>
            <p className="mt-1.5 text-sm leading-6 text-slate-500">
              Accounts are encrypted locally with <span className="font-medium text-slate-700">AES-256-GCM</span> using <span className="font-medium text-slate-700">PBKDF2-SHA256</span> (600,000 iterations) and auto-lock after 10 minutes of inactivity.
            </p>
          </div>

          {isUnlocked ? (
            <button
              type="button"
              onClick={onLockVault}
              className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
            >
              Lock vault now
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoToVault}
              className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-medium text-white shadow-2xs transition-colors hover:bg-slate-800"
            >
              {vaultStatus === 'needs-setup' ? 'Set up vault' : 'Unlock vault'}
            </button>
          )}
        </div>
      </section>

      {/* Upgrade v1 Vault to v2 */}
      {isUnlocked && vaultMeta?.version === 1 ? (
        <section
          aria-labelledby="upgrade-v2-heading"
          className="rounded-2xl border border-amber-200 bg-white p-6 shadow-2xs"
        >
          <h2 id="upgrade-v2-heading" className="text-base font-semibold text-slate-900">
            Upgrade to Vault v2 (Recovery Key &amp; Passkeys)
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            Your vault uses v1 encryption. Upgrading re-wraps your entries with a 256-bit vault key
            and enables an Emergency Recovery Key, Passkey biometric unlock, and a Passphrase Hint.
          </p>

          <form onSubmit={(event) => void handleUpgradeSubmit(event)} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={upgradePassId} className="block text-sm font-medium text-slate-700">
                  Confirm Current Passphrase
                </label>
                <input
                  id={upgradePassId}
                  type="password"
                  required
                  value={upgradePassphrase}
                  onChange={(event) => setUpgradePassphrase(event.target.value)}
                  className="mt-1.5 block min-h-10 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor={upgradeHintId} className="block text-sm font-medium text-slate-700">
                  Passphrase Hint <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id={upgradeHintId}
                  type="text"
                  maxLength={MAX_PASSPHRASE_HINT_LENGTH}
                  value={upgradeHint}
                  onChange={(event) => setUpgradeHint(event.target.value)}
                  placeholder="Optional memory cue"
                  className="mt-1.5 block min-h-10 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isBusy && busyAction === 'upgrade' ? <ButtonSpinner /> : null}
              {isBusy && busyAction === 'upgrade' ? 'Upgrading vault…' : 'Upgrade to Vault v2'}
            </button>
          </form>
        </section>
      ) : null}

      {/* Passkey Unlock (WebAuthn PRF) */}
      {vaultMeta?.version === 2 ? (
        <section
          aria-labelledby="passkeys-heading"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
        >
          <h2 id="passkeys-heading" className="text-base font-semibold text-slate-900">
            Passkey Biometric Unlock
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            Register a passkey (Face ID, Touch ID, Windows Hello) using WebAuthn PRF to unlock your
            vault without typing your Master Passphrase. Passkeys are bound to{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{curHost}</code>.
          </p>

          {passkeys.length > 0 ? (
            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {passkeys.map((pk) => {
                const isThisDomain = pk.rpId === curHost;
                const isRemovingThis = isBusy && busyAction === 'passkey-remove' && removingPasskeyId === pk.id;
                return (
                  <li
                    key={pk.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-slate-900">
                          {pk.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            isThisDomain
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isThisDomain ? 'Active on this domain' : pk.rpId}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">Added {formatDate(pk.createdAt)}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRemovePasskey(pk)}
                      className="inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {isRemovingThis ? <ButtonSpinner className="size-3.5" /> : null}
                      {isRemovingThis ? 'Removing…' : 'Remove'}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-400">No passkeys registered yet.</p>
          )}

          {!isUnlocked ? (
            <p className="mt-4 text-xs text-slate-500">
              Unlock your vault to register a new passkey.
            </p>
          ) : !webAuthnAvailable ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Passkeys require a secure context (HTTPS or localhost) and a WebAuthn-capable browser.
            </p>
          ) : (
            <form
              onSubmit={(event) => void handleRegisterPasskeySubmit(event)}
              className="mt-4 space-y-3 border-t border-slate-100 pt-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={passkeyLabelId} className="block text-xs font-medium text-slate-700">
                    Device / Passkey Label
                  </label>
                  <input
                    id={passkeyLabelId}
                    type="text"
                    maxLength={80}
                    value={passkeyLabel}
                    onChange={(event) => setPasskeyLabel(event.target.value)}
                    placeholder="e.g., MacBook Touch ID, Phone"
                    className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor={passkeyPassId} className="block text-xs font-medium text-slate-700">
                    Confirm Master Passphrase
                  </label>
                  <input
                    id={passkeyPassId}
                    type="password"
                    required
                    value={passkeyPassphrase}
                    onChange={(event) => setPasskeyPassphrase(event.target.value)}
                    placeholder="Current Master Passphrase"
                    className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 shadow-2xs hover:bg-slate-50 disabled:opacity-60"
              >
                {isBusy && busyAction === 'passkey-add' ? (
                  <ButtonSpinner className="size-4 text-slate-700" />
                ) : null}
                {isBusy && busyAction === 'passkey-add'
                  ? 'Waiting for device…'
                  : 'Register Passkey on this device'}
              </button>
            </form>
          )}
        </section>
      ) : null}

      {/* Change Passphrase, Hint & Rotate Recovery Key */}
      {isUnlocked && vaultMeta?.version === 2 ? (
        <section
          aria-labelledby="credentials-heading"
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
        >
          <div>
            <h2 id="credentials-heading" className="text-base font-semibold text-slate-900">
              Master Passphrase, Hint &amp; Recovery Key
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Update your Master Passphrase or memory hint, or rotate your Emergency Recovery Key.
            </p>
          </div>

          <form
            onSubmit={(event) => void handleChangePassphraseSubmit(event)}
            className="space-y-4 border-b border-slate-100 pb-6"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={curPassChangeId} className="block text-xs font-medium text-slate-700">
                  Current Master Passphrase
                </label>
                <input
                  id={curPassChangeId}
                  type="password"
                  required
                  value={curPassForChange}
                  onChange={(event) => setCurPassForChange(event.target.value)}
                  className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor={newHintId} className="block text-xs font-medium text-slate-700">
                  Passphrase Hint <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id={newHintId}
                  type="text"
                  maxLength={MAX_PASSPHRASE_HINT_LENGTH}
                  value={newHint}
                  onChange={(event) => setNewHint(event.target.value)}
                  placeholder="Optional memory cue"
                  className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor={newPassId} className="block text-xs font-medium text-slate-700">
                  New Master Passphrase
                </label>
                <input
                  id={newPassId}
                  type="password"
                  required
                  minLength={MIN_PASSPHRASE_LENGTH}
                  value={newPassphrase}
                  onChange={(event) => setNewPassphrase(event.target.value)}
                  className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                />
                <p className="mt-1 text-[11px] text-slate-500">{newPassStrength.label}</p>
              </div>
              <div>
                <label htmlFor={confirmNewPassId} className="block text-xs font-medium text-slate-700">
                  Confirm New Passphrase
                </label>
                <input
                  id={confirmNewPassId}
                  type="password"
                  required
                  minLength={MIN_PASSPHRASE_LENGTH}
                  value={confirmNewPassphrase}
                  onChange={(event) => setConfirmNewPassphrase(event.target.value)}
                  className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {isBusy && busyAction === 'passphrase' ? <ButtonSpinner /> : null}
              {isBusy && busyAction === 'passphrase'
                ? 'Updating passphrase…'
                : 'Update passphrase & hint'}
            </button>
          </form>

          <form
            onSubmit={(event) => void handleRotateRecoverySubmit(event)}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <label htmlFor={rotatePassId} className="block text-xs font-medium text-slate-700">
                Rotate Emergency Recovery Key (invalidates previous key)
              </label>
              <input
                id={rotatePassId}
                type="password"
                required
                value={curPassForRotate}
                onChange={(event) => setCurPassForRotate(event.target.value)}
                placeholder="Enter current Master Passphrase to rotate"
                className="mt-1 block min-h-10 w-full rounded-xl border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              {isBusy && busyAction === 'rotate' ? (
                <ButtonSpinner className="size-4 text-slate-700" />
              ) : null}
              {isBusy && busyAction === 'rotate' ? 'Generating…' : 'Generate new Recovery Key'}
            </button>
          </form>
        </section>
      ) : null}

      {/* Encrypted Backup Export / Import */}
      <section
        aria-labelledby="backup-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
      >
        <h2 id="backup-heading" className="text-base font-semibold text-slate-900">
          Encrypted JSON Backup
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-500">
          Export an encrypted offline copy of your vault or restore entries from a previous backup
          file. Passwords remain encrypted inside the exported JSON.
        </p>

        {!isUnlocked ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Unlock your vault first to export or import encrypted backups.
          </div>
        ) : null}

        {pendingBackupData ? (
          <form
            onSubmit={(event) => void handleImportWithPassphrase(event)}
            className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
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
                className="min-h-10 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none sm:text-sm"
              />
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isBusy && busyAction === 'import' ? <ButtonSpinner /> : null}
                {isBusy && busyAction === 'import' ? 'Importing…' : 'Decrypt & import'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingBackupData(null);
                  setBackupPassphrase('');
                }}
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            disabled={!isUnlocked || entryCount === 0}
            onClick={handleExport}
            className={`inline-flex min-h-10 items-center justify-center rounded-xl px-4 text-sm font-medium shadow-2xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              justExported
                ? 'border border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {justExported ? 'Exported ✓' : 'Export encrypted backup'}
          </button>

          <label className="sr-only" htmlFor="backup-file-upload">
            Import backup file
          </label>
          <button
            type="button"
            disabled={!isUnlocked || isBusy}
            onClick={() => {
              const input = document.getElementById('backup-file-upload');
              if (input instanceof HTMLInputElement) input.click();
            }}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isBusy && busyAction === 'import' ? (
              <ButtonSpinner className="size-4 text-slate-700" />
            ) : null}
            {isBusy && busyAction === 'import' ? 'Importing…' : 'Import backup file'}
          </button>
          <input
            id="backup-file-upload"
            type="file"
            accept="application/json,.json"
            onChange={(event) => void handleFileSelected(event)}
            className="sr-only"
          />
        </div>
      </section>
    </div>
  );
}
