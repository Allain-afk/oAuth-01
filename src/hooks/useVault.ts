import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FirebaseError } from 'firebase/app';
import {
  changePassphraseForVault,
  createVaultSetup,
  decryptJson,
  encryptJson,
  MIN_PASSPHRASE_LENGTH,
  recoverVaultWithRecoveryKey,
  rotateRecoveryKeyForVault,
  unlockVaultKey,
  unwrapVaultDekWithPassphrase,
  VAULT_VERSION,
} from '../lib/crypto';
import { createPasskeySlot, unlockVaultWithPasskeys } from '../lib/passkey';
import {
  ATOMIC_UPGRADE_MAX_ACCOUNTS,
  atomicUpgradeVaultToV2,
  batchCreateEncryptedAccounts,
  batchDeleteEncryptedAccounts,
  createEncryptedAccount,
  createPasskeyRecord,
  deleteEncryptedAccount,
  deletePasskeyRecord,
  fetchPasskeys,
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
  type PasskeyRecord,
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
  if (err instanceof FirebaseError && err.code === 'permission-denied') {
    return 'Missing or insufficient Firestore permissions. Publish the latest firestore.rules in Firebase Console → Firestore Database → Rules, then try again.';
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

function isSameVaultMeta(a: VaultMeta, b: VaultMeta): boolean {
  if (a.version === 1 && b.version === 1) {
    return a.salt === b.salt && a.verifierCiphertext === b.verifierCiphertext;
  }
  if (a.version === 2 && b.version === 2) {
    return (
      a.passphraseSalt === b.passphraseSalt &&
      a.verifierCiphertext === b.verifierCiphertext
    );
  }
  return false;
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
  passkeys: PasskeyRecord[];
  currentDomainPasskeys: PasskeyRecord[];
  pendingRecoveryKey: string | null;
  error: string | null;
  notice: string | null;
  isBusy: boolean;
  reloadVaultMeta: () => Promise<void>;
  acknowledgeRecoveryKey: () => void;
  setupVault: (passphrase: string, passphraseHint?: string) => Promise<boolean>;
  unlockVault: (passphrase: string) => Promise<boolean>;
  unlockWithPasskey: () => Promise<boolean>;
  recoverWithRecoveryKey: (
    recoveryKey: string,
    newPassphrase: string,
    newHint?: string,
  ) => Promise<boolean>;
  changeMasterPassphrase: (
    currentPassphrase: string,
    newPassphrase: string,
    newHint: string,
  ) => Promise<boolean>;
  rotateRecoveryKey: (currentPassphrase: string) => Promise<string | null>;
  registerPasskey: (currentPassphrase: string, label: string) => Promise<boolean>;
  removePasskey: (passkeyId: string) => Promise<boolean>;
  upgradeV1VaultToV2: (
    currentPassphrase: string,
    passphraseHint?: string,
  ) => Promise<string | null>;
  lockVault: (reason?: string) => void;
  addEntry: (payload: AccountSecretPayload) => Promise<boolean>;
  updateEntry: (id: string, payload: AccountSecretPayload) => Promise<boolean>;
  deleteEntry: (id: string) => Promise<boolean>;
  deleteCorruptedEntries: () => Promise<number>;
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
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([]);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const lastActivityRef = useRef<number>(Date.now());
  const activeUid = user?.id ?? null;

  const currentDomainPasskeys = useMemo(() => {
    if (typeof window === 'undefined') return [];
    const host = window.location.hostname;
    return passkeys.filter((item) => item.rpId === host);
  }, [passkeys]);

  const acknowledgeRecoveryKey = useCallback((): void => {
    setPendingRecoveryKey(null);
  }, []);

  const lockVault = useCallback(
    (reason?: string): void => {
      setVaultKey(null);
      setEntries([]);
      setEncryptedRecords([]);
      setPendingRecoveryKey(null);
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
    setPasskeys([]);
    setPendingRecoveryKey(null);

    try {
      const [meta, loadedPasskeys] = await Promise.all([
        fetchVaultMeta(uid),
        fetchPasskeys(uid).catch(() => [] as PasskeyRecord[]),
      ]);
      setVaultMeta(meta);
      setPasskeys(loadedPasskeys);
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
      setPasskeys([]);
      setPendingRecoveryKey(null);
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
                    'This entry could not be decrypted with the current vault key or its data is damaged.',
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
    async (passphrase: string, passphraseHint = ''): Promise<boolean> => {
      if (!user) return false;
      if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
        setError(`Master Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
        return false;
      }

      setIsBusy(true);
      setError(null);
      setNotice(null);

      try {
        const { key, meta, recoveryKey } = await createVaultSetup(passphrase, passphraseHint);
        await saveVaultMeta(user, meta);
        lastActivityRef.current = Date.now();
        setVaultMeta(meta);
        setVaultKey(key);
        setPendingRecoveryKey(recoveryKey);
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

  const unlockWithPasskey = useCallback(async (): Promise<boolean> => {
    if (!vaultMeta || vaultMeta.version !== 2) {
      setError('Passkey unlock requires a Vault v2 setup.');
      return false;
    }

    setIsBusy(true);
    setError(null);

    try {
      const key = await unlockVaultWithPasskeys(passkeys, vaultMeta);
      if (!key) {
        setError('Passkey could not decrypt this vault. Use your Master Passphrase instead.');
        return false;
      }
      lastActivityRef.current = Date.now();
      setNotice(null);
      setVaultKey(key);
      setStatus('unlocked');
      return true;
    } catch (err) {
      setError(getErrorMessage(err, 'Passkey unlock failed. Try your Master Passphrase.'));
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [vaultMeta, passkeys]);

  const recoverWithRecoveryKey = useCallback(
    async (recoveryKey: string, newPassphrase: string, newHint = ''): Promise<boolean> => {
      if (!user || !vaultMeta || vaultMeta.version !== 2) {
        setError('Recovery key unlock is only available on Vault v2.');
        return false;
      }
      if (newPassphrase.length < MIN_PASSPHRASE_LENGTH) {
        setError(`New Master Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
        return false;
      }

      setIsBusy(true);
      setError(null);

      try {
        const recovered = await recoverVaultWithRecoveryKey(
          recoveryKey,
          newPassphrase,
          newHint,
          vaultMeta,
        );
        if (!recovered) {
          setError('Invalid Emergency Recovery Key. Check the characters and try again.');
          return false;
        }

        await saveVaultMeta(user, recovered.meta);
        lastActivityRef.current = Date.now();
        setNotice(null);
        setVaultMeta(recovered.meta);
        setVaultKey(recovered.key);
        setStatus('unlocked');
        return true;
      } catch (err) {
        setError(getErrorMessage(err, 'Could not reset Master Passphrase. Please try again.'));
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [user, vaultMeta],
  );

  const changeMasterPassphrase = useCallback(
    async (
      currentPassphrase: string,
      newPassphrase: string,
      newHint: string,
    ): Promise<boolean> => {
      if (!user || !vaultMeta || vaultMeta.version !== 2) {
        setError('Master Passphrase changes require a Vault v2 setup.');
        return false;
      }
      if (newPassphrase.length < MIN_PASSPHRASE_LENGTH) {
        setError(`New Master Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
        return false;
      }

      setIsBusy(true);
      setError(null);

      try {
        const updated = await changePassphraseForVault(
          currentPassphrase,
          newPassphrase,
          newHint,
          vaultMeta,
        );
        if (!updated) {
          setError('Current Master Passphrase is incorrect.');
          return false;
        }

        await saveVaultMeta(user, updated.meta);
        lastActivityRef.current = Date.now();
        setVaultMeta(updated.meta);
        setVaultKey(updated.key);
        return true;
      } catch (err) {
        setError(getErrorMessage(err, 'Could not update Master Passphrase.'));
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [user, vaultMeta],
  );

  const rotateRecoveryKey = useCallback(
    async (currentPassphrase: string): Promise<string | null> => {
      if (!user || !vaultMeta || vaultMeta.version !== 2) {
        setError('Recovery key rotation requires a Vault v2 setup.');
        return null;
      }

      setIsBusy(true);
      setError(null);

      try {
        const rotated = await rotateRecoveryKeyForVault(currentPassphrase, vaultMeta);
        if (!rotated) {
          setError('Current Master Passphrase is incorrect.');
          return null;
        }

        await saveVaultMeta(user, rotated.meta);
        lastActivityRef.current = Date.now();
        setVaultMeta(rotated.meta);
        return rotated.recoveryKey;
      } catch (err) {
        setError(getErrorMessage(err, 'Could not rotate Emergency Recovery Key.'));
        return null;
      } finally {
        setIsBusy(false);
      }
    },
    [user, vaultMeta],
  );

  const registerPasskey = useCallback(
    async (currentPassphrase: string, label: string): Promise<boolean> => {
      if (!user || !vaultMeta || vaultMeta.version !== 2) {
        setError('Passkeys require a Vault v2 setup.');
        return false;
      }

      setIsBusy(true);
      setError(null);

      let rawDek: Uint8Array<ArrayBuffer> | null = null;
      try {
        rawDek = await unwrapVaultDekWithPassphrase(currentPassphrase, vaultMeta);
        if (!rawDek) {
          setError('Master Passphrase is incorrect.');
          return false;
        }

        const slot = await createPasskeySlot(user, label, rawDek);
        const saved = await createPasskeyRecord(user.id, slot);
        lastActivityRef.current = Date.now();
        setPasskeys((prev) => [saved, ...prev]);
        return true;
      } catch (err) {
        setError(getErrorMessage(err, 'Could not register passkey.'));
        return false;
      } finally {
        rawDek?.fill(0);
        setIsBusy(false);
      }
    },
    [user, vaultMeta],
  );

  const removePasskey = useCallback(
    async (passkeyId: string): Promise<boolean> => {
      if (!activeUid) return false;

      setIsBusy(true);
      setError(null);
      try {
        await deletePasskeyRecord(activeUid, passkeyId);
        setPasskeys((prev) => prev.filter((item) => item.id !== passkeyId));
        return true;
      } catch (err) {
        setError(getErrorMessage(err, 'Could not remove passkey.'));
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [activeUid],
  );

  const upgradeV1VaultToV2 = useCallback(
    async (currentPassphrase: string, passphraseHint = ''): Promise<string | null> => {
      if (!user || !vaultMeta || vaultMeta.version !== 1 || !vaultKey) {
        setError('Vault upgrade is only needed for Vault v1 accounts.');
        return null;
      }

      setIsBusy(true);
      setError(null);

      try {
        const verified = await unlockVaultKey(currentPassphrase, vaultMeta);
        if (!verified) {
          setError('Current Master Passphrase is incorrect.');
          return null;
        }

        const { key: newKey, meta: newMeta, recoveryKey } = await createVaultSetup(
          currentPassphrase,
          passphraseHint,
        );

        const updates: Array<{ id: string; record: EncryptedAccountRecord }> = [];
        for (const entry of entries) {
          if (entry.corrupted) continue;
          const encrypted = await encryptJson(newKey, {
            service: entry.service,
            username: entry.username,
            password: entry.password,
            url: entry.url,
            category: entry.category,
            notes: entry.notes,
          });
          updates.push({
            id: entry.id,
            record: {
              iv: encrypted.iv,
              ciphertext: encrypted.ciphertext,
              version: VAULT_VERSION,
            },
          });
        }

        if (updates.length > ATOMIC_UPGRADE_MAX_ACCOUNTS) {
          throw new Error(
            `Atomic upgrade supports up to ${ATOMIC_UPGRADE_MAX_ACCOUNTS} entries at once. Export a backup and reduce entries before upgrading.`,
          );
        }

        await atomicUpgradeVaultToV2(user, newMeta, updates);
        lastActivityRef.current = Date.now();
        setVaultMeta(newMeta);
        setVaultKey(newKey);
        return recoveryKey;
      } catch (err) {
        setError(getErrorMessage(err, 'Could not upgrade vault to v2.'));
        return null;
      } finally {
        setIsBusy(false);
      }
    },
    [user, vaultMeta, vaultKey, entries],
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

  const deleteCorruptedEntries = useCallback(async (): Promise<number> => {
    if (!activeUid || !vaultKey) return 0;

    const corruptedIds = entries.filter((entry) => entry.corrupted).map((entry) => entry.id);
    if (corruptedIds.length === 0) return 0;

    setIsBusy(true);
    setError(null);
    try {
      await batchDeleteEncryptedAccounts(activeUid, corruptedIds);
      lastActivityRef.current = Date.now();
      return corruptedIds.length;
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to remove unreadable entries.'));
      return 0;
    } finally {
      setIsBusy(false);
    }
  }, [activeUid, vaultKey, entries]);

  const exportEncryptedBackup = useCallback((): EncryptedVaultBackup | null => {
    if (!vaultMeta || status !== 'unlocked') return null;
    return {
      format: 'very-safe-web-backup',
      version: vaultMeta.version,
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
        (rawBackup.version !== 1 && rawBackup.version !== 2) ||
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

      const matchesCurrentVault = isSameVaultMeta(backupMeta, vaultMeta);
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
    passkeys,
    currentDomainPasskeys,
    pendingRecoveryKey,
    error,
    notice,
    isBusy,
    reloadVaultMeta,
    acknowledgeRecoveryKey,
    setupVault,
    unlockVault,
    unlockWithPasskey,
    recoverWithRecoveryKey,
    changeMasterPassphrase,
    rotateRecoveryKey,
    registerPasskey,
    removePasskey,
    upgradeV1VaultToV2,
    lockVault,
    addEntry,
    updateEntry,
    deleteEntry,
    deleteCorruptedEntries,
    exportEncryptedBackup,
    importEncryptedBackup,
  };
}
