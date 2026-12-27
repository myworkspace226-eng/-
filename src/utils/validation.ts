import {
  ApplicationRecord,
  NationalityType,
  PersonRecord,
  PrintexDatabase,
} from '../types/hr';
import { AR } from '../strings/ar';

const EGYPT_GOVERNORATES: Record<string, string> = {
  '01': 'القاهرة',
  '02': 'الإسكندرية',
  '03': 'بورسعيد',
  '04': 'السويس',
  '11': 'دمياط',
  '12': 'الدقهلية',
  '13': 'الشرقية',
  '14': 'القليوبية',
  '15': 'كفر الشيخ',
  '16': 'الغربية',
  '17': 'المنوفية',
  '18': 'البحيرة',
  '19': 'الإسماعيلية',
  '21': 'الجيزة',
  '22': 'بني سويف',
  '23': 'الفيوم',
  '24': 'المنيا',
  '25': 'أسيوط',
  '26': 'سوهاج',
  '27': 'قنا',
  '28': 'أسوان',
  '29': 'الأقصر',
  '31': 'البحر الأحمر',
  '32': 'الوادي الجديد',
  '33': 'مطروح',
  '34': 'شمال سيناء',
  '35': 'جنوب سيناء',
  '88': 'خارج الجمهورية',
};

export interface ParsedEgyptianNationalId {
  birthDate: string; // YYYY-MM-DD
  gender: 'ذكر' | 'أنثى';
  governorateCode: string;
  governorateName: string;
}

export function parseEgyptianNationalId(
  value: string
): { valid: true; data: ParsedEgyptianNationalId } | { valid: false; error: string } {
  const trimmed = value.trim();
  if (!trimmed) {
    return { valid: false, error: 'الرقم القومي مطلوب.' };
  }
  if (!/^\d{14}$/.test(trimmed)) {
    return {
      valid: false,
      error: 'الرقم القومي يجب أن يتكون من 14 رقمًا إنجليزيًا (0-9) بدون مسافات.',
    };
  }

  const centuryDigit = trimmed[0];
  if (centuryDigit !== '2' && centuryDigit !== '3') {
    return {
      valid: false,
      error: 'الرقم القومي غير صحيح: يجب أن يبدأ بالرقم 2 أو 3 فقط.',
    };
  }

  const yearShort = Number.parseInt(trimmed.slice(1, 3), 10);
  const month = Number.parseInt(trimmed.slice(3, 5), 10);
  const day = Number.parseInt(trimmed.slice(5, 7), 10);
  const fullYear = (centuryDigit === '2' ? 1900 : 2000) + yearShort;

  if (month < 1 || month > 12) {
    return {
      valid: false,
      error: 'الرقم القومي غير صحيح: شهر الميلاد داخل الرقم يجب أن يكون بين 01 و 12.',
    };
  }

  const maxDayInMonth = new Date(fullYear, month, 0).getDate();
  if (day < 1 || day > maxDayInMonth) {
    return {
      valid: false,
      error: `الرقم القومي غير صحيح: يوم الميلاد (${String(day).padStart(
        2,
        '0'
      )}/${String(month).padStart(2, '0')}/${fullYear}) غير حقيقي.`,
    };
  }

  const birthDate = `${fullYear}-${String(month).padStart(2, '0')}-${String(
    day
  ).padStart(2, '0')}`;
  if (birthDate > getTodayISO()) {
    return {
      valid: false,
      error: 'الرقم القومي غير صحيح: تاريخ الميلاد المستخرج يقع في المستقبل.',
    };
  }

  const govCode = trimmed.slice(7, 9);
  const governorateName = EGYPT_GOVERNORATES[govCode];
  if (!governorateName) {
    return {
      valid: false,
      error: `الرقم القومي غير صحيح: كود المحافظة (${govCode}) غير معروف.`,
    };
  }

  const genderDigit = Number.parseInt(trimmed[12], 10);
  const gender: 'ذكر' | 'أنثى' = genderDigit % 2 === 1 ? 'ذكر' : 'أنثى';

  return {
    valid: true,
    data: {
      birthDate,
      gender,
      governorateCode: govCode,
      governorateName,
    },
  };
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function validateNationalId(value: string): string | null {
  const result = parseEgyptianNationalId(value);
  return result.valid ? null : result.error;
}

export function validatePassport(
  passportNumber: string,
  passportCountry: string
): { passportNumber?: string; passportCountry?: string } {
  const errors: { passportNumber?: string; passportCountry?: string } = {};
  if (!passportNumber.trim()) {
    errors.passportNumber = 'رقم جواز السفر مطلوب للأجانب.';
  } else if (passportNumber.trim().length < 4) {
    errors.passportNumber = 'رقم جواز السفر قصير جدًا (4 أحرف أو أرقام على الأقل).';
  }
  if (!passportCountry.trim()) {
    errors.passportCountry = 'دولة الإصدار مطلوبة مع رقم الجواز.';
  }
  return errors;
}

export function normalizePassportKey(passportNumber: string, passportCountry: string): string {
  const num = passportNumber.trim().toUpperCase().replace(/\s+/g, '');
  const country = passportCountry.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${country}::${num}`;
}

export function findPersonByIdentity(
  people: PersonRecord[],
  query: {
    nationalityType: NationalityType;
    nationalId?: string;
    passportNumber?: string;
    passportCountry?: string;
  }
): PersonRecord | undefined {
  if (query.nationalityType === 'egyptian') {
    const cleanId = (query.nationalId || '').trim();
    return people.find(
      (p) =>
        !p.isQuickExitRecord &&
        p.nationalityType === 'egyptian' &&
        (p.nationalId || '').trim() === cleanId
    );
  }
  const targetKey = normalizePassportKey(
    query.passportNumber || '',
    query.passportCountry || ''
  );
  return people.find(
    (p) =>
      !p.isQuickExitRecord &&
      p.nationalityType === 'foreign' &&
      normalizePassportKey(p.passportNumber || '', p.passportCountry || '') === targetKey
  );
}

export function validatePhone(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (!/^01\d{9}$/.test(trimmed)) {
    return 'صيغة رقم المحمول غير صحيحة (يجب أن يتكون من 11 رقمًا ويبدأ بـ 01).';
  }
  return null;
}

export function validateOptionalStation(
  value: string,
  allowedStations: readonly string[]
): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const normalizedAllowed = allowedStations
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  if (!normalizedAllowed.includes(trimmed)) {
    return 'المحطة المختارة غير موجودة في قائمة المحطات المعتمدة بالإعدادات.';
  }
  return null;
}

export function generateNextApplicationNumber(
  applications: ApplicationRecord[],
  registrationDate: string
): string {
  const yearPart = /^\d{4}/.test(registrationDate)
    ? registrationDate.slice(0, 4)
    : String(new Date().getFullYear());

  let maxSeq = 0;
  const prefix = `${yearPart}-`;

  for (const app of applications) {
    if (app.applicationNumber && app.applicationNumber.startsWith(prefix)) {
      const numPart = Number.parseInt(app.applicationNumber.slice(prefix.length), 10);
      if (Number.isFinite(numPart) && numPart > maxSeq) {
        maxSeq = numPart;
      }
    }
  }

  return `${yearPart}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function suggestNextEmployeeCode(db: PrintexDatabase): number {
  let maxDbCode = 0;
  for (const period of db.employmentPeriods) {
    if (Number.isFinite(period.employeeCode) && period.employeeCode > maxDbCode) {
      maxDbCode = period.employeeCode;
    }
  }
  const payrollHighest = Number.isFinite(db.settings.highestPayrollCode)
    ? db.settings.highestPayrollCode
    : 0;
  return Math.max(maxDbCode, payrollHighest) + 1;
}

export function formatIdentityDisplay(person: PersonRecord): string {
  if (person.isQuickExitRecord && !person.nationalId && !person.passportNumber) {
    return 'خروج سريع (دون ملف مسبق)';
  }
  if (person.nationalityType === 'egyptian') {
    return person.nationalId || '—';
  }
  return `${person.passportNumber || '—'} (${person.passportCountry || 'غير محدد'})`;
}

export function formatDateTimeArabic(isoTimestamp?: string): string {
  if (!isoTimestamp) return '—';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

const MARITAL_MALE_TO_FEMALE: Record<string, string> = {
  أعزب: 'آنسة',
  متزوج: 'متزوجة',
  مطلق: 'مطلقة',
  أرمل: 'أرملة',
};

const MARITAL_FEMALE_TO_MALE: Record<string, string> = {
  آنسة: 'أعزب',
  متزوجة: 'متزوج',
  مطلقة: 'مطلق',
  أرملة: 'أرمل',
};

export type GenderedStringKey = keyof typeof AR.gendered;

export function resolveMaritalOptions(gender?: string): readonly string[] {
  if (gender === 'أنثى') {
    return AR.hiring.maritalStatusOptionsFemale;
  }
  return AR.hiring.maritalStatusOptions;
}

export function normalizeMaritalForGender(
  value?: string | null,
  gender?: string
): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned) return '';
  if (gender === 'أنثى') {
    return MARITAL_MALE_TO_FEMALE[cleaned] ?? cleaned;
  }
  if (gender === 'ذكر') {
    return MARITAL_FEMALE_TO_MALE[cleaned] ?? cleaned;
  }
  return cleaned;
}

export function pickGendered(key: GenderedStringKey, gender?: string): string {
  const entry = AR.gendered[key];
  return gender === 'أنثى' ? entry.female : entry.male;
}

const RELIGION_MALE_TO_FEMALE: Record<string, string> = {
  مسلم: 'مسلمة',
  مسيحي: 'مسيحية',
};

const RELIGION_FEMALE_TO_MALE: Record<string, string> = {
  مسلمة: 'مسلم',
  مسيحية: 'مسيحي',
};

const DEFAULT_MALE_ONLY_DOC_FALLBACK = ['الموقف من التجنيد (للذكور)'] as const;

export function resolveReligionOptions(gender?: string): readonly string[] {
  if (gender === 'أنثى') {
    return AR.hiring.religionOptionsFemale;
  }
  return AR.hiring.religionOptions;
}

export function normalizeReligionForGender(
  value?: string | null,
  gender?: string
): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned) return '';
  if (gender === 'أنثى') {
    return RELIGION_MALE_TO_FEMALE[cleaned] ?? cleaned;
  }
  if (gender === 'ذكر') {
    return RELIGION_FEMALE_TO_MALE[cleaned] ?? cleaned;
  }
  return cleaned;
}

export function religionBase(value?: string | null): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned) return '';
  return RELIGION_FEMALE_TO_MALE[cleaned] ?? cleaned;
}

export function isMaleOnlyDoc(
  label: string,
  settings?: { maleOnlyDocLabels?: readonly string[] } | readonly string[] | null
): boolean {
  const cleanedLabel = String(label || '').trim();
  if (!cleanedLabel) return false;
  const rawList = Array.isArray(settings)
    ? settings
    : settings && typeof settings === 'object' && 'maleOnlyDocLabels' in settings
      ? settings.maleOnlyDocLabels
      : undefined;
  const labels =
    rawList !== undefined ? rawList : DEFAULT_MALE_ONLY_DOC_FALLBACK;
  return labels.some((entry) => String(entry || '').trim() === cleanedLabel);
}

export function applicableDocumentItems<T extends string | { label: string }>(
  items: readonly T[],
  gender?: string,
  settings?: { maleOnlyDocLabels?: readonly string[] } | readonly string[] | null
): T[] {
  if (gender !== 'أنثى') {
    return [...items];
  }
  return items.filter((item) => {
    const label = typeof item === 'string' ? item : item.label;
    return !isMaleOnlyDoc(label, settings);
  });
}

