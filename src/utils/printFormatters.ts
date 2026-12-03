import { FormId, LetterheadSettings } from '../types/hr';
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

export function getFormPrintMeta(formId: FormId): {
  number: string;
  title: string;
  shortPdfName: string;
  auditFormName: string;
} {
  switch (formId) {
    case 'applicant':
      return {
        number: '1',
        title: AR.forms.titles.applicant,
        shortPdfName: AR.forms.pdfShortNames.applicant,
        auditFormName: AR.forms.titles.applicant,
      };
    case 'approval':
      return {
        number: '2',
        title: AR.forms.titles.approval,
        shortPdfName: AR.forms.pdfShortNames.approval,
        auditFormName: AR.forms.titles.approval,
      };
    case 'start':
      return {
        number: '3',
        title: AR.forms.titles.start,
        shortPdfName: AR.forms.pdfShortNames.start,
        auditFormName: AR.forms.titles.start,
      };
  }
}

export function buildDefaultPdfFileName(
  applicationNumber: string | undefined,
  formId: FormId
): string {
  const meta = getFormPrintMeta(formId);
  const safeAppNum = (safePrintText(applicationNumber) || 'NO-APP').replace(
    /[\\/:*?"<>|]/g,
    '-'
  );
  const safeShortName = meta.shortPdfName.replace(/[\\/:*?"<>|]/g, '-');
  return `PRINTEX-${safeAppNum}-${safeShortName}.pdf`;
}
