import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  Fingerprint,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEPARTMENTS, formatDayAndDate, getDepartmentLabel, getShiftLabel, translations } from '../i18n';
import { sendActivityAlert } from '../notificationPrefs';
import {
  ActiveTab,
  AttendanceLog,
  CompletedProject,
  DepartmentId,
  Employee,
  Language,
  OvertimeLog,
  ProjectStatus,
  PunchType,
  SCHEMA_LIMITS,
  ShiftType,
  UserProfile,
} from '../types';

export type EmployeeDetailCategory = 'projects' | 'attendance' | 'overtime';

interface EmployeesViewProps {
  lang: Language;
  profile?: UserProfile;
  showDepartmentColumn: boolean;
  canViewWorkDetails?: boolean;
  canEditRecords?: boolean;
  readOnly?: boolean;
  employees: Employee[];
  overtimeLogs: OvertimeLog[];
  projects: CompletedProject[];
  attendanceLogs: AttendanceLog[];
  onNavigate: (tab: ActiveTab, preselectedEmployeeId?: string) => void;
  onSubPageChange?: (isOpen: boolean, closeFn?: () => void) => void;
}

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  lang,
  profile,
  showDepartmentColumn,
  canViewWorkDetails = false,
  canEditRecords = false,
  readOnly = false,
  employees,
  overtimeLogs,
  projects,
  attendanceLogs,
  onNavigate,
  onSubPageChange,
}) => {
  const t = translations[lang];
  const [subView, setSubView] = useState<'table' | 'daily_ledger'>('table');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'overtime' | 'checked_in'>('all');
  const [ledgerDateFilter, setLedgerDateFilter] = useState('all');
  const [inspectedEmpId, setInspectedEmpId] = useState<string | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [markingReadyProjectId, setMarkingReadyProjectId] = useState<string | null>(null);

  // Second Full Sub-Page State (Projects / Overtime / Attendance for a specific employee)
  const [detailPage, setDetailPage] = useState<{
    employeeId: string;
    category: EmployeeDetailCategory;
  } | null>(null);
  const [subSearch, setSubSearch] = useState('');
  const [subDateFilter, setSubDateFilter] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [subShiftFilter, setSubShiftFilter] = useState<'all' | ShiftType>('all');
  const [subPunchFilter, setSubPunchFilter] = useState<'all' | PunchType>('all');

  // Admin & Senior Manager Edit Employee modal state
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [editEmpNumber, setEditEmpNumber] = useState('');
  const [editEmpName, setEditEmpName] = useState('');
  const [editEmpPhone, setEditEmpPhone] = useState('');
  const [editEmpJobTitle, setEditEmpJobTitle] = useState('');
  const [editEmpDepartment, setEditEmpDepartment] = useState<DepartmentId>('maintenance');
  const [editEmpBaseHours, setEditEmpBaseHours] = useState('8');
  const [savingEmpEdit, setSavingEmpEdit] = useState(false);

  const openSecondPage = (employeeId: string, category: EmployeeDetailCategory) => {
    setSelectedEmployee(null);
    setSubSearch('');
    setSubDateFilter('');
    setSubStatusFilter('all');
    setSubShiftFilter('all');
    setSubPunchFilter('all');
    setDetailPage({ employeeId, category });
  };

  useEffect(() => {
    if (!onSubPageChange) return;
    if (detailPage) {
      onSubPageChange(true, () => setDetailPage(null));
    } else {
      onSubPageChange(false);
    }
  }, [detailPage, onSubPageChange]);

  const overtimeByEmp = useMemo(() => {
    const map = new Map<
      string,
      {
        totalHours: number;
        totalRegularHours: number;
        distinctDays: number;
        entries: OvertimeLog[];
        latest?: OvertimeLog;
      }
    >();
    const daysMap = new Map<string, Set<string>>();
    for (const log of overtimeLogs) {
      const curr = map.get(log.employeeId) || {
        totalHours: 0,
        totalRegularHours: 0,
        distinctDays: 0,
        entries: [],
      };
      curr.totalHours += Number(log.overtimeHours || 0);
      curr.totalRegularHours += Number(log.regularHours || 0);
      curr.entries.push(log);
      if (!curr.latest || log.workDate > curr.latest.workDate) {
        curr.latest = log;
      }
      const dSet = daysMap.get(log.employeeId) || new Set<string>();
      dSet.add(log.workDate);
      daysMap.set(log.employeeId, dSet);
      curr.distinctDays = dSet.size;
      map.set(log.employeeId, curr);
    }
    return map;
  }, [overtimeLogs]);

  const projectsByEmp = useMemo(() => {
    const map = new Map<string, CompletedProject[]>();
    for (const p of projects) {
      const ids = new Set<string>();
      if (p.employeeId) ids.add(p.employeeId);
      if (Array.isArray(p.technicians)) {
        for (const tech of p.technicians) {
          if (tech.employeeId) ids.add(tech.employeeId);
        }
      }
      for (const empId of ids) {
        const curr = map.get(empId) || [];
        curr.push(p);
        map.set(empId, curr);
      }
    }
    return map;
  }, [projects]);

  const attendanceByEmp = useMemo(() => {
    const map = new Map<string, AttendanceLog[]>();
    for (const a of attendanceLogs) {
      const curr = map.get(a.employeeId) || [];
      curr.push(a);
      map.set(a.employeeId, curr);
    }
    return map;
  }, [attendanceLogs]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      const ot = overtimeByEmp.get(emp.id)?.totalHours || 0;
      const att = attendanceByEmp.get(emp.id)?.[0];
      if (filter === 'overtime' && ot <= 0) return false;
      if (filter === 'checked_in' && att?.punchType !== 'check_in') return false;
      if (!q) return true;
      return (
        emp.employeeNumber.toLowerCase().includes(q) ||
        emp.name.toLowerCase().includes(q) ||
        emp.jobTitle.toLowerCase().includes(q) ||
        emp.phone.toLowerCase().includes(q)
      );
    });
  }, [employees, search, filter, overtimeByEmp, attendanceByEmp]);

  // Determine active searched employee for inline Work/Overtime/Days Lookup panel
  const activeSearchedEmployee = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q && !inspectedEmpId) return null;
    if (inspectedEmpId) {
      const found = employees.find((e) => e.id === inspectedEmpId);
      if (found && (!q || filteredEmployees.some((f) => f.id === found.id))) {
        return found;
      }
    }
    if (q) {
      const exactNum = filteredEmployees.find((e) => e.employeeNumber.toLowerCase() === q);
      if (exactNum) return exactNum;
      if (filteredEmployees.length === 1) return filteredEmployees[0];
    }
    return null;
  }, [search, inspectedEmpId, employees, filteredEmployees]);

  const searchedEmpDailyBuckets = useMemo(() => {
    if (!activeSearchedEmployee) return [];
    const otList = overtimeByEmp.get(activeSearchedEmployee.id)?.entries || [];
    const attList = attendanceByEmp.get(activeSearchedEmployee.id) || [];
    const map = new Map<
      string,
      {
        date: string;
        overtime: OvertimeLog[];
        attendance: AttendanceLog[];
        totalOt: number;
        totalReg: number;
      }
    >();
    for (const ot of otList) {
      const b = map.get(ot.workDate) || {
        date: ot.workDate,
        overtime: [],
        attendance: [],
        totalOt: 0,
        totalReg: 0,
      };
      b.overtime.push(ot);
      b.totalOt += Number(ot.overtimeHours || 0);
      b.totalReg += Number(ot.regularHours || 0);
      map.set(ot.workDate, b);
    }
    for (const att of attList) {
      const b = map.get(att.punchDate) || {
        date: att.punchDate,
        overtime: [],
        attendance: [],
        totalOt: 0,
        totalReg: 0,
      };
      b.attendance.push(att);
      map.set(att.punchDate, b);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [activeSearchedEmployee, overtimeByEmp, attendanceByEmp]);

  // Group Overtime & GPS Attendance strictly Day-by-Day (كل يوم لحاله)
  const dailyLedgerDays = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<
      string,
      {
        date: string;
        overtime: OvertimeLog[];
        attendance: AttendanceLog[];
        totalOvertimeHours: number;
      }
    >();

    for (const ot of overtimeLogs) {
      if (
        q &&
        !ot.employeeName.toLowerCase().includes(q) &&
        !ot.employeeNumber.toLowerCase().includes(q)
      ) {
        continue;
      }
      const bucket = map.get(ot.workDate) || {
        date: ot.workDate,
        overtime: [],
        attendance: [],
        totalOvertimeHours: 0,
      };
      bucket.overtime.push(ot);
      bucket.totalOvertimeHours += Number(ot.overtimeHours || 0);
      map.set(ot.workDate, bucket);
    }

    for (const att of attendanceLogs) {
      if (
        q &&
        !att.employeeName.toLowerCase().includes(q) &&
        !att.employeeNumber.toLowerCase().includes(q)
      ) {
        continue;
      }
      const bucket = map.get(att.punchDate) || {
        date: att.punchDate,
        overtime: [],
        attendance: [],
        totalOvertimeHours: 0,
      };
      bucket.attendance.push(att);
      map.set(att.punchDate, bucket);
    }

    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [overtimeLogs, attendanceLogs, search]);

  const visibleLedgerDays = useMemo(() => {
    if (ledgerDateFilter === 'all') return dailyLedgerDays;
    return dailyLedgerDays.filter((d) => d.date === ledgerDateFilter);
  }, [dailyLedgerDays, ledgerDateFilter]);

  const selectedEmpDailyBuckets = useMemo(() => {
    if (!selectedEmployee) return [];
    const otList = overtimeByEmp.get(selectedEmployee.id)?.entries || [];
    const attList = attendanceByEmp.get(selectedEmployee.id) || [];
    const map = new Map<
      string,
      { date: string; overtime: OvertimeLog[]; attendance: AttendanceLog[]; totalOt: number }
    >();
    for (const ot of otList) {
      const b = map.get(ot.workDate) || {
        date: ot.workDate,
        overtime: [],
        attendance: [],
        totalOt: 0,
      };
      b.overtime.push(ot);
      b.totalOt += Number(ot.overtimeHours || 0);
      map.set(ot.workDate, b);
    }
    for (const att of attList) {
      const b = map.get(att.punchDate) || {
        date: att.punchDate,
        overtime: [],
        attendance: [],
        totalOt: 0,
      };
      b.attendance.push(att);
      map.set(att.punchDate, b);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [selectedEmployee, overtimeByEmp, attendanceByEmp]);

  const openEditEmployee = (emp: Employee) => {
    setEditingEmployee(emp);
    setEditEmpNumber(emp.employeeNumber);
    setEditEmpName(emp.name);
    setEditEmpPhone(emp.phone || '');
    setEditEmpJobTitle(emp.jobTitle || '');
    setEditEmpDepartment(emp.department);
    setEditEmpBaseHours(String(emp.baseDailyHours || 8));
  };

  const handleSaveEmployeeEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee || !canEditRecords) return;
    const cleanNum = editEmpNumber.trim();
    const cleanName = editEmpName.trim();
    const baseH = Math.min(24, Math.max(1, Number(editEmpBaseHours) || 8));
    if (!SCHEMA_LIMITS.employeeNumberPattern.test(cleanNum) || cleanName.length < SCHEMA_LIMITS.employeeNameMin) {
      return;
    }

    setSavingEmpEdit(true);
    try {
      await updateDoc(doc(db, 'employees', editingEmployee.id), {
        employeeNumber: cleanNum.slice(0, SCHEMA_LIMITS.employeeNumberMax),
        name: cleanName.slice(0, SCHEMA_LIMITS.employeeNameMax),
        phone: editEmpPhone.trim().slice(0, SCHEMA_LIMITS.phoneMax),
        jobTitle: editEmpJobTitle.trim().slice(0, SCHEMA_LIMITS.jobTitleMax),
        department: editEmpDepartment,
        baseDailyHours: baseH,
        updatedAt: serverTimestamp(),
      });
      setEditingEmployee(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `employees/${editingEmployee.id}`);
    } finally {
      setSavingEmpEdit(false);
    }
  };

  const handleDeleteEmployee = async (employeeId: string) => {
    if (!canEditRecords) return;
    setDeletingId(employeeId);
    try {
      await deleteDoc(doc(db, 'employees', employeeId));
      if (selectedEmployee?.id === employeeId) {
        setSelectedEmployee(null);
      }
      setConfirmDeleteId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `employees/${employeeId}`);
    } finally {
      setDeletingId(null);
    }
  };

  const detailEmployee = useMemo(
    () => (detailPage ? employees.find((e) => e.id === detailPage.employeeId) || null : null),
    [detailPage, employees]
  );

  const subFilteredProjects = useMemo(() => {
    if (!detailEmployee) return [];
    const list = projectsByEmp.get(detailEmployee.id) || [];
    const q = subSearch.trim().toLowerCase();
    return list.filter((p) => {
      const normalizedStatus: ProjectStatus =
        p.projectStatus === 'in_progress' ? 'in_progress' : 'completed';
      if (subStatusFilter !== 'all' && normalizedStatus !== subStatusFilter) return false;
      if (subDateFilter && p.completionDate !== subDateFilter) return false;
      if (!q) return true;
      const { weekday } = formatDayAndDate(p.completionDate, lang);
      const techs = (p.technicians || []).map((tc) => `${tc.employeeName} ${tc.employeeNumber}`).join(' ');
      return (
        p.contractNumber.toLowerCase().includes(q) ||
        p.contractName.toLowerCase().includes(q) ||
        (p.locationArea || '').toLowerCase().includes(q) ||
        (p.durationLabel || '').toLowerCase().includes(q) ||
        p.completionDate.toLowerCase().includes(q) ||
        weekday.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q) ||
        techs.toLowerCase().includes(q)
      );
    });
  }, [detailEmployee, projectsByEmp, subSearch, subDateFilter, subStatusFilter, lang]);

  const subFilteredOvertime = useMemo(() => {
    if (!detailEmployee) return [];
    const list = overtimeByEmp.get(detailEmployee.id)?.entries || [];
    const q = subSearch.trim().toLowerCase();
    return list.filter((ot) => {
      if (subShiftFilter !== 'all' && ot.shiftType !== subShiftFilter) return false;
      if (subDateFilter && ot.workDate !== subDateFilter) return false;
      if (!q) return true;
      const { weekday } = formatDayAndDate(ot.workDate, lang);
      return (
        ot.workDate.toLowerCase().includes(q) ||
        weekday.toLowerCase().includes(q) ||
        getShiftLabel(ot.shiftType, lang).toLowerCase().includes(q) ||
        String(ot.overtimeHours).includes(q) ||
        String(ot.regularHours).includes(q) ||
        (ot.notes || '').toLowerCase().includes(q)
      );
    });
  }, [detailEmployee, overtimeByEmp, subSearch, subDateFilter, subShiftFilter, lang]);

  const subFilteredAttendance = useMemo(() => {
    if (!detailEmployee) return [];
    const list = attendanceByEmp.get(detailEmployee.id) || [];
    const q = subSearch.trim().toLowerCase();
    return list.filter((att) => {
      if (subPunchFilter !== 'all' && att.punchType !== subPunchFilter) return false;
      if (subDateFilter && att.punchDate !== subDateFilter) return false;
      if (!q) return true;
      const { weekday } = formatDayAndDate(att.punchDate, lang);
      const punchLabel = att.punchType === 'check_in' ? t.punchCheckIn : t.punchCheckOut;
      return (
        att.punchDate.toLowerCase().includes(q) ||
        weekday.toLowerCase().includes(q) ||
        att.punchTimeLabel.toLowerCase().includes(q) ||
        att.areaAr.toLowerCase().includes(q) ||
        att.areaEn.toLowerCase().includes(q) ||
        punchLabel.toLowerCase().includes(q)
      );
    });
  }, [detailEmployee, attendanceByEmp, subSearch, subDateFilter, subPunchFilter, lang, t]);

  if (employees.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h2 className="text-lg font-bold text-slate-900 mb-2">{t.emptyEmployeesTitle}</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">{t.emptyEmployeesDesc}</p>
        {!readOnly && (
          <button
            type="button"
            onClick={() => onNavigate('add_employee')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0A3D73] hover:bg-[#08315d] text-white text-sm font-semibold rounded-lg transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t.addFirstEmployeeBtn}</span>
          </button>
        )}
      </div>
    );
  }

  // Dedicated Second Full Page when clicking Projects / Attendance Punches / Overtime
  if (detailPage && detailEmployee) {
    const BackArrow = lang === 'ar' ? ArrowRight : ArrowLeft;
    const activeCat = detailPage.category;
    const categoryTitle =
      activeCat === 'projects'
        ? t.empSubPageProjectsTitle
        : activeCat === 'overtime'
        ? t.empSubPageOvertimeTitle
        : t.empSubPageAttendanceTitle;

    const totalEmpProjects = (projectsByEmp.get(detailEmployee.id) || []).length;
    const totalEmpOt = overtimeByEmp.get(detailEmployee.id)?.totalHours || 0;
    const totalEmpPunches = (attendanceByEmp.get(detailEmployee.id) || []).length;

    return (
      <div className="space-y-6">
        {/* Second Page Header with Back Button & Employee Summary */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => setDetailPage(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors shrink-0"
              >
                <BackArrow className="w-4 h-4 text-[#0A3D73]" />
                <span>{t.backBtn}</span>
              </button>

              <div>
                <div className="text-xs font-mono font-bold text-[#0A3D73]">
                  {detailEmployee.employeeNumber} · {getDepartmentLabel(detailEmployee.department, lang)}
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                  {detailEmployee.name} — {categoryTitle}
                </h2>
                <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                  <span>{detailEmployee.jobTitle || '—'}</span>
                  {detailEmployee.phone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono" dir="ltr">{detailEmployee.phone}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Category Switcher Tabs inside Second Page */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => openSecondPage(detailEmployee.id, 'projects')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  activeCat === 'projects'
                    ? 'bg-white text-[#0A3D73] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>{t.colProjectsCount} ({totalEmpProjects})</span>
              </button>
              {canViewWorkDetails && (
                <>
                  <button
                    type="button"
                    onClick={() => openSecondPage(detailEmployee.id, 'overtime')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      activeCat === 'overtime'
                        ? 'bg-white text-[#0A3D73] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{t.colTotalOvertime} (+{totalEmpOt.toFixed(1)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSecondPage(detailEmployee.id, 'attendance')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      activeCat === 'attendance'
                        ? 'bg-white text-[#0A3D73] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Fingerprint className="w-3.5 h-3.5" />
                    <span>{t.empAttendanceHistory} ({totalEmpPunches})</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Built-in Easy Search & Filter Bar Inside Second Page */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
              <input
                type="text"
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder={t.searchInsideSubPagePlaceholder}
                className="w-full ps-9 pe-8 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
              {subSearch && (
                <button
                  type="button"
                  onClick={() => setSubSearch('')}
                  aria-label={t.clearSearchBtn}
                  className="absolute top-2 end-2 p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {activeCat === 'projects' && (
              <select
                value={subStatusFilter}
                onChange={(e) => setSubStatusFilter(e.target.value as 'all' | ProjectStatus)}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-slate-800"
              >
                <option value="all">{t.filterAllStatuses}</option>
                <option value="completed">{t.projectStatusCompleted}</option>
                <option value="in_progress">{t.projectStatusInProgress}</option>
              </select>
            )}

            {activeCat === 'overtime' && (
              <select
                value={subShiftFilter}
                onChange={(e) => setSubShiftFilter(e.target.value as 'all' | ShiftType)}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-slate-800"
              >
                <option value="all">{t.allShiftTypesOption}</option>
                <option value="regular">{t.shiftRegular}</option>
                <option value="night">{t.shiftNight}</option>
                <option value="holiday">{t.shiftHoliday}</option>
              </select>
            )}

            {activeCat === 'attendance' && (
              <select
                value={subPunchFilter}
                onChange={(e) => setSubPunchFilter(e.target.value as 'all' | PunchType)}
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-slate-800"
              >
                <option value="all">{t.allPunchTypesOption}</option>
                <option value="check_in">{t.punchCheckIn}</option>
                <option value="check_out">{t.punchCheckOut}</option>
              </select>
            )}

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                dir="ltr"
                value={subDateFilter}
                onChange={(e) => setSubDateFilter(e.target.value)}
                className="px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800"
              />
              {(subDateFilter || subSearch || subStatusFilter !== 'all' || subShiftFilter !== 'all' || subPunchFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSubSearch('');
                    setSubDateFilter('');
                    setSubStatusFilter('all');
                    setSubShiftFilter('all');
                    setSubPunchFilter('all');
                  }}
                  className="px-2.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                >
                  {t.filterAll}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Sub-page Filtered Content */}
        {activeCat === 'projects' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>{t.empProjectsHistory}</span>
              <span className="font-mono text-[#0A3D73]">
                {subFilteredProjects.length} {t.recordsFoundLabel}
              </span>
            </div>
            {subFilteredProjects.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">{t.emptyProjectsTitle}</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {subFilteredProjects.map((proj) => {
                  const d = formatDayAndDate(proj.completionDate, lang);
                  const isInProgress = proj.projectStatus === 'in_progress';
                  const hasCoords =
                    typeof proj.latitude === 'number' && typeof proj.longitude === 'number';
                  return (
                    <article key={proj.id} className="p-5 hover:bg-slate-50 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#0A3D73]">#{proj.contractNumber}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span
                            className={`font-semibold ${
                              isInProgress ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {isInProgress ? t.projectStatusInProgress : t.projectStatusCompleted}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono text-slate-600">
                            {d.weekday} {d.date}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-emerald-700">
                            {proj.durationLabel || '—'}
                          </span>
                          {isInProgress && (canEditRecords || !readOnly) && (
                            <button
                              type="button"
                              disabled={markingReadyProjectId === proj.id}
                              onClick={async () => {
                                setMarkingReadyProjectId(proj.id);
                                try {
                                  await updateDoc(doc(db, 'completedProjects', proj.id), {
                                    projectStatus: 'completed',
                                  });
                                  if (profile) {
                                    await sendActivityAlert({
                                      alertType: 'project_completed',
                                      department: proj.department,
                                      titleAr: `اكتمل المشروع وتحوّل إلى جاهز: #${proj.contractNumber}`,
                                      titleEn: `Project Marked Ready: #${proj.contractNumber}`,
                                      bodyAr: `${proj.contractName}${
                                        proj.locationArea ? ` · الموقع: ${proj.locationArea}` : ''
                                      }`,
                                      bodyEn: `${proj.contractName}${
                                        proj.locationArea ? ` · Area: ${proj.locationArea}` : ''
                                      }`,
                                      actorUid: profile.uid,
                                      actorName: profile.fullName,
                                      targetTab: 'projects',
                                      relatedId: proj.id,
                                    });
                                  }
                                } catch (err) {
                                  handleFirestoreError(err, OperationType.UPDATE, `completedProjects/${proj.id}`);
                                } finally {
                                  setMarkingReadyProjectId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-md"
                            >
                              {markingReadyProjectId === proj.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3 h-3" />
                              )}
                              <span>{t.markProjectReadyBtn}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <h4 className="text-base font-bold text-slate-900">{proj.contractName}</h4>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        {proj.locationArea && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#0A3D73]" />
                            <span>{proj.locationArea}</span>
                          </span>
                        )}
                        {hasCoords && (
                          <a
                            href={`https://maps.google.com/?q=${proj.latitude},${proj.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#0A3D73] hover:underline"
                          >
                            <span>{t.openGoogleMaps}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      {proj.notes && <p className="text-xs text-slate-600">{proj.notes}</p>}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeCat === 'overtime' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {!canViewWorkDetails ? (
              <div className="p-8 text-center text-xs text-slate-600">{t.hoursAdminOnlyNotice}</div>
            ) : (
              <>
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>{t.empOvertimeHistory}</span>
                  <span className="font-mono text-[#0A3D73]">
                    {subFilteredOvertime.length} {t.recordsFoundLabel} · +
                    {subFilteredOvertime.reduce((s, o) => s + Number(o.overtimeHours || 0), 0).toFixed(1)}{' '}
                    {t.hoursUnit}
                  </span>
                </div>
                {subFilteredOvertime.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">{t.emptyOvertimeTitle}</div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {subFilteredOvertime.map((ot) => {
                      const d = formatDayAndDate(ot.workDate, lang);
                      return (
                        <div
                          key={ot.id}
                          className="p-4 hover:bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
                        >
                          <div className="space-y-1">
                            <div className="font-bold text-slate-900">
                              {d.weekday} · <span className="font-mono">{d.date}</span>
                            </div>
                            <div className="text-xs text-slate-600">
                              {getShiftLabel(ot.shiftType, lang)}
                              {ot.notes ? ` · ${ot.notes}` : ''}
                            </div>
                          </div>
                          <div className="text-end font-mono tabular-nums">
                            <div className="font-bold text-[#0A3D73]">
                              +{ot.overtimeHours} {t.hoursUnit}
                            </div>
                            <div className="text-xs text-slate-500">
                              {t.colRegularHours}: {ot.regularHours} {t.hoursUnit}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {activeCat === 'attendance' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {!canViewWorkDetails ? (
              <div className="p-8 text-center text-xs text-slate-600">{t.attendanceAdminOnlyNotice}</div>
            ) : (
              <>
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>{t.empAttendanceHistory}</span>
                  <span className="font-mono text-[#0A3D73]">
                    {subFilteredAttendance.length} {t.recordsFoundLabel}
                  </span>
                </div>
                {subFilteredAttendance.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">{t.emptyAttendanceTitle}</div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {subFilteredAttendance.map((att) => {
                      const d = formatDayAndDate(att.punchDate, lang);
                      return (
                        <div
                          key={att.id}
                          className="p-4 hover:bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              {att.punchType === 'check_in' ? (
                                <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                                  <LogIn className="w-3.5 h-3.5" />
                                  <span>{t.punchCheckIn}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                                  <LogOut className="w-3.5 h-3.5" />
                                  <span>{t.punchCheckOut}</span>
                                </span>
                              )}
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-semibold text-slate-900">
                                {lang === 'ar' ? att.areaAr : att.areaEn}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 font-mono">
                              {d.weekday} · {d.date} · {att.punchTimeLabel}
                            </div>
                          </div>

                          <a
                            href={`https://maps.google.com/?q=${att.latitude},${att.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 rounded-lg"
                          >
                            <span>{t.openGoogleMaps}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & View Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {subView === 'table' ? t.employeesTitle : t.dailyLedgerTitle}
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              {subView === 'table' ? t.employeesSubtitle : t.dailyLedgerSubtitle}
            </p>
          </div>

          {canViewWorkDetails && (
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setSubView('table')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  subView === 'table'
                    ? 'bg-white text-[#0A3D73] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>{t.employeesDirTab}</span>
              </button>
              <button
                type="button"
                onClick={() => setSubView('daily_ledger')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  subView === 'daily_ledger'
                    ? 'bg-white text-[#0A3D73] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>{t.employeesDailyLedgerTab}</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="relative min-w-[260px] flex-1 max-w-xl">
            <Search className="w-4 h-4 text-slate-400 absolute top-3 start-3.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setInspectedEmpId(null);
              }}
              placeholder={t.searchEmployeesPlaceholder}
              className="w-full ps-10 pe-9 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
            />
            {(search || inspectedEmpId) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setInspectedEmpId(null);
                }}
                aria-label={t.clearSearchBtn}
                className="absolute top-2.5 end-2.5 p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {canViewWorkDetails && (
            subView === 'table' ? (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    filter === 'all' ? 'bg-white text-[#0A3D73] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.filterAll}
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('overtime')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    filter === 'overtime'
                      ? 'bg-white text-[#0A3D73] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.filterWithOvertime}
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('checked_in')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    filter === 'checked_in'
                      ? 'bg-white text-[#0A3D73] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.filterCheckedIn}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                  {t.dailyLedgerFilterDate}:
                </label>
                <select
                  value={ledgerDateFilter}
                  onChange={(e) => setLedgerDateFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">{t.dailyLedgerAllDates}</option>
                  {dailyLedgerDays.map((day) => {
                    const formatted = formatDayAndDate(day.date, lang);
                    return (
                      <option key={day.date} value={day.date}>
                        {formatted.weekday} · {formatted.date}
                      </option>
                    );
                  })}
                </select>
              </div>
            )
          )}
        </div>

        {/* Quick Search Match Selector when typing employee name or number */}
        {canViewWorkDetails && search.trim().length > 0 && filteredEmployees.length > 1 && (
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="text-xs font-semibold text-slate-600">{t.searchMatchesLabel}</div>
            <div className="flex flex-wrap gap-2">
              {filteredEmployees.slice(0, 12).map((emp) => (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => setInspectedEmpId(emp.id)}
                  className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
                    activeSearchedEmployee?.id === emp.id
                      ? 'bg-[#0A3D73] text-white border-[#0A3D73] font-semibold'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-sky-50 hover:border-[#0A3D73]/40'
                  }`}
                >
                  <span className="font-mono font-bold me-1.5">{emp.employeeNumber}</span>
                  <span>{emp.name}</span>
                  <span className="text-[11px] opacity-80 ms-1.5">
                    · {getDepartmentLabel(emp.department, lang)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inline Searched Employee Full Work, Overtime & Days Details Panel (Admin & Management ONLY) */}
      {canViewWorkDetails && activeSearchedEmployee && (
        <section className="bg-white border-2 border-[#0A3D73]/30 rounded-xl overflow-hidden">
          <div className="px-5 py-4 bg-sky-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#0A3D73]">{t.searchSummaryTitle}</div>
              <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                <span className="font-mono text-[#0A3D73] me-2">{activeSearchedEmployee.employeeNumber}</span>
                {activeSearchedEmployee.name}
              </h3>
              <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-2">
                <span>{getDepartmentLabel(activeSearchedEmployee.department, lang)}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>{activeSearchedEmployee.jobTitle || '—'}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono" dir="ltr">{activeSearchedEmployee.phone || '—'}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  {t.empBaseHoursLabel}:{' '}
                  <strong className="font-mono text-slate-900">
                    {activeSearchedEmployee.baseDailyHours} {t.hoursUnit}
                  </strong>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSearch('');
                setInspectedEmpId(null);
              }}
              className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t.clearSearchBtn}</span>
            </button>
          </div>

          <div className="p-5 space-y-5">
            {/* Key Shift & Overtime Stats — Clickable to Open Searchable Second Page */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => openSecondPage(activeSearchedEmployee.id, 'overtime')}
                className="p-3.5 text-start bg-slate-50 hover:bg-sky-50/70 border border-slate-200 hover:border-[#0A3D73] rounded-lg transition-colors group"
              >
                <div className="text-xs text-slate-500 flex items-center justify-between gap-1">
                  <span>{t.colTotalOvertime}</span>
                  {lang === 'ar' ? (
                    <ChevronLeft className="w-3.5 h-3.5 text-[#0A3D73] opacity-70 group-hover:opacity-100" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#0A3D73] opacity-70 group-hover:opacity-100" />
                  )}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#0A3D73] mt-1">
                  +{(overtimeByEmp.get(activeSearchedEmployee.id)?.totalHours || 0).toFixed(1)}{' '}
                  <span className="text-xs font-normal text-slate-500">{t.hoursUnit}</span>
                </div>
              </button>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-xs text-slate-500">{t.dutyHoursSummaryLabel}</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {(overtimeByEmp.get(activeSearchedEmployee.id)?.totalRegularHours || 0).toFixed(1)}{' '}
                  <span className="text-xs font-normal text-slate-500">{t.hoursUnit}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openSecondPage(activeSearchedEmployee.id, 'attendance')}
                className="p-3.5 text-start bg-slate-50 hover:bg-sky-50/70 border border-slate-200 hover:border-[#0A3D73] rounded-lg transition-colors group"
              >
                <div className="text-xs text-slate-500 flex items-center justify-between gap-1">
                  <span>
                    {t.overtimeDaysCountLabel} · {t.attendanceDaysCountLabel}
                  </span>
                  {lang === 'ar' ? (
                    <ChevronLeft className="w-3.5 h-3.5 text-[#0A3D73] opacity-70 group-hover:opacity-100" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#0A3D73] opacity-70 group-hover:opacity-100" />
                  )}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {overtimeByEmp.get(activeSearchedEmployee.id)?.distinctDays || 0}
                  <span className="text-slate-400 mx-1.5">/</span>
                  {
                    new Set(
                      (attendanceByEmp.get(activeSearchedEmployee.id) || []).map((a) => a.punchDate)
                    ).size
                  }
                </div>
              </button>
              <button
                type="button"
                onClick={() => openSecondPage(activeSearchedEmployee.id, 'projects')}
                className="p-3.5 text-start bg-slate-50 hover:bg-sky-50/70 border border-slate-200 hover:border-[#0A3D73] rounded-lg transition-colors group"
              >
                <div className="text-xs text-slate-500 flex items-center justify-between gap-1">
                  <span>{t.colProjectsCount}</span>
                  {lang === 'ar' ? (
                    <ChevronLeft className="w-3.5 h-3.5 text-[#0A3D73] opacity-70 group-hover:opacity-100" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#0A3D73] opacity-70 group-hover:opacity-100" />
                  )}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {(projectsByEmp.get(activeSearchedEmployee.id) || []).length}
                </div>
              </button>
            </div>

            {!readOnly && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('overtime', activeSearchedEmployee.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A3D73] text-white rounded-lg hover:bg-[#08315d]"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{t.quickAddOvertime}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('projects', activeSearchedEmployee.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>{t.quickAddProject}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance', activeSearchedEmployee.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{t.quickPunchGps}</span>
                </button>
              </div>
            )}

            {/* Day-by-Day Shift, Overtime & GPS Attendance Breakdown */}
            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2.5">
                {t.employeeDaysBreakdownTitle}
              </h4>
              {searchedEmpDailyBuckets.length === 0 ? (
                <p className="text-xs text-slate-500">{t.noEmployeeActivityYet}</p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                  {searchedEmpDailyBuckets.map((day) => {
                    const d = formatDayAndDate(day.date, lang);
                    return (
                      <div key={day.date} className="p-3.5 bg-white space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-900">
                            {d.weekday} · <span className="font-mono">{d.date}</span>
                          </span>
                          <div className="flex items-center gap-3 font-mono tabular-nums">
                            {day.totalReg > 0 && (
                              <span className="text-slate-600">
                                {t.colRegularHours}: {day.totalReg} {t.hoursUnit}
                              </span>
                            )}
                            {day.totalOt > 0 && (
                              <span className="font-bold text-[#0A3D73]">
                                {t.colOvertimeHours}: +{day.totalOt} {t.hoursUnit}
                              </span>
                            )}
                          </div>
                        </div>

                        {day.overtime.map((ot) => (
                          <div
                            key={ot.id}
                            className="text-xs text-slate-700 flex items-center justify-between gap-2 ps-2 border-s-2 border-[#0A3D73]/40"
                          >
                            <span>
                              {getShiftLabel(ot.shiftType, lang)}
                              {ot.notes ? ` · ${ot.notes}` : ''}
                            </span>
                            <span className="font-mono font-semibold text-[#0A3D73]">
                              +{ot.overtimeHours} {t.hoursUnit}
                            </span>
                          </div>
                        ))}

                        {day.attendance.map((att) => (
                          <div
                            key={att.id}
                            className="text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2 ps-2 border-s-2 border-emerald-500/50"
                          >
                            <span className="flex items-center gap-1.5">
                              {att.punchType === 'check_in' ? (
                                <span className="text-emerald-700 font-semibold">{t.punchCheckIn}</span>
                              ) : (
                                <span className="text-amber-700 font-semibold">{t.punchCheckOut}</span>
                              )}
                              <span className="font-mono text-slate-500">{att.punchTimeLabel}</span>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span>{lang === 'ar' ? att.areaAr : att.areaEn}</span>
                            </span>
                            <a
                              href={`https://maps.google.com/?q=${att.latitude},${att.longitude}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-[#0A3D73] hover:underline"
                            >
                              <span>GPS</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Subview 1: Employees Table */}
      {!canViewWorkDetails || subView === 'table' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t.colEmpNumber}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t.colEmpName}</th>
                  {showDepartmentColumn && (
                    <th className="py-3 px-4 text-start whitespace-nowrap">{t.colDepartment}</th>
                  )}
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t.colJobTitle}</th>
                  <th className="py-3 px-4 text-start whitespace-nowrap">{t.colPhone}</th>
                  {canViewWorkDetails && (
                    <>
                      <th className="py-3 px-4 text-end whitespace-nowrap">{t.colTotalOvertime}</th>
                      <th className="py-3 px-4 text-start whitespace-nowrap">{t.lastOvertimeDayLabel}</th>
                    </>
                  )}
                  <th className="py-3 px-4 text-end whitespace-nowrap">{t.colProjectsCount}</th>
                  {canViewWorkDetails && (
                    <th className="py-3 px-4 text-start whitespace-nowrap">{t.colLastGps}</th>
                  )}
                  <th className="py-3 px-4 text-end whitespace-nowrap">{t.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredEmployees.map((emp) => {
                  const otInfo = overtimeByEmp.get(emp.id);
                  const latestOt = otInfo?.latest;
                  const latestOtDay = latestOt ? formatDayAndDate(latestOt.workDate, lang) : null;
                  const empProjects = projectsByEmp.get(emp.id) || [];
                  const lastPunch = attendanceByEmp.get(emp.id)?.[0];
                  const lastPunchDay = lastPunch ? formatDayAndDate(lastPunch.punchDate, lang) : null;

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0A3D73] whitespace-nowrap">
                        {emp.employeeNumber}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {emp.name}
                      </td>
                      {showDepartmentColumn && (
                        <td className="py-3 px-4 text-slate-700 font-medium whitespace-nowrap">
                          {getDepartmentLabel(emp.department, lang)}
                        </td>
                      )}
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {emp.jobTitle || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap" dir="ltr">
                        {emp.phone || '—'}
                      </td>
                      {canViewWorkDetails && (
                        <>
                          <td className="py-3 px-4 text-end font-mono tabular-nums whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openSecondPage(emp.id, 'overtime')}
                              title={t.clickToOpenDetailsHint}
                              className="inline-flex items-center gap-1 font-semibold text-[#0A3D73] hover:underline px-2 py-1 rounded hover:bg-sky-50"
                            >
                              <span>
                                {(otInfo?.totalHours || 0).toFixed(1)} {t.hoursUnit}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {latestOt && latestOtDay ? (
                              <button
                                type="button"
                                onClick={() => openSecondPage(emp.id, 'overtime')}
                                className="text-start text-xs hover:underline"
                              >
                                <div className="font-semibold text-slate-900">
                                  {latestOtDay.weekday} · <span className="font-mono">{latestOtDay.date}</span>
                                </div>
                                <div className="font-mono text-[#0A3D73]">
                                  +{latestOt.overtimeHours} {t.hoursUnit}
                                </div>
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </>
                      )}
                      <td className="py-3 px-4 text-end font-mono tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openSecondPage(emp.id, 'projects')}
                          title={t.clickToOpenDetailsHint}
                          className="inline-flex items-center gap-1 font-semibold text-[#0A3D73] hover:underline px-2.5 py-1 rounded bg-sky-50/70 hover:bg-sky-100"
                        >
                          <span>{empProjects.length}</span>
                        </button>
                      </td>
                      {canViewWorkDetails && (
                        <td className="py-3 px-4 whitespace-nowrap">
                          {lastPunch && lastPunchDay ? (
                            <button
                              type="button"
                              onClick={() => openSecondPage(emp.id, 'attendance')}
                              title={t.clickToOpenDetailsHint}
                              className="text-start text-xs space-y-0.5 hover:bg-sky-50 px-2 py-1 rounded transition-colors"
                            >
                              <div className="flex items-center gap-1.5">
                                {lastPunch.punchType === 'check_in' ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                    <LogIn className="w-3.5 h-3.5" />
                                    <span>{t.punchCheckIn}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                                    <LogOut className="w-3.5 h-3.5" />
                                    <span>{t.punchCheckOut}</span>
                                  </span>
                                )}
                                <span aria-hidden="true" className="text-slate-400">·</span>
                                <span className="text-slate-700">
                                  {lang === 'ar' ? lastPunch.areaAr : lastPunch.areaEn}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {lastPunchDay.weekday} · <span className="font-mono">{lastPunchDay.date}</span> ·{' '}
                                <span className="font-mono">{lastPunch.punchTimeLabel}</span>
                              </div>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openSecondPage(emp.id, 'attendance')}
                              className="text-xs text-slate-400 hover:text-[#0A3D73]"
                            >
                              {t.noAttendanceYet}
                            </button>
                          )}
                        </td>
                      )}
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        {confirmDeleteId === emp.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={deletingId === emp.id}
                              onClick={() => handleDeleteEmployee(emp.id)}
                              className="px-2.5 py-1 text-xs font-semibold bg-red-600 text-white rounded-md hover:bg-red-700"
                            >
                              {t.confirmBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200"
                            >
                              {t.cancelBtn}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedEmployee(emp)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 rounded-md transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{t.viewFullProfile}</span>
                            </button>
                            {canEditRecords && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditEmployee(emp)}
                                  aria-label={t.editRecordBtn}
                                  className="p-1.5 text-slate-400 hover:text-[#0A3D73] rounded-md transition-colors"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(emp.id)}
                                  aria-label={t.deleteEmployee}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Subview 2: Day-by-Day Ledger (كل يوم لحاله) */
        <div className="space-y-5">
          {visibleLedgerDays.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm font-semibold text-slate-900 mb-1">{t.emptyOvertimeTitle}</p>
              <p className="text-xs text-slate-500">{t.emptyAttendanceTitle}</p>
            </div>
          ) : (
            visibleLedgerDays.map((day) => {
              const formatted = formatDayAndDate(day.date, lang);
              return (
                <section
                  key={day.date}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  {/* Day Header */}
                  <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <CalendarDays className="w-5 h-5 text-[#0A3D73] shrink-0" />
                      <h3 className="text-base font-bold text-slate-900">
                        {formatted.weekday} — <span className="font-mono">{formatted.date}</span>
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span className="font-semibold text-[#0A3D73] font-mono tabular-nums">
                        {t.dailyOvertimeCountLabel}: +{day.totalOvertimeHours.toFixed(1)} {t.hoursUnit}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-semibold text-slate-700 font-mono tabular-nums">
                        {t.dailyPunchesCountLabel}: {day.attendance.length}
                      </span>
                    </div>
                  </div>

                  {/* Two Separate Sections for that Day: Overtime Hours & GPS Punches */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:rtl:divide-x-reverse divide-slate-200">
                    {/* Day Overtime List */}
                    <div className="p-4">
                      <h4 className="text-xs font-bold text-slate-600 mb-3 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#0A3D73]" />
                        <span>{t.empOvertimeHistory}</span>
                      </h4>
                      {day.overtime.length === 0 ? (
                        <p className="text-xs text-slate-400 py-2">{t.noDailyOvertime}</p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {day.overtime.map((ot) => (
                            <div key={ot.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">
                                  <span className="font-mono text-slate-500 me-1.5">{ot.employeeNumber}</span>
                                  {ot.employeeName}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {getShiftLabel(ot.shiftType, lang)}
                                  {ot.notes ? ` · ${ot.notes}` : ''}
                                </div>
                              </div>
                              <div className="text-end shrink-0">
                                <div className="font-mono tabular-nums font-bold text-[#0A3D73]">
                                  +{ot.overtimeHours} {t.hoursUnit}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500">
                                  {t.colRegularHours}: {ot.regularHours}h
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Day GPS Fingerprint Punches */}
                    <div className="p-4">
                      <h4 className="text-xs font-bold text-slate-600 mb-3 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#0A3D73]" />
                        <span>{t.empAttendanceHistory}</span>
                      </h4>
                      {day.attendance.length === 0 ? (
                        <p className="text-xs text-slate-400 py-2">{t.noDailyPunches}</p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {day.attendance.map((att) => (
                            <div key={att.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">
                                  <span className="font-mono text-slate-500 me-1.5">{att.employeeNumber}</span>
                                  {att.employeeName}
                                </div>
                                <div className="text-[11px] text-slate-600 mt-0.5">
                                  {lang === 'ar' ? att.areaAr : att.areaEn}
                                </div>
                              </div>
                              <div className="text-end shrink-0">
                                {att.punchType === 'check_in' ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                    <LogIn className="w-3 h-3" />
                                    <span>{t.punchCheckIn}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                    <LogOut className="w-3 h-3" />
                                    <span>{t.punchCheckOut}</span>
                                  </span>
                                )}
                                <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                                  {att.punchTimeLabel}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

      {/* Complete Employee Profile Drawer / Modal (Day-by-Day inside Profile too!) */}
      {selectedEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-mono text-[#0A3D73] font-semibold">
                  {selectedEmployee.employeeNumber} · {getDepartmentLabel(selectedEmployee.department, lang)}
                </div>
                <h3 className="text-xl font-bold text-slate-900 mt-0.5">{selectedEmployee.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmployee(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="p-6 overflow-y-auto space-y-6">
              {/* Saved Core Info + Quick Actions */}
              <div className={`grid grid-cols-2 ${canViewWorkDetails ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-4 pb-5 border-b border-slate-200`}>
                <div>
                  <div className="text-xs text-slate-500">{t.colJobTitle}</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {selectedEmployee.jobTitle || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">{t.colPhone}</div>
                  <div className="text-sm font-mono text-slate-900 mt-0.5" dir="ltr">
                    {selectedEmployee.phone || '—'}
                  </div>
                </div>
                {canViewWorkDetails && (
                  <>
                    <div>
                      <div className="text-xs text-slate-500">{t.empBaseHoursLabel}</div>
                      <div className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                        {selectedEmployee.baseDailyHours} {t.hoursUnit}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">{t.colTotalOvertime}</div>
                      <div className="text-sm font-mono tabular-nums font-bold text-[#0A3D73] mt-0.5">
                        {(overtimeByEmp.get(selectedEmployee.id)?.totalHours || 0).toFixed(1)} {t.hoursUnit}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Quick Actions to Open Dedicated Searchable Second Pages */}
              <div className="flex flex-wrap gap-2 pb-4 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => openSecondPage(selectedEmployee.id, 'projects')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-[#0A3D73] border border-[#0A3D73]/25 rounded-lg"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>
                    {t.empSubPageProjectsTitle} ({(projectsByEmp.get(selectedEmployee.id) || []).length})
                  </span>
                </button>
                {canViewWorkDetails && (
                  <>
                    <button
                      type="button"
                      onClick={() => openSecondPage(selectedEmployee.id, 'overtime')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-[#0A3D73] border border-[#0A3D73]/25 rounded-lg"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>
                        {t.empSubPageOvertimeTitle} (+
                        {(overtimeByEmp.get(selectedEmployee.id)?.totalHours || 0).toFixed(1)})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openSecondPage(selectedEmployee.id, 'attendance')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-[#0A3D73] border border-[#0A3D73]/25 rounded-lg"
                    >
                      <Fingerprint className="w-3.5 h-3.5" />
                      <span>
                        {t.empSubPageAttendanceTitle} ({(attendanceByEmp.get(selectedEmployee.id) || []).length})
                      </span>
                    </button>
                  </>
                )}
              </div>

              {!readOnly && (
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const empId = selectedEmployee.id;
                      setSelectedEmployee(null);
                      onNavigate('overtime', empId);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-[#0A3D73] text-white rounded-lg hover:bg-[#08315d]"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{t.quickAddOvertime}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const empId = selectedEmployee.id;
                      setSelectedEmployee(null);
                      onNavigate('projects', empId);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>{t.quickAddProject}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const empId = selectedEmployee.id;
                      setSelectedEmployee(null);
                      onNavigate('attendance', empId);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{t.quickPunchGps}</span>
                  </button>
                </div>
              )}

              {/* Day-by-Day Overtime & Attendance Breakdown (Admin & Senior Management ONLY) */}
              {canViewWorkDetails && (
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-3">{t.employeesDailyLedgerTab}</h4>
                {selectedEmpDailyBuckets.length === 0 ? (
                  <p className="text-xs text-slate-500">{t.emptyOvertimeTitle}</p>
                ) : (
                  <div className="space-y-3">
                    {selectedEmpDailyBuckets.map((day) => {
                      const d = formatDayAndDate(day.date, lang);
                      return (
                        <div key={day.date} className="border border-slate-200 rounded-lg overflow-hidden">
                          <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-900">
                              {d.weekday} · <span className="font-mono">{d.date}</span>
                            </span>
                            {day.totalOt > 0 && (
                              <span className="font-mono font-bold text-[#0A3D73]">
                                +{day.totalOt} {t.hoursUnit}
                              </span>
                            )}
                          </div>
                          <div className="p-3 space-y-2 text-xs">
                            {day.overtime.map((ot) => (
                              <div key={ot.id} className="flex items-center justify-between gap-2">
                                <span className="text-slate-700">
                                  {t.empOvertimeHistory}: {getShiftLabel(ot.shiftType, lang)}
                                  {ot.notes ? ` (${ot.notes})` : ''}
                                </span>
                                <span className="font-mono font-semibold text-[#0A3D73]">
                                  +{ot.overtimeHours} {t.hoursUnit}
                                </span>
                              </div>
                            ))}
                            {day.attendance.map((att) => (
                              <div key={att.id} className="flex items-center justify-between gap-2">
                                <span className="text-slate-700">
                                  {att.punchType === 'check_in' ? t.punchCheckIn : t.punchCheckOut} ·{' '}
                                  <span className="font-mono">{att.punchTimeLabel}</span> ·{' '}
                                  {lang === 'ar' ? att.areaAr : att.areaEn}
                                </span>
                                <a
                                  href={`https://maps.google.com/?q=${att.latitude},${att.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-[#0A3D73] hover:underline"
                                >
                                  <span>GPS</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              )}

              {/* Completed Projects History */}
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2.5">{t.empProjectsHistory}</h4>
                {(projectsByEmp.get(selectedEmployee.id)?.length || 0) === 0 ? (
                  <p className="text-xs text-slate-500">{t.emptyProjectsTitle}</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3 text-start">{t.colContractNumber}</th>
                          <th className="py-2 px-3 text-start">{t.colContractName}</th>
                          <th className="py-2 px-3 text-start">{t.colArea}</th>
                          <th className="py-2 px-3 text-start">{t.colCompletionDate}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {projectsByEmp.get(selectedEmployee.id)?.map((proj) => (
                          <tr key={proj.id}>
                            <td className="py-2 px-3 font-mono font-semibold text-[#0A3D73]">
                              {proj.contractNumber}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-900">{proj.contractName}</td>
                            <td className="py-2 px-3 text-slate-600">{proj.locationArea || '—'}</td>
                            <td className="py-2 px-3 font-mono tabular-nums">{proj.completionDate}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedEmployee(null)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin & Senior Manager Edit Employee Modal */}
      {canEditRecords && editingEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEmployeeEdit}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{t.editEmployeeTitle}</h3>
              <button
                type="button"
                onClick={() => setEditingEmployee(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.empNumberLabel}</label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={editEmpNumber}
                    onChange={(e) => setEditEmpNumber(e.target.value)}
                    maxLength={SCHEMA_LIMITS.employeeNumberMax}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.empBaseHoursLabel}</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    step="any"
                    required
                    value={editEmpBaseHours}
                    onChange={(e) => setEditEmpBaseHours(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.empNameLabel}</label>
                <input
                  type="text"
                  required
                  value={editEmpName}
                  onChange={(e) => setEditEmpName(e.target.value)}
                  maxLength={SCHEMA_LIMITS.employeeNameMax}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.empPhoneLabel}</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editEmpPhone}
                    onChange={(e) => setEditEmpPhone(e.target.value)}
                    maxLength={SCHEMA_LIMITS.phoneMax}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.departmentFieldLabel}</label>
                  <select
                    value={editEmpDepartment}
                    onChange={(e) => setEditEmpDepartment(e.target.value as DepartmentId)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                      <option key={deptId} value={deptId}>
                        {getDepartmentLabel(deptId, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.empJobTitleLabel}</label>
                <input
                  type="text"
                  value={editEmpJobTitle}
                  onChange={(e) => setEditEmpJobTitle(e.target.value)}
                  maxLength={SCHEMA_LIMITS.jobTitleMax}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEmployee(null)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg"
              >
                {t.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={savingEmpEdit}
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
