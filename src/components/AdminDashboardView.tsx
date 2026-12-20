import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  LogOut,
  Mail,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { getDepartmentLabel, translations } from '../i18n';
import { CompletedProject, Language, ProjectAttachment, UserProfile } from '../types';

interface UploadedFileRecord extends ProjectAttachment {
  projectId: string;
  contractNumber: string;
  contractName: string;
  department: CompletedProject['department'];
  ownerUid: string;
}

interface AdminDashboardViewProps {
  lang: Language;
  onToggleLang: () => void;
  adminEmail: string;
  adminUid: string;
  onSignOut: () => void;
  canOpenStandardWorkspace?: boolean;
  onOpenStandardWorkspace?: () => void;
}

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

function formatDate(val: unknown, lang: Language, fallback: string): string {
  const ms = toMillis(val);
  if (!ms) return fallback;
  try {
    return new Date(ms).toLocaleDateString(lang === 'ar' ? 'ar-KW' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return fallback;
  }
}

function formatDateTime(val: unknown, lang: Language, fallback: string): string {
  const ms = toMillis(val);
  if (!ms) return fallback;
  try {
    return new Date(ms).toLocaleString(lang === 'ar' ? 'ar-KW' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return fallback;
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isImageFile(file: ProjectAttachment): boolean {
  if ((file.contentType || '').toLowerCase().startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name || '');
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  lang,
  onToggleLang,
  adminEmail,
  adminUid,
  onSignOut,
  canOpenStandardWorkspace = false,
  onOpenStandardWorkspace,
}) => {
  const t = translations[lang];
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [projects, setProjects] = useState<CompletedProject[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUserUid, setSelectedUserUid] = useState<string | null>(null);

  useEffect(() => {
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data() as Partial<UserProfile>;
            return {
              uid: data.uid || d.id,
              fullName: data.fullName || '',
              email: data.email || '',
              phone: data.phone || '',
              department: data.department || 'maintenance',
              role: data.role || 'supervisor',
              approvalStatus: data.approvalStatus,
              createdAt: data.createdAt,
            } as UserProfile;
          })
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setUsers(list);
        setLoadingUsers(false);
      },
      (err) => {
        setLoadingUsers(false);
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    );

    const unsubProjects = onSnapshot(
      query(collection(db, 'completedProjects'), limit(1000)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CompletedProject, 'id'>),
        }));
        setProjects(list);
        setLoadingProjects(false);
      },
      (err) => {
        setLoadingProjects(false);
        handleFirestoreError(err, OperationType.LIST, 'completedProjects');
      }
    );

    return () => {
      unsubUsers();
      unsubProjects();
    };
  }, []);

  // Build map of uploaded files keyed by uploader UID
  const filesByUserUid = useMemo(() => {
    const map = new Map<string, UploadedFileRecord[]>();
    for (const proj of projects) {
      if (!Array.isArray(proj.attachments) || proj.attachments.length === 0) continue;
      for (const att of proj.attachments) {
        const ownerUid = att.uploadedByUid || proj.loggedByUid;
        if (!ownerUid) continue;
        const record: UploadedFileRecord = {
          ...att,
          projectId: proj.id,
          contractNumber: proj.contractNumber,
          contractName: proj.contractName,
          department: proj.department,
          ownerUid,
        };
        const current = map.get(ownerUid) || [];
        current.push(record);
        map.set(ownerUid, current);
      }
    }
    // Sort each user's files newest first
    for (const [uid, list] of map.entries()) {
      list.sort((a, b) => toMillis(b.uploadedAtIso) - toMillis(a.uploadedAtIso));
      map.set(uid, list);
    }
    return map;
  }, [projects]);

  const totalUploadedFiles = useMemo(() => {
    let total = 0;
    for (const list of filesByUserUid.values()) total += list.length;
    return total;
  }, [filesByUserUid]);

  const usersWithFilesCount = useMemo(() => {
    let count = 0;
    for (const u of users) {
      if ((filesByUserUid.get(u.uid)?.length || 0) > 0) count += 1;
    }
    return count;
  }, [users, filesByUserUid]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const deptLabel = getDepartmentLabel(u.department, lang).toLowerCase();
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        deptLabel.includes(q)
      );
    });
  }, [users, searchQuery, lang]);

  const selectedUser = useMemo(
    () => (selectedUserUid ? users.find((u) => u.uid === selectedUserUid) || null : null),
    [users, selectedUserUid]
  );

  const selectedUserFiles = useMemo(
    () => (selectedUserUid ? filesByUserUid.get(selectedUserUid) || [] : []),
    [filesByUserUid, selectedUserUid]
  );

  const getRoleLabel = (role: UserProfile['role']): string => {
    if (role === 'admin') return t.adminRoleAdmin;
    if (role === 'senior_manager') return t.adminRoleSeniorManager;
    return t.adminRoleSupervisor;
  };

  const formatFileCount = (count: number): string => {
    if (count === 1) return t.adminFilesSingular;
    return `${count} ${t.adminFilesPlural}`;
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;
  const isLoading = loadingUsers || loadingProjects;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Admin Top Bar */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/HVAC_LOGO_NEW_90016b49.jpg"
              alt="HVAC Dajeej"
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain shrink-0"
            />
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-lg font-bold tracking-tight text-[#0A3D73] truncate">
                {t.brandName}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold uppercase tracking-wider bg-[#0A3D73] text-white rounded-md shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t.adminDashboardBadge}</span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canOpenStandardWorkspace && onOpenStandardWorkspace && (
              <button
                type="button"
                onClick={onOpenStandardWorkspace}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/25 rounded-lg transition-colors"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{t.adminSwitchToWorkspaceBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{t.switchLang}</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.signOutBtn}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Admin Identity Banner */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{t.adminDashboardTitle}</h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 rounded">
                <ShieldCheck className="w-3 h-3" />
                <span>ADMIN</span>
              </span>
            </div>
            <p className="text-sm text-slate-600">{t.adminDashboardSubtitle}</p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-xs space-y-0.5 shrink-0">
            <div className="font-semibold text-slate-800 font-mono" dir="ltr">
              {adminEmail || 'Admin Account'}
            </div>
            <div className="text-[11px] text-slate-500 font-mono" dir="ltr">
              UID: {adminUid}
            </div>
          </div>
        </section>

        {/* KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-4">
            <div className="w-11 h-11 rounded-lg bg-sky-50 border border-[#0A3D73]/20 flex items-center justify-center text-[#0A3D73] shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">{t.adminStatTotalUsers}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {isLoading ? '—' : users.length}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-4">
            <div className="w-11 h-11 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">{t.adminStatTotalFiles}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                {isLoading ? '—' : totalUploadedFiles}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-4">
            <div className="w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">{t.adminStatUsersWithFiles}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {isLoading ? '—' : usersWithFilesCount}
              </div>
            </div>
          </div>
        </section>

        {isLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3 text-sm text-slate-600">
            <Loader2 className="w-6 h-6 animate-spin text-[#0A3D73]" />
            <span>{t.loadingData}</span>
          </div>
        ) : selectedUser ? (
          /* Selected User's Uploaded Files View */
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedUserUid(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A3D73] hover:underline mb-1"
                >
                  <BackIcon className="w-3.5 h-3.5" />
                  <span>{t.adminBackToUsersBtn}</span>
                </button>
                <h2 className="text-lg font-bold text-slate-900 flex flex-wrap items-center gap-2">
                  <span>
                    {t.adminUserFilesTitle}{' '}
                    <span className="text-[#0A3D73]">
                      {selectedUser.fullName || selectedUser.email || selectedUser.uid}
                    </span>
                  </span>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-sky-100 text-[#0A3D73]">
                    {formatFileCount(selectedUserFiles.length)}
                  </span>
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {selectedUser.email || t.adminNotAvailable}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {formatDate(selectedUser.createdAt, lang, t.adminNotAvailable)}
                  </span>
                  <span>{getDepartmentLabel(selectedUser.department, lang)}</span>
                  <span className="font-mono text-[11px] text-slate-400" dir="ltr">
                    {selectedUser.uid}
                  </span>
                </div>
              </div>
            </div>

            {selectedUserFiles.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <FolderOpen className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-700">{t.adminNoFilesForUser}</p>
              </div>
            ) : (
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {selectedUserFiles.map((file, idx) => {
                  const isImg = isImageFile(file);
                  return (
                    <article
                      key={`${file.storagePath}-${idx}`}
                      className="border border-slate-200 rounded-xl overflow-hidden bg-white hover:border-[#0A3D73]/40 transition-colors flex flex-col"
                    >
                      {isImg ? (
                        <a
                          href={file.url}
                          target="_blank"
                          rel="noreferrer"
                          className="h-40 bg-slate-100 block overflow-hidden border-b border-slate-200"
                        >
                          <img
                            src={file.url}
                            alt={file.name}
                            className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                          />
                        </a>
                      ) : (
                        <div className="h-28 bg-sky-50/70 border-b border-slate-200 flex items-center justify-center text-[#0A3D73]">
                          <FileText className="w-10 h-10" />
                        </div>
                      )}

                      <div className="p-4 flex-1 flex flex-col gap-2.5 text-xs">
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold text-slate-900 break-all line-clamp-2">
                              {file.name}
                            </span>
                            {isImg ? (
                              <ImageIcon className="w-3.5 h-3.5 text-[#0A3D73] shrink-0 mt-0.5" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-[#0A3D73] shrink-0 mt-0.5" />
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-mono">{formatBytes(file.sizeBytes)}</span>
                            <span>•</span>
                            <span className="truncate">{file.contentType}</span>
                          </div>
                        </div>

                        <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 space-y-1 text-[11px]">
                          <div className="text-slate-500">
                            {t.adminAssociatedProjectLabel}:{' '}
                            <span className="font-mono font-bold text-[#0A3D73]">
                              #{file.contractNumber}
                            </span>{' '}
                            <span className="text-slate-800 font-semibold">
                              {file.contractName}
                            </span>
                          </div>
                          <div className="text-slate-500">
                            {t.adminUploadedOnLabel}:{' '}
                            <span className="font-mono text-slate-700" dir="ltr">
                              {formatDateTime(file.uploadedAtIso, lang, t.adminNotAvailable)}
                            </span>
                          </div>
                        </div>

                        <a
                          href={file.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-auto w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[#0A3D73] hover:bg-[#08315d] text-white text-xs font-semibold rounded-lg transition-colors"
                        >
                          <span>{t.openAttachmentBtn}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          /* All Users Table */
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">{t.adminStatTotalUsers}</h2>
                <span className="text-xs font-mono font-bold text-[#0A3D73] bg-sky-50 border border-[#0A3D73]/20 px-2.5 py-0.5 rounded">
                  {filteredUsers.length}
                </span>
              </div>

              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.adminSearchUsersPlaceholder}
                  className="w-full ps-9 pe-9 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0A3D73]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="p-1 text-slate-400 hover:text-slate-700 absolute end-2 top-1/2 -translate-y-1/2"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">{t.adminNoUsersFound}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-start">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-5 py-3 text-start">{t.adminColUser}</th>
                      <th className="px-5 py-3 text-start">{t.adminColEmail}</th>
                      <th className="px-5 py-3 text-start">{t.adminColCreatedAt}</th>
                      <th className="px-5 py-3 text-start">{t.adminColUploadedFiles}</th>
                      <th className="px-5 py-3 text-end"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredUsers.map((user) => {
                      const fileCount = filesByUserUid.get(user.uid)?.length || 0;
                      const isTargetAdmin = user.uid === adminUid;
                      return (
                        <tr
                          key={user.uid}
                          onClick={() => setSelectedUserUid(user.uid)}
                          className="hover:bg-sky-50/60 cursor-pointer transition-colors"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900">
                                {user.fullName || user.email || user.uid}
                              </span>
                              {isTargetAdmin && (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-[#0A3D73] text-white rounded">
                                  ADMIN
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span>{getRoleLabel(user.role)}</span>
                              <span>·</span>
                              <span>{getDepartmentLabel(user.department, lang)}</span>
                            </div>
                          </td>

                          <td className="px-5 py-3.5">
                            <div className="font-mono text-xs text-slate-800" dir="ltr">
                              {user.email || t.adminNotAvailable}
                            </div>
                            {user.phone && (
                              <div className="font-mono text-[11px] text-slate-500 mt-0.5" dir="ltr">
                                {user.phone}
                              </div>
                            )}
                          </td>

                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span className="text-xs font-mono text-slate-700" dir="ltr">
                              {formatDate(user.createdAt, lang, t.adminNotAvailable)}
                            </span>
                          </td>

                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-bold ${
                                fileCount > 0
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              <span>{fileCount}</span>
                            </span>
                          </td>

                          <td className="px-5 py-3.5 text-end whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedUserUid(user.uid);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0A3D73] bg-sky-50 hover:bg-sky-100 border border-[#0A3D73]/25 rounded-lg"
                            >
                              <span>{t.adminViewFilesBtn}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
};
