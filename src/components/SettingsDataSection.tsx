import React, { useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Database,
  Download,
  FolderInput,
  FolderOpen,
  Lock,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  BackupInspectionResult,
  LoadDatabaseResult,
  PrintexDatabase,
  StorageInfo,
} from '../types/hr';
import { backupService } from '../services/backupService';
import {
  DEFAULT_MALE_ONLY_DOC_LABELS,
  storageService,
} from '../services/storageService';
import { isMaleOnlyDoc } from '../utils/validation';
import { AR } from '../strings/ar';

export type SettingsDataGroup = 'backup' | 'hiring';

interface SettingsDataSectionProps {
  db: PrintexDatabase;
  storageInfo: StorageInfo;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  onDatabaseStateUpdated: (result: LoadDatabaseResult) => void;
  onStorageInfoUpdated: (info: StorageInfo) => void;
  group?: SettingsDataGroup;
}

export const SettingsDataSection: React.FC<SettingsDataSectionProps> = ({
  db,
  storageInfo,
  isReadOnly,
  onCommitDatabase,
  onDatabaseStateUpdated,
  onStorageInfoUpdated,
  group,
}) => {
  const showBackup = !group || group === 'backup';
  const showHiring = !group || group === 'hiring';
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [oldFolderNotice, setOldFolderNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Restore modal state
  const [restoreInspection, setRestoreInspection] =
    useState<BackupInspectionResult | null>(null);
  const [restoreAsReadOnly, setRestoreAsReadOnly] = useState(false);

  // Wipe 4-lock modal state
  const [isWipeModalOpen, setIsWipeModalOpen] = useState(false);
  const [wipeBackupPath, setWipeBackupPath] = useState('');
  const [wipeKeyword, setWipeKeyword] = useState('');
  const [wipeAcknowledged, setWipeAcknowledged] = useState(false);
  const [wipeError, setWipeError] = useState<string | null>(null);

  const clearFeedback = () => {
    setStatusMessage(null);
    setOldFolderNotice(null);
    setErrorMessage(null);
  };

  const handleMoveDataFolder = async () => {
    if (isReadOnly) {
      setErrorMessage(AR.dataControl.readOnlyBlockedAction);
      return;
    }
    clearFeedback();
    setBusyAction('move');
    try {
      const moved = await backupService.pickAndMoveDataFolder(
        AR.dataControl.moveFolderDialogTitle
      );
      if (!moved) return;

      onStorageInfoUpdated(moved.info);
      const reloaded = await storageService.loadDatabase();
      onDatabaseStateUpdated(reloaded);

      setStatusMessage(
        `${AR.dataControl.moveSuccessPrefix} ${moved.info.dataFolderPath} (${moved.counts.people} شخص · ${moved.attachmentCount} مرفق)`
      );
      setOldFolderNotice(
        `${moved.oldFolderNote} (${moved.previousFolderPath})`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذر نقل مجلد البيانات.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualBackup = async () => {
    clearFeedback();
    setBusyAction('backup');
    try {
      const created = await backupService.pickFolderAndCreateBackup(
        AR.dataControl.manualBackupDialogTitle,
        storageInfo.lastBackupFolderPath || undefined
      );
      if (!created) return;

      const latestInfo = await storageService.getInfo();
      onStorageInfoUpdated(latestInfo);

      const sizeKb = Math.max(1, Math.round(created.sizeBytes / 1024));
      setStatusMessage(
        `${AR.dataControl.manualBackupSuccessPrefix} ${created.filePath} (${created.counts.people} شخص · ${created.attachmentCount} مرفق · ${sizeKb} ك.ب)`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذر إنشاء النسخة الاحتياطية.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartRestorePick = async () => {
    clearFeedback();
    setBusyAction('inspect');
    try {
      const inspected = await backupService.selectAndInspectBackupZip();
      if (!inspected) return;
      if (!inspected.valid) {
        setErrorMessage(
          inspected.error || 'ملف النسخة الاحتياطية غير صالح للاستعادة.'
        );
        return;
      }
      setRestoreAsReadOnly(false);
      setRestoreInspection(inspected);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذر فحص ملف النسخة الاحتياطية.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreInspection) return;
    clearFeedback();
    setBusyAction('restore');
    try {
      const restored = await backupService.restoreBackupZip(
        restoreInspection.zipFilePath,
        restoreAsReadOnly
      );
      onDatabaseStateUpdated(restored);
      setRestoreInspection(null);
      setStatusMessage(
        `${
          restoreAsReadOnly
            ? AR.dataControl.restoreSuccessReadOnly
            : AR.dataControl.restoreSuccessPrimary
        } (${restored.safetyBackupPath})`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleAutoBackup = async (enabled: boolean) => {
    if (isReadOnly) return;
    clearFeedback();
    try {
      await onCommitDatabase({
        ...db,
        settings: {
          ...db.settings,
          autoBackupEnabled: enabled,
        },
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذر تحديث إعداد التصدير التلقائي.'
      );
    }
  };

  const handleToggleMaleOnlyDoc = async (docLabel: string, checked: boolean) => {
    if (isReadOnly) {
      setErrorMessage(AR.dataControl.readOnlyBlockedAction);
      return;
    }
    clearFeedback();
    try {
      const currentLabels = Array.isArray(db.settings.maleOnlyDocLabels)
        ? db.settings.maleOnlyDocLabels
        : [...DEFAULT_MALE_ONLY_DOC_LABELS];
      const cleaned = docLabel.trim();
      const nextLabels = checked
        ? currentLabels.includes(cleaned)
          ? currentLabels
          : [...currentLabels, cleaned]
        : currentLabels.filter((entry) => entry.trim() !== cleaned);

      await onCommitDatabase({
        ...db,
        settings: {
          ...db.settings,
          maleOnlyDocLabels: nextLabels,
        },
      });
      setStatusMessage(AR.settings.maleOnlyDocsSavedNotice);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذر تحديث قائمة بنود الذكور فقط.'
      );
    }
  };

  const handleChooseAutoBackupFolder = async () => {
    if (isReadOnly) return;
    clearFeedback();
    try {
      const folder = await storageService.selectFolder({
        title: AR.dataControl.autoBackupChooseFolder,
        defaultPath: db.settings.autoBackupFolderPath || undefined,
      });
      if (!folder) return;
      await onCommitDatabase({
        ...db,
        settings: {
          ...db.settings,
          autoBackupFolderPath: folder,
        },
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذر حفظ مسار التصدير التلقائي.'
      );
    }
  };

  const handleRunAutoBackupNow = async () => {
    if (isReadOnly) {
      setErrorMessage(AR.dataControl.readOnlyBlockedAction);
      return;
    }
    clearFeedback();
    setBusyAction('autoBackup');
    try {
      const res = await backupService.runAutoDailyBackup({
        targetFolderPath: db.settings.autoBackupFolderPath,
        force: true,
      });
      if (res.ran && res.filePath) {
        const reloaded = await storageService.loadDatabase();
        onDatabaseStateUpdated(reloaded);
        setStatusMessage(
          `${AR.dataControl.autoBackupSuccessPrefix} ${res.filePath}`
        );
      } else {
        setErrorMessage('حدد مجلد التصدير التلقائي أولًا قبل التشغيل.');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذر تنفيذ التصدير اليومي التلقائي.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const openWipeModal = () => {
    if (isReadOnly) {
      setErrorMessage(AR.dataControl.readOnlyBlockedAction);
      return;
    }
    setWipeBackupPath('');
    setWipeKeyword('');
    setWipeAcknowledged(false);
    setWipeError(null);
    setIsWipeModalOpen(true);
  };

  const handleCreatePreWipeBackup = async () => {
    setWipeError(null);
    setBusyAction('preWipeBackup');
    try {
      const created = await backupService.pickFolderAndCreateBackup(
        AR.dataControl.manualBackupDialogTitle,
        storageInfo.lastBackupFolderPath || undefined
      );
      if (!created) return;
      setWipeBackupPath(created.filePath);
    } catch (err) {
      setWipeError(
        err instanceof Error ? err.message : 'تعذر إنشاء النسخة الاحتياطية الإجبارية.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const canConfirmWipe =
    !isReadOnly &&
    Boolean(wipeBackupPath) &&
    wipeKeyword.trim() === AR.dataControl.wipeStep2Keyword &&
    wipeAcknowledged &&
    busyAction !== 'wipe';

  const handleConfirmWipe = async () => {
    if (!canConfirmWipe) return;
    setWipeError(null);
    setBusyAction('wipe');
    try {
      const res = await backupService.wipeAllData({
        backupZipPath: wipeBackupPath,
        confirmationText: wipeKeyword,
        acknowledged: wipeAcknowledged,
      });
      onDatabaseStateUpdated(res.loadResult);
      setIsWipeModalOpen(false);
      setStatusMessage(AR.dataControl.wipeSuccessMessage);
    } catch (err) {
      setWipeError(err instanceof Error ? err.message : 'تعذر مسح البيانات.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
      {showBackup && (
        <>
          <div className="pb-2 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#14476B]" />
              <h2 className="text-sm font-bold text-slate-900">
                {AR.dataControl.sectionTitle}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {AR.dataControl.sectionSubtitle}
            </p>
          </div>

          {/* Current Path + OneDrive/Hijack Warning */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700">
                {AR.dataControl.currentPathLabel}
              </span>
              <span
                className="font-mono text-xs text-[#14476B] font-semibold ltr-field text-right break-all"
                dir="ltr"
              >
                {storageInfo.dataFolderPath}
              </span>
            </div>

            {storageInfo.isHijackedPath && (
              <div className="p-3 bg-amber-50 border border-amber-300 rounded flex items-start gap-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">
                    {AR.dataControl.hijackedWarningTitle}
                  </div>
                  <p className="text-amber-900 leading-relaxed">
                    {storageInfo.hijackedReason || AR.dataControl.hijackedWarningHint}
                  </p>
                  <p className="text-amber-800">{AR.dataControl.hijackedWarningHint}</p>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {statusMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded flex items-start gap-2 text-xs text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span className="break-all">{statusMessage}</span>
        </div>
      )}

      {showBackup && oldFolderNotice && (
        <div className="p-3 bg-amber-50 border border-amber-300 rounded flex items-start gap-2 text-xs text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span className="font-semibold break-all">{oldFolderNotice}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3 bg-red-50 border border-red-200 rounded flex items-start gap-2 text-xs text-red-900">
          <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {showBackup && (
        <>
          {/* Action Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Move Data Folder */}
        <div className="border border-slate-200 rounded p-3.5 bg-slate-50/50 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <FolderInput className="w-4 h-4 text-[#14476B]" />
              <span>{AR.dataControl.moveFolderTitle}</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {AR.dataControl.moveFolderHint}
            </p>
          </div>
          <button
            type="button"
            disabled={isReadOnly || busyAction !== null}
            onClick={handleMoveDataFolder}
            title={isReadOnly ? AR.dataControl.readOnlyBlockedAction : undefined}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
          >
            <FolderInput className="w-3.5 h-3.5" />
            <span>
              {busyAction === 'move'
                ? AR.dataControl.movingFolderButton
                : AR.dataControl.moveFolderButton}
            </span>
          </button>
        </div>

        {/* Manual ZIP Backup */}
        <div className="border border-slate-200 rounded p-3.5 bg-slate-50/50 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Download className="w-4 h-4 text-[#14476B]" />
              <span>{AR.dataControl.manualBackupTitle}</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {AR.dataControl.manualBackupHint}
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleManualBackup}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {busyAction === 'backup'
                ? AR.dataControl.backingUpButton
                : AR.dataControl.manualBackupButton}
            </span>
          </button>
        </div>

        {/* Restore ZIP Backup */}
        <div className="border border-slate-200 rounded p-3.5 bg-slate-50/50 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <ArchiveRestore className="w-4 h-4 text-[#14476B]" />
              <span>{AR.dataControl.restoreTitle}</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {AR.dataControl.restoreHint}
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleStartRestorePick}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#14476B] bg-white border border-[#14476B] hover:bg-sky-50 disabled:opacity-50 rounded transition-colors"
          >
            <ArchiveRestore className="w-3.5 h-3.5" />
            <span>
              {busyAction === 'restore' || busyAction === 'inspect'
                ? AR.dataControl.restoringButton
                : AR.dataControl.restoreButton}
            </span>
          </button>
        </div>
      </div>

      {/* Auto Daily Export */}
      <div className="border border-slate-200 rounded p-3.5 bg-slate-50/40 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              {AR.dataControl.autoBackupTitle}
            </h3>
            <p className="text-[11px] text-slate-600">
              {AR.dataControl.autoBackupHint}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              disabled={isReadOnly}
              checked={Boolean(db.settings.autoBackupEnabled)}
              onChange={(e) => handleToggleAutoBackup(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#14476B]"
            />
            <span>{AR.dataControl.autoBackupToggleLabel}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-slate-600 font-medium">
              {AR.dataControl.autoBackupFolderLabel}
            </span>
            <span
              className="font-mono text-slate-800 ltr-field truncate max-w-md"
              dir="ltr"
            >
              {db.settings.autoBackupFolderPath ||
                AR.dataControl.autoBackupFolderEmpty}
            </span>
            {db.settings.lastAutoBackupDate && (
              <span className="text-[11px] text-slate-500 tabular-nums">
                ({AR.dataControl.autoBackupLastDatePrefix}{' '}
                {db.settings.lastAutoBackupDate})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isReadOnly || busyAction !== null}
              onClick={handleChooseAutoBackupFolder}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{AR.dataControl.autoBackupChooseFolder}</span>
            </button>
            <button
              type="button"
              disabled={
                isReadOnly ||
                !db.settings.autoBackupFolderPath ||
                busyAction !== null
              }
              onClick={handleRunAutoBackupNow}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{AR.dataControl.autoBackupRunNow}</span>
            </button>
          </div>
        </div>
          </div>
        </>
      )}

      {showHiring && (
        /* Male-only document checklist labels */
        <div className="border border-slate-200 rounded p-3.5 bg-slate-50/40 space-y-2.5">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              {AR.settings.maleOnlyDocsTitle}
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {AR.settings.maleOnlyDocsHint}
            </p>
          </div>

          {db.settings.documentItems.length === 0 ? (
            <div className="text-xs text-slate-500">
              {AR.settings.maleOnlyDocsEmptyList}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {db.settings.documentItems.map((docLabel) => {
                const checked = isMaleOnlyDoc(docLabel, db.settings);
                return (
                  <label
                    key={docLabel}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded border text-xs bg-white transition-colors ${
                      isReadOnly
                        ? 'border-slate-200 text-slate-500 cursor-not-allowed opacity-70'
                        : checked
                          ? 'border-[#14476B]/50 text-slate-900 cursor-pointer'
                          : 'border-slate-200 text-slate-800 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <span className="font-medium truncate">{docLabel}</span>
                    <span className="inline-flex items-center gap-1.5 shrink-0 font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        disabled={isReadOnly || busyAction !== null}
                        checked={checked}
                        onChange={(e) =>
                          handleToggleMaleOnlyDoc(docLabel, e.target.checked)
                        }
                        className="w-4 h-4 rounded border-slate-300 text-[#14476B] disabled:cursor-not-allowed"
                      />
                      <span>{AR.settings.maleOnlyDocCheckboxLabel}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {showBackup && (
        <>
          {/* Danger Zone: Wipe All Data */}
          <div className="border border-red-200 bg-red-50/50 rounded p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 max-w-2xl">
              <div className="flex items-center gap-1.5 text-xs font-bold text-red-900">
                <Trash2 className="w-4 h-4 text-red-700" />
                <span>{AR.dataControl.wipeTitle}</span>
              </div>
              <p className="text-[11px] text-red-800 leading-relaxed">
                {AR.dataControl.wipeHint}
              </p>
            </div>

            <button
              type="button"
              disabled={isReadOnly || busyAction !== null}
              onClick={openWipeModal}
              title={isReadOnly ? AR.dataControl.readOnlyBlockedAction : undefined}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{AR.dataControl.wipeOpenButton}</span>
            </button>
          </div>

          {/* Restore Mode Confirmation Modal */}
      {restoreInspection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg bg-white border border-slate-300 rounded-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {AR.dataControl.restoreModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setRestoreInspection(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 text-xs">
              <div className="p-2.5 bg-sky-50 border border-sky-200 rounded text-sky-950 font-medium">
                {AR.dataControl.restoreSafetyNote}
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded space-y-1">
                <div className="text-slate-500">
                  {AR.dataControl.restoreFileLabel}
                </div>
                <div
                  className="font-mono text-slate-800 ltr-field break-all"
                  dir="ltr"
                >
                  {restoreInspection.zipFilePath}
                </div>
                <div className="pt-1 text-slate-700 tabular-nums">
                  {AR.dataControl.restoreCountsLabel}{' '}
                  <strong>{restoreInspection.counts.people}</strong> شخص ·{' '}
                  <strong>{restoreInspection.counts.applications}</strong> طلب ·{' '}
                  <strong>
                    {restoreInspection.counts.employmentPeriods}
                  </strong>{' '}
                  فترة عمل ·{' '}
                  <strong>{restoreInspection.attachmentCount}</strong> مرفق
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-slate-900">
                  {AR.dataControl.restoreModeQuestion}
                </div>

                <label
                  className={`flex items-start gap-2.5 p-2.5 border rounded cursor-pointer transition-colors ${
                    !restoreAsReadOnly
                      ? 'border-[#14476B] bg-sky-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={!restoreAsReadOnly}
                    onChange={() => setRestoreAsReadOnly(false)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-slate-900">
                      {AR.dataControl.restoreModePrimaryTitle}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {AR.dataControl.restoreModePrimaryHint}
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-2.5 border rounded cursor-pointer transition-colors ${
                    restoreAsReadOnly
                      ? 'border-[#14476B] bg-sky-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreAsReadOnly}
                    onChange={() => setRestoreAsReadOnly(true)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-[#14476B]" />
                      <span>{AR.dataControl.restoreModeReadOnlyTitle}</span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {AR.dataControl.restoreModeReadOnlyHint}
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setRestoreInspection(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                >
                  {AR.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={busyAction === 'restore'}
                  onClick={handleConfirmRestore}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded"
                >
                  {busyAction === 'restore'
                    ? AR.dataControl.restoringButton
                    : AR.dataControl.restoreConfirmButton}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Wipe All Data 4-Lock Modal */}
      {isWipeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg bg-white border border-red-300 rounded-md shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-red-50 border-b border-red-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-red-950 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-700" />
                <span>{AR.dataControl.wipeModalTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsWipeModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 text-xs">
              {/* Lock 1: Mandatory pre-wipe ZIP backup */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
                <div className="font-bold text-slate-900">
                  {AR.dataControl.wipeStep1Title}
                </div>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleCreatePreWipeBackup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{AR.dataControl.wipeStep1Button}</span>
                </button>
                {wipeBackupPath && (
                  <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-2 break-all">
                    {AR.dataControl.wipeStep1DonePrefix} {wipeBackupPath}
                  </div>
                )}
              </div>

              {/* Lock 2: Manual confirmation keyword */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  {AR.dataControl.wipeStep2Label}
                </label>
                <input
                  type="text"
                  value={wipeKeyword}
                  onChange={(e) => setWipeKeyword(e.target.value)}
                  placeholder={AR.dataControl.wipeStep2Placeholder}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-red-600"
                />
              </div>

              {/* Lock 3: Explicit acknowledgement checkbox */}
              <label className="flex items-start gap-2 font-semibold text-red-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wipeAcknowledged}
                  onChange={(e) => setWipeAcknowledged(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-red-700"
                />
                <span>{AR.dataControl.wipeStep3Label}</span>
              </label>

              {/* Lock 4 note */}
              <div className="text-[11px] text-slate-500">
                {AR.dataControl.wipeStep4Note}
              </div>

              {wipeError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-800 font-medium">
                  {wipeError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsWipeModalOpen(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                >
                  {AR.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={!canConfirmWipe}
                  onClick={handleConfirmWipe}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-40 disabled:cursor-not-allowed rounded"
                >
                  {AR.dataControl.wipeConfirmButton}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </section>
  );
};
