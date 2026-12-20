import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  Fingerprint,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatDayAndDate, getDepartmentLabel, translations } from '../i18n';
import { KUWAIT_AREAS, resolveKuwaitAreaFromGps } from '../kuwaitGps';
import { recordSelfPunch, sendActivityAlert } from '../notificationPrefs';
import {
  ActiveTab,
  AttendanceLog,
  CompletedProject,
  Employee,
  Language,
  LocationSource,
  MonthlyArchive,
  NotificationTarget,
  OvertimeLog,
  PeriodMode,
  PunchType,
  SCHEMA_LIMITS,
  UserProfile,
} from '../types';
import {
  buildDepartmentBreakdown,
  exportAttendanceReport,
  getCurrentMonthKey,
  getCurrentYearKey,
  getTodayDateStr,
  matchesPeriodFilter,
} from '../utils/reportingAndExport';
import { PeriodLedgerPanel } from './PeriodLedgerPanel';

interface AttendanceGpsViewProps {
  lang: Language;
  profile: UserProfile;
  canViewWorkDetails?: boolean;
  canEditRecords?: boolean;
  readOnly?: boolean;
  employees: Employee[];
  attendanceLogs: AttendanceLog[];
  overtimeLogs?: OvertimeLog[];
  projects?: CompletedProject[];
  monthlyArchives?: MonthlyArchive[];
  onSaveMonthArchive?: (monthKey: string, resetOvertime: boolean) => Promise<void>;
  preselectedEmployeeId?: string;
  onNavigate: (tab: ActiveTab) => void;
}

interface DetectedLocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  areaAr: string;
  areaEn: string;
  source: LocationSource;
}

export const AttendanceGpsView: React.FC<AttendanceGpsViewProps> = ({
  lang,
  profile,
  canViewWorkDetails = false,
  canEditRecords = false,
  readOnly = false,
  employees,
  attendanceLogs,
  overtimeLogs = [],
  projects = [],
  monthlyArchives = [],
  onSaveMonthArchive,
  preselectedEmployeeId,
  onNavigate,
}) => {
  const t = translations[lang];
  const todayStr = getTodayDateStr();

  const [selectedEmpId, setSelectedEmpId] = useState(preselectedEmployeeId || '');
  const [punchType, setPunchType] = useState<PunchType>('check_in');
  const [capturing, setCapturing] = useState(false);
  const [detected, setDetected] = useState<DetectedLocation | null>(null);
  const [gpsError, setGpsError] = useState('');
  const [manualAreaId, setManualAreaId] = useState(KUWAIT_AREAS[0].id);

  // Period, Department, Search & Archive controls
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [selectedDay, setSelectedDay] = useState(todayStr);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState(getCurrentYearKey());
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<NotificationTarget>('all');
  const [punchFilter, setPunchFilter] = useState<'all' | PunchType>('all');
  const [savingArchive, setSavingArchive] = useState(false);
  const [archiveFeedback, setArchiveFeedback] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Admin & Senior Manager edit modal state
  const [editingAtt, setEditingAtt] = useState<AttendanceLog | null>(null);
  const [editPunchType, setEditPunchType] = useState<PunchType>('check_in');
  const [editPunchDate, setEditPunchDate] = useState('');
  const [editPunchTimeLabel, setEditPunchTimeLabel] = useState('');
  const [editAreaId, setEditAreaId] = useState(KUWAIT_AREAS[0].id);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (preselectedEmployeeId) {
      setSelectedEmpId(preselectedEmployeeId);
    }
  }, [preselectedEmployeeId]);

  const availableYears = useMemo(() => {
    const set = new Set<string>([getCurrentYearKey()]);
    for (const a of attendanceLogs) {
      if (a.punchDate?.length >= 4) set.add(a.punchDate.slice(0, 4));
    }
    for (const m of monthlyArchives) {
      if (m.yearKey) set.add(m.yearKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [attendanceLogs, monthlyArchives]);

  const searchAndPeriodPunches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attendanceLogs.filter((att) => {
      if (!matchesPeriodFilter(att.punchDate, periodMode, selectedDay, selectedMonth, selectedYear)) {
        return false;
      }
      if (punchFilter !== 'all' && att.punchType !== punchFilter) return false;
      if (!q) return true;
      const dayInfo = formatDayAndDate(att.punchDate, lang);
      const deptLabel = getDepartmentLabel(att.department, lang).toLowerCase();
      const punchLabel = (att.punchType === 'check_in' ? t.punchCheckIn : t.punchCheckOut).toLowerCase();
      return (
        att.employeeName.toLowerCase().includes(q) ||
        att.employeeNumber.toLowerCase().includes(q) ||
        att.punchDate.toLowerCase().includes(q) ||
        dayInfo.weekday.toLowerCase().includes(q) ||
        att.areaAr.toLowerCase().includes(q) ||
        att.areaEn.toLowerCase().includes(q) ||
        deptLabel.includes(q) ||
        punchLabel.includes(q) ||
        att.punchTimeLabel.toLowerCase().includes(q)
      );
    });
  }, [attendanceLogs, periodMode, selectedDay, selectedMonth, selectedYear, punchFilter, searchQuery, lang, t]);

  const filteredBreakdown = useMemo(
    () =>
      buildDepartmentBreakdown({
        lang,
        overtimeLogs: [],
        projects: [],
        attendanceLogs: searchAndPeriodPunches,
      }),
    [lang, searchAndPeriodPunches]
  );

  const visibleAttendance = useMemo(() => {
    return searchAndPeriodPunches.filter((att) => {
      if (deptFilter !== 'all' && att.department !== deptFilter) return false;
      return true;
    });
  }, [searchAndPeriodPunches, deptFilter]);

  const handleCaptureGps = () => {
    setGpsError('');
    setSuccessMsg('');
    setErrorMsg('');

    if (!('geolocation' in navigator)) {
      setGpsError(t.gpsUnavailableError);
      return;
    }

    setCapturing(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Math.round(pos.coords.accuracy || 15);
        const area = await resolveKuwaitAreaFromGps(lat, lng);
        setDetected({
          latitude: lat,
          longitude: lng,
          accuracyMeters: acc,
          areaAr: area.areaAr,
          areaEn: area.areaEn,
          source: 'gps',
        });
        setCapturing(false);
      },
      () => {
        setGpsError(t.gpsUnavailableError);
        setCapturing(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSelectManualArea = (areaId: string) => {
    setManualAreaId(areaId);
    const area = KUWAIT_AREAS.find((a) => a.id === areaId);
    if (area) {
      setDetected({
        latitude: area.lat,
        longitude: area.lng,
        accuracyMeters: 0,
        areaAr: area.ar,
        areaEn: area.en,
        source: 'manual',
      });
    }
  };

  const handleSavePunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg('');
    setErrorMsg('');

    const emp = employees.find((item) => item.id === selectedEmpId);
    if (!emp) {
      setErrorMsg(t.selectEmployeePlaceholder);
      return;
    }

    if (!detected) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى التقاط الموقع عبر GPS أو تحديد المنطقة قبل حفظ البصمة.'
          : 'Please capture GPS location or select Kuwait area first.'
      );
      return;
    }

    const now = new Date();
    const punchDate = now.toISOString().slice(0, 10);
    const punchTimeLabel = now.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    setSubmitting(true);
    try {
      const ref = await addDoc(collection(db, 'attendanceLogs'), {
        employeeId: emp.id,
        employeeNumber: emp.employeeNumber.slice(0, SCHEMA_LIMITS.employeeNumberMax),
        employeeName: emp.name.slice(0, SCHEMA_LIMITS.employeeNameMax),
        department: emp.department,
        punchType,
        punchDate,
        punchTimeLabel,
        latitude: detected.latitude,
        longitude: detected.longitude,
        accuracyMeters: Math.min(50000, Math.max(0, detected.accuracyMeters)),
        areaAr: detected.areaAr.slice(0, SCHEMA_LIMITS.areaLabelMax),
        areaEn: detected.areaEn.slice(0, SCHEMA_LIMITS.areaLabelMax),
        locationSource: detected.source,
        loggedByUid: profile.uid,
        createdAt: serverTimestamp(),
      });

      recordSelfPunch(profile.uid, {
        employeeId: emp.id,
        employeeName: emp.name,
        punchType,
        punchDate,
        punchTimeLabel,
      });

      const isCheckIn = punchType === 'check_in';
      const deptAr = getDepartmentLabel(emp.department, 'ar');
      const deptEn = getDepartmentLabel(emp.department, 'en');
      await sendActivityAlert({
        alertType: 'attendance_punch',
        department: emp.department,
        titleAr: isCheckIn ? `بصمة دخول: ${emp.name}` : `بصمة خروج: ${emp.name}`,
        titleEn: isCheckIn ? `Check-In Punch: ${emp.name}` : `Check-Out Punch: ${emp.name}`,
        bodyAr: `${emp.employeeNumber} · ${deptAr} · ${detected.areaAr} · الساعة ${punchTimeLabel}`,
        bodyEn: `${emp.employeeNumber} · ${deptEn} · ${detected.areaEn} · ${punchTimeLabel}`,
        actorUid: profile.uid,
        actorName: profile.fullName,
        targetTab: 'attendance',
        relatedId: ref.id,
      });

      setSuccessMsg(t.punchSavedSuccess);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'attendanceLogs');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditAttendance = (att: AttendanceLog) => {
    setEditingAtt(att);
    setEditPunchType(att.punchType);
    setEditPunchDate(att.punchDate);
    setEditPunchTimeLabel(att.punchTimeLabel);
    const matched = KUWAIT_AREAS.find((a) => a.ar === att.areaAr || a.en === att.areaEn);
    setEditAreaId(matched ? matched.id : '');
  };

  const handleSaveEditAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAtt || !canEditRecords) return;
    const area = KUWAIT_AREAS.find((a) => a.id === editAreaId);
    setSavingEdit(true);
    try {
      await updateDoc(doc(db, 'attendanceLogs', editingAtt.id), {
        punchType: editPunchType,
        punchDate: editPunchDate,
        punchTimeLabel: editPunchTimeLabel.trim().slice(0, 30) || editingAtt.punchTimeLabel,
        latitude: area ? area.lat : editingAtt.latitude,
        longitude: area ? area.lng : editingAtt.longitude,
        accuracyMeters: area ? 0 : editingAtt.accuracyMeters,
        areaAr: (area ? area.ar : editingAtt.areaAr).slice(0, SCHEMA_LIMITS.areaLabelMax),
        areaEn: (area ? area.en : editingAtt.areaEn).slice(0, SCHEMA_LIMITS.areaLabelMax),
        locationSource: area ? 'manual' : editingAtt.locationSource,
      });
      setEditingAtt(null);
      setSuccessMsg(t.recordUpdatedSuccess);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `attendanceLogs/${editingAtt.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteAttendance = async (id: string) => {
    if (!canEditRecords) return;
    try {
      await deleteDoc(doc(db, 'attendanceLogs', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `attendanceLogs/${id}`);
    }
  };

  const handleSaveMonthArchiveClick = async (resetOvertime: boolean) => {
    if (!onSaveMonthArchive) return;
    setSavingArchive(true);
    setArchiveFeedback('');
    try {
      await onSaveMonthArchive(selectedMonth, resetOvertime);
      setArchiveFeedback(t.monthlyArchiveSavedSuccess);
    } finally {
      setSavingArchive(false);
    }
  };

  const handleExport = (format: 'xlsx' | 'csv') => {
    const periodLabel =
      periodMode === 'day'
        ? selectedDay
        : periodMode === 'month'
        ? selectedMonth
        : periodMode === 'year'
        ? selectedYear
        : 'all';
    exportAttendanceReport({
      format,
      lang,
      logs: visibleAttendance,
      breakdown:
        deptFilter === 'all'
          ? filteredBreakdown
          : filteredBreakdown.filter((b) => b.department === deptFilter),
      archives: monthlyArchives.filter((a) => a.yearKey === selectedYear),
      periodLabel,
    });
  };

  if (employees.length === 0 && !readOnly) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <p className="text-sm text-slate-700 mb-4">{t.needEmployeeFirst}</p>
        {!readOnly && (
          <button
            type="button"
            onClick={() => onNavigate('add_employee')}
            className="px-4 py-2.5 bg-[#0A3D73] text-white text-sm font-semibold rounded-lg"
          >
            {t.navAddEmployee}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Fingerprint & GPS Form */}
      {!readOnly && (
        <section
          className={`${
            canViewWorkDetails ? 'lg:col-span-4' : 'lg:col-span-12 max-w-2xl mx-auto w-full'
          } bg-white border border-slate-200 rounded-xl p-6`}
        >
          <div className="border-b border-slate-200 pb-4 mb-5">
            <h2 className="text-lg font-bold text-slate-900">{t.attendanceTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">{t.attendanceSubtitle}</p>
          </div>

          <form onSubmit={handleSavePunch} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.selectEmployeeLabel} *
              </label>
              <select
                required
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              >
                <option value="">{t.selectEmployeePlaceholder}</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employeeNumber} — {emp.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Check In / Check Out Toggle */}
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.punchTypeLabel}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPunchType('check_in')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-semibold rounded-lg border transition-colors ${
                    punchType === 'check_in'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <LogIn className="w-4 h-4" />
                  <span>{t.punchCheckIn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPunchType('check_out')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-semibold rounded-lg border transition-colors ${
                    punchType === 'check_out'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t.punchCheckOut}</span>
                </button>
              </div>
            </div>

            {/* GPS Capture Button */}
            <div className="pt-1">
              <button
                type="button"
                onClick={handleCaptureGps}
                disabled={capturing}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-sky-50 hover:bg-sky-100 border border-[#0A3D73] text-[#0A3D73] text-sm font-semibold rounded-lg transition-colors"
              >
                {capturing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Compass className="w-4 h-4" />
                )}
                <span>{capturing ? t.capturingGps : t.captureGpsBtn}</span>
              </button>
            </div>

            {/* Detected Location Preview */}
            {detected && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500">{t.gpsDetectedLabel}</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#0A3D73] shrink-0" />
                      <span>{lang === 'ar' ? detected.areaAr : detected.areaEn}</span>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-600">
                    {detected.source === 'gps' ? t.sourceGps : t.sourceManual}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1 border-t border-slate-200">
                  <span className="font-mono tabular-nums" dir="ltr">
                    {detected.latitude.toFixed(5)}, {detected.longitude.toFixed(5)}
                    {detected.source === 'gps' ? ` (±${detected.accuracyMeters}${t.metersUnit})` : ''}
                  </span>
                  <a
                    href={`https://maps.google.com/?q=${detected.latitude},${detected.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#0A3D73] hover:underline"
                  >
                    <span>{t.openGoogleMaps}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}

            {/* Fallback if browser blocks GPS */}
            {gpsError && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg space-y-2.5">
                <p className="text-xs text-amber-900">{gpsError}</p>
                <div>
                  <label className="block text-xs font-semibold text-amber-900 mb-1">
                    {t.manualKuwaitAreaLabel}
                  </label>
                  <select
                    value={manualAreaId}
                    onChange={(e) => handleSelectManualArea(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-amber-300 rounded-lg bg-white"
                  >
                    {KUWAIT_AREAS.map((area) => (
                      <option key={area.id} value={area.id}>
                        {lang === 'ar' ? area.ar : area.en}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleSelectManualArea(manualAreaId)}
                    className="mt-2 px-3 py-1.5 text-xs font-semibold bg-amber-700 text-white rounded-md hover:bg-amber-800"
                  >
                    {lang === 'ar' ? 'اعتماد المنطقة المختارة' : 'Use Selected Area'}
                  </button>
                </div>
              </div>
            )}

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
              <Fingerprint className="w-4 h-4" />
              <span>{t.savePunchBtn}</span>
            </button>
            {!canViewWorkDetails && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                {t.attendanceAdminOnlyNotice}
              </div>
            )}
          </form>
        </section>
      )}

      {/* Monthly/Yearly Ledger, Department Breakdown & Attendance Logs Table (Admin & Senior Management ONLY) */}
      {canViewWorkDetails && (
        <section className={`${readOnly ? 'lg:col-span-12' : 'lg:col-span-8'} space-y-6`}>
          <PeriodLedgerPanel
            section="attendance"
            lang={lang}
            canSaveArchive={canEditRecords}
            showAllDepartments={true}
            userDepartment={profile.department}
            periodMode={periodMode}
            onPeriodModeChange={setPeriodMode}
            selectedDay={selectedDay}
            onSelectedDayChange={setSelectedDay}
            selectedMonth={selectedMonth}
            onSelectedMonthChange={setSelectedMonth}
            selectedYear={selectedYear}
            onSelectedYearChange={setSelectedYear}
            availableYears={availableYears}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            deptFilter={deptFilter}
            onDeptFilterChange={setDeptFilter}
            overtimeLogs={overtimeLogs}
            projects={projects}
            attendanceLogs={attendanceLogs}
            filteredBreakdown={filteredBreakdown}
            monthlyArchives={monthlyArchives}
            onSaveMonthArchive={handleSaveMonthArchiveClick}
            savingArchive={savingArchive}
            archiveFeedback={archiveFeedback}
            onExport={handleExport}
            exportDisabled={visibleAttendance.length === 0 && filteredBreakdown.every((b) => b.totalPunches === 0)}
          />

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">
                {t.empAttendanceHistory} ({visibleAttendance.length})
              </h3>
              <select
                value={punchFilter}
                onChange={(e) => setPunchFilter(e.target.value as 'all' | PunchType)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-slate-800"
              >
                <option value="all">{t.allPunchTypesOption}</option>
                <option value="check_in">{t.punchCheckIn}</option>
                <option value="check_out">{t.punchCheckOut}</option>
              </select>
            </div>

            {visibleAttendance.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-900 mb-1">{t.emptyAttendanceTitle}</p>
                <p className="text-xs text-slate-500">{t.emptyAttendanceDesc}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4 text-start">{t.colEmpName}</th>
                      <th className="py-3 px-4 text-start">{t.colDepartment}</th>
                      <th className="py-3 px-4 text-start">{t.colPunchType}</th>
                      <th className="py-3 px-4 text-start">{t.colPunchTime}</th>
                      <th className="py-3 px-4 text-start">{t.colGpsArea}</th>
                      <th className="py-3 px-4 text-start">{t.colSource}</th>
                      {canEditRecords && <th className="py-3 px-4 text-end">{t.colActions}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleAttendance.map((att) => {
                      const dayInfo = formatDayAndDate(att.punchDate, lang);
                      return (
                        <tr key={att.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{att.employeeName}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {att.employeeNumber}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                            {getDepartmentLabel(att.department, lang)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {att.punchType === 'check_in' ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                                <LogIn className="w-3.5 h-3.5" />
                                <span>{t.punchCheckIn}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                                <LogOut className="w-3.5 h-3.5" />
                                <span>{t.punchCheckOut}</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-semibold text-slate-800 text-xs">{dayInfo.weekday}</div>
                            <div className="font-mono tabular-nums text-xs text-slate-600">
                              {dayInfo.date} · {att.punchTimeLabel}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium text-slate-900">
                              {lang === 'ar' ? att.areaAr : att.areaEn}
                            </div>
                            <a
                              href={`https://maps.google.com/?q=${att.latitude},${att.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-[#0A3D73] hover:underline"
                              dir="ltr"
                            >
                              <span>
                                {att.latitude.toFixed(4)}, {att.longitude.toFixed(4)}
                              </span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {att.locationSource === 'gps' ? t.sourceGps : t.sourceManual}
                          </td>
                          {canEditRecords && (
                            <td className="py-3 px-4 text-end whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditAttendance(att)}
                                  aria-label={t.editRecordBtn}
                                  className="p-1.5 text-slate-400 hover:text-[#0A3D73] rounded-md"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAttendance(att.id)}
                                  aria-label={t.deleteEmployee}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Admin & Senior Manager Edit Attendance Modal */}
      {canEditRecords && editingAtt && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditAttendance}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{t.editAttendanceTitle}</h3>
              <button
                type="button"
                onClick={() => setEditingAtt(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.punchTypeLabel}
                </label>
                <select
                  value={editPunchType}
                  onChange={(e) => setEditPunchType(e.target.value as PunchType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="check_in">{t.punchCheckIn}</option>
                  <option value="check_out">{t.punchCheckOut}</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.colWorkDate}
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    required
                    value={editPunchDate}
                    onChange={(e) => setEditPunchDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.colPunchTime}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={editPunchTimeLabel}
                    onChange={(e) => setEditPunchTimeLabel(e.target.value)}
                    maxLength={30}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.colGpsArea}
                </label>
                <select
                  value={editAreaId}
                  onChange={(e) => setEditAreaId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">
                    {lang === 'ar' ? editingAtt.areaAr : editingAtt.areaEn}
                  </option>
                  {KUWAIT_AREAS.map((area) => (
                    <option key={area.id} value={area.id}>
                      {lang === 'ar' ? area.ar : area.en}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingAtt(null)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg"
              >
                {t.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 text-xs font-semibold bg-[#0A3D73] text-white rounded-lg hover:bg-[#08315d] disabled:opacity-60"
              >
                {t.saveChangesBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
