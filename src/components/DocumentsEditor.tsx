import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  FileCheck2,
  FileWarning,
  Image as ImageIcon,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ApplicationRecord,
  AttachmentRecord,
  AuditLogRecord,
  DocsMode,
  DocsModeAction,
  DocumentChecklistItem,
  GenderType,
  PersonRecord,
  PrintexDatabase,
} from '../types/hr';
import { compressImageToJpeg } from '../utils/imageCompression';
import {
  applicableDocumentItems,
  generateId,
  isMaleOnlyDoc,
} from '../utils/validation';
import { resolvePersonGender } from '../utils/printFormatters';
import {
  getApplicableDocItemsByNationality,
  storageService,
} from '../services/storageService';
import { AR } from '../strings/ar';

export type { DocsMode, DocsModeAction };
export { getApplicableDocItemsByNationality };

export function resolveDocsMode(
  current: DocsMode,
  action: DocsModeAction
): DocsMode {
  if (action === 'close') return 'closed';
  if (action === 'view') return current === 'view' ? 'closed' : 'view';
  if (action === 'edit') return current === 'edit' ? 'closed' : 'edit';
  return 'closed';
}

export const MAX_ATTACHMENT_INPUT_BYTES = 15 * 1024 * 1024;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;

export interface PendingAttachment {
  id: string;
  fileName: string;
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
}

export function sanitizeAttachmentFileName(rawName: string): string {
  const base = String(rawName || '')
    .split(/[\\/]/)
    .pop() || 'document.jpg';
  const cleaned = base
    .replace(/\.\.+/g, '.')
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  if (!cleaned) return 'document.jpg';
  return cleaned.slice(0, 120);
}

export function validateAttachmentImageFile(
  file: Pick<File, 'name' | 'type' | 'size'>
): string | null {
  const mime = String(file.type || '').trim().toLowerCase();
  const hasAllowedExt = ALLOWED_IMAGE_EXT_RE.test(String(file.name || '').trim());

  if (mime) {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      return `${AR.workflow.docsInvalidImageError} (${file.name})`;
    }
  } else if (!hasAllowedExt) {
    return `${AR.workflow.docsInvalidImageError} (${file.name})`;
  }

  if (typeof file.size === 'number' && file.size > MAX_ATTACHMENT_INPUT_BYTES) {
    return `${AR.workflow.docsMaxSizeError} (${file.name})`;
  }

  return null;
}

export interface NormalizeChecklistOptions {
  gender?: GenderType | string;
  maleOnlyDocLabels?: readonly string[];
}

export function normalizeDocumentsChecklist(
  documentItems: readonly string[],
  rawChecklist?: readonly DocumentChecklistItem[] | null,
  options?: NormalizeChecklistOptions
): DocumentChecklistItem[] {
  const sourceList = Array.isArray(rawChecklist) ? rawChecklist : [];
  const gender = options?.gender;
  const maleOnlySettings =
    options?.maleOnlyDocLabels !== undefined
      ? { maleOnlyDocLabels: options.maleOnlyDocLabels }
      : undefined;

  return documentItems.map((rawLabel, idx) => {
    const label = String(rawLabel || '').trim();
    const expectedKey = `doc_${idx}`;

    const matchedByLabel = sourceList.find(
      (item) => item && String(item.label || '').trim() === label
    );
    const matchedByKey =
      !matchedByLabel
        ? sourceList.find(
            (item) =>
              item &&
              item.key === expectedKey &&
              (!item.label || String(item.label).trim() === label)
          )
        : undefined;

    const matched = matchedByLabel || matchedByKey;
    const isFemaleMaleOnly =
      gender === 'أنثى' && isMaleOnlyDoc(label, maleOnlySettings);

    let status: DocumentChecklistItem['status'];
    if (isFemaleMaleOnly) {
      status = 'غير منطبق';
    } else if (!gender && matched?.status === 'غير منطبق') {
      status = 'غير منطبق';
    } else {
      status = matched?.status === 'موجود' ? 'موجود' : 'ناقص';
    }

    const note =
      typeof matched?.note === 'string' ? matched.note.slice(0, 200) : '';

    return {
      key: expectedKey,
      label,
      status,
      note,
    };
  });
}

export function summarizeDocumentsChanges(
  oldChecklist: readonly DocumentChecklistItem[],
  nextChecklist: readonly DocumentChecklistItem[],
  oldAttachments: readonly AttachmentRecord[],
  nextAttachments: readonly AttachmentRecord[]
): { changed: boolean; oldValue: string; newValue: string } {
  const changedLabels: Array<{ label: string; oldDesc: string; newDesc: string }> = [];

  for (let i = 0; i < nextChecklist.length; i += 1) {
    const nextItem = nextChecklist[i];
    const oldItem = oldChecklist.find(
      (o) => o.key === nextItem.key || o.label === nextItem.label
    );
    const oldStatus: DocumentChecklistItem['status'] =
      oldItem?.status === 'موجود'
        ? 'موجود'
        : oldItem?.status === 'غير منطبق'
          ? 'غير منطبق'
          : 'ناقص';
    const oldNote = (oldItem?.note || '').trim();
    const nextNote = nextItem.note.trim();

    if (oldStatus !== nextItem.status || oldNote !== nextNote) {
      changedLabels.push({
        label: nextItem.label,
        oldDesc: `${nextItem.label}: ${oldStatus}${oldNote ? ` (${oldNote})` : ''}`,
        newDesc: `${nextItem.label}: ${nextItem.status}${nextNote ? ` (${nextNote})` : ''}`,
      });
    }
  }

  const oldIds = new Set(oldAttachments.map((a) => a.id));
  const nextIds = new Set(nextAttachments.map((a) => a.id));
  const removedCount = oldAttachments.filter((a) => !nextIds.has(a.id)).length;
  const addedCount = nextAttachments.filter((a) => !oldIds.has(a.id)).length;

  const changed =
    changedLabels.length > 0 ||
    removedCount > 0 ||
    addedCount > 0 ||
    oldChecklist.length !== nextChecklist.length;

  const oldApplicable = oldChecklist.filter((c) => c.status !== 'غير منطبق');
  const nextApplicable = nextChecklist.filter((c) => c.status !== 'غير منطبق');
  const oldPresent = oldApplicable.filter((c) => c.status === 'موجود').length;
  const nextPresent = nextApplicable.filter((c) => c.status === 'موجود').length;

  const oldParts = [
    `مستوفى ${oldPresent}/${oldApplicable.length}`,
    `مرفقات ${oldAttachments.length}`,
  ];
  const newParts = [
    `مستوفى ${nextPresent}/${nextApplicable.length}`,
    `مرفقات ${nextAttachments.length}`,
  ];

  if (changedLabels.length > 0) {
    oldParts.push(
      changedLabels
        .slice(0, 3)
        .map((c) => c.oldDesc)
        .join('، ')
    );
    newParts.push(
      changedLabels
        .slice(0, 3)
        .map((c) => c.newDesc)
        .join('، ')
    );
    if (changedLabels.length > 3) {
      newParts.push(`+${changedLabels.length - 3} بند`);
    }
  }

  if (addedCount > 0) {
    newParts.push(`+${addedCount} مرفق`);
  }
  if (removedCount > 0) {
    newParts.push(`−${removedCount} مرفق`);
  }

  return {
    changed,
    oldValue: oldParts.join(' · '),
    newValue: newParts.join(' · '),
  };
}

type DeleteAttachmentFn = (payload: {
  relativePath: string;
  applicationId: string;
}) => Promise<{ ok: boolean; deleted: boolean; reason?: string }>;

export async function deleteAttachmentFileBridge(
  relativePath: string,
  applicationId: string
): Promise<{ ok: boolean; deleted: boolean; reason?: string }> {
  if (typeof window === 'undefined') {
    return { ok: true, deleted: false, reason: 'non-browser' };
  }
  const api = (
    window as unknown as {
      printexAPI?: { deleteAttachment?: DeleteAttachmentFn };
    }
  ).printexAPI;
  if (typeof api?.deleteAttachment === 'function') {
    return api.deleteAttachment({ relativePath, applicationId });
  }
  return { ok: true, deleted: false, reason: 'browser-mode' };
}

export function applyApplicationDocumentsUpdate(
  db: PrintexDatabase,
  input: {
    applicationId: string;
    checklist: DocumentChecklistItem[];
    nextAttachments: AttachmentRecord[];
  }
): { nextDb: PrintexDatabase; summary: { changed: boolean; oldValue: string; newValue: string } } {
  const app = db.applications.find((a) => a.id === input.applicationId);
  if (!app) {
    throw new Error('لم يتم العثور على طلب التوظيف المطلوب.');
  }

  const person = db.people.find((p) => p.id === app.personId);
  const applicableDocLabels = getApplicableDocItemsByNationality(person, db.settings);
  const checklistOptions: NormalizeChecklistOptions = {
    gender: person ? resolvePersonGender(person) : undefined,
    maleOnlyDocLabels: db.settings.maleOnlyDocLabels,
  };

  const normalizedOldChecklist = normalizeDocumentsChecklist(
    applicableDocLabels,
    app.documentsChecklist,
    checklistOptions
  );
  const normalizedNextChecklist = normalizeDocumentsChecklist(
    applicableDocLabels,
    input.checklist,
    checklistOptions
  ).map((item) => ({
    ...item,
    note: item.note.trim(),
  }));

  const oldAttachments = Array.isArray(app.attachments) ? app.attachments : [];
  const nextAttachments = [...input.nextAttachments];
  const summary = summarizeDocumentsChanges(
    normalizedOldChecklist,
    normalizedNextChecklist,
    oldAttachments,
    nextAttachments
  );

  const now = new Date().toISOString();
  const appLabel = `${person?.fullNameAr || 'متقدم'} (طلب ${app.applicationNumber})`;

  const auditEntry: AuditLogRecord | null = summary.changed
    ? {
        id: generateId(),
        entityType: 'application',
        entityId: app.id,
        entityLabel: appLabel,
        fieldName: AR.workflow.docsAuditFieldName,
        oldValue: summary.oldValue,
        newValue: summary.newValue,
        changedAt: now,
      }
    : null;

  const nextApplications = db.applications.map((item) =>
    item.id === app.id
      ? {
          ...item,
          documentsChecklist: normalizedNextChecklist,
          attachments: nextAttachments,
          updatedAt: now,
        }
      : item
  );

  return {
    nextDb: {
      ...db,
      lastModified: now,
      applications: nextApplications,
      auditLogs: auditEntry ? [...db.auditLogs, auditEntry] : db.auditLogs,
    },
    summary,
  };
}

export interface DocumentsEditorProps {
  documentItems: string[];
  checklist: DocumentChecklistItem[];
  onChecklistChange: (nextChecklist: DocumentChecklistItem[]) => void;
  gender?: GenderType | '';
  maleOnlyDocLabels?: readonly string[];
  existingAttachments?: AttachmentRecord[];
  markedForDeleteIds?: string[];
  onToggleDeleteExistingAttachment?: (attachmentId: string) => void;
  pendingAttachments: PendingAttachment[];
  onAddPendingAttachments: (added: PendingAttachment[]) => void;
  onRemovePendingAttachment: (pendingId: string) => void;
  isReadOnly?: boolean;
  isCompressing?: boolean;
  onCompressingChange?: (busy: boolean) => void;
  mode?: 'inline-wizard' | 'standalone-edit';
  title?: string;
  subtitle?: string;
  onSave?: () => Promise<void> | void;
  onCancel?: () => void;
  isSaving?: boolean;
  saveError?: string | null;
  saveSuccessMessage?: string | null;
  hasUnsavedChanges?: boolean;
}

export const DocumentsEditor: React.FC<DocumentsEditorProps> = ({
  documentItems,
  checklist,
  onChecklistChange,
  gender = '',
  maleOnlyDocLabels,
  existingAttachments = [],
  markedForDeleteIds = [],
  onToggleDeleteExistingAttachment,
  pendingAttachments,
  onAddPendingAttachments,
  onRemovePendingAttachment,
  isReadOnly = false,
  isCompressing: externalCompressing,
  onCompressingChange,
  mode = 'inline-wizard',
  title = AR.hiring.docsSectionTitle,
  subtitle = AR.hiring.docsCompressionHint,
  onSave,
  onCancel,
  isSaving = false,
  saveError = null,
  saveSuccessMessage = null,
  hasUnsavedChanges = false,
}) => {
  const [internalCompressing, setInternalCompressing] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [existingPreviews, setExistingPreviews] = useState<Record<string, string>>({});
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
    kind: 'existing' | 'pending';
    id: string;
    fileName: string;
  } | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{
    fileName: string;
    dataUrl: string;
  } | null>(null);

  const isCompressing = externalCompressing ?? internalCompressing;

  const setCompressingState = (busy: boolean) => {
    setInternalCompressing(busy);
    onCompressingChange?.(busy);
  };

  const maleOnlySettings = useMemo(
    () =>
      maleOnlyDocLabels !== undefined
        ? { maleOnlyDocLabels }
        : undefined,
    [maleOnlyDocLabels]
  );

  const normalizedChecklist = useMemo(
    () =>
      normalizeDocumentsChecklist(documentItems, checklist, {
        gender,
        maleOnlyDocLabels,
      }),
    [documentItems, checklist, gender, maleOnlyDocLabels]
  );

  const applicableChecklist = useMemo(
    () =>
      applicableDocumentItems(
        normalizedChecklist,
        gender,
        maleOnlySettings
      ).filter((item) => item.status !== 'غير منطبق'),
    [normalizedChecklist, gender, maleOnlySettings]
  );

  const markedDeleteSet = useMemo(
    () => new Set(markedForDeleteIds),
    [markedForDeleteIds]
  );

  const visibleExistingAttachments = useMemo(
    () => existingAttachments.filter((att) => !markedDeleteSet.has(att.id)),
    [existingAttachments, markedDeleteSet]
  );

  useEffect(() => {
    let cancelled = false;

    const loadPreviews = async () => {
      for (const att of visibleExistingAttachments) {
        if (existingPreviews[att.id]) continue;
        try {
          const dataUrl = await storageService.readAttachment(att.relativePath);
          if (!cancelled && dataUrl) {
            setExistingPreviews((prev) => ({
              ...prev,
              [att.id]: dataUrl,
            }));
          }
        } catch {
          // ignore unreadable thumbnail; user still sees metadata
        }
      }
    };

    loadPreviews();
    return () => {
      cancelled = true;
    };
  }, [visibleExistingAttachments, existingPreviews]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isReadOnly) return;
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setAttachmentError(null);
    setCompressingState(true);

    try {
      const results: PendingAttachment[] = [];
      for (const file of Array.from(files)) {
        const validationErr = validateAttachmentImageFile(file);
        if (validationErr) {
          throw new Error(validationErr);
        }
        const compressed = await compressImageToJpeg(file);
        results.push({
          id: generateId(),
          fileName: sanitizeAttachmentFileName(compressed.fileName),
          dataUrl: compressed.dataUrl,
          sizeBytes: compressed.sizeBytes,
          width: compressed.width,
          height: compressed.height,
        });
      }
      if (results.length > 0) {
        onAddPendingAttachments(results);
      }
    } catch (err) {
      setAttachmentError(
        err instanceof Error ? err.message : AR.hiring.errors.imageCompressFallback
      );
    } finally {
      setCompressingState(false);
      e.target.value = '';
    }
  };

  const isRowLocked = (item: DocumentChecklistItem): boolean =>
    (gender === 'أنثى' && isMaleOnlyDoc(item.label, maleOnlySettings)) ||
    item.status === 'غير منطبق';

  const handleUpdateItem = (
    idx: number,
    patch: Partial<Pick<DocumentChecklistItem, 'status' | 'note'>>
  ) => {
    if (isReadOnly) return;
    const current = normalizedChecklist[idx];
    if (!current || isRowLocked(current)) return;
    const next = normalizedChecklist.map((entry, i) =>
      i === idx ? { ...entry, ...patch } : entry
    );
    onChecklistChange(next);
  };

  const handleConfirmDelete = () => {
    if (isReadOnly || !confirmDeleteTarget) return;
    if (confirmDeleteTarget.kind === 'pending') {
      onRemovePendingAttachment(confirmDeleteTarget.id);
    } else {
      onToggleDeleteExistingAttachment?.(confirmDeleteTarget.id);
    }
    setConfirmDeleteTarget(null);
  };

  const totalAttachmentCount =
    visibleExistingAttachments.length + pendingAttachments.length;

  return (
    <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3.5">
      <div className="pb-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-xs font-semibold tabular-nums px-2.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
            {AR.hiring.docsPresentCountLabel}{' '}
            {applicableChecklist.filter((c) => c.status === 'موجود').length} /{' '}
            {applicableChecklist.length}
          </div>
          {mode === 'standalone-edit' && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded transition-colors"
            >
              {AR.workflow.docsCloseEditButton}
            </button>
          )}
        </div>
      </div>

      {isReadOnly && mode === 'standalone-edit' && (
        <div className="px-3 py-2 bg-slate-100 border border-slate-300 rounded text-xs font-semibold text-slate-700 flex items-center gap-2">
          <FileWarning className="w-4 h-4 text-slate-600 shrink-0" />
          <span>{AR.workflow.docsReadOnlyNotice}</span>
        </div>
      )}

      <div className="overflow-x-auto border border-slate-200 rounded">
        <table className="w-full text-xs text-right">
          <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
            <tr>
              <th className="px-3 py-2 font-semibold w-1/3">
                {AR.hiring.docsTableColDoc}
              </th>
              <th className="px-3 py-2 font-semibold w-40">
                {AR.hiring.docsTableColStatus}
              </th>
              <th className="px-3 py-2 font-semibold">
                {AR.hiring.docsTableColNote}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {normalizedChecklist.map((item, idx) => {
              const locked = isRowLocked(item);
              return (
                <tr
                  key={item.key}
                  className={
                    locked
                      ? 'bg-slate-100 text-slate-500'
                      : 'hover:bg-slate-50'
                  }
                >
                  <td
                    className={`px-3 py-1.5 font-medium ${
                      locked ? 'text-slate-500' : 'text-slate-800'
                    }`}
                  >
                    {item.label}
                  </td>
                  <td className="px-3 py-1.5">
                    {locked ? (
                      <div className="flex flex-col items-start gap-1">
                        <span className="inline-block px-2 py-0.5 text-[11px] font-semibold rounded border bg-slate-200 text-slate-600 border-slate-300">
                          {AR.hiring.docStatusNotApplicableFemale}
                        </span>
                        <div className="inline-flex p-0.5 bg-slate-200/70 rounded border border-slate-300 opacity-50">
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            className="px-2 py-0.5 text-[10px] font-semibold rounded text-slate-500 cursor-not-allowed"
                          >
                            {AR.hiring.docStatusPresent}
                          </button>
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            className="px-2 py-0.5 text-[10px] font-semibold rounded text-slate-500 cursor-not-allowed"
                          >
                            {AR.hiring.docStatusMissing}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="inline-flex p-0.5 bg-slate-100 rounded border border-slate-200">
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleUpdateItem(idx, { status: 'موجود' })}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors disabled:opacity-60 ${
                            item.status === 'موجود'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {AR.hiring.docStatusPresent}
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleUpdateItem(idx, { status: 'ناقص' })}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors disabled:opacity-60 ${
                            item.status === 'ناقص'
                              ? 'bg-amber-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {AR.hiring.docStatusMissing}
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      disabled={isReadOnly || locked}
                      value={item.note}
                      onChange={(e) => handleUpdateItem(idx, { note: e.target.value })}
                      placeholder={
                        locked
                          ? AR.hiring.docStatusNotApplicableFemale
                          : AR.hiring.docNotePlaceholder
                      }
                      className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-[#14476B] bg-slate-50 border border-slate-300 rounded transition-colors ${
              isReadOnly || isCompressing
                ? 'opacity-60 cursor-not-allowed'
                : 'hover:bg-slate-100 cursor-pointer'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>
              {isCompressing
                ? AR.hiring.compressingImagesButton
                : AR.hiring.attachImagesButton}
            </span>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              multiple
              disabled={isCompressing || isReadOnly}
              onChange={handleFilesSelected}
              className="hidden"
            />
          </label>
          {totalAttachmentCount > 0 && (
            <span className="text-xs text-slate-600 tabular-nums">
              {AR.hiring.attachedCountLabel} {totalAttachmentCount}
            </span>
          )}
        </div>

        {attachmentError && (
          <p className="text-xs font-medium text-red-700">{attachmentError}</p>
        )}

        {confirmDeleteTarget && !isReadOnly && (
          <div className="p-2.5 bg-red-50 border border-red-300 rounded flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-red-950">
              {AR.workflow.docsDeleteConfirmPrefix} «{confirmDeleteTarget.fileName}»؟
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-3 py-1 font-semibold text-white bg-red-700 hover:bg-red-800 rounded transition-colors"
              >
                {AR.workflow.docsDeleteConfirmButton}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-2.5 py-1 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded transition-colors"
              >
                {AR.common.cancel}
              </button>
            </div>
          </div>
        )}

        {(visibleExistingAttachments.length > 0 || pendingAttachments.length > 0) && (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
            {visibleExistingAttachments.map((att) => {
              const previewUrl = existingPreviews[att.id];
              return (
                <div
                  key={att.id}
                  className="border border-slate-200 rounded overflow-hidden bg-slate-50"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (previewUrl) {
                        setPreviewTarget({
                          fileName: att.fileName,
                          dataUrl: previewUrl,
                        });
                      }
                    }}
                    className="w-full aspect-[4/3] bg-slate-100 overflow-hidden flex items-center justify-center relative group"
                    title={AR.workflow.docsPreviewTitle}
                  >
                    {previewUrl ? (
                      <>
                        <img
                          src={previewUrl}
                          alt={att.fileName}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/20 flex items-center justify-center transition-colors">
                          <Eye className="w-4 h-4 text-white opacity-0 group-hover:opacity-100" />
                        </span>
                      </>
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-400" />
                    )}
                  </button>
                  <div className="p-1.5 flex items-center justify-between gap-1.5 text-[11px]">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800">
                        {att.fileName}
                      </div>
                      <div className="text-slate-500 tabular-nums">
                        {Math.round(att.sizeBytes / 1024)} {AR.hiring.kbUnit}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() =>
                        setConfirmDeleteTarget({
                          kind: 'existing',
                          id: att.id,
                          fileName: att.fileName,
                        })
                      }
                      className="p-1 text-slate-400 hover:text-red-700 disabled:opacity-40 disabled:pointer-events-none transition-colors shrink-0"
                      title={AR.hiring.removeAttachmentTitle}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {pendingAttachments.map((att) => (
              <div
                key={att.id}
                className="border border-sky-200 rounded overflow-hidden bg-sky-50/40"
              >
                <button
                  type="button"
                  onClick={() =>
                    setPreviewTarget({
                      fileName: att.fileName,
                      dataUrl: att.dataUrl,
                    })
                  }
                  className="w-full aspect-[4/3] bg-slate-100 overflow-hidden flex items-center justify-center relative group"
                  title={AR.workflow.docsPreviewTitle}
                >
                  <img
                    src={att.dataUrl}
                    alt={att.fileName}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/20 flex items-center justify-center transition-colors">
                    <Eye className="w-4 h-4 text-white opacity-0 group-hover:opacity-100" />
                  </span>
                </button>
                <div className="p-1.5 flex items-center justify-between gap-1.5 text-[11px]">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800">
                      {att.fileName}
                    </div>
                    <div className="text-slate-500 tabular-nums">
                      {Math.round(att.sizeBytes / 1024)} {AR.hiring.kbUnit} · {att.width}×
                      {att.height}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() =>
                      setConfirmDeleteTarget({
                        kind: 'pending',
                        id: att.id,
                        fileName: att.fileName,
                      })
                    }
                    className="p-1 text-slate-400 hover:text-red-700 disabled:opacity-40 disabled:pointer-events-none transition-colors shrink-0"
                    title={AR.hiring.removeAttachmentTitle}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {mode === 'standalone-edit' && (
        <div className="pt-2 border-t border-slate-200 space-y-2">
          {saveError && (
            <p className="text-xs font-semibold text-red-700">{saveError}</p>
          )}
          {saveSuccessMessage && (
            <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{saveSuccessMessage}</span>
            </div>
          )}

          {!isReadOnly && onSave && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!hasUnsavedChanges && (
                <span
                  data-docs-save-hint="true"
                  className="text-[11px] text-slate-500"
                >
                  {AR.workflow.docsSaveDisabledHint}
                </span>
              )}
              {onCancel && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={onCancel}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded transition-colors"
                >
                  {AR.common.cancel}
                </button>
              )}
              <button
                type="button"
                disabled={isSaving || isCompressing || !hasUnsavedChanges}
                onClick={onSave}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? AR.common.saving : AR.workflow.docsSaveButton}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {previewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-3xl max-h-[90vh] bg-white border border-slate-300 rounded-md shadow-xl flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 truncate">
                {AR.workflow.docsPreviewTitle}: {previewTarget.fileName}
              </span>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-slate-100">
              <img
                src={previewTarget.dataUrl}
                alt={previewTarget.fileName}
                className="max-w-full max-h-[75vh] object-contain rounded border border-slate-300 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export interface ApplicationDocsCardProps {
  db: PrintexDatabase;
  application: ApplicationRecord;
  person: PersonRecord;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  mode?: DocsMode;
  initialDocsMode?: DocsMode;
  onModeAction?: (action: DocsModeAction) => void;
  showViewButton?: boolean;
  onPreviewAttachment?: (attachment: AttachmentRecord) => void;
}

export const ApplicationDocsCard: React.FC<ApplicationDocsCardProps> = ({
  db,
  application,
  person,
  isReadOnly,
  onCommitDatabase,
  mode: controlledMode,
  initialDocsMode = 'closed',
  onModeAction,
  showViewButton = true,
  onPreviewAttachment,
}) => {
  const [internalMode, setInternalMode] = useState<DocsMode>(initialDocsMode);
  const mode: DocsMode = controlledMode ?? internalMode;

  const personGender = resolvePersonGender(person);
  const applicableDocLabels = useMemo(
    () => getApplicableDocItemsByNationality(person, db.settings),
    [
      person.nationalityType,
      db.settings.documentItems,
      db.settings.foreignDocumentItems,
    ]
  );

  const normalizedChecklist = useMemo(
    () =>
      normalizeDocumentsChecklist(applicableDocLabels, application.documentsChecklist, {
        gender: personGender,
        maleOnlyDocLabels: db.settings.maleOnlyDocLabels,
      }),
    [
      applicableDocLabels,
      application.documentsChecklist,
      personGender,
      db.settings.maleOnlyDocLabels,
    ]
  );

  const applicableChecklist = useMemo(
    () =>
      applicableDocumentItems(normalizedChecklist, personGender, db.settings).filter(
        (item) => item.status !== 'غير منطبق'
      ),
    [normalizedChecklist, personGender, db.settings]
  );

  const presentCount = useMemo(
    () => applicableChecklist.filter((item) => item.status === 'موجود').length,
    [applicableChecklist]
  );

  const attachments = useMemo(
    () => (Array.isArray(application.attachments) ? application.attachments : []),
    [application.attachments]
  );

  const [draftChecklist, setDraftChecklist] = useState<DocumentChecklistItem[]>(
    () => normalizedChecklist
  );
  const [markedForDeleteIds, setMarkedForDeleteIds] = useState<string[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [viewPreview, setViewPreview] = useState<{
    fileName: string;
    dataUrl: string;
  } | null>(null);
  const [viewPreviewError, setViewPreviewError] = useState<string | null>(null);

  useEffect(() => {
    setDraftChecklist(normalizedChecklist);
    if (mode !== 'edit') {
      setMarkedForDeleteIds([]);
      setPendingAttachments([]);
      setSaveError(null);
      setSavedMsg(null);
    }
  }, [mode, normalizedChecklist]);

  useEffect(() => {
    setMarkedForDeleteIds([]);
    setPendingAttachments([]);
    setSaveError(null);
    setSavedMsg(null);
    setViewPreview(null);
    setViewPreviewError(null);
  }, [application.id]);

  useEffect(() => {
    if (controlledMode === undefined) {
      setInternalMode(initialDocsMode);
    }
  }, [application.id, initialDocsMode, controlledMode]);

  const resetDraft = () => {
    setDraftChecklist(normalizedChecklist);
    setMarkedForDeleteIds([]);
    setPendingAttachments([]);
    setSaveError(null);
    setSavedMsg(null);
  };

  const dispatchAction = (action: DocsModeAction) => {
    const nextMode = resolveDocsMode(mode, action);
    if (mode === 'edit' || nextMode === 'edit') {
      resetDraft();
    }
    if (onModeAction) {
      onModeAction(action);
    } else {
      setInternalMode(nextMode);
    }
  };

  const hasUnsavedChanges = useMemo(() => {
    if (markedForDeleteIds.length > 0 || pendingAttachments.length > 0) {
      return true;
    }
    const normalizedDraft = normalizeDocumentsChecklist(
      applicableDocLabels,
      draftChecklist,
      {
        gender: personGender,
        maleOnlyDocLabels: db.settings.maleOnlyDocLabels,
      }
    ).map((item) => ({
      ...item,
      note: item.note.trim(),
    }));
    return summarizeDocumentsChanges(
      normalizedChecklist,
      normalizedDraft,
      attachments,
      attachments
    ).changed;
  }, [
    markedForDeleteIds,
    pendingAttachments,
    applicableDocLabels,
    draftChecklist,
    personGender,
    db.settings.maleOnlyDocLabels,
    normalizedChecklist,
    attachments,
  ]);

  const handleSave = async () => {
    if (isReadOnly || isSaving || isCompressing) return;
    setIsSaving(true);
    setSaveError(null);
    setSavedMsg(null);
    try {
      const now = new Date().toISOString();
      const markedSet = new Set(markedForDeleteIds);
      const remainingExisting = attachments.filter((att) => !markedSet.has(att.id));
      const toRemove = attachments.filter((att) => markedSet.has(att.id));

      const newlySaved: AttachmentRecord[] = [];
      for (const pending of pendingAttachments) {
        const stored = await storageService.saveAttachment(
          pending.fileName,
          pending.dataUrl
        );
        newlySaved.push({
          id: pending.id,
          fileName: pending.fileName,
          relativePath: stored.relativePath,
          mimeType: 'image/jpeg',
          sizeBytes: stored.sizeBytes,
          addedAt: now,
        });
      }

      const remainingPathSet = new Set(
        remainingExisting.map((att) => att.relativePath)
      );
      for (const removedAtt of toRemove) {
        if (!remainingPathSet.has(removedAtt.relativePath)) {
          await deleteAttachmentFileBridge(removedAtt.relativePath, application.id);
        }
      }

      const nextAttachments = [...remainingExisting, ...newlySaved];
      const { nextDb } = applyApplicationDocumentsUpdate(db, {
        applicationId: application.id,
        checklist: draftChecklist,
        nextAttachments,
      });
      await onCommitDatabase(nextDb);

      setPendingAttachments([]);
      setMarkedForDeleteIds([]);
      setSavedMsg(AR.workflow.docsSavedNotice);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : AR.hiring.errors.saveFallback
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenAttachment = async (att: AttachmentRecord) => {
    if (onPreviewAttachment) {
      onPreviewAttachment(att);
      return;
    }
    setViewPreviewError(null);
    try {
      const dataUrl = await storageService.readAttachment(att.relativePath);
      if (!dataUrl) {
        setViewPreviewError(
          `${AR.people.profile.attachmentNotFoundPrefix} ${att.fileName}`
        );
        return;
      }
      setViewPreview({ fileName: att.fileName, dataUrl });
    } catch {
      setViewPreviewError(
        `${AR.people.profile.attachmentNotFoundPrefix} ${att.fileName}`
      );
    }
  };

  const isForeign = person.nationalityType === 'foreign';

  return (
    <div
      data-docs-card="true"
      data-application-id={application.id}
      data-docs-mode={mode}
      className="bg-white border border-slate-300 rounded-md p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <FileCheck2 className="w-4 h-4 text-[#14476B] shrink-0" />
          <h4 className="font-bold text-slate-900">{AR.workflow.docsCardTitle}</h4>
          <span className="px-2 py-0.5 text-[11px] font-semibold rounded border border-slate-200 bg-slate-100 text-slate-700">
            {isForeign ? AR.workflow.docsForeignBadge : AR.workflow.docsEgyptianBadge}
          </span>
          <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
            ({presentCount}/{applicableChecklist.length}) ·{' '}
            {AR.people.profile.toggleAttachmentsPrefix} ({attachments.length})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showViewButton && (
            <button
              type="button"
              data-docs-toggle="view"
              onClick={() => dispatchAction('view')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border transition-colors ${
                mode === 'view'
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>
                {mode === 'view'
                  ? AR.workflow.docsHideViewButton
                  : AR.workflow.docsViewButton}
              </span>
            </button>
          )}
          {!isReadOnly && (
            <button
              type="button"
              data-docs-toggle="edit"
              onClick={() => dispatchAction('edit')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border transition-colors ${
                mode === 'edit'
                  ? 'bg-[#14476B] text-white border-[#14476B]'
                  : 'bg-slate-50 text-[#14476B] border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>
                {mode === 'edit'
                  ? AR.workflow.docsCloseEditButton
                  : AR.workflow.docsEditButton}
              </span>
            </button>
          )}
        </div>
      </div>

      {mode === 'view' && (
        <div
          data-docs-view="true"
          className="pt-2 border-t border-slate-200 space-y-2.5"
        >
          {viewPreviewError && (
            <div className="p-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
              {viewPreviewError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-xs">
            {normalizedChecklist.map((doc) => {
              const isFemaleNotApplicable =
                (personGender === 'أنثى' && isMaleOnlyDoc(doc.label, db.settings)) ||
                doc.status === 'غير منطبق';
              return (
                <div
                  key={doc.key}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1 border rounded ${
                    isFemaleNotApplicable
                      ? 'bg-slate-100 border-slate-200 text-slate-500'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <span
                    className={`truncate ${
                      isFemaleNotApplicable ? 'text-slate-500' : 'text-slate-800'
                    }`}
                  >
                    {doc.label}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 text-[11px] font-semibold rounded border shrink-0 ${
                      isFemaleNotApplicable
                        ? 'bg-slate-200 text-slate-600 border-slate-300'
                        : doc.status === 'موجود'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {isFemaleNotApplicable
                      ? AR.hiring.docStatusNotApplicableFemale
                      : doc.status}
                    {!isFemaleNotApplicable && doc.note ? ` (${doc.note})` : ''}
                  </span>
                </div>
              );
            })}
          </div>

          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <button
                  key={att.id}
                  type="button"
                  onClick={() => handleOpenAttachment(att)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#14476B] bg-slate-50 border border-slate-300 rounded hover:bg-slate-100 transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{att.fileName}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'edit' && (
        <div data-docs-edit="true" className="pt-2 border-t border-slate-200">
          <DocumentsEditor
            mode="standalone-edit"
            title={AR.workflow.docsEditButton}
            documentItems={applicableDocLabels}
            checklist={draftChecklist}
            onChecklistChange={(nextChecklist) => {
              setDraftChecklist(nextChecklist);
              setSavedMsg(null);
              setSaveError(null);
            }}
            gender={personGender || ''}
            maleOnlyDocLabels={db.settings.maleOnlyDocLabels}
            existingAttachments={attachments}
            markedForDeleteIds={markedForDeleteIds}
            onToggleDeleteExistingAttachment={(attachmentId) => {
              setMarkedForDeleteIds((prev) =>
                prev.includes(attachmentId) ? prev : [...prev, attachmentId]
              );
              setSavedMsg(null);
              setSaveError(null);
            }}
            pendingAttachments={pendingAttachments}
            onAddPendingAttachments={(added) => {
              setPendingAttachments((prev) => [...prev, ...added]);
              setSavedMsg(null);
              setSaveError(null);
            }}
            onRemovePendingAttachment={(pendingId) => {
              setPendingAttachments((prev) =>
                prev.filter((item) => item.id !== pendingId)
              );
              setSavedMsg(null);
              setSaveError(null);
            }}
            isReadOnly={isReadOnly}
            isCompressing={isCompressing}
            onCompressingChange={setIsCompressing}
            onSave={handleSave}
            onCancel={() => dispatchAction('close')}
            isSaving={isSaving}
            saveError={saveError}
            saveSuccessMessage={savedMsg}
            hasUnsavedChanges={hasUnsavedChanges}
          />
        </div>
      )}

      {viewPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-3xl max-h-[90vh] bg-white border border-slate-300 rounded-md shadow-xl flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 truncate">
                {AR.workflow.docsPreviewTitle}: {viewPreview.fileName}
              </span>
              <button
                type="button"
                onClick={() => setViewPreview(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-slate-100">
              <img
                src={viewPreview.dataUrl}
                alt={viewPreview.fileName}
                className="max-w-full max-h-[75vh] object-contain rounded border border-slate-300 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
