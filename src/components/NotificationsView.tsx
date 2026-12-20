import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Briefcase,
  CheckCircle2,
  Clock,
  Fingerprint,
  KeyRound,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEPARTMENTS, getDepartmentLabel, getTargetDepartmentLabel, translations } from '../i18n';
import { getTodaySelfPunches, isAlertTypeEnabled } from '../notificationPrefs';
import {
  ActivationCode,
  ActiveTab,
  ActivityAlert,
  ApprovalStatus,
  AttendanceLog,
  CompletedProject,
  DepartmentId,
  Language,
  NotificationMessage,
  NotificationPreferences,
  NotificationPriority,
  NotificationTarget,
  SCHEMA_LIMITS,
  UserProfile,
} from '../types';

interface NotificationsViewProps {
  lang: Language;
  profile: UserProfile;
  isAdmin: boolean;
  canViewAllDepartments: boolean;
  notifications: NotificationMessage[];
  activityAlerts: ActivityAlert[];
  activationCodes: ActivationCode[];
  seniorManagers: UserProfile[];
  projects: CompletedProject[];
  attendanceLogs: AttendanceLog[];
  notifPrefs: NotificationPreferences;
  onNavigate: (tab: ActiveTab) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  lang,
  profile,
  isAdmin,
  canViewAllDepartments,
  notifications,
  activityAlerts,
  activationCodes,
  seniorManagers,
  projects,
  attendanceLogs,
  notifPrefs,
  onNavigate,
}) => {
  const t = translations[lang];

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetDepartment, setTargetDepartment] = useState<NotificationTarget>('all');
  const [priority, setPriority] = useState<NotificationPriority>('normal');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Admin Activation Code generator state
  const [customCode, setCustomCode] = useState('');
  const [codeDept, setCodeDept] = useState<DepartmentId>('maintenance');
  const [creatingCode, setCreatingCode] = useState(false);
  const [codeSuccessMsg, setCodeSuccessMsg] = useState('');
  const [codeErrorMsg, setCodeErrorMsg] = useState('');
  const [updatingManagerUid, setUpdatingManagerUid] = useState<string | null>(null);

  const todayStr = new Date().toISOString().slice(0, 10);

  const formatTimestamp = (ts: unknown): string => {
    if (
      ts &&
      typeof ts === 'object' &&
      'toDate' in ts &&
      typeof (ts as { toDate: () => Date }).toDate === 'function'
    ) {
      return (ts as { toDate: () => Date }).toDate().toLocaleString(lang === 'ar' ? 'ar-KW' : lang === 'hi' ? 'hi-IN' : 'en-GB', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return '';
  };

  // Smart Employee & Supervisor Reminders:
  // 1. Open/In-Progress projects ("نسي مشروع شغال")
  // 2. Missing check-in today or open check-in without check-out ("نسي البصمة")
  const inProgressProjects = useMemo(
    () => projects.filter((p) => p.projectStatus === 'in_progress'),
    [projects]
  );

  const punchReminderState = useMemo(() => {
    if (!notifPrefs.forgotAttendanceReminder) return 'none' as const;
    if (canViewAllDepartments) {
      const todayAll = attendanceLogs.filter((a) => a.punchDate === todayStr);
      if (todayAll.length === 0) return 'missing_checkin' as const;
      const checkIns = todayAll.filter((a) => a.punchType === 'check_in').length;
      const checkOuts = todayAll.filter((a) => a.punchType === 'check_out').length;
      if (checkIns > checkOuts) return 'missing_checkout' as const;
      return 'none' as const;
    } else {
      const selfToday = getTodaySelfPunches(profile.uid, todayStr);
      if (selfToday.length === 0) return 'missing_checkin' as const;
      const checkIns = selfToday.filter((p) => p.punchType === 'check_in').length;
      const checkOuts = selfToday.filter((p) => p.punchType === 'check_out').length;
      if (checkIns > checkOuts) return 'missing_checkout' as const;
      return 'none' as const;
    }
  }, [
    notifPrefs.forgotAttendanceReminder,
    canViewAllDepartments,
    attendanceLogs,
    todayStr,
    profile.uid,
  ]);

  const visibleActivityAlerts = useMemo(
    () => activityAlerts.filter((a) => isAlertTypeEnabled(a.alertType, notifPrefs)),
    [activityAlerts, notifPrefs]
  );

  const visibleAdminBroadcasts = useMemo(
    () => (notifPrefs.adminBroadcasts ? notifications : []),
    [notifications, notifPrefs.adminBroadcasts]
  );

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSuccessMsg('');
    setErrorMsg('');

    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (cleanTitle.length < SCHEMA_LIMITS.notifTitleMin) {
      setErrorMsg(lang === 'ar' ? 'يرجى إدخال عنوان الإشعار.' : 'Please enter notification title.');
      return;
    }
    if (cleanBody.length < SCHEMA_LIMITS.notifBodyMin) {
      setErrorMsg(lang === 'ar' ? 'يرجى إدخال نص الإشعار.' : 'Please enter notification body.');
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'notifications'), {
        title: cleanTitle.slice(0, SCHEMA_LIMITS.notifTitleMax),
        body: cleanBody.slice(0, SCHEMA_LIMITS.notifBodyMax),
        targetDepartment,
        priority,
        senderUid: profile.uid,
        senderName: profile.fullName.slice(0, SCHEMA_LIMITS.fullNameMax),
        createdAt: serverTimestamp(),
      });
      setSuccessMsg(t.notifSentSuccess);
      setTitle('');
      setBody('');
      setPriority('normal');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'notifications');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `notifications/${id}`);
    }
  };

  const handleDeleteActivityAlert = async (id: string) => {
    if (!canViewAllDepartments) return;
    try {
      await deleteDoc(doc(db, 'activityAlerts', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `activityAlerts/${id}`);
    }
  };

  const handleCreateActivationCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setCodeSuccessMsg('');
    setCodeErrorMsg('');

    const generated = String(Math.floor(100000 + Math.random() * 900000));
    const finalCode = (customCode.trim() || generated).toUpperCase();

    if (finalCode.length < 4 || finalCode.length > 20 || !/^[a-zA-Z0-9_-]+$/.test(finalCode)) {
      setCodeErrorMsg(
        lang === 'ar'
          ? 'الكود يجب أن يكون بين 4 و20 حرفاً/رقماً إنجليزياً.'
          : 'Code must be 4-20 alphanumeric characters.'
      );
      return;
    }

    setCreatingCode(true);
    try {
      await setDoc(doc(db, 'activationCodes', finalCode), {
        code: finalCode,
        department: codeDept,
        active: true,
        createdByUid: profile.uid,
        createdAt: serverTimestamp(),
      });
      setCodeSuccessMsg(`${t.adminCodeCreatedSuccess} (${finalCode})`);
      setCustomCode('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `activationCodes/${finalCode}`);
    } finally {
      setCreatingCode(false);
    }
  };

  const handleDeleteCode = async (codeId: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'activationCodes', codeId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `activationCodes/${codeId}`);
    }
  };

  const handleUpdateManagerApproval = async (uid: string, approvalStatus: ApprovalStatus) => {
    if (!isAdmin) return;
    setUpdatingManagerUid(uid);
    try {
      await updateDoc(doc(db, 'users', uid), { approvalStatus });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    } finally {
      setUpdatingManagerUid(null);
    }
  };

  const sortedManagers = [...seniorManagers].sort((a, b) => {
    const rank = (s?: ApprovalStatus) => (s === 'pending' ? 0 : s === 'approved' ? 1 : 2);
    return rank(a.approvalStatus) - rank(b.approvalStatus);
  });

  const renderAlertIcon = (type: ActivityAlert['alertType']) => {
    switch (type) {
      case 'project_completed':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
      case 'project_in_progress':
        return <Briefcase className="w-4 h-4 text-amber-600 shrink-0" />;
      case 'attendance_punch':
        return <Fingerprint className="w-4 h-4 text-[#0A3D73] shrink-0" />;
      case 'overtime_logged':
        return <Clock className="w-4 h-4 text-[#0A3D73] shrink-0" />;
      case 'employee_added':
        return <UserPlus className="w-4 h-4 text-emerald-700 shrink-0" />;
    }
  };

  const hasProjectReminder = notifPrefs.forgotProjectReminder && inProgressProjects.length > 0;
  const hasPunchReminder = punchReminderState !== 'none';

  return (
    <div className="space-y-6">
      {/* Smart Reminders for Forgot Open Project / Forgot Attendance Punch */}
      {(hasProjectReminder || hasPunchReminder) && (
        <section className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              <span>{t.smartRemindersTitle}</span>
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 hover:underline"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{t.navSettings}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {hasProjectReminder && (
              <div className="bg-white border border-amber-200 rounded-lg p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-sm text-slate-900">
                    {t.forgotProjectReminderTitle} ({inProgressProjects.length})
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('projects')}
                    className="px-2.5 py-1 text-xs font-semibold bg-[#0A3D73] text-white rounded-md shrink-0"
                  >
                    {t.openTabBtn}
                  </button>
                </div>
                <p className="text-xs text-slate-600">{t.forgotProjectReminderDesc}</p>
                <div className="space-y-1 pt-1 border-t border-slate-100">
                  {inProgressProjects.slice(0, 4).map((p) => (
                    <div key={p.id} className="text-xs text-slate-800 flex items-center gap-2">
                      <span className="font-mono font-bold text-[#0A3D73]">#{p.contractNumber}</span>
                      <span className="truncate">{p.contractName}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {hasPunchReminder && (
              <div className="bg-white border border-amber-200 rounded-lg p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-sm text-slate-900">
                    {punchReminderState === 'missing_checkin'
                      ? t.forgotAttendanceMissingTitle
                      : t.forgotAttendanceCheckoutTitle}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('attendance')}
                    className="px-2.5 py-1 text-xs font-semibold bg-[#0A3D73] text-white rounded-md shrink-0"
                  >
                    {t.openTabBtn}
                  </button>
                </div>
                <p className="text-xs text-slate-600">
                  {punchReminderState === 'missing_checkin'
                    ? t.forgotAttendanceMissingDesc
                    : t.forgotAttendanceCheckoutDesc}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Automatic Team Activity Alerts Feed (Admin & Approved Senior Managers) */}
      {canViewAllDepartments && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#0A3D73]" />
                <span>{t.teamActivityAlertsTitle}</span>
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">{t.teamActivityAlertsSubtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/20 rounded-lg self-start"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{t.navSettings}</span>
            </button>
          </div>

          {visibleActivityAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">{t.emptyActivityAlerts}</div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
              {visibleActivityAlerts.map((alert) => (
                <article
                  key={alert.id}
                  className="px-6 py-4 hover:bg-slate-50 transition-colors flex items-start justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {renderAlertIcon(alert.alertType)}
                      <span className="font-semibold text-[#0A3D73]">
                        {getDepartmentLabel(alert.department, lang)}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-slate-600">{alert.actorName}</span>
                      {alert.createdAt ? (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono text-slate-500">{formatTimestamp(alert.createdAt)}</span>
                        </>
                      ) : null}
                    </div>
                    <h4 className="text-sm font-bold text-slate-900">
                      {lang === 'ar' ? alert.titleAr : alert.titleEn}
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {lang === 'ar' ? alert.bodyAr : alert.bodyEn}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onNavigate(alert.targetTab)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 rounded-md"
                    >
                      {t.openTabBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteActivityAlert(alert.id)}
                      aria-label={t.deleteEmployee}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Admin-Only Senior Manager Approvals Section */}
      {isAdmin && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#0A3D73]" />
                <span>{t.adminManagerApprovalsTitle}</span>
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                {t.adminManagerApprovalsSubtitle}
              </p>
            </div>
            <div className="text-xs font-mono font-bold text-[#0A3D73]">
              {sortedManagers.filter((m) => m.approvalStatus === 'pending').length} {t.statusPending}
            </div>
          </div>

          {sortedManagers.length === 0 ? (
            <p className="text-xs text-slate-500">{t.emptyManagerRequests}</p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {sortedManagers.map((mgr) => {
                const status = mgr.approvalStatus || 'pending';
                const isUpdating = updatingManagerUid === mgr.uid;
                return (
                  <div
                    key={mgr.uid}
                    className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white hover:bg-slate-50 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">{mgr.fullName}</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span
                          className={`text-xs font-bold ${
                            status === 'approved'
                              ? 'text-emerald-700'
                              : status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {status === 'approved'
                            ? t.statusApproved
                            : status === 'rejected'
                            ? t.statusRejected
                            : t.statusPending}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 font-mono" dir="ltr">
                        {mgr.phone || mgr.email}
                        {mgr.phone && mgr.email ? ` · ${mgr.email}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {status !== 'approved' && (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handleUpdateManagerApproval(mgr.uid, 'approved')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg transition-colors"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>{t.approveManagerBtn}</span>
                        </button>
                      )}
                      {status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handleUpdateManagerApproval(mgr.uid, 'rejected')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white hover:bg-red-50 disabled:opacity-60 text-red-700 border border-red-200 rounded-lg transition-colors"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>{t.rejectManagerBtn}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Admin Composer (Visible ONLY to Admin) */}
        {isAdmin && (
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <div className="border-b border-slate-200 pb-4 mb-5">
              <h2 className="text-lg font-bold text-slate-900">{t.notificationsTitle}</h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">{t.notificationsSubtitleAdmin}</p>
            </div>

            <form onSubmit={handleSendNotification} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.notifTitleLabel} *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t.notifTitlePlaceholder}
                  maxLength={SCHEMA_LIMITS.notifTitleMax}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1.5">
                    {t.notifTargetLabel}
                  </label>
                  <select
                    value={targetDepartment}
                    onChange={(e) => setTargetDepartment(e.target.value as NotificationTarget)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                  >
                    <option value="all">{t.allDepartmentsOption}</option>
                    {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                      <option key={deptId} value={deptId}>
                        {DEPARTMENTS[deptId][lang]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1.5">
                    {t.notifPriorityLabel}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPriority('normal')}
                      className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                        priority === 'normal'
                          ? 'bg-[#0A3D73] text-white border-[#0A3D73]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {t.notifPriorityNormal}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPriority('urgent')}
                      className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                        priority === 'urgent'
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {t.notifPriorityUrgent}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.notifBodyLabel} *
                </label>
                <textarea
                  rows={4}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={t.notifBodyPlaceholder}
                  maxLength={SCHEMA_LIMITS.notifBodyMax}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>{t.sendNotifBtn}</span>
              </button>
            </form>
          </section>
        )}

        {/* Admin Broadcasts Feed */}
        <section
          className={`${
            isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-xl overflow-hidden`}
        >
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#0A3D73]" />
                <span>{t.notificationsTitle}</span>
              </h3>
              {!isAdmin && (
                <p className="text-xs text-slate-500 mt-0.5">{t.notificationsSubtitleUser}</p>
              )}
            </div>
            {!isAdmin && (
              <span className="text-xs text-slate-500 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-slate-400" />
                <span>{t.notifAdminOnlyNotice}</span>
              </span>
            )}
          </div>

          {!notifPrefs.adminBroadcasts ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-xs text-slate-600">
                {lang === 'ar'
                  ? 'تم إيقاف تعاميم الأدمن من إعدادات الإشعارات.'
                  : 'Admin broadcasts are muted in your notification settings.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-xs font-semibold text-[#0A3D73] hover:underline"
              >
                {t.navSettings}
              </button>
            </div>
          ) : visibleAdminBroadcasts.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-slate-900 mb-1">{t.emptyNotificationsTitle}</p>
              <p className="text-xs text-slate-500">{t.emptyNotificationsDesc}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {visibleAdminBroadcasts.map((notif) => (
                <article key={notif.id} className="p-5 hover:bg-slate-50 transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {notif.priority === 'urgent' ? (
                          <span className="inline-flex items-center gap-1 font-bold text-red-700">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>{t.notifPriorityUrgent}</span>
                          </span>
                        ) : (
                          <span className="font-semibold text-[#0A3D73]">{t.notifPriorityNormal}</span>
                        )}
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-slate-600 font-medium">
                          {getTargetDepartmentLabel(notif.targetDepartment, lang)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-slate-500">{notif.senderName}</span>
                        {notif.createdAt ? (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="text-slate-500 font-mono">{formatTimestamp(notif.createdAt)}</span>
                          </>
                        ) : null}
                      </div>
                      <h4 className="text-base font-bold text-slate-900">{notif.title}</h4>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                        {notif.body}
                      </p>
                    </div>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNotification(notif.id)}
                        aria-label={t.deleteEmployee}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Admin-Only Account Activation Codes Section */}
      {isAdmin && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="border-b border-slate-200 pb-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0A3D73]" />
              <span>{t.adminCodesTitle}</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">{t.adminCodesSubtitle}</p>
          </div>

          <form onSubmit={handleCreateActivationCode} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.activationCodeLabel}
              </label>
              <input
                type="text"
                dir="ltr"
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value)}
                placeholder={t.adminCodeInputPlaceholder}
                maxLength={20}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.departmentFieldLabel}
              </label>
              <select
                value={codeDept}
                onChange={(e) => setCodeDept(e.target.value as DepartmentId)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              >
                {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                  <option key={deptId} value={deptId}>
                    {getDepartmentLabel(deptId, lang)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={creatingCode}
              className="py-2.5 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {t.adminGenerateCodeBtn}
            </button>
          </form>

          {codeErrorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {codeErrorMsg}
            </div>
          )}

          {codeSuccessMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
              {codeSuccessMsg}
            </div>
          )}

          {activationCodes.length === 0 ? (
            <p className="text-xs text-slate-500">{t.emptyCodesText}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {activationCodes.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <div>
                    <div className="font-mono font-bold text-sm text-[#0A3D73]" dir="ltr">
                      {c.code}
                    </div>
                    <div className="text-xs text-slate-600">
                      {getDepartmentLabel(c.department, lang)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCode(c.id)}
                    aria-label={t.deleteEmployee}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
