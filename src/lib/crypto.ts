import type { VaultMeta } from '../types/vault';

export const VAULT_VERSION = 1;
export const PBKDF2_ITERATIONS = 600_000;
export const MAX_CIPHERTEXT_LENGTH = 16_384;
export const MIN_PASSPHRASE_LENGTH = 10;

const VAULT_VERIFIER_PLAINTEXT = 'very-safe-web:vault-verifier:v1';
const SALT_BYTES = 16;
const IV_BYTES = 12;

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

export function utf8ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(value);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const bytes = new Uint8Array(buffer);
  bytes.set(encoded);
  return bytes;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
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

export async function createVaultSetup(
  passphrase: string,
): Promise<{ key: CryptoKey; meta: VaultMeta }> {
  const salt = bytesToBase64(randomBytes(SALT_BYTES));
  const key = await deriveVaultKey(passphrase, salt, PBKDF2_ITERATIONS);
  const { iv: verifierIv, ciphertext: verifierCiphertext } = await encryptJson(
    key,
    VAULT_VERIFIER_PLAINTEXT,
  );

  return {
    key,
    meta: {
      salt,
      verifierIv,
      verifierCiphertext,
      iterations: PBKDF2_ITERATIONS,
      version: VAULT_VERSION,
    },
  };
}

export async function unlockVaultKey(
  passphrase: string,
  meta: VaultMeta,
): Promise<CryptoKey | null> {
  try {
    const key = await deriveVaultKey(passphrase, meta.salt, meta.iterations);
    const decrypted = await decryptJson<unknown>(
      key,
      meta.verifierIv,
      meta.verifierCiphertext,
    );
    return decrypted === VAULT_VERIFIER_PLAINTEXT ? key : null;
  } catch {
    return null;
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
