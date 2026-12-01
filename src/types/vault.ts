export const ACCOUNT_CATEGORIES = [
  'Personal',
  'Work',
  'Finance',
  'Social',
  'Dev',
  'Other',
] as const;

export type AccountCategory = (typeof ACCOUNT_CATEGORIES)[number];

export interface VaultMeta {
  salt: string;
  verifierIv: string;
  verifierCiphertext: string;
  iterations: number;
  version: number;
}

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
  version: 1;
  exportedAt: string;
  vaultMeta: VaultMeta;
  entries: EncryptedAccountRecord[];
}

export type VaultStatus = 'loading' | 'needs-setup' | 'locked' | 'unlocked' | 'error';
