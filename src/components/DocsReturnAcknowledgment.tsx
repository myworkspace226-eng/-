import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Info,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import {
  DocsReturnReceiverType,
  EmploymentPeriodRecord,
  LetterheadSettings,
  PersonRecord,
  PrintTheme,
  PrintexDatabase,
} from '../types/hr';
import {
  buildPrintThemeCssVars,
  storageService,
} from '../services/storageService';
import { recordDocsReturn } from '../services/hrOperations';
import {
  DEFAULT_LETTERHEAD,
  formatDateDDMMYYYY,
  safePrintText,
} from '../utils/printFormatters';
import { getTodayISO } from '../utils/validation';
import { FormLetterhead } from './forms/FormLetterhead';
import { AR } from '../strings/ar';
import { ACK_EN } from '../strings/ackEn';

export interface DocsReturnSheetProps {
  person: PersonRecord;
  period: EmploymentPeriodRecord;
  letterhead?: LetterheadSettings;
  theme?: PrintTheme;
  receiverType?: DocsReturnReceiverType;
  delegateName?: string;
  delegateId?: string;
  todayIso?: string;
}

export const DocsReturnSheet: React.FC<DocsReturnSheetProps> = ({
  person,
  period,
  letterhead,
  theme,
  receiverType,
  delegateName,
  delegateId,
  todayIso,
}) => {
  const stored = period.docsReturn;
  const isForeign = person.nationalityType === 'foreign';

  const effectiveReceiverType: DocsReturnReceiverType =
    stored?.receiverType ?? (receiverType === 'delegate' ? 'delegate' : 'self');
  const effectiveDelegateName =
    effectiveReceiverType === 'delegate'
      ? safePrintText(stored?.delegateName ?? delegateName) || '—'
      : '';
  const effectiveDelegateId =
    effectiveReceiverType === 'delegate'
      ? safePrintText(stored?.delegateId ?? delegateId) || '—'
      : '';

  const companyNameAr =
    safePrintText(stored?.companyNameSnapshotAr) ||
    safePrintText(letterhead?.nameAr) ||
    DEFAULT_LETTERHEAD.nameAr;
  const companyNameEn =
    safePrintText(stored?.companyNameSnapshotEn) ||
    safePrintText(letterhead?.nameEn) ||
    DEFAULT_LETTERHEAD.nameEn;

  const effectiveLetterhead: LetterheadSettings = {
    ...DEFAULT_LETTERHEAD,
    ...(letterhead || {}),
    nameAr: companyNameAr,
    nameEn: companyNameEn,
  };

  const idNumber = isForeign
    ? safePrintText(person.passportNumber) || safePrintText(person.nationalId) || '—'
    : safePrintText(person.nationalId) || safePrintText(person.passportNumber) || '—';
  const fullNameAr = safePrintText(person.fullNameAr) || '—';
  const fullNameEn =
    safePrintText(person.fullNameEn) || safePrintText(person.fullNameAr) || '—';
  const exitDate =
    formatDateDDMMYYYY(period.endDate) || safePrintText(period.endDate) || '—';
  const rawDateIso = stored?.returnedAt
    ? stored.returnedAt.slice(0, 10)
    : todayIso || getTodayISO();
  const todayDisplay = formatDateDDMMYYYY(rawDateIso) || rawDateIso;

  const themeVars = useMemo(() => buildPrintThemeCssVars(theme), [theme]);

  const sheetTitle = isForeign ? ACK_EN.title : AR.docsReturn.title;
  const introLine = isForeign
    ? ACK_EN.buildIntro({
        fullNameEn,
        employeeCode: period.employeeCode,
        idNumber,
        companyNameEn,
        exitDate,
        today: todayDisplay,
      })
    : AR.docsReturn.buildIntro({
        fullNameAr,
        employeeCode: period.employeeCode,
        idNumber,
      });
  const body1Line = isForeign
    ? ACK_EN.buildBody1({
        fullNameEn,
        employeeCode: period.employeeCode,
        idNumber,
        companyNameEn,
        exitDate,
        today: todayDisplay,
      })
    : AR.docsReturn.buildBody1({ companyNameAr, exitDate });
  const body2Line = isForeign ? ACK_EN.body2 : AR.docsReturn.body2;
  const delegateLine =
    effectiveReceiverType === 'delegate'
      ? isForeign
        ? ACK_EN.buildDelegateLine(effectiveDelegateName, effectiveDelegateId)
        : AR.docsReturn.buildDelegateLine(effectiveDelegateName, effectiveDelegateId)
      : null;
  const footerLine = isForeign
    ? ACK_EN.buildFooterLine(todayDisplay)
    : AR.docsReturn.buildFooterLine(todayDisplay);

  return (
    <div
      data-print-ready="true"
      data-docs-return-sheet="true"
      data-docs-return-lang={isForeign ? 'en' : 'ar'}
      data-docs-return-receiver={effectiveReceiverType}
      className="text-slate-900 hr-print-context"
    >
      <div className="a4-sheet" style={themeVars as React.CSSProperties}>
        <FormLetterhead letterhead={effectiveLetterhead} formTitle={sheetTitle} />

        <div
          dir={isForeign ? 'ltr' : 'rtl'}
          style={{ direction: isForeign ? 'ltr' : 'rtl' }}
          className={`mt-10 px-4 space-y-6 text-[12pt] leading-[2.1] text-slate-900 ${
            isForeign ? 'text-left' : 'text-right'
          }`}
        >
          <p className="font-semibold text-slate-900">{introLine}</p>

          <p className="text-slate-900">{body1Line}</p>

          <p className="text-slate-900">{body2Line}</p>

          {delegateLine && (
            <p
              data-docs-return-delegate-line="true"
              className="p-3 bg-slate-50 border border-slate-300 rounded-xs font-medium text-slate-900"
            >
              {delegateLine}
            </p>
          )}

          <div
            data-docs-return-footer-line="true"
            className="pt-16 mt-12 border-t border-slate-300 text-[10.5pt] font-semibold text-slate-900 leading-relaxed"
          >
            {footerLine}
          </div>
        </div>
      </div>
    </div>
  );
};

export interface DocsReturnPrintViewProps {
  db: PrintexDatabase;
  periodId: string;
  receiverType?: DocsReturnReceiverType;
  delegateName?: string;
  delegateId?: string;
}

export const DocsReturnPrintView: React.FC<DocsReturnPrintViewProps> = ({
  db,
  periodId,
  receiverType,
  delegateName,
  delegateId,
}) => {
  const period = db.employmentPeriods.find((p) => p.id === periodId);
  if (!period) {
    return (
      <div
        data-print-error="true"
        data-error-message={AR.docsReturn.periodNotFoundError}
        className="p-8 bg-white text-center text-sm font-semibold text-red-800"
      >
        {AR.docsReturn.periodNotFoundError}
      </div>
    );
  }
  if (period.status !== 'منتهي') {
    return (
      <div
        data-print-error="true"
        data-error-message={AR.docsReturn.periodNotEndedError}
        className="p-8 bg-white text-center text-sm font-semibold text-red-800"
      >
        {AR.docsReturn.periodNotEndedError}
      </div>
    );
  }
  const person = db.people.find((p) => p.id === period.personId);
  if (!person) {
    return (
      <div
        data-print-error="true"
        data-error-message={AR.docsReturn.periodNotFoundError}
        className="p-8 bg-white text-center text-sm font-semibold text-red-800"
      >
        {AR.docsReturn.periodNotFoundError}
      </div>
    );
  }

  return (
    <DocsReturnSheet
      person={person}
      period={period}
      letterhead={db.settings.letterhead}
      theme={db.settings.printTheme}
      receiverType={receiverType}
      delegateName={delegateName}
      delegateId={delegateId}
    />
  );
};

export interface DocsReturnModalProps {
  db: PrintexDatabase;
  person: PersonRecord;
  period: EmploymentPeriodRecord;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  onClose: () => void;
  todayIso?: string;
}

export const DocsReturnModal: React.FC<DocsReturnModalProps> = ({
  db,
  person,
  period,
  isReadOnly,
  onCommitDatabase,
  onClose,
  todayIso,
}) => {
  const existingRecord = period.docsReturn;
  const isLocked = Boolean(existingRecord);
  const isForeign = person.nationalityType === 'foreign';

  const [receiverType, setReceiverType] = useState<DocsReturnReceiverType>(
    existingRecord?.receiverType ?? 'self'
  );
  const [delegateName, setDelegateName] = useState(
    existingRecord?.delegateName ?? ''
  );
  const [delegateId, setDelegateId] = useState(existingRecord?.delegateId ?? '');
  const [isPrinting, setIsPrinting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (existingRecord) {
      setReceiverType(existingRecord.receiverType);
      setDelegateName(existingRecord.delegateName ?? '');
      setDelegateId(existingRecord.delegateId ?? '');
    }
  }, [existingRecord]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPrinting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isPrinting]);

  const handlePrint = async () => {
    if (isPrinting) return;
    setFeedback(null);

    const effectiveReceiver = existingRecord?.receiverType ?? receiverType;
    const trimmedDelegateName = (existingRecord?.delegateName ?? delegateName).trim();
    const trimmedDelegateId = (existingRecord?.delegateId ?? delegateId).trim();

    if (
      !existingRecord &&
      effectiveReceiver === 'delegate' &&
      (!trimmedDelegateName || !trimmedDelegateId)
    ) {
      setFeedback({
        type: 'error',
        message: AR.docsReturn.delegateRequiredError,
      });
      return;
    }

    setIsPrinting(true);
    try {
      const result = await storageService.printDocsReturn(
        period.id,
        existingRecord
          ? undefined
          : {
              receiverType: effectiveReceiver,
              ...(effectiveReceiver === 'delegate'
                ? {
                    delegateName: trimmedDelegateName,
                    delegateId: trimmedDelegateId,
                  }
                : {}),
            }
      );

      if (result.status === 'printed') {
        // Record only once when writable and not previously saved
        if (!isReadOnly && !existingRecord) {
          const nextDb = recordDocsReturn(db, period.id, {
            receiverType: effectiveReceiver,
            ...(effectiveReceiver === 'delegate'
              ? {
                  delegateName: trimmedDelegateName,
                  delegateId: trimmedDelegateId,
                }
              : {}),
            isReadOnly,
          });
          if (nextDb !== db) {
            await onCommitDatabase(nextDb);
          }
        }
        setFeedback({
          type: 'success',
          message: AR.docsReturn.printedSuccess,
        });
      } else if (result.status === 'canceled') {
        // Silent cancel: do not save a return record
      } else if (result.status === 'busy' || result.status === 'error') {
        setFeedback({
          type: 'error',
          message: result.message || AR.forms.preview.printerUnavailableError,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error && err.message
            ? err.message
            : AR.forms.preview.printerUnavailableError,
      });
    } finally {
      setIsPrinting(false);
    }
  };

  const recordedDateLabel = existingRecord?.returnedAt
    ? formatDateDDMMYYYY(existingRecord.returnedAt.slice(0, 10)) ||
      existingRecord.returnedAt.slice(0, 10)
    : '';

  return (
    <div
      data-docs-return-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-white border border-slate-300 rounded-md shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#14476B] shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 truncate">
              {AR.docsReturn.modalTitle} — {person.fullNameAr} (
              <span className="font-mono tabular-nums">{period.employeeCode}</span>)
            </h3>
            <span className="px-2 py-0.5 text-[11px] font-semibold bg-sky-50 text-[#14476B] border border-sky-200 rounded">
              {isForeign
                ? AR.docsReturn.languageBadgeEn
                : AR.docsReturn.languageBadgeAr}
            </span>
          </div>
          <button
            type="button"
            disabled={isPrinting}
            onClick={onClose}
            aria-label={AR.common.close}
            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Receiver Controls & Notices */}
        <div className="px-4 py-3 bg-white border-b border-slate-200 space-y-2.5 text-xs shrink-0">
          {existingRecord && (
            <div className="p-2.5 bg-sky-50 border border-sky-200 rounded flex items-center gap-2 text-sky-950 font-medium">
              <Info className="w-4 h-4 text-[#14476B] shrink-0" />
              <span>
                {AR.docsReturn.alreadyRecordedPrefix}{' '}
                <strong className="tabular-nums">{recordedDateLabel}</strong>{' '}
                {AR.docsReturn.alreadyRecordedHint}
              </span>
            </div>
          )}

          {!existingRecord && isReadOnly && (
            <div className="p-2.5 bg-amber-50 border border-amber-300 rounded flex items-center gap-2 text-amber-950 font-medium">
              <Info className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{AR.docsReturn.readOnlyPrintHint}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <span className="font-bold text-slate-800">
              {AR.docsReturn.receiverQuestion}
            </span>
            <label
              className={`inline-flex items-center gap-1.5 font-semibold text-slate-800 ${
                isLocked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <input
                type="radio"
                name="docsReturnReceiver"
                value="self"
                disabled={isLocked || isPrinting}
                checked={receiverType === 'self'}
                onChange={() => {
                  setReceiverType('self');
                  setFeedback(null);
                }}
                className="w-3.5 h-3.5 text-[#14476B]"
              />
              <span>{AR.docsReturn.receiverSelf}</span>
            </label>
            <label
              className={`inline-flex items-center gap-1.5 font-semibold text-slate-800 ${
                isLocked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <input
                type="radio"
                name="docsReturnReceiver"
                value="delegate"
                disabled={isLocked || isPrinting}
                checked={receiverType === 'delegate'}
                onChange={() => {
                  setReceiverType('delegate');
                  setFeedback(null);
                }}
                className="w-3.5 h-3.5 text-[#14476B]"
              />
              <span>{AR.docsReturn.receiverDelegate}</span>
            </label>
          </div>

          {receiverType === 'delegate' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {AR.docsReturn.delegateNameLabel}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  disabled={isLocked || isPrinting}
                  value={delegateName}
                  onChange={(e) => {
                    setDelegateName(e.target.value);
                    setFeedback(null);
                  }}
                  placeholder={AR.docsReturn.delegateNamePlaceholder}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {AR.docsReturn.delegateIdLabel}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  disabled={isLocked || isPrinting}
                  value={delegateId}
                  onChange={(e) => {
                    setDelegateId(e.target.value);
                    setFeedback(null);
                  }}
                  placeholder={AR.docsReturn.delegateIdPlaceholder}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-600 font-mono tabular-nums"
                />
              </div>
            </div>
          )}
        </div>

        {/* Live Printable Preview */}
        <div className="flex-1 overflow-auto bg-slate-200/75 p-6">
          <div className="mx-auto w-fit bg-white shadow-md border border-slate-300 p-4">
            <DocsReturnSheet
              person={person}
              period={period}
              letterhead={db.settings.letterhead}
              theme={db.settings.printTheme}
              receiverType={receiverType}
              delegateName={delegateName}
              delegateId={delegateId}
              todayIso={todayIso}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex-1 min-w-[200px] text-xs">
            {feedback && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border font-medium ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isPrinting}
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded"
            >
              {AR.common.close}
            </button>
            <button
              type="button"
              data-docs-return-print-btn="true"
              disabled={isPrinting}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors"
            >
              {isPrinting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>
                {isPrinting
                  ? AR.docsReturn.printingButton
                  : isLocked
                    ? AR.docsReturn.reprintButton
                    : AR.docsReturn.printButton}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
