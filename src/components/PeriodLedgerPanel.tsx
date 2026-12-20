import React, { useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { DEPARTMENTS, getDepartmentLabel, translations } from '../i18n';
import {
  AttendanceLog,
  CompletedProject,
  DepartmentId,
  Language,
  MonthlyArchive,
  NotificationTarget,
  OvertimeLog,
  PeriodMode,
} from '../types';
import {
  computeActiveMonthOvertime,
  DepartmentBreakdownRow,
  formatMonthDisplay,
  getCurrentMonthKey,
} from '../utils/reportingAndExport';

export type ReportSectionType = 'overtime' | 'projects' | 'attendance';

interface PeriodLedgerPanelProps {
  section: ReportSectionType;
  lang: Language;
  canSaveArchive: boolean;
  showAllDepartments: boolean;
  userDepartment: DepartmentId;
  periodMode: PeriodMode;
  onPeriodModeChange: (mode: PeriodMode) => void;
  selectedDay: string;
  onSelectedDayChange: (day: string) => void;
  selectedMonth: string;
  onSelectedMonthChange: (month: string) => void;
  selectedYear: string;
  onSelectedYearChange: (year: string) => void;
  availableYears: string[];
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  deptFilter: NotificationTarget;
  onDeptFilterChange?: (dept: NotificationTarget) => void;
  overtimeLogs: OvertimeLog[];
  projects: CompletedProject[];
  attendanceLogs: AttendanceLog[];
  filteredBreakdown: DepartmentBreakdownRow[];
  monthlyArchives: MonthlyArchive[];
  onSaveMonthArchive: (resetOvertime: boolean) => Promise<void>;
  savingArchive: boolean;
  archiveFeedback: string;
  onExport: (format: 'xlsx' | 'csv') => void;
  exportDisabled: boolean;
}

export const PeriodLedgerPanel: React.FC<PeriodLedgerPanelProps> = ({
  section,
  lang,
  canSaveArchive,
  showAllDepartments,
  userDepartment,
  periodMode,
  onPeriodModeChange,
  selectedDay,
  onSelectedDayChange,
  selectedMonth,
  onSelectedMonthChange,
  selectedYear,
  onSelectedYearChange,
  availableYears,
  searchQuery,
  onSearchQueryChange,
  deptFilter,
  onDeptFilterChange,
  overtimeLogs,
  projects,
  attendanceLogs,
  filteredBreakdown,
  monthlyArchives,
  onSaveMonthArchive,
  savingArchive,
  archiveFeedback,
  onExport,
  exportDisabled,
}) => {
  const t = translations[lang];
  const [archivesExpanded, setArchivesExpanded] = useState(true);
  const currentMonthKey = getCurrentMonthKey();

  const matchesDeptScope = (dept: DepartmentId) =>
    deptFilter === 'all' || dept === deptFilter;

  // Monthly metrics for selectedMonth
  const monthlyStats = useMemo(() => {
    const ot = overtimeLogs.filter(
      (l) => l.workDate.startsWith(selectedMonth) && matchesDeptScope(l.department)
    );
    const pr = projects.filter(
      (p) => p.completionDate.startsWith(selectedMonth) && matchesDeptScope(p.department)
    );
    const at = attendanceLogs.filter(
      (a) => a.punchDate.startsWith(selectedMonth) && matchesDeptScope(a.department)
    );
    return {
      otHours: ot.reduce((s, l) => s + Number(l.overtimeHours || 0), 0),
      regHours: ot.reduce((s, l) => s + Number(l.regularHours || 0), 0),
      otCount: ot.length,
      projTotal: pr.length,
      projCompleted: pr.filter((p) => p.projectStatus !== 'in_progress').length,
      projInProgress: pr.filter((p) => p.projectStatus === 'in_progress').length,
      attTotal: at.length,
      attCheckIn: at.filter((a) => a.punchType === 'check_in').length,
      attCheckOut: at.filter((a) => a.punchType === 'check_out').length,
    };
  }, [overtimeLogs, projects, attendanceLogs, selectedMonth, deptFilter]);

  // Yearly metrics for selectedYear
  const yearlyStats = useMemo(() => {
    const ot = overtimeLogs.filter(
      (l) => l.workDate.startsWith(selectedYear) && matchesDeptScope(l.department)
    );
    const pr = projects.filter(
      (p) => p.completionDate.startsWith(selectedYear) && matchesDeptScope(p.department)
    );
    const at = attendanceLogs.filter(
      (a) => a.punchDate.startsWith(selectedYear) && matchesDeptScope(a.department)
    );
    return {
      otHours: ot.reduce((s, l) => s + Number(l.overtimeHours || 0), 0),
      regHours: ot.reduce((s, l) => s + Number(l.regularHours || 0), 0),
      otCount: ot.length,
      projTotal: pr.length,
      projCompleted: pr.filter((p) => p.projectStatus !== 'in_progress').length,
      projInProgress: pr.filter((p) => p.projectStatus === 'in_progress').length,
      attTotal: at.length,
      attCheckIn: at.filter((a) => a.punchType === 'check_in').length,
      attCheckOut: at.filter((a) => a.punchType === 'check_out').length,
    };
  }, [overtimeLogs, projects, attendanceLogs, selectedYear, deptFilter]);

  // Active current-month overtime reset tracker
  const activeOvertimeInfo = useMemo(
    () =>
      computeActiveMonthOvertime({
        overtimeLogs: overtimeLogs.filter((l) => matchesDeptScope(l.department)),
        monthlyArchives,
        currentMonthKey,
      }),
    [overtimeLogs, monthlyArchives, currentMonthKey, deptFilter]
  );

  // Saved archive for selectedMonth
  const selectedMonthArchive = useMemo(
    () =>
      monthlyArchives.find(
        (a) => a.monthKey === selectedMonth && (a.scopeDepartment === 'all' || a.scopeDepartment === deptFilter)
      ) || null,
    [monthlyArchives, selectedMonth, deptFilter]
  );

  const visibleBreakdownRows = useMemo(() => {
    if (showAllDepartments) {
      return deptFilter === 'all'
        ? filteredBreakdown
        : filteredBreakdown.filter((r) => r.department === deptFilter);
    }
    return filteredBreakdown.filter((r) => r.department === userDepartment);
  }, [filteredBreakdown, showAllDepartments, deptFilter, userDepartment]);

  const breakdownTotals = useMemo(
    () =>
      visibleBreakdownRows.reduce(
        (acc, r) => ({
          overtimeHours: acc.overtimeHours + r.overtimeHours,
          regularHours: acc.regularHours + r.regularHours,
          overtimeEntries: acc.overtimeEntries + r.overtimeEntries,
          uniqueOvertimeEmployees: acc.uniqueOvertimeEmployees + r.uniqueOvertimeEmployees,
          totalProjects: acc.totalProjects + r.totalProjects,
          completedProjects: acc.completedProjects + r.completedProjects,
          inProgressProjects: acc.inProgressProjects + r.inProgressProjects,
          totalPunches: acc.totalPunches + r.totalPunches,
          checkIns: acc.checkIns + r.checkIns,
          checkOuts: acc.checkOuts + r.checkOuts,
        }),
        {
          overtimeHours: 0,
          regularHours: 0,
          overtimeEntries: 0,
          uniqueOvertimeEmployees: 0,
          totalProjects: 0,
          completedProjects: 0,
          inProgressProjects: 0,
          totalPunches: 0,
          checkIns: 0,
          checkOuts: 0,
        }
      ),
    [visibleBreakdownRows]
  );

  const yearArchives = useMemo(
    () =>
      monthlyArchives
        .filter((a) => a.yearKey === selectedYear)
        .sort((a, b) => b.monthKey.localeCompare(a.monthKey)),
    [monthlyArchives, selectedYear]
  );

  const periodBadgeLabel =
    periodMode === 'day'
      ? selectedDay
      : periodMode === 'month'
      ? formatMonthDisplay(selectedMonth, lang)
      : periodMode === 'year'
      ? selectedYear
      : t.periodModeAll;

  return (
    <div className="space-y-5">
      {/* 1. Period Filter, Search & Excel/CSV Export Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Period Mode Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['day', 'month', 'year', 'all'] as PeriodMode[]).map((mode) => {
                const label =
                  mode === 'day'
                    ? t.periodModeDay
                    : mode === 'month'
                    ? t.periodModeMonth
                    : mode === 'year'
                    ? t.periodModeYear
                    : t.periodModeAll;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onPeriodModeChange(mode)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      periodMode === mode
                        ? 'bg-[#0A3D73] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {periodMode === 'day' && (
              <input
                type="date"
                dir="ltr"
                value={selectedDay}
                onChange={(e) => onSelectedDayChange(e.target.value)}
                aria-label={t.selectDayLabel}
                className="px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
            )}

            {periodMode === 'month' && (
              <input
                type="month"
                dir="ltr"
                value={selectedMonth}
                onChange={(e) => {
                  const val = e.target.value;
                  onSelectedMonthChange(val);
                  if (val && val.length >= 4) {
                    onSelectedYearChange(val.slice(0, 4));
                  }
                }}
                aria-label={t.selectMonthLabel}
                className="px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
            )}

            {periodMode === 'year' && (
              <select
                value={selectedYear}
                onChange={(e) => onSelectedYearChange(e.target.value)}
                aria-label={t.selectYearLabel}
                className="px-3 py-1.5 text-xs font-mono font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Export Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportDisabled}
              onClick={() => onExport('xlsx')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{t.exportExcelBtn}</span>
            </button>
            <button
              type="button"
              disabled={exportDisabled}
              onClick={() => onExport('csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.exportCsvShortBtn}</span>
            </button>
          </div>
        </div>

        {/* Search & Department Scope */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder={t.searchReportPlaceholder}
              className="w-full ps-9 pe-8 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                aria-label={t.clearSearchBtn}
                className="absolute top-2 end-2 p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {showAllDepartments && onDeptFilterChange && (
            <select
              value={deptFilter}
              onChange={(e) => onDeptFilterChange(e.target.value as NotificationTarget)}
              className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
            >
              <option value="all">{t.allDepartmentsOption}</option>
              {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                <option key={deptId} value={deptId}>
                  {getDepartmentLabel(deptId, lang)}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Monthly, Yearly & Reset Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* Card 1: Monthly Calculation */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#0A3D73]" />
                <span>{t.monthlySummaryCardTitle}</span>
              </span>
              <span className="font-mono font-bold text-[#0A3D73]">{selectedMonth}</span>
            </div>
            {section === 'overtime' && (
              <>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  +{monthlyStats.otHours.toFixed(1)}{' '}
                  <span className="text-xs font-normal text-slate-500">{t.hoursUnit}</span>
                </div>
                <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                  <span>
                    {t.colRegularHours}: {monthlyStats.regHours.toFixed(1)} {t.hoursUnit}
                  </span>
                  <span>·</span>
                  <span>
                    {monthlyStats.otCount} {t.colEntriesCount}
                  </span>
                </div>
              </>
            )}
            {section === 'projects' && (
              <>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {monthlyStats.projTotal}{' '}
                  <span className="text-xs font-normal text-slate-500">{t.projectsUnit}</span>
                </div>
                <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                  <span className="text-emerald-700 font-semibold">
                    {t.colCompletedCount}: {monthlyStats.projCompleted}
                  </span>
                  <span>·</span>
                  <span className="text-amber-700 font-semibold">
                    {t.colInProgressCount}: {monthlyStats.projInProgress}
                  </span>
                </div>
              </>
            )}
            {section === 'attendance' && (
              <>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {monthlyStats.attTotal}{' '}
                  <span className="text-xs font-normal text-slate-500">{t.punchesUnit}</span>
                </div>
                <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                  <span className="text-emerald-700 font-semibold">
                    {t.colCheckInsCount}: {monthlyStats.attCheckIn}
                  </span>
                  <span>·</span>
                  <span className="text-amber-700 font-semibold">
                    {t.colCheckOutsCount}: {monthlyStats.attCheckOut}
                  </span>
                </div>
              </>
            )}
            {selectedMonthArchive && (
              <div className="pt-1 text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>
                  {selectedMonthArchive.autoGenerated
                    ? t.autoSavedArchiveBadge
                    : t.savedInArchiveBadge}
                </span>
              </div>
            )}
          </div>

          {/* Card 2: Yearly Calculation */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-[#0A3D73]" />
                <span>{t.yearlySummaryCardTitle}</span>
              </span>
              <span className="font-mono font-bold text-[#0A3D73]">{selectedYear}</span>
            </div>
            {section === 'overtime' && (
              <>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0A3D73]">
                  +{yearlyStats.otHours.toFixed(1)}{' '}
                  <span className="text-xs font-normal text-slate-500">{t.hoursUnit}</span>
                </div>
                <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                  <span>
                    {t.colRegularHours}: {yearlyStats.regHours.toFixed(1)} {t.hoursUnit}
                  </span>
                  <span>·</span>
                  <span>
                    {yearlyStats.otCount} {t.colEntriesCount}
                  </span>
                </div>
              </>
            )}
            {section === 'projects' && (
              <>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0A3D73]">
                  {yearlyStats.projTotal}{' '}
                  <span className="text-xs font-normal text-slate-500">{t.projectsUnit}</span>
                </div>
                <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                  <span className="text-emerald-700 font-semibold">
                    {t.colCompletedCount}: {yearlyStats.projCompleted}
                  </span>
                  <span>·</span>
                  <span className="text-amber-700 font-semibold">
                    {t.colInProgressCount}: {yearlyStats.projInProgress}
                  </span>
                </div>
              </>
            )}
            {section === 'attendance' && (
              <>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0A3D73]">
                  {yearlyStats.attTotal}{' '}
                  <span className="text-xs font-normal text-slate-500">{t.punchesUnit}</span>
                </div>
                <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                  <span className="text-emerald-700 font-semibold">
                    {t.colCheckInsCount}: {yearlyStats.attCheckIn}
                  </span>
                  <span>·</span>
                  <span className="text-amber-700 font-semibold">
                    {t.colCheckOutsCount}: {yearlyStats.attCheckOut}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Card 3: Active Monthly Overtime Reset OR Selected Period Breakdown */}
          {section === 'overtime' ? (
            <div className="p-4 bg-sky-50/70 border border-[#0A3D73]/25 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs text-[#0A3D73]">
                <span className="font-semibold flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t.activeOvertimeCycleTitle}</span>
                </span>
                <span className="font-mono font-bold">{currentMonthKey}</span>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#0A3D73]">
                +{activeOvertimeInfo.activeHours.toFixed(1)}{' '}
                <span className="text-xs font-normal text-slate-600">{t.hoursUnit}</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {activeOvertimeInfo.resetApplied
                  ? t.overtimeManualResetAppliedBadge
                  : t.overtimeAutoResetHint}
              </p>
            </div>
          ) : (
            <div className="p-4 bg-sky-50/70 border border-[#0A3D73]/25 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs text-[#0A3D73]">
                <span className="font-semibold">{t.selectedPeriodCardTitle}</span>
                <span className="font-mono font-bold">{periodBadgeLabel}</span>
              </div>
              {section === 'projects' ? (
                <>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#0A3D73]">
                    {breakdownTotals.totalProjects}{' '}
                    <span className="text-xs font-normal text-slate-600">{t.projectsUnit}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 flex items-center gap-2">
                    <span className="text-emerald-700 font-semibold">
                      {t.colCompletedCount}: {breakdownTotals.completedProjects}
                    </span>
                    <span>·</span>
                    <span className="text-amber-700 font-semibold">
                      {t.colInProgressCount}: {breakdownTotals.inProgressProjects}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#0A3D73]">
                    {breakdownTotals.totalPunches}{' '}
                    <span className="text-xs font-normal text-slate-600">{t.punchesUnit}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 flex items-center gap-2">
                    <span className="text-emerald-700 font-semibold">
                      {t.colCheckInsCount}: {breakdownTotals.checkIns}
                    </span>
                    <span>·</span>
                    <span className="text-amber-700 font-semibold">
                      {t.colCheckOutsCount}: {breakdownTotals.checkOuts}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Save Full Month Archive + Reset Overtime Controls (Admin & Approved Senior Manager) */}
        {canSaveArchive && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingArchive}
                onClick={() => onSaveMonthArchive(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white rounded-lg transition-colors"
              >
                {savingArchive ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
                <span>
                  {savingArchive
                    ? t.savingMonthlyArchive
                    : `${t.saveFullMonthArchiveBtn} (${selectedMonth})`}
                </span>
              </button>

              {section === 'overtime' && (
                <button
                  type="button"
                  disabled={savingArchive}
                  onClick={() => onSaveMonthArchive(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-lg transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t.saveAndResetMonthBtn}</span>
                </button>
              )}
            </div>

            {archiveFeedback && (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{archiveFeedback}</span>
              </span>
            )}
          </div>
        )}
      </section>

      {/* 2. Per-Department Breakdown Table for Active Period (Day / Month / Year / All) + Search */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            {t.departmentBreakdownTitle} —{' '}
            <span className="text-[#0A3D73] font-mono">{periodBadgeLabel}</span>
          </h3>
          {searchQuery && (
            <span className="text-xs text-slate-500">
              “{searchQuery}”
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-2.5 px-4 text-start">{t.colDepartment}</th>
                {section === 'overtime' && (
                  <>
                    <th className="py-2.5 px-4 text-end">{t.colTechniciansCount}</th>
                    <th className="py-2.5 px-4 text-end">{t.colEntriesCount}</th>
                    <th className="py-2.5 px-4 text-end">{t.colRegularHours}</th>
                    <th className="py-2.5 px-4 text-end">{t.colOvertimeHours}</th>
                  </>
                )}
                {section === 'projects' && (
                  <>
                    <th className="py-2.5 px-4 text-end">{t.colProjectsCount}</th>
                    <th className="py-2.5 px-4 text-end">{t.colCompletedCount}</th>
                    <th className="py-2.5 px-4 text-end">{t.colInProgressCount}</th>
                  </>
                )}
                {section === 'attendance' && (
                  <>
                    <th className="py-2.5 px-4 text-end">{t.punchesUnit}</th>
                    <th className="py-2.5 px-4 text-end">{t.colCheckInsCount}</th>
                    <th className="py-2.5 px-4 text-end">{t.colCheckOutsCount}</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleBreakdownRows.map((row) => {
                const isSelected = deptFilter === row.department;
                return (
                  <tr
                    key={row.department}
                    onClick={() => {
                      if (showAllDepartments && onDeptFilterChange) {
                        onDeptFilterChange(isSelected ? 'all' : row.department);
                      }
                    }}
                    className={`${
                      showAllDepartments && onDeptFilterChange ? 'cursor-pointer' : ''
                    } ${isSelected ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
                  >
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{row.label}</td>
                    {section === 'overtime' && (
                      <>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-600">
                          {row.uniqueOvertimeEmployees}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-600">
                          {row.overtimeEntries}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-600">
                          {row.regularHours.toFixed(1)} {t.hoursUnit}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums font-bold text-[#0A3D73]">
                          +{row.overtimeHours.toFixed(1)} {t.hoursUnit}
                        </td>
                      </>
                    )}
                    {section === 'projects' && (
                      <>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums font-bold text-[#0A3D73]">
                          {row.totalProjects}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-emerald-700 font-semibold">
                          {row.completedProjects}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-amber-700 font-semibold">
                          {row.inProgressProjects}
                        </td>
                      </>
                    )}
                    {section === 'attendance' && (
                      <>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums font-bold text-[#0A3D73]">
                          {row.totalPunches}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-emerald-700 font-semibold">
                          {row.checkIns}
                        </td>
                        <td className="py-2.5 px-4 text-end font-mono tabular-nums text-amber-700 font-semibold">
                          {row.checkOuts}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
              {/* Grand Total Row */}
              <tr className="bg-slate-50 font-bold border-t-2 border-slate-200">
                <td className="py-2.5 px-4 text-slate-900">{t.colTotal}</td>
                {section === 'overtime' && (
                  <>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-700">
                      {breakdownTotals.uniqueOvertimeEmployees}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-700">
                      {breakdownTotals.overtimeEntries}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-700">
                      {breakdownTotals.regularHours.toFixed(1)} {t.hoursUnit}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-[#0A3D73]">
                      +{breakdownTotals.overtimeHours.toFixed(1)} {t.hoursUnit}
                    </td>
                  </>
                )}
                {section === 'projects' && (
                  <>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-[#0A3D73]">
                      {breakdownTotals.totalProjects}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-emerald-700">
                      {breakdownTotals.completedProjects}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-amber-700">
                      {breakdownTotals.inProgressProjects}
                    </td>
                  </>
                )}
                {section === 'attendance' && (
                  <>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-[#0A3D73]">
                      {breakdownTotals.totalPunches}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-emerald-700">
                      {breakdownTotals.checkIns}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-amber-700">
                      {breakdownTotals.checkOuts}
                    </td>
                  </>
                )}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Saved Monthly Summary Archives (Admin & Senior Management) */}
      {canSaveArchive && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setArchivesExpanded((prev) => !prev)}
            className="w-full px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 text-start hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-[#0A3D73]" />
              <span className="text-sm font-bold text-slate-900">
                {t.savedMonthlyArchivesTitle} ({selectedYear})
              </span>
              <span className="text-xs font-mono font-bold text-[#0A3D73] bg-sky-50 px-2 py-0.5 rounded">
                {yearArchives.length}
              </span>
            </div>
            {archivesExpanded ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {archivesExpanded && (
            yearArchives.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {t.noSavedArchivesYet}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 text-start">{t.colMonth}</th>
                      <th className="py-2.5 px-4 text-start">{t.colScope}</th>
                      {section === 'overtime' && (
                        <>
                          <th className="py-2.5 px-4 text-end">{t.colOvertimeHours}</th>
                          <th className="py-2.5 px-4 text-end">{t.colRegularHours}</th>
                          <th className="py-2.5 px-4 text-center">{t.colOvertimeResetFlag}</th>
                        </>
                      )}
                      {section === 'projects' && (
                        <>
                          <th className="py-2.5 px-4 text-end">{t.colProjectsCount}</th>
                          <th className="py-2.5 px-4 text-end">{t.colCompletedCount}</th>
                          <th className="py-2.5 px-4 text-end">{t.colInProgressCount}</th>
                        </>
                      )}
                      {section === 'attendance' && (
                        <>
                          <th className="py-2.5 px-4 text-end">{t.punchesUnit}</th>
                          <th className="py-2.5 px-4 text-end">{t.colCheckInsCount}</th>
                          <th className="py-2.5 px-4 text-end">{t.colCheckOutsCount}</th>
                        </>
                      )}
                      <th className="py-2.5 px-4 text-start">{t.colSavedBy}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {yearArchives.map((arch) => (
                      <tr
                        key={arch.id}
                        onClick={() => {
                          onPeriodModeChange('month');
                          onSelectedMonthChange(arch.monthKey);
                        }}
                        className="hover:bg-sky-50/50 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-mono font-bold text-[#0A3D73] whitespace-nowrap">
                          {arch.monthKey} · {formatMonthDisplay(arch.monthKey, lang)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                          {arch.scopeDepartment === 'all'
                            ? t.allDepartmentsOption
                            : getDepartmentLabel(arch.scopeDepartment, lang)}
                        </td>
                        {section === 'overtime' && (
                          <>
                            <td className="py-2.5 px-4 text-end font-mono font-bold text-[#0A3D73]">
                              +{arch.totalOvertimeHours.toFixed(1)} {t.hoursUnit}
                            </td>
                            <td className="py-2.5 px-4 text-end font-mono text-slate-600">
                              {arch.totalRegularHours.toFixed(1)} {t.hoursUnit}
                            </td>
                            <td className="py-2.5 px-4 text-center">
                              {arch.overtimeResetApplied ? (
                                <span className="text-emerald-700 font-semibold">✓</span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </>
                        )}
                        {section === 'projects' && (
                          <>
                            <td className="py-2.5 px-4 text-end font-mono font-bold text-[#0A3D73]">
                              {arch.totalProjectsCount}
                            </td>
                            <td className="py-2.5 px-4 text-end font-mono text-emerald-700 font-semibold">
                              {arch.completedProjectsCount}
                            </td>
                            <td className="py-2.5 px-4 text-end font-mono text-amber-700 font-semibold">
                              {arch.inProgressProjectsCount}
                            </td>
                          </>
                        )}
                        {section === 'attendance' && (
                          <>
                            <td className="py-2.5 px-4 text-end font-mono font-bold text-[#0A3D73]">
                              {arch.totalAttendancePunches}
                            </td>
                            <td className="py-2.5 px-4 text-end font-mono text-emerald-700 font-semibold">
                              {arch.checkInCount}
                            </td>
                            <td className="py-2.5 px-4 text-end font-mono text-amber-700 font-semibold">
                              {arch.checkOutCount}
                            </td>
                          </>
                        )}
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {arch.savedByName}
                          {arch.autoGenerated ? ` (${t.autoSavedArchiveBadge})` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>
      )}
    </div>
  );
};
