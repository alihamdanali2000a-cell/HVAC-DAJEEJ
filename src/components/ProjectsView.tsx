import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  FileText,
  FolderKanban,
  Link2,
  Loader2,
  MapPin,
  Pencil,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, deleteStorageAttachment, handleFirestoreError, OperationType } from '../firebase';
import { formatDayAndDate, getDepartmentLabel, translations } from '../i18n';
import { KUWAIT_AREAS, resolveKuwaitAreaFromGps } from '../kuwaitGps';
import { sendActivityAlert } from '../notificationPrefs';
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
  ProjectAttachment,
  ProjectCatalogItem,
  ProjectStatus,
  ProjectTechnician,
  SCHEMA_LIMITS,
  UserProfile,
} from '../types';
import {
  buildDepartmentBreakdown,
  exportProjectsReport,
  getCurrentMonthKey,
  getCurrentYearKey,
  getTodayDateStr,
  matchesPeriodFilter,
} from '../utils/reportingAndExport';
import { PeriodLedgerPanel } from './PeriodLedgerPanel';
import { ProjectAttachmentsList, ProjectAttachmentsUploader } from './ProjectAttachments';
import { ProjectRegistryPanel } from './ProjectRegistryPanel';

interface ProjectsViewProps {
  lang: Language;
  profile: UserProfile;
  canEditRecords?: boolean;
  readOnly?: boolean;
  employees: Employee[];
  projects: CompletedProject[];
  projectCatalog?: ProjectCatalogItem[];
  overtimeLogs?: OvertimeLog[];
  attendanceLogs?: AttendanceLog[];
  monthlyArchives?: MonthlyArchive[];
  onSaveMonthArchive?: (monthKey: string, resetOvertime: boolean) => Promise<void>;
  preselectedEmployeeId?: string;
  onNavigate: (tab: ActiveTab) => void;
}

interface DetectedProjectGps {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  source: LocationSource;
  areaLabel: string;
}

function getCurrentTimeHHmm(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  lang,
  profile,
  canEditRecords = false,
  readOnly = false,
  employees,
  projects,
  projectCatalog = [],
  overtimeLogs = [],
  attendanceLogs = [],
  monthlyArchives = [],
  onSaveMonthArchive,
  preselectedEmployeeId,
  onNavigate,
}) => {
  const t = translations[lang];
  const todayStr = getTodayDateStr();

  const [activeSection, setActiveSection] = useState<'registry' | 'visits'>(
    canEditRecords ? 'registry' : 'visits'
  );
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>(
    preselectedEmployeeId ? [preselectedEmployeeId] : []
  );
  const [techSearch, setTechSearch] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [linkedMasterProject, setLinkedMasterProject] = useState<{
    id?: string;
    contractName: string;
    contractNumber: string;
  } | null>(null);
  const [contractName, setContractName] = useState('');
  const [contractNumber, setContractNumber] = useState('');
  const [durationLabel, setDurationLabel] = useState('');
  const [locationArea, setLocationArea] = useState('');
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>('completed');
  const [completionDate, setCompletionDate] = useState(todayStr);
  const [visitTimeLabel, setVisitTimeLabel] = useState(getCurrentTimeHHmm);
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<ProjectAttachment[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<NotificationTarget>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [selectedDay, setSelectedDay] = useState(todayStr);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState(getCurrentYearKey());
  const [savingArchive, setSavingArchive] = useState(false);
  const [archiveFeedback, setArchiveFeedback] = useState('');
  const [detailProject, setDetailProject] = useState<CompletedProject | null>(null);

  // GPS state for new project
  const [capturingGps, setCapturingGps] = useState(false);
  const [detectedGps, setDetectedGps] = useState<DetectedProjectGps | null>(null);
  const [gpsError, setGpsError] = useState('');
  const [manualAreaId, setManualAreaId] = useState(KUWAIT_AREAS[0].id);

  // Admin & Senior Manager Edit Modal state
  const [editingProject, setEditingProject] = useState<CompletedProject | null>(null);
  const [editEmpIds, setEditEmpIds] = useState<string[]>([]);
  const [editContractName, setEditContractName] = useState('');
  const [editContractNumber, setEditContractNumber] = useState('');
  const [editDurationLabel, setEditDurationLabel] = useState('');
  const [editLocationArea, setEditLocationArea] = useState('');
  const [editProjectStatus, setEditProjectStatus] = useState<ProjectStatus>('completed');
  const [editCompletionDate, setEditCompletionDate] = useState('');
  const [editVisitTimeLabel, setEditVisitTimeLabel] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editAttachments, setEditAttachments] = useState<ProjectAttachment[]>([]);
  const [editUploadingFiles, setEditUploadingFiles] = useState(false);
  const [editGps, setEditGps] = useState<DetectedProjectGps | null>(null);
  const [editCapturingGps, setEditCapturingGps] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [markingReadyId, setMarkingReadyId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (preselectedEmployeeId) {
      setSelectedEmpIds((prev) =>
        prev.includes(preselectedEmployeeId) ? prev : [...prev, preselectedEmployeeId]
      );
      setActiveSection('visits');
    }
  }, [preselectedEmployeeId]);

  // Smart matching catalog entries for employees & admins
  const matchingCatalogItems = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return projectCatalog.slice(0, 6);
    return projectCatalog
      .filter(
        (item) =>
          item.contractName.toLowerCase().includes(q) ||
          item.contractNumber.toLowerCase().includes(q) ||
          (item.locationArea || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [projectCatalog, catalogSearch]);

  const filteredTechnicianOptions = useMemo(() => {
    const q = techSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (emp) =>
        emp.name.toLowerCase().includes(q) ||
        emp.employeeNumber.toLowerCase().includes(q) ||
        (emp.jobTitle || '').toLowerCase().includes(q)
    );
  }, [employees, techSearch]);

  const handleSelectCatalogProject = (item: {
    id?: string;
    contractName: string;
    contractNumber: string;
    locationArea?: string;
  }) => {
    setLinkedMasterProject({
      id: item.id,
      contractName: item.contractName,
      contractNumber: item.contractNumber,
    });
    setContractName(item.contractName);
    setContractNumber(item.contractNumber);
    if (item.locationArea) setLocationArea(item.locationArea);
    setCatalogSearch('');
    setActiveSection('visits');
    setVisitTimeLabel(getCurrentTimeHHmm());
  };

  const toggleTechnician = (empId: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const toggleEditTechnician = (empId: string) => {
    setEditEmpIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const getProjectTechnicians = (proj: CompletedProject): ProjectTechnician[] => {
    if (Array.isArray(proj.technicians) && proj.technicians.length > 0) {
      return proj.technicians;
    }
    return [
      {
        employeeId: proj.employeeId,
        employeeNumber: proj.employeeNumber,
        employeeName: proj.employeeName,
      },
    ];
  };

  const handleCaptureGps = () => {
    setGpsError('');
    if (!('geolocation' in navigator)) {
      setGpsError(t.gpsUnavailableError);
      return;
    }
    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Math.round(pos.coords.accuracy || 15);
        const area = await resolveKuwaitAreaFromGps(lat, lng);
        const areaLabel = (lang === 'ar' ? area.areaAr : area.areaEn).slice(0, SCHEMA_LIMITS.locationAreaMax);
        setDetectedGps({
          latitude: lat,
          longitude: lng,
          accuracyMeters: Math.min(50000, Math.max(0, acc)),
          source: 'gps',
          areaLabel,
        });
        setLocationArea(areaLabel);
        setCapturingGps(false);
      },
      () => {
        setGpsError(t.gpsUnavailableError);
        setCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSelectManualArea = (areaId: string) => {
    setManualAreaId(areaId);
    const area = KUWAIT_AREAS.find((a) => a.id === areaId);
    if (area) {
      const areaLabel = (lang === 'ar' ? area.ar : area.en).slice(0, SCHEMA_LIMITS.locationAreaMax);
      setDetectedGps({
        latitude: area.lat,
        longitude: area.lng,
        accuracyMeters: 0,
        source: 'manual',
        areaLabel,
      });
      setLocationArea(areaLabel);
    }
  };

  const handleCaptureEditGps = () => {
    if (!('geolocation' in navigator)) return;
    setEditCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Math.round(pos.coords.accuracy || 15);
        const area = await resolveKuwaitAreaFromGps(lat, lng);
        const areaLabel = (lang === 'ar' ? area.areaAr : area.areaEn).slice(0, SCHEMA_LIMITS.locationAreaMax);
        setEditGps({
          latitude: lat,
          longitude: lng,
          accuracyMeters: Math.min(50000, Math.max(0, acc)),
          source: 'gps',
          areaLabel,
        });
        setEditLocationArea(areaLabel);
        setEditCapturingGps(false);
      },
      () => {
        setEditCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const openEditModal = (proj: CompletedProject) => {
    const techs = getProjectTechnicians(proj);
    setEditingProject(proj);
    setEditEmpIds(techs.map((item) => item.employeeId));
    setEditContractName(proj.contractName);
    setEditContractNumber(proj.contractNumber);
    setEditDurationLabel(proj.durationLabel || '');
    setEditLocationArea(proj.locationArea || '');
    setEditProjectStatus(proj.projectStatus === 'in_progress' ? 'in_progress' : 'completed');
    setEditCompletionDate(proj.completionDate);
    setEditVisitTimeLabel(proj.visitTimeLabel || '');
    setEditNotes(proj.notes || '');
    setEditAttachments(Array.isArray(proj.attachments) ? proj.attachments : []);
    if (typeof proj.latitude === 'number' && typeof proj.longitude === 'number') {
      setEditGps({
        latitude: proj.latitude,
        longitude: proj.longitude,
        accuracyMeters: proj.accuracyMeters ?? 15,
        source: proj.locationSource || 'gps',
        areaLabel: proj.locationArea || '',
      });
    } else {
      setEditGps(null);
    }
  };

  const handleSaveProjectEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject || !canEditRecords) return;

    const selectedEmps = employees.filter((item) => editEmpIds.includes(item.id));
    if (selectedEmps.length === 0) return;

    const cleanName = editContractName.trim();
    const cleanNum = editContractNumber.trim();
    const cleanDuration = editDurationLabel.trim();
    if (cleanName.length < SCHEMA_LIMITS.contractNameMin || !cleanNum || !cleanDuration) return;

    const primaryEmp = selectedEmps[0];
    const technicians: ProjectTechnician[] = selectedEmps.slice(0, 50).map((emp) => ({
      employeeId: emp.id,
      employeeNumber: emp.employeeNumber.slice(0, SCHEMA_LIMITS.employeeNumberMax),
      employeeName: emp.name.slice(0, SCHEMA_LIMITS.employeeNameMax),
    }));

    const payload: Record<string, unknown> = {
      employeeId: primaryEmp.id,
      employeeNumber: primaryEmp.employeeNumber.slice(0, SCHEMA_LIMITS.employeeNumberMax),
      employeeName: primaryEmp.name.slice(0, SCHEMA_LIMITS.employeeNameMax),
      technicians,
      durationLabel: cleanDuration.slice(0, 80),
      contractName: cleanName.slice(0, SCHEMA_LIMITS.contractNameMax),
      contractNumber: cleanNum.slice(0, SCHEMA_LIMITS.contractNumberMax),
      department: primaryEmp.department,
      locationArea: editLocationArea.trim().slice(0, SCHEMA_LIMITS.locationAreaMax),
      projectStatus: editProjectStatus,
      completionDate: editCompletionDate,
      visitTimeLabel: (editVisitTimeLabel || '').trim().slice(0, 30),
      notes: editNotes.trim().slice(0, SCHEMA_LIMITS.notesMax),
      attachments: editAttachments.slice(0, SCHEMA_LIMITS.maxProjectAttachments),
    };

    if (editGps) {
      payload.latitude = editGps.latitude;
      payload.longitude = editGps.longitude;
      payload.accuracyMeters = editGps.accuracyMeters;
      payload.locationSource = editGps.source;
    }

    const oldPaths = (editingProject.attachments || []).map((a) => a.storagePath);
    const keptPaths = new Set(editAttachments.map((a) => a.storagePath));
    const removedPaths = oldPaths.filter((p) => !keptPaths.has(p));

    setSavingEdit(true);
    try {
      await updateDoc(doc(db, 'completedProjects', editingProject.id), payload);
      await Promise.allSettled(removedPaths.map((p) => deleteStorageAttachment(p)));
      if (detailProject?.id === editingProject.id) {
        setDetailProject({
          ...detailProject,
          ...payload,
          attachments: editAttachments.slice(0, SCHEMA_LIMITS.maxProjectAttachments),
        } as CompletedProject);
      }
      setEditingProject(null);
      setSuccessMsg(t.recordUpdatedSuccess);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `completedProjects/${editingProject.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const employeeById = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of employees) {
      map.set(emp.id, emp);
    }
    return map;
  }, [employees]);

  const formatCreatedAt = (createdAt: CompletedProject['createdAt']): string => {
    if (!createdAt || typeof createdAt !== 'object' || !('toDate' in createdAt)) return '';
    try {
      const dt = (createdAt as { toDate: () => Date }).toDate();
      return dt.toLocaleString(lang === 'ar' ? 'ar-KW' : lang === 'hi' ? 'hi-IN' : 'en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const availableYears = useMemo(() => {
    const set = new Set<string>([getCurrentYearKey()]);
    for (const p of projects) {
      if (p.completionDate?.length >= 4) set.add(p.completionDate.slice(0, 4));
    }
    for (const m of monthlyArchives) {
      if (m.yearKey) set.add(m.yearKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [projects, monthlyArchives]);

  const searchAndPeriodProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (!matchesPeriodFilter(p.completionDate, periodMode, selectedDay, selectedMonth, selectedYear)) {
        return false;
      }
      const normalizedStatus: ProjectStatus =
        p.projectStatus === 'in_progress' ? 'in_progress' : 'completed';
      if (statusFilter !== 'all' && normalizedStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;

      const techs = getProjectTechnicians(p);
      const matchesTech = techs.some(
        (tech) =>
          tech.employeeName.toLowerCase().includes(q) ||
          tech.employeeNumber.toLowerCase().includes(q)
      );
      const deptLabel = getDepartmentLabel(p.department, lang).toLowerCase();
      const { weekday } = formatDayAndDate(p.completionDate, lang);
      return (
        p.contractName.toLowerCase().includes(q) ||
        p.contractNumber.toLowerCase().includes(q) ||
        p.locationArea.toLowerCase().includes(q) ||
        p.completionDate.toLowerCase().includes(q) ||
        weekday.toLowerCase().includes(q) ||
        deptLabel.includes(q) ||
        (p.notes || '').toLowerCase().includes(q) ||
        (p.durationLabel || '').toLowerCase().includes(q) ||
        matchesTech
      );
    });
  }, [projects, search, statusFilter, periodMode, selectedDay, selectedMonth, selectedYear, lang]);

  const filteredBreakdown = useMemo(
    () =>
      buildDepartmentBreakdown({
        lang,
        overtimeLogs: [],
        projects: searchAndPeriodProjects,
        attendanceLogs: [],
      }),
    [lang, searchAndPeriodProjects]
  );

  const filteredProjects = useMemo(() => {
    return searchAndPeriodProjects.filter((p) => {
      if (canEditRecords && deptFilter !== 'all' && p.department !== deptFilter) {
        return false;
      }
      return true;
    });
  }, [searchAndPeriodProjects, deptFilter, canEditRecords]);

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
    exportProjectsReport({
      format,
      lang,
      projects: filteredProjects,
      breakdown: canEditRecords
        ? deptFilter === 'all'
          ? filteredBreakdown
          : filteredBreakdown.filter((b) => b.department === deptFilter)
        : filteredBreakdown.filter((b) => b.department === profile.department),
      archives: canEditRecords ? monthlyArchives.filter((a) => a.yearKey === selectedYear) : [],
      periodLabel,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg('');
    setErrorMsg('');

    const selectedEmps = employees.filter((item) => selectedEmpIds.includes(item.id));
    if (selectedEmps.length === 0) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى اختيار فني واحد على الأقل من المشاركين في المشروع.'
          : 'Please select at least one technician who worked on the project.'
      );
      return;
    }

    const cleanContractName = contractName.trim();
    const cleanContractNumber = contractNumber.trim();
    const cleanDuration = durationLabel.trim();

    if (cleanContractName.length < SCHEMA_LIMITS.contractNameMin) {
      setErrorMsg(lang === 'ar' ? 'يرجى إدخال اسم المشروع / العقد.' : 'Please enter project/contract name.');
      return;
    }
    if (!cleanContractNumber) {
      setErrorMsg(lang === 'ar' ? 'يرجى إدخال رقم العقد.' : 'Please enter contract number.');
      return;
    }
    if (!cleanDuration) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى إدخال الوقت المنجز في المشروع (مثال: 6 ساعات أو 3 أيام).'
          : 'Please enter the time spent on the project.'
      );
      return;
    }

    const primaryEmp = selectedEmps[0];
    const technicians: ProjectTechnician[] = selectedEmps.slice(0, 50).map((emp) => ({
      employeeId: emp.id,
      employeeNumber: emp.employeeNumber.slice(0, SCHEMA_LIMITS.employeeNumberMax),
      employeeName: emp.name.slice(0, SCHEMA_LIMITS.employeeNameMax),
    }));

    // Resolve master project ID from explicit link or exact contract number match in registry
    const resolvedMasterId =
      linkedMasterProject?.id ||
      projectCatalog.find(
        (item) =>
          item.contractNumber.trim().toLowerCase() === cleanContractNumber.toLowerCase()
      )?.id ||
      '';

    const docPayload: Record<string, unknown> = {
      employeeId: primaryEmp.id,
      employeeNumber: primaryEmp.employeeNumber.slice(0, SCHEMA_LIMITS.employeeNumberMax),
      employeeName: primaryEmp.name.slice(0, SCHEMA_LIMITS.employeeNameMax),
      technicians,
      durationLabel: cleanDuration.slice(0, 80),
      contractName: cleanContractName.slice(0, SCHEMA_LIMITS.contractNameMax),
      contractNumber: cleanContractNumber.slice(0, SCHEMA_LIMITS.contractNumberMax),
      department: primaryEmp.department,
      locationArea: locationArea.trim().slice(0, SCHEMA_LIMITS.locationAreaMax),
      projectStatus,
      projectMasterId: resolvedMasterId.slice(0, 128),
      visitTimeLabel: (visitTimeLabel || getCurrentTimeHHmm()).trim().slice(0, 30),
      completionDate,
      notes: notes.trim().slice(0, SCHEMA_LIMITS.notesMax),
      loggedByUid: profile.uid,
      createdAt: serverTimestamp(),
    };

    if (attachments.length > 0) {
      docPayload.attachments = attachments.slice(0, SCHEMA_LIMITS.maxProjectAttachments);
    }

    if (detectedGps) {
      docPayload.latitude = detectedGps.latitude;
      docPayload.longitude = detectedGps.longitude;
      docPayload.accuracyMeters = detectedGps.accuracyMeters;
      docPayload.locationSource = detectedGps.source;
    }

    setSubmitting(true);
    try {
      const ref = await addDoc(collection(db, 'completedProjects'), docPayload);

      const techNames = technicians.map((item) => item.employeeName).join('، ');
      const isReady = projectStatus === 'completed';
      await sendActivityAlert({
        alertType: isReady ? 'project_completed' : 'project_in_progress',
        department: primaryEmp.department,
        titleAr: isReady
          ? `مشروع جاهز ومكتمل: #${cleanContractNumber}`
          : `مشروع قيد العمل (يحتاج وقت): #${cleanContractNumber}`,
        titleEn: isReady
          ? `Project Completed: #${cleanContractNumber}`
          : `Project In Progress (Needs Time): #${cleanContractNumber}`,
        bodyAr: `${cleanContractName} · الفنيون: ${techNames} · الوقت: ${cleanDuration}${
          locationArea.trim() ? ` · الموقع: ${locationArea.trim()}` : ''
        }`,
        bodyEn: `${cleanContractName} · Techs: ${techNames} · Duration: ${cleanDuration}${
          locationArea.trim() ? ` · Area: ${locationArea.trim()}` : ''
        }`,
        actorUid: profile.uid,
        actorName: profile.fullName,
        targetTab: 'projects',
        relatedId: ref.id,
      });

      setSuccessMsg(t.projectSavedSuccess);
      setSelectedEmpIds([]);
      setTechSearch('');
      setCatalogSearch('');
      setLinkedMasterProject(null);
      setContractName('');
      setContractNumber('');
      setDurationLabel('');
      setLocationArea('');
      setProjectStatus('completed');
      setVisitTimeLabel(getCurrentTimeHHmm());
      setDetectedGps(null);
      setGpsError('');
      setNotes('');
      setAttachments([]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'completedProjects');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!canEditRecords) return;
    const target = projects.find((p) => p.id === projectId);
    try {
      await deleteDoc(doc(db, 'completedProjects', projectId));
      if (target?.attachments && target.attachments.length > 0) {
        await Promise.allSettled(
          target.attachments.map((a) => deleteStorageAttachment(a.storagePath))
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `completedProjects/${projectId}`);
    }
  };

  const handleMarkProjectReady = async (proj: CompletedProject) => {
    if (readOnly || proj.projectStatus !== 'in_progress') return;
    setMarkingReadyId(proj.id);
    setSuccessMsg('');
    setErrorMsg('');
    try {
      await updateDoc(doc(db, 'completedProjects', proj.id), {
        projectStatus: 'completed',
      });
      if (detailProject?.id === proj.id) {
        setDetailProject({ ...proj, projectStatus: 'completed' });
      }
      const techs = getProjectTechnicians(proj);
      const techNames = techs.map((item) => item.employeeName).join('، ');
      await sendActivityAlert({
        alertType: 'project_completed',
        department: proj.department,
        titleAr: `اكتمل المشروع وتحوّل إلى جاهز: #${proj.contractNumber}`,
        titleEn: `Project Marked Ready: #${proj.contractNumber}`,
        bodyAr: `${proj.contractName} · الفنيون: ${techNames}${
          proj.locationArea ? ` · الموقع: ${proj.locationArea}` : ''
        }`,
        bodyEn: `${proj.contractName} · Techs: ${techNames}${
          proj.locationArea ? ` · Area: ${proj.locationArea}` : ''
        }`,
        actorUid: profile.uid,
        actorName: profile.fullName,
        targetTab: 'projects',
        relatedId: proj.id,
      });
      setSuccessMsg(t.projectMarkedReadySuccess);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `completedProjects/${proj.id}`);
    } finally {
      setMarkingReadyId(null);
    }
  };

  const showRegistryTab = canEditRecords && activeSection === 'registry';

  return (
    <div className="space-y-6">
      {/* Top 2-Tab Switcher for Admin & Senior Managers */}
      {canEditRecords && (
        <div className="bg-white border border-slate-200 rounded-xl p-1.5 inline-flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveSection('registry')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
              activeSection === 'registry'
                ? 'bg-[#0A3D73] text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FolderKanban className="w-4 h-4" />
            <span>{t.registryTabLabel}</span>
            <span
              className={`font-mono text-xs px-1.5 py-0.5 rounded ${
                activeSection === 'registry'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {projectCatalog.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('visits')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
              activeSection === 'visits'
                ? 'bg-[#0A3D73] text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span>
              {readOnly
                ? lang === 'ar'
                  ? 'السجلات والتقارير وإكسل'
                  : 'Reports, Logs & Excel'
                : t.visitsAndReportsTabLabel}
            </span>
            <span
              className={`font-mono text-xs px-1.5 py-0.5 rounded ${
                activeSection === 'visits'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {projects.length}
            </span>
          </button>
        </div>
      )}

      {showRegistryTab ? (
        <ProjectRegistryPanel
          lang={lang}
          profile={profile}
          canEditRecords={canEditRecords}
          readOnly={readOnly}
          employees={employees}
          projects={projects}
          projectCatalog={projectCatalog}
          onQuickLogVisit={(master) => handleSelectCatalogProject(master)}
          onEditVisit={openEditModal}
          onDeleteVisit={handleDeleteProject}
          onMarkVisitReady={handleMarkProjectReady}
          markingReadyId={markingReadyId}
        />
      ) : employees.length === 0 && !readOnly ? (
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
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Add Completed Project Form */}
      {!readOnly && (
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="border-b border-slate-200 pb-4 mb-5">
            <h2 className="text-lg font-bold text-slate-900">{t.projectsTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">{t.projectsSubtitle}</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Smart Registered Project Search / Picker */}
            <div className="p-3.5 bg-sky-50/70 border border-[#0A3D73]/25 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#0A3D73] flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5" />
                  <span>{t.selectFromCatalogLabel}</span>
                </label>
                {linkedMasterProject && (
                  <button
                    type="button"
                    onClick={() => setLinkedMasterProject(null)}
                    className="text-[11px] font-semibold text-red-700 hover:underline"
                  >
                    {t.unlinkProjectBtn}
                  </button>
                )}
              </div>

              {linkedMasterProject ? (
                <div className="p-2.5 bg-white border border-emerald-300 rounded-lg flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-emerald-700 font-semibold mb-0.5">
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.linkedToProjectBadge}</span>
                    </div>
                    <div className="font-bold text-slate-900 truncate">
                      <span className="font-mono text-[#0A3D73] me-1.5">
                        #{linkedMasterProject.contractNumber}
                      </span>
                      {linkedMasterProject.contractName}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <input
                      type="text"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder={t.selectFromCatalogPlaceholder}
                      className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                    />
                    {catalogSearch && (
                      <button
                        type="button"
                        onClick={() => setCatalogSearch('')}
                        className="p-1 text-slate-400 hover:text-slate-700 absolute end-2 top-1/2 -translate-y-1/2"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {projectCatalog.length > 0 && matchingCatalogItems.length > 0 ? (
                    <div className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                      {matchingCatalogItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectCatalogProject(item)}
                          className="w-full px-3 py-2 text-start hover:bg-sky-50 transition-colors text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-bold text-[#0A3D73] me-1.5">
                              #{item.contractNumber}
                            </span>
                            <span className="font-semibold text-slate-900">{item.contractName}</span>
                          </div>
                          {item.locationArea && (
                            <span className="text-[11px] text-slate-500 shrink-0 truncate max-w-[110px]">
                              {item.locationArea}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  ) : catalogSearch.trim() ? (
                    <p className="text-[11px] text-slate-600">{t.noMatchingCatalogProjects}</p>
                  ) : null}
                  <p className="text-[11px] text-slate-600">{t.manualOrCatalogHint}</p>
                </>
              )}
            </div>

            {/* Multi-Technician Picker (1 or more) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-sm font-medium text-slate-800">
                  {t.selectTechniciansLabel} *
                </label>
                {selectedEmpIds.length > 0 && (
                  <span className="text-xs font-mono font-bold text-[#0A3D73]">
                    {selectedEmpIds.length} {t.selectedTechniciansCount}
                  </span>
                )}
              </div>
              {employees.length > 5 && (
                <input
                  type="text"
                  value={techSearch}
                  onChange={(e) => setTechSearch(e.target.value)}
                  placeholder={t.filterTechPlaceholder}
                  className="w-full mb-1.5 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              )}
              <div className="max-h-48 overflow-y-auto border border-slate-300 rounded-lg divide-y divide-slate-100 bg-white">
                {filteredTechnicianOptions.map((emp) => {
                  const isChecked = selectedEmpIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => toggleTechnician(emp.id)}
                      className={`w-full px-3.5 py-2.5 text-start flex items-center justify-between gap-3 text-sm transition-colors ${
                        isChecked ? 'bg-sky-50 text-[#0A3D73] font-semibold' : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-mono text-xs text-slate-500 me-2">
                          {emp.employeeNumber}
                        </span>
                        <span>{emp.name}</span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-[#0A3D73] border-[#0A3D73] text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isChecked && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.contractNameLabel} *
              </label>
              <input
                type="text"
                required
                value={contractName}
                onChange={(e) => setContractName(e.target.value)}
                placeholder={t.contractNamePlaceholder}
                maxLength={SCHEMA_LIMITS.contractNameMax}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.contractNumberLabel} *
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={contractNumber}
                  onChange={(e) => {
                    setContractNumber(e.target.value);
                    if (
                      linkedMasterProject &&
                      e.target.value.trim().toLowerCase() !==
                        linkedMasterProject.contractNumber.trim().toLowerCase()
                    ) {
                      setLinkedMasterProject(null);
                    }
                  }}
                  placeholder={t.contractNumberPlaceholder}
                  maxLength={SCHEMA_LIMITS.contractNumberMax}
                  className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.completionDateLabel} *
                </label>
                <input
                  type="date"
                  dir="ltr"
                  required
                  value={completionDate}
                  onChange={(e) => setCompletionDate(e.target.value)}
                  className="w-full px-2.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.visitTimeLabel} *
                </label>
                <input
                  type="time"
                  dir="ltr"
                  required
                  value={visitTimeLabel}
                  onChange={(e) => setVisitTimeLabel(e.target.value)}
                  className="w-full px-2.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.projectDurationLabel} *
                </label>
                <input
                  type="text"
                  required
                  value={durationLabel}
                  onChange={(e) => setDurationLabel(e.target.value)}
                  placeholder={t.projectDurationPlaceholder}
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">
                  {t.projectAreaLabel}
                </label>
                <input
                  type="text"
                  value={locationArea}
                  onChange={(e) => setLocationArea(e.target.value)}
                  placeholder={t.projectAreaPlaceholder}
                  maxLength={SCHEMA_LIMITS.locationAreaMax}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
              </div>
            </div>

            {/* Project GPS Location Capture */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {t.projectGpsLabel}
                </label>
                <span className="text-[11px] text-slate-500">{t.projectGpsOptionalHint}</span>
              </div>
              <button
                type="button"
                onClick={handleCaptureGps}
                disabled={capturingGps}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-sky-50 hover:bg-sky-100 border border-[#0A3D73] text-[#0A3D73] text-xs sm:text-sm font-semibold rounded-lg transition-colors"
              >
                {capturingGps ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Compass className="w-4 h-4" />
                )}
                <span>{capturingGps ? t.capturingGps : t.captureGpsBtn}</span>
              </button>

              {detectedGps && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 text-slate-800 font-medium">
                    <MapPin className="w-3.5 h-3.5 text-[#0A3D73]" />
                    <span>{detectedGps.areaLabel}</span>
                    <span className="font-mono text-[11px] text-slate-500" dir="ltr">
                      ({detectedGps.latitude.toFixed(4)}, {detectedGps.longitude.toFixed(4)})
                    </span>
                  </div>
                  <a
                    href={`https://maps.google.com/?q=${detectedGps.latitude},${detectedGps.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#0A3D73] hover:underline"
                  >
                    <span>{t.openGoogleMaps}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {gpsError && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
                  <p className="text-xs text-amber-900">{gpsError}</p>
                  <div className="flex gap-2">
                    <select
                      value={manualAreaId}
                      onChange={(e) => handleSelectManualArea(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 text-xs border border-amber-300 rounded-md bg-white"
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
                      className="px-3 py-1.5 text-xs font-semibold bg-amber-700 text-white rounded-md hover:bg-amber-800"
                    >
                      {lang === 'ar' ? 'تحديد' : 'Use'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Project Status Choice: Ready / Completed vs Needs More Time */}
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.projectStatusLabel} *
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setProjectStatus('completed')}
                  className={`py-2.5 px-3 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                    projectStatus === 'completed'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {t.projectStatusCompleted}
                </button>
                <button
                  type="button"
                  onClick={() => setProjectStatus('in_progress')}
                  className={`py-2.5 px-3 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                    projectStatus === 'in_progress'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {t.projectStatusInProgress}
                </button>
              </div>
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

            <ProjectAttachmentsUploader
              lang={lang}
              department={
                employees.find((emp) => emp.id === selectedEmpIds[0])?.department ||
                profile.department
              }
              uploadedByUid={profile.uid}
              attachments={attachments}
              onChange={setAttachments}
              onUploadingChange={setUploadingFiles}
              deleteImmediatelyOnRemove
            />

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
              disabled={submitting || uploadingFiles}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              <Briefcase className="w-4 h-4" />
              <span>{uploadingFiles ? t.attachmentsUploading : t.saveProjectBtn}</span>
            </button>

            {!canEditRecords && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                {t.projectsImmutableNotice}
              </div>
            )}
          </form>
        </section>
      )}

      {/* Monthly/Yearly Ledger, Department Breakdown & Projects List */}
      <div className={`${readOnly ? 'lg:col-span-12' : 'lg:col-span-7'} space-y-6`}>
        <PeriodLedgerPanel
          section="projects"
          lang={lang}
          canSaveArchive={canEditRecords}
          showAllDepartments={canEditRecords}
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
          searchQuery={search}
          onSearchQueryChange={setSearch}
          deptFilter={deptFilter}
          onDeptFilterChange={canEditRecords ? setDeptFilter : undefined}
          overtimeLogs={overtimeLogs}
          projects={projects}
          attendanceLogs={attendanceLogs}
          filteredBreakdown={filteredBreakdown}
          monthlyArchives={monthlyArchives}
          onSaveMonthArchive={handleSaveMonthArchiveClick}
          savingArchive={savingArchive}
          archiveFeedback={archiveFeedback}
          onExport={handleExport}
          exportDisabled={filteredProjects.length === 0}
        />

        {/* Inline Dispatch Summary Card When Searching by Contract Name or Number */}
        {search.trim().length > 0 && filteredProjects.length > 0 && (() => {
          const grouped = new Map<
            string,
            {
              contractNumber: string;
              contractName: string;
              visits: CompletedProject[];
              techCounts: Map<string, { employeeNumber: string; employeeName: string; count: number; dates: string[] }>;
            }
          >();
          for (const p of filteredProjects) {
            const key = (p.contractNumber || p.contractName).trim().toLowerCase();
            if (!grouped.has(key)) {
              grouped.set(key, {
                contractNumber: p.contractNumber,
                contractName: p.contractName,
                visits: [],
                techCounts: new Map(),
              });
            }
            const g = grouped.get(key)!;
            g.visits.push(p);
            const dtLabel = `${p.completionDate}${p.visitTimeLabel ? ` ${p.visitTimeLabel}` : ''}`;
            for (const tech of getProjectTechnicians(p)) {
              const tKey = tech.employeeId || tech.employeeNumber || tech.employeeName;
              const existing = g.techCounts.get(tKey) || {
                employeeNumber: tech.employeeNumber,
                employeeName: tech.employeeName,
                count: 0,
                dates: [],
              };
              existing.count += 1;
              existing.dates.push(dtLabel);
              g.techCounts.set(tKey, existing);
            }
          }
          const groups = Array.from(grouped.values());
          return (
            <section className="bg-sky-50/70 border border-[#0A3D73]/25 rounded-xl p-4 space-y-3">
              <h3 className="text-xs sm:text-sm font-bold text-[#0A3D73]">
                {t.searchMatchSummaryTitle} ({groups.length})
              </h3>
              <div className="space-y-2.5">
                {groups.map((g, gIdx) => {
                  const techs = Array.from(g.techCounts.values()).sort((a, b) => b.count - a.count);
                  return (
                    <div
                      key={`${g.contractNumber}-${gIdx}`}
                      className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-slate-900">
                          <span className="font-mono text-[#0A3D73] me-1.5">#{g.contractNumber}</span>
                          {g.contractName}
                        </div>
                        <span className="font-mono font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20 px-2 py-0.5 rounded">
                          {t.dispatchCountLabel}: {g.visits.length === 1 ? t.visitSingular : `${g.visits.length} ${t.visitsUnit}`}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {techs.map((tc, tIdx) => (
                          <span
                            key={tIdx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded text-slate-800"
                          >
                            <span className="font-mono font-semibold text-[#0A3D73]">
                              {tc.employeeNumber}
                            </span>
                            <span className="font-medium">{tc.employeeName}</span>
                            <span className="font-mono font-bold text-emerald-700">
                              ({tc.count === 1 ? t.visitSingular : `${tc.count} ${t.visitsUnit}`})
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">{t.projectsTitle}</h3>
            <span className="text-xs font-mono font-semibold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20 px-2.5 py-0.5 rounded">
              {filteredProjects.length} {t.matchingContractsCount}
            </span>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
          >
            <option value="all">{t.filterAllStatuses}</option>
            <option value="completed">{t.projectStatusCompleted}</option>
            <option value="in_progress">{t.projectStatusInProgress}</option>
          </select>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-900 mb-1">{t.emptyProjectsTitle}</p>
            <p className="text-xs text-slate-500">{t.emptyProjectsDesc}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredProjects.map((proj) => {
              const techs = getProjectTechnicians(proj);
              const hasCoords =
                typeof proj.latitude === 'number' && typeof proj.longitude === 'number';
              const { weekday, date } = formatDayAndDate(proj.completionDate, lang);
              const deptLabel = getDepartmentLabel(proj.department, lang);
              const loggedAtStr = formatCreatedAt(proj.createdAt);
              const isInProgress = proj.projectStatus === 'in_progress';

              return (
                <article key={proj.id} className="p-5 hover:bg-slate-50/70 transition-colors space-y-3.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#0A3D73]">
                          #{proj.contractNumber}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-semibold text-slate-600">{deptLabel}</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isInProgress ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isInProgress ? 'bg-amber-600' : 'bg-emerald-600'
                            }`}
                          />
                          <span>
                            {isInProgress ? t.projectStatusInProgress : t.projectStatusCompleted}
                          </span>
                        </span>
                      </div>
                      <h4
                        onClick={() => setDetailProject(proj)}
                        className="text-base font-bold text-slate-900 cursor-pointer hover:text-[#0A3D73]"
                      >
                        {proj.contractName}
                      </h4>
                    </div>

                    <div className="inline-flex flex-wrap items-center gap-1.5 shrink-0">
                      {isInProgress && (canEditRecords || !readOnly) && (
                        <button
                          type="button"
                          onClick={() => handleMarkProjectReady(proj)}
                          disabled={markingReadyId === proj.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-md transition-colors"
                        >
                          {markingReadyId === proj.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{t.markProjectReadyBtn}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDetailProject(proj)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/20 rounded-md"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{t.viewProjectDetailsBtn}</span>
                      </button>
                      {canEditRecords && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(proj)}
                            aria-label={t.editRecordBtn}
                            className="p-1.5 text-slate-400 hover:text-[#0A3D73] rounded-md"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(proj.id)}
                            aria-label={t.deleteEmployee}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Full Contract Metadata Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                      <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#0A3D73]" />
                        <span>{t.dayAndDateLabel}</span>
                      </div>
                      <div className="font-semibold text-slate-900 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>
                          {weekday ? `${weekday} · ` : ''}
                          <span className="font-mono tabular-nums">{date}</span>
                        </span>
                        {proj.visitTimeLabel && (
                          <span
                            className="font-mono text-[11px] font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20 px-1.5 py-0.5 rounded"
                            dir="ltr"
                          >
                            {proj.visitTimeLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                      <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-emerald-700" />
                        <span>{t.colProjectDuration}</span>
                      </div>
                      <div className="font-semibold text-emerald-800 mt-0.5">
                        {proj.durationLabel || '—'}
                      </div>
                    </div>

                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 sm:col-span-2 lg:col-span-1">
                      <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#0A3D73]" />
                        <span>{t.locationAndGpsLabel}</span>
                      </div>
                      <div className="font-semibold text-slate-900 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>{proj.locationArea || '—'}</span>
                        {proj.locationSource && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600">
                            {proj.locationSource === 'gps' ? t.sourceGps : t.sourceManual}
                          </span>
                        )}
                      </div>
                      {hasCoords && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono text-slate-500" dir="ltr">
                            {proj.latitude!.toFixed(4)}, {proj.longitude!.toFixed(4)}
                            {typeof proj.accuracyMeters === 'number' && proj.accuracyMeters > 0
                              ? ` (±${Math.round(proj.accuracyMeters)}m)`
                              : ''}
                          </span>
                          <a
                            href={`https://maps.google.com/?q=${proj.latitude},${proj.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#0A3D73] hover:underline"
                          >
                            <span>{t.openGoogleMaps}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Technicians who worked on the project */}
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#0A3D73]" />
                      <span>
                        {t.colTechnicians} ({techs.length})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {techs.map((tech, idx) => {
                        const empRecord = employeeById.get(tech.employeeId);
                        return (
                          <span
                            key={`${tech.employeeId}-${idx}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs text-slate-800"
                          >
                            <span className="font-mono font-semibold text-[#0A3D73]">
                              {tech.employeeNumber}
                            </span>
                            <span className="font-medium">{tech.employeeName}</span>
                            {empRecord?.jobTitle && (
                              <span className="text-[11px] text-slate-500">
                                ({empRecord.jobTitle})
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {proj.attachments && proj.attachments.length > 0 && (
                    <ProjectAttachmentsList lang={lang} attachments={proj.attachments} compact />
                  )}

                  {(proj.notes || loggedAtStr) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-0.5">
                      <p className="leading-relaxed">
                        {proj.notes ? proj.notes : ''}
                      </p>
                      {loggedAtStr && (
                        <span className="text-[11px] text-slate-400 font-mono">
                          {t.loggedAtLabel}: {loggedAtStr}
                        </span>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      </div>
        </div>
      )}

      {/* Full Contract Details Modal */}
      {detailProject && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#0A3D73]">{t.projectFullDetailsTitle}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#0A3D73] bg-sky-100 px-2 py-0.5 rounded">
                    #{detailProject.contractNumber}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">{detailProject.contractName}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailProject(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {(() => {
                const { weekday, date } = formatDayAndDate(detailProject.completionDate, lang);
                const techs = getProjectTechnicians(detailProject);
                const hasCoords =
                  typeof detailProject.latitude === 'number' &&
                  typeof detailProject.longitude === 'number';
                const loggedAtStr = formatCreatedAt(detailProject.createdAt);

                return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="text-slate-500 mb-1">{t.colContractNumber}</div>
                        <div className="font-mono font-bold text-sm text-[#0A3D73]">
                          #{detailProject.contractNumber}
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="text-slate-500 mb-1">{t.colDepartment}</div>
                        <div className="font-bold text-sm text-slate-900">
                          {getDepartmentLabel(detailProject.department, lang)}
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="text-slate-500 mb-1">{t.dayAndDateLabel}</div>
                        <div className="font-bold text-sm text-slate-900 flex flex-wrap items-center gap-2">
                          <span>
                            {weekday ? `${weekday} · ` : ''}
                            <span className="font-mono">{date}</span>
                          </span>
                          {detailProject.visitTimeLabel && (
                            <span
                              className="text-xs font-mono font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20 px-2 py-0.5 rounded"
                              dir="ltr"
                            >
                              {t.colVisitTime}: {detailProject.visitTimeLabel}
                            </span>
                          )}
                        </div>
                        {loggedAtStr && (
                          <div className="text-[11px] text-slate-500 font-mono mt-1">
                            {t.loggedAtLabel}: {loggedAtStr}
                          </div>
                        )}
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="text-slate-500 mb-1">{t.projectStatusLabel}</div>
                        <div
                          className={`font-bold text-sm ${
                            detailProject.projectStatus === 'in_progress'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {detailProject.projectStatus === 'in_progress'
                            ? t.projectStatusInProgress
                            : t.projectStatusCompleted}
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="text-slate-500 mb-1">{t.colProjectDuration}</div>
                        <div className="font-bold text-sm text-emerald-700">
                          {detailProject.durationLabel || '—'}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 bg-sky-50/60 border border-[#0A3D73]/20 rounded-xl space-y-2 text-xs">
                      <div className="font-semibold text-[#0A3D73] flex items-center gap-1.5">
                        <MapPin className="w-4 h-4" />
                        <span>{t.locationAndGpsLabel}</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-slate-900">
                            {detailProject.locationArea || '—'}
                          </div>
                          {hasCoords && (
                            <div className="font-mono text-slate-600" dir="ltr">
                              {t.gpsCoordinatesLabel}: {detailProject.latitude!.toFixed(5)},{' '}
                              {detailProject.longitude!.toFixed(5)}
                              {typeof detailProject.accuracyMeters === 'number' &&
                              detailProject.accuracyMeters > 0
                                ? ` • ±${Math.round(detailProject.accuracyMeters)} ${t.metersUnit}`
                                : ''}
                            </div>
                          )}
                        </div>
                        {hasCoords && (
                          <a
                            href={`https://maps.google.com/?q=${detailProject.latitude},${detailProject.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0A3D73] hover:bg-[#08315d] text-white font-semibold rounded-lg"
                          >
                            <span>{t.openGoogleMaps}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-[#0A3D73]" />
                        <span>
                          {t.colTechnicians} ({techs.length})
                        </span>
                      </div>
                      <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                        {techs.map((tech, idx) => {
                          const empRecord = employeeById.get(tech.employeeId);
                          return (
                            <div
                              key={`${tech.employeeId}-${idx}`}
                              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-[#0A3D73] bg-sky-50 px-2 py-0.5 rounded">
                                  {tech.employeeNumber}
                                </span>
                                <span className="font-semibold text-slate-900">
                                  {tech.employeeName}
                                </span>
                              </div>
                              <div className="text-slate-500 flex items-center gap-3">
                                {empRecord?.jobTitle && <span>{empRecord.jobTitle}</span>}
                                {empRecord?.phone && (
                                  <span className="font-mono" dir="ltr">
                                    {empRecord.phone}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                      <div className="font-semibold text-slate-600 mb-1">{t.colNotes}</div>
                      <p className="text-slate-800 leading-relaxed">
                        {detailProject.notes || t.noNotesRecorded}
                      </p>
                    </div>

                    {detailProject.attachments && detailProject.attachments.length > 0 && (
                      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                        <ProjectAttachmentsList lang={lang} attachments={detailProject.attachments} />
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {detailProject.projectStatus === 'in_progress' && (canEditRecords || !readOnly) && (
                  <button
                    type="button"
                    onClick={() => handleMarkProjectReady(detailProject)}
                    disabled={markingReadyId === detailProject.id}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg"
                  >
                    {markingReadyId === detailProject.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>{t.markProjectReadyBtn}</span>
                  </button>
                )}
                {canEditRecords && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailProject;
                      setDetailProject(null);
                      openEditModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0A3D73] text-white rounded-lg hover:bg-[#08315d]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{t.editRecordBtn}</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailProject(null)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin & Senior Manager Edit Project Modal */}
      {canEditRecords && editingProject && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProjectEdit}
            className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{t.editProjectTitle}</h3>
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.selectTechniciansLabel} *
                </label>
                <div className="max-h-36 overflow-y-auto border border-slate-300 rounded-lg divide-y divide-slate-100">
                  {employees.map((emp) => {
                    const checked = editEmpIds.includes(emp.id);
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => toggleEditTechnician(emp.id)}
                        className={`w-full px-3 py-2 text-start flex items-center justify-between text-xs ${
                          checked ? 'bg-sky-50 text-[#0A3D73] font-semibold' : 'text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <span>
                          <span className="font-mono text-slate-500 me-1.5">{emp.employeeNumber}</span>
                          {emp.name}
                        </span>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center ${
                            checked ? 'bg-[#0A3D73] border-[#0A3D73] text-white' : 'border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.contractNameLabel}</label>
                <input
                  type="text"
                  required
                  value={editContractName}
                  onChange={(e) => setEditContractName(e.target.value)}
                  maxLength={SCHEMA_LIMITS.contractNameMax}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.contractNumberLabel}</label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={editContractNumber}
                    onChange={(e) => setEditContractNumber(e.target.value)}
                    maxLength={SCHEMA_LIMITS.contractNumberMax}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.completionDateLabel}</label>
                  <input
                    type="date"
                    dir="ltr"
                    required
                    value={editCompletionDate}
                    onChange={(e) => setEditCompletionDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.visitTimeLabel}</label>
                  <input
                    type="time"
                    dir="ltr"
                    value={editVisitTimeLabel}
                    onChange={(e) => setEditVisitTimeLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.projectDurationLabel}</label>
                  <input
                    type="text"
                    required
                    value={editDurationLabel}
                    onChange={(e) => setEditDurationLabel(e.target.value)}
                    maxLength={80}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t.projectAreaLabel}</label>
                  <input
                    type="text"
                    value={editLocationArea}
                    onChange={(e) => setEditLocationArea(e.target.value)}
                    maxLength={SCHEMA_LIMITS.locationAreaMax}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleCaptureEditGps}
                disabled={editCapturingGps}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 bg-sky-50 hover:bg-sky-100 border border-[#0A3D73] text-[#0A3D73] text-xs font-semibold rounded-lg"
              >
                {editCapturingGps ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5" />}
                <span>{editCapturingGps ? t.capturingGps : t.captureGpsBtn}</span>
              </button>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.projectStatusLabel}</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditProjectStatus('completed')}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border ${
                      editProjectStatus === 'completed'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {t.projectStatusCompleted}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditProjectStatus('in_progress')}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border ${
                      editProjectStatus === 'in_progress'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {t.projectStatusInProgress}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.notesLabel}</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  maxLength={SCHEMA_LIMITS.notesMax}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <ProjectAttachmentsUploader
                lang={lang}
                department={
                  employees.find((emp) => emp.id === editEmpIds[0])?.department ||
                  editingProject.department
                }
                uploadedByUid={profile.uid}
                attachments={editAttachments}
                onChange={setEditAttachments}
                onUploadingChange={setEditUploadingFiles}
                deleteImmediatelyOnRemove={false}
                compact
              />
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100"
              >
                {t.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={savingEdit || editUploadingFiles}
                className="px-4 py-2 text-xs font-semibold bg-[#0A3D73] text-white rounded-lg hover:bg-[#08315d] disabled:opacity-60"
              >
                {editUploadingFiles ? t.attachmentsUploading : t.saveChangesBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
