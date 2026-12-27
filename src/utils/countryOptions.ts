export const OTHER_COUNTRY_VALUE = '__other__' as const;
export const MAX_COUNTRY_LENGTH = 40;

export const COUNTRY_OPTIONS: readonly string[] = [
  'إثيوبيا',
  'إريتريا',
  'الأردن',
  'السودان',
  'الصومال',
  'الصين',
  'العراق',
  'الفلبين',
  'الهند',
  'اليمن',
  'إندونيسيا',
  'أوكرانيا',
  'باكستان',
  'بنجلاديش',
  'تركيا',
  'تنزانيا',
  'روسيا',
  'سوريا',
  'غانا',
  'فلسطين',
  'فيتنام',
  'كينيا',
  'لبنان',
  'ليبيا',
  'ماليزيا',
  'نيجيريا',
] as const;

const COUNTRY_OPTION_SET: ReadonlySet<string> = new Set(COUNTRY_OPTIONS);

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_REGEX = /[\x00-\x1F\x7F]/;

export type CountryValidationErrorKey =
  | 'empty'
  | 'tooLong'
  | 'controlChars'
  | 'reserved';

export function isListedCountry(value?: string | null): boolean {
  if (typeof value !== 'string') return false;
  return COUNTRY_OPTION_SET.has(value.trim());
}

export function sanitizeCountryInput(
  raw?: string | null
):
  | { ok: true; value: string }
  | { ok: false; errorKey: CountryValidationErrorKey } {
  const rawStr = typeof raw === 'string' ? raw : '';
  const trimmed = rawStr.trim();
  if (!trimmed) {
    return { ok: false, errorKey: 'empty' };
  }
  if (CONTROL_CHARS_REGEX.test(rawStr)) {
    return { ok: false, errorKey: 'controlChars' };
  }
  if (trimmed === OTHER_COUNTRY_VALUE) {
    return { ok: false, errorKey: 'reserved' };
  }
  if (trimmed.length > MAX_COUNTRY_LENGTH) {
    return { ok: false, errorKey: 'tooLong' };
  }
  return { ok: true, value: trimmed };
}

export function resolveCountryFormState(storedValue?: string | null): {
  selectValue: string;
  otherValue: string;
} {
  const cleaned = typeof storedValue === 'string' ? storedValue.trim() : '';
  if (!cleaned) {
    return { selectValue: '', otherValue: '' };
  }
  if (isListedCountry(cleaned)) {
    return { selectValue: cleaned, otherValue: '' };
  }
  return { selectValue: OTHER_COUNTRY_VALUE, otherValue: cleaned };
}
