import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Fingerprint,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  BiometricRecord,
  clearBiometricRecord,
  enrollBiometricLogin,
  getSavedBiometricRecord,
  setBiometricSessionLocked,
  verifyBiometricUnlock,
} from '../biometricAuth';
import {
  auth,
  confirmPasswordResetWithCode,
  db,
  FIREBASE_PROJECT_ID,
  handleFirestoreError,
  normalizeKuwaitPhone,
  OperationType,
  requestPasswordReset,
  sendVerificationEmailToUser,
  signInWithGooglePopup,
  signInWithIdentifier,
  signOutAccount,
  signUpWithIdentifier,
  verifyUserEmailByReloadOrCode,
} from '../firebase';
import { DEPARTMENTS, getDepartmentLabel, translations } from '../i18n';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  DepartmentId,
  Language,
  SCHEMA_LIMITS,
  SavedAccountHint,
  UserProfile,
} from '../types';

const SAVED_ACCOUNTS_KEY = 'hvac_dajeej_saved_accounts_v1';
const PENDING_SIGNUP_KEY = 'hvac_dajeej_pending_signup_v1';

interface PendingActivationState {
  uid: string;
  fullName: string;
  realEmail: string;
  realPhone: string;
  authEmail: string;
  department: DepartmentId;
  requestedRole: 'supervisor' | 'senior_manager';
  method: 'email' | 'phone';
  rememberMe: boolean;
  expectedCode: string;
  isBootstrapAdmin: boolean;
}

function loadSavedAccounts(): SavedAccountHint[] {
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAccountHint(hint: SavedAccountHint): void {
  try {
    const current = loadSavedAccounts().filter(
      (item) => !(item.identifier === hint.identifier && item.method === hint.method)
    );
    const updated = [hint, ...current].slice(0, 4);
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

function removeSavedAccountHint(
  identifier: string,
  method: SavedAccountHint['method']
): SavedAccountHint[] {
  const updated = loadSavedAccounts().filter(
    (item) => !(item.identifier === identifier && item.method === method)
  );
  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore
  }
  return updated;
}

interface AuthScreenProps {
  lang: Language;
  onToggleLang: () => void;
  pendingGoogleUser: User | null;
  pendingApprovalProfile?: UserProfile | null;
  onRefreshApprovalStatus?: () => Promise<void>;
  biometricLockedUser: User | null;
  onBiometricUnlocked: () => void;
  onProfileCreated: (profile: UserProfile) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  lang,
  onToggleLang,
  pendingGoogleUser,
  pendingApprovalProfile,
  onRefreshApprovalStatus,
  biometricLockedUser,
  onBiometricUnlocked,
  onProfileCreated,
}) => {
  const t = translations[lang];

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [signupRole, setSignupRole] = useState<'supervisor' | 'senior_manager'>('supervisor');
  const [department, setDepartment] = useState<DepartmentId>('maintenance');
  const [rememberMe, setRememberMe] = useState(true);

  // Onboarding state for first-time Google user
  const [onboardingName, setOnboardingName] = useState('');
  const [onboardingPhone, setOnboardingPhone] = useState('');
  const [onboardingRole, setOnboardingRole] = useState<'supervisor' | 'senior_manager'>('supervisor');
  const [onboardingDept, setOnboardingDept] = useState<DepartmentId>('maintenance');

  const [savedAccounts, setSavedAccounts] = useState<SavedAccountHint[]>([]);
  const [biometricRecord, setBiometricRecord] = useState<BiometricRecord | null>(null);
  const [showBiometricCard, setShowBiometricCard] = useState(false);

  const [pendingActivation, setPendingActivation] = useState<PendingActivationState | null>(() => {
    try {
      const raw = sessionStorage.getItem(PENDING_SIGNUP_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PendingActivationState & { password?: string };
      delete parsed.password;
      return parsed;
    } catch {
      return null;
    }
  });
  const [pendingSignupPassword, setPendingSignupPassword] = useState('');
  const [activationCodeInput, setActivationCodeInput] = useState('');
  const [activationInfoMsg, setActivationInfoMsg] = useState('');

  // Forgot Password & Email Verification state
  const [forgotMode, setForgotMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetSuccessMsg, setResetSuccessMsg] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showProviderSetupHelp, setShowProviderSetupHelp] = useState(false);

  useEffect(() => {
    const saved = loadSavedAccounts();
    setSavedAccounts(saved);
    if (saved.length > 0 && saved[0].method !== 'google') {
      setMethod(saved[0].method);
      setIdentifier(saved[0].identifier);
    }

    const bio = getSavedBiometricRecord();
    setBiometricRecord(bio);
    if (bio && (biometricLockedUser || bio.encryptedCreds || bio.method === 'google')) {
      setShowBiometricCard(true);
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const urlMode = params.get('mode');
      const oobCode = params.get('oobCode');
      if (oobCode && urlMode === 'resetPassword') {
        setForgotMode(true);
        setResetSent(true);
        setResetCodeInput(oobCode);
      } else if (oobCode && urlMode === 'verifyEmail') {
        setActivationCodeInput(oobCode);
      }
    } catch {
      // Ignore URL parse issues
    }
  }, [biometricLockedUser]);

  useEffect(() => {
    if (pendingGoogleUser) {
      setOnboardingName(pendingGoogleUser.displayName || '');
    }
  }, [pendingGoogleUser]);

  const handleBiometricSignIn = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const result = await verifyBiometricUnlock();
      if (!result.ok || !result.record) {
        setErrorMsg(t.biometricFailed);
        setSubmitting(false);
        return;
      }

      if (biometricLockedUser) {
        setBiometricSessionLocked(false);
        onBiometricUnlocked();
        return;
      }

      if (result.decryptedCreds) {
        await signInWithIdentifier(
          result.decryptedCreds.authEmail,
          result.decryptedCreds.password,
          true
        );
        setBiometricSessionLocked(false);
        onBiometricUnlocked();
        return;
      }

      if (result.record.method === 'google') {
        await signInWithGooglePopup(true);
        setBiometricSessionLocked(false);
        onBiometricUnlocked();
        return;
      }

      setShowBiometricCard(false);
    } catch {
      setErrorMsg(t.biometricFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchFromBiometric = async () => {
    setBiometricSessionLocked(false);
    setShowBiometricCard(false);
    if (biometricLockedUser) {
      await signOutAccount();
    }
  };

  const handleApplySavedHint = (hint: SavedAccountHint) => {
    setErrorMsg('');
    if (hint.method === 'google') {
      handleGoogleLogin();
      return;
    }
    setMode('signin');
    setMethod(hint.method);
    setIdentifier(hint.identifier);
  };

  const handleRemoveHint = (e: React.MouseEvent, hint: SavedAccountHint) => {
    e.stopPropagation();
    setSavedAccounts(removeSavedAccountHint(hint.identifier, hint.method));
  };

  const handleEmailOrPhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setShowProviderSetupHelp(false);

    let authEmail = '';
    let realEmail = '';
    let realPhone = '';

    if (method === 'phone') {
      const normalized = normalizeKuwaitPhone(identifier);
      if (!normalized.valid) {
        setErrorMsg(t.errInvalidKuwaitPhone);
        return;
      }
      authEmail = normalized.authEmail;
      realPhone = normalized.e164;
    } else {
      const trimmedEmail = identifier.trim().toLowerCase();
      if (!trimmedEmail || !trimmedEmail.includes('@') || trimmedEmail.length > SCHEMA_LIMITS.emailMax) {
        setErrorMsg(t.errInvalidEmail);
        return;
      }
      authEmail = trimmedEmail;
      realEmail = trimmedEmail;
    }

    if (password.length < 6) {
      setErrorMsg(t.errShortPassword);
      return;
    }

    if (mode === 'signup') {
      const trimmedName = fullName.trim();
      if (
        trimmedName.length < SCHEMA_LIMITS.fullNameMin ||
        trimmedName.length > SCHEMA_LIMITS.fullNameMax
      ) {
        setErrorMsg(t.errShortName);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const cred = await signInWithIdentifier(authEmail, password, rememberMe);
        const displayIdent = method === 'phone' ? realPhone : realEmail;
        if (rememberMe) {
          saveAccountHint({
            identifier: displayIdent,
            method,
            fullName: displayIdent,
            department,
            lastUsedAt: new Date().toISOString(),
          });
          setSavedAccounts(loadSavedAccounts());
          await enrollBiometricLogin({
            uid: cred.user.uid,
            identifier: displayIdent,
            fullName: cred.user.displayName || displayIdent,
            department,
            method,
            isAdmin: cred.user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL && cred.user.emailVerified,
            authEmail,
            password,
          });
        }
        setBiometricSessionLocked(false);
      } else {
        const cred = await signUpWithIdentifier(authEmail, password, rememberMe);
        const uid = cred.user.uid;
        const cleanName = fullName.trim().slice(0, SCHEMA_LIMITS.fullNameMax);
        const isBootstrapAdmin =
          realEmail.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL && cred.user.emailVerified;

        let verifySendFailed = false;
        if (method === 'email') {
          const sendRes = await sendVerificationEmailToUser(cred.user);
          if (!sendRes.sent) {
            verifySendFailed = true;
          }
        }

        const expectedCode = String(Math.floor(100000 + Math.random() * 900000));
        const pendingData: PendingActivationState = {
          uid,
          fullName: cleanName,
          realEmail,
          realPhone,
          authEmail,
          department,
          requestedRole: signupRole,
          method,
          rememberMe,
          expectedCode,
          isBootstrapAdmin,
        };
        try {
          sessionStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify(pendingData));
        } catch {
          // Ignore
        }
        setPendingSignupPassword(password);
        setPendingActivation(pendingData);
        setActivationCodeInput('');
        if (verifySendFailed) {
          setErrorMsg(t.errVerificationSendFailed);
        }
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setShowProviderSetupHelp(true);
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg(t.errEmailInUse);
      } else if (code === 'auth/weak-password') {
        setErrorMsg(t.errWeakPassword);
      } else if (code === 'auth/invalid-email') {
        setErrorMsg(t.errInvalidEmail);
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg(t.errTooManyRequests);
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg(t.errNetworkError);
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMsg(t.errWrongCredentials);
      } else {
        setErrorMsg(t.errAuthFailed);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setShowProviderSetupHelp(false);
    setSubmitting(true);
    try {
      setBiometricSessionLocked(false);
      await signInWithGooglePopup(rememberMe);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(t.errAuthFailed);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteGoogleOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingGoogleUser) return;
    setErrorMsg('');

    const cleanName = onboardingName.trim();
    if (
      cleanName.length < SCHEMA_LIMITS.fullNameMin ||
      cleanName.length > SCHEMA_LIMITS.fullNameMax
    ) {
      setErrorMsg(t.errShortName);
      return;
    }

    let formattedPhone = '';
    if (onboardingPhone.trim()) {
      const normalized = normalizeKuwaitPhone(onboardingPhone);
      if (!normalized.valid) {
        setErrorMsg(t.errInvalidKuwaitPhone);
        return;
      }
      formattedPhone = normalized.e164;
    }

    setSubmitting(true);
    try {
      const uid = pendingGoogleUser.uid;
      const email = (pendingGoogleUser.email || '').slice(0, SCHEMA_LIMITS.emailMax);
      const isBootstrapAdmin =
        email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL && pendingGoogleUser.emailVerified;
      const finalRole = isBootstrapAdmin ? 'admin' : onboardingRole;
      const finalApprovalStatus =
        finalRole === 'admin' || finalRole === 'supervisor' ? 'approved' : 'pending';

      await setDoc(doc(db, 'users', uid), {
        uid,
        fullName: cleanName.slice(0, SCHEMA_LIMITS.fullNameMax),
        email,
        phone: formattedPhone.slice(0, SCHEMA_LIMITS.phoneMax),
        department: onboardingDept,
        role: finalRole,
        approvalStatus: finalApprovalStatus,
        createdAt: serverTimestamp(),
      });

      if (rememberMe) {
        saveAccountHint({
          identifier: email || cleanName,
          method: 'google',
          fullName: cleanName,
          department: onboardingDept,
          role: finalRole,
          isAdmin: isBootstrapAdmin,
          lastUsedAt: new Date().toISOString(),
        });
        await enrollBiometricLogin({
          uid,
          identifier: email || cleanName,
          fullName: cleanName,
          department: onboardingDept,
          method: 'google',
          isAdmin: isBootstrapAdmin,
        });
      }

      setBiometricSessionLocked(false);
      onProfileCreated({
        uid,
        fullName: cleanName,
        email,
        phone: formattedPhone,
        department: onboardingDept,
        role: finalRole,
        approvalStatus: finalApprovalStatus,
      });
    } catch (fsErr) {
      handleFirestoreError(fsErr, OperationType.CREATE, `users/${pendingGoogleUser.uid}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="w-full bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          <div className="text-lg font-bold tracking-tight text-[#0A3D73] whitespace-nowrap shrink-0">
            {t.brandName}
          </div>
          <div className="hidden md:flex items-center gap-6 text-sm text-slate-600">
            <span>{t.kuwaitTag}</span>
            <span aria-hidden="true">·</span>
            <span>{t.brandSubtitle}</span>
          </div>
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4 text-[#0A3D73]" />
            <span>{t.switchLang}</span>
          </button>
        </div>
      </header>

      {/* Main Vertical Content: Company Logo Top + Login Card Below */}
      <main className="flex-1 max-w-xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 flex flex-col items-center gap-6">
        {/* Top Company Logo Only */}
        <section className="w-full bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex items-center justify-center">
          <img
            src="/assets/aistudio/HVAC_LOGO_NEW_90016b49.jpg"
            alt="HVAC Dajeej Logo"
            referrerPolicy="no-referrer"
            className="w-full max-w-sm max-h-48 sm:max-h-56 object-contain"
          />
        </section>

        {/* Auth Card */}
        <section className="w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 flex flex-col justify-center">
          {pendingActivation ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg('');
                setActivationInfoMsg('');
                const rawInput = activationCodeInput.trim();
                const upperInput = rawInput.toUpperCase();

                setSubmitting(true);
                try {
                  let finalDept: DepartmentId = pendingActivation.department;
                  let codeValid = false;
                  let isVerifiedEmail = false;

                  if (pendingActivation.method === 'email') {
                    // 1) Check real Firebase Email Verification (either already clicked in inbox or via pasted oobCode/URL)
                    if (auth.currentUser) {
                      const emailRes = await verifyUserEmailByReloadOrCode(
                        auth.currentUser,
                        rawInput
                      );
                      if (emailRes.verified) {
                        codeValid = true;
                        isVerifiedEmail = true;
                      }
                    }

                    // 2) Or check Admin-issued department activation code
                    if (!codeValid && /^[a-zA-Z0-9_-]{4,20}$/.test(upperInput)) {
                      const codeSnap = await getDoc(doc(db, 'activationCodes', upperInput));
                      if (codeSnap.exists() && codeSnap.data()?.active === true) {
                        codeValid = true;
                        const assignedDept = codeSnap.data()?.department as DepartmentId | undefined;
                        if (assignedDept && DEPARTMENTS[assignedDept]) {
                          finalDept = assignedDept;
                        }
                      }
                    }
                  } else {
                    // Phone signup: verify session 6-digit code or Admin-issued department code
                    codeValid = upperInput === pendingActivation.expectedCode;
                    if (!codeValid && /^[a-zA-Z0-9_-]{4,20}$/.test(upperInput)) {
                      const codeSnap = await getDoc(doc(db, 'activationCodes', upperInput));
                      if (codeSnap.exists() && codeSnap.data()?.active === true) {
                        codeValid = true;
                        const assignedDept = codeSnap.data()?.department as DepartmentId | undefined;
                        if (assignedDept && DEPARTMENTS[assignedDept]) {
                          finalDept = assignedDept;
                        }
                      }
                    }
                  }

                  if (!codeValid) {
                    setErrorMsg(
                      pendingActivation.method === 'email' && !rawInput
                        ? t.emailNotVerifiedYet
                        : t.errInvalidActivationCode
                    );
                    setSubmitting(false);
                    return;
                  }

                  const finalBootstrapAdmin =
                    pendingActivation.realEmail.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL &&
                    (isVerifiedEmail || Boolean(auth.currentUser?.emailVerified));
                  const finalRole = finalBootstrapAdmin ? 'admin' : pendingActivation.requestedRole;
                  const finalApprovalStatus =
                    finalRole === 'admin' || finalRole === 'supervisor' ? 'approved' : 'pending';

                  const profilePayload = {
                    uid: pendingActivation.uid,
                    fullName: pendingActivation.fullName,
                    email: pendingActivation.realEmail.slice(0, SCHEMA_LIMITS.emailMax),
                    phone: pendingActivation.realPhone.slice(0, SCHEMA_LIMITS.phoneMax),
                    department: finalDept,
                    role: finalRole,
                    approvalStatus: finalApprovalStatus,
                    createdAt: serverTimestamp(),
                  };

                  try {
                    await setDoc(doc(db, 'users', pendingActivation.uid), profilePayload);
                  } catch (fsErr) {
                    handleFirestoreError(
                      fsErr,
                      OperationType.CREATE,
                      `users/${pendingActivation.uid}`
                    );
                  }

                  const displayIdent =
                    pendingActivation.method === 'phone'
                      ? pendingActivation.realPhone
                      : pendingActivation.realEmail;

                  if (pendingActivation.rememberMe) {
                    saveAccountHint({
                      identifier: displayIdent,
                      method: pendingActivation.method,
                      fullName: pendingActivation.fullName,
                      department: finalDept,
                      role: finalRole,
                      isAdmin: finalBootstrapAdmin,
                      lastUsedAt: new Date().toISOString(),
                    });
                    setSavedAccounts(loadSavedAccounts());
                    if (pendingSignupPassword) {
                      await enrollBiometricLogin({
                        uid: pendingActivation.uid,
                        identifier: displayIdent,
                        fullName: pendingActivation.fullName,
                        department: finalDept,
                        method: pendingActivation.method,
                        isAdmin: finalBootstrapAdmin,
                        authEmail: pendingActivation.authEmail,
                        password: pendingSignupPassword,
                      });
                    }
                  }

                  try {
                    sessionStorage.removeItem(PENDING_SIGNUP_KEY);
                  } catch {
                    // Ignore
                  }
                  setPendingSignupPassword('');
                  setPendingActivation(null);
                  setBiometricSessionLocked(false);
                  onProfileCreated({
                    uid: pendingActivation.uid,
                    fullName: pendingActivation.fullName,
                    email: pendingActivation.realEmail,
                    phone: pendingActivation.realPhone,
                    department: finalDept,
                    role: finalRole,
                    approvalStatus: finalApprovalStatus,
                  });
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-5"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-sky-50 border border-[#0A3D73]/20 flex items-center justify-center text-[#0A3D73] shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">{t.activationStepTitle}</h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    {pendingActivation.method === 'email'
                      ? t.activationStepSubtitleEmail
                      : t.activationStepSubtitle}
                  </p>
                </div>
              </div>

              <div className="p-4 bg-sky-50 border border-[#0A3D73]/20 rounded-xl space-y-2">
                <p className="text-xs text-slate-700 leading-relaxed">
                  {pendingActivation.method === 'email'
                    ? t.activationSentEmailNote
                    : t.activationSentPhoneNote}
                </p>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-700 font-mono font-semibold" dir="ltr">
                    {pendingActivation.method === 'email'
                      ? pendingActivation.realEmail
                      : pendingActivation.realPhone}
                  </span>
                  {pendingActivation.method === 'phone' && (
                    <span
                      className="px-3 py-1 bg-white border border-[#0A3D73]/30 rounded-md font-mono font-bold text-base text-[#0A3D73] tracking-widest"
                      dir="ltr"
                    >
                      {pendingActivation.expectedCode}
                    </span>
                  )}
                </div>
              </div>

              {pendingActivation.method === 'email' && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setErrorMsg('');
                    setActivationInfoMsg('');
                    if (!auth.currentUser) {
                      setErrorMsg(t.emailNotVerifiedYet);
                      return;
                    }
                    setSubmitting(true);
                    try {
                      const res = await verifyUserEmailByReloadOrCode(auth.currentUser);
                      if (!res.verified) {
                        setErrorMsg(t.emailNotVerifiedYet);
                        return;
                      }

                      const finalBootstrapAdmin =
                        pendingActivation.realEmail.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL &&
                        Boolean(auth.currentUser.emailVerified);
                      const finalRole = finalBootstrapAdmin
                        ? 'admin'
                        : pendingActivation.requestedRole;
                      const finalApprovalStatus =
                        finalRole === 'admin' || finalRole === 'supervisor' ? 'approved' : 'pending';

                      try {
                        await setDoc(doc(db, 'users', pendingActivation.uid), {
                          uid: pendingActivation.uid,
                          fullName: pendingActivation.fullName,
                          email: pendingActivation.realEmail.slice(0, SCHEMA_LIMITS.emailMax),
                          phone: pendingActivation.realPhone.slice(0, SCHEMA_LIMITS.phoneMax),
                          department: pendingActivation.department,
                          role: finalRole,
                          approvalStatus: finalApprovalStatus,
                          createdAt: serverTimestamp(),
                        });
                      } catch (fsErr) {
                        handleFirestoreError(
                          fsErr,
                          OperationType.CREATE,
                          `users/${pendingActivation.uid}`
                        );
                      }

                      if (pendingActivation.rememberMe) {
                        saveAccountHint({
                          identifier: pendingActivation.realEmail,
                          method: 'email',
                          fullName: pendingActivation.fullName,
                          department: pendingActivation.department,
                          role: finalRole,
                          isAdmin: finalBootstrapAdmin,
                          lastUsedAt: new Date().toISOString(),
                        });
                        setSavedAccounts(loadSavedAccounts());
                        if (pendingSignupPassword) {
                          await enrollBiometricLogin({
                            uid: pendingActivation.uid,
                            identifier: pendingActivation.realEmail,
                            fullName: pendingActivation.fullName,
                            department: pendingActivation.department,
                            method: 'email',
                            isAdmin: finalBootstrapAdmin,
                            authEmail: pendingActivation.authEmail,
                            password: pendingSignupPassword,
                          });
                        }
                      }

                      try {
                        sessionStorage.removeItem(PENDING_SIGNUP_KEY);
                      } catch {
                        // Ignore
                      }
                      setPendingSignupPassword('');
                      setPendingActivation(null);
                      setBiometricSessionLocked(false);
                      onProfileCreated({
                        uid: pendingActivation.uid,
                        fullName: pendingActivation.fullName,
                        email: pendingActivation.realEmail,
                        phone: pendingActivation.realPhone,
                        department: pendingActivation.department,
                        role: finalRole,
                        approvalStatus: finalApprovalStatus,
                      });
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t.activationCheckVerifiedBtn}</span>
                </button>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.activationCodeLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required={pendingActivation.method === 'phone'}
                  value={activationCodeInput}
                  onChange={(e) => setActivationCodeInput(e.target.value)}
                  placeholder={t.activationCodePlaceholder}
                  className="w-full px-3.5 py-3 text-center text-sm font-mono tracking-wide border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {errorMsg}
                </div>
              )}

              {activationInfoMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800">
                  {activationInfoMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {submitting ? t.loadingData : t.activationVerifyBtn}
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    setErrorMsg('');
                    setActivationInfoMsg('');
                    if (pendingActivation.method === 'email') {
                      if (auth.currentUser) {
                        const res = await sendVerificationEmailToUser(auth.currentUser);
                        if (res.sent) {
                          setActivationInfoMsg(t.activationResentSuccess);
                        } else if (res.errorCode === 'auth/too-many-requests') {
                          setErrorMsg(t.activationTooManyRequests);
                        } else {
                          setErrorMsg(t.errAuthFailed);
                        }
                      }
                      return;
                    }
                    const nextCode = String(Math.floor(100000 + Math.random() * 900000));
                    const updated = { ...pendingActivation, expectedCode: nextCode };
                    setPendingActivation(updated);
                    try {
                      sessionStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify(updated));
                    } catch {
                      // Ignore
                    }
                  }}
                  className="text-[#0A3D73] font-semibold hover:underline"
                >
                  {t.activationResendBtn}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      sessionStorage.removeItem(PENDING_SIGNUP_KEY);
                    } catch {
                      // Ignore
                    }
                    setPendingSignupPassword('');
                    setPendingActivation(null);
                    setActivationInfoMsg('');
                    await signOutAccount();
                  }}
                  className="text-slate-600 hover:text-red-600 font-medium"
                >
                  {t.activationBackBtn}
                </button>
              </div>
            </form>
          ) : pendingGoogleUser ? (
            <form onSubmit={handleCompleteGoogleOnboarding} className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-slate-900 mb-1.5">{t.completeProfileTitle}</h2>
                <p className="text-sm text-slate-600">{t.completeProfileSubtitle}</p>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-center justify-between gap-4">
                <span className="truncate font-mono">{pendingGoogleUser.email}</span>
                <button
                  type="button"
                  onClick={() => signOutAccount()}
                  className="text-red-700 hover:underline font-semibold shrink-0"
                >
                  {t.signOutBtn}
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.fullNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={onboardingName}
                  onChange={(e) => setOnboardingName(e.target.value)}
                  placeholder={t.fullNamePlaceholder}
                  maxLength={SCHEMA_LIMITS.fullNameMax}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.phoneLabel}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={onboardingPhone}
                  onChange={(e) => setOnboardingPhone(e.target.value)}
                  placeholder={t.phonePlaceholder}
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.accountRoleLabel}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setOnboardingRole('supervisor')}
                    className={`text-start px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                      onboardingRole === 'supervisor'
                        ? 'bg-[#0A3D73] text-white border-[#0A3D73]'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {t.roleSupervisorLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnboardingRole('senior_manager')}
                    className={`text-start px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                      onboardingRole === 'senior_manager'
                        ? 'bg-[#0A3D73] text-white border-[#0A3D73]'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {t.roleSeniorManagerLabel}
                  </button>
                </div>
              </div>

              {onboardingRole === 'supervisor' ? (
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1.5">
                    {t.departmentLabel}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                      <button
                        key={deptId}
                        type="button"
                        onClick={() => setOnboardingDept(deptId)}
                        className={`text-start px-3.5 py-3 rounded-lg border text-sm font-medium transition-colors ${
                          onboardingDept === deptId
                            ? 'bg-[#0A3D73] text-white border-[#0A3D73]'
                            : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {getDepartmentLabel(deptId, lang)}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#0A3D73] shrink-0" />
                    <span>{t.departmentNotice}</span>
                  </p>
                </div>
              ) : (
                <div className="p-3.5 bg-sky-50 border border-[#0A3D73]/25 rounded-lg text-xs text-[#0A3D73] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t.seniorManagerSignupNotice}</span>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {submitting ? t.loadingData : t.saveProfileBtn}
              </button>
            </form>
          ) : pendingApprovalProfile ? (
            <div className="space-y-6 text-center">
              <div
                className={`mx-auto w-16 h-16 rounded-2xl border flex items-center justify-center ${
                  pendingApprovalProfile.approvalStatus === 'rejected'
                    ? 'bg-red-50 border-red-200 text-red-600'
                    : 'bg-amber-50 border-amber-200 text-amber-600'
                }`}
              >
                {pendingApprovalProfile.approvalStatus === 'rejected' ? (
                  <ShieldAlert className="w-8 h-8" />
                ) : (
                  <Clock className="w-8 h-8" />
                )}
              </div>

              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {pendingApprovalProfile.approvalStatus === 'rejected'
                    ? t.rejectedApprovalTitle
                    : t.pendingApprovalTitle}
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  {pendingApprovalProfile.approvalStatus === 'rejected'
                    ? t.rejectedApprovalDesc
                    : t.pendingApprovalDesc}
                </p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-start space-y-1">
                <div className="text-sm font-bold text-slate-900">{pendingApprovalProfile.fullName}</div>
                <div className="text-xs text-slate-600 font-mono" dir="ltr">
                  {pendingApprovalProfile.phone || pendingApprovalProfile.email}
                </div>
                <div className="text-xs font-semibold text-[#0A3D73] pt-1">
                  {t.seniorManagerBadge} ·{' '}
                  {pendingApprovalProfile.approvalStatus === 'rejected'
                    ? t.statusRejected
                    : t.statusPending}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                {onRefreshApprovalStatus && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={async () => {
                      setSubmitting(true);
                      try {
                        await onRefreshApprovalStatus();
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
                  >
                    <RefreshCw className={`w-4 h-4 ${submitting ? 'animate-spin' : ''}`} />
                    <span>{t.refreshStatusBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBiometricSessionLocked(false);
                    signOutAccount();
                  }}
                  className="flex-1 py-3 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg transition-colors"
                >
                  {t.signOutBtn}
                </button>
              </div>
            </div>
          ) : forgotMode ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-sky-50 border border-[#0A3D73]/20 flex items-center justify-center text-[#0A3D73] shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">{t.forgotPasswordTitle}</h2>
                  <p className="text-xs sm:text-sm text-slate-600">{t.forgotPasswordSubtitle}</p>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setErrorMsg('');
                  setResetSuccessMsg('');
                  const trimmed = resetEmail.trim().toLowerCase();
                  if (!trimmed || !trimmed.includes('@')) {
                    setErrorMsg(t.errInvalidEmail);
                    return;
                  }
                  setSubmitting(true);
                  try {
                    await requestPasswordReset(trimmed);
                    setResetSent(true);
                    setResetSuccessMsg(t.resetEmailSentSuccess);
                  } catch (err: unknown) {
                    const code = (err as { code?: string })?.code || '';
                    if (code === 'auth/too-many-requests') {
                      setErrorMsg(t.activationTooManyRequests);
                    } else if (code === 'auth/user-not-found') {
                      setErrorMsg(t.errWrongCredentials);
                    } else {
                      setErrorMsg(t.errAuthFailed);
                    }
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1.5">
                    {t.emailLabel} *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute top-3 start-3.5" />
                    <input
                      type="email"
                      dir="ltr"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder={t.emailPlaceholder}
                      className="w-full ps-10 pe-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {submitting ? t.loadingData : t.sendResetEmailBtn}
                </button>
              </form>

              {resetSuccessMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs sm:text-sm text-emerald-800">
                  {resetSuccessMsg}
                </div>
              )}

              {/* In-app verification code + new password completion */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setErrorMsg('');
                  setResetSuccessMsg('');
                  if (!resetCodeInput.trim()) {
                    setErrorMsg(t.errResetCodeInvalid);
                    return;
                  }
                  if (resetNewPassword.length < 6) {
                    setErrorMsg(t.errShortPassword);
                    return;
                  }
                  setSubmitting(true);
                  try {
                    const updatedEmail = await confirmPasswordResetWithCode(
                      resetCodeInput,
                      resetNewPassword
                    );
                    setIdentifier(updatedEmail || resetEmail.trim().toLowerCase());
                    setPassword('');
                    setMethod('email');
                    setMode('signin');
                    setForgotMode(false);
                    setResetSent(false);
                    setResetCodeInput('');
                    setResetNewPassword('');
                    setResetSuccessMsg(t.passwordResetDoneSuccess);
                  } catch {
                    setErrorMsg(t.errResetCodeInvalid);
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="pt-4 border-t border-slate-200 space-y-3"
              >
                {!resetSent && (
                  <p className="text-xs text-slate-500">
                    {lang === 'ar'
                      ? 'إذا وصلك كود أو رابط التحقق على بريدك، يمكنك لصقه مباشرة أدناه لتعيين كلمة مرور جديدة:'
                      : 'If you already have a verification code or reset link from email, paste it below:'}
                  </p>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.resetVerifyCodeLabel}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={resetCodeInput}
                    onChange={(e) => setResetCodeInput(e.target.value)}
                    placeholder={t.resetVerifyCodePlaceholder}
                    className="w-full px-3.5 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.newPasswordLabel}
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder={t.passwordPlaceholder}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors"
                >
                  {t.confirmResetBtn}
                </button>
              </form>

              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setErrorMsg('');
                }}
                className="w-full py-2 text-xs font-semibold text-[#0A3D73] hover:underline"
              >
                {t.backToSignInBtn}
              </button>
            </div>
          ) : showBiometricCard && biometricRecord ? (
            <div className="space-y-6 text-center">
              <div className="mx-auto w-16 h-16 rounded-2xl bg-sky-50 border border-[#0A3D73]/20 flex items-center justify-center gap-1 text-[#0A3D73]">
                <Fingerprint className="w-7 h-7" />
                <ScanFace className="w-6 h-6" />
              </div>

              <div>
                <h2 className="text-xl font-bold text-slate-900">{t.biometricUnlockTitle}</h2>
                <p className="text-sm text-slate-600 mt-1.5">{t.biometricUnlockSubtitle}</p>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-start">
                <div className="text-sm font-bold text-slate-900">{biometricRecord.fullName}</div>
                <div className="text-xs text-slate-600 font-mono mt-0.5">
                  {biometricRecord.identifier} ·{' '}
                  {biometricRecord.isAdmin
                    ? t.adminRoleBadge
                    : getDepartmentLabel(biometricRecord.department, lang)}
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleBiometricSignIn}
                className="w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                <Fingerprint className="w-5 h-5" />
                <span>{submitting ? t.loadingData : t.biometricUnlockBtn}</span>
              </button>

              <div className="flex items-center justify-between text-xs pt-2">
                <button
                  type="button"
                  onClick={handleSwitchFromBiometric}
                  className="text-[#0A3D73] font-semibold hover:underline"
                >
                  {t.biometricUsePasswordInstead}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearBiometricRecord();
                    setBiometricRecord(null);
                    setShowBiometricCard(false);
                  }}
                  className="text-slate-500 hover:text-red-600"
                >
                  {t.removeSaved}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Quick Biometric Banner if saved record exists */}
              {biometricRecord && (
                <button
                  type="button"
                  onClick={handleBiometricSignIn}
                  disabled={submitting}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/30 rounded-xl text-start transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Fingerprint className="w-5 h-5 text-[#0A3D73] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#0A3D73]">{t.biometricUnlockBtn}</div>
                      <div className="text-xs text-slate-600 truncate">
                        {biometricRecord.fullName} · {biometricRecord.identifier}
                      </div>
                    </div>
                  </div>
                  <ScanFace className="w-5 h-5 text-[#0A3D73] shrink-0" />
                </button>
              )}

              {/* Sign In / Create Account Switcher */}
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg('');
                  }}
                  className={`py-2.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'signin'
                      ? 'bg-white text-[#0A3D73] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.signInTab}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg('');
                  }}
                  className={`py-2.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-white text-[#0A3D73] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.signUpTab}
                </button>
              </div>

              {/* Saved Accounts Quick Select */}
              {mode === 'signin' && savedAccounts.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500">{t.savedAccountsTitle}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {savedAccounts.map((hint) => (
                      <div
                        key={`${hint.method}:${hint.identifier}`}
                        onClick={() => handleApplySavedHint(hint)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleApplySavedHint(hint);
                        }}
                        className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {hint.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate font-mono">
                            {hint.identifier} ·{' '}
                            {hint.isAdmin
                              ? t.adminRoleBadge
                              : hint.role === 'senior_manager'
                              ? t.seniorManagerBadge
                              : getDepartmentLabel(hint.department, lang)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleRemoveHint(e, hint)}
                          aria-label={t.removeSaved}
                          className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleEmailOrPhoneSubmit} className="space-y-4">
                {/* Email vs Kuwait Phone selector */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMethod('email');
                      setIdentifier('');
                      setErrorMsg('');
                    }}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      method === 'email'
                        ? 'bg-sky-50 border-[#0A3D73] text-[#0A3D73]'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Mail className="w-4 h-4 shrink-0" />
                    <span>{t.loginMethodEmail}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMethod('phone');
                      setIdentifier('');
                      setErrorMsg('');
                    }}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      method === 'phone'
                        ? 'bg-sky-50 border-[#0A3D73] text-[#0A3D73]'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>{t.loginMethodPhone}</span>
                  </button>
                </div>

                {mode === 'signup' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-800 mb-1.5">
                        {t.fullNameLabel}
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-400 absolute top-3 start-3.5" />
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={t.fullNamePlaceholder}
                          maxLength={SCHEMA_LIMITS.fullNameMax}
                          className="w-full ps-10 pe-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-800 mb-1.5">
                        {t.accountRoleLabel}
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSignupRole('supervisor')}
                          className={`text-start px-3 py-2.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                            signupRole === 'supervisor'
                              ? 'bg-[#0A3D73] text-white border-[#0A3D73]'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {t.roleSupervisorLabel}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSignupRole('senior_manager')}
                          className={`text-start px-3 py-2.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors ${
                            signupRole === 'senior_manager'
                              ? 'bg-[#0A3D73] text-white border-[#0A3D73]'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {t.roleSeniorManagerLabel}
                        </button>
                      </div>
                    </div>

                    {signupRole === 'supervisor' ? (
                      <div>
                        <label className="block text-sm font-medium text-slate-800 mb-1.5">
                          {t.departmentLabel}
                        </label>
                        <div className="relative">
                          <Building2 className="w-4 h-4 text-slate-400 absolute top-3 start-3.5 pointer-events-none" />
                          <select
                            value={department}
                            onChange={(e) => setDepartment(e.target.value as DepartmentId)}
                            className="w-full ps-10 pe-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                          >
                            {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                              <option key={deptId} value={deptId}>
                                {getDepartmentLabel(deptId, lang)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500">{t.departmentNotice}</p>
                      </div>
                    ) : (
                      <div className="p-3 bg-sky-50 border border-[#0A3D73]/25 rounded-lg text-xs text-[#0A3D73] flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{t.seniorManagerSignupNotice}</span>
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1.5">
                    {method === 'email' ? t.emailLabel : t.phoneLabel}
                  </label>
                  <div className="relative">
                    {method === 'email' ? (
                      <Mail className="w-4 h-4 text-slate-400 absolute top-3 start-3.5" />
                    ) : (
                      <Phone className="w-4 h-4 text-slate-400 absolute top-3 start-3.5" />
                    )}
                    <input
                      type={method === 'email' ? 'email' : 'tel'}
                      dir="ltr"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={method === 'email' ? t.emailPlaceholder : t.phonePlaceholder}
                      className="w-full ps-10 pe-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-sm font-medium text-slate-800">
                      {t.passwordLabel}
                    </label>
                    {mode === 'signin' && method === 'email' && (
                      <button
                        type="button"
                        onClick={() => {
                          setForgotMode(true);
                          setResetEmail(identifier);
                          setResetSent(false);
                          setResetSuccessMsg('');
                          setErrorMsg('');
                        }}
                        className="text-xs font-semibold text-[#0A3D73] hover:underline"
                      >
                        {t.forgotPasswordLink}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute top-3 start-3.5" />
                    <input
                      type="password"
                      dir="ltr"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t.passwordPlaceholder}
                      className="w-full ps-10 pe-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0A3D73] focus:ring-[#0A3D73]"
                  />
                  <span>{t.rememberMe}</span>
                </label>

                {errorMsg && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                    {errorMsg}
                  </div>
                )}

                {resetSuccessMsg && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800">
                    {resetSuccessMsg}
                  </div>
                )}

                {showProviderSetupHelp && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
                    <div className="text-sm font-semibold text-amber-900">
                      {t.emailProviderNoticeTitle}
                    </div>
                    <p className="text-xs text-amber-800 leading-relaxed">
                      {t.emailProviderNoticeBody}
                    </p>
                    <a
                      href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-xs font-semibold text-[#0A3D73] underline"
                    >
                      {t.openConsoleLink}
                    </a>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {submitting
                    ? t.loadingData
                    : mode === 'signin'
                    ? t.signInBtn
                    : t.signUpBtn}
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink mx-3 text-xs text-slate-500">{t.orDivider}</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-[#0A3D73]" />
                <span>{t.googleSignInBtn}</span>
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
