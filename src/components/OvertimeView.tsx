import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Pencil, Trash2, X } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatDayAndDate, getDepartmentLabel, getShiftLabel, translations } from '../i18n';
import { sendActivityAlert } from '../notificationPrefs';
import {
  ActiveTab,
  AttendanceLog,
  CompletedProject,
  Employee,
  Language,
  MonthlyArchive,
  NotificationTarget,
  OvertimeLog,
  PeriodMode,
  SCHEMA_LIMITS,
  ShiftType,
  UserProfile,
} from '../types';
import {
  buildDepartmentBreakdown,
  exportOvertimeReport,
  getCurrentMonthKey,
  getCurrentYearKey,
  getTodayDateStr,
  matchesPeriodFilter,
} from '../utils/reportingAndExport';
import { PeriodLedgerPanel } from './PeriodLedgerPanel';

interface OvertimeViewProps {
  lang: Language;
  profile: UserProfile;
  canViewWorkDetails?: boolean;
  canEditRecords?: boolean;
  readOnly?: boolean;
  employees: Employee[];
  overtimeLogs: OvertimeLog[];
  projects?: CompletedProject[];
  attendanceLogs?: AttendanceLog[];
  monthlyArchives?: MonthlyArchive[];
  onSaveMonthArchive?: (monthKey: string, resetOvertime: boolean) => Promise<void>;
  preselectedEmployeeId?: string;
  onNavigate: (tab: ActiveTab) => void;
}

export const OvertimeView: React.FC<OvertimeViewProps> = ({
  lang,
  profile,
  canViewWorkDetails = false,
  canEditRecords = false,
  readOnly = false,
  employees,
  overtimeLogs,
  projects = [],
  attendanceLogs = [],
  monthlyArchives = [],
  onSaveMonthArchive,
  preselectedEmployeeId,
  onNavigate,
}) => {
  const t = translations[lang];
  const todayStr = getTodayDateStr();

  const [selectedEmpId, setSelectedEmpId] = useState(preselectedEmployeeId || '');
  const [workDate, setWorkDate] = useState(todayStr);
  const [regularHours, setRegularHours] = useState('8');
  const [overtimeHours, setOvertimeHours] = useState('2');
  const [shiftType, setShiftType] = useState<ShiftType>('regular');
  const [notes, setNotes] = useState('');
  const [filterEmpId, setFilterEmpId] = useState('all');

  // Period, Department, Search & Archive controls
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [selectedDay, setSelectedDay] = useState(todayStr);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState(getCurrentYearKey());
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<NotificationTarget>('all');
  const [savingArchive, setSavingArchive] = useState(false);
  const [archiveFeedback, setArchiveFeedback] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Admin & Senior Manager Edit Log Modal state
  const [editingLog, setEditingLog] = useState<OvertimeLog | null>(null);
  const [editEmpId, setEditEmpId] = useState('');
  const [editWorkDate, setEditWorkDate] = useState('');
  const [editRegularHours, setEditRegularHours] = useState('8');
  const [editOvertimeHours, setEditOvertimeHours] = useState('2');
  const [editShiftType, setEditShiftType] = useState<ShiftType>('regular');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (preselectedEmployeeId) {
      setSelectedEmpId(preselectedEmployeeId);
    }
  }, [preselectedEmployeeId]);

  useEffect(() => {
    const emp = employees.find((e) => e.id === selectedEmpId);
    if (emp) {
      setRegularHours(String(emp.baseDailyHours));
    }
  }, [selectedEmpId, employees]);

  const availableYears = useMemo(() => {
    const set = new Set<string>([getCurrentYearKey()]);
    for (const l of overtimeLogs) {
      if (l.workDate?.length >= 4) set.add(l.workDate.slice(0, 4));
    }
    for (const a of monthlyArchives) {
      if (a.yearKey) set.add(a.yearKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [overtimeLogs, monthlyArchives]);

  const searchAndPeriodLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return overtimeLogs.filter((l) => {
      if (!matchesPeriodFilter(l.workDate, periodMode, selectedDay, selectedMonth, selectedYear)) {
        return false;
      }
      if (!q) return true;
      const dayInfo = formatDayAndDate(l.workDate, lang);
      const deptLabel = getDepartmentLabel(l.department, lang).toLowerCase();
      const shiftLabel = getShiftLabel(l.shiftType, lang).toLowerCase();
      return (
        l.employeeName.toLowerCase().includes(q) ||
        l.employeeNumber.toLowerCase().includes(q) ||
        l.workDate.toLowerCase().includes(q) ||
        dayInfo.weekday.toLowerCase().includes(q) ||
        deptLabel.includes(q) ||
        shiftLabel.includes(q) ||
        (l.notes || '').toLowerCase().includes(q)
      );
    });
  }, [overtimeLogs, periodMode, selectedDay, selectedMonth, selectedYear, searchQuery, lang]);

  const filteredBreakdown = useMemo(
    () =>
      buildDepartmentBreakdown({
        lang,
        overtimeLogs: searchAndPeriodLogs,
        projects: [],
        attendanceLogs: [],
      }),
    [lang, searchAndPeriodLogs]
  );

  const periodAndDeptLogs = useMemo(() => {
    return searchAndPeriodLogs.filter((l) => {
      if (deptFilter !== 'all' && l.department !== deptFilter) return false;
      return true;
    });
  }, [searchAndPeriodLogs, deptFilter]);

  const employeeTotals = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeNumber: string;
        employeeName: string;
        department: OvertimeLog['department'];
        totalOvertime: number;
        totalRegular: number;
        entries: number;
      }
    >();
    for (const log of periodAndDeptLogs) {
      const existing = map.get(log.employeeId) || {
        employeeNumber: log.employeeNumber,
        employeeName: log.employeeName,
        department: log.department,
        totalOvertime: 0,
        totalRegular: 0,
        entries: 0,
      };
      existing.totalOvertime += Number(log.overtimeHours || 0);
      existing.totalRegular += Number(log.regularHours || 0);
      existing.entries += 1;
      map.set(log.employeeId, existing);
    }
    return Array.from(map.entries()).map(([id, data]) => ({ id, ...data }));
  }, [periodAndDeptLogs]);

  const visibleLogs = useMemo(() => {
    if (filterEmpId === 'all') return periodAndDeptLogs;
    return periodAndDeptLogs.filter((l) => l.employeeId === filterEmpId);
  }, [periodAndDeptLogs, filterEmpId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg('');
    setErrorMsg('');

    const emp = employees.find((item) => item.id === selectedEmpId);
    if (!emp) {
      setErrorMsg(t.selectEmployeePlaceholder);
      return;
    }

    const reg = Math.max(0, Number(regularHours) || 0);
    const ot = Number(overtimeHours);
    if (!Number.isFinite(ot) || ot <= 0) {
      setErrorMsg(
        lang === 'ar'
          ? 'أدخل عدداً صحيحاً موجباً لساعات الأوفر تايم.'
          : 'Enter any positive number for overtime hours.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const ref = await addDoc(collection(db, 'overtimeLogs'), {
        employeeId: emp.id,
        employeeNumber: emp.employeeNumber.slice(0, SCHEMA_LIMITS.employeeNumberMax),
        employeeName: emp.name.slice(0, SCHEMA_LIMITS.employeeNameMax),
        department: emp.department,
        workDate,
        regularHours: reg,
        overtimeHours: ot,
        shiftType,
        notes: notes.trim().slice(0, SCHEMA_LIMITS.notesMax),
        loggedByUid: profile.uid,
        createdAt: serverTimestamp(),
      });

      await sendActivityAlert({
        alertType: 'overtime_logged',
        department: emp.department,
        titleAr: `تسجيل أوفر تايم: ${emp.name} (+${ot} ساعة)`,
        titleEn: `Overtime Logged: ${emp.name} (+${ot} hrs)`,
        bodyAr: `${emp.employeeNumber} · ${getDepartmentLabel(emp.department, 'ar')} · التاريخ: ${workDate}${
          notes.trim() ? ` · ${notes.trim()}` : ''
        }`,
        bodyEn: `${emp.employeeNumber} · ${getDepartmentLabel(emp.department, 'en')} · Date: ${workDate}${
          notes.trim() ? ` · ${notes.trim()}` : ''
        }`,
        actorUid: profile.uid,
        actorName: profile.fullName,
        targetTab: 'overtime',
        relatedId: ref.id,
      });

      setSuccessMsg(t.overtimeSavedSuccess);
      setNotes('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'overtimeLogs');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditLog = (log: OvertimeLog) => {
    setEditingLog(log);
    setEditEmpId(log.employeeId);
    setEditWorkDate(log.workDate);
    setEditRegularHours(String(log.regularHours));
    setEditOvertimeHours(String(log.overtimeHours));
    setEditShiftType(log.shiftType);
    setEditNotes(log.notes || '');
  };

  const handleSaveEditLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog || !canEditRecords) return;
    const emp = employees.find((item) => item.id === editEmpId);
    if (!emp) return;
    const reg = Math.max(0, Number(editRegularHours) || 0);
    const ot = Number(editOvertimeHours);
    if (!Number.isFinite(ot) || ot <= 0) return;

    setSavingEdit(true);
    try {
      await updateDoc(doc(db, 'overtimeLogs', editingLog.id), {
        employeeId: emp.id,
        employeeNumber: emp.employeeNumber.slice(0, SCHEMA_LIMITS.employeeNumberMax),
        employeeName: emp.name.slice(0, SCHEMA_LIMITS.employeeNameMax),
        department: emp.department,
        workDate: editWorkDate,
        regularHours: reg,
        overtimeHours: ot,
        shiftType: editShiftType,
        notes: editNotes.trim().slice(0, SCHEMA_LIMITS.notesMax),
      });
      setEditingLog(null);
      setSuccessMsg(t.recordUpdatedSuccess);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `overtimeLogs/${editingLog.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    if (!canEditRecords) return;
    try {
      await deleteDoc(doc(db, 'overtimeLogs', logId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `overtimeLogs/${logId}`);
    }
  };

  const handleSaveMonthArchiveClick = async (resetOvertime: boolean) => {
    if (!onSaveMonthArchive) return;
    const targetMonth = resetOvertime ? getCurrentMonthKey() : selectedMonth;
    setSavingArchive(true);
    setArchiveFeedback('');
    try {
      await onSaveMonthArchive(targetMonth, resetOvertime);
      setArchiveFeedback(
        resetOvertime ? t.monthlyArchiveAndResetSuccess : t.monthlyArchiveSavedSuccess
      );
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
    exportOvertimeReport({
      format,
      lang,
      logs: visibleLogs,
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
      {/* Overtime Entry Form */}
      {!readOnly && (
        <section
          className={`${
            canViewWorkDetails ? 'lg:col-span-4' : 'lg:col-span-12 max-w-2xl mx-auto w-full'
          } bg-white border border-slate-200 rounded-xl p-6`}
        >
          <div className="border-b border-slate-200 pb-4 mb-5">
            <h2 className="text-lg font-bold text-slate-900">{t.overtimeTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">{t.overtimeSubtitle}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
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

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.workDateLabel} *
                </label>
                <input
                  type="date"
                  dir="ltr"
                  required
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.shiftTypeLabel}
                </label>
                <select
                  value={shiftType}
                  onChange={(e) => setShiftType(e.target.value as ShiftType)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                >
                  <option value="regular">{t.shiftRegular}</option>
                  <option value="night">{t.shiftNight}</option>
                  <option value="holiday">{t.shiftHoliday}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.regularHoursLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={regularHours}
                  onChange={(e) => setRegularHours(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.overtimeHoursLabel} *
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="any"
                  value={overtimeHours}
                  onChange={(e) => setOvertimeHours(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums font-bold text-[#0A3D73] border border-[#0A3D73] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>
            </div>

            {/* Quick Overtime Hour Presets */}
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 6].map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => setOvertimeHours(String(hrs))}
                  className={`flex-1 py-1.5 text-xs font-mono font-semibold rounded-md border transition-colors ${
                    Number(overtimeHours) === hrs
                      ? 'bg-[#0A3D73] text-white border-[#0A3D73]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  +{hrs}h
                </button>
              ))}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.notesLabel}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t.notesPlaceholder}
                maxLength={SCHEMA_LIMITS.notesMax}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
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
              <Clock className="w-4 h-4" />
              <span>{t.saveOvertimeBtn}</span>
            </button>
            {!canViewWorkDetails && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                {t.hoursAdminOnlyNotice}
              </div>
            )}
          </form>
        </section>
      )}

      {/* Monthly/Yearly Calculations, Monthly Overtime Reset, Department Breakdown & Log Table (Admin & Senior Management ONLY) */}
      {canViewWorkDetails && (
        <section className={`${readOnly ? 'lg:col-span-12' : 'lg:col-span-8'} space-y-6`}>
          <PeriodLedgerPanel
            section="overtime"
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
            exportDisabled={visibleLogs.length === 0 && filteredBreakdown.every((b) => b.overtimeEntries === 0)}
          />

          {/* Per-Employee Summary */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h3 className="text-sm font-bold text-slate-900">{t.overtimeSummaryTitle}</h3>
              <span className="text-xs font-mono font-semibold text-[#0A3D73]">
                {employeeTotals.length} {t.colTechniciansCount}
              </span>
            </div>

            {employeeTotals.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-semibold text-slate-900 mb-1">{t.emptyOvertimeTitle}</p>
                <p className="text-xs text-slate-500">{t.emptyOvertimeDesc}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 text-start">{t.colEmpNumber}</th>
                      <th className="py-2.5 px-4 text-start">{t.colEmpName}</th>
                      <th className="py-2.5 px-4 text-start">{t.colDepartment}</th>
                      <th className="py-2.5 px-4 text-end">{t.colRegularHours}</th>
                      <th className="py-2.5 px-4 text-end">{t.colOvertimeHours}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {employeeTotals.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-[#0A3D73] font-semibold">
                          {item.employeeNumber}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{item.employeeName}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">
                          {getDepartmentLabel(item.department, lang)}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-600">
                          {item.totalRegular.toFixed(1)} {t.hoursUnit}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums font-bold text-[#0A3D73]">
                          +{item.totalOvertime.toFixed(1)} {t.hoursUnit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Detailed Overtime Entries */}
          {periodAndDeptLogs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900">
                  {t.overtimeLogsTitle} ({visibleLogs.length})
                </h3>
                <select
                  value={filterEmpId}
                  onChange={(e) => setFilterEmpId(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">{t.filterAll}</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeNumber} — {emp.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 text-start">{t.colEmpName}</th>
                      <th className="py-2.5 px-4 text-start">{t.colDepartment}</th>
                      <th className="py-2.5 px-4 text-start">{t.colWorkDate}</th>
                      <th className="py-2.5 px-4 text-end">{t.colOvertimeHours}</th>
                      <th className="py-2.5 px-4 text-start">{t.colShiftType}</th>
                      <th className="py-2.5 px-4 text-start">{t.colNotes}</th>
                      {canEditRecords && <th className="py-2.5 px-4 text-end">{t.colActions}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visibleLogs.map((log) => {
                      const dayInfo = formatDayAndDate(log.workDate, lang);
                      return (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="font-mono text-xs text-slate-500 me-1.5">
                              {log.employeeNumber}
                            </span>
                            <span className="font-medium text-slate-900">{log.employeeName}</span>
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap text-xs text-slate-600">
                            {getDepartmentLabel(log.department, lang)}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span className="font-semibold text-slate-800 me-1.5">
                              {dayInfo.weekday}
                            </span>
                            <span className="font-mono tabular-nums text-xs text-slate-500">
                              {dayInfo.date}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-end font-mono tabular-nums font-bold text-[#0A3D73] whitespace-nowrap">
                            +{log.overtimeHours} {t.hoursUnit}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {getShiftLabel(log.shiftType, lang)}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 max-w-[200px] truncate">
                            {log.notes || '—'}
                          </td>
                          {canEditRecords && (
                            <td className="py-2.5 px-4 text-end whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditLog(log)}
                                  aria-label={t.editRecordBtn}
                                  className="p-1.5 text-slate-400 hover:text-[#0A3D73] rounded-md"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLog(log.id)}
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
            </div>
          )}
        </section>
      )}

      {/* Admin & Senior Manager Edit Overtime Modal */}
      {canEditRecords && editingLog && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditLog}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{t.editOvertimeTitle}</h3>
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.selectEmployeeLabel}
                </label>
                <select
                  required
                  value={editEmpId}
                  onChange={(e) => setEditEmpId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeNumber} — {emp.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.workDateLabel}
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    required
                    value={editWorkDate}
                    onChange={(e) => setEditWorkDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.shiftTypeLabel}
                  </label>
                  <select
                    value={editShiftType}
                    onChange={(e) => setEditShiftType(e.target.value as ShiftType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="regular">{t.shiftRegular}</option>
                    <option value="night">{t.shiftNight}</option>
                    <option value="holiday">{t.shiftHoliday}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.regularHoursLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={editRegularHours}
                    onChange={(e) => setEditRegularHours(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.overtimeHoursLabel}
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    required
                    value={editOvertimeHours}
                    onChange={(e) => setEditOvertimeHours(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono font-bold text-[#0A3D73] border border-[#0A3D73] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.notesLabel}
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  maxLength={SCHEMA_LIMITS.notesMax}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingLog(null)}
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
