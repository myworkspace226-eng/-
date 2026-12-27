import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Printer,
  FileDown,
  FileText,
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { FormId, PrintexDatabase } from '../types/hr';
import { storageService } from '../services/storageService';
import { recordFormPrintAudit } from '../services/hrOperations';
import {
  buildDefaultPdfFileName,
  formatDateTimeDDMMYYYYHHMM,
  getFormPrintMeta,
} from '../utils/printFormatters';
import { exportHiringFormToWord } from '../utils/wordFormExporter';
import { FormPrintRenderer, resolveFormRecords } from './forms/FormPrintRenderer';
import { AR } from '../strings/ar';

interface PrintPreviewModalProps {
  db: PrintexDatabase;
  formId: FormId;
  recordId: string;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  onClose: () => void;
}

const A4_PIXEL_WIDTH = 794; // 210mm at 96dpi
const A4_PIXEL_HEIGHT = 1123; // 297mm at 96dpi

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  db,
  formId,
  recordId,
  isReadOnly,
  onCommitDatabase,
  onClose,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(0.85);
  const [busyAction, setBusyAction] = useState<'print' | 'pdf' | 'word' | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const printedAt = useMemo(() => formatDateTimeDDMMYYYYHHMM(), [formId, recordId]);
  const meta = useMemo(() => getFormPrintMeta(formId), [formId]);
  const resolved = useMemo(
    () => resolveFormRecords(db, formId, recordId),
    [db, formId, recordId]
  );

  const handleFitWidth = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const availableWidth = Math.max(320, el.clientWidth - 48);
    const nextScale = Math.min(1.25, Math.max(0.45, availableWidth / A4_PIXEL_WIDTH));
    setZoom(Math.round(nextScale * 100) / 100);
  }, []);

  useEffect(() => {
    handleFitWidth();
    window.addEventListener('resize', handleFitWidth);
    return () => window.removeEventListener('resize', handleFitWidth);
  }, [handleFitWidth]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, busyAction]);

  const recordAuditIfWritable = async () => {
    if (isReadOnly || !resolved.ok) return;
    try {
      const nextDb = recordFormPrintAudit(db, {
        formId,
        application: resolved.data.application,
        person: resolved.data.person,
      });
      await onCommitDatabase(nextDb);
    } catch {
      // Do not fail completed print/PDF UI notification if audit write hits a transient error
    }
  };

  const handlePrint = async () => {
    if (busyAction) return;
    setBusyAction('print');
    setFeedback(null);

    try {
      const result = await storageService.printForm(formId, recordId);
      if (result.status === 'printed') {
        await recordAuditIfWritable();
        setFeedback({
          type: 'success',
          message: AR.forms.preview.printedSuccess,
        });
      } else if (result.status === 'canceled') {
        // Silent return without error or audit log
      } else if (result.status === 'busy' || result.status === 'error') {
        setFeedback({
          type: 'error',
          message: result.message || AR.forms.preview.printerUnavailableError,
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: AR.forms.preview.printerUnavailableError,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePdf = async () => {
    if (busyAction) return;
    setBusyAction('pdf');
    setFeedback(null);

    try {
      const appNumber = resolved.ok
        ? resolved.data.application.applicationNumber
        : undefined;
      const suggestedFileName = buildDefaultPdfFileName(appNumber, formId);
      const result = await storageService.exportFormPdf(
        formId,
        recordId,
        suggestedFileName
      );

      if (result.status === 'saved') {
        await recordAuditIfWritable();
        setFeedback({
          type: 'success',
          message: `${AR.forms.preview.pdfSavedPrefix} ${result.filePath}`,
        });
      } else if (result.status === 'canceled') {
        // Silent return without error or audit log
      } else if (result.status === 'busy' || result.status === 'error') {
        setFeedback({
          type: 'error',
          message: result.message,
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: 'تعذر حفظ ملف PDF.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportWord = async () => {
    if (busyAction || !resolved.ok) return;
    setBusyAction('word');
    setFeedback(null);
    try {
      await exportHiringFormToWord({
        person: resolved.data.person,
        application: resolved.data.application,
        period: resolved.data.period,
        letterhead: db.settings.letterhead,
        printedAt,
        theme: db.settings.printTheme,
        customSections: db.settings.customSections,
      });
      setFeedback({ type: 'success', message: AR.forms.preview.wordExportSuccess });
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : AR.forms.preview.wordExportError;
      setFeedback({ type: 'error', message: msg });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/75 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`${AR.forms.preview.titlePrefix} ${meta.title}`}
    >
      {/* Top Toolbar */}
      <div className="bg-white border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="text-sm font-bold text-slate-900 truncate">
            {AR.forms.preview.titlePrefix} {meta.title}
          </div>
          {resolved.ok && (
            <div className="text-xs text-slate-600 mt-0.5 flex flex-wrap items-center gap-2">
              <span className="font-semibold">{resolved.data.person.fullNameAr}</span>
              <span aria-hidden="true">·</span>
              <span className="ltr-field font-mono tabular-nums">
                {resolved.data.application.applicationNumber}
              </span>
            </div>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded px-1.5 py-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Math.round((z - 0.1) * 100) / 100))}
            title={AR.forms.preview.zoomOut}
            className="p-1 text-slate-700 hover:bg-white rounded transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="px-2 text-xs font-mono tabular-nums font-semibold text-slate-800 min-w-[46px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 100) / 100))}
            title={AR.forms.preview.zoomIn}
            className="p-1 text-slate-700 hover:bg-white rounded transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleFitWidth}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-white rounded transition-colors mr-1"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{AR.forms.preview.fitWidth}</span>
          </button>
        </div>

        {/* Print / Save PDF / Close */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={Boolean(busyAction) || !resolved.ok}
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors whitespace-nowrap"
          >
            {busyAction === 'print' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span>
              {busyAction === 'print'
                ? AR.forms.preview.preparingPrint
                : AR.forms.preview.printButton}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction) || !resolved.ok}
            onClick={handleExportWord}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-sky-900 bg-white border border-sky-300 hover:bg-sky-50 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
          >
            {busyAction === 'word' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            <span>{AR.forms.preview.exportWordButton}</span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction) || !resolved.ok}
            onClick={handleSavePdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#14476B] bg-sky-50 border border-sky-300 hover:bg-sky-100 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
          >
            {busyAction === 'pdf' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileDown className="w-4 h-4" />
            )}
            <span>
              {busyAction === 'pdf'
                ? AR.forms.preview.preparingPdf
                : AR.forms.preview.savePdfButton}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span>{AR.forms.preview.closeButton}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-2 text-xs font-semibold flex items-center gap-2 border-b shrink-0 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-red-50 text-red-900 border-red-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          )}
          <span className="break-all">{feedback.message}</span>
        </div>
      )}

      {/* A4 Paper Viewport */}
      <div
        ref={viewportRef}
        className="flex-1 overflow-auto p-6 flex justify-center items-start bg-slate-600/80"
      >
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top center',
            marginBottom: `${Math.round((zoom - 1) * A4_PIXEL_HEIGHT)}px`,
          }}
          className="transition-transform duration-150"
        >
          <div className="w-[210mm] min-h-[297mm] p-[10mm] box-border bg-white shadow-2xl">
            <FormPrintRenderer
              db={db}
              formId={formId}
              recordId={recordId}
              printedAt={printedAt}
              theme={db.settings.printTheme}
              customSections={db.settings.customSections}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
