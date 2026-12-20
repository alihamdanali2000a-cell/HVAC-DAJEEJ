import * as XLSX from 'xlsx';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEPARTMENTS, formatDayAndDate, getDepartmentLabel, getShiftLabel } from '../i18n';
import {
  AttendanceLog,
  CompletedProject,
  DepartmentId,
  Language,
  MonthlyArchive,
  NotificationTarget,
  OvertimeLog,
  PeriodMode,
  UserProfile,
} from '../types';

export const DEPARTMENT_IDS: DepartmentId[] = [
  'maintenance',
  'installations',
  'ventilation',
  'cooling',
];

export function getTodayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getCurrentMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}

export function getCurrentYearKey(): string {
  return new Date().toISOString().slice(0, 4);
}

export function getCreatedMillis(val: unknown): number {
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

export function matchesPeriodFilter(
  dateStr: string,
  periodMode: PeriodMode,
  selectedDay: string,
  selectedMonth: string,
  selectedYear: string
): boolean {
  if (!dateStr) return periodMode === 'all';
  if (periodMode === 'day') return dateStr === selectedDay;
  if (periodMode === 'month') return dateStr.slice(0, 7) === selectedMonth;
  if (periodMode === 'year') return dateStr.slice(0, 4) === selectedYear;
  return true;
}

export function formatMonthDisplay(monthKey: string, lang: Language): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
  return dt.toLocaleDateString(lang === 'ar' ? 'ar-KW' : lang === 'hi' ? 'hi-IN' : 'en-US', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

export function computeActiveMonthOvertime(params: {
  overtimeLogs: OvertimeLog[];
  monthlyArchives: MonthlyArchive[];
  currentMonthKey?: string;
}): {
  monthKey: string;
  activeHours: number;
  activeRegularHours: number;
  activeEntriesCount: number;
  fullMonthHours: number;
  resetApplied: boolean;
  resetCutoffMs: number;
} {
  const monthKey = params.currentMonthKey || getCurrentMonthKey();
  const monthLogs = params.overtimeLogs.filter((l) => l.workDate.startsWith(monthKey));
  const fullMonthHours = monthLogs.reduce((s, l) => s + Number(l.overtimeHours || 0), 0);

  const resetArchive = params.monthlyArchives.find(
    (a) => a.monthKey === monthKey && a.scopeDepartment === 'all' && a.overtimeResetApplied
  );
  const resetCutoffMs = resetArchive?.resetCutoffMs || 0;
  const resetApplied = Boolean(resetArchive?.overtimeResetApplied && resetCutoffMs > 0);

  const activeLogs = resetApplied
    ? monthLogs.filter((l) => {
        const ms = getCreatedMillis(l.createdAt);
        return ms === 0 || ms > resetCutoffMs;
      })
    : monthLogs;

  return {
    monthKey,
    activeHours: activeLogs.reduce((s, l) => s + Number(l.overtimeHours || 0), 0),
    activeRegularHours: activeLogs.reduce((s, l) => s + Number(l.regularHours || 0), 0),
    activeEntriesCount: activeLogs.length,
    fullMonthHours,
    resetApplied,
    resetCutoffMs,
  };
}

export interface DepartmentBreakdownRow {
  department: DepartmentId;
  label: string;
  overtimeHours: number;
  regularHours: number;
  overtimeEntries: number;
  uniqueOvertimeEmployees: number;
  totalProjects: number;
  completedProjects: number;
  inProgressProjects: number;
  totalPunches: number;
  checkIns: number;
  checkOuts: number;
}

export function buildDepartmentBreakdown(params: {
  lang: Language;
  overtimeLogs: OvertimeLog[];
  projects: CompletedProject[];
  attendanceLogs: AttendanceLog[];
}): DepartmentBreakdownRow[] {
  return DEPARTMENT_IDS.map((dept) => {
    const deptOt = params.overtimeLogs.filter((l) => l.department === dept);
    const deptProj = params.projects.filter((p) => p.department === dept);
    const deptAtt = params.attendanceLogs.filter((a) => a.department === dept);
    const uniqueEmpIds = new Set(deptOt.map((l) => l.employeeId));

    const completedProjects = deptProj.filter((p) => p.projectStatus !== 'in_progress').length;
    const inProgressProjects = deptProj.filter((p) => p.projectStatus === 'in_progress').length;
    const checkIns = deptAtt.filter((a) => a.punchType === 'check_in').length;
    const checkOuts = deptAtt.filter((a) => a.punchType === 'check_out').length;

    return {
      department: dept,
      label: DEPARTMENTS[dept][params.lang],
      overtimeHours: deptOt.reduce((s, l) => s + Number(l.overtimeHours || 0), 0),
      regularHours: deptOt.reduce((s, l) => s + Number(l.regularHours || 0), 0),
      overtimeEntries: deptOt.length,
      uniqueOvertimeEmployees: uniqueEmpIds.size,
      totalProjects: deptProj.length,
      completedProjects,
      inProgressProjects,
      totalPunches: deptAtt.length,
      checkIns,
      checkOuts,
    };
  });
}

export function computeMonthlyArchiveStats(params: {
  monthKey: string;
  scopeDepartment: NotificationTarget;
  overtimeLogs: OvertimeLog[];
  projects: CompletedProject[];
  attendanceLogs: AttendanceLog[];
}) {
  const { monthKey, scopeDepartment } = params;
  const scopeFilter = <T extends { department: DepartmentId }>(item: T) =>
    scopeDepartment === 'all' || item.department === scopeDepartment;

  const monthOt = params.overtimeLogs.filter(
    (l) => l.workDate.startsWith(monthKey) && scopeFilter(l)
  );
  const monthProj = params.projects.filter(
    (p) => p.completionDate.startsWith(monthKey) && scopeFilter(p)
  );
  const monthAtt = params.attendanceLogs.filter(
    (a) => a.punchDate.startsWith(monthKey) && scopeFilter(a)
  );

  const sumOt = (dept: DepartmentId) =>
    monthOt.filter((l) => l.department === dept).reduce((s, l) => s + Number(l.overtimeHours || 0), 0);
  const countProj = (dept: DepartmentId) =>
    monthProj.filter((p) => p.department === dept).length;
  const countAtt = (dept: DepartmentId) =>
    monthAtt.filter((a) => a.department === dept).length;

  return {
    monthKey,
    yearKey: monthKey.slice(0, 4),
    scopeDepartment,
    totalOvertimeHours: Number(
      monthOt.reduce((s, l) => s + Number(l.overtimeHours || 0), 0).toFixed(2)
    ),
    totalRegularHours: Number(
      monthOt.reduce((s, l) => s + Number(l.regularHours || 0), 0).toFixed(2)
    ),
    overtimeEntriesCount: monthOt.length,
    totalProjectsCount: monthProj.length,
    completedProjectsCount: monthProj.filter((p) => p.projectStatus !== 'in_progress').length,
    inProgressProjectsCount: monthProj.filter((p) => p.projectStatus === 'in_progress').length,
    totalAttendancePunches: monthAtt.length,
    checkInCount: monthAtt.filter((a) => a.punchType === 'check_in').length,
    checkOutCount: monthAtt.filter((a) => a.punchType === 'check_out').length,
    maintenanceOvertime: Number(sumOt('maintenance').toFixed(2)),
    installationsOvertime: Number(sumOt('installations').toFixed(2)),
    ventilationOvertime: Number(sumOt('ventilation').toFixed(2)),
    coolingOvertime: Number(sumOt('cooling').toFixed(2)),
    maintenanceProjects: countProj('maintenance'),
    installationsProjects: countProj('installations'),
    ventilationProjects: countProj('ventilation'),
    coolingProjects: countProj('cooling'),
    maintenancePunches: countAtt('maintenance'),
    installationsPunches: countAtt('installations'),
    ventilationPunches: countAtt('ventilation'),
    coolingPunches: countAtt('cooling'),
  };
}

export async function saveMonthlyArchiveToFirestore(params: {
  monthKey: string;
  scopeDepartment: NotificationTarget;
  overtimeLogs: OvertimeLog[];
  projects: CompletedProject[];
  attendanceLogs: AttendanceLog[];
  profile: UserProfile;
  overtimeResetApplied: boolean;
  resetCutoffMs: number;
  autoGenerated: boolean;
  notes?: string;
}): Promise<string> {
  const archiveId = `${params.monthKey}_${params.scopeDepartment}`;
  const stats = computeMonthlyArchiveStats({
    monthKey: params.monthKey,
    scopeDepartment: params.scopeDepartment,
    overtimeLogs: params.overtimeLogs,
    projects: params.projects,
    attendanceLogs: params.attendanceLogs,
  });

  const cleanName = (params.profile.fullName || 'Admin').trim().slice(0, 100);
  const safeName = cleanName.length >= 2 ? cleanName : 'Admin';
  const cleanNotes = (params.notes || '').trim().slice(0, 300);

  const archiveRef = doc(db, 'monthlyArchives', archiveId);
  try {
    const existingSnap = await getDoc(archiveRef);
    const updatableFields = {
      totalOvertimeHours: stats.totalOvertimeHours,
      totalRegularHours: stats.totalRegularHours,
      overtimeEntriesCount: stats.overtimeEntriesCount,
      totalProjectsCount: stats.totalProjectsCount,
      completedProjectsCount: stats.completedProjectsCount,
      inProgressProjectsCount: stats.inProgressProjectsCount,
      totalAttendancePunches: stats.totalAttendancePunches,
      checkInCount: stats.checkInCount,
      checkOutCount: stats.checkOutCount,
      maintenanceOvertime: stats.maintenanceOvertime,
      installationsOvertime: stats.installationsOvertime,
      ventilationOvertime: stats.ventilationOvertime,
      coolingOvertime: stats.coolingOvertime,
      maintenanceProjects: stats.maintenanceProjects,
      installationsProjects: stats.installationsProjects,
      ventilationProjects: stats.ventilationProjects,
      coolingProjects: stats.coolingProjects,
      maintenancePunches: stats.maintenancePunches,
      installationsPunches: stats.installationsPunches,
      ventilationPunches: stats.ventilationPunches,
      coolingPunches: stats.coolingPunches,
      overtimeResetApplied: params.overtimeResetApplied,
      resetCutoffMs: Math.max(0, Math.round(params.resetCutoffMs)),
      autoGenerated: params.autoGenerated,
      savedByUid: params.profile.uid,
      savedByName: safeName,
      notes: cleanNotes,
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(archiveRef, updatableFields);
    } else {
      await setDoc(archiveRef, {
        monthKey: stats.monthKey,
        yearKey: stats.yearKey,
        scopeDepartment: stats.scopeDepartment,
        ...updatableFields,
        createdAt: serverTimestamp(),
      });
    }
    return archiveId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `monthlyArchives/${archiveId}`);
  }
}

function appendSheetWithWidths(
  wb: XLSX.WorkBook,
  sheetName: string,
  rows: Record<string, string | number>[],
  lang: Language
) {
  const safeRows = rows.length > 0 ? rows : [{ Info: lang === 'ar' ? 'لا توجد بيانات' : 'No records' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  const headers = Object.keys(safeRows[0]);
  ws['!cols'] = headers.map((h) => {
    const maxLen = Math.max(
      h.length,
      ...safeRows.map((r) => String(r[h] ?? '').length)
    );
    return { wch: Math.min(44, Math.max(14, maxLen + 4)) };
  });
  if (lang === 'ar') {
    ws['!views'] = [{ RTL: true }];
  }
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
}

function triggerCsvDownload(filename: string, rows: Record<string, string | number>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((row) => headers.map((h) => escape(row[h])).join(',')),
  ].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportOvertimeReport(params: {
  format: 'xlsx' | 'csv';
  lang: Language;
  logs: OvertimeLog[];
  breakdown: DepartmentBreakdownRow[];
  archives: MonthlyArchive[];
  periodLabel: string;
}) {
  const { lang, logs, breakdown, archives, periodLabel } = params;
  const isAr = lang === 'ar';

  const entryRows: Record<string, string | number>[] = logs.map((l): Record<string, string | number> => {
    const day = formatDayAndDate(l.workDate, lang);
    return isAr
      ? {
          'رقم الموظف': l.employeeNumber,
          'اسم الموظف': l.employeeName,
          'القسم': getDepartmentLabel(l.department, 'ar'),
          'اليوم': day.weekday,
          'التاريخ': l.workDate,
          'ساعات أساسية': Number(l.regularHours || 0),
          'ساعات الأوفر تايم': Number(l.overtimeHours || 0),
          'نوع الوردية': getShiftLabel(l.shiftType, 'ar'),
          'الملاحظات': l.notes || '',
        }
      : {
          'Employee #': l.employeeNumber,
          'Employee Name': l.employeeName,
          'Department': getDepartmentLabel(l.department, 'en'),
          'Day': day.weekday,
          'Date': l.workDate,
          'Regular Hours': Number(l.regularHours || 0),
          'Overtime Hours': Number(l.overtimeHours || 0),
          'Shift Type': getShiftLabel(l.shiftType, 'en'),
          'Notes': l.notes || '',
        };
  });

  if (params.format === 'csv') {
    triggerCsvDownload(`hvac-dajeej-overtime-${periodLabel}.csv`, entryRows);
    return;
  }

  const deptRows: Record<string, string | number>[] = breakdown.map((row): Record<string, string | number> =>
    isAr
      ? {
          'القسم': row.label,
          'عدد الفنيين': row.uniqueOvertimeEmployees,
          'عدد السجلات': row.overtimeEntries,
          'الساعات الأساسية': Number(row.regularHours.toFixed(2)),
          'إجمالي الأوفر تايم (ساعة)': Number(row.overtimeHours.toFixed(2)),
        }
      : {
          'Department': row.label,
          'Technicians': row.uniqueOvertimeEmployees,
          'Entries': row.overtimeEntries,
          'Regular Hours': Number(row.regularHours.toFixed(2)),
          'Total Overtime (hrs)': Number(row.overtimeHours.toFixed(2)),
        }
  );

  // Employee summary sheet
  const empMap = new Map<string, { num: string; name: string; dept: DepartmentId; reg: number; ot: number; count: number }>();
  for (const l of logs) {
    const curr = empMap.get(l.employeeId) || {
      num: l.employeeNumber,
      name: l.employeeName,
      dept: l.department,
      reg: 0,
      ot: 0,
      count: 0,
    };
    curr.reg += Number(l.regularHours || 0);
    curr.ot += Number(l.overtimeHours || 0);
    curr.count += 1;
    empMap.set(l.employeeId, curr);
  }
  const empRows: Record<string, string | number>[] = Array.from(empMap.values()).map((e): Record<string, string | number> =>
    isAr
      ? {
          'رقم الموظف': e.num,
          'اسم الموظف': e.name,
          'القسم': getDepartmentLabel(e.dept, 'ar'),
          'عدد الإدخالات': e.count,
          'الساعات الأساسية': Number(e.reg.toFixed(2)),
          'إجمالي الأوفر تايم': Number(e.ot.toFixed(2)),
        }
      : {
          'Employee #': e.num,
          'Employee Name': e.name,
          'Department': getDepartmentLabel(e.dept, 'en'),
          'Entries': e.count,
          'Regular Hours': Number(e.reg.toFixed(2)),
          'Total Overtime': Number(e.ot.toFixed(2)),
        }
  );

  const archiveRows: Record<string, string | number>[] = archives.map((a): Record<string, string | number> =>
    isAr
      ? {
          'الشهر': a.monthKey,
          'السنة': a.yearKey,
          'النطاق': a.scopeDepartment === 'all' ? 'جميع الأقسام' : getDepartmentLabel(a.scopeDepartment, 'ar'),
          'إجمالي الأوفر تايم': a.totalOvertimeHours,
          'صيانة': a.maintenanceOvertime,
          'تركيبات': a.installationsOvertime,
          'تهوية': a.ventilationOvertime,
          'تبريد مركزي': a.coolingOvertime,
          'تم تصفير الأوفر تايم': a.overtimeResetApplied ? 'نعم' : 'لا',
          'بواسطة': a.savedByName,
        }
      : {
          'Month': a.monthKey,
          'Year': a.yearKey,
          'Scope': a.scopeDepartment === 'all' ? 'All Departments' : getDepartmentLabel(a.scopeDepartment, 'en'),
          'Total Overtime': a.totalOvertimeHours,
          'Maintenance': a.maintenanceOvertime,
          'Installations': a.installationsOvertime,
          'Ventilation': a.ventilationOvertime,
          'Central Cooling': a.coolingOvertime,
          'Overtime Reset': a.overtimeResetApplied ? 'Yes' : 'No',
          'Saved By': a.savedByName,
        }
  );

  const wb = XLSX.utils.book_new();
  appendSheetWithWidths(wb, isAr ? 'سجل الأوفر تايم' : 'Overtime Entries', entryRows, lang);
  appendSheetWithWidths(wb, isAr ? 'ملخص الأقسام' : 'By Department', deptRows, lang);
  appendSheetWithWidths(wb, isAr ? 'ملخص الموظفين' : 'By Employee', empRows, lang);
  if (archiveRows.length > 0) {
    appendSheetWithWidths(wb, isAr ? 'أرشيف الشهور' : 'Monthly Archives', archiveRows, lang);
  }
  XLSX.writeFile(wb, `hvac-dajeej-overtime-${periodLabel}.xlsx`);
}

export function exportProjectsReport(params: {
  format: 'xlsx' | 'csv';
  lang: Language;
  projects: CompletedProject[];
  breakdown: DepartmentBreakdownRow[];
  archives: MonthlyArchive[];
  periodLabel: string;
}) {
  const { lang, projects, breakdown, archives, periodLabel } = params;
  const isAr = lang === 'ar';

  const projRows: Record<string, string | number>[] = projects.map((p): Record<string, string | number> => {
    const day = formatDayAndDate(p.completionDate, lang);
    const techs =
      Array.isArray(p.technicians) && p.technicians.length > 0
        ? p.technicians.map((tc) => `${tc.employeeNumber} ${tc.employeeName}`).join(' | ')
        : `${p.employeeNumber} ${p.employeeName}`;
    const statusText =
      p.projectStatus === 'in_progress'
        ? isAr
          ? 'قيد العمل'
          : 'In Progress'
        : isAr
        ? 'جاهز / مكتمل'
        : 'Ready / Completed';
    return isAr
      ? {
          'رقم العقد': p.contractNumber,
          'اسم المشروع': p.contractName,
          'القسم': getDepartmentLabel(p.department, 'ar'),
          'الحالة': statusText,
          'اليوم': day.weekday,
          'التاريخ': p.completionDate,
          'وقت الخروج': p.visitTimeLabel || '',
          'الوقت المنجز': p.durationLabel || '',
          'المنطقة': p.locationArea || '',
          'الفنيون': techs,
          'الملاحظات': p.notes || '',
        }
      : {
          'Contract #': p.contractNumber,
          'Project Name': p.contractName,
          'Department': getDepartmentLabel(p.department, 'en'),
          'Status': statusText,
          'Day': day.weekday,
          'Date': p.completionDate,
          'Visit Time': p.visitTimeLabel || '',
          'Duration': p.durationLabel || '',
          'Area': p.locationArea || '',
          'Technicians': techs,
          'Notes': p.notes || '',
        };
  });

  if (params.format === 'csv') {
    triggerCsvDownload(`hvac-dajeej-projects-${periodLabel}.csv`, projRows);
    return;
  }

  const deptRows: Record<string, string | number>[] = breakdown.map((row): Record<string, string | number> =>
    isAr
      ? {
          'القسم': row.label,
          'إجمالي المشاريع': row.totalProjects,
          'جاهز / مكتمل': row.completedProjects,
          'قيد العمل': row.inProgressProjects,
        }
      : {
          'Department': row.label,
          'Total Projects': row.totalProjects,
          'Completed': row.completedProjects,
          'In Progress': row.inProgressProjects,
        }
  );

  const archiveRows: Record<string, string | number>[] = archives.map((a): Record<string, string | number> =>
    isAr
      ? {
          'الشهر': a.monthKey,
          'السنة': a.yearKey,
          'إجمالي المشاريع': a.totalProjectsCount,
          'مكتملة': a.completedProjectsCount,
          'قيد العمل': a.inProgressProjectsCount,
          'صيانة': a.maintenanceProjects,
          'تركيبات': a.installationsProjects,
          'تهوية': a.ventilationProjects,
          'تبريد مركزي': a.coolingProjects,
          'بواسطة': a.savedByName,
        }
      : {
          'Month': a.monthKey,
          'Year': a.yearKey,
          'Total Projects': a.totalProjectsCount,
          'Completed': a.completedProjectsCount,
          'In Progress': a.inProgressProjectsCount,
          'Maintenance': a.maintenanceProjects,
          'Installations': a.installationsProjects,
          'Ventilation': a.ventilationProjects,
          'Central Cooling': a.coolingProjects,
          'Saved By': a.savedByName,
        }
  );

  const wb = XLSX.utils.book_new();
  appendSheetWithWidths(wb, isAr ? 'سجل المشاريع' : 'Projects', projRows, lang);
  appendSheetWithWidths(wb, isAr ? 'ملخص الأقسام' : 'By Department', deptRows, lang);
  if (archiveRows.length > 0) {
    appendSheetWithWidths(wb, isAr ? 'أرشيف الشهور' : 'Monthly Archives', archiveRows, lang);
  }
  XLSX.writeFile(wb, `hvac-dajeej-projects-${periodLabel}.xlsx`);
}

export function exportAttendanceReport(params: {
  format: 'xlsx' | 'csv';
  lang: Language;
  logs: AttendanceLog[];
  breakdown: DepartmentBreakdownRow[];
  archives: MonthlyArchive[];
  periodLabel: string;
}) {
  const { lang, logs, breakdown, archives, periodLabel } = params;
  const isAr = lang === 'ar';

  const attRows: Record<string, string | number>[] = logs.map((a): Record<string, string | number> => {
    const day = formatDayAndDate(a.punchDate, lang);
    const punchLabel =
      a.punchType === 'check_in'
        ? isAr
          ? 'بصمة دخول'
          : 'Check In'
        : isAr
        ? 'بصمة خروج'
        : 'Check Out';
    return isAr
      ? {
          'رقم الموظف': a.employeeNumber,
          'اسم الموظف': a.employeeName,
          'القسم': getDepartmentLabel(a.department, 'ar'),
          'نوع البصمة': punchLabel,
          'اليوم': day.weekday,
          'التاريخ': a.punchDate,
          'الوقت': a.punchTimeLabel,
          'المنطقة': a.areaAr,
          'الإحداثيات': `${a.latitude.toFixed(5)}, ${a.longitude.toFixed(5)}`,
          'المصدر': a.locationSource === 'gps' ? 'GPS' : 'يدوي',
        }
      : {
          'Employee #': a.employeeNumber,
          'Employee Name': a.employeeName,
          'Department': getDepartmentLabel(a.department, 'en'),
          'Punch Type': punchLabel,
          'Day': day.weekday,
          'Date': a.punchDate,
          'Time': a.punchTimeLabel,
          'Kuwait Area': a.areaEn,
          'Coordinates': `${a.latitude.toFixed(5)}, ${a.longitude.toFixed(5)}`,
          'Source': a.locationSource === 'gps' ? 'GPS' : 'Manual',
        };
  });

  if (params.format === 'csv') {
    triggerCsvDownload(`hvac-dajeej-attendance-${periodLabel}.csv`, attRows);
    return;
  }

  const deptRows: Record<string, string | number>[] = breakdown.map((row): Record<string, string | number> =>
    isAr
      ? {
          'القسم': row.label,
          'إجمالي البصمات': row.totalPunches,
          'بصمات الدخول': row.checkIns,
          'بصمات الخروج': row.checkOuts,
        }
      : {
          'Department': row.label,
          'Total Punches': row.totalPunches,
          'Check-Ins': row.checkIns,
          'Check-Outs': row.checkOuts,
        }
  );

  const archiveRows: Record<string, string | number>[] = archives.map((a): Record<string, string | number> =>
    isAr
      ? {
          'الشهر': a.monthKey,
          'السنة': a.yearKey,
          'إجمالي البصمات': a.totalAttendancePunches,
          'دخول': a.checkInCount,
          'خروج': a.checkOutCount,
          'صيانة': a.maintenancePunches,
          'تركيبات': a.installationsPunches,
          'تهوية': a.ventilationPunches,
          'تبريد مركزي': a.coolingPunches,
          'بواسطة': a.savedByName,
        }
      : {
          'Month': a.monthKey,
          'Year': a.yearKey,
          'Total Punches': a.totalAttendancePunches,
          'Check-Ins': a.checkInCount,
          'Check-Outs': a.checkOutCount,
          'Maintenance': a.maintenancePunches,
          'Installations': a.installationsPunches,
          'Ventilation': a.ventilationPunches,
          'Central Cooling': a.coolingPunches,
          'Saved By': a.savedByName,
        }
  );

  const wb = XLSX.utils.book_new();
  appendSheetWithWidths(wb, isAr ? 'سجل البصمات' : 'Attendance Punches', attRows, lang);
  appendSheetWithWidths(wb, isAr ? 'ملخص الأقسام' : 'By Department', deptRows, lang);
  if (archiveRows.length > 0) {
    appendSheetWithWidths(wb, isAr ? 'أرشيف الشهور' : 'Monthly Archives', archiveRows, lang);
  }
  XLSX.writeFile(wb, `hvac-dajeej-attendance-${periodLabel}.xlsx`);
}
