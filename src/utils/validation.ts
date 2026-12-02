import {
  ApplicationRecord,
  NationalityType,
  PersonRecord,
} from '../types/hr';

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
  const trimmed = value.trim();
  if (!trimmed) {
    return 'الرقم القومي مطلوب.';
  }
  if (!/^\d{14}$/.test(trimmed)) {
    return 'الرقم القومي يجب أن يتكون من 14 رقمًا إنجليزيًا صحيحًا (0-9) بدون مسافات.';
  }
  if (!trimmed.startsWith('2') && !trimmed.startsWith('3')) {
    return 'الرقم القومي المصري يجب أن يبدأ بـ 2 أو 3.';
  }
  return null;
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
      (p) => p.nationalityType === 'egyptian' && (p.nationalId || '').trim() === cleanId
    );
  }
  const targetKey = normalizePassportKey(
    query.passportNumber || '',
    query.passportCountry || ''
  );
  return people.find(
    (p) =>
      p.nationalityType === 'foreign' &&
      normalizePassportKey(p.passportNumber || '', p.passportCountry || '') === targetKey
  );
}

export function validatePhone(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'رقم المحمول مطلوب.';
  }
  if (!/^[0-9+\-\s()]{8,20}$/.test(trimmed)) {
    return 'صيغة رقم المحمول غير صحيحة (8 إلى 20 رقمًا).';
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

export function formatIdentityDisplay(person: PersonRecord): string {
  if (person.nationalityType === 'egyptian') {
    return person.nationalId || '—';
  }
  return `${person.passportNumber || '—'} (${person.passportCountry || 'غير محدد'})`;
}

export function formatDateArabic(isoDate?: string): string {
  if (!isoDate) return '—';
  return isoDate;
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
