import {
  AppSettings,
  AutoBackupResult,
  BackupCreateResult,
  BackupInspectionResult,
  BackupReminderStatus,
  CustomField,
  CustomFieldType,
  CustomSection,
  CustomSectionColumns,
  DocsReturnReceiverType,
  DocumentChecklistItem,
  ExportWorkersXlsxResult,
  FormId,
  LoadDatabaseResult,
  MoveDataFolderResult,
  PersonRecord,
  PrintActionResult,
  PrintTheme,
  PrintexDatabase,
  ResolvedPrintTheme,
  RestoreBackupResult,
  StorageInfo,
  TrashedItem,
  WipeDataResult,
} from '../types/hr';
import { DEFAULT_LETTERHEAD } from '../utils/printFormatters';
import { AR } from '../strings/ar';

export const PRINT_THEME_DEFAULTS: ResolvedPrintTheme = {
  fontSheetPt: 10,
  fontTablePt: 10,
  fontBarPt: 11,
  fontSigTitlePt: 10,
  fontFooterPt: 9,
  fontNotesPt: 10,
  sigBoxHeightMm: 25,
  workerBoxHeightMm: 18,
  notesBlankHeightMm: 14,
  salaryMinHeightMm: 12,
  sheetPaddingPx: 0,
  sectionGapPx: 8,
  cellPaddingPx: 5,
  sigGapPx: 6,
  colorNavy: '#14476B',
  colorHeaderBg: '#f8fafc',
  colorBorder: '#cbd5e1',
  colorText: '#0f172a',
};

export const PRINT_THEME_LIMITS = {
  fontSheetPt: { min: 6, max: 16 },
  fontTablePt: { min: 6, max: 16 },
  fontBarPt: { min: 6, max: 16 },
  fontSigTitlePt: { min: 6, max: 16 },
  fontFooterPt: { min: 6, max: 16 },
  fontNotesPt: { min: 6, max: 16 },
  sigBoxHeightMm: { min: 5, max: 60 },
  workerBoxHeightMm: { min: 5, max: 60 },
  notesBlankHeightMm: { min: 5, max: 60 },
  salaryMinHeightMm: { min: 5, max: 60 },
  sheetPaddingPx: { min: 0, max: 12 },
  sectionGapPx: { min: 0, max: 16 },
  cellPaddingPx: { min: 0, max: 12 },
  sigGapPx: { min: 0, max: 16 },
} as const;

export type PrintThemeNumericKey = keyof typeof PRINT_THEME_LIMITS;
export type PrintThemeColorKey = 'colorNavy' | 'colorHeaderBg' | 'colorBorder' | 'colorText';

const STRICT_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampThemeNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return STRICT_HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

export function sanitizePrintTheme(input?: PrintTheme | null): ResolvedPrintTheme {
  const src: Partial<PrintTheme> = input && typeof input === 'object' ? input : {};
  return {
    fontSheetPt: clampThemeNumber(
      src.fontSheetPt,
      PRINT_THEME_LIMITS.fontSheetPt.min,
      PRINT_THEME_LIMITS.fontSheetPt.max,
      PRINT_THEME_DEFAULTS.fontSheetPt
    ),
    fontTablePt: clampThemeNumber(
      src.fontTablePt,
      PRINT_THEME_LIMITS.fontTablePt.min,
      PRINT_THEME_LIMITS.fontTablePt.max,
      PRINT_THEME_DEFAULTS.fontTablePt
    ),
    fontBarPt: clampThemeNumber(
      src.fontBarPt,
      PRINT_THEME_LIMITS.fontBarPt.min,
      PRINT_THEME_LIMITS.fontBarPt.max,
      PRINT_THEME_DEFAULTS.fontBarPt
    ),
    fontSigTitlePt: clampThemeNumber(
      src.fontSigTitlePt,
      PRINT_THEME_LIMITS.fontSigTitlePt.min,
      PRINT_THEME_LIMITS.fontSigTitlePt.max,
      PRINT_THEME_DEFAULTS.fontSigTitlePt
    ),
    fontFooterPt: clampThemeNumber(
      src.fontFooterPt,
      PRINT_THEME_LIMITS.fontFooterPt.min,
      PRINT_THEME_LIMITS.fontFooterPt.max,
      PRINT_THEME_DEFAULTS.fontFooterPt
    ),
    fontNotesPt: clampThemeNumber(
      src.fontNotesPt,
      PRINT_THEME_LIMITS.fontNotesPt.min,
      PRINT_THEME_LIMITS.fontNotesPt.max,
      PRINT_THEME_DEFAULTS.fontNotesPt
    ),
    sigBoxHeightMm: clampThemeNumber(
      src.sigBoxHeightMm,
      PRINT_THEME_LIMITS.sigBoxHeightMm.min,
      PRINT_THEME_LIMITS.sigBoxHeightMm.max,
      PRINT_THEME_DEFAULTS.sigBoxHeightMm
    ),
    workerBoxHeightMm: clampThemeNumber(
      src.workerBoxHeightMm,
      PRINT_THEME_LIMITS.workerBoxHeightMm.min,
      PRINT_THEME_LIMITS.workerBoxHeightMm.max,
      PRINT_THEME_DEFAULTS.workerBoxHeightMm
    ),
    notesBlankHeightMm: clampThemeNumber(
      src.notesBlankHeightMm,
      PRINT_THEME_LIMITS.notesBlankHeightMm.min,
      PRINT_THEME_LIMITS.notesBlankHeightMm.max,
      PRINT_THEME_DEFAULTS.notesBlankHeightMm
    ),
    salaryMinHeightMm: clampThemeNumber(
      src.salaryMinHeightMm,
      PRINT_THEME_LIMITS.salaryMinHeightMm.min,
      PRINT_THEME_LIMITS.salaryMinHeightMm.max,
      PRINT_THEME_DEFAULTS.salaryMinHeightMm
    ),
    sheetPaddingPx: clampThemeNumber(
      src.sheetPaddingPx,
      PRINT_THEME_LIMITS.sheetPaddingPx.min,
      PRINT_THEME_LIMITS.sheetPaddingPx.max,
      PRINT_THEME_DEFAULTS.sheetPaddingPx
    ),
    sectionGapPx: clampThemeNumber(
      src.sectionGapPx,
      PRINT_THEME_LIMITS.sectionGapPx.min,
      PRINT_THEME_LIMITS.sectionGapPx.max,
      PRINT_THEME_DEFAULTS.sectionGapPx
    ),
    cellPaddingPx: clampThemeNumber(
      src.cellPaddingPx,
      PRINT_THEME_LIMITS.cellPaddingPx.min,
      PRINT_THEME_LIMITS.cellPaddingPx.max,
      PRINT_THEME_DEFAULTS.cellPaddingPx
    ),
    sigGapPx: clampThemeNumber(
      src.sigGapPx,
      PRINT_THEME_LIMITS.sigGapPx.min,
      PRINT_THEME_LIMITS.sigGapPx.max,
      PRINT_THEME_DEFAULTS.sigGapPx
    ),
    colorNavy: sanitizeHexColor(src.colorNavy, PRINT_THEME_DEFAULTS.colorNavy),
    colorHeaderBg: sanitizeHexColor(src.colorHeaderBg, PRINT_THEME_DEFAULTS.colorHeaderBg),
    colorBorder: sanitizeHexColor(src.colorBorder, PRINT_THEME_DEFAULTS.colorBorder),
    colorText: sanitizeHexColor(src.colorText, PRINT_THEME_DEFAULTS.colorText),
  };
}

export function buildPrintThemeCssVars(theme?: PrintTheme | null): Record<string, string> {
  const safe = sanitizePrintTheme(theme);
  return {
    '--hr-font-sheet': `${safe.fontSheetPt}pt`,
    '--hr-font-table': `${safe.fontTablePt}pt`,
    '--hr-font-bar': `${safe.fontBarPt}pt`,
    '--hr-font-sig-title': `${safe.fontSigTitlePt}pt`,
    '--hr-font-footer': `${safe.fontFooterPt}pt`,
    '--hr-font-notes': `${safe.fontNotesPt}pt`,
    '--hr-sig-box-height': `${safe.sigBoxHeightMm}mm`,
    '--hr-worker-box-height': `${safe.workerBoxHeightMm}mm`,
    '--hr-notes-blank-height': `${safe.notesBlankHeightMm}mm`,
    '--hr-salary-min-height': `${safe.salaryMinHeightMm}mm`,
    '--hr-sheet-padding': `${safe.sheetPaddingPx}px`,
    '--hr-section-gap': `${safe.sectionGapPx}px`,
    '--hr-cell-padding': `${safe.cellPaddingPx}px`,
    '--hr-sig-gap': `${safe.sigGapPx}px`,
    '--hr-color-navy': safe.colorNavy,
    '--hr-color-header-bg': safe.colorHeaderBg,
    '--hr-color-border': safe.colorBorder,
    '--hr-color-text': safe.colorText,
  };
}

export const MAX_CUSTOM_SECTIONS = 8;
export const MAX_CUSTOM_FIELDS_PER_SECTION = 12;
export const MAX_CUSTOM_LABEL_LEN = 60;
export const MAX_CUSTOM_VALUE_LEN = 200;
const SAFE_CUSTOM_ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;

function sanitizeCustomId(
  rawId: unknown,
  prefix: string,
  usedIds: Set<string>,
  seedIndex: number
): string {
  if (typeof rawId === 'string') {
    const trimmed = rawId.trim();
    if (SAFE_CUSTOM_ID_RE.test(trimmed) && !usedIds.has(trimmed)) {
      usedIds.add(trimmed);
      return trimmed;
    }
  }
  let counter = seedIndex + 1;
  let candidate = `${prefix}_${counter}`;
  while (usedIds.has(candidate) || candidate.length > 40) {
    counter += 1;
    candidate = `${prefix}_${counter}`;
  }
  usedIds.add(candidate);
  return candidate;
}

export function sanitizePrintSections(input?: unknown): CustomSection[] {
  if (!Array.isArray(input)) return [];

  const usedSectionIds = new Set<string>();
  const usedFieldIds = new Set<string>();
  const cleanSections: CustomSection[] = [];

  for (let sIdx = 0; sIdx < input.length; sIdx += 1) {
    if (cleanSections.length >= MAX_CUSTOM_SECTIONS) break;

    const rawSection = input[sIdx];
    if (!rawSection || typeof rawSection !== 'object' || Array.isArray(rawSection)) {
      continue;
    }

    const src = rawSection as Record<string, unknown>;
    const title =
      typeof src.title === 'string' ? src.title.trim().slice(0, MAX_CUSTOM_LABEL_LEN) : '';
    if (!title) continue;

    const columns: CustomSectionColumns =
      src.columns === 2 || src.columns === 4 ? src.columns : 4;
    const sectionId = sanitizeCustomId(src.id, 'sec', usedSectionIds, sIdx);

    const rawFields = Array.isArray(src.fields) ? src.fields : [];
    const cleanFields: CustomField[] = [];

    for (let fIdx = 0; fIdx < rawFields.length; fIdx += 1) {
      if (cleanFields.length >= MAX_CUSTOM_FIELDS_PER_SECTION) break;

      const rawField = rawFields[fIdx];
      if (!rawField || typeof rawField !== 'object' || Array.isArray(rawField)) {
        continue;
      }

      const fSrc = rawField as Record<string, unknown>;
      const label =
        typeof fSrc.label === 'string'
          ? fSrc.label.trim().slice(0, MAX_CUSTOM_LABEL_LEN)
          : '';
      if (!label) continue;

      const fieldType: CustomFieldType =
        fSrc.type === 'text' || fSrc.type === 'number' || fSrc.type === 'date'
          ? fSrc.type
          : 'text';
      const fieldId = sanitizeCustomId(fSrc.id, 'fld', usedFieldIds, cleanFields.length);

      cleanFields.push({
        id: fieldId,
        label,
        type: fieldType,
      });
    }

    cleanSections.push({
      id: sectionId,
      title,
      columns,
      fields: cleanFields,
    });
  }

  return cleanSections;
}

export function sanitizeCustomValues(input?: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }

  const out: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(input as Record<string, unknown>)) {
    if (!SAFE_CUSTOM_ID_RE.test(rawKey)) continue;
    const strVal =
      typeof rawVal === 'string'
        ? rawVal
        : typeof rawVal === 'number' && Number.isFinite(rawVal)
          ? String(rawVal)
          : '';
    const cleaned = strVal.trim().slice(0, MAX_CUSTOM_VALUE_LEN);
    if (cleaned) {
      out[rawKey] = cleaned;
    }
  }
  return out;
}

export const DEFAULT_REHIRE_GAP_MONTHS = 6;
export const DEFAULT_FOREIGN_DOCUMENT_ITEMS: readonly string[] = ['جواز السفر'];
export const DEFAULT_MALE_ONLY_DOC_LABELS: readonly string[] = [
  'الموقف من التجنيد (للذكور)',
];

export function sanitizeForeignDocumentItems(input?: unknown): string[] {
  if (!Array.isArray(input)) {
    return [...DEFAULT_FOREIGN_DOCUMENT_ITEMS];
  }
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of input) {
    const trimmed = typeof item === 'string' ? item.trim().slice(0, 120) : '';
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      clean.push(trimmed);
    }
  }
  return clean.length > 0 ? clean : [...DEFAULT_FOREIGN_DOCUMENT_ITEMS];
}

export function getApplicableDocItemsByNationality(
  person?: Pick<PersonRecord, 'nationalityType'> | null,
  settings?: Pick<AppSettings, 'documentItems' | 'foreignDocumentItems'> | null
): string[] {
  if (person?.nationalityType === 'foreign') {
    return sanitizeForeignDocumentItems(settings?.foreignDocumentItems);
  }
  return Array.isArray(settings?.documentItems) ? [...settings.documentItems] : [];
}

export function normalizeForeignApplicationChecklists(
  db: PrintexDatabase
): PrintexDatabase {
  if (!Array.isArray(db.applications) || !Array.isArray(db.people)) {
    return db;
  }
  const foreignItems = sanitizeForeignDocumentItems(db.settings?.foreignDocumentItems);
  const maleOnlySet = new Set(
    sanitizeMaleOnlyDocLabels(db.settings?.maleOnlyDocLabels)
  );
  const personById = new Map(db.people.map((p) => [p.id, p]));

  let didChange = false;
  const nextApplications = db.applications.map((app) => {
    const person = personById.get(app.personId);
    if (!person || person.nationalityType !== 'foreign') {
      return app;
    }
    const source = Array.isArray(app.documentsChecklist)
      ? app.documentsChecklist
      : [];
    const isFemale = person.gender === 'أنثى';
    const normalized: DocumentChecklistItem[] = foreignItems.map((label, idx) => {
      const expectedKey = `doc_${idx}`;
      const matched =
        source.find((item) => item && String(item.label || '').trim() === label) ||
        source.find(
          (item) =>
            item &&
            item.key === expectedKey &&
            (!item.label || String(item.label).trim() === label)
        );
      let status: DocumentChecklistItem['status'];
      if (isFemale && maleOnlySet.has(label)) {
        status = 'غير منطبق';
      } else if (!person.gender && matched?.status === 'غير منطبق') {
        status = 'غير منطبق';
      } else {
        status = matched?.status === 'موجود' ? 'موجود' : 'ناقص';
      }
      const note =
        typeof matched?.note === 'string' ? matched.note.slice(0, 200) : '';
      return { key: expectedKey, label, status, note };
    });

    const isIdentical =
      source.length === normalized.length &&
      normalized.every((item, idx) => {
        const prev = source[idx];
        return (
          prev &&
          prev.key === item.key &&
          prev.label === item.label &&
          prev.status === item.status &&
          (prev.note || '') === item.note
        );
      });

    if (isIdentical) {
      return app;
    }
    didChange = true;
    return {
      ...app,
      documentsChecklist: normalized,
    };
  });

  if (!didChange) {
    return db;
  }
  return {
    ...db,
    applications: nextApplications,
  };
}

export function sanitizeMaleOnlyDocLabels(input?: unknown): string[] {
  if (!Array.isArray(input)) {
    return [...DEFAULT_MALE_ONLY_DOC_LABELS];
  }
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of input) {
    const trimmed = typeof item === 'string' ? item.trim() : '';
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      clean.push(trimmed);
    }
  }
  return clean;
}

export function sanitizeRehireGapMonths(value: unknown): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(num)) return DEFAULT_REHIRE_GAP_MONTHS;
  return Math.min(24, Math.max(1, Math.round(num)));
}

export const DEFAULT_BACKUP_REMINDER_DAYS = 3;
export const MIN_BACKUP_REMINDER_DAYS = 1;
export const MAX_BACKUP_REMINDER_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function sanitizeReminderDays(value: unknown): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(num)) return DEFAULT_BACKUP_REMINDER_DAYS;
  return Math.min(
    MAX_BACKUP_REMINDER_DAYS,
    Math.max(MIN_BACKUP_REMINDER_DAYS, Math.round(num))
  );
}

export function validateReminderDays(
  value: unknown
): { ok: true; value: number } | { ok: false; error: string } {
  const raw =
    typeof value === 'string'
      ? value.trim()
      : typeof value === 'number'
        ? String(value)
        : '';
  if (!raw) {
    return { ok: false, error: AR.dataControl.backupReminderInvalidError };
  }
  const num = Number(raw);
  if (
    !Number.isFinite(num) ||
    !Number.isInteger(num) ||
    num < MIN_BACKUP_REMINDER_DAYS ||
    num > MAX_BACKUP_REMINDER_DAYS
  ) {
    return { ok: false, error: AR.dataControl.backupReminderInvalidError };
  }
  return { ok: true, value: num };
}

export function sanitizeLastBackupAt(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || Number.isNaN(Date.parse(trimmed))) return undefined;
  return trimmed;
}

export function stampDatabaseLastBackupAt(
  db: PrintexDatabase,
  timestampIso: string = new Date().toISOString()
): PrintexDatabase {
  const safeIso = sanitizeLastBackupAt(timestampIso) || new Date().toISOString();
  return {
    ...db,
    lastModified: safeIso,
    settings: {
      ...db.settings,
      lastBackupAt: safeIso,
    },
  };
}

export function computeBackupReminderStatus(
  settings?: Pick<AppSettings, 'reminderDays' | 'lastBackupAt'> | null,
  now: Date = new Date()
): BackupReminderStatus {
  const reminderDays = sanitizeReminderDays(settings?.reminderDays);
  const lastBackupAt = sanitizeLastBackupAt(settings?.lastBackupAt);
  if (!lastBackupAt) {
    return {
      reminderDays,
      hasBackup: false,
      daysSinceBackup: null,
      overdueDays: 0,
      isOverdue: false,
      tone: 'amber',
    };
  }
  const lastMs = Date.parse(lastBackupAt);
  const nowMs = now instanceof Date && Number.isFinite(now.getTime()) ? now.getTime() : Date.now();
  const elapsedMs = Math.max(0, nowMs - lastMs);
  const daysSinceBackup = Math.floor(elapsedMs / MS_PER_DAY);
  const overdueDays = Math.max(0, daysSinceBackup - reminderDays);
  const isOverdue = overdueDays > 0;
  const tone: 'green' | 'amber' | 'red' = isOverdue
    ? 'red'
    : daysSinceBackup >= reminderDays ||
        (reminderDays >= 2 && daysSinceBackup === reminderDays - 1)
      ? 'amber'
      : 'green';

  return {
    reminderDays,
    lastBackupAt,
    hasBackup: true,
    daysSinceBackup,
    overdueDays,
    isOverdue,
    tone,
  };
}

export function sanitizeTrashItems(raw: unknown): TrashedItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const clean: TrashedItem[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const src = item as Record<string, unknown>;
    const id = typeof src.id === 'string' ? src.id.trim() : '';
    const sourceId = typeof src.sourceId === 'string' ? src.sourceId.trim() : '';
    const kind =
      src.kind === 'person' || src.kind === 'application' ? src.kind : null;
    if (!id || !sourceId || !kind || seenIds.has(id)) continue;
    seenIds.add(id);

    const snapshot = typeof src.snapshot === 'string' ? src.snapshot : '';
    const deletedAt = typeof src.deletedAt === 'string' ? src.deletedAt : '';
    const deletedByUserId =
      typeof src.deletedByUserId === 'string' && src.deletedByUserId.trim()
        ? src.deletedByUserId.trim()
        : 'المستخدم المحلي';
    const attachmentsRelativePaths = Array.isArray(src.attachmentsRelativePaths)
      ? Array.from(
          new Set(
            src.attachmentsRelativePaths
              .filter((p): p is string => typeof p === 'string' && p.trim() !== '')
              .map((p) => p.replace(/\\/g, '/').trim())
          )
        )
      : [];
    const reason =
      typeof src.reason === 'string' && src.reason.trim()
        ? src.reason.trim()
        : undefined;

    let payload: TrashedItem['payload'];
    if (src.payload && typeof src.payload === 'object' && !Array.isArray(src.payload)) {
      const pSrc = src.payload as Record<string, unknown>;
      payload = {
        person:
          pSrc.person && typeof pSrc.person === 'object' && !Array.isArray(pSrc.person)
            ? (pSrc.person as TrashedItem['payload'] extends infer T
                ? T extends { person?: infer P }
                  ? P
                  : never
                : never)
            : undefined,
        applications: Array.isArray(pSrc.applications)
          ? (pSrc.applications as NonNullable<TrashedItem['payload']>['applications'])
          : [],
        employmentPeriods: Array.isArray(pSrc.employmentPeriods)
          ? (pSrc.employmentPeriods as NonNullable<
              TrashedItem['payload']
            >['employmentPeriods'])
          : [],
        primaryEmployeeCode:
          typeof pSrc.primaryEmployeeCode === 'number' &&
          Number.isFinite(pSrc.primaryEmployeeCode)
            ? pSrc.primaryEmployeeCode
            : null,
        primaryIdentity:
          typeof pSrc.primaryIdentity === 'string' ? pSrc.primaryIdentity : undefined,
        primaryLabel:
          typeof pSrc.primaryLabel === 'string' ? pSrc.primaryLabel : undefined,
      };
    }

    clean.push({
      id,
      kind,
      sourceId,
      snapshot,
      deletedAt,
      deletedByUserId,
      attachmentsRelativePaths,
      reason,
      payload,
    });
  }
  return clean;
}

function normalizeCustomDataInDatabase(db: PrintexDatabase): PrintexDatabase {
  const customSections = sanitizePrintSections(db.settings?.customSections);
  const rehireGapMonths = sanitizeRehireGapMonths(db.settings?.rehireGapMonths);
  const reminderDays = sanitizeReminderDays(db.settings?.reminderDays);
  const lastBackupAt = sanitizeLastBackupAt(db.settings?.lastBackupAt);
  const foreignDocumentItems = sanitizeForeignDocumentItems(
    db.settings?.foreignDocumentItems
  );
  const maleOnlyDocLabels = sanitizeMaleOnlyDocLabels(db.settings?.maleOnlyDocLabels);
  const trash = sanitizeTrashItems(db.trash);
  const applications = Array.isArray(db.applications)
    ? db.applications.map((app) =>
        app.customValues !== undefined
          ? {
              ...app,
              customValues: sanitizeCustomValues(app.customValues),
            }
          : app
      )
    : db.applications;

  const { lastBackupAt: _rawLastBackupAt, ...restSettings } = db.settings || ({} as AppSettings);
  void _rawLastBackupAt;

  return {
    ...db,
    applications,
    trash,
    settings: {
      ...restSettings,
      rehireGapMonths,
      reminderDays,
      ...(lastBackupAt !== undefined ? { lastBackupAt } : {}),
      foreignDocumentItems,
      maleOnlyDocLabels,
      customSections,
    },
  };
}

export interface PrintexElectronBridge {
  isElectron: boolean;
  getInfo: () => Promise<StorageInfo>;
  loadDatabase: () => Promise<LoadDatabaseResult>;
  saveDatabase: (db: PrintexDatabase) => Promise<{ savedAt: string; info: StorageInfo }>;
  saveAttachment: (payload: {
    fileName: string;
    base64Data: string;
  }) => Promise<{ relativePath: string; sizeBytes: number }>;
  readAttachment: (relativePath: string) => Promise<string | null>;
  deleteAttachment?: (payload: {
    relativePath: string;
    applicationId?: string;
  }) => Promise<{ ok: boolean; deleted: boolean; reason?: string }>;
  deleteTrashAttachments?: (payload: {
    trashId: string;
    relativePaths: string[];
  }) => Promise<{
    ok: boolean;
    deletedCount: number;
    skippedPaths: string[];
    reason?: string;
  }>;
  selectFolder: (
    optionsOrTitle?: string | { title?: string; defaultPath?: string }
  ) => Promise<string | null>;
  setDataFolder: (folderPath: string) => Promise<StorageInfo>;
  setReadOnlyMode: (isReadOnly: boolean) => Promise<StorageInfo>;
  printForm: (payload: {
    formId: string;
    recordId: string;
    query?: {
      receiverType?: DocsReturnReceiverType;
      delegateName?: string;
      delegateId?: string;
    };
  }) => Promise<PrintActionResult>;
  exportFormPdf: (payload: {
    formId: string;
    recordId: string;
    suggestedFileName: string;
  }) => Promise<PrintActionResult>;
  exportActiveWorkersXlsx?: () => Promise<ExportWorkersXlsxResult>;
  createBackupZip: (targetFolderPath: string) => Promise<BackupCreateResult>;
  selectAndInspectBackupZip: () => Promise<BackupInspectionResult | null>;
  restoreBackupZip: (payload: {
    zipFilePath: string;
    restoreAsReadOnly: boolean;
  }) => Promise<RestoreBackupResult>;
  moveDataFolder: (destinationFolderPath: string) => Promise<MoveDataFolderResult>;
  wipeAllData: (payload: {
    backupZipPath: string;
    confirmationText: string;
    acknowledged: boolean;
  }) => Promise<WipeDataResult>;
  runAutoDailyBackup: (payload?: {
    targetFolderPath?: string;
    force?: boolean;
  }) => Promise<AutoBackupResult>;
}

declare global {
  interface Window {
    printexAPI?: PrintexElectronBridge;
  }
}

export const BROWSER_DB_KEY = 'printex_hr_database_v1';
export const BROWSER_DB_BAK_KEY = 'printex_hr_database_v1_bak';
export const BROWSER_READONLY_KEY = 'printex_hr_readonly_v1';
export const BROWSER_ATTACHMENTS_PREFIX = 'printex_hr_att_';

export function createInitialDatabase(
  dataFolderPath = 'AppData/Local/PrintexHR'
): PrintexDatabase {
  return {
    schemaVersion: 1,
    lastModified: new Date().toISOString(),
    people: [],
    applications: [],
    employmentPeriods: [],
    auditLogs: [],
    trash: [],
    settings: {
      initialHeadcount: 500,
      highestPayrollCode: 0,
      rehireGapMonths: DEFAULT_REHIRE_GAP_MONTHS,
      departments: [
        'القص',
        'الخياطة',
        'الجودة',
        'التشطيب والتعبئة',
        'المكواة',
        'المخازن',
        'الصيانة',
        'الشؤون الإدارية',
      ],
      jobTitles: [
        'عامل أوفر',
        'عامل سنجر',
        'عامل أورليه',
        'مساعد خط',
        'مراقب جودة',
        'عامل قص',
        'عامل تعبئة وتغليف',
        'مكوجي',
        'فني صيانة',
        'أمين مخزن',
        'مشرف خط',
      ],
      stations: [
        'العاشر من رمضان - الأردنية',
        'العاشر من رمضان - الحي العاشر',
        'بلبيس',
        'الزقازيق',
        'أبو حماد',
        'منيا القمح',
        'الخانكة',
        'العبور',
        'السلام',
      ],
      exitReasons: ['استقالة', 'انقطاع', 'فصل', 'انتهاء عقد', 'أخرى'],
      documentItems: [
        'أصل شهادة الميلاد',
        'صورة بطاقة الرقم القومي / جواز السفر',
        'شهادة المؤهل الدراسي',
        'الموقف من التجنيد (للذكور)',
        'فيش وتشبيه حديث موجه للمصنع',
        'كعب عمل',
        'عدد 4 صور شخصية',
        'استمارة 111 / الكشف الطبي',
      ],
      foreignDocumentItems: [...DEFAULT_FOREIGN_DOCUMENT_ITEMS],
      maleOnlyDocLabels: [...DEFAULT_MALE_ONLY_DOC_LABELS],
      dataFolderPath,
      autoBackupEnabled: false,
      autoBackupFolderPath: '',
      reminderDays: DEFAULT_BACKUP_REMINDER_DAYS,
      companyHeader: {
        nameEn: 'ESSAM M.SOGHYER & CO.',
        nameAr: 'عصام محمد صغير وشركاه',
        addressEn: 'Misr and Sudan St. Ind Zone B2. 10 th of Ramadan, Cairo, Egypt',
        addressAr: 'شارع مصر والسودان . المنطقة الصناعية بـ2، العاشر من رمضان، القاهرة . مصر',
        contactLine: 'هاتف: 0020 55 449 8319 – 0020 55 449 8301 — info@printex.eg.com',
      },
      letterhead: { ...DEFAULT_LETTERHEAD },
      printTheme: { ...PRINT_THEME_DEFAULTS },
      customSections: [],
    },
  };
}

export function getBrowserStorageInfo(): StorageInfo {
  const isReadOnlyMode = localStorage.getItem(BROWSER_READONLY_KEY) === 'true';
  return {
    isElectron: false,
    dataFolderPath: 'تخزين المتصفح المحلي (معاينة)',
    dataFilePath: 'localStorage/printex_hr_database_v1',
    isReadOnlyMode,
    isHijackedPath: false,
    hijackedReason: '',
    lastBackupFolderPath: '',
  };
}

export const storageService = {
  isElectron(): boolean {
    return Boolean(window.printexAPI?.isElectron);
  },

  async getInfo(): Promise<StorageInfo> {
    if (window.printexAPI?.getInfo) {
      return window.printexAPI.getInfo();
    }
    return getBrowserStorageInfo();
  },

  async selectFolder(
    optionsOrTitle?: string | { title?: string; defaultPath?: string }
  ): Promise<string | null> {
    if (window.printexAPI?.selectFolder) {
      return window.printexAPI.selectFolder(optionsOrTitle);
    }
    return null;
  },

  async setReadOnlyMode(isReadOnly: boolean): Promise<StorageInfo> {
    if (window.printexAPI?.setReadOnlyMode) {
      return window.printexAPI.setReadOnlyMode(isReadOnly);
    }
    localStorage.setItem(BROWSER_READONLY_KEY, isReadOnly ? 'true' : 'false');
    return getBrowserStorageInfo();
  },

  async loadDatabase(): Promise<LoadDatabaseResult> {
    if (window.printexAPI) {
      const result = await window.printexAPI.loadDatabase();
      if (result.database?.settings) {
        if (result.database.settings.printTheme) {
          result.database.settings.printTheme = sanitizePrintTheme(
            result.database.settings.printTheme
          );
        }
        result.database = normalizeCustomDataInDatabase(result.database);
      }
      return result;
    }

    let recoveredFromBackup = false;
    let db: PrintexDatabase | null = null;

    const tryParse = (raw: string | null): PrintexDatabase | null => {
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PrintexDatabase;
      if (!parsed || !Array.isArray(parsed.people) || !parsed.settings) return null;
      return parsed;
    };

    try {
      db = tryParse(localStorage.getItem(BROWSER_DB_KEY));
    } catch {
      db = null;
    }

    if (!db) {
      try {
        db = tryParse(localStorage.getItem(BROWSER_DB_BAK_KEY));
        if (db) {
          recoveredFromBackup = true;
          localStorage.setItem(BROWSER_DB_KEY, JSON.stringify(db));
        }
      } catch {
        db = null;
      }
    }

    if (!db) {
      db = createInitialDatabase('تخزين المتصفح المحلي (معاينة)');
      localStorage.setItem(BROWSER_DB_KEY, JSON.stringify(db));
    }

    const defaults = createInitialDatabase('تخزين المتصفح المحلي (معاينة)');
    db.settings = {
      ...defaults.settings,
      ...db.settings,
      letterhead: {
        ...DEFAULT_LETTERHEAD,
        ...(db.settings.letterhead || {}),
      },
      ...(db.settings.printTheme
        ? { printTheme: sanitizePrintTheme(db.settings.printTheme) }
        : {}),
      customSections: sanitizePrintSections(db.settings.customSections),
    };
    db = normalizeCustomDataInDatabase(db);

    return {
      database: db,
      recoveredFromBackup,
      info: getBrowserStorageInfo(),
    };
  },

  async saveDatabase(nextDb: PrintexDatabase): Promise<{ savedAt: string; info: StorageInfo }> {
    const withTheme: PrintexDatabase = nextDb.settings?.printTheme
      ? {
          ...nextDb,
          settings: {
            ...nextDb.settings,
            printTheme: sanitizePrintTheme(nextDb.settings.printTheme),
          },
        }
      : nextDb;
    const normalizedDb = normalizeForeignApplicationChecklists(
      normalizeCustomDataInDatabase(withTheme)
    );

    if (window.printexAPI) {
      return window.printexAPI.saveDatabase(normalizedDb);
    }

    const info = getBrowserStorageInfo();
    if (info.isReadOnlyMode) {
      throw new Error('التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن حفظ تعديلات.');
    }

    const payload: PrintexDatabase = {
      ...normalizedDb,
      schemaVersion: 1,
      lastModified: new Date().toISOString(),
    };

    const serialized = JSON.stringify(payload);
    // Keep shadow backup before overwriting primary key
    const existing = localStorage.getItem(BROWSER_DB_KEY);
    if (existing) {
      localStorage.setItem(BROWSER_DB_BAK_KEY, existing);
    }
    localStorage.setItem(BROWSER_DB_KEY, serialized);

    return {
      savedAt: payload.lastModified,
      info,
    };
  },

  async saveAttachment(
    fileName: string,
    dataUrl: string
  ): Promise<{ relativePath: string; sizeBytes: number }> {
    if (window.printexAPI) {
      return window.printexAPI.saveAttachment({ fileName, base64Data: dataUrl });
    }

    const info = getBrowserStorageInfo();
    if (info.isReadOnlyMode) {
      throw new Error('التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن إرفاق ملفات.');
    }

    const key = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${fileName}`;
    const relativePath = `attachments/${key}`;
    try {
      localStorage.setItem(`${BROWSER_ATTACHMENTS_PREFIX}${relativePath}`, dataUrl);
    } catch {
      throw new Error(
        'مساحة تخزين المتصفح ممتلئة. في تطبيق Electron على Windows تُحفظ المرفقات على القرص الصلب مباشرة.'
      );
    }
    const base64Length = dataUrl.includes(',') ? dataUrl.split(',')[1].length : dataUrl.length;
    return {
      relativePath,
      sizeBytes: Math.round((base64Length * 3) / 4),
    };
  },

  async readAttachment(relativePath: string): Promise<string | null> {
    if (window.printexAPI) {
      return window.printexAPI.readAttachment(relativePath);
    }
    return localStorage.getItem(`${BROWSER_ATTACHMENTS_PREFIX}${relativePath}`);
  },

  async deleteTrashAttachments(
    trashId: string,
    relativePaths: string[]
  ): Promise<{
    ok: boolean;
    deletedCount: number;
    skippedPaths: string[];
    reason?: string;
  }> {
    if (!Array.isArray(relativePaths) || relativePaths.length === 0) {
      return { ok: true, deletedCount: 0, skippedPaths: [] };
    }
    if (window.printexAPI?.deleteTrashAttachments) {
      return window.printexAPI.deleteTrashAttachments({ trashId, relativePaths });
    }
    const info = getBrowserStorageInfo();
    if (info.isReadOnlyMode) {
      throw new Error(
        'التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن حذف مرفقات.'
      );
    }
    let deletedCount = 0;
    const skippedPaths: string[] = [];
    for (const rawRel of relativePaths) {
      const normalizedRel = String(rawRel || '')
        .replace(/\\/g, '/')
        .trim();
      if (
        !normalizedRel ||
        normalizedRel.includes('\0') ||
        normalizedRel.startsWith('/') ||
        normalizedRel.split('/').includes('..') ||
        !normalizedRel.startsWith('attachments/')
      ) {
        skippedPaths.push(rawRel);
        continue;
      }
      localStorage.removeItem(`${BROWSER_ATTACHMENTS_PREFIX}${normalizedRel}`);
      deletedCount += 1;
    }
    return { ok: true, deletedCount, skippedPaths };
  },

  async printForm(formId: FormId, recordId: string): Promise<PrintActionResult> {
    if (window.printexAPI?.printForm) {
      // Frozen Electron IPC/App hash route maps 'hiring' via 'approval' slot cleanly
      const ipcFormId = formId === 'hiring' ? 'approval' : formId;
      return window.printexAPI.printForm({ formId: ipcFormId, recordId });
    }
    return {
      status: 'error',
      message: AR.forms.preview.desktopOnlyMessage,
    };
  },

  async printDocsReturn(
    periodId: string,
    preview?: {
      receiverType?: DocsReturnReceiverType;
      delegateName?: string;
      delegateId?: string;
    }
  ): Promise<PrintActionResult> {
    if (window.printexAPI?.printForm) {
      return window.printexAPI.printForm({
        formId: 'docs-return',
        recordId: periodId,
        ...(preview ? { query: preview } : {}),
      });
    }
    return {
      status: 'error',
      message: AR.forms.preview.desktopOnlyMessage,
    };
  },

  async exportActiveWorkersXlsx(): Promise<ExportWorkersXlsxResult> {
    if (window.printexAPI?.exportActiveWorkersXlsx) {
      return window.printexAPI.exportActiveWorkersXlsx();
    }
    const info = getBrowserStorageInfo();
    if (info.isReadOnlyMode) {
      return {
        status: 'error',
        message: AR.reports.exportReadOnlyError,
      };
    }
    return {
      status: 'error',
      message: AR.reports.exportDesktopOnlyError,
    };
  },

  async exportFormPdf(
    formId: FormId,
    recordId: string,
    suggestedFileName: string
  ): Promise<PrintActionResult> {
    if (window.printexAPI?.exportFormPdf) {
      const ipcFormId = formId === 'hiring' ? 'approval' : formId;
      return window.printexAPI.exportFormPdf({
        formId: ipcFormId,
        recordId,
        suggestedFileName,
      });
    }
    return {
      status: 'error',
      message: AR.forms.preview.desktopOnlyMessage,
    };
  },
};
