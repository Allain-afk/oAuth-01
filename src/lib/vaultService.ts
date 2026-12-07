import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { SessionUser } from '../types/auth';
import type {
  EncryptedAccountRecord,
  NewPasskeyRecord,
  PasskeyRecord,
  VaultMeta,
} from '../types/vault';
import { db } from './firebase';

export interface StoredAccountSnapshot {
  id: string;
  data: EncryptedAccountRecord;
  createdAt: string;
  updatedAt: string;
}

function getDb() {
  if (!db) {
    throw new Error('Cloud Firestore is not configured.');
  }
  return db;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isValidIterations(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 100_000 &&
    value <= 2_000_000
  );
}

export function isValidVaultMetaShape(value: unknown): value is VaultMeta {
  if (!isRecord(value)) return false;

  if (value.version === 1) {
    return (
      isNonEmptyString(value.salt) &&
      isNonEmptyString(value.verifierIv) &&
      isNonEmptyString(value.verifierCiphertext) &&
      isValidIterations(value.iterations)
    );
  }

  if (value.version === 2) {
    return (
      isNonEmptyString(value.passphraseSalt) &&
      isNonEmptyString(value.passphraseIv) &&
      isNonEmptyString(value.passphraseWrappedKey) &&
      isValidIterations(value.iterations) &&
      isNonEmptyString(value.recoverySalt) &&
      isNonEmptyString(value.recoveryIv) &&
      isNonEmptyString(value.recoveryWrappedKey) &&
      isNonEmptyString(value.verifierIv) &&
      isNonEmptyString(value.verifierCiphertext) &&
      typeof value.passphraseHint === 'string' &&
      value.passphraseHint.length <= 160
    );
  }

  return false;
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (isRecord(value) && typeof value.toDate === 'function') {
    const date = (value as { toDate: () => Date }).toDate();
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return new Date().toISOString();
}

export async function fetchVaultMeta(uid: string): Promise<VaultMeta | null> {
  const firestore = getDb();
  const userSnap = await getDoc(doc(firestore, 'users', uid));
  if (!userSnap.exists()) return null;

  const data = userSnap.data();
  if (!isRecord(data) || !('vaultMeta' in data) || data.vaultMeta == null) {
    return null;
  }

  if (!isValidVaultMetaShape(data.vaultMeta)) {
    throw new Error('Stored vault metadata is corrupted.');
  }

  return data.vaultMeta;
}

export async function saveVaultMeta(user: SessionUser, meta: VaultMeta): Promise<void> {
  const firestore = getDb();
  await setDoc(
    doc(firestore, 'users', user.id),
    {
      email: user.email,
      name: user.name,
      lastSignInAt: serverTimestamp(),
      vaultMeta: meta,
    },
    { merge: true },
  );
}

export async function fetchPasskeys(uid: string): Promise<PasskeyRecord[]> {
  const firestore = getDb();
  const q = query(collection(firestore, 'users', uid, 'passkeys'), orderBy('createdAt', 'desc'));
  const snapshot = await getDocs(q);
  const items: PasskeyRecord[] = [];

  for (const docSnap of snapshot.docs) {
    const raw = docSnap.data();
    if (
      isNonEmptyString(raw.credentialId) &&
      isNonEmptyString(raw.label) &&
      isNonEmptyString(raw.rpId) &&
      isNonEmptyString(raw.prfSalt) &&
      isNonEmptyString(raw.iv) &&
      isNonEmptyString(raw.wrappedKey)
    ) {
      items.push({
        id: docSnap.id,
        credentialId: raw.credentialId,
        label: raw.label,
        rpId: raw.rpId,
        prfSalt: raw.prfSalt,
        iv: raw.iv,
        wrappedKey: raw.wrappedKey,
        createdAt: toIsoString(raw.createdAt),
      });
    }
  }

  return items;
}

export async function createPasskeyRecord(
  uid: string,
  record: NewPasskeyRecord,
): Promise<PasskeyRecord> {
  const firestore = getDb();
  const ref = await addDoc(collection(firestore, 'users', uid, 'passkeys'), {
    credentialId: record.credentialId,
    label: record.label,
    rpId: record.rpId,
    prfSalt: record.prfSalt,
    iv: record.iv,
    wrappedKey: record.wrappedKey,
    createdAt: serverTimestamp(),
  });

  return {
    id: ref.id,
    ...record,
    createdAt: new Date().toISOString(),
  };
}

export async function deletePasskeyRecord(uid: string, passkeyId: string): Promise<void> {
  const firestore = getDb();
  await deleteDoc(doc(firestore, 'users', uid, 'passkeys', passkeyId));
}

export function subscribeToEncryptedAccounts(
  uid: string,
  onUpdate: (docs: StoredAccountSnapshot[]) => void,
  onError: (error: Error) => void,
): () => void {
  const firestore = getDb();
  const q = query(collection(firestore, 'users', uid, 'accounts'), orderBy('updatedAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StoredAccountSnapshot[] = [];
      for (const docSnap of snapshot.docs) {
        const raw = docSnap.data();
        const iv = typeof raw.iv === 'string' ? raw.iv : '';
        const ciphertext = typeof raw.ciphertext === 'string' ? raw.ciphertext : '';
        const version = typeof raw.version === 'number' ? raw.version : 1;

        items.push({
          id: docSnap.id,
          data: { iv, ciphertext, version },
          createdAt: toIsoString(raw.createdAt),
          updatedAt: toIsoString(raw.updatedAt),
        });
      }
      onUpdate(items);
    },
    (err) => {
      onError(err instanceof Error ? err : new Error('Failed to sync encrypted accounts.'));
    },
  );
}

export async function createEncryptedAccount(
  uid: string,
  record: EncryptedAccountRecord,
): Promise<string> {
  const firestore = getDb();
  const ref = await addDoc(collection(firestore, 'users', uid, 'accounts'), {
    iv: record.iv,
    ciphertext: record.ciphertext,
    version: record.version,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateEncryptedAccount(
  uid: string,
  accountId: string,
  record: EncryptedAccountRecord,
): Promise<void> {
  const firestore = getDb();
  await updateDoc(doc(firestore, 'users', uid, 'accounts', accountId), {
    iv: record.iv,
    ciphertext: record.ciphertext,
    version: record.version,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteEncryptedAccount(uid: string, accountId: string): Promise<void> {
  const firestore = getDb();
  await deleteDoc(doc(firestore, 'users', uid, 'accounts', accountId));
}

export async function batchCreateEncryptedAccounts(
  uid: string,
  records: EncryptedAccountRecord[],
): Promise<void> {
  const firestore = getDb();
  const accountsCol = collection(firestore, 'users', uid, 'accounts');

  for (let i = 0; i < records.length; i += 450) {
    const batch = writeBatch(firestore);
    for (const record of records.slice(i, i + 450)) {
      const ref = doc(accountsCol);
      batch.set(ref, {
        iv: record.iv,
        ciphertext: record.ciphertext,
        version: record.version,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

export const ATOMIC_UPGRADE_MAX_ACCOUNTS = 490;

export async function atomicUpgradeVaultToV2(
  user: SessionUser,
  meta: VaultMeta,
  updates: Array<{ id: string; record: EncryptedAccountRecord }>,
): Promise<void> {
  if (updates.length > ATOMIC_UPGRADE_MAX_ACCOUNTS) {
    throw new Error(
      `Atomic upgrade supports up to ${ATOMIC_UPGRADE_MAX_ACCOUNTS} entries at once. Export a backup and upgrade with fewer entries.`,
    );
  }

  const firestore = getDb();
  const batch = writeBatch(firestore);

  batch.set(
    doc(firestore, 'users', user.id),
    {
      email: user.email,
      name: user.name,
      lastSignInAt: serverTimestamp(),
      vaultMeta: meta,
    },
    { merge: true },
  );

  for (const item of updates) {
    batch.update(doc(firestore, 'users', user.id, 'accounts', item.id), {
      iv: item.record.iv,
      ciphertext: item.record.ciphertext,
      version: item.record.version,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

export async function batchDeleteEncryptedAccounts(
  uid: string,
  accountIds: string[],
): Promise<void> {
  const firestore = getDb();

  for (let i = 0; i < accountIds.length; i += 450) {
    const batch = writeBatch(firestore);
    for (const id of accountIds.slice(i, i + 450)) {
      batch.delete(doc(firestore, 'users', uid, 'accounts', id));
    }
    await batch.commit();
  }
}
