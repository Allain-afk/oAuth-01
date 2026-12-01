export const ACCOUNT_CATEGORIES = [
  'Personal',
  'Work',
  'Finance',
  'Social',
  'Dev',
  'Other',
] as const;

export type AccountCategory = (typeof ACCOUNT_CATEGORIES)[number];

export interface VaultMetaV1 {
  version: 1;
  salt: string;
  verifierIv: string;
  verifierCiphertext: string;
  iterations: number;
}

export interface VaultMetaV2 {
  version: 2;
  passphraseSalt: string;
  passphraseIv: string;
  passphraseWrappedKey: string;
  iterations: number;
  recoverySalt: string;
  recoveryIv: string;
  recoveryWrappedKey: string;
  verifierIv: string;
  verifierCiphertext: string;
  passphraseHint: string;
}

export type VaultMeta = VaultMetaV1 | VaultMetaV2;

export interface PasskeyRecord {
  id: string;
  credentialId: string;
  label: string;
  rpId: string;
  prfSalt: string;
  iv: string;
  wrappedKey: string;
  createdAt: string;
}

export type NewPasskeyRecord = Omit<PasskeyRecord, 'id' | 'createdAt'>;

export interface AccountSecretPayload {
  service: string;
  username: string;
  password: string;
  url: string;
  category: AccountCategory;
  notes: string;
}

export interface EncryptedAccountRecord {
  iv: string;
  ciphertext: string;
  version: number;
}

export interface DecryptedAccountEntry extends AccountSecretPayload {
  id: string;
  createdAt: string;
  updatedAt: string;
  corrupted?: boolean;
}

export interface EncryptedVaultBackup {
  format: 'very-safe-web-backup';
  version: 1 | 2;
  exportedAt: string;
  vaultMeta: VaultMeta;
  entries: EncryptedAccountRecord[];
}

export type VaultStatus = 'loading' | 'needs-setup' | 'locked' | 'unlocked' | 'error';
