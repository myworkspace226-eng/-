const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const XLSX = require('xlsx');
const { createBackupZip } = require('./backup.cjs');

const MAX_IMPORT_ROWS = 5000;

const TEMPLATE_COLUMNS = [
  'الاسم بالعربية*',
  'الكود الوظيفي*',
  'الرقم القومي أو الجواز',
  'دولة الإصدار',
  'النوع',
  'القسم',
  'الوظيفة',
  'الفئة',
  'تاريخ بدء العمل',
  'الهاتف',
  'العنوان',
  'المحطة',
  'المؤهل',
  'الديانة',
  'الحالة الاجتماعية',
  'الموقف من التجنيد',
  'الاسم بالإنجليزي',
];

const TEMPLATE_EXAMPLE_ROW = [
  'أحمد محمد علي حسن',
  '1001',
  '29504151301234',
  '',
  'ذكر',
  'الخياطة',
  'عامل سنجر',
  'عامل',
  '2024-03-01',
  '01012345678',
  'العاشر من رمضان - الحي العاشر',
  'العاشر من رمضان - الأردنية',
  'دبلوم صناعي',
  'مسلم',
  'متزوج',
  'أدى الخدمة',
  'Ahmed Mohamed Ali Hassan',
];

const HEADER_FIELD_MAP = {
  'الاسم بالعربية': 'fullNameAr',
  'الكود الوظيفي': 'employeeCode',
  'الرقم القومي أو الجواز': 'identity',
  'دولة الإصدار': 'passportCountry',
  'النوع': 'gender',
  'القسم': 'department',
  'الوظيفة': 'jobTitle',
  'الفئة': 'category',
  'تاريخ بدء العمل': 'actualStartDate',
  'تاريخ بدء العمل الفعلي': 'actualStartDate',
  'تاريخ المباشرة': 'actualStartDate',
  'تاريخ المباشرة الفعلية': 'actualStartDate',
  'الهاتف': 'phone',
  'العنوان': 'address',
  'المحطة': 'station',
  'المؤهل': 'educationLevel',
  'الديانة': 'religion',
  'الحالة الاجتماعية': 'maritalStatus',
  'الموقف من التجنيد': 'militaryStatus',
  'الاسم بالإنجليزي': 'fullNameEn',
};

const EGYPT_GOVERNORATES = {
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

const VALID_GENDERS = new Set(['ذكر', 'أنثى']);
const VALID_CATEGORIES = new Set(['عامل', 'موظف']);
const VALID_RELIGIONS = new Set(['مسلم', 'مسلمة', 'مسيحي', 'مسيحية', 'أخرى']);
const RELIGION_MALE_TO_FEMALE = {
  مسلم: 'مسلمة',
  مسيحي: 'مسيحية',
};
const RELIGION_FEMALE_TO_MALE = {
  مسلمة: 'مسلم',
  مسيحية: 'مسيحي',
};
function normalizeReligionForGender(value, gender) {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned) return '';
  if (gender === 'أنثى') {
    return RELIGION_MALE_TO_FEMALE[cleaned] || cleaned;
  }
  if (gender === 'ذكر') {
    return RELIGION_FEMALE_TO_MALE[cleaned] || cleaned;
  }
  return cleaned;
}
const VALID_MARITAL = new Set([
  'أعزب',
  'متزوج',
  'مطلق',
  'أرمل',
  'آنسة',
  'متزوجة',
  'مطلقة',
  'أرملة',
]);
const MARITAL_MALE_TO_FEMALE = {
  أعزب: 'آنسة',
  متزوج: 'متزوجة',
  مطلق: 'مطلقة',
  أرمل: 'أرملة',
};
const MARITAL_FEMALE_TO_MALE = {
  آنسة: 'أعزب',
  متزوجة: 'متزوج',
  مطلقة: 'مطلق',
  أرملة: 'أرمل',
};
function normalizeMaritalForGender(value, gender) {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned) return '';
  if (gender === 'أنثى') {
    return MARITAL_MALE_TO_FEMALE[cleaned] || cleaned;
  }
  if (gender === 'ذكر') {
    return MARITAL_FEMALE_TO_MALE[cleaned] || cleaned;
  }
  return cleaned;
}
const VALID_MILITARY = new Set([
  'أدى الخدمة',
  'معاف',
  'مؤجل',
  'تحت الطلب',
  'لم يبلغ السن',
  'غير مطلوب',
]);

function genId() {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const DEFAULT_REHIRE_GAP_MONTHS = 6;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DEFAULT_FOREIGN_DOCUMENT_ITEMS = ['جواز السفر'];
const DEFAULT_MALE_ONLY_DOC_LABELS = ['الموقف من التجنيد (للذكور)'];
const DEFAULT_EGYPTIAN_DOCUMENT_ITEMS = [
  'أصل شهادة الميلاد',
  'صورة بطاقة الرقم القومي / جواز السفر',
  'شهادة المؤهل الدراسي',
  'الموقف من التجنيد (للذكور)',
  'فيش وتشبيه حديث موجه للمصنع',
  'كعب عمل',
  'عدد 4 صور شخصية',
  'استمارة 111 / الكشف الطبي',
];

function sanitizeDocItemsList(input, fallback) {
  if (!Array.isArray(input)) {
    return [...fallback];
  }
  const seen = new Set();
  const clean = [];
  for (const item of input) {
    const trimmed = typeof item === 'string' ? item.trim().slice(0, 120) : '';
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      clean.push(trimmed);
    }
  }
  return clean.length > 0 ? clean : [...fallback];
}

function getApplicableDocItemsByNationality(personOrRow, settings) {
  if (personOrRow && personOrRow.nationalityType === 'foreign') {
    return sanitizeDocItemsList(
      settings && settings.foreignDocumentItems,
      DEFAULT_FOREIGN_DOCUMENT_ITEMS
    );
  }
  return sanitizeDocItemsList(
    settings && settings.documentItems,
    DEFAULT_EGYPTIAN_DOCUMENT_ITEMS
  );
}

function buildImportDocumentsChecklist(row, settings) {
  const items = getApplicableDocItemsByNationality(row, settings);
  const maleOnlyList =
    settings && Array.isArray(settings.maleOnlyDocLabels)
      ? settings.maleOnlyDocLabels
          .map((entry) => String(entry || '').trim())
          .filter(Boolean)
      : DEFAULT_MALE_ONLY_DOC_LABELS;
  const maleOnlySet = new Set(maleOnlyList);
  const isFemale = Boolean(row && row.gender === 'أنثى');
  return items.map((label, idx) => ({
    key: `doc_${idx}`,
    label,
    status: isFemale && maleOnlySet.has(label) ? 'غير منطبق' : 'ناقص',
    note: '',
  }));
}

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeRehireGapMonths(value) {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(num)) return DEFAULT_REHIRE_GAP_MONTHS;
  return Math.min(24, Math.max(1, Math.round(num)));
}

function getEffectiveRehireGapMonths(db) {
  return sanitizeRehireGapMonths(
    db && db.settings ? db.settings.rehireGapMonths : DEFAULT_REHIRE_GAP_MONTHS
  );
}

function addMonthsISO(dateISO, months) {
  const match = ISO_DATE_RE.exec(String(dateISO || '').trim());
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';

  const offsetMonths = Number.isFinite(months) ? Math.trunc(months) : 0;
  const totalMonths = year * 12 + (month - 1) + offsetMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthZeroBased = ((totalMonths % 12) + 12) % 12;
  const targetMonth = targetMonthZeroBased + 1;
  const maxDayInMonth = new Date(targetYear, targetMonth, 0).getDate();
  const targetDay = Math.min(day, maxDayInMonth);

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(
    2,
    '0'
  )}-${String(targetDay).padStart(2, '0')}`;
}

function getLocalTimestampForFile(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}`;
}

function normalizeHeaderName(raw) {
  return String(raw || '')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeStatusInput(input) {
  const clean = typeof input === 'string' ? input.trim() : '';
  if (!clean) return '';
  if (clean === 'بدأ العمل' || clean === 'باشر') return 'باشر';
  return clean;
}

function sanitizeTextValue(raw) {
  if (raw === undefined || raw === null) {
    return { text: '', sanitized: false };
  }
  let text = String(raw).trim();
  let sanitized = false;
  while (/^[=+\-@\t\r]/.test(text)) {
    sanitized = true;
    text = text.slice(1).trimStart();
  }
  return { text, sanitized };
}

function normalizeArabicDigits(str) {
  return String(str || '')
    .replace(/[٠-٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[۰-۹]/g, (ch) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)));
}

function parseEgyptianNationalId(value) {
  const trimmed = normalizeArabicDigits(String(value || '')).trim();
  if (!trimmed) {
    return { valid: false, error: 'الرقم القومي فارغ.' };
  }
  if (!/^\d{14}$/.test(trimmed)) {
    return {
      valid: false,
      error: `الرقم القومي (${trimmed}) يجب أن يتكون من 14 رقمًا بدون مسافات أو رموز.`,
    };
  }
  const centuryDigit = trimmed[0];
  if (centuryDigit !== '2' && centuryDigit !== '3') {
    return {
      valid: false,
      error: `الرقم القومي (${trimmed}) غير صحيح: يجب أن يبدأ بـ 2 أو 3.`,
    };
  }
  const yearShort = Number.parseInt(trimmed.slice(1, 3), 10);
  const month = Number.parseInt(trimmed.slice(3, 5), 10);
  const day = Number.parseInt(trimmed.slice(5, 7), 10);
  const fullYear = (centuryDigit === '2' ? 1900 : 2000) + yearShort;

  if (month < 1 || month > 12) {
    return {
      valid: false,
      error: `الرقم القومي (${trimmed}) غير صحيح: الشهر (${month}) خارج النطاق 01-12.`,
    };
  }

  const maxDayInMonth = new Date(fullYear, month, 0).getDate();
  if (day < 1 || day > maxDayInMonth) {
    return {
      valid: false,
      error: `الرقم القومي (${trimmed}) غير صحيح: يوم الميلاد (${day}/${month}/${fullYear}) غير حقيقي.`,
    };
  }

  const birthDate = `${fullYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (birthDate > getTodayISO()) {
    return {
      valid: false,
      error: `الرقم القومي (${trimmed}) غير صحيح: تاريخ الميلاد يقع في المستقبل.`,
    };
  }

  const govCode = trimmed.slice(7, 9);
  if (!EGYPT_GOVERNORATES[govCode]) {
    return {
      valid: false,
      error: `الرقم القومي (${trimmed}) غير صحيح: كود المحافظة (${govCode}) غير معروف.`,
    };
  }

  const genderDigit = Number.parseInt(trimmed[12], 10);
  return {
    valid: true,
    data: {
      nationalId: trimmed,
      birthDate,
      gender: genderDigit % 2 === 1 ? 'ذكر' : 'أنثى',
    },
  };
}

function isValidCalendarDate(yyyy, mm, dd) {
  if (!Number.isInteger(yyyy) || !Number.isInteger(mm) || !Number.isInteger(dd)) {
    return false;
  }
  if (yyyy < 1950 || yyyy > 2100 || mm < 1 || mm > 12 || dd < 1 || dd > 31) {
    return false;
  }
  const maxDay = new Date(yyyy, mm, 0).getDate();
  return dd <= maxDay;
}

function parseStartDateCell(rawVal, formattedText) {
  if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
    return { ok: true, isoDate: '', startDateUnknown: true, rawDisplay: '' };
  }

  // Excel serial number (numeric cell or pure numeric string in Excel serial range)
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    if (rawVal >= 1 && rawVal <= 100000) {
      const parsed = XLSX.SSF.parse_date_code(rawVal);
      if (parsed && isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
        const isoDate = `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
        return { ok: true, isoDate, startDateUnknown: false, rawDisplay: String(rawVal) };
      }
    }
    return {
      ok: false,
      rawDisplay: formattedText || String(rawVal),
      error: `تاريخ بدء العمل غير صالح (${formattedText || rawVal}). الصيغ المقبولة: YYYY-MM-DD أو DD/MM/YYYY أو رقم Excel.`,
    };
  }

  const rawDisplay = normalizeArabicDigits(String(rawVal)).trim();
  if (/^[=+\-@]/.test(rawDisplay)) {
    return {
      ok: false,
      rawDisplay,
      error: `تاريخ بدء العمل غير صالح (${rawDisplay}).`,
    };
  }

  // YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(rawDisplay);
  if (isoMatch) {
    const yyyy = Number(isoMatch[1]);
    const mm = Number(isoMatch[2]);
    const dd = Number(isoMatch[3]);
    if (isValidCalendarDate(yyyy, mm, dd)) {
      return {
        ok: true,
        isoDate: `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`,
        startDateUnknown: false,
        rawDisplay,
      };
    }
    return {
      ok: false,
      rawDisplay,
      error: `تاريخ بدء العمل غير صالح (${rawDisplay}).`,
    };
  }

  // DD/MM/YYYY
  const dmyMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(rawDisplay);
  if (dmyMatch) {
    const dd = Number(dmyMatch[1]);
    const mm = Number(dmyMatch[2]);
    const yyyy = Number(dmyMatch[3]);
    if (isValidCalendarDate(yyyy, mm, dd)) {
      return {
        ok: true,
        isoDate: `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`,
        startDateUnknown: false,
        rawDisplay,
      };
    }
    return {
      ok: false,
      rawDisplay,
      error: `تاريخ بدء العمل غير صالح (${rawDisplay}).`,
    };
  }

  // Numeric string representing Excel serial number
  if (/^\d{4,5}(\.\d+)?$/.test(rawDisplay)) {
    const num = Number(rawDisplay);
    if (num >= 1 && num <= 100000) {
      const parsed = XLSX.SSF.parse_date_code(num);
      if (parsed && isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
        const isoDate = `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
        return { ok: true, isoDate, startDateUnknown: false, rawDisplay };
      }
    }
  }

  return {
    ok: false,
    rawDisplay,
    error: `تاريخ بدء العمل غير صالح (${rawDisplay}). الصيغ المقبولة: YYYY-MM-DD أو DD/MM/YYYY أو رقم Excel.`,
  };
}

function normalizePassportKey(passportNumber, passportCountry) {
  const num = String(passportNumber || '').trim().toUpperCase().replace(/\s+/g, '');
  const country = String(passportCountry || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${country}::${num}`;
}

function generateImportTemplateBuffer() {
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  const aoa = [TEMPLATE_COLUMNS, TEMPLATE_EXAMPLE_ROW];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!views'] = [{ RTL: true, rightToLeft: true }];

  // Force all template cells & columns to Text format ('@') so leading zeroes and 14-digit IDs never degrade
  ws['!cols'] = TEMPLATE_COLUMNS.map((header, idx) => {
    const exampleLen = String(TEMPLATE_EXAMPLE_ROW[idx] || '').length;
    return { wch: Math.max(18, Math.min(34, Math.max(header.length, exampleLen) + 4)) };
  });

  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:Q2');
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr] || { t: 's', v: '' };
      cell.t = 's';
      cell.z = '@';
      cell.v = cell.v === undefined || cell.v === null ? '' : String(cell.v);
      ws[addr] = cell;
    }
  }

  XLSX.utils.book_append_sheet(wb, ws, 'استيراد_العمال');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function parseAndValidateExcelBuffer(buffer, db, referenceDate = getTodayISO()) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, error: 'الملف المختار فارغ أو تعذر قراءته.' };
  }

  let wb;
  try {
    wb = XLSX.read(buffer, {
      type: 'buffer',
      raw: true,
      cellText: true,
      cellDates: false,
    });
  } catch {
    return {
      ok: false,
      error: 'تعذر فتح ملف Excel. تأكد أن الملف بصيغة .xlsx أو .xls سليمة.',
    };
  }

  const firstSheetName = wb.SheetNames && wb.SheetNames[0];
  if (!firstSheetName) {
    return { ok: false, error: 'ملف Excel لا يحتوي على أي ورقة عمل.' };
  }
  const ws = wb.Sheets[firstSheetName];
  if (!ws || !ws['!ref']) {
    return { ok: false, error: 'ورقة العمل في ملف Excel فارغة.' };
  }

  const range = XLSX.utils.decode_range(ws['!ref']);
  const totalSheetRows = range.e.r - range.s.r + 1;
  if (totalSheetRows <= 1) {
    return {
      ok: false,
      error: 'الشيت يحتوي على صف العناوين فقط دون أي صفوف بيانات.',
    };
  }

  // Extract header row (range.s.r)
  const colFieldByColIndex = new Map();
  for (let c = range.s.c; c <= range.e.c; c++) {
    const addr = XLSX.utils.encode_cell({ r: range.s.r, c });
    const cell = ws[addr];
    const headerNorm = normalizeHeaderName(cell ? cell.v : '');
    if (headerNorm && HEADER_FIELD_MAP[headerNorm]) {
      colFieldByColIndex.set(c, HEADER_FIELD_MAP[headerNorm]);
    }
  }

  const mappedFields = new Set(colFieldByColIndex.values());
  if (!mappedFields.has('fullNameAr') || !mappedFields.has('employeeCode')) {
    return {
      ok: false,
      error:
        'ترويسة الشيت غير مطابقة: يجب وجود عمودي «الاسم بالعربية*» و«الكود الوظيفي*» على الأقل. استخدم القالب الرسمي.',
    };
  }

  // Collect non-empty data row indices before validation so > 5000 cap rejects fast
  const nonEmptyDataRowIndices = [];
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    let hasAnyValue = false;
    for (const c of colFieldByColIndex.keys()) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && cell.v !== undefined && cell.v !== null && String(cell.v).trim() !== '') {
        hasAnyValue = true;
        break;
      }
    }
    if (hasAnyValue) {
      nonEmptyDataRowIndices.push(r);
    }
  }

  if (nonEmptyDataRowIndices.length === 0) {
    return {
      ok: false,
      error: 'لا توجد صفوف عمال غير فارغة داخل الملف.',
    };
  }

  if (nonEmptyDataRowIndices.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      error: `يتجاوز الشيت الحد الأقصى المسموح به للاستيراد (${MAX_IMPORT_ROWS} صف). عدد الصفوف الفعلي: ${nonEmptyDataRowIndices.length}. يرجى تقسيم الملف إلى دفعات.`,
    };
  }

  // Index existing non-archived DB state for duplicate detection (Code first, then National ID / Passport)
  const activePeriodByCode = new Map();
  const activePersonIds = new Set();
  const endedPeriodsCountByPerson = new Map();
  const lastEndDateByPerson = new Map();
  const rehireGapMonths = getEffectiveRehireGapMonths(db);
  const effectiveReferenceDate = ISO_DATE_RE.test(String(referenceDate || '').trim())
    ? String(referenceDate).trim()
    : getTodayISO();

  for (const period of db.employmentPeriods || []) {
    if (period.deletedAt) continue;
    if (period.status === 'منتهي' || Boolean(period.archived)) {
      endedPeriodsCountByPerson.set(
        period.personId,
        (endedPeriodsCountByPerson.get(period.personId) || 0) + 1
      );
      const cleanEnd = String(period.endDate || '').trim();
      if (ISO_DATE_RE.test(cleanEnd)) {
        const prevEnd = lastEndDateByPerson.get(period.personId);
        if (!prevEnd || cleanEnd > prevEnd) {
          lastEndDateByPerson.set(period.personId, cleanEnd);
        }
      }
    }
    if (period.archived) continue;
    if (period.status === 'نشط') {
      activePeriodByCode.set(period.employeeCode, period);
      activePersonIds.add(period.personId);
    }
  }

  const personById = new Map();
  const personByNationalId = new Map();
  const personByPassportKey = new Map();
  for (const person of db.people || []) {
    if (person.deletedAt) continue;
    personById.set(person.id, person);
    if (person.archived || person.isQuickExitRecord) continue;
    if (person.nationalityType === 'egyptian' && person.nationalId) {
      personByNationalId.set(String(person.nationalId).trim(), person);
    } else if (
      person.nationalityType === 'foreign' &&
      person.passportNumber &&
      person.passportCountry
    ) {
      personByPassportKey.set(
        normalizePassportKey(person.passportNumber, person.passportCountry),
        person
      );
    }
  }

  const seenCodesInSheet = new Map();
  const seenNationalIdsInSheet = new Map();
  const seenPassportsInSheet = new Map();

  let sanitizedFormulaCount = 0;
  const rows = [];

  for (const r of nonEmptyDataRowIndices) {
    const excelRowNum = r + 1;
    const rawCells = {};
    const formattedCells = {};

    for (const [c, field] of colFieldByColIndex.entries()) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      rawCells[field] = cell ? cell.v : '';
      formattedCells[field] = cell && cell.w ? String(cell.w) : '';
    }

    const errors = [];
    const warnings = [];
    let rowHadFormula = false;

    const cleanField = (field) => {
      const res = sanitizeTextValue(rawCells[field]);
      if (res.sanitized) rowHadFormula = true;
      return res.text;
    };

    const fullNameAr = cleanField('fullNameAr');
    const fullNameEn = cleanField('fullNameEn');
    const department = cleanField('department');
    const jobTitle = cleanField('jobTitle');
    const address = cleanField('address');
    const station = cleanField('station');
    const educationLevel = cleanField('educationLevel');
    const rawGenderInput = cleanField('gender');
    const rawCategoryInput = cleanField('category');
    const rawReligionInput = cleanField('religion');
    const rawMaritalInput = cleanField('maritalStatus');
    const rawMilitaryInput = cleanField('militaryStatus');
    const rawPhoneClean = sanitizeTextValue(rawCells.phone);
    if (rawPhoneClean.sanitized) rowHadFormula = true;
    const phone = normalizeArabicDigits(rawPhoneClean.text);

    // 1) Mandatory Arabic Name
    if (!fullNameAr) {
      errors.push('الاسم بالعربية مطلوب.');
    }

    // 2) Mandatory Employee Code (positive integer; accepts optional # badge and strips it)
    const rawCodeVal = rawCells.employeeCode;
    let employeeCode = null;
    if (
      rawCodeVal === undefined ||
      rawCodeVal === null ||
      String(rawCodeVal).trim() === ''
    ) {
      errors.push('الكود الوظيفي مطلوب.');
    } else if (typeof rawCodeVal === 'number') {
      if (!Number.isInteger(rawCodeVal) || rawCodeVal <= 0) {
        errors.push(`الكود الوظيفي (${rawCodeVal}) يجب أن يكون رقمًا صحيحًا موجبًا.`);
      } else {
        employeeCode = rawCodeVal;
      }
    } else {
      const codeStr = normalizeArabicDigits(String(rawCodeVal))
        .trim()
        .replace(/^#+\s*|\s*#+$/g, '')
        .trim();
      if (!/^\d+$/.test(codeStr)) {
        errors.push(`الكود الوظيفي (${codeStr}) يجب أن يكون رقمًا صحيحًا موجبًا.`);
      } else {
        const parsedCode = Number.parseInt(codeStr, 10);
        if (!Number.isInteger(parsedCode) || parsedCode <= 0) {
          errors.push(`الكود الوظيفي (${codeStr}) غير صالح.`);
        } else {
          employeeCode = parsedCode;
        }
      }
    }

    // 3) Identity (National ID or Foreign Passport + Country)
    const rawIdentity = rawCells.identity;
    const formattedIdentity = formattedCells.identity || '';
    const passportCountryClean = cleanField('passportCountry');

    let nationalityType = passportCountryClean ? 'foreign' : 'egyptian';
    let nationalId;
    let passportNumber;
    let passportCountry;
    let birthDate;
    let derivedGender;

    const identityStrRaw =
      rawIdentity === undefined || rawIdentity === null ? '' : String(rawIdentity).trim();
    if (/^[=+\-@]/.test(identityStrRaw)) {
      rowHadFormula = true;
    }

    if (passportCountryClean) {
      nationalityType = 'foreign';
      passportCountry = passportCountryClean;
      const sanitizedPass = sanitizeTextValue(identityStrRaw);
      passportNumber = normalizeArabicDigits(sanitizedPass.text);
      if (!passportNumber || passportNumber.length < 4) {
        errors.push('رقم جواز السفر (4 أحرف/أرقام فأكثر) مطلوب عند وجود دولة الإصدار.');
      }
    } else if (identityStrRaw !== '') {
      // Detect scientific notation or decimal corruption (e.g., 2.95E+13 or 29504151301234.5 or Excel formatted 'w' containing E+)
      const looksScientific =
        /[eE][+-]?\d+/.test(identityStrRaw) ||
        /[eE][+-]?\d+/.test(formattedIdentity) ||
        (typeof rawIdentity === 'number' && !Number.isInteger(rawIdentity)) ||
        /^\d+\.\d+$/.test(normalizeArabicDigits(identityStrRaw));

      if (looksScientific) {
        errors.push(
          `الرقم القومي بصيغة علمية أو عشرية (${formattedIdentity || identityStrRaw})؛ يرجى تنسيق العمود كنص (Text) وإعادة إدخال الـ14 رقمًا كاملة.`
        );
      } else if (/[A-Za-z]/.test(identityStrRaw)) {
        errors.push(
          `رقم الجواز (${identityStrRaw}) يتطلب إدخال «دولة الإصدار» في العمود المخصص.`
        );
      } else {
        const cleanId = normalizeArabicDigits(sanitizeTextValue(identityStrRaw).text);
        const parsedId = parseEgyptianNationalId(cleanId);
        if (!parsedId.valid) {
          errors.push(parsedId.error);
        } else {
          nationalityType = 'egyptian';
          nationalId = parsedId.data.nationalId;
          birthDate = parsedId.data.birthDate;
          derivedGender = parsedId.data.gender;
        }
      }
    }

    // 4) Gender (Egyptian derives from digit 13 if valid ID present; otherwise use column)
    let gender;
    if (derivedGender) {
      gender = derivedGender;
    } else if (rawGenderInput) {
      if (!VALID_GENDERS.has(rawGenderInput)) {
        errors.push(`قيمة النوع غير صالحة (${rawGenderInput})؛ المتاح: ذكر أو أنثى.`);
      } else {
        gender = rawGenderInput;
      }
    }

    // 5) Optional enums validation
    let category;
    if (rawCategoryInput) {
      if (!VALID_CATEGORIES.has(rawCategoryInput)) {
        errors.push(`قيمة الفئة غير صالحة (${rawCategoryInput})؛ المتاح: عامل أو موظف.`);
      } else {
        category = rawCategoryInput;
      }
    }

    let religion;
    if (rawReligionInput) {
      if (!VALID_RELIGIONS.has(rawReligionInput)) {
        errors.push(
          `قيمة الديانة غير صالحة (${rawReligionInput})؛ المتاح: مسلم / مسلمة / مسيحي / مسيحية / أخرى.`
        );
      } else {
        religion = normalizeReligionForGender(rawReligionInput, gender);
      }
    }

    let maritalStatus;
    if (rawMaritalInput) {
      if (!VALID_MARITAL.has(rawMaritalInput)) {
        errors.push(`قيمة الحالة الاجتماعية غير صالحة (${rawMaritalInput}).`);
      } else {
        maritalStatus = normalizeMaritalForGender(rawMaritalInput, gender);
      }
    }

    // 6) Military Status: Auto 'غير مطلوب' for everyone except Egyptian males
    let militaryStatus;
    const isEgyptianMale = nationalityType === 'egyptian' && gender === 'ذكر';
    const isDefinitelyNotEgyptianMale =
      nationalityType === 'foreign' || gender === 'أنثى';

    if (isDefinitelyNotEgyptianMale) {
      militaryStatus = 'غير مطلوب';
    } else if (rawMilitaryInput) {
      if (!VALID_MILITARY.has(rawMilitaryInput)) {
        errors.push(`قيمة الموقف من التجنيد غير صالحة (${rawMilitaryInput}).`);
      } else if (isEgyptianMale && rawMilitaryInput === 'غير مطلوب') {
        militaryStatus = undefined;
      } else {
        militaryStatus = rawMilitaryInput;
      }
    }

    // 7) Start date (optional -> startDateUnknown=true if blank; strict if present)
    const dateRes = parseStartDateCell(
      rawCells.actualStartDate,
      formattedCells.actualStartDate
    );
    if (!dateRes.ok) {
      errors.push(dateRes.error);
    }

    if (rowHadFormula) {
      sanitizedFormulaCount += 1;
      warnings.push('تم تطهير بادئة صيغة (= أو + أو - أو @) من الحقول النصية.');
    }

    // 8) Duplicate detection (Key order: 1. Code, 2. National ID / Passport)
    let status = errors.length > 0 ? 'error' : 'valid';
    let duplicateReason;
    let matchedPersonId;
    let matchedPersonName;
    let canImportAsNewPeriod = false;
    let defaultDuplicateAction = 'ignore';

    if (status === 'valid') {
      if (employeeCode !== null && activePeriodByCode.has(employeeCode)) {
        const conflictPeriod = activePeriodByCode.get(employeeCode);
        const conflictPerson = personById.get(conflictPeriod.personId);
        status = 'duplicate';
        matchedPersonId = conflictPerson ? conflictPerson.id : conflictPeriod.personId;
        matchedPersonName = conflictPerson ? conflictPerson.fullNameAr : 'عامل حالي';
        duplicateReason = `الكود الوظيفي (${employeeCode}) مستخدم حاليًا لعامل على رأس العمل (${matchedPersonName}).`;
        canImportAsNewPeriod = false;
        defaultDuplicateAction = 'ignore';
      } else if (employeeCode !== null && seenCodesInSheet.has(employeeCode)) {
        const firstRow = seenCodesInSheet.get(employeeCode);
        status = 'duplicate';
        duplicateReason = `تكرار الكود الوظيفي (${employeeCode}) داخل الشيت مع الصف رقم ${firstRow}.`;
        canImportAsNewPeriod = false;
        defaultDuplicateAction = 'ignore';
      } else if (nationalId && personByNationalId.has(nationalId)) {
        const existingPerson = personByNationalId.get(nationalId);
        const isAlreadyActive = activePersonIds.has(existingPerson.id);
        status = 'duplicate';
        matchedPersonId = existingPerson.id;
        matchedPersonName = existingPerson.fullNameAr;
        canImportAsNewPeriod = !isAlreadyActive;
        duplicateReason = isAlreadyActive
          ? `الرقم القومي (${nationalId}) مسجل لعامل على رأس العمل حاليًا (${existingPerson.fullNameAr}).`
          : `الرقم القومي (${nationalId}) مسجل سابقًا في الأرشيف (${existingPerson.fullNameAr}) — يمكن استيراده كفترة جديدة.`;
        defaultDuplicateAction = 'ignore';
      } else if (nationalId && seenNationalIdsInSheet.has(nationalId)) {
        const firstRow = seenNationalIdsInSheet.get(nationalId);
        status = 'duplicate';
        duplicateReason = `تكرار الرقم القومي (${nationalId}) داخل الشيت مع الصف رقم ${firstRow}.`;
        canImportAsNewPeriod = false;
        defaultDuplicateAction = 'ignore';
      } else if (
        nationalityType === 'foreign' &&
        passportNumber &&
        passportCountry &&
        personByPassportKey.has(normalizePassportKey(passportNumber, passportCountry))
      ) {
        const existingPerson = personByPassportKey.get(
          normalizePassportKey(passportNumber, passportCountry)
        );
        const isAlreadyActive = activePersonIds.has(existingPerson.id);
        status = 'duplicate';
        matchedPersonId = existingPerson.id;
        matchedPersonName = existingPerson.fullNameAr;
        canImportAsNewPeriod = !isAlreadyActive;
        duplicateReason = isAlreadyActive
          ? `رقم الجواز (${passportNumber}) مسجل لعامل على رأس العمل حاليًا (${existingPerson.fullNameAr}).`
          : `رقم الجواز (${passportNumber}) مسجل سابقًا (${existingPerson.fullNameAr}) — يمكن استيراده كفترة جديدة.`;
        defaultDuplicateAction = 'ignore';
      } else if (
        nationalityType === 'foreign' &&
        passportNumber &&
        passportCountry &&
        seenPassportsInSheet.has(normalizePassportKey(passportNumber, passportCountry))
      ) {
        const firstRow = seenPassportsInSheet.get(
          normalizePassportKey(passportNumber, passportCountry)
        );
        status = 'duplicate';
        duplicateReason = `تكرار جواز السفر (${passportNumber}) داخل الشيت مع الصف رقم ${firstRow}.`;
        canImportAsNewPeriod = false;
        defaultDuplicateAction = 'ignore';
      }
    }

    if (errors.length === 0) {
      if (employeeCode !== null && !seenCodesInSheet.has(employeeCode)) {
        seenCodesInSheet.set(employeeCode, excelRowNum);
      }
      if (nationalId && !seenNationalIdsInSheet.has(nationalId)) {
        seenNationalIdsInSheet.set(nationalId, excelRowNum);
      }
      if (
        nationalityType === 'foreign' &&
        passportNumber &&
        passportCountry &&
        !seenPassportsInSheet.has(normalizePassportKey(passportNumber, passportCountry))
      ) {
        seenPassportsInSheet.set(
          normalizePassportKey(passportNumber, passportCountry),
          excelRowNum
        );
      }
    }

    let rowKind = 'new';
    let rowPreviousPeriodsCount = 0;
    if (matchedPersonId) {
      const endedCount = endedPeriodsCountByPerson.get(matchedPersonId) || 0;
      rowPreviousPeriodsCount = endedCount;
      if (endedCount > 0) {
        const lastEndDate = lastEndDateByPerson.get(matchedPersonId);
        const cutoffDate = lastEndDate
          ? addMonthsISO(lastEndDate, rehireGapMonths)
          : '';
        rowKind =
          cutoffDate && effectiveReferenceDate <= cutoffDate ? 'return' : 'new';
      }
    }

    rows.push({
      rowNumber: excelRowNum,
      status,
      errors,
      warnings,
      duplicateReason,
      matchedPersonId,
      matchedPersonName,
      canImportAsNewPeriod,
      defaultDuplicateAction,
      kind: rowKind,
      previousPeriodsCount: rowPreviousPeriodsCount,
      rawDateValue: dateRes.ok ? undefined : dateRes.rawDisplay,
      fullNameAr,
      fullNameEn,
      employeeCode,
      nationalityType,
      nationalId,
      passportNumber,
      passportCountry,
      birthDate,
      gender,
      department,
      jobTitle,
      category,
      actualStartDate: dateRes.ok ? dateRes.isoDate : '',
      startDateUnknown: dateRes.ok ? dateRes.startDateUnknown : true,
      phone,
      address,
      station,
      educationLevel: educationLevel || undefined,
      religion,
      maritalStatus,
      militaryStatus,
      documentsChecklist: buildImportDocumentsChecklist(
        { nationalityType, gender },
        db && db.settings
      ),
    });
  }

  return {
    ok: true,
    summary: {
      totalRows: rows.length,
      validCount: rows.filter((r) => r.status === 'valid').length,
      duplicateCount: rows.filter((r) => r.status === 'duplicate').length,
      errorCount: rows.filter((r) => r.status === 'error').length,
      sanitizedFormulaCount,
    },
    rows,
  };
}

function commitWorkersImport(storageManager, { rows, decisions }) {
  const info = storageManager.getInfo();
  if (info.isReadOnlyMode) {
    throw new Error('الاستيراد معطّل في وضع القراءة فقط (نسخة للاطلاع).');
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('لا توجد بيانات مرسلة للاستيراد.');
  }

  const decisionMap = new Map();
  if (Array.isArray(decisions)) {
    for (const d of decisions) {
      if (d && Number.isInteger(d.rowNumber)) {
        decisionMap.set(d.rowNumber, d.duplicateAction || 'ignore');
      }
    }
  }

  const selectedRows = [];
  let ignoredCount = 0;
  for (const row of rows) {
    if (!row || row.status === 'error') continue;
    if (row.status === 'valid') {
      selectedRows.push({ row, mode: 'new_person' });
      continue;
    }
    if (row.status === 'duplicate') {
      const action = decisionMap.get(row.rowNumber) || row.defaultDuplicateAction || 'ignore';
      if (action === 'new_period' && row.canImportAsNewPeriod && row.matchedPersonId) {
        selectedRows.push({ row, mode: 'new_period' });
      } else {
        ignoredCount += 1;
      }
    }
  }

  if (selectedRows.length === 0) {
    throw new Error('لا توجد صفوف مؤهلة للاستيراد. تأكد من حل الأخطاء أو اختيار الصفوف.');
  }

  // 1) Mandatory automatic safety ZIP backup BEFORE any data modification
  const safetyDir = storageManager.getSafetyBackupsDir();
  const safetyBackup = createBackupZip(storageManager, safetyDir, {
    fixedFileName: `PRINTEX-PreImport-${getLocalTimestampForFile()}.zip`,
    isSafety: true,
  });

  // 2) Re-load fresh DB and verify invariants all-or-nothing in memory BEFORE writing
  const loaded = storageManager.loadDatabase();
  const db = loaded.database;

  const activeCodes = new Set(
    (db.employmentPeriods || [])
      .filter((p) => !p.archived && p.status === 'نشط')
      .map((p) => p.employeeCode)
  );
  const activePersonIds = new Set(
    (db.employmentPeriods || [])
      .filter((p) => !p.archived && p.status === 'نشط')
      .map((p) => p.personId)
  );
  const existingPersonMap = new Map((db.people || []).map((p) => [p.id, p]));

  const now = new Date().toISOString();
  const newPeople = [];
  const updatedPeopleMap = new Map();
  const newPeriods = [];

  for (const item of selectedRows) {
    const row = item.row;
    const code = row.employeeCode;
    if (!Number.isInteger(code) || code <= 0) {
      throw new Error(`الكود الوظيفي غير صالح في الصف ${row.rowNumber}.`);
    }
    if (activeCodes.has(code)) {
      throw new Error(
        `تعارض كود وظيفي نشط (${code}) في الصف ${row.rowNumber}. تم إلغاء العملية بالكامل دون تعديل.`
      );
    }
    activeCodes.add(code);

    let targetPersonId;

    if (item.mode === 'new_period') {
      const existing = existingPersonMap.get(row.matchedPersonId);
      if (!existing) {
        throw new Error(
          `تعذر العثور على الملف الأصلي للصف المكرر (${row.rowNumber}). تم إلغاء العملية بالكامل.`
        );
      }
      if (activePersonIds.has(existing.id)) {
        throw new Error(
          `العامل (${existing.fullNameAr}) على رأس العمل بالفعل؛ لا يمكن فتح فترة نشطة ثانية في الصف ${row.rowNumber}.`
        );
      }
      targetPersonId = existing.id;
      activePersonIds.add(existing.id);

      // Enrich missing optional fields on existing person safely without overwriting populated ones
      updatedPeopleMap.set(existing.id, {
        ...existing,
        phone: existing.phone || sanitizeTextValue(row.phone).text,
        address: existing.address || sanitizeTextValue(row.address).text,
        station: existing.station || sanitizeTextValue(row.station).text,
        educationLevel:
          existing.educationLevel ||
          (row.educationLevel ? sanitizeTextValue(row.educationLevel).text : undefined),
        religion: existing.religion || row.religion,
        maritalStatus: existing.maritalStatus || row.maritalStatus,
        gender: existing.gender || row.gender,
        militaryStatus: existing.militaryStatus || row.militaryStatus,
        fullNameEn: existing.fullNameEn || sanitizeTextValue(row.fullNameEn).text,
        updatedAt: now,
      });
    } else {
      targetPersonId = genId();
      const personRecord = {
        id: targetPersonId,
        nationalityType: row.nationalityType === 'foreign' ? 'foreign' : 'egyptian',
        nationalId: row.nationalId || undefined,
        passportNumber: row.passportNumber || undefined,
        passportCountry: row.passportCountry || undefined,
        birthDate: row.birthDate || undefined,
        gender: row.gender || undefined,
        maritalStatus: row.maritalStatus || undefined,
        religion: row.religion || undefined,
        militaryStatus: row.militaryStatus || undefined,
        educationLevel: row.educationLevel
          ? sanitizeTextValue(row.educationLevel).text
          : undefined,
        fullNameAr: sanitizeTextValue(row.fullNameAr).text,
        fullNameEn: sanitizeTextValue(row.fullNameEn).text,
        phone: sanitizeTextValue(row.phone).text,
        address: sanitizeTextValue(row.address).text,
        station: sanitizeTextValue(row.station).text,
        previousJob: '',
        notes: '',
        isBannedFromRehire: false,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      newPeople.push(personRecord);
      activePersonIds.add(targetPersonId);
    }

    // Active period ONLY — no ApplicationRecord is created
    newPeriods.push({
      id: genId(),
      personId: targetPersonId,
      employeeCode: code,
      department: sanitizeTextValue(row.department).text,
      jobTitle: sanitizeTextValue(row.jobTitle).text,
      monthlySalary: undefined,
      actualStartDate: row.startDateUnknown ? '' : row.actualStartDate,
      startDateUnknown: Boolean(row.startDateUnknown),
      status: 'نشط',
      archived: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  const nextPeople = (db.people || [])
    .map((p) => (updatedPeopleMap.has(p.id) ? updatedPeopleMap.get(p.id) : p))
    .concat(newPeople);

  const nextPeriods = (db.employmentPeriods || []).concat(newPeriods);

  const auditEntry = {
    id: genId(),
    entityType: 'person',
    entityId: 'bulk-import',
    entityLabel: 'استيراد جماعي',
    fieldName: 'استيراد',
    oldValue: '—',
    newValue: `استيراد جماعي: ${newPeriods.length} عامل`,
    changedAt: now,
  };

  const nextDb = {
    ...db,
    people: nextPeople,
    employmentPeriods: nextPeriods,
    auditLogs: [...(db.auditLogs || []), auditEntry],
  };

  // 3) Single atomic write (all-or-nothing)
  storageManager.saveDatabase(nextDb);
  const refreshed = storageManager.loadDatabase();
  const totalActiveAfter = refreshed.database.employmentPeriods.filter(
    (p) => !p.archived && p.status === 'نشط'
  ).length;
  const importedCount = newPeriods.length;

  return {
    ok: true,
    importedCount,
    ignoredCount,
    safetyBackupPath: safetyBackup.filePath,
    totalActiveAfter,
    suggestedInitialHeadcount: Math.max(0, totalActiveAfter - importedCount),
    suggestedBaseDate: getTodayISO(),
    loadResult: refreshed,
  };
}

module.exports = {
  MAX_IMPORT_ROWS,
  TEMPLATE_COLUMNS,
  TEMPLATE_EXAMPLE_ROW,
  DEFAULT_FOREIGN_DOCUMENT_ITEMS,
  sanitizeTextValue,
  sanitizeRehireGapMonths,
  getEffectiveRehireGapMonths,
  addMonthsISO,
  normalizeStatusInput,
  parseStartDateCell,
  parseEgyptianNationalId,
  getApplicableDocItemsByNationality,
  buildImportDocumentsChecklist,
  generateImportTemplateBuffer,
  parseAndValidateExcelBuffer,
  commitWorkersImport,
};
