import type { VaultMeta, VaultMetaV2 } from '../types/vault';

export const VAULT_VERSION = 2;
export const PBKDF2_ITERATIONS = 600_000;
export const MAX_CIPHERTEXT_LENGTH = 16_384;
export const MIN_PASSPHRASE_LENGTH = 10;
export const MAX_PASSPHRASE_HINT_LENGTH = 160;

const VAULT_VERIFIER_PLAINTEXT = 'very-safe-web:vault-verifier:v1';
const PASSKEY_HKDF_INFO = 'very-safe-web:passkey-kek:v1';
const SALT_BYTES = 16;
const DEK_BYTES = 32;
const IV_BYTES = 12;

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LOWERCASE_CHARS = 'abcdefghijkmnopqrstuvwxyz';
const UPPERCASE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGIT_CHARS = '23456789';
const SYMBOL_CHARS = '!@#$%^&*()-_=+[]{}?';
const ALL_PASSWORD_CHARS = LOWERCASE_CHARS + UPPERCASE_CHARS + DIGIT_CHARS + SYMBOL_CHARS;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  return base64ToBytes(padded);
}

export function utf8ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(value);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const bytes = new Uint8Array(buffer);
  bytes.set(encoded);
  return bytes;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytes;
}

function getRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const maxUint32 = 0xffff_ffff;
  const limit = maxUint32 - (maxUint32 % maxExclusive);
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0] ?? 0;
  } while (value >= limit);
  return value % maxExclusive;
}

function sanitizeHint(hint: string): string {
  return hint.trim().slice(0, MAX_PASSPHRASE_HINT_LENGTH);
}

/**
 * Generate a 160-bit Emergency Recovery Key encoded into 32 Crockford-style
 * unambiguous characters formatted in groups of 4.
 */
export function generateRecoveryKey(): string {
  const bytes = randomBytes(20);
  let bitBuffer = 0;
  let bitCount = 0;
  let raw = '';

  for (const byte of bytes) {
    bitBuffer = (bitBuffer << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      const idx = (bitBuffer >>> bitCount) & 0x1f;
      raw += RECOVERY_ALPHABET.charAt(idx);
    }
  }

  const groups: string[] = [];
  for (let i = 0; i < raw.length; i += 4) {
    groups.push(raw.slice(i, i + 4));
  }
  return groups.join('-');
}

export function normalizeRecoveryKey(input: string): string {
  return input.replace(/[\s-]+/g, '').toUpperCase();
}

export async function deriveVaultKey(
  passphrase: string,
  saltBase64: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    utf8ToBytes(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(saltBase64),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function deriveKekFromSecret(
  secret: string,
  saltBase64: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  return deriveVaultKey(secret, saltBase64, iterations);
}

export async function deriveKekFromPrfOutput(
  prfOutput: Uint8Array<ArrayBuffer>,
  saltBase64: string,
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey']);

  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      salt: base64ToBytes(saltBase64),
      info: utf8ToBytes(PASSKEY_HKDF_INFO),
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function importVaultDek(rawDek: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', rawDek, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function wrapRawDek(
  kek: CryptoKey,
  rawDek: Uint8Array<ArrayBuffer>,
): Promise<{ iv: string; wrappedKey: string }> {
  const ivBytes = randomBytes(IV_BYTES);
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    kek,
    rawDek,
  );
  return {
    iv: bytesToBase64(ivBytes),
    wrappedKey: bytesToBase64(new Uint8Array(encryptedBuffer)),
  };
}

export async function unwrapRawDek(
  kek: CryptoKey,
  ivBase64: string,
  wrappedKeyBase64: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const ivBytes = base64ToBytes(ivBase64);
    const wrappedBytes = base64ToBytes(wrappedKeyBase64);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      kek,
      wrappedBytes,
    );
    if (decrypted.byteLength !== DEK_BYTES) return null;
    const buffer = new ArrayBuffer(DEK_BYTES);
    const rawDek = new Uint8Array(buffer);
    rawDek.set(new Uint8Array(decrypted));
    return rawDek;
  } catch {
    return null;
  }
}

export async function encryptJson<T>(
  key: CryptoKey,
  data: T,
): Promise<{ iv: string; ciphertext: string }> {
  const ivBytes = randomBytes(IV_BYTES);
  const plaintextBytes = utf8ToBytes(JSON.stringify(data));
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    plaintextBytes,
  );

  const iv = bytesToBase64(ivBytes);
  const ciphertext = bytesToBase64(new Uint8Array(encryptedBuffer));

  if (ciphertext.length > MAX_CIPHERTEXT_LENGTH) {
    throw new Error('This entry is too large to save. Shorten the notes and try again.');
  }

  return { iv, ciphertext };
}

export async function decryptJson<T>(
  key: CryptoKey,
  ivBase64: string,
  ciphertextBase64: string,
): Promise<T> {
  const ivBytes = base64ToBytes(ivBase64);
  const cipherBytes = base64ToBytes(ciphertextBase64);
  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    cipherBytes,
  );
  const jsonText = textDecoder.decode(decryptedBuffer);
  return JSON.parse(jsonText) as T;
}

export async function verifyVaultDek(
  key: CryptoKey,
  verifierIv: string,
  verifierCiphertext: string,
): Promise<boolean> {
  try {
    const decrypted = await decryptJson<unknown>(key, verifierIv, verifierCiphertext);
    return decrypted === VAULT_VERIFIER_PLAINTEXT;
  } catch {
    return false;
  }
}

export async function createVaultSetup(
  passphrase: string,
  passphraseHint = '',
): Promise<{ key: CryptoKey; meta: VaultMetaV2; recoveryKey: string }> {
  const rawDek = randomBytes(DEK_BYTES);
  const recoveryKey = generateRecoveryKey();
  const passphraseSalt = bytesToBase64(randomBytes(SALT_BYTES));
  const recoverySalt = bytesToBase64(randomBytes(SALT_BYTES));

  try {
    const [key, passphraseKek, recoveryKek] = await Promise.all([
      importVaultDek(rawDek),
      deriveKekFromSecret(passphrase, passphraseSalt, PBKDF2_ITERATIONS),
      deriveKekFromSecret(normalizeRecoveryKey(recoveryKey), recoverySalt, PBKDF2_ITERATIONS),
    ]);

    const [passphraseWrap, recoveryWrap, verifier] = await Promise.all([
      wrapRawDek(passphraseKek, rawDek),
      wrapRawDek(recoveryKek, rawDek),
      encryptJson(key, VAULT_VERIFIER_PLAINTEXT),
    ]);

    return {
      key,
      recoveryKey,
      meta: {
        version: VAULT_VERSION,
        passphraseSalt,
        passphraseIv: passphraseWrap.iv,
        passphraseWrappedKey: passphraseWrap.wrappedKey,
        iterations: PBKDF2_ITERATIONS,
        recoverySalt,
        recoveryIv: recoveryWrap.iv,
        recoveryWrappedKey: recoveryWrap.wrappedKey,
        verifierIv: verifier.iv,
        verifierCiphertext: verifier.ciphertext,
        passphraseHint: sanitizeHint(passphraseHint),
      },
    };
  } finally {
    rawDek.fill(0);
  }
}

export async function unwrapVaultDekWithPassphrase(
  passphrase: string,
  meta: VaultMetaV2,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const kek = await deriveKekFromSecret(passphrase, meta.passphraseSalt, meta.iterations);
  const rawDek = await unwrapRawDek(kek, meta.passphraseIv, meta.passphraseWrappedKey);
  if (!rawDek) return null;

  const key = await importVaultDek(rawDek);
  const valid = await verifyVaultDek(key, meta.verifierIv, meta.verifierCiphertext);
  if (!valid) {
    rawDek.fill(0);
    return null;
  }

  return rawDek;
}

export async function unlockVaultKey(
  passphrase: string,
  meta: VaultMeta,
): Promise<CryptoKey | null> {
  if (meta.version === 1) {
    try {
      const key = await deriveVaultKey(passphrase, meta.salt, meta.iterations);
      const valid = await verifyVaultDek(key, meta.verifierIv, meta.verifierCiphertext);
      return valid ? key : null;
    } catch {
      return null;
    }
  }

  const rawDek = await unwrapVaultDekWithPassphrase(passphrase, meta);
  if (!rawDek) return null;

  try {
    return await importVaultDek(rawDek);
  } finally {
    rawDek.fill(0);
  }
}

export async function recoverVaultWithRecoveryKey(
  recoveryKey: string,
  newPassphrase: string,
  newHint: string,
  meta: VaultMetaV2,
): Promise<{ key: CryptoKey; meta: VaultMetaV2 } | null> {
  const normalized = normalizeRecoveryKey(recoveryKey);
  if (!normalized) return null;

  const recoveryKek = await deriveKekFromSecret(normalized, meta.recoverySalt, meta.iterations);
  const rawDek = await unwrapRawDek(recoveryKek, meta.recoveryIv, meta.recoveryWrappedKey);
  if (!rawDek) return null;

  try {
    const key = await importVaultDek(rawDek);
    const valid = await verifyVaultDek(key, meta.verifierIv, meta.verifierCiphertext);
    if (!valid) return null;

    const newPassphraseSalt = bytesToBase64(randomBytes(SALT_BYTES));
    const newPassphraseKek = await deriveKekFromSecret(
      newPassphrase,
      newPassphraseSalt,
      PBKDF2_ITERATIONS,
    );
    const newWrap = await wrapRawDek(newPassphraseKek, rawDek);

    return {
      key,
      meta: {
        ...meta,
        passphraseSalt: newPassphraseSalt,
        passphraseIv: newWrap.iv,
        passphraseWrappedKey: newWrap.wrappedKey,
        iterations: PBKDF2_ITERATIONS,
        passphraseHint: sanitizeHint(newHint),
      },
    };
  } finally {
    rawDek.fill(0);
  }
}

export async function changePassphraseForVault(
  currentPassphrase: string,
  newPassphrase: string,
  newHint: string,
  meta: VaultMetaV2,
): Promise<{ key: CryptoKey; meta: VaultMetaV2 } | null> {
  const rawDek = await unwrapVaultDekWithPassphrase(currentPassphrase, meta);
  if (!rawDek) return null;

  try {
    const key = await importVaultDek(rawDek);
    const newPassphraseSalt = bytesToBase64(randomBytes(SALT_BYTES));
    const newPassphraseKek = await deriveKekFromSecret(
      newPassphrase,
      newPassphraseSalt,
      PBKDF2_ITERATIONS,
    );
    const newWrap = await wrapRawDek(newPassphraseKek, rawDek);

    return {
      key,
      meta: {
        ...meta,
        passphraseSalt: newPassphraseSalt,
        passphraseIv: newWrap.iv,
        passphraseWrappedKey: newWrap.wrappedKey,
        iterations: PBKDF2_ITERATIONS,
        passphraseHint: sanitizeHint(newHint),
      },
    };
  } finally {
    rawDek.fill(0);
  }
}

export async function rotateRecoveryKeyForVault(
  currentPassphrase: string,
  meta: VaultMetaV2,
): Promise<{ meta: VaultMetaV2; recoveryKey: string } | null> {
  const rawDek = await unwrapVaultDekWithPassphrase(currentPassphrase, meta);
  if (!rawDek) return null;

  try {
    const newRecoveryKey = generateRecoveryKey();
    const newRecoverySalt = bytesToBase64(randomBytes(SALT_BYTES));
    const newRecoveryKek = await deriveKekFromSecret(
      normalizeRecoveryKey(newRecoveryKey),
      newRecoverySalt,
      PBKDF2_ITERATIONS,
    );
    const newWrap = await wrapRawDek(newRecoveryKek, rawDek);

    return {
      recoveryKey: newRecoveryKey,
      meta: {
        ...meta,
        recoverySalt: newRecoverySalt,
        recoveryIv: newWrap.iv,
        recoveryWrappedKey: newWrap.wrappedKey,
      },
    };
  } finally {
    rawDek.fill(0);
  }
}

export function generateStrongPassword(length = 20): string {
  const safeLength = Math.max(12, Math.min(64, length));
  const chars: string[] = [
    LOWERCASE_CHARS.charAt(getRandomInt(LOWERCASE_CHARS.length)),
    UPPERCASE_CHARS.charAt(getRandomInt(UPPERCASE_CHARS.length)),
    DIGIT_CHARS.charAt(getRandomInt(DIGIT_CHARS.length)),
    SYMBOL_CHARS.charAt(getRandomInt(SYMBOL_CHARS.length)),
  ];

  while (chars.length < safeLength) {
    chars.push(ALL_PASSWORD_CHARS.charAt(getRandomInt(ALL_PASSWORD_CHARS.length)));
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = getRandomInt(i + 1);
    const temp = chars[i];
    chars[i] = chars[j] ?? '';
    chars[j] = temp ?? '';
  }

  return chars.join('');
}

export function evaluatePassphraseStrength(passphrase: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
} {
  if (passphrase.length === 0) {
    return { score: 0, label: 'Enter a passphrase' };
  }
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    return { score: 1, label: `Too short (min ${MIN_PASSPHRASE_LENGTH} chars)` };
  }

  let variety = 0;
  if (/[a-z]/.test(passphrase)) variety += 1;
  if (/[A-Z]/.test(passphrase)) variety += 1;
  if (/\d/.test(passphrase)) variety += 1;
  if (/[^A-Za-z0-9]/.test(passphrase)) variety += 1;

  if (passphrase.length >= 16 && variety >= 3) {
    return { score: 4, label: 'Very strong' };
  }
  if (passphrase.length >= 12 && variety >= 3) {
    return { score: 3, label: 'Strong' };
  }
  if (variety >= 2 || passphrase.length >= 14) {
    return { score: 2, label: 'Fair — add more variety or length' };
  }
  return { score: 1, label: 'Weak — mix words, numbers, or symbols' };
}
