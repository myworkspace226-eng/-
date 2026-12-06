import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  ImportCommitResult,
  ImportDuplicateAction,
  ImportParseResult,
  LoadDatabaseResult,
  PrintexDatabase,
} from '../types/hr';
import { importService } from '../services/importService';
import { AR } from '../strings/ar';

interface ImportWorkersSectionProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  onDatabaseStateUpdated: (result: LoadDatabaseResult) => void;
}

type PreviewFilter = 'all' | 'errors' | 'duplicates';

const PAGE_SIZE = 25;

export const ImportWorkersSection: React.FC<ImportWorkersSectionProps> = ({
  db,
  isReadOnly,
  onCommitDatabase,
  onDatabaseStateUpdated,
}) => {
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);

  const [parsingExcel, setParsingExcel] = useState(false);
  const [parseResult, setParseResult] = useState<ImportParseResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [duplicateDecisions, setDuplicateDecisions] = useState<
    Record<number, ImportDuplicateAction>
  >({});

  const [isCommitting, setIsCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<ImportCommitResult | null>(null);

  // Post-import baseline headcount confirmation state
  const [baselineInitialInput, setBaselineInitialInput] = useState('');
  const [baselineDateInput, setBaselineDateInput] = useState('');
  const [baselineSavedMsg, setBaselineSavedMsg] = useState<string | null>(null);
  const [baselineErr, setBaselineErr] = useState<string | null>(null);

  const handleDownloadTemplate = async () => {
    if (isReadOnly) return;
    setDownloadingTemplate(true);
    setTemplateNotice(null);
    setTemplateError(null);
    try {
      const res = await importService.downloadTemplate();
      if (res.status === 'saved' && res.filePath) {
        setTemplateNotice(`${AR.importWorkers.templateSavedPrefix} ${res.filePath}`);
      } else if (res.status === 'error') {
        setTemplateError(res.message || AR.importWorkers.desktopOnlyMessage);
      }
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleSelectAndParse = async () => {
    if (isReadOnly) return;
    setParsingExcel(true);
    setParseError(null);
    setCommitError(null);
    setCommitResult(null);
    setBaselineSavedMsg(null);
    setBaselineErr(null);

    try {
      const res = await importService.selectAndParseExcel();
      if (res.canceled) return;
      if (!res.ok) {
        setParseResult(null);
        setParseError(res.error || 'تعذر فحص ملف Excel المختار.');
        return;
      }

      const initialDecisions: Record<number, ImportDuplicateAction> = {};
      for (const row of res.rows || []) {
        if (row.status === 'duplicate') {
          initialDecisions[row.rowNumber] = row.defaultDuplicateAction;
        }
      }
      setDuplicateDecisions(initialDecisions);
      setPreviewFilter('all');
      setCurrentPage(1);
      setParseResult(res);
    } finally {
      setParsingExcel(false);
    }
  };

  const filteredRows = useMemo(() => {
    const rows = parseResult?.rows || [];
    if (previewFilter === 'errors') {
      return rows.filter((r) => r.status === 'error');
    }
    if (previewFilter === 'duplicates') {
      return rows.filter((r) => r.status === 'duplicate');
    }
    return rows;
  }, [parseResult?.rows, previewFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const pagedRows = useMemo(() => {
    const startIdx = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(startIdx, startIdx + PAGE_SIZE);
  }, [filteredRows, safePage]);

  const importableCount = useMemo(() => {
    const rows = parseResult?.rows || [];
    let count = 0;
    for (const r of rows) {
      if (r.status === 'valid') count += 1;
      else if (
        r.status === 'duplicate' &&
        r.canImportAsNewPeriod &&
        duplicateDecisions[r.rowNumber] === 'new_period'
      ) {
        count += 1;
      }
    }
    return count;
  }, [parseResult?.rows, duplicateDecisions]);

  const handleCommitImport = async () => {
    if (isReadOnly || !parseResult?.rows || importableCount === 0) return;
    setIsCommitting(true);
    setCommitError(null);
    setBaselineSavedMsg(null);
    setBaselineErr(null);

    try {
      const decisions = Object.entries(duplicateDecisions).map(
        ([rowNumStr, action]) => ({
          rowNumber: Number(rowNumStr),
          duplicateAction: action,
        })
      );
      const res = await importService.commitWorkersImport({
        rows: parseResult.rows,
        decisions,
      });
      onDatabaseStateUpdated(res.loadResult);
      setCommitResult(res);
      setBaselineInitialInput(String(res.suggestedInitialHeadcount));
      setBaselineDateInput(res.suggestedBaseDate);
      setParseResult(null);
    } catch (err) {
      setCommitError(
        err instanceof Error ? err.message : 'تعذر إتمام عملية الاستيراد الذرّي.'
      );
    } finally {
      setIsCommitting(false);
    }
  };

  const handleConfirmBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !commitResult) return;
    setBaselineErr(null);
    setBaselineSavedMsg(null);

    const parsedCount = Number(baselineInitialInput.trim());
    if (!baselineInitialInput.trim() || !Number.isInteger(parsedCount) || parsedCount < 0) {
      setBaselineErr(AR.settings.headcountNumberError);
      return;
    }
    const baseDate = baselineDateInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) {
      setBaselineErr(AR.settings.headcountDateError);
      return;
    }

    const latestDb = commitResult.loadResult.database || db;
    await onCommitDatabase({
      ...latestDb,
      settings: {
        ...latestDb.settings,
        initialHeadcount: parsedCount,
        headcountBaseDate: baseDate,
      },
    });
    setBaselineSavedMsg(AR.importWorkers.baselineSavedNotice);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-2.5 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#14476B]" />
            <h2 className="text-sm font-bold text-slate-900">
              {AR.importWorkers.sectionTitle}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {AR.importWorkers.sectionSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isReadOnly || downloadingTemplate}
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#14476B] bg-white border border-[#14476B] rounded hover:bg-sky-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloadingTemplate
                ? AR.importWorkers.downloadingTemplate
                : AR.importWorkers.downloadTemplateButton}
            </span>
          </button>

          <button
            type="button"
            disabled={isReadOnly || parsingExcel || isCommitting}
            onClick={handleSelectAndParse}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>
              {parsingExcel
                ? AR.importWorkers.parsingExcel
                : AR.importWorkers.uploadExcelButton}
            </span>
          </button>
        </div>
      </div>

      {isReadOnly && (
        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded flex items-center gap-2 text-xs text-slate-700">
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>{AR.dataControl.readOnlyBlockedAction}</span>
        </div>
      )}

      {templateNotice && (
        <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded flex items-center gap-2 text-xs text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="break-all">{templateNotice}</span>
        </div>
      )}

      {templateError && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded flex items-center gap-2 text-xs text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          <span>{templateError}</span>
        </div>
      )}

      {parseError && (
        <div className="p-3 bg-red-50 border border-red-300 rounded flex items-start gap-2 text-xs text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{parseError}</span>
        </div>
      )}

      {commitError && (
        <div className="p-3 bg-red-50 border border-red-300 rounded flex items-start gap-2 text-xs text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{commitError}</span>
        </div>
      )}

      {/* Preview Table & Summary */}
      {parseResult && parseResult.summary && parseResult.rows && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded text-xs">
            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              {parseResult.fileName && (
                <span className="font-bold text-slate-800">{parseResult.fileName}</span>
              )}
              <span>
                {AR.importWorkers.summaryTotal}{' '}
                <strong>{parseResult.summary.totalRows}</strong>
              </span>
              <span className="text-emerald-800 font-semibold">
                {AR.importWorkers.summaryValid} {parseResult.summary.validCount}
              </span>
              <span className="text-amber-800 font-semibold">
                {AR.importWorkers.summaryDuplicate} {parseResult.summary.duplicateCount}
              </span>
              <span className="text-red-800 font-semibold">
                {AR.importWorkers.summaryError} {parseResult.summary.errorCount}
              </span>
              {parseResult.summary.sanitizedFormulaCount > 0 && (
                <span className="text-sky-900">
                  ({AR.importWorkers.summarySanitized}{' '}
                  {parseResult.summary.sanitizedFormulaCount})
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-white border border-slate-200 rounded">
              {(
                [
                  { id: 'all', label: `${AR.importWorkers.filterAll} (${parseResult.rows.length})` },
                  {
                    id: 'errors',
                    label: `${AR.importWorkers.filterErrors} (${parseResult.summary.errorCount})`,
                  },
                  {
                    id: 'duplicates',
                    label: `${AR.importWorkers.filterDuplicates} (${parseResult.summary.duplicateCount})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setPreviewFilter(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 text-xs rounded transition-colors ${
                    previewFilter === tab.id
                      ? 'bg-[#14476B] text-white font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-2.5 py-2 font-semibold">{AR.importWorkers.colRow}</th>
                  <th className="px-2.5 py-2 font-semibold">{AR.importWorkers.colState}</th>
                  <th className="px-2.5 py-2 font-semibold">{AR.importWorkers.colCode}</th>
                  <th className="px-2.5 py-2 font-semibold">{AR.importWorkers.colName}</th>
                  <th className="px-2.5 py-2 font-semibold">{AR.importWorkers.colIdentity}</th>
                  <th className="px-2.5 py-2 font-semibold">{AR.importWorkers.colDeptJob}</th>
                  <th className="px-2.5 py-2 font-semibold">{AR.importWorkers.colStartDate}</th>
                  <th className="px-2.5 py-2 font-semibold">{AR.importWorkers.colNotes}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pagedRows.map((row) => (
                  <tr key={row.rowNumber} className="hover:bg-slate-50">
                    <td className="px-2.5 py-2 font-mono tabular-nums text-slate-500">
                      {row.rowNumber}
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {row.status === 'valid' ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                          ✅ صالح
                        </span>
                      ) : row.status === 'duplicate' ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                          🔁 مكرر
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-red-50 text-red-800 border border-red-200 rounded">
                          ❌ خطأ
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-2 font-mono tabular-nums font-bold text-[#14476B]">
                      {row.employeeCode ?? AR.common.dash}
                    </td>
                    <td className="px-2.5 py-2 font-semibold text-slate-900">
                      {row.fullNameAr || AR.common.dash}
                    </td>
                    <td className="px-2.5 py-2 font-mono tabular-nums text-slate-700">
                      <span className="ltr-field">
                        {row.nationalId ||
                          (row.passportNumber
                            ? `${row.passportNumber} (${row.passportCountry || ''})`
                            : AR.common.dash)}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-slate-700">
                      {[row.department, row.jobTitle].filter(Boolean).join(' · ') ||
                        AR.common.dash}
                    </td>
                    <td className="px-2.5 py-2 tabular-nums text-slate-700">
                      {row.startDateUnknown
                        ? row.rawDateValue || AR.importWorkers.startDateUnknownLabel
                        : row.actualStartDate}
                    </td>
                    <td className="px-2.5 py-2 space-y-1 max-w-xs">
                      {row.errors.map((err, i) => (
                        <div key={i} className="text-[11px] text-red-700 font-medium">
                          {err}
                        </div>
                      ))}
                      {row.duplicateReason && (
                        <div className="text-[11px] text-amber-900">
                          {row.duplicateReason}
                        </div>
                      )}
                      {row.warnings.map((w, i) => (
                        <div key={i} className="text-[11px] text-sky-800">
                          {w}
                        </div>
                      ))}
                      {row.status === 'duplicate' && (
                        <select
                          aria-label={`إجراء الصف المكرر ${row.rowNumber}`}
                          value={duplicateDecisions[row.rowNumber] || 'ignore'}
                          onChange={(e) =>
                            setDuplicateDecisions({
                              ...duplicateDecisions,
                              [row.rowNumber]: e.target.value as ImportDuplicateAction,
                            })
                          }
                          className="mt-1 px-2 py-1 text-[11px] bg-white border border-slate-300 rounded text-slate-800"
                        >
                          <option value="ignore">
                            {AR.importWorkers.duplicateIgnoreOption}
                          </option>
                          {row.canImportAsNewPeriod && (
                            <option value="new_period">
                              {AR.importWorkers.duplicateImportNewPeriodOption}
                            </option>
                          )}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="tabular-nums">
                {AR.importWorkers.pageLabel} {safePage} {AR.importWorkers.pageOf}{' '}
                {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span>{AR.importWorkers.pagePrev}</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                >
                  <span>{AR.importWorkers.pageNext}</span>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setParseResult(null)}
              disabled={isCommitting}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
            >
              {AR.importWorkers.cancelPreviewButton}
            </button>

            <button
              type="button"
              disabled={isReadOnly || isCommitting || importableCount === 0}
              onClick={handleCommitImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isCommitting
                  ? AR.importWorkers.committingButton
                  : `${AR.importWorkers.commitButtonPrefix} (${importableCount} ${AR.importWorkers.workersUnit})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Post-Import Result & Baseline Headcount Confirmation */}
      {commitResult && (
        <div className="space-y-3 pt-1">
          <div className="p-3 bg-emerald-50 border border-emerald-300 rounded text-xs text-emerald-950 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>
                {AR.importWorkers.commitSuccessPrefix}{' '}
                <span className="tabular-nums">{commitResult.importedCount}</span>{' '}
                {AR.importWorkers.workersUnit}
              </span>
            </div>
            <div className="text-[11px] text-emerald-900 break-all">
              {AR.importWorkers.safetyBackupLabel} {commitResult.safetyBackupPath}
            </div>
          </div>

          <div className="p-3.5 bg-sky-50 border border-sky-200 rounded space-y-2.5 text-xs">
            <div className="font-bold text-[#14476B]">
              {AR.importWorkers.baselineCardTitle}
            </div>
            <p className="text-slate-700">{AR.importWorkers.baselineCardHint}</p>
            <div className="text-[11px] font-semibold text-slate-800 tabular-nums">
              {AR.importWorkers.baselineFormulaNotePrefix}{' '}
              {commitResult.totalActiveAfter}{' '}
              {AR.importWorkers.baselineFormulaNoteMinus}{' '}
              {commitResult.importedCount}{' '}
              {AR.importWorkers.baselineFormulaNoteResult}{' '}
              <strong className="text-[#14476B]">
                {commitResult.suggestedInitialHeadcount}
              </strong>
            </div>

            <form
              onSubmit={handleConfirmBaseline}
              className="flex flex-wrap items-end gap-3 pt-1"
            >
              <div className="w-44">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {AR.importWorkers.baselineInitialInputLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={baselineInitialInput}
                  disabled={isReadOnly}
                  onChange={(e) => {
                    setBaselineInitialInput(e.target.value);
                    setBaselineErr(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums ltr-field text-right bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                />
              </div>

              <div className="w-44">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {AR.importWorkers.baselineDateInputLabel}
                </label>
                <input
                  type="date"
                  value={baselineDateInput}
                  disabled={isReadOnly}
                  onChange={(e) => {
                    setBaselineDateInput(e.target.value);
                    setBaselineErr(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                />
              </div>

              <button
                type="submit"
                disabled={isReadOnly}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors"
              >
                {AR.importWorkers.baselineConfirmButton}
              </button>

              <button
                type="button"
                onClick={() => setCommitResult(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
              >
                {AR.importWorkers.baselineDismissButton}
              </button>
            </form>

            {baselineErr && (
              <p className="text-xs font-semibold text-red-700">{baselineErr}</p>
            )}
            {baselineSavedMsg && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{baselineSavedMsg}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
