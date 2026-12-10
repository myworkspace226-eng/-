import {
  FormId,
  GenderType,
  LetterheadSettings,
  NationalityType,
} from '../types/hr';
import { AR } from '../strings/ar';

export const DEFAULT_LETTERHEAD: LetterheadSettings = {
  nameEn: 'ESSAM M.SOGHYER & CO.',
  nameAr: 'عصام محمد صغير وشركاه',
  addressEn: 'Misr and Sudan St. — Ind Zone B2, 10th of Ramadan, Cairo, Egypt',
  addressAr:
    'شارع مصر والسودان . المنطقة الصناعية بـ2 ، العاشر من رمضان ، القاهرة . مصر',
  phoneLine: '0020 55 449 8319 – 0020 55 449 8301',
  email: 'info@printex.eg.com',
  logoPath: './assets/aistudio/logo.png_cd30aedc.png',
  logoPosition: 'right',
};

export function safePrintText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return String(value);
  }
  if (typeof value === 'object') return '';
  const text = String(value).trim();
  if (
    !text ||
    text === 'undefined' ||
    text === 'null' ||
    text === 'NaN' ||
    text === '[object Object]'
  ) {
    return '';
  }
  return text;
}

/**
 * Derives gender from 14-digit Egyptian National ID (13th digit: odd = male, even = female).
 */
export function deriveGenderFromEgyptianId(
  nationalId?: string | null
): GenderType | undefined {
  const clean = safePrintText(nationalId);
  if (!/^\d{14}$/.test(clean)) return undefined;
  const serialGenderDigit = Number(clean.charAt(12));
  if (!Number.isFinite(serialGenderDigit)) return undefined;
  return serialGenderDigit % 2 === 1 ? 'ذكر' : 'أنثى';
}

export function resolvePersonGender(person: {
  nationalityType: NationalityType;
  nationalId?: string;
  gender?: GenderType;
}): GenderType | '' {
  if (person.nationalityType === 'egyptian') {
    return deriveGenderFromEgyptianId(person.nationalId) || person.gender || '';
  }
  return person.gender || '';
}

export function isMilitaryRequired(person: {
  nationalityType: NationalityType;
  nationalId?: string;
  gender?: GenderType;
}): boolean {
  if (person.nationalityType !== 'egyptian') return false;
  return resolvePersonGender(person) === 'ذكر';
}

export function resolveMilitaryStatusDisplay(person: {
  nationalityType: NationalityType;
  nationalId?: string;
  gender?: GenderType;
  militaryStatus?: string;
}): string {
  if (!isMilitaryRequired(person)) {
    return AR.forms.fields.notRequired;
  }
  const clean = safePrintText(person.militaryStatus);
  return clean === AR.forms.fields.notRequired ? '' : clean;
}

/**
 * Formats YYYY-MM-DD (or valid ISO date) strictly as Gregorian DD/MM/YYYY using Latin 0-9 digits.
 */
export function formatDateDDMMYYYY(value?: string | null): string {
  const clean = safePrintText(value);
  if (!clean) return '';

  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (isoDateMatch) {
    return `${isoDateMatch[3]}/${isoDateMatch[2]}/${isoDateMatch[1]}`;
  }

  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return '';
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = String(parsed.getFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Formats timestamp as DD/MM/YYYY HH:MM in Latin 0-9 digits.
 */
export function formatDateTimeDDMMYYYYHHMM(dateInput?: Date | string): string {
  const date =
    dateInput instanceof Date
      ? dateInput
      : dateInput
        ? new Date(dateInput)
        : new Date();
  if (Number.isNaN(date.getTime())) {
    const now = new Date();
    return formatDateTimeDDMMYYYYHHMM(now);
  }
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

/**
 * Formats monetary salary in Latin digits with thousands comma + "جنيه مصري".
 */
export function formatSalaryEgp(amount?: number | null): string {
  if (amount === undefined || amount === null || !Number.isFinite(amount) || amount <= 0) {
    return '';
  }
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(amount);
  return `${formatted} ${AR.forms.currencyWord}`;
}

export function getFormPrintMeta(_formId: FormId = 'hiring'): {
  number: string;
  title: string;
  shortPdfName: string;
  auditFormName: string;
} {
  return {
    number: 'HR-01',
    title: AR.forms.titles.hiring,
    shortPdfName: AR.forms.pdfShortNames.hiring,
    auditFormName: AR.forms.titles.hiring,
  };
}

export function buildDefaultPdfFileName(
  applicationNumber: string | undefined,
  formId: FormId = 'hiring'
): string {
  const meta = getFormPrintMeta(formId);
  const safeAppNum = (safePrintText(applicationNumber) || 'NO-APP').replace(
    /[\\/:*?"<>|]/g,
    '-'
  );
  const safeShortName = meta.shortPdfName.replace(/[\\/:*?"<>|]/g, '-');
  return `PRINTEX-${safeAppNum}-${safeShortName}.pdf`;
}

export type ReportDatePreset = 'today' | 'lastWeek' | 'currentMonth' | 'custom';

function toLocalISODate(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getPresetDateRange(
  preset: Exclude<ReportDatePreset, 'custom'>,
  referenceDate: Date = new Date()
): { fromDate: string; toDate: string } {
  const ref = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const toDate = toLocalISODate(ref);

  if (preset === 'today') {
    return { fromDate: toDate, toDate };
  }

  if (preset === 'lastWeek') {
    const start = new Date(ref);
    start.setDate(start.getDate() - 6);
    return { fromDate: toLocalISODate(start), toDate };
  }

  const monthStart = new Date(ref.getFullYear(), ref.getMonth(), 1);
  return { fromDate: toLocalISODate(monthStart), toDate };
}

export function buildReportPdfFileName(
  reportSlug: string,
  fromDate: string,
  toDate: string
): string {
  const cleanSlug = (safePrintText(reportSlug) || 'تقرير').replace(
    /[\\/:*?"<>|\s]+/g,
    '-'
  );
  const tag = `${safePrintText(fromDate) || 'start'}_${safePrintText(toDate) || 'end'}`;
  return `PRINTEX-${cleanSlug}-${tag}.pdf`;
}

export function displayStatus(status?: string | null): string {
  const clean = typeof status === 'string' ? status.trim() : '';
  if (!clean) return '';
  return clean === 'باشر' ? 'بدأ العمل' : clean;
}

export function normalizeStatusInput(input?: string | null): string {
  const clean = typeof input === 'string' ? input.trim() : '';
  if (!clean) return '';
  return clean === 'بدأ العمل' || clean === 'باشر' ? 'باشر' : clean;
}

