import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createVaultSetup,
  decryptJson,
  encryptJson,
  MIN_PASSPHRASE_LENGTH,
  unlockVaultKey,
  VAULT_VERSION,
} from '../lib/crypto';
import {
  batchCreateEncryptedAccounts,
  createEncryptedAccount,
  deleteEncryptedAccount,
  fetchVaultMeta,
  isValidVaultMetaShape,
  saveVaultMeta,
  subscribeToEncryptedAccounts,
  updateEncryptedAccount,
  type StoredAccountSnapshot,
} from '../lib/vaultService';
import type { SessionUser } from '../types/auth';
import {
  ACCOUNT_CATEGORIES,
  type AccountCategory,
  type AccountSecretPayload,
  type DecryptedAccountEntry,
  type EncryptedAccountRecord,
  type EncryptedVaultBackup,
  type VaultMeta,
  type VaultStatus,
} from '../types/vault';

const AUTO_LOCK_IDLE_MS = 10 * 60 * 1000;
const AUTO_LOCK_CHECK_INTERVAL_MS = 15 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizeCategory(value: unknown): AccountCategory {
  return typeof value === 'string' &&
    (ACCOUNT_CATEGORIES as readonly string[]).includes(value)
    ? (value as AccountCategory)
    : 'Other';
}

function normalizeSecretPayload(raw: unknown): AccountSecretPayload {
  if (!isRecord(raw)) {
    throw new Error('Decrypted payload is not an object.');
  }

  return {
    service: typeof raw.service === 'string' ? raw.service : '',
    username: typeof raw.username === 'string' ? raw.username : '',
    password: typeof raw.password === 'string' ? raw.password : '',
    url: typeof raw.url === 'string' ? raw.url : '',
    category: normalizeCategory(raw.category),
    notes: typeof raw.notes === 'string' ? raw.notes : '',
  };
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

export interface ImportBackupResult {
  imported: number;
  needsPassphrase?: boolean;
  error?: string;
}

export interface UseVaultResult {
  status: VaultStatus;
  vaultMeta: VaultMeta | null;
  entries: DecryptedAccountEntry[];
  error: string | null;
  notice: string | null;
  isBusy: boolean;
  reloadVaultMeta: () => Promise<void>;
  setupVault: (passphrase: string) => Promise<boolean>;
  unlockVault: (passphrase: string) => Promise<boolean>;
  lockVault: (reason?: string) => void;
  addEntry: (payload: AccountSecretPayload) => Promise<boolean>;
  updateEntry: (id: string, payload: AccountSecretPayload) => Promise<boolean>;
  deleteEntry: (id: string) => Promise<boolean>;
  exportEncryptedBackup: () => EncryptedVaultBackup | null;
  importEncryptedBackup: (
    rawBackup: unknown,
    backupPassphrase?: string,
  ) => Promise<ImportBackupResult>;
}

export function useVault(user: SessionUser | null): UseVaultResult {
  const [status, setStatus] = useState<VaultStatus>('loading');
  const [vaultMeta, setVaultMeta] = useState<VaultMeta | null>(null);
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [entries, setEntries] = useState<DecryptedAccountEntry[]>([]);
  const [encryptedRecords, setEncryptedRecords] = useState<EncryptedAccountRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const lastActivityRef = useRef<number>(Date.now());
  const activeUid = user?.id ?? null;

  const lockVault = useCallback(
    (reason?: string): void => {
      setVaultKey(null);
      setEntries([]);
      setEncryptedRecords([]);
      setError(null);
      setNotice(reason ?? null);
      setStatus(vaultMeta ? 'locked' : 'needs-setup');
    },
    [vaultMeta],
  );

  const loadMetaForUser = useCallback(async (uid: string): Promise<void> => {
    setStatus('loading');
    setError(null);
    setNotice(null);
    setVaultKey(null);
    setEntries([]);
    setEncryptedRecords([]);

    try {
      const meta = await fetchVaultMeta(uid);
      setVaultMeta(meta);
      setStatus(meta ? 'locked' : 'needs-setup');
    } catch (err) {
      setVaultMeta(null);
      setStatus('error');
      setError(
        getErrorMessage(
          err,
          'Could not load your vault metadata from Firestore. Check your connection and Firestore rules.',
        ),
      );
    }
  }, []);

  useEffect(() => {
    if (!activeUid) {
      setVaultKey(null);
      setVaultMeta(null);
      setEntries([]);
      setEncryptedRecords([]);
      setError(null);
      setNotice(null);
      setStatus('loading');
      return;
    }

    void loadMetaForUser(activeUid);
  }, [activeUid, loadMetaForUser]);

  const reloadVaultMeta = useCallback(async (): Promise<void> => {
    if (!activeUid) return;
    await loadMetaForUser(activeUid);
  }, [activeUid, loadMetaForUser]);

  // Subscribe to encrypted Firestore entries whenever the vault is unlocked.
  useEffect(() => {
    if (!activeUid || !vaultKey) return;

    let cancelled = false;

    const unsubscribe = subscribeToEncryptedAccounts(
      activeUid,
      (snapshots: StoredAccountSnapshot[]) => {
        void (async () => {
          const decryptedList: DecryptedAccountEntry[] = await Promise.all(
            snapshots.map(async (snap) => {
              try {
                const payload = normalizeSecretPayload(
                  await decryptJson<unknown>(vaultKey, snap.data.iv, snap.data.ciphertext),
                );
                return {
                  id: snap.id,
                  ...payload,
                  createdAt: snap.createdAt,
                  updatedAt: snap.updatedAt,
                };
              } catch {
                return {
                  id: snap.id,
                  service: 'Unreadable entry',
                  username: '',
                  password: '',
                  url: '',
                  category: 'Other' as const,
                  notes:
                    'This entry could not be decrypted with the current Master Passphrase or its data is damaged.',
                  createdAt: snap.createdAt,
                  updatedAt: snap.updatedAt,
                  corrupted: true,
                };
              }
            }),
          );

          if (cancelled) return;

          decryptedList.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
          setEncryptedRecords(snapshots.map((snap) => snap.data));
          setEntries(decryptedList);
          setStatus('unlocked');
          setError(null);
        })();
      },
      (err) => {
        if (cancelled) return;
        setError(getErrorMessage(err, 'Failed to sync encrypted entries from Firestore.'));
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [activeUid, vaultKey]);

  // Auto-lock after 10 minutes of user inactivity while unlocked.
  useEffect(() => {
    if (status !== 'unlocked' || !vaultKey) return;

    lastActivityRef.current = Date.now();

    const recordActivity = (): void => {
      lastActivityRef.current = Date.now();
    };

    const checkIdle = (): void => {
      if (Date.now() - lastActivityRef.current >= AUTO_LOCK_IDLE_MS) {
        lockVault('Vault auto-locked after 10 minutes of inactivity.');
      }
    };

    const handleVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      }
    };

    window.addEventListener('pointerdown', recordActivity, { passive: true });
    window.addEventListener('keydown', recordActivity, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const intervalId = window.setInterval(checkIdle, AUTO_LOCK_CHECK_INTERVAL_MS);

    return () => {
      window.removeEventListener('pointerdown', recordActivity);
      window.removeEventListener('keydown', recordActivity);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [status, vaultKey, lockVault]);

  const setupVault = useCallback(
    async (passphrase: string): Promise<boolean> => {
      if (!user) return false;
      if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
        setError(`Master Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
        return false;
      }

      setIsBusy(true);
      setError(null);
      setNotice(null);

      try {
        const { key, meta } = await createVaultSetup(passphrase);
        await saveVaultMeta(user, meta);
        lastActivityRef.current = Date.now();
        setVaultMeta(meta);
        setVaultKey(key);
        setStatus('unlocked');
        return true;
      } catch (err) {
        setError(
          getErrorMessage(
            err,
            'Could not initialize your vault. Confirm Firestore is enabled and rules are published.',
          ),
        );
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [user],
  );

  const unlockVault = useCallback(
    async (passphrase: string): Promise<boolean> => {
      if (!vaultMeta) {
        setError('Vault metadata is missing. Reload and try again.');
        return false;
      }
      if (!passphrase) {
        setError('Enter your Master Passphrase to unlock.');
        return false;
      }

      setIsBusy(true);
      setError(null);

      try {
        const key = await unlockVaultKey(passphrase, vaultMeta);
        if (!key) {
          setError('Incorrect Master Passphrase. Please try again.');
          return false;
        }
        lastActivityRef.current = Date.now();
        setNotice(null);
        setVaultKey(key);
        setStatus('unlocked');
        return true;
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to unlock vault. Please try again.'));
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [vaultMeta],
  );

  const addEntry = useCallback(
    async (payload: AccountSecretPayload): Promise<boolean> => {
      if (!activeUid || !vaultKey) return false;

      setIsBusy(true);
      setError(null);
      try {
        const { iv, ciphertext } = await encryptJson(vaultKey, payload);
        await createEncryptedAccount(activeUid, {
          iv,
          ciphertext,
          version: VAULT_VERSION,
        });
        lastActivityRef.current = Date.now();
        return true;
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to save encrypted account entry.'));
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [activeUid, vaultKey],
  );

  const updateEntry = useCallback(
    async (id: string, payload: AccountSecretPayload): Promise<boolean> => {
      if (!activeUid || !vaultKey) return false;

      setIsBusy(true);
      setError(null);
      try {
        const { iv, ciphertext } = await encryptJson(vaultKey, payload);
        await updateEncryptedAccount(activeUid, id, {
          iv,
          ciphertext,
          version: VAULT_VERSION,
        });
        lastActivityRef.current = Date.now();
        return true;
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to update encrypted account entry.'));
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [activeUid, vaultKey],
  );

  const deleteEntry = useCallback(
    async (id: string): Promise<boolean> => {
      if (!activeUid || !vaultKey) return false;

      setIsBusy(true);
      setError(null);
      try {
        await deleteEncryptedAccount(activeUid, id);
        lastActivityRef.current = Date.now();
        return true;
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to delete account entry.'));
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [activeUid, vaultKey],
  );

  const exportEncryptedBackup = useCallback((): EncryptedVaultBackup | null => {
    if (!vaultMeta || status !== 'unlocked') return null;
    return {
      format: 'very-safe-web-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      vaultMeta,
      entries: encryptedRecords,
    };
  }, [vaultMeta, status, encryptedRecords]);

  const importEncryptedBackup = useCallback(
    async (rawBackup: unknown, backupPassphrase?: string): Promise<ImportBackupResult> => {
      if (!activeUid || !vaultKey || !vaultMeta) {
        return { imported: 0, error: 'Unlock your vault before importing a backup.' };
      }

      if (
        !isRecord(rawBackup) ||
        rawBackup.format !== 'very-safe-web-backup' ||
        rawBackup.version !== 1 ||
        !isValidVaultMetaShape(rawBackup.vaultMeta) ||
        !Array.isArray(rawBackup.entries)
      ) {
        return { imported: 0, error: 'This file is not a valid Very Safe Web encrypted backup.' };
      }

      const backupMeta = rawBackup.vaultMeta;
      const rawEntries = rawBackup.entries;

      const parsedEntries: EncryptedAccountRecord[] = [];
      for (const item of rawEntries) {
        if (
          !isRecord(item) ||
          typeof item.iv !== 'string' ||
          item.iv.length === 0 ||
          typeof item.ciphertext !== 'string' ||
          item.ciphertext.length === 0
        ) {
          return { imported: 0, error: 'Backup contains malformed encrypted entries.' };
        }
        parsedEntries.push({
          iv: item.iv,
          ciphertext: item.ciphertext,
          version: typeof item.version === 'number' ? item.version : VAULT_VERSION,
        });
      }

      if (parsedEntries.length === 0) {
        return { imported: 0, error: 'This backup file contains zero account entries.' };
      }

      const matchesCurrentVault =
        backupMeta.salt === vaultMeta.salt &&
        backupMeta.verifierCiphertext === vaultMeta.verifierCiphertext;

      let sourceKey: CryptoKey | null = null;

      if (matchesCurrentVault && !backupPassphrase) {
        sourceKey = vaultKey;
      } else {
        if (!backupPassphrase) {
          return { imported: 0, needsPassphrase: true };
        }
        sourceKey = await unlockVaultKey(backupPassphrase, backupMeta);
        if (!sourceKey) {
          return {
            imported: 0,
            needsPassphrase: true,
            error: 'Incorrect Master Passphrase for this backup file.',
          };
        }
      }

      setIsBusy(true);
      setError(null);
      try {
        const reEncrypted: EncryptedAccountRecord[] = [];
        for (const entry of parsedEntries) {
          const decryptedPayload = normalizeSecretPayload(
            await decryptJson<unknown>(sourceKey, entry.iv, entry.ciphertext),
          );
          const fresh = await encryptJson(vaultKey, decryptedPayload);
          reEncrypted.push({
            iv: fresh.iv,
            ciphertext: fresh.ciphertext,
            version: VAULT_VERSION,
          });
        }

        await batchCreateEncryptedAccounts(activeUid, reEncrypted);
        lastActivityRef.current = Date.now();
        return { imported: reEncrypted.length };
      } catch (err) {
        return {
          imported: 0,
          error: getErrorMessage(err, 'Could not decrypt or import entries from this backup.'),
        };
      } finally {
        setIsBusy(false);
      }
    },
    [activeUid, vaultKey, vaultMeta],
  );

  return {
    status,
    vaultMeta,
    entries,
    error,
    notice,
    isBusy,
    reloadVaultMeta,
    setupVault,
    unlockVault,
    lockVault,
    addEntry,
    updateEntry,
    deleteEntry,
    exportEncryptedBackup,
    importEncryptedBackup,
  };
}
