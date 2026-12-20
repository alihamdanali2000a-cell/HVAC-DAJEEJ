import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderPlus,
  History,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEPARTMENTS, formatDayAndDate, getDepartmentLabel, getTargetDepartmentLabel, translations } from '../i18n';
import { ProjectAttachmentsList } from './ProjectAttachments';
import {
  CompletedProject,
  DepartmentId,
  Employee,
  Language,
  NotificationTarget,
  ProjectCatalogItem,
  ProjectTechnician,
  SCHEMA_LIMITS,
  UserProfile,
} from '../types';

interface ProjectRegistryPanelProps {
  lang: Language;
  profile: UserProfile;
  canEditRecords: boolean;
  readOnly: boolean;
  employees: Employee[];
  projects: CompletedProject[];
  projectCatalog: ProjectCatalogItem[];
  onQuickLogVisit: (master: {
    id?: string;
    contractName: string;
    contractNumber: string;
    locationArea: string;
  }) => void;
  onEditVisit: (proj: CompletedProject) => void;
  onDeleteVisit: (projectId: string) => void;
  onMarkVisitReady: (proj: CompletedProject) => void;
  markingReadyId: string | null;
}

interface GroupedRegistryEntry {
  key: string;
  catalogItem: ProjectCatalogItem | null;
  contractName: string;
  contractNumber: string;
  department: NotificationTarget;
  locationArea: string;
  notes: string;
  visits: CompletedProject[];
  totalVisits: number;
  firstVisit: CompletedProject | null;
  lastVisit: CompletedProject | null;
  uniqueTechCount: number;
}

interface TechVisitStat {
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  jobTitle: string;
  phone: string;
  count: number;
  dates: string[];
}

function getVisitTechnicians(proj: CompletedProject): ProjectTechnician[] {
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
}

function toTimestampMs(val: unknown): number {
  if (!val || typeof val !== 'object') return 0;
  if ('toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if ('toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  return 0;
}

function compareVisitsAsc(a: CompletedProject, b: CompletedProject): number {
  const dateCmp = (a.completionDate || '').localeCompare(b.completionDate || '');
  if (dateCmp !== 0) return dateCmp;
  const timeCmp = (a.visitTimeLabel || '').localeCompare(b.visitTimeLabel || '');
  if (timeCmp !== 0) return timeCmp;
  return toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt);
}

export const ProjectRegistryPanel: React.FC<ProjectRegistryPanelProps> = ({
  lang,
  profile,
  canEditRecords,
  readOnly,
  employees,
  projects,
  projectCatalog,
  onQuickLogVisit,
  onEditVisit,
  onDeleteVisit,
  onMarkVisitReady,
  markingReadyId,
}) => {
  const t = translations[lang];

  // Add / Edit Master Project Form State
  const [editingCatalog, setEditingCatalog] = useState<ProjectCatalogItem | null>(null);
  const [contractName, setContractName] = useState('');
  const [contractNumber, setContractNumber] = useState('');
  const [deptScope, setDeptScope] = useState<NotificationTarget>('all');
  const [locationArea, setLocationArea] = useState('');
  const [notes, setNotes] = useState('');
  const [savingMaster, setSavingMaster] = useState(false);
  const [promotingKey, setPromotingKey] = useState<string | null>(null);
  const [deletingCatalogId, setDeletingCatalogId] = useState<string | null>(null);
  const [formMsg, setFormMsg] = useState('');
  const [formErr, setFormErr] = useState('');

  // Registry Search & History Modal State
  const [searchQuery, setSearchQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | NotificationTarget>('all');
  const [selectedEntryKey, setSelectedEntryKey] = useState<string | null>(null);

  const employeeById = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of employees) map.set(emp.id, emp);
    return map;
  }, [employees]);

  const formatCreatedAt = (createdAt: unknown): string => {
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

  // Merge formal projectCatalog entries with unmatched completedProjects grouped by contractNumber
  const groupedEntries = useMemo<GroupedRegistryEntry[]>(() => {
    const catalogById = new Map<string, ProjectCatalogItem>();
    const catalogByNormNumber = new Map<string, ProjectCatalogItem>();

    for (const item of projectCatalog) {
      catalogById.set(item.id, item);
      const norm = (item.contractNumber || '').trim().toLowerCase();
      if (norm && !catalogByNormNumber.has(norm)) {
        catalogByNormNumber.set(norm, item);
      }
    }

    const bucketMap = new Map<string, GroupedRegistryEntry>();

    // Seed every formal catalog project
    for (const item of projectCatalog) {
      const key = `cat:${item.id}`;
      bucketMap.set(key, {
        key,
        catalogItem: item,
        contractName: item.contractName,
        contractNumber: item.contractNumber,
        department: item.department || 'all',
        locationArea: item.locationArea || '',
        notes: item.notes || '',
        visits: [],
        totalVisits: 0,
        firstVisit: null,
        lastVisit: null,
        uniqueTechCount: 0,
      });
    }

    // Attach completedProjects visits either to their linked catalog item or to an unregistered group
    for (const proj of projects) {
      let matchedCatalog: ProjectCatalogItem | undefined;
      if (proj.projectMasterId && catalogById.has(proj.projectMasterId)) {
        matchedCatalog = catalogById.get(proj.projectMasterId);
      } else {
        const normNum = (proj.contractNumber || '').trim().toLowerCase();
        if (normNum && catalogByNormNumber.has(normNum)) {
          matchedCatalog = catalogByNormNumber.get(normNum);
        }
      }

      if (matchedCatalog) {
        const key = `cat:${matchedCatalog.id}`;
        const bucket = bucketMap.get(key)!;
        bucket.visits.push(proj);
      } else {
        const normNum = (proj.contractNumber || proj.contractName || proj.id).trim().toLowerCase();
        const key = `field:${normNum}`;
        if (!bucketMap.has(key)) {
          bucketMap.set(key, {
            key,
            catalogItem: null,
            contractName: proj.contractName,
            contractNumber: proj.contractNumber,
            department: proj.department,
            locationArea: proj.locationArea || '',
            notes: '',
            visits: [],
            totalVisits: 0,
            firstVisit: null,
            lastVisit: null,
            uniqueTechCount: 0,
          });
        }
        const bucket = bucketMap.get(key)!;
        bucket.visits.push(proj);
        if (!bucket.locationArea && proj.locationArea) {
          bucket.locationArea = proj.locationArea;
        }
      }
    }

    const result: GroupedRegistryEntry[] = [];
    for (const entry of bucketMap.values()) {
      entry.visits.sort((a, b) => compareVisitsAsc(b, a)); // newest first
      entry.totalVisits = entry.visits.length;
      if (entry.visits.length > 0) {
        entry.lastVisit = entry.visits[0];
        entry.firstVisit = entry.visits[entry.visits.length - 1];
      }
      const uniqueTechs = new Set<string>();
      for (const v of entry.visits) {
        for (const tech of getVisitTechnicians(v)) {
          uniqueTechs.add(tech.employeeId || tech.employeeNumber || tech.employeeName);
        }
      }
      entry.uniqueTechCount = uniqueTechs.size;
      result.push(entry);
    }

    result.sort((a, b) => {
      // Projects with recent visits first, then catalog creation order / contract #
      const aDate = a.lastVisit?.completionDate || '';
      const bDate = b.lastVisit?.completionDate || '';
      if (aDate !== bDate) return bDate.localeCompare(aDate);
      const aTime = a.lastVisit?.visitTimeLabel || '';
      const bTime = b.lastVisit?.visitTimeLabel || '';
      if (aTime !== bTime) return bTime.localeCompare(aTime);
      return a.contractNumber.localeCompare(b.contractNumber);
    });

    return result;
  }, [projectCatalog, projects]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groupedEntries.filter((entry) => {
      if (scopeFilter !== 'all') {
        const matchesDept =
          entry.department === scopeFilter ||
          entry.visits.some((v) => v.department === scopeFilter);
        if (!matchesDept) return false;
      }
      if (!q) return true;
      const matchesTech = entry.visits.some((v) =>
        getVisitTechnicians(v).some(
          (tech) =>
            tech.employeeName.toLowerCase().includes(q) ||
            tech.employeeNumber.toLowerCase().includes(q)
        )
      );
      return (
        entry.contractName.toLowerCase().includes(q) ||
        entry.contractNumber.toLowerCase().includes(q) ||
        entry.locationArea.toLowerCase().includes(q) ||
        entry.notes.toLowerCase().includes(q) ||
        matchesTech
      );
    });
  }, [groupedEntries, searchQuery, scopeFilter]);

  const selectedEntry = useMemo(
    () => (selectedEntryKey ? groupedEntries.find((e) => e.key === selectedEntryKey) || null : null),
    [groupedEntries, selectedEntryKey]
  );

  const computeTechStats = (visits: CompletedProject[]): TechVisitStat[] => {
    const map = new Map<string, TechVisitStat>();
    const visitsAsc = [...visits].sort(compareVisitsAsc);

    for (const v of visitsAsc) {
      const dateStr = `${v.completionDate}${v.visitTimeLabel ? ` ${v.visitTimeLabel}` : ''}`;
      for (const tech of getVisitTechnicians(v)) {
        const key = tech.employeeId || tech.employeeNumber || tech.employeeName;
        const empRecord = employeeById.get(tech.employeeId);
        if (!map.has(key)) {
          map.set(key, {
            employeeId: tech.employeeId,
            employeeNumber: tech.employeeNumber,
            employeeName: tech.employeeName,
            jobTitle: empRecord?.jobTitle || '',
            phone: empRecord?.phone || '',
            count: 0,
            dates: [],
          });
        }
        const stat = map.get(key)!;
        stat.count += 1;
        stat.dates.push(dateStr);
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.employeeName.localeCompare(b.employeeName)
    );
  };

  // Per-technician visit counts inside the selected project modal
  const selectedTechStats = useMemo<TechVisitStat[]>(() => {
    if (!selectedEntry) return [];
    return computeTechStats(selectedEntry.visits);
  }, [selectedEntry, employeeById]);

  const duplicateContractMatch = useMemo(() => {
    const clean = contractNumber.trim().toLowerCase();
    if (!clean) return false;
    return projectCatalog.some(
      (item) =>
        item.contractNumber.trim().toLowerCase() === clean &&
        (!editingCatalog || item.id !== editingCatalog.id)
    );
  }, [contractNumber, projectCatalog, editingCatalog]);

  const resetForm = () => {
    setEditingCatalog(null);
    setContractName('');
    setContractNumber('');
    setDeptScope('all');
    setLocationArea('');
    setNotes('');
  };

  const handleStartEditCatalog = (item: ProjectCatalogItem) => {
    setFormMsg('');
    setFormErr('');
    setEditingCatalog(item);
    setContractName(item.contractName);
    setContractNumber(item.contractNumber);
    setDeptScope(item.department || 'all');
    setLocationArea(item.locationArea || '');
    setNotes(item.notes || '');
  };

  const handleSaveMasterProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditRecords) return;
    setFormMsg('');
    setFormErr('');

    const cleanName = contractName.trim();
    const cleanNum = contractNumber.trim();
    if (cleanName.length < SCHEMA_LIMITS.contractNameMin) {
      setFormErr(lang === 'ar' ? 'يرجى إدخال اسم المشروع / العقد.' : 'Please enter project/contract name.');
      return;
    }
    if (!cleanNum) {
      setFormErr(lang === 'ar' ? 'يرجى إدخال رقم العقد.' : 'Please enter contract number.');
      return;
    }

    setSavingMaster(true);
    try {
      if (editingCatalog) {
        await updateDoc(doc(db, 'projectCatalog', editingCatalog.id), {
          contractName: cleanName.slice(0, SCHEMA_LIMITS.contractNameMax),
          contractNumber: cleanNum.slice(0, SCHEMA_LIMITS.contractNumberMax),
          department: deptScope,
          locationArea: locationArea.trim().slice(0, SCHEMA_LIMITS.locationAreaMax),
          notes: notes.trim().slice(0, SCHEMA_LIMITS.notesMax),
          updatedAt: serverTimestamp(),
        });
        setFormMsg(t.masterProjectUpdatedSuccess);
      } else {
        await addDoc(collection(db, 'projectCatalog'), {
          contractName: cleanName.slice(0, SCHEMA_LIMITS.contractNameMax),
          contractNumber: cleanNum.slice(0, SCHEMA_LIMITS.contractNumberMax),
          department: deptScope,
          locationArea: locationArea.trim().slice(0, SCHEMA_LIMITS.locationAreaMax),
          notes: notes.trim().slice(0, SCHEMA_LIMITS.notesMax),
          createdByUid: profile.uid,
          createdByName: profile.fullName.slice(0, SCHEMA_LIMITS.fullNameMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFormMsg(t.masterProjectSavedSuccess);
      }
      resetForm();
    } catch (err) {
      handleFirestoreError(
        err,
        editingCatalog ? OperationType.UPDATE : OperationType.CREATE,
        editingCatalog ? `projectCatalog/${editingCatalog.id}` : 'projectCatalog'
      );
    } finally {
      setSavingMaster(false);
    }
  };

  const handlePromoteToRegistry = async (entry: GroupedRegistryEntry) => {
    if (!canEditRecords || entry.catalogItem) return;
    setPromotingKey(entry.key);
    try {
      const ref = await addDoc(collection(db, 'projectCatalog'), {
        contractName: entry.contractName.trim().slice(0, SCHEMA_LIMITS.contractNameMax),
        contractNumber: entry.contractNumber.trim().slice(0, SCHEMA_LIMITS.contractNumberMax),
        department: 'all',
        locationArea: (entry.locationArea || '').trim().slice(0, SCHEMA_LIMITS.locationAreaMax),
        notes: '',
        createdByUid: profile.uid,
        createdByName: profile.fullName.slice(0, SCHEMA_LIMITS.fullNameMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (selectedEntryKey === entry.key) {
        setSelectedEntryKey(`cat:${ref.id}`);
      }
      setFormMsg(t.masterProjectSavedSuccess);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'projectCatalog');
    } finally {
      setPromotingKey(null);
    }
  };

  const handleDeleteMasterProject = async (item: ProjectCatalogItem) => {
    if (!canEditRecords) return;
    setDeletingCatalogId(item.id);
    try {
      await deleteDoc(doc(db, 'projectCatalog', item.id));
      if (editingCatalog?.id === item.id) resetForm();
      if (selectedEntryKey === `cat:${item.id}`) setSelectedEntryKey(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projectCatalog/${item.id}`);
    } finally {
      setDeletingCatalogId(null);
    }
  };

  const formatVisitCountLabel = (count: number): string => {
    if (count === 0) return t.noVisitsYet;
    if (count === 1) return t.visitSingular;
    return `${count} ${t.visitsUnit}`;
  };

  const showMasterForm = canEditRecords && (!readOnly || editingCatalog !== null);
  const isSearching = searchQuery.trim().length > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Add Master Project Form (supervisors/non-readOnly) OR Edit Master Project Form (Admin/Managers when clicking Edit) */}
      {showMasterForm && (
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          <div className="border-b border-slate-200 pb-4 mb-5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <FolderPlus className="w-5 h-5 text-[#0A3D73]" />
              <span>{editingCatalog ? t.editMasterProjectTitle : t.addMasterProjectTitle}</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">{t.addMasterProjectSubtitle}</p>
          </div>

          <form onSubmit={handleSaveMasterProject} className="space-y-4">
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

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.contractNumberLabel} *
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={contractNumber}
                onChange={(e) => setContractNumber(e.target.value)}
                placeholder={t.contractNumberPlaceholder}
                maxLength={SCHEMA_LIMITS.contractNumberMax}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              />
              {duplicateContractMatch && (
                <p className="text-[11px] text-amber-700 mt-1 font-medium">
                  {t.duplicateContractNumberWarn}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                {t.projectScopeLabel}
              </label>
              <select
                value={deptScope}
                onChange={(e) => setDeptScope(e.target.value as NotificationTarget)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
              >
                <option value="all">{t.projectScopeAllDepts}</option>
                {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                  <option key={deptId} value={deptId}>
                    {DEPARTMENTS[deptId][lang]}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">{t.contractDeptAllHint}</p>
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

            {formErr && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {formErr}
              </div>
            )}
            {formMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{formMsg}</span>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingMaster}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0A3D73] hover:bg-[#08315d] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {savingMaster ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : editingCatalog ? (
                  <Pencil className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>{editingCatalog ? t.saveChangesBtn : t.addMasterProjectBtn}</span>
              </button>
              {editingCatalog && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3.5 py-2.5 text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                >
                  {t.cancelBtn}
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Searchable Master List of All Projects */}
      <section
        className={`${showMasterForm ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-xl overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">{t.allRegisteredProjectsTitle}</h3>
              <span className="text-xs font-mono font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20 px-2.5 py-0.5 rounded">
                {filteredEntries.length}
              </span>
            </div>

            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'all' | NotificationTarget)}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
            >
              <option value="all">{t.allDepartmentsOption}</option>
              {(Object.keys(DEPARTMENTS) as DepartmentId[]).map((deptId) => (
                <option key={deptId} value={deptId}>
                  {DEPARTMENTS[deptId][lang]}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchRegistryPlaceholder}
              className="w-full ps-9 pe-9 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-slate-400 hover:text-slate-700 absolute end-2.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="p-12 text-center">
            <Briefcase className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900 mb-1">{t.emptyRegistryTitle}</p>
            <p className="text-xs text-slate-500">{t.emptyRegistryDesc}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredEntries.map((entry) => {
              const lastDate = entry.lastVisit?.completionDate || '';
              const lastTime = entry.lastVisit?.visitTimeLabel || '';
              const isRegistered = Boolean(entry.catalogItem);

              return (
                <article
                  key={entry.key}
                  className="p-5 hover:bg-slate-50/70 transition-colors space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20 px-2 py-0.5 rounded">
                          #{entry.contractNumber}
                        </span>
                        <span className="text-slate-600 font-medium">
                          {getTargetDepartmentLabel(entry.department, lang)}
                        </span>
                        {!isRegistered && (
                          <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                            {t.unregisteredFromFieldBadge}
                          </span>
                        )}
                      </div>
                      <h4
                        onClick={() => setSelectedEntryKey(entry.key)}
                        className="text-base font-bold text-slate-900 hover:text-[#0A3D73] cursor-pointer"
                      >
                        {entry.contractName}
                      </h4>
                      {entry.locationArea && (
                        <div className="text-xs text-slate-600 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{entry.locationArea}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedEntryKey(entry.key)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A3D73] hover:bg-[#08315d] text-white rounded-lg transition-colors"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>{t.openProjectHistoryBtn}</span>
                      </button>

                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            onQuickLogVisit({
                              id: entry.catalogItem?.id,
                              contractName: entry.contractName,
                              contractNumber: entry.contractNumber,
                              locationArea: entry.locationArea,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/25 rounded-lg"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t.registrySaveVisitBtn}</span>
                        </button>
                      )}

                      {canEditRecords && !readOnly && !isRegistered && (
                        <button
                          type="button"
                          disabled={promotingKey === entry.key}
                          onClick={() => handlePromoteToRegistry(entry)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-60"
                        >
                          {promotingKey === entry.key ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FolderPlus className="w-3.5 h-3.5" />
                          )}
                          <span>{t.promoteToRegistryBtn}</span>
                        </button>
                      )}

                      {canEditRecords && entry.catalogItem && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStartEditCatalog(entry.catalogItem!)}
                            aria-label={t.editRecordBtn}
                            className="p-1.5 text-slate-400 hover:text-[#0A3D73] rounded-md"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingCatalogId === entry.catalogItem.id}
                            onClick={() => handleDeleteMasterProject(entry.catalogItem!)}
                            aria-label={t.deleteEmployee}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Dispatch Summary Metrics Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 flex items-center justify-between">
                      <span className="text-slate-500">{t.dispatchCountLabel}</span>
                      <span
                        className={`font-bold font-mono tabular-nums ${
                          entry.totalVisits > 0 ? 'text-[#0A3D73]' : 'text-slate-400'
                        }`}
                      >
                        {formatVisitCountLabel(entry.totalVisits)}
                      </span>
                    </div>

                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 flex items-center justify-between">
                      <span className="text-slate-500">{t.uniqueTechniciansSummaryLabel}</span>
                      <span className="font-bold font-mono tabular-nums text-slate-900">
                        {entry.uniqueTechCount}
                      </span>
                    </div>

                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-500 shrink-0">{t.lastVisitLabel}</span>
                      <span className="font-semibold font-mono tabular-nums text-slate-900 truncate" dir="ltr">
                        {lastDate ? `${lastDate}${lastTime ? ` · ${lastTime}` : ''}` : '—'}
                      </span>
                    </div>
                  </div>

                  {/* Inline Full Details Automatically Shown While Searching by Project Name or Number */}
                  {isSearching && (() => {
                    const techStats = computeTechStats(entry.visits);
                    return (
                      <div className="mt-3 pt-4 border-t border-[#0A3D73]/20 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-[#0A3D73] flex items-center gap-1.5">
                            <History className="w-4 h-4" />
                            <span>{t.inlineSearchFullDetailsTitle}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 font-mono" dir="ltr">
                            {entry.firstVisit && (
                              <span>
                                {t.firstVisitLabel}: {entry.firstVisit.completionDate}
                                {entry.firstVisit.visitTimeLabel ? ` ${entry.firstVisit.visitTimeLabel}` : ''}
                              </span>
                            )}
                            {entry.lastVisit && (
                              <span>
                                {t.lastVisitLabel}: {entry.lastVisit.completionDate}
                                {entry.lastVisit.visitTimeLabel ? ` ${entry.lastVisit.visitTimeLabel}` : ''}
                              </span>
                            )}
                          </div>
                        </div>

                        {entry.notes && (
                          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                            <strong className="text-slate-500 me-1.5">{t.notesLabel}:</strong>
                            {entry.notes}
                          </div>
                        )}

                        {entry.visits.length === 0 ? (
                          <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                            {t.noVisitsYet}
                          </div>
                        ) : (
                          <>
                            {/* Technicians Breakdown */}
                            <div className="space-y-2">
                              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5 text-[#0A3D73]" />
                                <span>{t.techniciansVisitsBreakdownTitle}</span>
                              </div>
                              <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white">
                                <table className="w-full text-xs text-start">
                                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                    <tr>
                                      <th className="px-3 py-2 text-start font-semibold">{t.colEmpNumber}</th>
                                      <th className="px-3 py-2 text-start font-semibold">{t.colEmpName}</th>
                                      <th className="px-3 py-2 text-start font-semibold">{t.colTimesDispatched}</th>
                                      <th className="px-3 py-2 text-start font-semibold">{t.colVisitDates}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {techStats.map((stat, sIdx) => (
                                      <tr key={`${stat.employeeId}-${sIdx}`}>
                                        <td className="px-3 py-2 font-mono font-bold text-[#0A3D73] whitespace-nowrap">
                                          {stat.employeeNumber}
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-900">
                                          {stat.employeeName}
                                          {stat.jobTitle && (
                                            <span className="text-[11px] font-normal text-slate-500 ms-1">
                                              ({stat.jobTitle})
                                            </span>
                                          )}
                                        </td>
                                        <td className="px-3 py-2 whitespace-nowrap">
                                          <span className="inline-flex px-2 py-0.5 rounded font-mono font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20">
                                            {stat.count === 1 ? t.visitSingular : `${stat.count} ${t.visitsUnit}`}
                                          </span>
                                        </td>
                                        <td className="px-3 py-2">
                                          <div className="flex flex-wrap gap-1" dir="ltr">
                                            {stat.dates.map((dt, dIdx) => (
                                              <span
                                                key={dIdx}
                                                className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[11px] text-slate-700"
                                              >
                                                {dt}
                                              </span>
                                            ))}
                                          </div>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>

                            {/* All Dispatch Visits Timeline */}
                            <div className="space-y-2">
                              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-[#0A3D73]" />
                                <span>
                                  {t.dispatchTimelineTitle} ({entry.visits.length})
                                </span>
                              </div>
                              <div className="space-y-2">
                                {entry.visits.map((visit, vIdx) => {
                                  const visitNumber = entry.visits.length - vIdx;
                                  const { weekday, date } = formatDayAndDate(visit.completionDate, lang);
                                  const vTechs = getVisitTechnicians(visit);
                                  const hasCoords =
                                    typeof visit.latitude === 'number' &&
                                    typeof visit.longitude === 'number';
                                  const isInProgress = visit.projectStatus === 'in_progress';
                                  const loggedAtStr = formatCreatedAt(visit.createdAt);

                                  return (
                                    <div
                                      key={visit.id}
                                      className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg space-y-2 text-xs"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono font-bold text-white bg-[#0A3D73] px-2 py-0.5 rounded">
                                            {t.visitSeqPrefix} {visitNumber}
                                          </span>
                                          <span className="font-semibold text-slate-900">
                                            {weekday ? `${weekday} · ` : ''}
                                            <span className="font-mono">{date}</span>
                                          </span>
                                          {visit.visitTimeLabel && (
                                            <span
                                              className="inline-flex items-center gap-1 font-mono font-bold text-[#0A3D73] bg-white border border-[#0A3D73]/20 px-1.5 py-0.5 rounded"
                                              dir="ltr"
                                            >
                                              <Clock className="w-3 h-3" />
                                              {visit.visitTimeLabel}
                                            </span>
                                          )}
                                          <span
                                            className={`font-semibold ${
                                              isInProgress ? 'text-amber-700' : 'text-emerald-700'
                                            }`}
                                          >
                                            • {isInProgress ? t.projectStatusInProgress : t.projectStatusCompleted}
                                          </span>
                                        </div>

                                        <div className="flex items-center gap-1">
                                          {isInProgress && (canEditRecords || !readOnly) && (
                                            <button
                                              type="button"
                                              disabled={markingReadyId === visit.id}
                                              onClick={() => onMarkVisitReady(visit)}
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded"
                                            >
                                              <CheckCircle2 className="w-3 h-3" />
                                              <span>{t.markProjectReadyBtn}</span>
                                            </button>
                                          )}
                                          {canEditRecords && (
                                            <>
                                              <button
                                                type="button"
                                                onClick={() => onEditVisit(visit)}
                                                className="p-1 text-slate-400 hover:text-[#0A3D73] rounded"
                                              >
                                                <Pencil className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => onDeleteVisit(visit.id)}
                                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            </>
                                          )}
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
                                        <span>
                                          <strong className="text-slate-500">{t.colProjectDuration}:</strong>{' '}
                                          <span className="font-semibold text-emerald-800">
                                            {visit.durationLabel || '—'}
                                          </span>
                                        </span>
                                        <span>
                                          <strong className="text-slate-500">{t.colDepartment}:</strong>{' '}
                                          {getDepartmentLabel(visit.department, lang)}
                                        </span>
                                        {visit.locationArea && (
                                          <span className="inline-flex items-center gap-1">
                                            <MapPin className="w-3 h-3 text-[#0A3D73]" />
                                            <span>{visit.locationArea}</span>
                                          </span>
                                        )}
                                        {hasCoords && (
                                          <a
                                            href={`https://maps.google.com/?q=${visit.latitude},${visit.longitude}`}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 font-semibold text-[#0A3D73] hover:underline"
                                          >
                                            <span>{t.openGoogleMaps}</span>
                                            <ExternalLink className="w-3 h-3" />
                                          </a>
                                        )}
                                        {loggedAtStr && (
                                          <span className="text-[11px] font-mono text-slate-400 ms-auto">
                                            {t.loggedAtLabel}: {loggedAtStr}
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap gap-1.5">
                                        {vTechs.map((tech, tIdx) => (
                                          <span
                                            key={`${tech.employeeId}-${tIdx}`}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-200 rounded text-xs text-slate-800"
                                          >
                                            <span className="font-mono font-semibold text-[#0A3D73]">
                                              {tech.employeeNumber}
                                            </span>
                                            <span>{tech.employeeName}</span>
                                          </span>
                                        ))}
                                      </div>

                                      {visit.notes && (
                                        <p className="text-slate-600 leading-relaxed">{visit.notes}</p>
                                      )}

                                      {visit.attachments && visit.attachments.length > 0 && (
                                        <ProjectAttachmentsList lang={lang} attachments={visit.attachments} compact />
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Full Project Dispatch & Visit History Modal */}
      {selectedEntry && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-[#0A3D73] bg-sky-100 px-2 py-0.5 rounded">
                    #{selectedEntry.contractNumber}
                  </span>
                  <span className="text-slate-600 font-medium">
                    {getTargetDepartmentLabel(selectedEntry.department, lang)}
                  </span>
                  {!selectedEntry.catalogItem && (
                    <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                      {t.unregisteredFromFieldBadge}
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-900">{selectedEntry.contractName}</h3>
                {selectedEntry.locationArea && (
                  <div className="text-xs text-slate-600 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#0A3D73]" />
                    <span>{selectedEntry.locationArea}</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntryKey(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="p-6 overflow-y-auto space-y-6">
              {/* Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 bg-sky-50/70 border border-[#0A3D73]/20 rounded-xl">
                  <div className="text-slate-600 mb-1">{t.totalDispatchesSummaryLabel}</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-[#0A3D73]">
                    {selectedEntry.totalVisits}
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-slate-600 mb-1">{t.uniqueTechniciansSummaryLabel}</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                    {selectedEntry.uniqueTechCount}
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-slate-600 mb-1">{t.firstVisitLabel}</div>
                  <div className="font-bold font-mono text-sm text-slate-900" dir="ltr">
                    {selectedEntry.firstVisit?.completionDate || '—'}
                  </div>
                  {selectedEntry.firstVisit?.visitTimeLabel && (
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5" dir="ltr">
                      {selectedEntry.firstVisit.visitTimeLabel}
                    </div>
                  )}
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-slate-600 mb-1">{t.lastVisitLabel}</div>
                  <div className="font-bold font-mono text-sm text-slate-900" dir="ltr">
                    {selectedEntry.lastVisit?.completionDate || '—'}
                  </div>
                  {selectedEntry.lastVisit?.visitTimeLabel && (
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5" dir="ltr">
                      {selectedEntry.lastVisit.visitTimeLabel}
                    </div>
                  )}
                </div>
              </div>

              {selectedEntry.notes && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                  <span className="font-semibold text-slate-500 me-1.5">{t.notesLabel}:</span>
                  <span>{selectedEntry.notes}</span>
                </div>
              )}

              {/* Technicians Breakdown Table (Who went out & how many times) */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0A3D73]" />
                  <span>{t.techniciansVisitsBreakdownTitle}</span>
                </h4>

                {selectedTechStats.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-xl">
                    {t.noVisitsYet}
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-xs text-start">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3.5 py-2.5 text-start font-semibold">{t.colEmpNumber}</th>
                          <th className="px-3.5 py-2.5 text-start font-semibold">{t.colEmpName}</th>
                          <th className="px-3.5 py-2.5 text-start font-semibold">{t.colJobTitle}</th>
                          <th className="px-3.5 py-2.5 text-start font-semibold">{t.colTimesDispatched}</th>
                          <th className="px-3.5 py-2.5 text-start font-semibold">{t.colVisitDates}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedTechStats.map((stat, idx) => (
                          <tr key={`${stat.employeeId}-${idx}`} className="hover:bg-slate-50/70">
                            <td className="px-3.5 py-2.5 font-mono font-bold text-[#0A3D73] whitespace-nowrap">
                              {stat.employeeNumber}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="font-semibold text-slate-900">{stat.employeeName}</div>
                              {stat.phone && (
                                <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                                  {stat.phone}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-600">
                              {stat.jobTitle || '—'}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded font-mono font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20">
                                {stat.count === 1 ? t.visitSingular : `${stat.count} ${t.visitsUnit}`}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="flex flex-wrap gap-1.5" dir="ltr">
                                {stat.dates.map((dt, dIdx) => (
                                  <span
                                    key={dIdx}
                                    className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[11px] text-slate-700"
                                  >
                                    {dt}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Chronological Dispatch Timeline */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-[#0A3D73]" />
                  <span>
                    {t.dispatchTimelineTitle} ({selectedEntry.visits.length})
                  </span>
                </h4>

                {selectedEntry.visits.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-xl">
                    {t.noVisitsYet}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedEntry.visits.map((visit, idx) => {
                      const visitNumber = selectedEntry.visits.length - idx;
                      const { weekday, date } = formatDayAndDate(visit.completionDate, lang);
                      const techs = getVisitTechnicians(visit);
                      const hasCoords =
                        typeof visit.latitude === 'number' && typeof visit.longitude === 'number';
                      const loggedAtStr = formatCreatedAt(visit.createdAt);
                      const isInProgress = visit.projectStatus === 'in_progress';

                      return (
                        <div
                          key={visit.id}
                          className="border border-slate-200 rounded-xl p-4 bg-white space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-bold text-white bg-[#0A3D73] px-2 py-0.5 rounded">
                                {t.visitSeqPrefix} {visitNumber}
                              </span>
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                                <Calendar className="w-3.5 h-3.5 text-[#0A3D73]" />
                                {weekday ? `${weekday} · ` : ''}
                                <span className="font-mono">{date}</span>
                              </span>
                              {visit.visitTimeLabel && (
                                <span
                                  className="inline-flex items-center gap-1 font-mono font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20 px-2 py-0.5 rounded"
                                  dir="ltr"
                                >
                                  <Clock className="w-3 h-3" />
                                  {visit.visitTimeLabel}
                                </span>
                              )}
                              <span className="text-slate-500">
                                {getDepartmentLabel(visit.department, lang)}
                              </span>
                              <span
                                className={`font-semibold ${
                                  isInProgress ? 'text-amber-700' : 'text-emerald-700'
                                }`}
                              >
                                • {isInProgress ? t.projectStatusInProgress : t.projectStatusCompleted}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {isInProgress && (canEditRecords || !readOnly) && (
                                <button
                                  type="button"
                                  disabled={markingReadyId === visit.id}
                                  onClick={() => onMarkVisitReady(visit)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md"
                                >
                                  {markingReadyId === visit.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-3 h-3" />
                                  )}
                                  <span>{t.markProjectReadyBtn}</span>
                                </button>
                              )}
                              {canEditRecords && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onEditVisit(visit)}
                                    className="p-1 text-slate-400 hover:text-[#0A3D73] rounded"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteVisit(visit.id)}
                                    className="p-1 text-slate-400 hover:text-red-600 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
                            <span>
                              <strong className="text-slate-500">{t.colProjectDuration}:</strong>{' '}
                              <span className="font-semibold text-emerald-800">
                                {visit.durationLabel || '—'}
                              </span>
                            </span>
                            {visit.locationArea && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-[#0A3D73]" />
                                <span>{visit.locationArea}</span>
                              </span>
                            )}
                            {hasCoords && (
                              <a
                                href={`https://maps.google.com/?q=${visit.latitude},${visit.longitude}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#0A3D73] hover:underline"
                              >
                                <span>{t.openGoogleMaps}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            {loggedAtStr && (
                              <span className="text-[11px] font-mono text-slate-400 ms-auto">
                                {t.loggedAtLabel}: {loggedAtStr}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {techs.map((tech, tIdx) => (
                              <span
                                key={`${tech.employeeId}-${tIdx}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800"
                              >
                                <span className="font-mono font-semibold text-[#0A3D73]">
                                  {tech.employeeNumber}
                                </span>
                                <span>{tech.employeeName}</span>
                              </span>
                            ))}
                          </div>

                          {visit.notes && (
                            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                              {visit.notes}
                            </p>
                          )}

                          {visit.attachments && visit.attachments.length > 0 && (
                            <div className="pt-1">
                              <ProjectAttachmentsList lang={lang} attachments={visit.attachments} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedEntry;
                      setSelectedEntryKey(null);
                      onQuickLogVisit({
                        id: target.catalogItem?.id,
                        contractName: target.contractName,
                        contractNumber: target.contractNumber,
                        locationArea: target.locationArea,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0A3D73] hover:bg-[#08315d] text-white rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.registrySaveVisitBtn}</span>
                  </button>
                )}
                {canEditRecords && !readOnly && !selectedEntry.catalogItem && (
                  <button
                    type="button"
                    disabled={promotingKey === selectedEntry.key}
                    onClick={() => handlePromoteToRegistry(selectedEntry)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-60"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>{t.promoteToRegistryBtn}</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntryKey(null)}
                className="px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
