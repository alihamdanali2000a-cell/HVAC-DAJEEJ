import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Briefcase,
  CheckCircle2,
  Clock,
  Fingerprint,
  Lock,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  enrollBiometricLogin,
  getSavedBiometricRecord,
  isBiometricSessionLocked,
  setBiometricSessionLocked,
} from './biometricAuth';
import { AuthScreen, saveAccountHint } from './components/AuthScreen';
import { EmployeesView } from './components/EmployeesView';
import { AddEmployeeView } from './components/AddEmployeeView';
import { OvertimeView } from './components/OvertimeView';
import { ProjectsView } from './components/ProjectsView';
import { AttendanceGpsView } from './components/AttendanceGpsView';
import { NotificationsView } from './components/NotificationsView';
import { SettingsView } from './components/SettingsView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, db, handleFirestoreError, OperationType, signOutAccount } from './firebase';
import { DEPARTMENTS, getDepartmentLabel, translations } from './i18n';
import {
  DEFAULT_NOTIFICATION_PREFS,
  getNotificationPrefs,
  getTodaySelfPunches,
  isAlertTypeEnabled,
  saveNotificationPrefs,
  triggerBrowserNotification,
} from './notificationPrefs';
import {
  ActivationCode,
  ActiveTab,
  ActivityAlert,
  ADMIN_BOOTSTRAP_EMAIL,
  ADMIN_DASHBOARD_UID,
  AttendanceLog,
  CompletedProject,
  DepartmentId,
  Employee,
  Language,
  MonthlyArchive,
  NotificationMessage,
  NotificationPreferences,
  NotificationTarget,
  OvertimeLog,
  ProjectCatalogItem,
  UserProfile,
} from './types';
import {
  computeActiveMonthOvertime,
  getCurrentMonthKey,
  getCurrentYearKey,
  saveMonthlyArchiveToFirestore,
} from './utils/reportingAndExport';

const LAST_SEEN_NOTIF_KEY = 'hvac_dajeej_last_seen_notif_v1';

function getCreatedMillis(val: unknown): number {
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function WorkspaceApp() {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('hvac_dajeej_lang');
      return saved === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  const [biometricLocked, setBiometricLocked] = useState<boolean>(() => isBiometricSessionLocked());
  const [biometricEnrolled, setBiometricEnrolled] = useState<boolean>(() => !!getSavedBiometricRecord());
  const [biometricBanner, setBiometricBanner] = useState('');

  const [activeTab, setActiveTab] = useState<ActiveTab>('employees');
  const [tabHistory, setTabHistory] = useState<ActiveTab[]>([]);
  const [subPageOpen, setSubPageOpen] = useState(false);
  const subPageCloseRef = useRef<(() => void) | null>(null);
  const [preselectedEmpId, setPreselectedEmpId] = useState<string | undefined>(undefined);
  const [adminDeptFilter, setAdminDeptFilter] = useState<NotificationTarget>('all');
  const [adminViewMode, setAdminViewMode] = useState<'admin_dashboard' | 'workspace'>('admin_dashboard');

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [overtimeLogs, setOvertimeLogs] = useState<OvertimeLog[]>([]);
  const [projects, setProjects] = useState<CompletedProject[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationMessage[]>([]);
  const [activityAlerts, setActivityAlerts] = useState<ActivityAlert[]>([]);
  const [activationCodes, setActivationCodes] = useState<ActivationCode[]>([]);
  const [seniorManagers, setSeniorManagers] = useState<UserProfile[]>([]);
  const [monthlyArchives, setMonthlyArchives] = useState<MonthlyArchive[]>([]);
  const [projectCatalog, setProjectCatalog] = useState<ProjectCatalogItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() => ({
    ...DEFAULT_NOTIFICATION_PREFS,
  }));

  const [lastSeenNotifMs, setLastSeenNotifMs] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(LAST_SEEN_NOTIF_KEY) || '0') || 0;
    } catch {
      return 0;
    }
  });
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const alertsInitializedRef = useRef(false);
  const autoArchivedMonthsRef = useRef<Set<string>>(new Set());

  const t = translations[lang];

  const isDedicatedAdminUid = Boolean(firebaseUser && firebaseUser.uid === ADMIN_DASHBOARD_UID);
  const isAdmin = Boolean(
    firebaseUser &&
      (isDedicatedAdminUid ||
        hasAdminDoc ||
        (firebaseUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL && firebaseUser.emailVerified))
  );
  const isApprovedSeniorManager = Boolean(
    !isAdmin && profile?.role === 'senior_manager' && profile?.approvalStatus === 'approved'
  );
  const isPendingOrRejectedManager = Boolean(
    !isAdmin && profile?.role === 'senior_manager' && profile?.approvalStatus !== 'approved'
  );
  const canViewAllDepartments = isAdmin || isApprovedSeniorManager;

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('hvac_dajeej_lang', lang);
    } catch {
      // Ignore
    }
  }, [lang]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setHasAdminDoc(false);
        setEmployees([]);
        setOvertimeLogs([]);
        setProjects([]);
        setAttendanceLogs([]);
        setNotifications([]);
        setActivityAlerts([]);
        setActivationCodes([]);
        setSeniorManagers([]);
        setMonthlyArchives([]);
        setProjectCatalog([]);
        autoArchivedMonthsRef.current.clear();
        setAdminViewMode('admin_dashboard');
        setAuthReady(true);
        return;
      }

      if (user.uid === ADMIN_DASHBOARD_UID) {
        setAdminViewMode('admin_dashboard');
      }

      setProfileLoading(true);
      try {
        const [userSnap, adminSnap] = await Promise.all([
          getDoc(doc(db, 'users', user.uid)),
          getDoc(doc(db, 'admins', user.uid)).catch(() => null),
        ]);
        setHasAdminDoc(Boolean(adminSnap?.exists()));
        if (userSnap.exists()) {
          setProfile(userSnap.data() as UserProfile);
        } else {
          setProfile(null);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      } finally {
        setProfileLoading(false);
        setAuthReady(true);
      }
    });

    return unsub;
  }, []);

  // Load per-user granular notification preferences
  useEffect(() => {
    if (profile?.uid) {
      setNotifPrefs(getNotificationPrefs(profile.uid));
    }
  }, [profile?.uid]);

  // Keep Senior Manager approval status synced in real time so Admin approval unlocks portal immediately
  useEffect(() => {
    if (!authReady || !firebaseUser || profile?.role !== 'senior_manager') return;
    const unsubSelf = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`)
    );
    return unsubSelf;
  }, [authReady, firebaseUser, profile?.role]);

  // Subscribe strictly according to role:
  // - Admin: full cross-department visibility + notifications + activationCodes + seniorManagers approvals
  // - Approved Senior Manager: cross-department read visibility + notifications
  // - Department supervisor: strictly scoped to own department + notifications for 'all' or own department
  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      !profile ||
      biometricLocked ||
      isPendingOrRejectedManager ||
      (isDedicatedAdminUid && adminViewMode === 'admin_dashboard')
    ) {
      return;
    }

    const dept = profile.department;
    setDataLoading(true);

    const empQ = canViewAllDepartments
      ? adminDeptFilter === 'all'
        ? query(collection(db, 'employees'), limit(250))
        : query(collection(db, 'employees'), where('department', '==', adminDeptFilter), limit(200))
      : query(collection(db, 'employees'), where('department', '==', dept), limit(150));

    const otQ = adminDeptFilter === 'all'
      ? query(collection(db, 'overtimeLogs'), limit(250))
      : query(collection(db, 'overtimeLogs'), where('department', '==', adminDeptFilter), limit(200));

    const projQ = canViewAllDepartments
      ? adminDeptFilter === 'all'
        ? query(collection(db, 'completedProjects'), limit(250))
        : query(collection(db, 'completedProjects'), where('department', '==', adminDeptFilter), limit(200))
      : query(collection(db, 'completedProjects'), where('department', '==', dept), limit(200));

    const attQ = adminDeptFilter === 'all'
      ? query(collection(db, 'attendanceLogs'), limit(250))
      : query(collection(db, 'attendanceLogs'), where('department', '==', adminDeptFilter), limit(200));

    const notifQ = canViewAllDepartments
      ? query(collection(db, 'notifications'), limit(100))
      : query(
          collection(db, 'notifications'),
          where('targetDepartment', 'in', ['all', dept]),
          limit(100)
        );

    const unsubEmp = onSnapshot(
      empQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Employee, 'id'>) }))
          .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));
        setEmployees(list);
        setDataLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
    );

    const unsubOt = canViewAllDepartments
      ? onSnapshot(
          otQ,
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<OvertimeLog, 'id'>) }))
              .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));
            setOvertimeLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'overtimeLogs')
        )
      : (() => {
          setOvertimeLogs([]);
          return () => {};
        })();

    const unsubProj = onSnapshot(
      projQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CompletedProject, 'id'>) }))
          .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));
        setProjects(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'completedProjects')
    );

    const unsubAtt = canViewAllDepartments
      ? onSnapshot(
          attQ,
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceLog, 'id'>) }))
              .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));
            setAttendanceLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'attendanceLogs')
        )
      : (() => {
          setAttendanceLogs([]);
          return () => {};
        })();

    const unsubNotif = onSnapshot(
      notifQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationMessage, 'id'>) }))
          .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubCodes = isAdmin
      ? onSnapshot(
          query(collection(db, 'activationCodes'), limit(100)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<ActivationCode, 'id'>) }))
              .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));
            setActivationCodes(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'activationCodes')
        )
      : () => {};

    const unsubManagers = isAdmin
      ? onSnapshot(
          query(collection(db, 'users'), where('role', '==', 'senior_manager'), limit(100)),
          (snap) => {
            const list = snap.docs
              .map((d) => d.data() as UserProfile)
              .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));
            setSeniorManagers(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      : () => {};

    const unsubActivityAlerts = canViewAllDepartments
      ? onSnapshot(
          query(collection(db, 'activityAlerts'), limit(80)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityAlert, 'id'>) }))
              .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));

            if (!alertsInitializedRef.current) {
              list.forEach((item) => seenAlertIdsRef.current.add(item.id));
              alertsInitializedRef.current = true;
            } else {
              for (const item of list) {
                if (!seenAlertIdsRef.current.has(item.id)) {
                  seenAlertIdsRef.current.add(item.id);
                  if (
                    item.actorUid !== profile.uid &&
                    isAlertTypeEnabled(item.alertType, notifPrefs)
                  ) {
                    triggerBrowserNotification(
                      lang === 'ar' ? item.titleAr : item.titleEn,
                      lang === 'ar' ? item.bodyAr : item.bodyEn,
                      notifPrefs.browserPushEnabled
                    );
                  }
                }
              }
            }
            setActivityAlerts(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'activityAlerts')
        )
      : (() => {
          setActivityAlerts([]);
          return () => {};
        })();

    const unsubMonthlyArchives = canViewAllDepartments
      ? onSnapshot(
          query(collection(db, 'monthlyArchives'), limit(120)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<MonthlyArchive, 'id'>) }))
              .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
            setMonthlyArchives(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'monthlyArchives')
        )
      : (() => {
          setMonthlyArchives([]);
          return () => {};
        })();

    const catalogQ = canViewAllDepartments
      ? query(collection(db, 'projectCatalog'), limit(250))
      : query(
          collection(db, 'projectCatalog'),
          where('department', 'in', ['all', dept]),
          limit(250)
        );

    const unsubCatalog = onSnapshot(
      catalogQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectCatalogItem, 'id'>) }))
          .sort((a, b) => getCreatedMillis(b.createdAt) - getCreatedMillis(a.createdAt));
        setProjectCatalog(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'projectCatalog')
    );

    return () => {
      unsubEmp();
      unsubOt();
      unsubProj();
      unsubAtt();
      unsubNotif();
      unsubCodes();
      unsubManagers();
      unsubActivityAlerts();
      unsubMonthlyArchives();
      unsubCatalog();
    };
  }, [
    authReady,
    firebaseUser,
    profile,
    isAdmin,
    isDedicatedAdminUid,
    adminViewMode,
    canViewAllDepartments,
    isPendingOrRejectedManager,
    adminDeptFilter,
    biometricLocked,
    notifPrefs,
    lang,
  ]);

  // Mark notifications & activity alerts as seen when viewing Notifications tab
  useEffect(() => {
    if (activeTab === 'notifications' && (notifications.length > 0 || activityAlerts.length > 0)) {
      const latestMs = Math.max(
        ...notifications.map((n) => getCreatedMillis(n.createdAt)),
        ...activityAlerts.map((a) => getCreatedMillis(a.createdAt)),
        Date.now()
      );
      setLastSeenNotifMs(latestMs);
      try {
        localStorage.setItem(LAST_SEEN_NOTIF_KEY, String(latestMs));
      } catch {
        // Ignore
      }
    }
  }, [activeTab, notifications, activityAlerts]);

  const pendingManagerCount = useMemo(
    () => (isAdmin ? seniorManagers.filter((m) => m.approvalStatus === 'pending').length : 0),
    [isAdmin, seniorManagers]
  );

  const smartReminderCount = useMemo(() => {
    let count = 0;
    if (
      notifPrefs.forgotProjectReminder &&
      projects.some((p) => p.projectStatus === 'in_progress')
    ) {
      count += 1;
    }
    if (notifPrefs.forgotAttendanceReminder && profile?.uid) {
      const todayStr = new Date().toISOString().slice(0, 10);
      if (canViewAllDepartments) {
        const todayAll = attendanceLogs.filter((a) => a.punchDate === todayStr);
        const ins = todayAll.filter((a) => a.punchType === 'check_in').length;
        const outs = todayAll.filter((a) => a.punchType === 'check_out').length;
        if (todayAll.length === 0 || ins > outs) count += 1;
      } else {
        const selfToday = getTodaySelfPunches(profile.uid, todayStr);
        const ins = selfToday.filter((a) => a.punchType === 'check_in').length;
        const outs = selfToday.filter((a) => a.punchType === 'check_out').length;
        if (selfToday.length === 0 || ins > outs) count += 1;
      }
    }
    return count;
  }, [
    notifPrefs.forgotProjectReminder,
    notifPrefs.forgotAttendanceReminder,
    projects,
    canViewAllDepartments,
    attendanceLogs,
    profile?.uid,
  ]);

  const unreadNotifCount = useMemo(() => {
    if (activeTab === 'notifications') return pendingManagerCount;
    const unreadBroadcasts = notifPrefs.adminBroadcasts
      ? notifications.filter((n) => getCreatedMillis(n.createdAt) > lastSeenNotifMs).length
      : 0;
    const unreadAlerts = canViewAllDepartments
      ? activityAlerts.filter(
          (a) =>
            isAlertTypeEnabled(a.alertType, notifPrefs) &&
            getCreatedMillis(a.createdAt) > lastSeenNotifMs
        ).length
      : 0;
    return unreadBroadcasts + unreadAlerts + pendingManagerCount + smartReminderCount;
  }, [
    activeTab,
    notifications,
    activityAlerts,
    lastSeenNotifMs,
    pendingManagerCount,
    smartReminderCount,
    canViewAllDepartments,
    notifPrefs,
  ]);

  // Auto-save full monthly summary for completed past months so overtime cleanly resets each month without losing history
  useEffect(() => {
    if (!canViewAllDepartments || adminDeptFilter !== 'all' || !profile || dataLoading) return;
    const currentMonthKey = getCurrentMonthKey();
    const pastMonths = new Set<string>();
    for (const l of overtimeLogs) {
      const m = l.workDate?.slice(0, 7);
      if (m && /^\d{4}-\d{2}$/.test(m) && m < currentMonthKey) pastMonths.add(m);
    }
    for (const p of projects) {
      const m = p.completionDate?.slice(0, 7);
      if (m && /^\d{4}-\d{2}$/.test(m) && m < currentMonthKey) pastMonths.add(m);
    }
    for (const a of attendanceLogs) {
      const m = a.punchDate?.slice(0, 7);
      if (m && /^\d{4}-\d{2}$/.test(m) && m < currentMonthKey) pastMonths.add(m);
    }

    const existingAllMonths = new Set(
      monthlyArchives.filter((a) => a.scopeDepartment === 'all').map((a) => a.monthKey)
    );

    const missingMonths = Array.from(pastMonths).filter(
      (m) => !existingAllMonths.has(m) && !autoArchivedMonthsRef.current.has(m)
    );
    if (missingMonths.length === 0) return;

    missingMonths.forEach((m) => autoArchivedMonthsRef.current.add(m));
    (async () => {
      for (const monthKey of missingMonths) {
        try {
          await saveMonthlyArchiveToFirestore({
            monthKey,
            scopeDepartment: 'all',
            overtimeLogs,
            projects,
            attendanceLogs,
            profile,
            overtimeResetApplied: true,
            resetCutoffMs: 0,
            autoGenerated: true,
            notes: '',
          });
        } catch {
          // Non-fatal background archive
        }
      }
    })();
  }, [
    canViewAllDepartments,
    adminDeptFilter,
    profile,
    dataLoading,
    overtimeLogs,
    projects,
    attendanceLogs,
    monthlyArchives,
  ]);

  const handleSaveMonthArchive = useCallback(
    async (monthKey: string, resetOvertime: boolean) => {
      if (!profile || !canViewAllDepartments) return;
      await saveMonthlyArchiveToFirestore({
        monthKey,
        scopeDepartment: adminDeptFilter,
        overtimeLogs,
        projects,
        attendanceLogs,
        profile,
        overtimeResetApplied: resetOvertime,
        resetCutoffMs: resetOvertime ? Date.now() : 0,
        autoGenerated: false,
      });
    },
    [profile, canViewAllDepartments, adminDeptFilter, overtimeLogs, projects, attendanceLogs]
  );

  const activeMonthOvertime = useMemo(
    () =>
      computeActiveMonthOvertime({
        overtimeLogs,
        monthlyArchives,
        currentMonthKey: getCurrentMonthKey(),
      }),
    [overtimeLogs, monthlyArchives]
  );

  const currentYearOvertimeHours = useMemo(() => {
    const yr = getCurrentYearKey();
    return overtimeLogs
      .filter((l) => l.workDate.startsWith(yr))
      .reduce((sum, item) => sum + Number(item.overtimeHours || 0), 0);
  }, [overtimeLogs]);

  const todayPunchesCount = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return attendanceLogs.filter((a) => a.punchDate === today).length;
  }, [attendanceLogs]);

  const handleNavigate = (tab: ActiveTab, empId?: string) => {
    if (tab !== activeTab) {
      setTabHistory((prev) => [...prev.slice(-15), activeTab]);
    }
    subPageCloseRef.current = null;
    setSubPageOpen(false);
    setPreselectedEmpId(empId);
    setActiveTab(tab);
  };

  const handleSubPageChange = useCallback((isOpen: boolean, closeFn?: () => void) => {
    setSubPageOpen(isOpen);
    subPageCloseRef.current = closeFn || null;
  }, []);

  const canGoBack = subPageOpen || tabHistory.length > 0 || activeTab !== 'employees';

  const handleGoBack = () => {
    if (subPageOpen && subPageCloseRef.current) {
      subPageCloseRef.current();
      return;
    }
    if (tabHistory.length > 0) {
      const prevTab = tabHistory[tabHistory.length - 1];
      setTabHistory((prev) => prev.slice(0, -1));
      setPreselectedEmpId(undefined);
      setActiveTab(prevTab);
      return;
    }
    if (activeTab !== 'employees') {
      setPreselectedEmpId(undefined);
      setActiveTab('employees');
    }
  };

  const handleUpdateNotifPrefs = (next: NotificationPreferences) => {
    setNotifPrefs(next);
    saveNotificationPrefs(profile?.uid, next);
  };

  const handleEnrollBiometricNow = async () => {
    if (!firebaseUser || !profile) return;
    setBiometricBanner('');
    const identifier = profile.phone || profile.email || profile.fullName;
    const method: 'email' | 'phone' | 'google' = firebaseUser.providerData.some(
      (p) => p.providerId === 'google.com'
    )
      ? 'google'
      : profile.phone && !profile.email
      ? 'phone'
      : 'email';

    saveAccountHint({
      identifier,
      method,
      fullName: profile.fullName,
      department: profile.department,
      role: profile.role,
      isAdmin,
      lastUsedAt: new Date().toISOString(),
    });

    const res = await enrollBiometricLogin({
      uid: profile.uid,
      identifier,
      fullName: profile.fullName,
      department: profile.department,
      method,
      isAdmin,
    });

    if (res.enrolled) {
      setBiometricEnrolled(true);
      setBiometricBanner(res.hardwareUsed ? t.biometricEnrolledSuccess : t.biometricNotSupported);
    }
  };

  const handleLockWithBiometric = async () => {
    if (!biometricEnrolled) {
      await handleEnrollBiometricNow();
    }
    setBiometricSessionLocked(true);
    setBiometricLocked(true);
  };

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 gap-4">
        <img
          src="/assets/aistudio/HVAC_LOGO_NEW_90016b49.jpg"
          alt="HVAC Dajeej"
          referrerPolicy="no-referrer"
          className="w-40 h-auto object-contain"
        />
        <p className="text-sm font-medium text-slate-600">{t.loadingData}</p>
      </div>
    );
  }

  const handleRefreshApprovalStatus = async () => {
    if (!firebaseUser) return;
    try {
      const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (snap.exists()) {
        setProfile(snap.data() as UserProfile);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
    }
  };

  if (firebaseUser && isDedicatedAdminUid && !biometricLocked && adminViewMode === 'admin_dashboard') {
    return (
      <AdminDashboardView
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
        adminEmail={firebaseUser.email || profile?.email || ''}
        adminUid={firebaseUser.uid}
        onSignOut={() => {
          setBiometricSessionLocked(false);
          signOutAccount();
        }}
        canOpenStandardWorkspace={Boolean(profile)}
        onOpenStandardWorkspace={() => setAdminViewMode('workspace')}
      />
    );
  }

  if (!firebaseUser || !profile || biometricLocked || isPendingOrRejectedManager) {
    return (
      <AuthScreen
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
        pendingGoogleUser={firebaseUser && !profile ? firebaseUser : null}
        pendingApprovalProfile={isPendingOrRejectedManager ? profile : null}
        onRefreshApprovalStatus={handleRefreshApprovalStatus}
        biometricLockedUser={biometricLocked && firebaseUser && profile ? firebaseUser : null}
        onBiometricUnlocked={() => {
          setBiometricLocked(false);
          setBiometricEnrolled(!!getSavedBiometricRecord());
        }}
        onProfileCreated={(created) => {
          setProfile(created);
          setBiometricEnrolled(!!getSavedBiometricRecord());
        }}
      />
    );
  }

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }[] = [
    { id: 'employees', label: t.navEmployees, icon: Users },
    ...(!canViewAllDepartments
      ? [{ id: 'add_employee' as ActiveTab, label: t.navAddEmployee, icon: UserPlus }]
      : []),
    { id: 'overtime', label: t.navOvertime, icon: Clock },
    { id: 'projects', label: t.navProjects, icon: Briefcase },
    { id: 'attendance', label: t.navAttendance, icon: Fingerprint },
    { id: 'notifications', label: t.navNotifications, icon: Bell, badgeCount: unreadNotifCount },
    { id: 'settings', label: t.navSettings, icon: Settings },
  ];

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: Brand — Nav Links — Back Button (Language & Sign Out live in General Settings) */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => handleNavigate('employees')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0A3D73] whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/HVAC_LOGO_NEW_90016b49.jpg"
              alt="HVAC Dajeej"
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain"
            />
            <span>{t.brandName}</span>
          </button>

          <nav className="hidden xl:flex items-center gap-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`inline-flex items-center gap-1.5 py-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-[#0A3D73] text-[#0A3D73] font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.badgeCount && item.badgeCount > 0 ? (
                    <span className="ms-1 text-xs font-mono font-bold text-red-600">
                      ({item.badgeCount})
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isDedicatedAdminUid && (
              <button
                type="button"
                onClick={() => setAdminViewMode('admin_dashboard')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t.adminOpenDashboardBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleGoBack}
              disabled={!canGoBack}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                canGoBack
                  ? 'bg-[#0A3D73] hover:bg-[#08315d] text-white'
                  : 'bg-slate-100 text-slate-400 cursor-default'
              }`}
            >
              <BackIcon className="w-3.5 h-3.5" />
              <span>{t.backBtn}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile / Tablet Navigation Strip */}
      <div className="xl:hidden bg-white border-b border-slate-200 px-4 py-2 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                  isActive ? 'bg-[#0A3D73] text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {item.badgeCount && item.badgeCount > 0 ? (
                  <span className="font-mono font-bold">({item.badgeCount})</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Access Scope, Admin Department Filter & Biometric Lock Bar */}
        <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <ShieldCheck className="w-5 h-5 text-[#0A3D73] shrink-0" />
            <span className="text-slate-500">{t.scopeLockedLabel}</span>
            {isAdmin ? (
              <span className="font-bold text-[#0A3D73]">{t.adminRoleBadge}</span>
            ) : isApprovedSeniorManager ? (
              <span className="font-bold text-[#0A3D73]">{t.seniorManagerBadge}</span>
            ) : (
              <span className="font-bold text-[#0A3D73]">
                {getDepartmentLabel(profile.department, lang)}
              </span>
            )}
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-slate-700 font-medium">{profile.fullName}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-xs text-slate-500 font-mono" dir="ltr">
              {profile.phone || profile.email}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && pendingManagerCount > 0 && (
              <button
                type="button"
                onClick={() => handleNavigate('notifications')}
                className="px-3 py-1.5 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap"
              >
                {pendingManagerCount} {t.statusPending}
              </button>
            )}

            {canViewAllDepartments && (
              <select
                value={adminDeptFilter}
                onChange={(e) => setAdminDeptFilter(e.target.value as NotificationTarget)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              >
                <option value="all">{t.allDepartmentsOption}</option>
                {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                  <option key={deptId} value={deptId}>
                    {getDepartmentLabel(deptId, lang)}
                  </option>
                ))}
              </select>
            )}

            {!biometricEnrolled ? (
              <button
                type="button"
                onClick={handleEnrollBiometricNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/25 rounded-lg transition-colors whitespace-nowrap"
              >
                <Fingerprint className="w-3.5 h-3.5" />
                <span>{t.biometricEnrollBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLockWithBiometric}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-[#0A3D73]" />
                <span>{t.lockWithBiometricBtn}</span>
              </button>
            )}
          </div>
        </section>

        {canViewAllDepartments && (
          <div className="bg-sky-50 border border-[#0A3D73]/20 rounded-xl px-4 py-2.5 text-xs font-medium text-[#0A3D73] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{t.adminViewEditNotice}</span>
          </div>
        )}

        {biometricBanner && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs sm:text-sm text-emerald-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{biometricBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setBiometricBanner('')}
              className="text-xs font-semibold underline"
            >
              {t.closeBtn}
            </button>
          </div>
        )}

        {/* KPI Strip: Full 4-column hours/punches KPIs ONLY for Admin & Senior Management */}
        <section className={`grid grid-cols-2 ${canViewAllDepartments ? 'lg:grid-cols-4' : ''} gap-4`}>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">{t.kpiEmployees}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {employees.length}
            </div>
          </div>

          {canViewAllDepartments && (
            <div
              onClick={() => handleNavigate('overtime')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') handleNavigate('overtime');
              }}
              className="bg-white border border-slate-200 hover:border-[#0A3D73] rounded-xl p-4 cursor-pointer transition-colors"
            >
              <div className="text-xs font-medium text-slate-500">
                {t.kpiCurrentMonthOvertime} ({activeMonthOvertime.monthKey})
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#0A3D73] mt-1">
                {activeMonthOvertime.activeHours.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-500">{t.hoursUnit}</span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                {t.kpiYearPrefix} {getCurrentYearKey()}: +{currentYearOvertimeHours.toFixed(1)}{' '}
                {t.hoursUnit}
              </div>
            </div>
          )}

          <div
            onClick={() => handleNavigate('projects')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') handleNavigate('projects');
            }}
            className="bg-white border border-slate-200 hover:border-[#0A3D73] rounded-xl p-4 cursor-pointer transition-colors"
          >
            <div className="text-xs font-medium text-slate-500">{t.kpiProjects}</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {projects.length}
            </div>
          </div>

          {canViewAllDepartments && (
            <div
              onClick={() => handleNavigate('attendance')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') handleNavigate('attendance');
              }}
              className="bg-white border border-slate-200 hover:border-[#0A3D73] rounded-xl p-4 cursor-pointer transition-colors"
            >
              <div className="text-xs font-medium text-slate-500">{t.kpiCheckedInToday}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {todayPunchesCount}
              </div>
            </div>
          )}
        </section>

        {/* Active Workspace View */}
        {dataLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
            {t.loadingData}
          </div>
        ) : (
          <>
            {activeTab === 'employees' && (
              <EmployeesView
                lang={lang}
                profile={profile}
                showDepartmentColumn={canViewAllDepartments && adminDeptFilter === 'all'}
                canViewWorkDetails={canViewAllDepartments}
                canEditRecords={canViewAllDepartments}
                readOnly={canViewAllDepartments}
                employees={employees}
                overtimeLogs={overtimeLogs}
                projects={projects}
                attendanceLogs={attendanceLogs}
                onNavigate={handleNavigate}
                onSubPageChange={handleSubPageChange}
              />
            )}

            {activeTab === 'add_employee' && !canViewAllDepartments && (
              <AddEmployeeView
                lang={lang}
                profile={profile}
                isAdmin={isAdmin}
                defaultDepartment={profile.department}
                existingEmployees={employees}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'overtime' && (
              <OvertimeView
                lang={lang}
                profile={profile}
                canViewWorkDetails={canViewAllDepartments}
                canEditRecords={canViewAllDepartments}
                readOnly={canViewAllDepartments}
                employees={employees}
                overtimeLogs={overtimeLogs}
                projects={projects}
                attendanceLogs={attendanceLogs}
                monthlyArchives={monthlyArchives}
                onSaveMonthArchive={handleSaveMonthArchive}
                preselectedEmployeeId={preselectedEmpId}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'projects' && (
              <ProjectsView
                lang={lang}
                profile={profile}
                canEditRecords={canViewAllDepartments}
                readOnly={canViewAllDepartments}
                employees={employees}
                projects={projects}
                projectCatalog={projectCatalog}
                overtimeLogs={overtimeLogs}
                attendanceLogs={attendanceLogs}
                monthlyArchives={monthlyArchives}
                onSaveMonthArchive={handleSaveMonthArchive}
                preselectedEmployeeId={preselectedEmpId}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'attendance' && (
              <AttendanceGpsView
                lang={lang}
                profile={profile}
                canViewWorkDetails={canViewAllDepartments}
                canEditRecords={canViewAllDepartments}
                readOnly={canViewAllDepartments}
                employees={employees}
                attendanceLogs={attendanceLogs}
                overtimeLogs={overtimeLogs}
                projects={projects}
                monthlyArchives={monthlyArchives}
                onSaveMonthArchive={handleSaveMonthArchive}
                preselectedEmployeeId={preselectedEmpId}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'notifications' && (
              <NotificationsView
                lang={lang}
                profile={profile}
                isAdmin={isAdmin}
                canViewAllDepartments={canViewAllDepartments}
                notifications={notifications}
                activityAlerts={activityAlerts}
                activationCodes={activationCodes}
                seniorManagers={seniorManagers}
                projects={projects}
                attendanceLogs={attendanceLogs}
                notifPrefs={notifPrefs}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                lang={lang}
                onToggleLang={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
                profile={profile}
                isAdmin={isAdmin}
                isApprovedSeniorManager={isApprovedSeniorManager}
                biometricEnrolled={biometricEnrolled}
                onEnrollBiometric={handleEnrollBiometricNow}
                onLockWithBiometric={handleLockWithBiometric}
                onSignOut={() => {
                  setBiometricSessionLocked(false);
                  signOutAccount();
                }}
                notifPrefs={notifPrefs}
                onUpdateNotifPrefs={handleUpdateNotifPrefs}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
