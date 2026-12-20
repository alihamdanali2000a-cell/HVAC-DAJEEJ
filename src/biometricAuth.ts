import { DepartmentId } from './types';

const BIOMETRIC_RECORD_KEY = 'hvac_dajeej_biometric_record_v1';
const BIOMETRIC_LOCK_KEY = 'hvac_dajeej_biometric_locked_v1';
const DEVICE_CIPHER_KEY = 'hvac_dajeej_device_cipher_v1';

export interface BiometricRecord {
  uid: string;
  identifier: string;
  fullName: string;
  department: DepartmentId;
  method: 'email' | 'phone' | 'google';
  isAdmin: boolean;
  credentialIdB64: string; // empty string if fallback quick-lock without hardware sensor
  hasHardwarePasskey: boolean;
  encryptedCreds?: {
    ivB64: string;
    cipherB64: string;
  };
  enrolledAt: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getOrCreateAesKey(): Promise<CryptoKey | null> {
  if (!window.crypto?.subtle) return null;
  try {
    let rawB64 = localStorage.getItem(DEVICE_CIPHER_KEY);
    if (!rawB64) {
      const randomBytes = window.crypto.getRandomValues(new Uint8Array(32));
      rawB64 = toBase64Url(randomBytes);
      localStorage.setItem(DEVICE_CIPHER_KEY, rawB64);
    }
    const keyBytes = fromBase64Url(rawB64);
    const keyBuffer = keyBytes.buffer.slice(
      keyBytes.byteOffset,
      keyBytes.byteOffset + keyBytes.byteLength
    ) as ArrayBuffer;
    return await window.crypto.subtle.importKey('raw', keyBuffer, { name: 'AES-GCM' }, false, [
      'encrypt',
      'decrypt',
    ]);
  } catch {
    return null;
  }
}

async function encryptCredentials(
  authEmail: string,
  password: string
): Promise<{ ivB64: string; cipherB64: string } | undefined> {
  const key = await getOrCreateAesKey();
  if (!key) return undefined;
  try {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(JSON.stringify({ authEmail, password }));
    const encrypted = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    return {
      ivB64: toBase64Url(iv),
      cipherB64: toBase64Url(new Uint8Array(encrypted)),
    };
  } catch {
    return undefined;
  }
}

async function decryptCredentials(payload: {
  ivB64: string;
  cipherB64: string;
}): Promise<{ authEmail: string; password: string } | null> {
  const key = await getOrCreateAesKey();
  if (!key) return null;
  try {
    const iv = fromBase64Url(payload.ivB64);
    const ivBuffer = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
    const cipherBytes = fromBase64Url(payload.cipherB64);
    const cipherBuffer = cipherBytes.buffer.slice(
      cipherBytes.byteOffset,
      cipherBytes.byteOffset + cipherBytes.byteLength
    ) as ArrayBuffer;
    const decrypted = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(ivBuffer) },
      key,
      cipherBuffer
    );
    const parsed = JSON.parse(new TextDecoder().decode(decrypted));
    if (parsed?.authEmail && parsed?.password) {
      return { authEmail: String(parsed.authEmail), password: String(parsed.password) };
    }
    return null;
  } catch {
    return null;
  }
}

export async function isPlatformBiometricSupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function getSavedBiometricRecord(): BiometricRecord | null {
  try {
    const raw = localStorage.getItem(BIOMETRIC_RECORD_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BiometricRecord;
  } catch {
    return null;
  }
}

export function clearBiometricRecord(): void {
  try {
    localStorage.removeItem(BIOMETRIC_RECORD_KEY);
    localStorage.removeItem(BIOMETRIC_LOCK_KEY);
  } catch {
    // Ignore
  }
}

export function isBiometricSessionLocked(): boolean {
  try {
    return localStorage.getItem(BIOMETRIC_LOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBiometricSessionLocked(locked: boolean): void {
  try {
    if (locked) {
      localStorage.setItem(BIOMETRIC_LOCK_KEY, '1');
    } else {
      localStorage.removeItem(BIOMETRIC_LOCK_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function enrollBiometricLogin(params: {
  uid: string;
  identifier: string;
  fullName: string;
  department: DepartmentId;
  method: 'email' | 'phone' | 'google';
  isAdmin: boolean;
  authEmail?: string;
  password?: string;
}): Promise<{ enrolled: boolean; hardwareUsed: boolean }> {
  let credentialIdB64 = '';
  let hasHardwarePasskey = false;

  const supported = await isPlatformBiometricSupported();
  if (supported && navigator.credentials?.create) {
    try {
      const challenge = window.crypto.getRandomValues(new Uint8Array(32));
      const userIdBytes = new TextEncoder().encode(params.uid);
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'HVAC Dajeej' },
          user: {
            id: userIdBytes,
            name: params.identifier,
            displayName: params.fullName,
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },
            { alg: -257, type: 'public-key' },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred',
          },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (cred?.rawId) {
        credentialIdB64 = toBase64Url(new Uint8Array(cred.rawId));
        hasHardwarePasskey = true;
      }
    } catch {
      // Hardware prompt cancelled or blocked inside sandbox iframe; save encrypted record without hardware ID
    }
  }

  let encryptedCreds: { ivB64: string; cipherB64: string } | undefined;
  if (params.authEmail && params.password) {
    encryptedCreds = await encryptCredentials(params.authEmail, params.password);
  }

  const record: BiometricRecord = {
    uid: params.uid,
    identifier: params.identifier,
    fullName: params.fullName,
    department: params.department,
    method: params.method,
    isAdmin: params.isAdmin,
    credentialIdB64,
    hasHardwarePasskey,
    encryptedCreds,
    enrolledAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(BIOMETRIC_RECORD_KEY, JSON.stringify(record));
  } catch {
    return { enrolled: false, hardwareUsed: false };
  }

  return { enrolled: true, hardwareUsed: hasHardwarePasskey };
}

export async function verifyBiometricUnlock(): Promise<{
  ok: boolean;
  record?: BiometricRecord;
  decryptedCreds?: { authEmail: string; password: string } | null;
}> {
  const record = getSavedBiometricRecord();
  if (!record) return { ok: false };

  if (record.hasHardwarePasskey && record.credentialIdB64 && navigator.credentials?.get) {
    try {
      const challenge = window.crypto.getRandomValues(new Uint8Array(32));
      const rawIdBytes = fromBase64Url(record.credentialIdB64);
      const rawIdBuffer = rawIdBytes.buffer.slice(
        rawIdBytes.byteOffset,
        rawIdBytes.byteOffset + rawIdBytes.byteLength
      ) as ArrayBuffer;

      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [{ id: rawIdBuffer, type: 'public-key' }],
          userVerification: 'required',
          timeout: 60000,
        },
      });
      if (!assertion) return { ok: false };
    } catch {
      return { ok: false };
    }
  }

  const decryptedCreds = record.encryptedCreds
    ? await decryptCredentials(record.encryptedCreds)
    : null;

  return { ok: true, record, decryptedCreds };
}
