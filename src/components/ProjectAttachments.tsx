import React, { useRef, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ACCEPTED_ATTACHMENT_EXTENSIONS,
  deleteStorageAttachment,
  uploadProjectAttachment,
} from '../firebase';
import { translations } from '../i18n';
import { DepartmentId, Language, ProjectAttachment, SCHEMA_LIMITS } from '../types';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isImageAttachment(att: ProjectAttachment): boolean {
  if ((att.contentType || '').toLowerCase().startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(att.name || '');
}

interface UploadingItem {
  id: string;
  name: string;
  progress: number;
}

interface ProjectAttachmentsUploaderProps {
  lang: Language;
  department: DepartmentId;
  uploadedByUid: string;
  attachments: ProjectAttachment[];
  onChange: (next: ProjectAttachment[]) => void;
  onUploadingChange?: (isUploading: boolean) => void;
  deleteImmediatelyOnRemove?: boolean;
  compact?: boolean;
}

export const ProjectAttachmentsUploader: React.FC<ProjectAttachmentsUploaderProps> = ({
  lang,
  department,
  uploadedByUid,
  attachments,
  onChange,
  onUploadingChange,
  deleteImmediatelyOnRemove = true,
  compact = false,
}) => {
  const t = translations[lang];
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploads, setUploads] = useState<UploadingItem[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const mapUploadError = (err: unknown): string => {
    const code =
      (err as { code?: string })?.code ||
      (err instanceof Error ? err.message : '');
    if (code.includes('storage/file-too-large')) return t.attachmentsTooLarge;
    if (code.includes('storage/invalid-file-type')) return t.attachmentsInvalidType;
    if (code.includes('storage/unauthorized') || code.includes('permission-denied')) {
      return t.attachmentsPermissionError;
    }
    return t.attachmentsUploadFailed;
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (files.length === 0) return;

    setErrorMsg('');
    const remainingSlots = SCHEMA_LIMITS.maxProjectAttachments - attachments.length;
    if (remainingSlots <= 0) {
      setErrorMsg(t.attachmentsMaxReached);
      return;
    }

    const slice = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setErrorMsg(t.attachmentsMaxReached);
    }

    onUploadingChange?.(true);
    let current = [...attachments];

    try {
      for (const file of slice) {
        const tempId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        setUploads((prev) => [...prev, { id: tempId, name: file.name, progress: 0 }]);

        try {
          const uploaded = await uploadProjectAttachment({
            file,
            department,
            uploadedByUid,
            onProgress: (percent) => {
              setUploads((prev) =>
                prev.map((u) => (u.id === tempId ? { ...u, progress: percent } : u))
              );
            },
          });
          current = [...current, uploaded];
          onChange(current);
        } catch (err) {
          setErrorMsg(mapUploadError(err));
        } finally {
          setUploads((prev) => prev.filter((u) => u.id !== tempId));
        }
      }
    } finally {
      onUploadingChange?.(false);
    }
  };

  const handleRemove = async (att: ProjectAttachment) => {
    setErrorMsg('');
    onChange(attachments.filter((item) => item.storagePath !== att.storagePath));
    if (deleteImmediatelyOnRemove) {
      try {
        await deleteStorageAttachment(att.storagePath);
      } catch (err) {
        setErrorMsg(mapUploadError(err));
      }
    }
  };

  const isUploading = uploads.length > 0;
  const maxReached = attachments.length >= SCHEMA_LIMITS.maxProjectAttachments;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-[#0A3D73]" />
          <span>{t.attachmentsLabel}</span>
        </label>
        <span className="text-[11px] font-mono text-slate-500">
          {attachments.length}/{SCHEMA_LIMITS.maxProjectAttachments}
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_ATTACHMENT_EXTENSIONS}
        onChange={handleFilesSelected}
        className="hidden"
      />

      <button
        type="button"
        disabled={maxReached || isUploading}
        onClick={() => fileInputRef.current?.click()}
        className={`w-full inline-flex items-center justify-center gap-2 ${
          compact ? 'py-2 px-3 text-xs' : 'py-2.5 px-4 text-xs sm:text-sm'
        } bg-slate-50 hover:bg-sky-50 disabled:opacity-60 border border-dashed border-[#0A3D73]/50 text-[#0A3D73] font-semibold rounded-lg transition-colors`}
      >
        {isUploading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Upload className="w-4 h-4" />
        )}
        <span>{isUploading ? t.attachmentsUploading : t.attachmentsUploadBtn}</span>
      </button>

      <p className="text-[11px] text-slate-500">{t.attachmentsHint}</p>

      {uploads.length > 0 && (
        <div className="space-y-1.5">
          {uploads.map((u) => (
            <div
              key={u.id}
              className="p-2 bg-sky-50/70 border border-[#0A3D73]/20 rounded-lg space-y-1"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-slate-800">{u.name}</span>
                <span className="font-mono font-bold text-[#0A3D73] shrink-0">
                  {u.progress}%
                </span>
              </div>
              <div className="h-1.5 bg-white rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0A3D73] transition-all duration-150"
                  style={{ width: `${Math.max(4, u.progress)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed">
          {errorMsg}
        </div>
      )}

      {attachments.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {attachments.map((att) => {
            const isImg = isImageAttachment(att);
            return (
              <div
                key={att.storagePath}
                className="p-2 bg-white border border-slate-200 rounded-lg flex items-center gap-2.5 min-w-0"
              >
                {isImg ? (
                  <a
                    href={att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="w-10 h-10 rounded-md overflow-hidden bg-slate-100 border border-slate-200 shrink-0 block"
                  >
                    <img
                      src={att.url}
                      alt={att.name}
                      className="w-full h-full object-cover"
                    />
                  </a>
                ) : (
                  <div className="w-10 h-10 rounded-md bg-sky-50 border border-[#0A3D73]/20 flex items-center justify-center text-[#0A3D73] shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <a
                    href={att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-xs font-semibold text-slate-900 hover:text-[#0A3D73] truncate"
                  >
                    {att.name}
                  </a>
                  <div className="text-[11px] font-mono text-slate-500">
                    {formatBytes(att.sizeBytes)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemove(att)}
                  aria-label={t.attachmentsRemoveBtn}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ProjectAttachmentsListProps {
  lang: Language;
  attachments?: ProjectAttachment[];
  compact?: boolean;
}

export const ProjectAttachmentsList: React.FC<ProjectAttachmentsListProps> = ({
  lang,
  attachments,
  compact = false,
}) => {
  const t = translations[lang];
  if (!Array.isArray(attachments) || attachments.length === 0) return null;

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
        <Paperclip className="w-3.5 h-3.5 text-[#0A3D73]" />
        <span>
          {t.attachmentsCountLabel} ({attachments.length})
        </span>
      </div>
      <div className={compact ? 'flex flex-wrap gap-1.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-2'}>
        {attachments.map((att, idx) => {
          const isImg = isImageAttachment(att);
          if (compact) {
            return (
              <a
                key={`${att.storagePath}-${idx}`}
                href={att.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-2 py-1 bg-white hover:bg-sky-50 border border-slate-200 hover:border-[#0A3D73]/40 rounded-md text-[11px] font-medium text-slate-800 max-w-[200px]"
              >
                {isImg ? (
                  <ImageIcon className="w-3 h-3 text-[#0A3D73] shrink-0" />
                ) : (
                  <FileText className="w-3 h-3 text-[#0A3D73] shrink-0" />
                )}
                <span className="truncate">{att.name}</span>
                <ExternalLink className="w-2.5 h-2.5 text-slate-400 shrink-0" />
              </a>
            );
          }

          return (
            <a
              key={`${att.storagePath}-${idx}`}
              href={att.url}
              target="_blank"
              rel="noreferrer"
              className="p-2 bg-white hover:bg-sky-50/70 border border-slate-200 hover:border-[#0A3D73]/30 rounded-lg flex items-center gap-2.5 min-w-0 transition-colors"
            >
              {isImg ? (
                <div className="w-11 h-11 rounded-md overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                  <img
                    src={att.url}
                    alt={att.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-11 h-11 rounded-md bg-sky-50 border border-[#0A3D73]/20 flex items-center justify-center text-[#0A3D73] shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {att.name}
                </div>
                <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                  <span className="font-mono">{formatBytes(att.sizeBytes)}</span>
                  <span className="text-[#0A3D73] font-semibold inline-flex items-center gap-0.5">
                    {t.openAttachmentBtn}
                    <ExternalLink className="w-2.5 h-2.5" />
                  </span>
                </div>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
};
