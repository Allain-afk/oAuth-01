import type { SessionUser } from '../types/auth';
import type { NewPasskeyRecord, PasskeyRecord, VaultMetaV2 } from '../types/vault';
import {
  base64ToBytes,
  base64UrlToBytes,
  bytesToBase64,
  bytesToBase64Url,
  deriveKekFromPrfOutput,
  importVaultDek,
  randomBytes,
  unwrapRawDek,
  utf8ToBytes,
  verifyVaultDek,
  wrapRawDek,
} from './crypto';

interface PrfExtensionResult {
  enabled?: boolean;
  results?: {
    first?: BufferSource;
  };
}

interface ExtensionResultsWithPrf {
  prf?: PrfExtensionResult;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials !== 'undefined' &&
    typeof navigator.credentials.create === 'function' &&
    typeof navigator.credentials.get === 'function'
  );
}

function bufferSourceToBytes(source: BufferSource): Uint8Array<ArrayBuffer> {
  if (source instanceof ArrayBuffer) {
    const buf = new ArrayBuffer(source.byteLength);
    const out = new Uint8Array(buf);
    out.set(new Uint8Array(source));
    return out;
  }

  const buf = new ArrayBuffer(source.byteLength);
  const out = new Uint8Array(buf);
  out.set(new Uint8Array(source.buffer, source.byteOffset, source.byteLength));
  return out;
}

function getPrfResult(credential: PublicKeyCredential): PrfExtensionResult | undefined {
  const results = credential.getClientExtensionResults() as unknown as ExtensionResultsWithPrf;
  return results.prf;
}

function formatWebAuthnError(err: unknown, fallback: string): Error {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') {
      return new Error('Passkey prompt was cancelled or timed out.');
    }
    if (err.name === 'InvalidStateError') {
      return new Error('This device already has a passkey registered for this site.');
    }
    if (err.name === 'SecurityError') {
      return new Error('Passkeys require HTTPS or localhost.');
    }
  }
  return err instanceof Error ? err : new Error(fallback);
}

export async function createPasskeySlot(
  user: SessionUser,
  label: string,
  rawDek: Uint8Array<ArrayBuffer>,
): Promise<NewPasskeyRecord> {
  if (!isWebAuthnSupported()) {
    throw new Error('Passkeys are not supported in this browser.');
  }

  const rpId = window.location.hostname;
  const prfSaltBytes = randomBytes(32);
  const prfSaltBase64 = bytesToBase64(prfSaltBytes);

  const extensions = {
    prf: {
      eval: {
        first: prfSaltBytes,
      },
    },
  } as unknown as AuthenticationExtensionsClientInputs;

  let created: Credential | null = null;
  try {
    created = await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: {
          name: 'Very Safe Web',
          id: rpId,
        },
        user: {
          id: utf8ToBytes(user.id),
          name: user.email || user.name,
          displayName: user.name,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 60_000,
        attestation: 'none',
        extensions,
      },
    });
  } catch (err) {
    throw formatWebAuthnError(err, 'Could not create passkey on this device.');
  }

  if (!(created instanceof PublicKeyCredential)) {
    throw new Error('Browser did not return a valid passkey credential.');
  }

  const credentialId = bytesToBase64Url(new Uint8Array(created.rawId));
  let prfResult = getPrfResult(created);

  if (!prfResult?.results?.first && prfResult?.enabled) {
    try {
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: randomBytes(32),
          rpId,
          allowCredentials: [
            {
              type: 'public-key',
              id: created.rawId,
            },
          ],
          userVerification: 'required',
          timeout: 60_000,
          extensions,
        },
      });
      if (assertion instanceof PublicKeyCredential) {
        prfResult = getPrfResult(assertion);
      }
    } catch (err) {
      throw formatWebAuthnError(err, 'Could not verify the new passkey.');
    }
  }

  const rawPrfOutput = prfResult?.results?.first;
  if (!rawPrfOutput) {
    throw new Error(
      'This device or browser does not support WebAuthn PRF vault encryption yet. You can still use your Master Passphrase and Recovery Key.',
    );
  }

  const prfBytes = bufferSourceToBytes(rawPrfOutput);
  try {
    const kek = await deriveKekFromPrfOutput(prfBytes, prfSaltBase64);
    const wrapped = await wrapRawDek(kek, rawDek);

    return {
      credentialId,
      label: label.trim().slice(0, 80) || 'Device Passkey',
      rpId,
      prfSalt: prfSaltBase64,
      iv: wrapped.iv,
      wrappedKey: wrapped.wrappedKey,
    };
  } finally {
    prfBytes.fill(0);
  }
}

export async function unlockVaultWithPasskeys(
  passkeys: PasskeyRecord[],
  meta: VaultMetaV2,
): Promise<CryptoKey | null> {
  if (!isWebAuthnSupported()) {
    throw new Error('Passkeys are not supported in this browser.');
  }

  const currentHost = window.location.hostname;
  const matching = passkeys.filter((item) => item.rpId === currentHost);
  if (matching.length === 0) {
    throw new Error(`No passkeys are registered for ${currentHost}.`);
  }

  const evalByCredential: Record<string, { first: Uint8Array<ArrayBuffer> }> = {};
  const allowCredentials: PublicKeyCredentialDescriptor[] = matching.map((item) => {
    evalByCredential[item.credentialId] = {
      first: base64ToBytes(item.prfSalt),
    };
    return {
      type: 'public-key',
      id: base64UrlToBytes(item.credentialId),
    };
  });

  const extensions = {
    prf: {
      evalByCredential,
    },
  } as unknown as AuthenticationExtensionsClientInputs;

  let assertion: Credential | null = null;
  try {
    assertion = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        rpId: currentHost,
        allowCredentials,
        userVerification: 'required',
        timeout: 60_000,
        extensions,
      },
    });
  } catch (err) {
    throw formatWebAuthnError(err, 'Passkey verification failed.');
  }

  if (!(assertion instanceof PublicKeyCredential)) {
    return null;
  }

  const usedId = bytesToBase64Url(new Uint8Array(assertion.rawId));
  const slot = matching.find((item) => item.credentialId === usedId);
  if (!slot) {
    throw new Error('The selected passkey is not linked to this vault.');
  }

  const prfResult = getPrfResult(assertion);
  const rawPrfOutput = prfResult?.results?.first;
  if (!rawPrfOutput) {
    throw new Error('This browser did not return a PRF encryption key for that passkey.');
  }

  const prfBytes = bufferSourceToBytes(rawPrfOutput);
  let rawDek: Uint8Array<ArrayBuffer> | null = null;

  try {
    const kek = await deriveKekFromPrfOutput(prfBytes, slot.prfSalt);
    rawDek = await unwrapRawDek(kek, slot.iv, slot.wrappedKey);
    if (!rawDek) return null;

    const vaultKey = await importVaultDek(rawDek);
    const valid = await verifyVaultDek(vaultKey, meta.verifierIv, meta.verifierCiphertext);
    return valid ? vaultKey : null;
  } finally {
    prfBytes.fill(0);
    rawDek?.fill(0);
  }
}
