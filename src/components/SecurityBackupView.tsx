import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { ImportBackupResult } from '../hooks/useVault';
import type { EncryptedVaultBackup, VaultStatus } from '../types/vault';

interface SecurityBackupViewProps {
  vaultStatus: VaultStatus;
  entryCount: number;
  isBusy: boolean;
  onLockVault: () => void;
  onGoToVault: () => void;
  onExportBackup: () => EncryptedVaultBackup | null;
  onImportBackup: (rawBackup: unknown, backupPassphrase?: string) => Promise<ImportBackupResult>;
}

export function SecurityBackupView({
  vaultStatus,
  entryCount,
  isBusy,
  onLockVault,
  onGoToVault,
  onExportBackup,
  onImportBackup,
}: SecurityBackupViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackupData, setPendingBackupData] = useState<unknown>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupError, setBackupError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const backupPassId = useId();
  const isUnlocked = vaultStatus === 'unlocked';

  const handleExport = (): void => {
    setBackupError(null);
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
    setStatusMessage(null);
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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Backup &amp; Security
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your zero-knowledge encryption session and offline encrypted backups.
        </p>
      </div>

      {/* Vault Encryption & Auto-Lock */}
      <section
        aria-labelledby="encryption-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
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
            </div>
            <p className="mt-1.5 text-sm leading-6 text-slate-500">
              Your accounts are encrypted locally with <span className="font-medium text-slate-700">AES-256-GCM</span> using a key derived via <span className="font-medium text-slate-700">PBKDF2-SHA256</span> (600,000 iterations). Keys stay in memory and auto-lock after 10 minutes of inactivity.
            </p>
          </div>

          {isUnlocked ? (
            <button
              type="button"
              onClick={onLockVault}
              className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Lock vault now
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoToVault}
              className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-medium text-white shadow-2xs transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {vaultStatus === 'needs-setup' ? 'Set up vault' : 'Unlock vault'}
            </button>
          )}
        </div>
      </section>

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

        {backupError ? (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {backupError}
          </div>
        ) : null}

        {statusMessage ? (
          <div
            role="status"
            className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-xs font-medium text-emerald-900 underline"
            >
              Dismiss
            </button>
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
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                Decrypt &amp; import
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingBackupData(null);
                  setBackupPassphrase('');
                  setBackupError(null);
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
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-medium text-white shadow-2xs transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Export encrypted backup
          </button>

          <button
            type="button"
            disabled={!isUnlocked || isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Import backup file
          </button>
          <input
            ref={fileInputRef}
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
