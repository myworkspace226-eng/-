import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Paperclip,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PrintexDatabase, TrashedItem } from '../types/hr';
import {
  formatTrashedCodeDisplay,
  hardDeleteTrashItem,
  listTrashItems,
  restoreFromTrash,
} from '../services/hrOperations';
import { storageService } from '../services/storageService';
import { formatDateTimeArabic } from '../utils/validation';
import { AR } from '../strings/ar';

export interface DeleteConfirmationModalProps {
  isOpen: boolean;
  kind: 'person' | 'application';
  summaryLine: string;
  periodsWarningText?: string;
  confirmPrompt: string;
  requiredMatchValue: string;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
}

export const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  isOpen,
  kind,
  summaryLine,
  periodsWarningText,
  confirmPrompt,
  requiredMatchValue,
  isSubmitting,
  errorMessage,
  onCancel,
  onConfirm,
}) => {
  const [typedValue, setTypedValue] = useState('');
  const [reasonInput, setReasonInput] = useState('');

  useEffect(() => {
    setTypedValue('');
    setReasonInput('');
  }, [isOpen, requiredMatchValue]);

  if (!isOpen) return null;

  const isExactMatch =
    Boolean(requiredMatchValue) && typedValue === requiredMatchValue;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isExactMatch || isSubmitting) return;
    await onConfirm(reasonInput.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg bg-white border border-red-300 rounded-md shadow-xl overflow-hidden"
      >
        <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex items-center justify-between">
          <div className="flex items-center gap-2 text-red-900">
            <Trash2 className="w-4 h-4 text-red-700 shrink-0" />
            <h3 className="text-sm font-bold">
              {kind === 'person'
                ? AR.people.profile.deleteModal.personTitle
                : AR.people.profile.deleteModal.appTitle}
            </h3>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-40"
            aria-label={AR.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5 text-xs">
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded font-bold text-slate-900">
            {summaryLine}
          </div>

          {periodsWarningText && (
            <div className="p-3 bg-red-50 border border-red-300 rounded text-red-900 font-semibold leading-relaxed">
              {periodsWarningText}
            </div>
          )}

          <p className="text-slate-600 leading-relaxed">
            {AR.people.profile.deleteModal.trashNotice}
          </p>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {AR.people.profile.deleteModal.reasonLabel}
            </label>
            <input
              type="text"
              value={reasonInput}
              disabled={isSubmitting}
              onChange={(e) => setReasonInput(e.target.value)}
              placeholder={AR.people.profile.deleteModal.reasonPlaceholder}
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-red-600"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-800">
              {confirmPrompt}{' '}
              <span className="font-mono ltr-field px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-slate-900 select-all">
                {requiredMatchValue}
              </span>
            </label>
            <input
              type="text"
              autoFocus
              value={typedValue}
              disabled={isSubmitting}
              onChange={(e) => setTypedValue(e.target.value)}
              placeholder={requiredMatchValue}
              className={`w-full px-3 py-1.5 text-sm font-mono ltr-field text-right border rounded focus:outline-none ${
                typedValue.length > 0 && !isExactMatch
                  ? 'border-red-400 focus:border-red-600 bg-red-50/30'
                  : isExactMatch
                    ? 'border-emerald-500 focus:border-emerald-600 bg-emerald-50/20'
                    : 'border-slate-300 focus:border-[#14476B]'
              }`}
            />
            {!isExactMatch && (
              <p className="text-[11px] text-slate-500">
                {AR.people.profile.deleteModal.confirmMismatchHint}
              </p>
            )}
          </div>

          {errorMessage && (
            <p className="text-xs font-semibold text-red-700">{errorMessage}</p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onCancel}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
            >
              {AR.common.cancel}
            </button>
            <button
              type="submit"
              disabled={!isExactMatch || isSubmitting}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-40 disabled:cursor-not-allowed rounded transition-colors"
            >
              {isSubmitting
                ? AR.common.saving
                : AR.people.profile.deleteModal.confirmDeleteButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface TrashSectionProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
}

type TrashTypeFilter = 'all' | 'person' | 'application';

export const TrashSection: React.FC<TrashSectionProps> = ({
  db,
  isReadOnly,
  onCommitDatabase,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TrashTypeFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [hardDeleteTarget, setHardDeleteTarget] = useState<TrashedItem | null>(
    null
  );

  const trashItems = useMemo(() => listTrashItems(db), [db]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qNoHash = q.replace(/^#+/, '');

    return trashItems.filter((item) => {
      if (typeFilter !== 'all' && item.kind !== typeFilter) return false;
      if (!q) return true;

      if (item.snapshot.toLowerCase().includes(q)) return true;
      if ((item.reason || '').toLowerCase().includes(q)) return true;
      if ((item.payload?.primaryIdentity || '').toLowerCase().includes(q)) {
        return true;
      }
      if ((item.payload?.primaryLabel || '').toLowerCase().includes(q)) {
        return true;
      }

      const codes = (item.payload?.employmentPeriods || []).map((p) =>
        String(p.employeeCode)
      );
      if (
        item.payload?.primaryEmployeeCode !== undefined &&
        item.payload?.primaryEmployeeCode !== null
      ) {
        codes.push(String(item.payload.primaryEmployeeCode));
      }
      return codes.some(
        (codeStr) =>
          codeStr === qNoHash ||
          codeStr.includes(qNoHash) ||
          `#${codeStr}` === q
      );
    });
  }, [trashItems, searchQuery, typeFilter]);

  const handleRestore = async (item: TrashedItem) => {
    if (isReadOnly || busyId) return;
    setBusyId(item.id);
    setStatusNotice(null);
    try {
      const result = restoreFromTrash(db, item.id, { isReadOnly });
      await onCommitDatabase(result.nextDb);
      setStatusNotice({
        tone: result.reassignedCodes.length > 0 ? 'warning' : 'success',
        text: result.notice,
      });
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'تعذر استعادة السجل من السلة.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmHardDelete = async () => {
    if (!hardDeleteTarget || isReadOnly || busyId) return;
    setBusyId(hardDeleteTarget.id);
    setStatusNotice(null);
    try {
      const { nextDb, filesToDelete } = hardDeleteTrashItem(
        db,
        hardDeleteTarget.id,
        { isReadOnly }
      );
      let deletedFilesCount = 0;
      if (filesToDelete.length > 0) {
        const diskResult = await storageService.deleteTrashAttachments(
          hardDeleteTarget.id,
          filesToDelete
        );
        deletedFilesCount = diskResult.deletedCount;
      }
      await onCommitDatabase(nextDb);
      setHardDeleteTarget(null);
      setStatusNotice({
        tone: 'success',
        text: `${AR.trash.hardDeleteSuccessPrefix} (${deletedFilesCount} ${AR.trash.hardDeleteFilesSuffix})`,
      });
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'تعذر تنفيذ الحذف النهائي.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-200">
          <div className="flex items-start gap-2">
            <Trash2 className="w-4 h-4 text-[#14476B] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {AR.trash.sectionTitle} ({trashItems.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {AR.trash.sectionSubtitle}
              </p>
            </div>
          </div>
        </div>

        {isReadOnly && (
          <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded text-xs font-semibold text-amber-900">
            {AR.trash.readOnlyNotice}
          </div>
        )}

        {statusNotice && (
          <div
            className={`px-3 py-2 rounded border text-xs font-semibold flex items-start gap-2 ${
              statusNotice.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : statusNotice.tone === 'warning'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {statusNotice.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{statusNotice.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={AR.trash.searchPlaceholder}
              className="w-full pr-9 pl-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
            />
          </div>

          <div className="inline-flex p-0.5 bg-slate-100 rounded border border-slate-200 text-xs">
            {(
              [
                { id: 'all', label: AR.trash.filterAll },
                { id: 'person', label: AR.trash.filterPerson },
                { id: 'application', label: AR.trash.filterApplication },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-3 py-1 rounded transition-colors ${
                  typeFilter === opt.id
                    ? 'bg-white text-[#14476B] font-bold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <div className="text-sm font-bold text-slate-800">
              {AR.trash.emptyTitle}
            </div>
            <p className="text-xs text-slate-500">{AR.trash.emptyHint}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold w-24">
                    {AR.trash.colType}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold">
                    {AR.trash.colDetails}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold w-28">
                    {AR.trash.colCode}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold w-36">
                    {AR.trash.colDeletedAt}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold w-28">
                    {AR.trash.colAttachments}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold w-48">
                    {AR.trash.colActions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredItems.map((item) => {
                  const primaryCode = item.payload?.primaryEmployeeCode;
                  const isBusy = busyId === item.id;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-bold rounded border ${
                            item.kind === 'person'
                              ? 'bg-sky-50 text-[#14476B] border-sky-200'
                              : 'bg-slate-100 text-slate-800 border-slate-300'
                          }`}
                        >
                          {item.kind === 'person'
                            ? AR.trash.kindPerson
                            : AR.trash.kindApplication}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 space-y-0.5">
                        <div className="font-semibold text-slate-900">
                          {item.snapshot}
                        </div>
                        {item.reason && (
                          <div className="text-[11px] text-slate-500">
                            {AR.trash.colReason}: {item.reason}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono tabular-nums">
                        {primaryCode !== undefined && primaryCode !== null ? (
                          <span className="inline-block px-2 py-0.5 text-[11px] font-bold bg-red-50 text-red-800 border border-red-200 rounded ltr-field">
                            {formatTrashedCodeDisplay(primaryCode)}
                          </span>
                        ) : (
                          <span className="text-slate-400">{AR.common.dash}</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono tabular-nums ltr-field text-right text-slate-600">
                        {formatDateTimeArabic(item.deletedAt)}
                      </td>
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {item.attachmentsRelativePaths.length}{' '}
                            {AR.trash.attachmentsCountUnit}
                          </span>
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isReadOnly || Boolean(busyId)}
                            onClick={() => handleRestore(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed rounded transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{AR.trash.restoreButton}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isReadOnly || Boolean(busyId)}
                            onClick={() => setHardDeleteTarget(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-800 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed rounded transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{AR.trash.hardDeleteButton}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Secondary Confirmation Modal for Permanent Hard Delete */}
      {hardDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-white border border-red-300 rounded-md shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-red-900">
                {AR.trash.hardDeleteModalTitle}
              </h3>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setHardDeleteTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3.5 text-xs">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded font-bold text-slate-900">
                {hardDeleteTarget.snapshot}
              </div>
              <p className="p-2.5 bg-red-50 border border-red-200 rounded text-red-900 font-semibold leading-relaxed">
                {AR.trash.hardDeleteWarning}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => setHardDeleteTarget(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                >
                  {AR.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={isReadOnly || Boolean(busyId)}
                  onClick={handleConfirmHardDelete}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-40 rounded"
                >
                  {busyId ? AR.common.saving : AR.trash.hardDeleteConfirmButton}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
