import { initializeApp } from 'firebase/app';
import {
  applyActionCode,
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  getStorage,
  ref as storageRef,
  uploadBytesResumable,
} from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';
import { DepartmentId, ProjectAttachment, SCHEMA_LIMITS } from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function normalizeKuwaitPhone(raw: string): { valid: boolean; e164: string; authEmail: string } {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  let digits = cleaned;
  if (digits.startsWith('+965')) {
    digits = digits.slice(4);
  } else if (digits.startsWith('00965')) {
    digits = digits.slice(5);
  } else if (digits.startsWith('965') && digits.length === 11) {
    digits = digits.slice(3);
  }

  const valid = /^[24569]\d{7}$/.test(digits);
  return {
    valid,
    e164: valid ? `+965${digits}` : '',
    authEmail: valid ? `kw965${digits}@phone.hvacdajeej.kw` : '',
  };
}

export async function applyAuthPersistence(remember: boolean): Promise<void> {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
}

export async function signInWithGooglePopup(remember: boolean) {
  await applyAuthPersistence(remember);
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithIdentifier(
  emailOrSynthetic: string,
  password: string,
  remember: boolean
) {
  await applyAuthPersistence(remember);
  return signInWithEmailAndPassword(auth, emailOrSynthetic, password);
}

export async function signUpWithIdentifier(
  emailOrSynthetic: string,
  password: string,
  remember: boolean
) {
  await applyAuthPersistence(remember);
  return createUserWithEmailAndPassword(auth, emailOrSynthetic, password);
}

export async function signOutAccount() {
  return signOut(auth);
}

export function extractActionOobCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('oobCode=')) {
      const normalized = trimmed.startsWith('http') ? trimmed : `https://example.com/?${trimmed.replace(/^\?/, '')}`;
      const url = new URL(normalized);
      return url.searchParams.get('oobCode') || trimmed;
    }
  } catch {
    // Fallback to regex extraction
    const match = trimmed.match(/oobCode=([^&\s]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]);
  }
  return trimmed;
}

export async function sendVerificationEmailToUser(
  user: User
): Promise<{ sent: boolean; errorCode?: string }> {
  try {
    await sendEmailVerification(user);
    return { sent: true };
  } catch (err: unknown) {
    return { sent: false, errorCode: (err as { code?: string })?.code || 'unknown' };
  }
}

export async function verifyUserEmailByReloadOrCode(
  user: User,
  rawCodeOrUrl?: string
): Promise<{ verified: boolean; errorCode?: string }> {
  try {
    const oob = rawCodeOrUrl ? extractActionOobCode(rawCodeOrUrl) : '';
    if (oob && oob.length > 20) {
      await applyActionCode(auth, oob);
    }
    await reload(user);
    await user.getIdToken(true);
    return { verified: Boolean(user.emailVerified) };
  } catch (err: unknown) {
    return { verified: false, errorCode: (err as { code?: string })?.code || 'unknown' };
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function confirmPasswordResetWithCode(
  rawCodeOrUrl: string,
  newPassword: string
): Promise<string> {
  const code = extractActionOobCode(rawCodeOrUrl);
  const email = await verifyPasswordResetCode(auth, code);
  await confirmPasswordReset(auth, code, newPassword);
  return email;
}

const ALLOWED_ATTACHMENT_TYPES = new Set<string>([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export const ACCEPTED_ATTACHMENT_EXTENSIONS =
  'image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt';

export function isAllowedAttachmentFile(file: File): { ok: boolean; reason?: 'type' | 'size' } {
  if (file.size <= 0 || file.size > SCHEMA_LIMITS.maxAttachmentSizeBytes) {
    return { ok: false, reason: 'size' };
  }
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('image/') || ALLOWED_ATTACHMENT_TYPES.has(mime)) {
    return { ok: true };
  }
  // Fallback for browsers leaving MIME blank on common extensions
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt'].includes(ext)) {
    return { ok: true };
  }
  return { ok: false, reason: 'type' };
}

function inferContentType(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'heic':
      return 'image/heic';
    case 'heif':
      return 'image/heif';
    case 'txt':
      return 'text/plain';
    case 'doc':
      return 'application/msword';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    default:
      return 'image/jpeg';
  }
}

function sanitizeStorageFileName(rawName: string): string {
  const parts = rawName.split('.');
  const ext = parts.length > 1 ? `.${parts.pop()!.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}` : '';
  const base = parts
    .join('.')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60);
  return `${base || 'file'}${ext.toLowerCase()}`;
}

export function uploadProjectAttachment(params: {
  file: File;
  department: DepartmentId;
  uploadedByUid: string;
  onProgress?: (percent: number) => void;
}): Promise<ProjectAttachment> {
  const { file, department, uploadedByUid, onProgress } = params;
  const check = isAllowedAttachmentFile(file);
  if (!check.ok) {
    return Promise.reject(
      new Error(check.reason === 'size' ? 'storage/file-too-large' : 'storage/invalid-file-type')
    );
  }

  const safeName = sanitizeStorageFileName(file.name);
  const uniqueSuffix = Math.random().toString(36).slice(2, 8);
  const storagePath = `projectAttachments/${department}/${Date.now()}_${uniqueSuffix}_${safeName}`;
  const contentType = inferContentType(file);
  const targetRef = storageRef(storage, storagePath);

  return new Promise<ProjectAttachment>((resolve, reject) => {
    const task = uploadBytesResumable(targetRef, file, {
      contentType,
      customMetadata: {
        uploadedByUid,
        department,
        originalName: file.name.slice(0, 120),
      },
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (onProgress && snapshot.totalBytes > 0) {
          onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (error) => reject(error),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve({
            name: file.name.slice(0, 140),
            url,
            storagePath,
            contentType,
            sizeBytes: file.size,
            uploadedByUid,
            uploadedAtIso: new Date().toISOString(),
          });
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

export async function deleteStorageAttachment(storagePath: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(storageRef(storage, storagePath));
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'storage/object-not-found') return;
    throw err;
  }
}
