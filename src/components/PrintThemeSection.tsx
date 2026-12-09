import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Palette, RotateCcw, Save } from 'lucide-react';
import {
  ApplicationRecord,
  AuditLogRecord,
  EmploymentPeriodRecord,
  PersonRecord,
  PrintTheme,
  PrintexDatabase,
  ResolvedPrintTheme,
} from '../types/hr';
import {
  PRINT_THEME_DEFAULTS,
  PRINT_THEME_LIMITS,
  PrintThemeColorKey,
  PrintThemeNumericKey,
  sanitizePrintTheme,
} from '../services/storageService';
import { FormHiring } from './forms/FormHiring';
import { AR } from '../strings/ar';

interface PrintThemeSectionProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
}

const A4_PAPER_WIDTH_PX = (210 * 96) / 25.4; // ~793.7px
const A4_PAPER_HEIGHT_PX = (297 * 96) / 25.4; // ~1122.5px

const SAMPLE_PERSON: PersonRecord = {
  id: 'sample-person-print-theme',
  nationalityType: 'egyptian',
  nationalId: '29504120101234',
  birthDate: '1995-04-12',
  gender: 'ذكر',
  maritalStatus: 'متزوج',
  religion: 'مسلم',
  militaryStatus: 'أدى الخدمة',
  lastSalary: 5200,
  educationLevel: 'دبلوم فني صناعي',
  fullNameAr: 'محمود أحمد عبد الرحمن علي',
  fullNameEn: 'Mahmoud Ahmed Abdelrahman Ali',
  phone: '01012345678',
  address: 'العاشر من رمضان — المجاورة السادسة',
  station: 'العاشر من رمضان',
  previousJob: 'فني طباعة وتشغيل',
  notes: '',
  isBannedFromRehire: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const SAMPLE_APPLICATION: ApplicationRecord = {
  id: 'sample-app-print-theme',
  applicationNumber: '2026-0148',
  personId: SAMPLE_PERSON.id,
  registrationDate: '2026-04-01',
  status: 'باشر',
  stationAtApplication: 'العاشر من رمضان',
  previousJobAtApplication: 'فني طباعة وتشغيل',
  educationLevel: 'دبلوم فني صناعي',
  applicantNotes: '',
  category: 'عامل',
  practicalTest: 'تم',
  department: 'الطباعة',
  jobTitle: 'فني ماكينات طباعة',
  monthlySalary: 6800,
  approvalDate: '2026-04-03',
  managerNotes: 'تم اجتياز الاختبار العملي بنجاح ويوصى بالتعيين.',
  documentsChecklist: [],
  attachments: [],
  employmentPeriodId: 'sample-period-print-theme',
  createdAt: '2026-04-01T00:00:00.000Z',
  updatedAt: '2026-04-05T00:00:00.000Z',
};

const SAMPLE_PERIOD: EmploymentPeriodRecord = {
  id: 'sample-period-print-theme',
  personId: SAMPLE_PERSON.id,
  applicationId: SAMPLE_APPLICATION.id,
  employeeCode: 842,
  department: 'الطباعة',
  jobTitle: 'فني ماكينات طباعة',
  monthlySalary: 6800,
  actualStartDate: '2026-04-05',
  status: 'نشط',
  createdAt: '2026-04-05T00:00:00.000Z',
  updatedAt: '2026-04-05T00:00:00.000Z',
};

const ALL_THEME_KEYS: Array<keyof ResolvedPrintTheme> = [
  'fontSheetPt',
  'fontTablePt',
  'fontBarPt',
  'fontSigTitlePt',
  'fontNotesPt',
  'fontFooterPt',
  'sigBoxHeightMm',
  'workerBoxHeightMm',
  'notesBlankHeightMm',
  'salaryMinHeightMm',
  'sheetPaddingPx',
  'sectionGapPx',
  'cellPaddingPx',
  'sigGapPx',
  'colorNavy',
  'colorHeaderBg',
  'colorBorder',
  'colorText',
];

function summarizeThemeDiff(
  prevTheme: ResolvedPrintTheme,
  nextTheme: ResolvedPrintTheme,
  isReset: boolean
): { oldValue: string; newValue: string } {
  if (isReset) {
    const changed = ALL_THEME_KEYS.filter((k) => prevTheme[k] !== nextTheme[k]);
    if (changed.length === 0) {
      return {
        oldValue: 'الافتراضي',
        newValue: 'الافتراضي (إعادة ضبط)',
      };
    }
    return {
      oldValue: changed
        .slice(0, 6)
        .map((k) => `${k}=${prevTheme[k]}`)
        .join('، ') + (changed.length > 6 ? ' ...' : ''),
      newValue: 'الافتراضي',
    };
  }

  const changed = ALL_THEME_KEYS.filter((k) => prevTheme[k] !== nextTheme[k]);
  if (changed.length === 0) {
    return {
      oldValue: `font=${prevTheme.fontSheetPt}pt, navy=${prevTheme.colorNavy}`,
      newValue: `font=${nextTheme.fontSheetPt}pt, navy=${nextTheme.colorNavy}`,
    };
  }

  const suffix = changed.length > 6 ? ` (+${changed.length - 6})` : '';
  return {
    oldValue: changed
      .slice(0, 6)
      .map((k) => `${k}=${prevTheme[k]}`)
      .join('، ') + suffix,
    newValue: changed
      .slice(0, 6)
      .map((k) => `${k}=${nextTheme[k]}`)
      .join('، ') + suffix,
  };
}

export function applyPrintThemeUpdate(
  db: PrintexDatabase,
  nextThemeInput: PrintTheme,
  isReset = false
): PrintexDatabase {
  const prevTheme = sanitizePrintTheme(db.settings.printTheme);
  const nextTheme = sanitizePrintTheme(isReset ? PRINT_THEME_DEFAULTS : nextThemeInput);
  const now = new Date().toISOString();
  const { oldValue, newValue } = summarizeThemeDiff(prevTheme, nextTheme, isReset);

  const auditEntry: AuditLogRecord = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    entityType: 'application',
    entityId: 'settings-print-theme',
    entityLabel: AR.settings.printThemeAuditLabel,
    fieldName: AR.settings.printThemeAuditField,
    oldValue,
    newValue,
    changedAt: now,
  };

  return {
    ...db,
    lastModified: now,
    auditLogs: [auditEntry, ...db.auditLogs],
    settings: {
      ...db.settings,
      printTheme: nextTheme,
    },
  };
}

interface NumericFieldMeta {
  key: PrintThemeNumericKey;
  label: string;
  unit: 'pt' | 'mm' | 'px';
  step: number;
}

const FONT_FIELDS: NumericFieldMeta[] = [
  { key: 'fontSheetPt', label: AR.settings.printThemeFields.fontSheetPt, unit: 'pt', step: 0.5 },
  { key: 'fontTablePt', label: AR.settings.printThemeFields.fontTablePt, unit: 'pt', step: 0.5 },
  { key: 'fontBarPt', label: AR.settings.printThemeFields.fontBarPt, unit: 'pt', step: 0.5 },
  { key: 'fontSigTitlePt', label: AR.settings.printThemeFields.fontSigTitlePt, unit: 'pt', step: 0.5 },
  { key: 'fontNotesPt', label: AR.settings.printThemeFields.fontNotesPt, unit: 'pt', step: 0.5 },
  { key: 'fontFooterPt', label: AR.settings.printThemeFields.fontFooterPt, unit: 'pt', step: 0.5 },
];

const HEIGHT_FIELDS: NumericFieldMeta[] = [
  { key: 'sigBoxHeightMm', label: AR.settings.printThemeFields.sigBoxHeightMm, unit: 'mm', step: 1 },
  { key: 'workerBoxHeightMm', label: AR.settings.printThemeFields.workerBoxHeightMm, unit: 'mm', step: 1 },
  { key: 'notesBlankHeightMm', label: AR.settings.printThemeFields.notesBlankHeightMm, unit: 'mm', step: 1 },
  { key: 'salaryMinHeightMm', label: AR.settings.printThemeFields.salaryMinHeightMm, unit: 'mm', step: 1 },
];

const SPACING_FIELDS: NumericFieldMeta[] = [
  { key: 'sheetPaddingPx', label: AR.settings.printThemeFields.sheetPaddingPx, unit: 'px', step: 1 },
  { key: 'sectionGapPx', label: AR.settings.printThemeFields.sectionGapPx, unit: 'px', step: 1 },
  { key: 'cellPaddingPx', label: AR.settings.printThemeFields.cellPaddingPx, unit: 'px', step: 1 },
  { key: 'sigGapPx', label: AR.settings.printThemeFields.sigGapPx, unit: 'px', step: 1 },
];

const COLOR_FIELDS: Array<{ key: PrintThemeColorKey; label: string }> = [
  { key: 'colorNavy', label: AR.settings.printThemeFields.colorNavy },
  { key: 'colorHeaderBg', label: AR.settings.printThemeFields.colorHeaderBg },
  { key: 'colorBorder', label: AR.settings.printThemeFields.colorBorder },
  { key: 'colorText', label: AR.settings.printThemeFields.colorText },
];

export const PrintThemeSection: React.FC<PrintThemeSectionProps> = ({
  db,
  isReadOnly,
  onCommitDatabase,
}) => {
  const savedTheme = useMemo(
    () => sanitizePrintTheme(db.settings.printTheme),
    [db.settings.printTheme]
  );

  const [draftTheme, setDraftTheme] = useState<ResolvedPrintTheme>(savedTheme);
  const [colorTextMap, setColorTextMap] = useState<Record<PrintThemeColorKey, string>>({
    colorNavy: savedTheme.colorNavy,
    colorHeaderBg: savedTheme.colorHeaderBg,
    colorBorder: savedTheme.colorBorder,
    colorText: savedTheme.colorText,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState<number>(0.5);

  useEffect(() => {
    setDraftTheme(savedTheme);
    setColorTextMap({
      colorNavy: savedTheme.colorNavy,
      colorHeaderBg: savedTheme.colorHeaderBg,
      colorBorder: savedTheme.colorBorder,
      colorText: savedTheme.colorText,
    });
  }, [savedTheme]);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const updateScale = () => {
      const available = Math.max(260, el.clientWidth - 20);
      const next = Math.min(0.62, Math.max(0.32, available / A4_PAPER_WIDTH_PX));
      setPreviewScale(Number(next.toFixed(3)));
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const previewTheme = useMemo(() => sanitizePrintTheme(draftTheme), [draftTheme]);

  const handleNumericChange = (key: PrintThemeNumericKey, rawValue: string) => {
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);

    const limits = PRINT_THEME_LIMITS[key];
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;

    const clamped = Math.min(limits.max, Math.max(limits.min, parsed));
    setDraftTheme((prev) => ({
      ...prev,
      [key]: clamped,
    }));
  };

  const handleColorPickerChange = (key: PrintThemeColorKey, value: string) => {
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);

    const normalized = value.trim();
    setColorTextMap((prev) => ({ ...prev, [key]: normalized }));
    setDraftTheme((prev) => sanitizePrintTheme({ ...prev, [key]: normalized }));
  };

  const handleColorTextChange = (key: PrintThemeColorKey, value: string) => {
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);

    setColorTextMap((prev) => ({ ...prev, [key]: value }));
    if (/^#[0-9a-fA-F]{6}$/.test(value.trim())) {
      setDraftTheme((prev) => sanitizePrintTheme({ ...prev, [key]: value.trim() }));
    }
  };

  const handleColorTextBlur = (key: PrintThemeColorKey) => {
    const safe = sanitizePrintTheme({
      ...draftTheme,
      [key]: colorTextMap[key],
    });
    setDraftTheme(safe);
    setColorTextMap((prev) => ({ ...prev, [key]: safe[key] }));
  };

  const handleSave = async () => {
    if (isReadOnly || isSaving) return;
    setIsSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const sanitizedDraft = sanitizePrintTheme({
        ...draftTheme,
        colorNavy: colorTextMap.colorNavy,
        colorHeaderBg: colorTextMap.colorHeaderBg,
        colorBorder: colorTextMap.colorBorder,
        colorText: colorTextMap.colorText,
      });
      setDraftTheme(sanitizedDraft);
      setColorTextMap({
        colorNavy: sanitizedDraft.colorNavy,
        colorHeaderBg: sanitizedDraft.colorHeaderBg,
        colorBorder: sanitizedDraft.colorBorder,
        colorText: sanitizedDraft.colorText,
      });

      const nextDb = applyPrintThemeUpdate(db, sanitizedDraft, false);
      await onCommitDatabase(nextDb);
      setSavedMsg(AR.settings.printThemeSaved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : AR.settings.printThemeSaveError);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (isReadOnly || isSaving) return;
    setIsSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      setDraftTheme(PRINT_THEME_DEFAULTS);
      setColorTextMap({
        colorNavy: PRINT_THEME_DEFAULTS.colorNavy,
        colorHeaderBg: PRINT_THEME_DEFAULTS.colorHeaderBg,
        colorBorder: PRINT_THEME_DEFAULTS.colorBorder,
        colorText: PRINT_THEME_DEFAULTS.colorText,
      });

      const nextDb = applyPrintThemeUpdate(db, PRINT_THEME_DEFAULTS, true);
      await onCommitDatabase(nextDb);
      setSavedMsg(AR.settings.printThemeResetSaved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : AR.settings.printThemeSaveError);
    } finally {
      setIsSaving(false);
    }
  };

  const renderNumericGroup = (title: string, fields: NumericFieldMeta[]) => (
    <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60 space-y-2.5">
      <h3 className="text-xs font-bold text-[#14476B]">{title}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {fields.map((field) => {
          const limits = PRINT_THEME_LIMITS[field.key];
          const val = draftTheme[field.key];
          const inputId = `print-theme-${field.key}`;
          return (
            <div key={field.key} className="bg-white border border-slate-200 rounded p-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={inputId} className="text-[11px] font-semibold text-slate-700">
                  {field.label}
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 ltr-field">
                  {val} {field.unit}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={limits.min}
                  max={limits.max}
                  step={field.step}
                  value={val}
                  disabled={isReadOnly}
                  aria-label={`${field.label} (range)`}
                  onChange={(e) => handleNumericChange(field.key, e.target.value)}
                  className="flex-1 accent-[#14476B] disabled:opacity-50"
                />
                <input
                  id={inputId}
                  type="number"
                  min={limits.min}
                  max={limits.max}
                  step={field.step}
                  value={val}
                  disabled={isReadOnly}
                  onChange={(e) => handleNumericChange(field.key, e.target.value)}
                  className="w-16 px-1.5 py-1 text-xs font-mono tabular-nums ltr-field text-center border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const scaledBoxWidth = Math.round(A4_PAPER_WIDTH_PX * previewScale);
  const scaledBoxHeight = Math.round(A4_PAPER_HEIGHT_PX * previewScale);

  return (
    <section className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
      <div className="pb-2 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-[#14476B]" />
          <h2 className="text-sm font-bold text-slate-900">
            {AR.settings.printThemeSectionTitle}
          </h2>
        </div>
        <p className="text-xs text-slate-500 mt-0.5">{AR.settings.printThemeSectionHint}</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Controls Column */}
        <div className="xl:col-span-6 space-y-3">
          {renderNumericGroup(AR.settings.printThemeGroups.fonts, FONT_FIELDS)}
          {renderNumericGroup(AR.settings.printThemeGroups.heights, HEIGHT_FIELDS)}
          {renderNumericGroup(AR.settings.printThemeGroups.spacing, SPACING_FIELDS)}

          <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60 space-y-2.5">
            <h3 className="text-xs font-bold text-[#14476B]">
              {AR.settings.printThemeGroups.colors}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {COLOR_FIELDS.map(({ key, label }) => {
                const inputId = `print-theme-${key}`;
                return (
                  <div key={key} className="bg-white border border-slate-200 rounded p-2 space-y-1">
                    <label htmlFor={inputId} className="block text-[11px] font-semibold text-slate-700">
                      {label}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={previewTheme[key]}
                        disabled={isReadOnly}
                        aria-label={`${label} picker`}
                        onChange={(e) => handleColorPickerChange(key, e.target.value)}
                        className="w-8 h-7 p-0.5 border border-slate-300 rounded bg-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                      <input
                        id={inputId}
                        type="text"
                        dir="ltr"
                        maxLength={7}
                        value={colorTextMap[key]}
                        disabled={isReadOnly}
                        onChange={(e) => handleColorTextChange(key, e.target.value)}
                        onBlur={() => handleColorTextBlur(key)}
                        className="flex-1 px-2 py-1 text-xs font-mono ltr-field text-left border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={isReadOnly || isSaving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? AR.common.saving : AR.settings.printThemeSaveButton}</span>
            </button>

            <button
              type="button"
              disabled={isReadOnly || isSaving}
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{AR.settings.printThemeResetButton}</span>
            </button>
          </div>

          {errorMsg && <p className="text-xs font-semibold text-red-700">{errorMsg}</p>}
          {savedMsg && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{savedMsg}</span>
            </div>
          )}
        </div>

        {/* Live Miniature Preview Column */}
        <div className="xl:col-span-6 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-800">
            <span>{AR.settings.printThemeLivePreviewTitle}</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-500 ltr-field">
              A4 ({Math.round(previewScale * 100)}%)
            </span>
          </div>

          <div
            ref={previewContainerRef}
            className="border border-slate-300 rounded-md bg-slate-200/80 p-2.5 overflow-hidden flex justify-center"
          >
            <div
              style={{
                position: 'relative',
                width: `${scaledBoxWidth}px`,
                height: `${scaledBoxHeight}px`,
                overflow: 'hidden',
              }}
              className="bg-white shadow-md border border-slate-300"
            >
              <div
                dir="ltr"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '210mm',
                  minHeight: '297mm',
                  padding: '10mm',
                  boxSizing: 'border-box',
                  backgroundColor: '#ffffff',
                  transform: `scale(${previewScale})`,
                  transformOrigin: 'top left',
                }}
              >
                <FormHiring
                  person={SAMPLE_PERSON}
                  application={SAMPLE_APPLICATION}
                  period={SAMPLE_PERIOD}
                  letterhead={db.settings.letterhead}
                  printedAt="08/12/2026 12:00"
                  theme={previewTheme}
                  customSections={db.settings.customSections}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
