import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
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
import type { EncryptedAccountRecord, VaultMeta } from '../types/vault';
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

export function isValidVaultMetaShape(value: unknown): value is VaultMeta {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.salt) &&
    isNonEmptyString(value.verifierIv) &&
    isNonEmptyString(value.verifierCiphertext) &&
    typeof value.iterations === 'number' &&
    Number.isInteger(value.iterations) &&
    value.iterations >= 100_000 &&
    value.iterations <= 2_000_000 &&
    typeof value.version === 'number' &&
    Number.isInteger(value.version) &&
    value.version >= 1
  );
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
