import {
  ApplicationRecord,
  CustomField,
  CustomSection,
  EmploymentPeriodRecord,
  LetterheadSettings,
  PersonRecord,
  PrintTheme,
  ResolvedPrintTheme,
} from '../types/hr';
import {
  sanitizeCustomValues,
  sanitizePrintSections,
  sanitizePrintTheme,
} from '../services/storageService';
import {
  formatApplicationKindBadge,
  PRACTICAL_TEST_OPTIONS,
} from '../services/hrOperations';
import {
  normalizeMaritalForGender,
  normalizeReligionForGender,
  parseEgyptianNationalId,
  pickGendered,
} from './validation';
import {
  DEFAULT_LETTERHEAD,
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYYHHMM,
  formatSalaryEgp,
  resolveMilitaryStatusDisplay,
  resolvePersonGender,
  safePrintText,
} from './printFormatters';
import { AR } from '../strings/ar';

export interface WordFormExportInput {
  person: PersonRecord;
  application: ApplicationRecord;
  period?: EmploymentPeriodRecord;
  letterhead?: LetterheadSettings;
  printedAt?: string;
  theme?: PrintTheme;
  customSections?: CustomSection[];
  previousPeriodsCount?: number;
}

export interface WordLogoAsset {
  dataUri: string;
  widthPt: number;
  heightPt: number;
}

export interface WordExportOptions {
  logoLoader?: (logoPath?: string) => Promise<WordLogoAsset>;
  onDownload?: (blob: Blob, fileName: string) => void;
}

export interface WordLayoutPlan {
  compressionLevel: number;
  pageMarginPt: number;
  budgetPt: number;
  totalHeightPt: number;
  fitsSinglePage: boolean;
  sheetFontPt: number;
  tableFontPt: number;
  barFontPt: number;
  sigTitleFontPt: number;
  footerFontPt: number;
  notesFontPt: number;
  cellPadVPt: number;
  cellPadHPt: number;
  sectionGapPt: number;
  subGapPt: number;
  barHeightPt: number;
  dataRowHeightPt: number;
  salaryHeightPt: number;
  kindHeightPt: number;
  notesLineHeightPt: number;
  notesHeightPt: number;
  sigBoxHeightPt: number;
  sigHeaderHeightPt: number;
  sigDateHeightPt: number;
  workerBoxHeightPt: number;
  footerHeightPt: number;
  letterheadHeightPt: number;
  titleBlockHeightPt: number;
  logoHeightPt: number;
  logoWidthPt: number;
  lineHeightTablePt: number;
  lineHeightNotesPt: number;
  lineHeightMetaPt: number;
  customSectionsHeightPt: number;
  breakdownPt: Record<string, number>;
}

const FONT_STACK = "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif";
const MONO_FONT_STACK = "Consolas, 'Courier New', monospace";
const A4_WIDTH_PT = 595.3;
const A4_HEIGHT_PT = 841.9;
const TRAILING_PARA_RESERVE_PT = 12;
const MIN_FONT_PT = 8;
const MAX_LOGO_WIDTH_PT = 108;
const MAX_LOGO_HEIGHT_PT = 36;
const DEFAULT_LOGO_WIDTH_PT = 106;
const DEFAULT_LOGO_HEIGHT_PT = 34;
const BASE_PAGE_MARGIN_PT = 28.4; // ~10mm
const SAFE_DATA_IMAGE_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeWordFileName(workerName: string): string {
  const cleaned = String(workerName || '')
    .replace(/[<>:"/\\|?*\x00-\x1F\x7F]/g, '')
    .replace(/\.+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const safeBase = cleaned || 'عامل';
  return `${AR.forms.preview.wordFileNamePrefix}${safeBase}.doc`;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function pxToPt(px: number): number {
  return round1(px * 0.75);
}

function mmToPt(mm: number): number {
  return round1(mm * 2.8346);
}

function fitLogoDimensionsPt(
  naturalWidth: number,
  naturalHeight: number
): { widthPt: number; heightPt: number } {
  if (
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return { widthPt: DEFAULT_LOGO_WIDTH_PT, heightPt: DEFAULT_LOGO_HEIGHT_PT };
  }
  const scale = Math.min(
    MAX_LOGO_WIDTH_PT / naturalWidth,
    MAX_LOGO_HEIGHT_PT / naturalHeight
  );
  return {
    widthPt: Math.max(18, round1(naturalWidth * scale)),
    heightPt: Math.max(12, round1(naturalHeight * scale)),
  };
}

function validateLogoAsset(asset: WordLogoAsset | null | undefined): WordLogoAsset {
  if (!asset || typeof asset.dataUri !== 'string') {
    throw new Error(AR.forms.preview.wordLogoError);
  }
  const trimmedUri = asset.dataUri.trim();
  if (!SAFE_DATA_IMAGE_URI_RE.test(trimmedUri)) {
    throw new Error(AR.forms.preview.wordLogoError);
  }
  const widthPt =
    Number.isFinite(asset.widthPt) && asset.widthPt > 0
      ? Math.min(MAX_LOGO_WIDTH_PT, asset.widthPt)
      : DEFAULT_LOGO_WIDTH_PT;
  const heightPt =
    Number.isFinite(asset.heightPt) && asset.heightPt > 0
      ? Math.min(MAX_LOGO_HEIGHT_PT, asset.heightPt)
      : DEFAULT_LOGO_HEIGHT_PT;
  return {
    dataUri: trimmedUri,
    widthPt: round1(widthPt),
    heightPt: round1(heightPt),
  };
}

function loadSingleLogoImage(src: string): Promise<WordLogoAsset> {
  return new Promise<WordLogoAsset>((resolve, reject) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      reject(new Error(AR.forms.preview.wordLogoError));
      return;
    }

    const cleanSrc = src.trim();
    if (!cleanSrc) {
      reject(new Error(AR.forms.preview.wordLogoError));
      return;
    }

    const img = new Image();
    let settled = false;
    const finishError = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(AR.forms.preview.wordLogoError));
    };

    const timer = setTimeout(finishError, 4000);

    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          reject(new Error(AR.forms.preview.wordLogoError));
          return;
        }
        if (SAFE_DATA_IMAGE_URI_RE.test(cleanSrc)) {
          const dims = fitLogoDimensionsPt(w, h);
          resolve({ dataUri: cleanSrc, ...dims });
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error(AR.forms.preview.wordLogoError));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUri = canvas.toDataURL('image/png');
        const dims = fitLogoDimensionsPt(w, h);
        resolve(validateLogoAsset({ dataUri, ...dims }));
      } catch {
        reject(new Error(AR.forms.preview.wordLogoError));
      }
    };

    img.onerror = finishError;
    img.src = cleanSrc;
  });
}

export async function loadLogoAsDataUri(logoPath?: string): Promise<WordLogoAsset> {
  const primary = safePrintText(logoPath) || DEFAULT_LETTERHEAD.logoPath;
  const fallback = './build/icon.png';

  try {
    return validateLogoAsset(await loadSingleLogoImage(primary));
  } catch {
    if (primary === fallback) {
      throw new Error(AR.forms.preview.wordLogoError);
    }
    try {
      return validateLogoAsset(await loadSingleLogoImage(fallback));
    } catch {
      throw new Error(AR.forms.preview.wordLogoError);
    }
  }
}

function countCustomSectionRows(sections: CustomSection[]): number {
  let total = 0;
  for (const s of sections) {
    if (s.fields.length === 0) continue;
    total += s.columns === 2 ? s.fields.length : Math.ceil(s.fields.length / 2);
  }
  return total;
}

/**
 * Deterministic single-page A4 height-budget planner.
 * Computes exact row heights (pt) and progressively tightens padding, gaps,
 * heights, and font sizes (never below 8pt) until totalHeightPt <= budgetPt.
 */
export function computeWordLayoutPlan(
  mergedTheme: ResolvedPrintTheme,
  customSections: CustomSection[],
  logoAsset: Pick<WordLogoAsset, 'widthPt' | 'heightPt'>,
  logoPosition: LetterheadSettings['logoPosition'] = 'right'
): WordLayoutPlan {
  const pageMarginPt = round1(BASE_PAGE_MARGIN_PT + pxToPt(mergedTheme.sheetPaddingPx));
  const budgetPt = round1(A4_HEIGHT_PT - 2 * pageMarginPt - TRAILING_PARA_RESERVE_PT);

  const nonEmptySections = customSections.filter((s) => s.fields.length > 0);
  const customSectionCount = nonEmptySections.length;
  const customRowCount = countCustomSectionRows(nonEmptySections);

  const levels = [
    { padV: 3, padH: 4.5, gap: 6, subGap: 3.5, rowH: 18, barH: 16.5, salH: 23, kindH: 21, noteLineH: 17, sigScale: 0.92, workerScale: 0.72, fontDelta: 0, lineAdd: 2.5, logoMaxH: 34, footH: 16, titleH: 44 },
    { padV: 2.5, padH: 4, gap: 4.5, subGap: 3, rowH: 16.5, barH: 15, salH: 21, kindH: 19.5, noteLineH: 16, sigScale: 0.82, workerScale: 0.62, fontDelta: -0.5, lineAdd: 2, logoMaxH: 31, footH: 15, titleH: 40 },
    { padV: 2, padH: 3.5, gap: 3.5, subGap: 2.5, rowH: 15, barH: 14, salH: 19, kindH: 18, noteLineH: 15, sigScale: 0.72, workerScale: 0.56, fontDelta: -1, lineAdd: 1.5, logoMaxH: 28, footH: 14, titleH: 37 },
    { padV: 1.5, padH: 3, gap: 2.5, subGap: 2, rowH: 14, barH: 13, salH: 17.5, kindH: 16.5, noteLineH: 14, sigScale: 0.64, workerScale: 0.5, fontDelta: -1.5, lineAdd: 1.2, logoMaxH: 25, footH: 13, titleH: 34 },
    { padV: 1.2, padH: 2.5, gap: 2, subGap: 1.5, rowH: 13, barH: 12.5, salH: 16, kindH: 15.5, noteLineH: 13.5, sigScale: 0.56, workerScale: 0.45, fontDelta: -2, lineAdd: 1, logoMaxH: 23, footH: 12.5, titleH: 31 },
    { padV: 1, padH: 2.5, gap: 1.5, subGap: 1, rowH: 12, barH: 12, salH: 15, kindH: 14.5, noteLineH: 13, sigScale: 0.48, workerScale: 0.4, fontDelta: -3, lineAdd: 0.8, logoMaxH: 20, footH: 12, titleH: 29 },
  ];

  const baseCellPadV = Math.min(4, Math.max(1.5, pxToPt(mergedTheme.cellPaddingPx) * 0.75));
  const baseSectionGap = Math.min(8, Math.max(2.5, pxToPt(mergedTheme.sectionGapPx)));
  const rawSigPt = mmToPt(mergedTheme.sigBoxHeightMm);
  const rawWorkerPt = mmToPt(mergedTheme.workerBoxHeightMm);
  const aspect = logoAsset.heightPt > 0 ? logoAsset.widthPt / logoAsset.heightPt : 3.12;

  let chosenPlan: WordLayoutPlan | null = null;

  for (let i = 0; i < levels.length; i++) {
    const lv = levels[i];
    const sheetFontPt = Math.max(MIN_FONT_PT, round1(mergedTheme.fontSheetPt + lv.fontDelta));
    const tableFontPt = Math.max(MIN_FONT_PT, round1(Math.min(9.5, mergedTheme.fontTablePt) + lv.fontDelta));
    const barFontPt = Math.max(MIN_FONT_PT, round1(Math.min(10.5, mergedTheme.fontBarPt) + lv.fontDelta));
    const sigTitleFontPt = Math.max(MIN_FONT_PT, round1(Math.min(9, mergedTheme.fontSigTitlePt) + lv.fontDelta));
    const footerFontPt = Math.max(MIN_FONT_PT, round1(Math.min(8.5, mergedTheme.fontFooterPt) + lv.fontDelta));
    const notesFontPt = Math.max(MIN_FONT_PT, round1(Math.min(9.5, mergedTheme.fontNotesPt) + lv.fontDelta));

    const lineHeightTablePt = round1(tableFontPt + lv.lineAdd);
    const lineHeightNotesPt = round1(notesFontPt + lv.lineAdd);
    const lineHeightMetaPt = round1(MIN_FONT_PT + Math.max(1.5, lv.lineAdd));

    const cellPadVPt = round1(Math.min(baseCellPadV, lv.padV));
    const cellPadHPt = lv.padH;
    const sectionGapPt = round1(Math.min(baseSectionGap, lv.gap));
    const subGapPt = lv.subGap;

    const minRowH = round1(lineHeightTablePt + 2 * cellPadVPt + 1);
    const dataRowHeightPt = Math.max(minRowH, lv.rowH);
    const barHeightPt = Math.max(round1(barFontPt + 4), lv.barH);
    const salaryHeightPt = Math.max(minRowH, lv.salH);
    const kindHeightPt = Math.max(round1(tableFontPt + 7), lv.kindH);
    const notesLineHeightPt = Math.max(round1(lineHeightNotesPt + 2), lv.noteLineH);
    const notesHeightPt = round1(notesLineHeightPt * 2);

    const sigHeaderHeightPt = round1(Math.max(18, sigTitleFontPt * 2 + 2));
    const sigDateHeightPt = 13;
    const sigBoxHeightPt = round1(Math.max(sigHeaderHeightPt + sigDateHeightPt + 12, Math.min(rawSigPt, 66) * lv.sigScale + 12 * (1 - lv.sigScale) * 2.5));
    const workerBoxHeightPt = round1(Math.max(24, Math.min(rawWorkerPt, 42) * lv.workerScale + 6));
    const footerHeightPt = Math.max(round1(footerFontPt + 4), lv.footH);

    const logoHeightPt = round1(Math.min(logoAsset.heightPt, lv.logoMaxH));
    const logoWidthPt = round1(Math.min(MAX_LOGO_WIDTH_PT, logoHeightPt * aspect));
    const detailsTextHeightPt = 5 * 9.5; // 5 letterhead text lines at exact 9.5pt line-height
    const letterheadHeightPt = round1(
      (logoPosition === 'center'
        ? logoHeightPt + 3 + detailsTextHeightPt
        : Math.max(logoHeightPt, detailsTextHeightPt)) + 5
    );
    const titleBlockHeightPt = lv.titleH;

    const personalH = round1(barHeightPt + 7 * dataRowHeightPt + 2);
    const educationH = round1(barHeightPt + dataRowHeightPt + 1);
    const employmentH = round1(barHeightPt + 4 * dataRowHeightPt + subGapPt + salaryHeightPt + subGapPt + kindHeightPt + 2);
    const customSectionsHeightPt =
      customSectionCount > 0
        ? round1(
            customSectionCount * (sectionGapPt + barHeightPt + 1) +
              customRowCount * dataRowHeightPt
          )
        : 0;
    const notesBlockH = round1(notesHeightPt + 2 * Math.max(1.5, cellPadVPt - 1) + 2);
    const signaturesH = round1(barHeightPt + subGapPt + sigBoxHeightPt + subGapPt + workerBoxHeightPt + 2);

    const breakdownPt: Record<string, number> = {
      letterhead: letterheadHeightPt,
      titleMeta: titleBlockHeightPt,
      gapAfterTitle: sectionGapPt,
      personal: personalH,
      gapAfterPersonal: sectionGapPt,
      education: educationH,
      gapAfterEducation: sectionGapPt,
      employment: employmentH,
      gapAfterEmployment: sectionGapPt,
      customSections: customSectionsHeightPt,
      notes: notesBlockH,
      gapAfterNotes: sectionGapPt,
      signatures: signaturesH,
      gapAfterSignatures: sectionGapPt,
      footer: footerHeightPt,
    };

    const totalHeightPt = round1(
      Object.values(breakdownPt).reduce((acc, v) => acc + v, 0)
    );

    chosenPlan = {
      compressionLevel: i,
      pageMarginPt,
      budgetPt,
      totalHeightPt,
      fitsSinglePage: totalHeightPt <= budgetPt,
      sheetFontPt,
      tableFontPt,
      barFontPt,
      sigTitleFontPt,
      footerFontPt,
      notesFontPt,
      cellPadVPt,
      cellPadHPt,
      sectionGapPt,
      subGapPt,
      barHeightPt,
      dataRowHeightPt,
      salaryHeightPt,
      kindHeightPt,
      notesLineHeightPt,
      notesHeightPt,
      sigBoxHeightPt,
      sigHeaderHeightPt,
      sigDateHeightPt,
      workerBoxHeightPt,
      footerHeightPt,
      letterheadHeightPt,
      titleBlockHeightPt,
      logoHeightPt,
      logoWidthPt,
      lineHeightTablePt,
      lineHeightNotesPt,
      lineHeightMetaPt,
      customSectionsHeightPt,
      breakdownPt,
    };

    if (chosenPlan.fitsSinglePage) {
      return chosenPlan;
    }
  }

  return chosenPlan!;
}

function tableBaseStyle(extra = ''): string {
  return `width:100%;border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;table-layout:fixed;${extra}`;
}

function exactLine(lineHeightPt: number, extra = ''): string {
  return `margin:0;padding:0;line-height:${lineHeightPt}pt;mso-line-height-rule:exactly;${extra}`;
}

function renderValueHtml(
  value: unknown,
  lineHeightPt: number,
  opts?: { ltr?: boolean; mono?: boolean; bold?: boolean; color?: string; fontPt?: number }
): string {
  const clean = safePrintText(value);
  if (!clean) {
    return (
      `<span style="display:inline-block;width:90%;border-bottom:1pt dotted #64748b;height:${Math.max(8, lineHeightPt - 3)}pt;line-height:${Math.max(8, lineHeightPt - 3)}pt;mso-line-height-rule:exactly;">&nbsp;</span>`
    );
  }
  const styles: string[] = [
    `line-height:${lineHeightPt}pt`,
    'mso-line-height-rule:exactly',
  ];
  if (opts?.ltr) {
    styles.push('direction:ltr', 'unicode-bidi:embed', 'display:inline-block');
  }
  styles.push(`font-family:${opts?.mono ? MONO_FONT_STACK : FONT_STACK}`);
  if (opts?.bold) styles.push('font-weight:bold');
  if (opts?.color) styles.push(`color:${opts.color}`);
  if (opts?.fontPt) styles.push(`font-size:${Math.max(MIN_FONT_PT, opts.fontPt)}pt`);
  return `<span${opts?.ltr ? ' dir="ltr"' : ''} style="${styles.join(';')};">${escapeHtml(clean)}</span>`;
}

function renderCustomFieldValue(
  field: CustomField,
  safeCustomValues: Record<string, string>
): string {
  const raw = safePrintText(safeCustomValues[field.id]);
  if (!raw) return '';
  if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return formatDateDDMMYYYY(raw);
  }
  return raw;
}

function outerRow(content: string, padBottomPt = 0): string {
  return `<tr><td style="border:0;margin:0;padding:0 0 ${padBottomPt}pt 0;vertical-align:top;">${content}</td></tr>`;
}

export function buildHiringFormWordDocument(
  input: WordFormExportInput,
  logoInput: WordLogoAsset
): string {
  const logo = validateLogoAsset(logoInput);
  const { person, application, period, letterhead, printedAt, theme, customSections } =
    input;

  const mergedTheme = sanitizePrintTheme(theme);
  const navy = mergedTheme.colorNavy;
  const headerBg = mergedTheme.colorHeaderBg;
  const border = mergedTheme.colorBorder;
  const textColor = mergedTheme.colorText;

  const lh: LetterheadSettings = {
    ...DEFAULT_LETTERHEAD,
    ...(letterhead || {}),
  };

  const safeCustomSections = sanitizePrintSections(customSections).filter(
    (s) => s.fields.length > 0
  );
  const safeCustomValues = sanitizeCustomValues(application.customValues);

  const plan = computeWordLayoutPlan(
    mergedTheme,
    safeCustomSections,
    logo,
    lh.logoPosition
  );

  const stamp = printedAt || formatDateTimeDDMMYYYYHHMM();
  const currentYear = String(new Date().getFullYear());

  const birthDateFormatted = (() => {
    if (safePrintText(person.birthDate)) {
      return formatDateDDMMYYYY(person.birthDate);
    }
    if (person.nationalityType === 'egyptian' && safePrintText(person.nationalId)) {
      const parsed = parseEgyptianNationalId(person.nationalId || '');
      if (parsed.valid) {
        return formatDateDDMMYYYY(parsed.data.birthDate);
      }
    }
    return '';
  })();

  const resolvedGender = resolvePersonGender(person);
  const resolvedMilitary = resolveMilitaryStatusDisplay(person);
  const educationValue =
    safePrintText(application.educationLevel) || safePrintText(person.educationLevel);
  const stationValue =
    safePrintText(application.stationAtApplication) || safePrintText(person.station);
  const lastSalaryFormatted = formatSalaryEgp(person.lastSalary);
  const approvedSalary =
    application.monthlySalary !== undefined
      ? application.monthlySalary
      : period?.monthlySalary;
  const approvedSalaryFormatted = formatSalaryEgp(approvedSalary);

  const resolvedHiringKind = application.kind === 'return' ? 'return' : 'new';
  const resolvedPreviousPeriodsCount =
    input.previousPeriodsCount ?? application.previousPeriodsCount ?? 0;
  const hiringKindBadgeText = formatApplicationKindBadge(
    resolvedHiringKind,
    resolvedPreviousPeriodsCount
  );

  const practicalTestDisplay =
    PRACTICAL_TEST_OPTIONS.find(
      (opt) => opt === safePrintText(application.practicalTest)
    ) || safePrintText(application.practicalTest);

  const combinedNotes = [
    safePrintText(application.managerNotes),
    safePrintText(application.applicantNotes),
    safePrintText(application.rehireExceptionNote)
      ? `موافقة استثنائية: ${safePrintText(application.rehireExceptionNote)}`
      : '',
    safePrintText(person.notes),
  ]
    .filter(Boolean)
    .join(' — ');

  const thStyle = (widthPct: string, heightPt = plan.dataRowHeightPt) =>
    `width:${widthPct};height:${heightPt}pt;background-color:${headerBg};border:1pt solid ${border};padding:${plan.cellPadVPt}pt ${plan.cellPadHPt}pt;text-align:right;vertical-align:middle;font-weight:bold;color:#1e293b;font-size:${plan.tableFontPt}pt;font-family:${FONT_STACK};line-height:${plan.lineHeightTablePt}pt;mso-line-height-rule:exactly;`;

  const tdStyle = (widthPct?: string, heightPt = plan.dataRowHeightPt, extra = '') =>
    `${widthPct ? `width:${widthPct};` : ''}height:${heightPt}pt;background-color:#ffffff;border:1pt solid ${border};padding:${plan.cellPadVPt}pt ${plan.cellPadHPt}pt;text-align:right;vertical-align:middle;color:${textColor};font-size:${plan.tableFontPt}pt;font-family:${FONT_STACK};line-height:${plan.lineHeightTablePt}pt;mso-line-height-rule:exactly;${extra}`;

  const sectionBarRow = (title: string, colSpan: number) =>
    `<tr><td colspan="${colSpan}" style="height:${plan.barHeightPt}pt;background-color:${navy};color:#ffffff;font-weight:bold;font-size:${plan.barFontPt}pt;font-family:${FONT_STACK};padding:1.5pt 5pt;border:1pt solid ${navy};text-align:right;vertical-align:middle;line-height:${plan.barFontPt + 2}pt;mso-line-height-rule:exactly;">${escapeHtml(title)}</td></tr>`;

  const logoImgHtml = `<img src="${logo.dataUri}" alt="PRINTEX Logo" width="${Math.round(plan.logoWidthPt * (96 / 72))}" height="${Math.round(plan.logoHeightPt * (96 / 72))}" style="width:${plan.logoWidthPt}pt;height:${plan.logoHeightPt}pt;border:0;display:block;" />`;

  const detailsAlign =
    lh.logoPosition === 'center'
      ? 'center'
      : lh.logoPosition === 'left'
        ? 'right'
        : 'left';

  const companyDetailsHtml =
    `<div dir="ltr" style="${exactLine(11, `direction:ltr;unicode-bidi:embed;text-align:${detailsAlign};font-weight:bold;font-size:9pt;color:${navy};font-family:${FONT_STACK};`)}">${escapeHtml(safePrintText(lh.nameEn))}</div>` +
    `<div style="${exactLine(11, `text-align:${detailsAlign};font-weight:bold;font-size:9pt;color:${textColor};font-family:${FONT_STACK};`)}">${escapeHtml(safePrintText(lh.nameAr))}</div>` +
    `<div dir="ltr" style="${exactLine(9.5, `direction:ltr;unicode-bidi:embed;text-align:${detailsAlign};font-size:${MIN_FONT_PT}pt;color:#334155;font-family:${FONT_STACK};`)}">${escapeHtml(safePrintText(lh.addressEn))}</div>` +
    `<div style="${exactLine(9.5, `text-align:${detailsAlign};font-size:${MIN_FONT_PT}pt;color:#334155;font-family:${FONT_STACK};`)}">${escapeHtml(safePrintText(lh.addressAr))}</div>` +
    `<div style="${exactLine(9.5, `text-align:${detailsAlign};font-size:${MIN_FONT_PT}pt;color:#334155;font-family:${FONT_STACK};`)}">` +
    `<span>${escapeHtml(AR.forms.phonePrefix)} </span>` +
    `<span dir="ltr" style="direction:ltr;unicode-bidi:embed;font-weight:bold;">${escapeHtml(safePrintText(lh.phoneLine))}</span>` +
    `<span> &nbsp;|&nbsp; </span>` +
    `<span dir="ltr" style="direction:ltr;unicode-bidi:embed;font-weight:bold;color:${navy};">${escapeHtml(safePrintText(lh.email))}</span>` +
    `</div>`;

  let letterheadRows = '';
  if (lh.logoPosition === 'center') {
    letterheadRows =
      `<tr><td align="center" style="border:0;padding:0 0 2pt 0;text-align:center;">${logoImgHtml}</td></tr>` +
      `<tr><td style="border:0;border-bottom:1.5pt solid ${navy};padding:0 0 3pt 0;text-align:center;">${companyDetailsHtml}</td></tr>`;
  } else if (lh.logoPosition === 'left') {
    letterheadRows =
      `<tr>` +
      `<td style="width:72%;border:0;border-bottom:1.5pt solid ${navy};padding:0 0 3pt 5pt;vertical-align:middle;text-align:right;">${companyDetailsHtml}</td>` +
      `<td style="width:28%;border:0;border-bottom:1.5pt solid ${navy};padding:0 5pt 3pt 0;vertical-align:middle;text-align:left;" align="left">${logoImgHtml}</td>` +
      `</tr>`;
  } else {
    letterheadRows =
      `<tr>` +
      `<td style="width:28%;border:0;border-bottom:1.5pt solid ${navy};padding:0 0 3pt 5pt;vertical-align:middle;text-align:right;" align="right">${logoImgHtml}</td>` +
      `<td style="width:72%;border:0;border-bottom:1.5pt solid ${navy};padding:0 5pt 3pt 0;vertical-align:middle;text-align:left;">${companyDetailsHtml}</td>` +
      `</tr>`;
  }

  const letterheadNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    letterheadRows +
    `</table>`;

  const titleAndMetaNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    `<tr><td style="border:0;padding:2pt 0 0 0;text-align:center;font-size:12pt;font-weight:bold;color:${navy};font-family:${FONT_STACK};line-height:14pt;mso-line-height-rule:exactly;">${escapeHtml(AR.forms.titles.hiring)}</td></tr>` +
    `<tr><td dir="ltr" style="direction:ltr;unicode-bidi:embed;border:0;padding:0 0 2pt 0;text-align:center;font-size:${MIN_FONT_PT}pt;font-weight:bold;color:#475569;font-family:${FONT_STACK};line-height:10pt;mso-line-height-rule:exactly;">${escapeHtml(AR.forms.subtitleEn)}</td></tr>` +
    `<tr><td align="center" style="border:0;padding:0;text-align:center;">` +
    `<table border="0" cellpadding="0" cellspacing="0" align="center" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;margin:0 auto;">` +
    `<tr><td style="background-color:#f1f5f9;border:1pt solid ${border};padding:1.5pt 8pt;font-size:${MIN_FONT_PT}pt;color:#334155;font-family:${FONT_STACK};text-align:center;white-space:nowrap;line-height:${plan.lineHeightMetaPt}pt;mso-line-height-rule:exactly;">` +
    `${escapeHtml(AR.forms.fields.applicationNumber)}: ` +
    `<span dir="ltr" style="direction:ltr;unicode-bidi:embed;font-family:${MONO_FONT_STACK};font-weight:bold;color:${navy};">${escapeHtml(safePrintText(application.applicationNumber) || '—')}</span>` +
    ` &nbsp;&bull;&nbsp; ` +
    `${escapeHtml(AR.forms.fields.category)}: ` +
    `<span style="font-weight:bold;color:${textColor};">${escapeHtml(safePrintText(application.category) || '—')}</span>` +
    ` &nbsp;&bull;&nbsp; ` +
    `${escapeHtml(AR.forms.fields.printedAt)}: ` +
    `<span dir="ltr" style="direction:ltr;unicode-bidi:embed;font-weight:bold;color:${textColor};">${escapeHtml(stamp)}</span>` +
    `</td></tr></table>` +
    `</td></tr></table>`;

  const identityLabel =
    person.nationalityType === 'egyptian'
      ? AR.forms.fields.nationalId
      : AR.forms.fields.passportWithCountry;
  const identityHtml =
    person.nationalityType === 'egyptian'
      ? renderValueHtml(person.nationalId, plan.lineHeightTablePt, { ltr: true, mono: true, bold: true, fontPt: plan.tableFontPt })
      : renderValueHtml(person.passportNumber, plan.lineHeightTablePt, { ltr: true, mono: true, bold: true, fontPt: plan.tableFontPt }) +
        (safePrintText(person.passportCountry)
          ? ` <span>— ${escapeHtml(safePrintText(person.passportCountry))}</span>`
          : '');
  const nationalityText =
    person.nationalityType === 'egyptian'
      ? pickGendered('nationalityEgyptian', resolvedGender)
      : pickGendered('nationalityForeignShort', resolvedGender);

  const personalNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    sectionBarRow(AR.forms.sections.personal, 4) +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.fullNameAr)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(person.fullNameAr, plan.lineHeightTablePt, { bold: true, fontPt: plan.tableFontPt })}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.fullNameEn)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(person.fullNameEn, plan.lineHeightTablePt, { ltr: true, color: '#334155', fontPt: Math.max(MIN_FONT_PT, plan.tableFontPt - 0.5) })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(identityLabel)}</th>` +
    `<td style="${tdStyle('32%')}">${identityHtml}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.nationality)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(nationalityText, plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.birthDate)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(birthDateFormatted, plan.lineHeightTablePt, { ltr: true, fontPt: plan.tableFontPt })}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.gender)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(resolvedGender, plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.maritalStatus)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(normalizeMaritalForGender(person.maritalStatus, resolvedGender), plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.religion)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(normalizeReligionForGender(person.religion, resolvedGender), plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.militaryStatus)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(resolvedMilitary, plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.phone)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(person.phone, plan.lineHeightTablePt, { ltr: true, mono: true, bold: true, fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.address)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(person.address, plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.station)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(stationValue, plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(pickGendered('lastSalaryField', resolvedGender))}</th>` +
    `<td colspan="3" style="${tdStyle('82%')}">${renderValueHtml(lastSalaryFormatted, plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `</table>`;

  const educationNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    sectionBarRow('② بيانات التعليم', 2) +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.educationLevel)}</th>` +
    `<td style="${tdStyle('82%')}">${renderValueHtml(educationValue, plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `</table>`;

  const employmentNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    sectionBarRow(AR.forms.sections.employment, 4) +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.category)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(application.category, plan.lineHeightTablePt, { bold: true, fontPt: plan.tableFontPt })}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.department)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(period?.department || application.department, plan.lineHeightTablePt, { bold: true, fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.jobTitleAssigned)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(period?.jobTitle || application.jobTitle, plan.lineHeightTablePt, { bold: true, fontPt: plan.tableFontPt })}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.practicalTest)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(practicalTestDisplay, plan.lineHeightTablePt, { fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.approvalDate)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(formatDateDDMMYYYY(application.approvalDate), plan.lineHeightTablePt, { ltr: true, bold: true, fontPt: plan.tableFontPt })}</td>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.actualStartDate)}</th>` +
    `<td style="${tdStyle('32%')}">${renderValueHtml(formatDateDDMMYYYY(period?.actualStartDate), plan.lineHeightTablePt, { ltr: true, bold: true, fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `<tr>` +
    `<th style="${thStyle('18%')}">${escapeHtml(AR.forms.fields.employeeCode)}</th>` +
    `<td colspan="3" style="${tdStyle('82%')}">${renderValueHtml(period?.employeeCode, plan.lineHeightTablePt, { ltr: true, mono: true, bold: true, fontPt: plan.tableFontPt })}</td>` +
    `</tr>` +
    `</table>`;

  const salaryNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle('background-color:#f1f5f9;')}">` +
    `<tr>` +
    `<td style="width:50%;height:${plan.salaryHeightPt}pt;background-color:#f1f5f9;border:1pt solid #94a3b8;padding:${plan.cellPadVPt}pt ${plan.cellPadHPt}pt;font-size:${plan.tableFontPt}pt;font-family:${FONT_STACK};vertical-align:middle;text-align:right;line-height:${plan.lineHeightTablePt}pt;mso-line-height-rule:exactly;">` +
    `<span style="font-weight:bold;color:${textColor};">${escapeHtml(AR.forms.fields.salary)}:</span> ` +
    (approvedSalaryFormatted
      ? `<span style="font-weight:bold;color:${navy};">${escapeHtml(approvedSalaryFormatted)}</span>`
      : `<span style="display:inline-block;width:54%;border-bottom:1pt dotted #64748b;height:9pt;">&nbsp;</span>`) +
    `</td>` +
    `<td style="width:50%;height:${plan.salaryHeightPt}pt;background-color:#f1f5f9;border:1pt solid #94a3b8;padding:${plan.cellPadVPt}pt ${plan.cellPadHPt}pt;font-size:${Math.max(MIN_FONT_PT, plan.tableFontPt - 0.5)}pt;font-family:${FONT_STACK};vertical-align:middle;text-align:right;line-height:${plan.lineHeightTablePt}pt;mso-line-height-rule:exactly;">` +
    `<span style="font-weight:bold;color:#1e293b;">${escapeHtml(AR.forms.fields.gmSalaryApproval)}:</span> ` +
    `<span style="display:inline-block;width:36%;border-bottom:1pt dotted #64748b;height:9pt;">&nbsp;</span>` +
    `</td>` +
    `</tr>` +
    `</table>`;

  const kindNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle('background-color:#f1f5f9;')}">` +
    `<tr>` +
    `<td style="width:100%;height:${plan.kindHeightPt}pt;background-color:#f1f5f9;border:1pt solid #94a3b8;padding:${plan.cellPadVPt}pt ${plan.cellPadHPt}pt;font-size:${plan.tableFontPt}pt;font-family:${FONT_STACK};text-align:right;vertical-align:middle;line-height:${plan.lineHeightTablePt}pt;mso-line-height-rule:exactly;">` +
    `<span style="font-weight:bold;color:${textColor};">${escapeHtml(AR.forms.fields.applicationKind)}:</span>` +
    `<span style="display:inline-block;border:1pt solid ${navy};background-color:#f0f9ff;color:${navy};font-weight:bold;font-size:${Math.max(MIN_FONT_PT, plan.tableFontPt - 0.5)}pt;padding:2pt 6pt;margin-right:6pt;line-height:${Math.max(MIN_FONT_PT, plan.tableFontPt) + 1}pt;mso-line-height-rule:exactly;">${escapeHtml(hiringKindBadgeText)}</span>` +
    `</td>` +
    `</tr>` +
    `</table>`;

  const customSectionOuterRows = safeCustomSections
    .map((section: CustomSection) => {
      const rows: CustomField[][] = [];
      if (section.columns === 2) {
        for (const field of section.fields) {
          rows.push([field]);
        }
      } else {
        for (let i = 0; i < section.fields.length; i += 2) {
          rows.push(section.fields.slice(i, i + 2));
        }
      }
      const colSpan = section.columns === 4 ? 4 : 2;
      const bodyRows = rows
        .map((pair) => {
          if (section.columns === 2 || pair.length === 1) {
            return (
              `<tr>` +
              `<th style="${thStyle('18%')}">${escapeHtml(pair[0].label)}</th>` +
              `<td${section.columns === 4 ? ' colspan="3"' : ''} style="${tdStyle('82%')}">` +
              renderValueHtml(renderCustomFieldValue(pair[0], safeCustomValues), plan.lineHeightTablePt, {
                ltr: pair[0].type !== 'text',
                mono: pair[0].type === 'number',
                fontPt: plan.tableFontPt,
              }) +
              `</td>` +
              `</tr>`
            );
          }
          return (
            `<tr>` +
            `<th style="${thStyle('18%')}">${escapeHtml(pair[0].label)}</th>` +
            `<td style="${tdStyle('32%')}">` +
            renderValueHtml(renderCustomFieldValue(pair[0], safeCustomValues), plan.lineHeightTablePt, {
              ltr: pair[0].type !== 'text',
              mono: pair[0].type === 'number',
              fontPt: plan.tableFontPt,
            }) +
            `</td>` +
            `<th style="${thStyle('18%')}">${escapeHtml(pair[1].label)}</th>` +
            `<td style="${tdStyle('32%')}">` +
            renderValueHtml(renderCustomFieldValue(pair[1], safeCustomValues), plan.lineHeightTablePt, {
              ltr: pair[1].type !== 'text',
              mono: pair[1].type === 'number',
              fontPt: plan.tableFontPt,
            }) +
            `</td>` +
            `</tr>`
          );
        })
        .join('');
      const nested =
        `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
        sectionBarRow(section.title, colSpan) +
        bodyRows +
        `</table>`;
      return outerRow(nested, plan.sectionGapPt);
    })
    .join('');

  const notesInnerHtml = combinedNotes
    ? `<div style="${exactLine(plan.lineHeightNotesPt, `font-size:${plan.notesFontPt}pt;font-family:${FONT_STACK};color:${textColor};white-space:pre-wrap;vertical-align:top;`)}">${escapeHtml(combinedNotes)}</div>`
    : `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
      `<tr><td style="height:${plan.notesLineHeightPt}pt;border:0;border-bottom:1pt dotted #94a3b8;padding:0;vertical-align:top;font-size:${plan.notesFontPt}pt;line-height:${plan.notesLineHeightPt}pt;mso-line-height-rule:exactly;">&nbsp;</td></tr>` +
      `<tr><td style="height:${plan.notesLineHeightPt}pt;border:0;padding:0;vertical-align:top;font-size:${plan.notesFontPt}pt;line-height:${plan.notesLineHeightPt}pt;mso-line-height-rule:exactly;">&nbsp;</td></tr>` +
      `</table>`;

  const notesPadV = Math.max(1.5, round1(plan.cellPadVPt - 1));
  const notesNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    `<tr>` +
    `<th style="width:18%;height:${plan.notesHeightPt}pt;background-color:${headerBg};border:1pt solid ${border};padding:${notesPadV}pt ${plan.cellPadHPt}pt;text-align:right;vertical-align:top;font-weight:bold;color:#1e293b;font-size:${plan.tableFontPt}pt;font-family:${FONT_STACK};line-height:${plan.lineHeightNotesPt}pt;mso-line-height-rule:exactly;">${escapeHtml(AR.forms.sections.notes)}</th>` +
    `<td style="width:82%;height:${plan.notesHeightPt}pt;background-color:#ffffff;border:1pt solid ${border};padding:${notesPadV}pt ${plan.cellPadHPt}pt;text-align:right;vertical-align:top;color:${textColor};font-size:${plan.notesFontPt}pt;font-family:${FONT_STACK};line-height:${plan.lineHeightNotesPt}pt;mso-line-height-rule:exactly;">${notesInnerHtml}</td>` +
    `</tr>` +
    `</table>`;

  const sigInnerSpacerPt = Math.max(
    10,
    round1(plan.sigBoxHeightPt - plan.sigHeaderHeightPt - plan.sigDateHeightPt - 8)
  );
  const sigCell = (title: string) =>
    `<td style="width:32%;height:${plan.sigBoxHeightPt}pt;border:1pt solid #94a3b8;padding:3pt 4pt;vertical-align:top;background-color:#ffffff;">` +
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    `<tr><td style="height:${plan.sigHeaderHeightPt}pt;border:0;padding:0;vertical-align:top;text-align:right;font-weight:bold;font-size:${plan.sigTitleFontPt}pt;color:${navy};font-family:${FONT_STACK};line-height:${plan.sigTitleFontPt + 2}pt;mso-line-height-rule:exactly;">${escapeHtml(title)}</td></tr>` +
    `<tr><td style="height:${sigInnerSpacerPt}pt;border:0;padding:0;font-size:${MIN_FONT_PT}pt;line-height:${sigInnerSpacerPt}pt;mso-line-height-rule:exactly;">&nbsp;</td></tr>` +
    `<tr><td style="height:${plan.sigDateHeightPt}pt;border:0;border-top:1pt dotted #cbd5e1;padding:1.5pt 0 0 0;vertical-align:bottom;font-size:${MIN_FONT_PT}pt;color:#64748b;font-family:${FONT_STACK};line-height:${MIN_FONT_PT + 2}pt;mso-line-height-rule:exactly;">` +
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}"><tr>` +
    `<td style="border:0;padding:0;text-align:right;font-size:${MIN_FONT_PT}pt;color:#64748b;line-height:${MIN_FONT_PT + 2}pt;mso-line-height-rule:exactly;">${escapeHtml(AR.forms.signatureDateLabel)}</td>` +
    `<td dir="ltr" style="direction:ltr;unicode-bidi:embed;border:0;padding:0;text-align:left;font-size:${MIN_FONT_PT}pt;color:#94a3b8;line-height:${MIN_FONT_PT + 2}pt;mso-line-height-rule:exactly;">.... / .... / ........</td>` +
    `</tr></table>` +
    `</td></tr>` +
    `</table>` +
    `</td>`;

  const sigGapCell = `<td style="width:2%;border:0;padding:0;font-size:${MIN_FONT_PT}pt;line-height:${MIN_FONT_PT}pt;mso-line-height-rule:exactly;">&nbsp;</td>`;

  const signaturesBarTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    sectionBarRow(AR.forms.sections.signatures, 5) +
    `</table>`;

  const signaturesGridTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    `<tr>` +
    sigCell(AR.forms.signatures.gmApproval) +
    sigGapCell +
    sigCell(AR.forms.signatures.deptManagerTest) +
    sigGapCell +
    sigCell(AR.forms.signatures.hrManagerStart) +
    `</tr>` +
    `</table>`;

  const workerSigTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    `<tr>` +
    `<td style="width:28%;height:${plan.workerBoxHeightPt}pt;border:1pt solid #94a3b8;border-left:0;padding:3pt 6pt;vertical-align:middle;text-align:right;font-weight:bold;font-size:${plan.sigTitleFontPt}pt;color:${textColor};font-family:${FONT_STACK};line-height:${plan.sigTitleFontPt + 2}pt;mso-line-height-rule:exactly;">${escapeHtml(pickGendered('signatureLine', resolvedGender))}</td>` +
    `<td style="width:44%;height:${plan.workerBoxHeightPt}pt;border-top:1pt solid #94a3b8;border-bottom:1pt solid #94a3b8;border-left:0;border-right:0;padding:3pt 6pt;vertical-align:middle;">` +
    `<div style="${exactLine(10, 'border-bottom:1pt dotted #94a3b8;height:10pt;')}">&nbsp;</div>` +
    `</td>` +
    `<td style="width:28%;height:${plan.workerBoxHeightPt}pt;border:1pt solid #94a3b8;border-right:0;padding:3pt 6pt;vertical-align:middle;text-align:left;font-size:${MIN_FONT_PT}pt;color:#64748b;font-family:${FONT_STACK};line-height:${MIN_FONT_PT + 2}pt;mso-line-height-rule:exactly;">` +
    `${escapeHtml(AR.forms.signatureDateLabel)} <span dir="ltr" style="direction:ltr;unicode-bidi:embed;color:#94a3b8;">.... / .... / ........</span>` +
    `</td>` +
    `</tr>` +
    `</table>`;

  const footerNestedTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    `<tr>` +
    `<td style="width:70%;height:${plan.footerHeightPt}pt;border:0;border-top:1pt solid ${border};padding:3pt 0 0 0;text-align:right;vertical-align:middle;font-size:${plan.footerFontPt}pt;color:#64748b;font-family:${FONT_STACK};line-height:${plan.footerFontPt + 2}pt;mso-line-height-rule:exactly;">` +
    `${escapeHtml(AR.forms.controlFooterCodePrefix)} ` +
    `<span dir="ltr" style="direction:ltr;unicode-bidi:embed;">${escapeHtml(currentYear)}</span>` +
    ` — ${escapeHtml(AR.forms.controlFooterVersionPrefix)} ` +
    `<span dir="ltr" style="direction:ltr;unicode-bidi:embed;">${escapeHtml(AR.forms.versionLabel)}</span>` +
    `</td>` +
    `<td dir="ltr" style="width:30%;height:${plan.footerHeightPt}pt;direction:ltr;unicode-bidi:embed;border:0;border-top:1pt solid ${border};padding:3pt 0 0 0;text-align:left;vertical-align:middle;font-size:${plan.footerFontPt}pt;font-weight:bold;color:#94a3b8;font-family:${FONT_STACK};line-height:${plan.footerFontPt + 2}pt;mso-line-height-rule:exactly;">PRINTEX HR</td>` +
    `</tr>` +
    `</table>`;

  // Single outer <table> directly inside body > div.WordSection1 — zero sibling tables, zero <p> between sections
  const outerTable =
    `<table border="0" cellpadding="0" cellspacing="0" style="${tableBaseStyle()}">` +
    outerRow(letterheadNestedTable, 0) +
    outerRow(titleAndMetaNestedTable, plan.sectionGapPt) +
    outerRow(personalNestedTable, plan.sectionGapPt) +
    outerRow(educationNestedTable, plan.sectionGapPt) +
    outerRow(employmentNestedTable, plan.subGapPt) +
    outerRow(salaryNestedTable, plan.subGapPt) +
    outerRow(kindNestedTable, plan.sectionGapPt) +
    customSectionOuterRows +
    outerRow(notesNestedTable, plan.sectionGapPt) +
    outerRow(signaturesBarTable, plan.subGapPt) +
    outerRow(signaturesGridTable, plan.subGapPt) +
    outerRow(workerSigTable, plan.sectionGapPt) +
    outerRow(footerNestedTable, 0) +
    `</table>`;

  return (
    '\ufeff' +
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" dir="rtl" lang="ar">` +
    `<head>` +
    `<meta charset="utf-8" />` +
    `<title>${escapeHtml(AR.forms.titles.hiring)}</title>` +
    `<style>` +
    `@page WordSection1 { size:${A4_WIDTH_PT}pt ${A4_HEIGHT_PT}pt; margin:${plan.pageMarginPt}pt; }` +
    `div.WordSection1 { page:WordSection1; }` +
    `</style>` +
    `</head>` +
    `<body style="margin:0;padding:0;background-color:#ffffff;direction:rtl;font-family:${FONT_STACK};font-size:${plan.sheetFontPt}pt;color:${textColor};line-height:${plan.lineHeightTablePt}pt;mso-line-height-rule:exactly;">` +
    `<div class="WordSection1" dir="rtl" style="${exactLine(plan.lineHeightTablePt, `direction:rtl;font-family:${FONT_STACK};font-size:${plan.sheetFontPt}pt;color:${textColor};`)}">` +
    outerTable +
    `</div>` +
    `</body>` +
    `</html>`
  );
}

function triggerWordDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke edge cases
    }
  }, 1000);
}

export async function exportHiringFormToWord(
  input: WordFormExportInput,
  options?: WordExportOptions
): Promise<{ fileName: string; byteLength: number }> {
  const logoLoader = options?.logoLoader ?? loadLogoAsDataUri;
  const logoAsset = validateLogoAsset(await logoLoader(input.letterhead?.logoPath));
  const wordHtml = buildHiringFormWordDocument(input, logoAsset);
  const blob = new Blob([wordHtml], { type: 'application/msword;charset=utf-8' });
  const fileName = sanitizeWordFileName(input.person.fullNameAr);
  const downloadFn = options?.onDownload ?? triggerWordDownload;
  downloadFn(blob, fileName);
  return { fileName, byteLength: blob.size };
}
