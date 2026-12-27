import {
  AppSettings,
  ApplicationCategory,
  ApplicationJobDetailsChanges,
  ApplicationKind,
  ApplicationRecord,
  ApplicationStatus,
  AuditLogRecord,
  ChartBarPoint,
  ChartGranularity,
  DocsReturnReceiverType,
  DocsReturnRecord,
  EmploymentPeriodRecord,
  FormId,
  GenderType,
  MilitaryStatusType,
  MissingDocsWorkerRow,
  MissingFieldKey,
  MissingFilesReportRow,
  NationalityType,
  PersonMissingInfo,
  PersonRecord,
  PracticalTestStatus,
  PrintexDatabase,
  ReligionType,
  ReportPrintChartPayload,
  TrashedItem,
} from '../types/hr';
import {
  findPersonByIdentity,
  generateId,
  getTodayISO,
  isMaleOnlyDoc,
  normalizeReligionForGender,
  parseEgyptianNationalId,
  religionBase,
  validatePassport,
  validatePhone,
} from '../utils/validation';
import {
  DEFAULT_REHIRE_GAP_MONTHS,
  sanitizeForeignDocumentItems,
  sanitizeRehireGapMonths,
} from './storageService';

export function getApplicableDocItemsForIdentity(
  nationalityType: NationalityType | undefined | null,
  gender?: GenderType | string | null,
  settings?: Pick<
    AppSettings,
    'documentItems' | 'foreignDocumentItems' | 'maleOnlyDocLabels'
  > | null
): string[] {
  void gender;
  if (nationalityType === 'foreign') {
    return sanitizeForeignDocumentItems(settings?.foreignDocumentItems);
  }
  return Array.isArray(settings?.documentItems) ? [...settings.documentItems] : [];
}

export function getApplicableDocItemsByNationality(
  person?: Pick<PersonRecord, 'nationalityType'> | null,
  settings?: Pick<
    AppSettings,
    'documentItems' | 'foreignDocumentItems' | 'maleOnlyDocLabels'
  > | null
): string[] {
  return getApplicableDocItemsForIdentity(
    person?.nationalityType,
    undefined,
    settings
  );
}
import {
  DEFAULT_LETTERHEAD,
  deriveGenderFromEgyptianId,
  getFormPrintMeta,
  isMilitaryRequired,
  resolvePersonGender,
} from '../utils/printFormatters';
import { AR } from '../strings/ar';

function buildAuditEntry(
  entityType: AuditLogRecord['entityType'],
  entityId: string,
  entityLabel: string,
  fieldName: string,
  oldValue: string | number | undefined,
  newValue: string | number | undefined,
  changedAt: string
): AuditLogRecord | null {
  const o =
    oldValue === undefined || oldValue === null || String(oldValue).trim() === ''
      ? '—'
      : String(oldValue).trim();
  const n =
    newValue === undefined || newValue === null || String(newValue).trim() === ''
      ? '—'
      : String(newValue).trim();

  if (o === n) return null;

  return {
    id: generateId(),
    entityType,
    entityId,
    entityLabel,
    fieldName,
    oldValue: o,
    newValue: n,
    changedAt,
  };
}

export interface InferredApplicationKind {
  kind: ApplicationKind;
  previousEndedPeriodsCount: number;
  matchedPerson?: PersonRecord;
  lastEndDate?: string;
  gapMonths?: number;
  thresholdMonths: number;
}

export type ApplicationKindIdentityInput =
  | string
  | {
      nationalityType?: NationalityType;
      nationalId?: string;
      passportNumber?: string;
      passportCountry?: string;
      personId?: string;
      referenceDate?: string;
    };

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isEndedOrArchivedPeriod(period: EmploymentPeriodRecord): boolean {
  return period.status === 'منتهي' || Boolean(period.archived);
}

export function getEffectiveRehireGapMonths(
  db: Pick<PrintexDatabase, 'settings'> | undefined | null
): number {
  return sanitizeRehireGapMonths(
    db?.settings?.rehireGapMonths ?? DEFAULT_REHIRE_GAP_MONTHS
  );
}

export function addMonthsISO(dateISO: string, months: number): string {
  const match = ISO_DATE_RE.exec((dateISO || '').trim());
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

export function calculateCalendarMonthsBetween(
  fromDateISO: string,
  toDateISO: string
): number {
  const fromMatch = ISO_DATE_RE.exec((fromDateISO || '').trim());
  const toMatch = ISO_DATE_RE.exec((toDateISO || '').trim());
  if (!fromMatch || !toMatch) return 0;

  const fromY = Number(fromMatch[1]);
  const fromM = Number(fromMatch[2]);
  const fromD = Number(fromMatch[3]);
  const toY = Number(toMatch[1]);
  const toM = Number(toMatch[2]);
  const toD = Number(toMatch[3]);

  if (toDateISO.trim() <= fromDateISO.trim()) return 0;
  const diff = (toY - fromY) * 12 + (toM - fromM) - (toD < fromD ? 1 : 0);
  return Math.max(0, diff);
}

function getLatestValidEndDate(periods: EmploymentPeriodRecord[]): string | undefined {
  let latest: string | undefined;
  for (const period of periods) {
    const cleanEnd = (period.endDate || '').trim();
    if (!ISO_DATE_RE.test(cleanEnd)) continue;
    if (!latest || cleanEnd > latest) {
      latest = cleanEnd;
    }
  }
  return latest;
}

export function formatApplicationKindBadge(
  kind: ApplicationKind,
  previousPeriodsCount = 0
): string {
  const safeCount =
    Number.isFinite(previousPeriodsCount) && previousPeriodsCount > 0
      ? Math.floor(previousPeriodsCount)
      : 0;
  const unit = safeCount >= 2 && safeCount <= 10 ? 'فترات سابقة' : 'فترة سابقة';

  if (kind === 'return') {
    return safeCount > 0
      ? `${AR.forms.fields.kindReturn} (${safeCount} ${unit})`
      : AR.forms.fields.kindReturn;
  }

  return safeCount > 0
    ? `${AR.forms.fields.kindNew} (له ${safeCount} ${unit})`
    : AR.forms.fields.kindNew;
}

export function inferApplicationKind(
  db: PrintexDatabase,
  identity: ApplicationKindIdentityInput
): InferredApplicationKind {
  const thresholdMonths = getEffectiveRehireGapMonths(db);
  const referenceDate =
    (typeof identity !== 'string' && identity?.referenceDate?.trim()) || getTodayISO();

  let matchedPerson: PersonRecord | undefined;

  if (typeof identity === 'string') {
    const cleanId = identity.trim();
    if (cleanId) {
      matchedPerson = findPersonByIdentity(db.people, {
        nationalityType: 'egyptian',
        nationalId: cleanId,
      });
    }
  } else if (identity) {
    if (identity.personId) {
      matchedPerson = db.people.find(
        (p) => p.id === identity.personId && !p.archived
      );
    } else {
      matchedPerson = findPersonByIdentity(db.people, {
        nationalityType: identity.nationalityType || 'egyptian',
        nationalId: identity.nationalId,
        passportNumber: identity.passportNumber,
        passportCountry: identity.passportCountry,
      });
    }
  }

  if (!matchedPerson) {
    return {
      kind: 'new',
      previousEndedPeriodsCount: 0,
      thresholdMonths,
    };
  }

  const endedPeriods = db.employmentPeriods.filter(
    (p) => p.personId === matchedPerson!.id && isEndedOrArchivedPeriod(p)
  );
  const endedCount = endedPeriods.length;

  if (endedCount === 0) {
    return {
      kind: 'new',
      previousEndedPeriodsCount: 0,
      matchedPerson,
      thresholdMonths,
    };
  }

  const lastEndDate = getLatestValidEndDate(endedPeriods);
  if (lastEndDate && ISO_DATE_RE.test(referenceDate)) {
    const cutoffDate = addMonthsISO(lastEndDate, thresholdMonths);
    const kind: ApplicationKind =
      cutoffDate && referenceDate <= cutoffDate ? 'return' : 'new';
    const gapMonths = calculateCalendarMonthsBetween(lastEndDate, referenceDate);

    return {
      kind,
      previousEndedPeriodsCount: endedCount,
      matchedPerson,
      lastEndDate,
      gapMonths,
      thresholdMonths,
    };
  }

  return {
    kind: 'new',
    previousEndedPeriodsCount: endedCount,
    matchedPerson,
    lastEndDate,
    thresholdMonths,
  };
}

export function resolveApplicationKind(
  db: PrintexDatabase,
  application: Pick<
    ApplicationRecord,
    | 'id'
    | 'personId'
    | 'kind'
    | 'previousPeriodsCount'
    | 'employmentPeriodId'
    | 'registrationDate'
    | 'createdAt'
  >,
  _person?: PersonRecord
): {
  kind: ApplicationKind;
  previousPeriodsCount: number;
  isInferred: boolean;
} {
  const linkedPeriod = application.employmentPeriodId
    ? db.employmentPeriods.find((p) => p.id === application.employmentPeriodId)
    : undefined;

  const priorEndedPeriods = db.employmentPeriods.filter((p) => {
    if (p.personId !== application.personId) return false;
    if (p.id === application.employmentPeriodId) return false;
    if (!isEndedOrArchivedPeriod(p)) return false;

    if (linkedPeriod) {
      const pStart = (p.actualStartDate || '').trim();
      const lStart = (linkedPeriod.actualStartDate || '').trim();
      if (pStart && lStart && pStart !== lStart) {
        return pStart < lStart;
      }
      return (p.createdAt || '') < (linkedPeriod.createdAt || '');
    }

    if (
      application.createdAt &&
      p.createdAt &&
      p.createdAt > application.createdAt &&
      (p.actualStartDate || '') > (application.registrationDate || '')
    ) {
      return false;
    }

    return true;
  });

  const priorEndedPeriodsCount = priorEndedPeriods.length;
  const resolvedCount =
    application.previousPeriodsCount !== undefined
      ? application.previousPeriodsCount
      : priorEndedPeriodsCount;

  if (application.kind === 'new' || application.kind === 'return') {
    return {
      kind: application.kind,
      previousPeriodsCount: resolvedCount,
      isInferred: false,
    };
  }

  const thresholdMonths = getEffectiveRehireGapMonths(db);
  const referenceDate =
    (application.registrationDate || '').trim() ||
    (application.createdAt ? application.createdAt.slice(0, 10) : getTodayISO());
  const lastEndDate = getLatestValidEndDate(priorEndedPeriods);
  const cutoffDate = lastEndDate ? addMonthsISO(lastEndDate, thresholdMonths) : '';
  const inferredKind: ApplicationKind =
    cutoffDate && ISO_DATE_RE.test(referenceDate) && referenceDate <= cutoffDate
      ? 'return'
      : 'new';

  return {
    kind: inferredKind,
    previousPeriodsCount: resolvedCount,
    isInferred: true,
  };
}

export function updateApplicationKind(
  db: PrintexDatabase,
  input: {
    applicationId: string;
    kind: ApplicationKind;
  }
): PrintexDatabase {
  const app = db.applications.find((a) => a.id === input.applicationId);
  if (!app) {
    throw new Error('لم يتم العثور على طلب التوظيف المطلوب.');
  }

  const person = db.people.find((p) => p.id === app.personId);
  const currentResolved = resolveApplicationKind(db, app, person);

  const nextPreviousPeriodsCount =
    app.previousPeriodsCount !== undefined
      ? app.previousPeriodsCount
      : currentResolved.previousPeriodsCount;

  const oldLabel =
    currentResolved.kind === 'return'
      ? AR.workflow.kindReturnLabel
      : AR.workflow.kindNewLabel;
  const newLabel =
    input.kind === 'return'
      ? AR.workflow.kindReturnLabel
      : AR.workflow.kindNewLabel;

  const now = new Date().toISOString();
  const appLabel = `${person?.fullNameAr || 'متقدم'} (طلب ${app.applicationNumber})`;
  const auditEntry = buildAuditEntry(
    'application',
    app.id,
    appLabel,
    AR.workflow.kindAuditFieldName,
    oldLabel,
    newLabel,
    now
  );

  const nextApplications = db.applications.map((item) =>
    item.id === app.id
      ? {
          ...item,
          kind: input.kind,
          previousPeriodsCount: nextPreviousPeriodsCount,
          updatedAt: now,
        }
      : item
  );

  return {
    ...db,
    lastModified: now,
    applications: nextApplications,
    auditLogs: auditEntry ? [...db.auditLogs, auditEntry] : db.auditLogs,
  };
}

export function updateRehireGapMonths(
  db: PrintexDatabase,
  months: number
): PrintexDatabase {
  const oldMonths = getEffectiveRehireGapMonths(db);
  const nextMonths = sanitizeRehireGapMonths(months);
  const now = new Date().toISOString();
  const auditEntry = buildAuditEntry(
    'application',
    'settings-rehire-gap',
    AR.settings.rehireGapAuditLabel,
    AR.settings.rehireGapAuditField,
    oldMonths,
    nextMonths,
    now
  );

  return {
    ...db,
    lastModified: now,
    settings: {
      ...db.settings,
      rehireGapMonths: nextMonths,
    },
    auditLogs: auditEntry ? [auditEntry, ...db.auditLogs] : db.auditLogs,
  };
}

export interface ManagerDecisionInput {
  applicationId: string;
  decision: 'معتمد' | 'مرفوض' | 'لم يحضر';
  category?: ApplicationCategory;
  practicalTest?: PracticalTestStatus | PracticalTestOption;
  interviewDate?: string;
  department?: string;
  jobTitle?: string;
  monthlySalary?: number;
  approvalDate?: string;
  managerNotes?: string;
  rejectionOrNoShowReason?: string;
}

export function applyManagerDecision(
  db: PrintexDatabase,
  input: ManagerDecisionInput
): PrintexDatabase {
  const app = db.applications.find((a) => a.id === input.applicationId);
  if (!app) {
    throw new Error('لم يتم العثور على طلب التوظيف المطلوب.');
  }
  if (app.status === 'باشر') {
    throw new Error('لا يمكن تعديل قرار المدير لطلب بدأ العمل بالفعل.');
  }

  const person = db.people.find((p) => p.id === app.personId);
  const label = `${person?.fullNameAr || 'متقدم'} (طلب ${app.applicationNumber})`;
  const now = new Date().toISOString();
  const logs: AuditLogRecord[] = [];

  const pushLog = (
    fieldName: string,
    oldVal: string | number | undefined,
    newVal: string | number | undefined
  ) => {
    const entry = buildAuditEntry(
      'application',
      app.id,
      label,
      fieldName,
      oldVal,
      newVal,
      now
    );
    if (entry) logs.push(entry);
  };

  if (input.decision === 'معتمد') {
    if (!input.department?.trim()) throw new Error('القسم مطلوب عند الاعتماد.');
    if (!input.jobTitle?.trim()) throw new Error('الوظيفة مطلوبة عند الاعتماد.');
    if (
      input.monthlySalary !== undefined &&
      (!Number.isFinite(input.monthlySalary) || input.monthlySalary <= 0)
    ) {
      throw new Error('يجب أن يكون الراتب رقمًا أكبر من صفر عند إدخاله.');
    }
    if (!input.approvalDate?.trim()) {
      throw new Error('تاريخ موافقة المدير مطلوب.');
    }

    pushLog('حالة الطلب', app.status, 'معتمد');
    pushLog('الفئة', app.category, input.category);
    pushLog('القسم', app.department, input.department.trim());
    pushLog('الوظيفة', app.jobTitle, input.jobTitle.trim());
    pushLog('الاختبار العملي', app.practicalTest, input.practicalTest);
    pushLog('الراتب', app.monthlySalary, input.monthlySalary);
    pushLog('تاريخ الموافقة', app.approvalDate, input.approvalDate.trim());
  } else {
    if (!input.rejectionOrNoShowReason?.trim()) {
      throw new Error('ملاحظة السبب إلزامية عند الرفض أو عدم الحضور.');
    }
    pushLog('حالة الطلب', app.status, input.decision);
  }

  const cleanInterviewDate = input.interviewDate?.trim() || undefined;
  pushLog('تاريخ المقابلة', app.interviewDate, cleanInterviewDate);

  const nextApplications = db.applications.map((item) => {
    if (item.id !== app.id) return item;
    if (input.decision === 'معتمد') {
      return {
        ...item,
        status: 'معتمد' as ApplicationStatus,
        category: input.category || item.category,
        practicalTest: (input.practicalTest || item.practicalTest) as PracticalTestStatus | undefined,
        interviewDate: cleanInterviewDate,
        department: input.department!.trim(),
        jobTitle: input.jobTitle!.trim(),
        monthlySalary:
          input.monthlySalary !== undefined && Number.isFinite(input.monthlySalary)
            ? input.monthlySalary
            : undefined,
        approvalDate: input.approvalDate!.trim(),
        managerNotes: (input.managerNotes || '').trim(),
        rejectionOrNoShowReason: undefined,
        updatedAt: now,
      };
    }
    return {
      ...item,
      status: input.decision as ApplicationStatus,
      category: input.category || item.category,
      practicalTest: (input.practicalTest || item.practicalTest) as PracticalTestStatus | undefined,
      interviewDate: cleanInterviewDate,
      rejectionOrNoShowReason: input.rejectionOrNoShowReason!.trim(),
      managerNotes: (input.managerNotes || '').trim(),
      updatedAt: now,
    };
  });

  return {
    ...db,
    applications: nextApplications,
    auditLogs: [...db.auditLogs, ...logs],
  };
}

export function updateApplicationSalary(
  db: PrintexDatabase,
  input: {
    applicationId: string;
    monthlySalary?: number;
  }
): PrintexDatabase {
  const app = db.applications.find((a) => a.id === input.applicationId);
  if (!app) {
    throw new Error('لم يتم العثور على طلب التوظيف المطلوب.');
  }

  if (
    input.monthlySalary !== undefined &&
    (!Number.isFinite(input.monthlySalary) || input.monthlySalary <= 0)
  ) {
    throw new Error('يجب أن يكون الراتب رقمًا أكبر من صفر عند إدخاله.');
  }

  const nextSalary =
    input.monthlySalary !== undefined && Number.isFinite(input.monthlySalary)
      ? input.monthlySalary
      : undefined;

  const person = db.people.find((p) => p.id === app.personId);
  const label = `${person?.fullNameAr || 'متقدم'} (طلب ${app.applicationNumber})`;
  const now = new Date().toISOString();

  const auditEntry = buildAuditEntry(
    'application',
    app.id,
    label,
    'الراتب',
    app.monthlySalary,
    nextSalary,
    now
  );

  const nextApplications = db.applications.map((item) =>
    item.id === app.id
      ? {
          ...item,
          monthlySalary: nextSalary,
          updatedAt: now,
        }
      : item
  );

  const nextPeriods = app.employmentPeriodId
    ? db.employmentPeriods.map((period) =>
        period.id === app.employmentPeriodId
          ? {
              ...period,
              monthlySalary: nextSalary,
              updatedAt: now,
            }
          : period
      )
    : db.employmentPeriods;

  return {
    ...db,
    applications: nextApplications,
    employmentPeriods: nextPeriods,
    auditLogs: auditEntry ? [...db.auditLogs, auditEntry] : db.auditLogs,
  };
}

function isValidISOCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export const PRACTICAL_TEST_OPTIONS = [
  'تم',
  'تحت الاختبار',
  'لم يتم',
  'غير مطلوب',
] as const;
export type PracticalTestOption = (typeof PRACTICAL_TEST_OPTIONS)[number];

/**
 * Pure helper: true iff the person is non-archived, has an active non-archived
 * employment period, and that period's linked non-archived application has
 * practicalTest === 'تحت الاختبار'.
 */
export function personUnderPracticalTest(
  db: PrintexDatabase,
  personId: string
): boolean {
  const person = db.people.find((p) => p.id === personId);
  if (!person || person.archived) return false;

  const activePeriods = db.employmentPeriods.filter(
    (p) => p.personId === personId && !p.archived && p.status === 'نشط'
  );
  if (activePeriods.length === 0) return false;

  return activePeriods.some((period) => {
    const linkedApp = db.applications.find((app) => {
      if (app.archived || app.personId !== personId) return false;
      if (period.applicationId) {
        return app.id === period.applicationId;
      }
      return Boolean(app.employmentPeriodId) && app.employmentPeriodId === period.id;
    });
    return String(linkedApp?.practicalTest || '').trim() === 'تحت الاختبار';
  });
}

export interface ExtendedApplicationJobDetailsChanges
  extends Omit<ApplicationJobDetailsChanges, 'practicalTest'> {
  practicalTest?: PracticalTestStatus | PracticalTestOption | '';
  registrationDate?: string;
  actualStartDate?: string;
  stationAtApplication?: string;
}

export function updateApplicationJobDetails(
  db: PrintexDatabase,
  applicationId: string,
  changes: ExtendedApplicationJobDetailsChanges,
  options?: { isReadOnly?: boolean }
): PrintexDatabase {
  const msgs = AR.people.profile.editJobModal;
  if (options?.isReadOnly) {
    throw new Error(msgs.readOnlyError);
  }

  const app = db.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new Error('لم يتم العثور على طلب التوظيف المطلوب.');
  }

  const linkedPeriod = db.employmentPeriods.find((period) =>
    period.applicationId
      ? period.applicationId === app.id
      : Boolean(app.employmentPeriodId) && period.id === app.employmentPeriodId
  );

  const allowedDepartments = Array.isArray(db.settings?.departments)
    ? db.settings.departments.map((d) => String(d || '').trim()).filter(Boolean)
    : [];
  const allowedJobTitles = Array.isArray(db.settings?.jobTitles)
    ? db.settings.jobTitles.map((j) => String(j || '').trim()).filter(Boolean)
    : [];
  const allowedStations = Array.isArray(db.settings?.stations)
    ? db.settings.stations.map((s) => String(s || '').trim()).filter(Boolean)
    : [];
  const requiresDeptAndJob = app.status === 'معتمد' || app.status === 'باشر';

  let nextCategory = app.category;
  if (changes.category !== undefined) {
    const trimmed = String(changes.category).trim();
    if (trimmed && trimmed !== 'عامل' && trimmed !== 'موظف') {
      throw new Error(msgs.invalidCategoryError);
    }
    nextCategory = trimmed ? (trimmed as ApplicationCategory) : undefined;
  }

  let nextDepartment = app.department;
  if (changes.department !== undefined) {
    const trimmed = String(changes.department).trim();
    if (!trimmed && requiresDeptAndJob) {
      throw new Error(msgs.requiredDeptError);
    }
    if (trimmed && !allowedDepartments.includes(trimmed)) {
      throw new Error(msgs.invalidDeptError);
    }
    nextDepartment = trimmed || undefined;
  }

  let nextJobTitle = app.jobTitle;
  if (changes.jobTitle !== undefined) {
    const trimmed = String(changes.jobTitle).trim();
    if (!trimmed && requiresDeptAndJob) {
      throw new Error(msgs.requiredJobError);
    }
    if (trimmed && !allowedJobTitles.includes(trimmed)) {
      throw new Error(msgs.invalidJobError);
    }
    nextJobTitle = trimmed || undefined;
  }

  let nextPracticalTest = app.practicalTest;
  if (changes.practicalTest !== undefined) {
    const trimmed = String(changes.practicalTest).trim();
    const isAllowedPracticalTest = (
      PRACTICAL_TEST_OPTIONS as readonly string[]
    ).includes(trimmed);
    if (trimmed && !isAllowedPracticalTest) {
      throw new Error(msgs.invalidPracticalTestError);
    }
    nextPracticalTest = trimmed ? (trimmed as PracticalTestStatus) : undefined;
  }

  let nextRegistrationDate = (app.registrationDate || '').trim();
  if (changes.registrationDate !== undefined) {
    const trimmed = String(changes.registrationDate).trim();
    if (!trimmed) {
      throw new Error(msgs.requiredRegistrationDateError);
    }
    if (!isValidISOCalendarDate(trimmed)) {
      throw new Error(msgs.invalidRegistrationDateError);
    }
    nextRegistrationDate = trimmed;
  }

  let nextApprovalDate = app.approvalDate;
  if (changes.approvalDate !== undefined) {
    const trimmed = String(changes.approvalDate).trim();
    if (trimmed && !isValidISOCalendarDate(trimmed)) {
      throw new Error(msgs.invalidDateError);
    }
    if (!trimmed && requiresDeptAndJob && app.approvalDate) {
      throw new Error(msgs.requiredApprovalDateError);
    }
    nextApprovalDate = trimmed || undefined;
  }

  const prevAppActualStartDate = (
    (app as ApplicationRecord & { actualStartDate?: string }).actualStartDate ||
    linkedPeriod?.actualStartDate ||
    ''
  ).trim();
  let nextActualStartDate = prevAppActualStartDate;
  let actualStartDateChanged = false;
  if (changes.actualStartDate !== undefined) {
    const trimmed = String(changes.actualStartDate).trim();
    if (!linkedPeriod) {
      throw new Error(msgs.actualStartDateNoPeriodError);
    }
    if (!trimmed) {
      if (prevAppActualStartDate) {
        throw new Error(msgs.requiredActualStartDateError);
      }
      nextActualStartDate = '';
    } else {
      if (!isValidISOCalendarDate(trimmed)) {
        throw new Error(msgs.invalidActualStartDateError);
      }
      nextActualStartDate = trimmed;
    }
    actualStartDateChanged = nextActualStartDate !== prevAppActualStartDate;
  }

  let nextStationAtApplication = (app.stationAtApplication || '').trim();
  if (changes.stationAtApplication !== undefined) {
    const trimmed = String(changes.stationAtApplication).trim();
    if (trimmed && !allowedStations.includes(trimmed)) {
      throw new Error(msgs.invalidStationError);
    }
    nextStationAtApplication = trimmed;
  }

  const anyDateChangeRequested =
    changes.registrationDate !== undefined ||
    changes.approvalDate !== undefined ||
    changes.actualStartDate !== undefined;
  if (anyDateChangeRequested) {
    const effReg = nextRegistrationDate;
    const effApproval = (nextApprovalDate || '').trim();
    const effStart = linkedPeriod ? nextActualStartDate : '';

    if (effReg && effApproval && effReg > effApproval) {
      throw new Error(msgs.dateOrderRegApprovalError);
    }
    if (effApproval && effStart && effApproval > effStart) {
      throw new Error(msgs.dateOrderApprovalStartError);
    }
    if (effReg && effStart && effReg > effStart) {
      throw new Error(msgs.dateOrderRegStartError);
    }
  }

  const person = db.people.find((p) => p.id === app.personId);
  const label = `${person?.fullNameAr || 'متقدم'} (طلب ${app.applicationNumber})`;
  const now = new Date().toISOString();
  const logs: AuditLogRecord[] = [];

  const pushLog = (
    fieldName: string,
    oldVal: string | undefined,
    newVal: string | undefined
  ) => {
    const entry = buildAuditEntry(
      'application',
      app.id,
      label,
      fieldName,
      oldVal,
      newVal,
      now
    );
    if (entry) logs.push(entry);
  };

  pushLog(msgs.auditFields.category, app.category, nextCategory);
  pushLog(msgs.auditFields.department, app.department, nextDepartment);
  pushLog(msgs.auditFields.jobTitle, app.jobTitle, nextJobTitle);
  pushLog(msgs.auditFields.practicalTest, app.practicalTest, nextPracticalTest);
  pushLog(
    msgs.auditFields.registrationDate,
    app.registrationDate,
    nextRegistrationDate
  );
  pushLog(msgs.auditFields.approvalDate, app.approvalDate, nextApprovalDate);
  if (linkedPeriod && actualStartDateChanged) {
    pushLog(
      msgs.auditFields.actualStartDate,
      prevAppActualStartDate,
      nextActualStartDate
    );
  }
  pushLog(
    msgs.auditFields.stationAtApplication,
    app.stationAtApplication,
    nextStationAtApplication
  );

  if (logs.length === 0) {
    return db;
  }

  const nextApplications = db.applications.map((item) => {
    if (item.id !== app.id) return item;
    const updated: ApplicationRecord & { actualStartDate?: string } = {
      ...item,
      category: nextCategory,
      department: nextDepartment,
      jobTitle: nextJobTitle,
      practicalTest: nextPracticalTest,
      registrationDate: nextRegistrationDate,
      approvalDate: nextApprovalDate,
      stationAtApplication: nextStationAtApplication,
      updatedAt: now,
    };
    if (linkedPeriod && actualStartDateChanged) {
      updated.actualStartDate = nextActualStartDate;
    }
    return updated;
  });

  const deptOrJobChanged =
    (app.department || '') !== (nextDepartment || '') ||
    (app.jobTitle || '') !== (nextJobTitle || '');

  let periodsChanged = false;
  const nextPeriods =
    deptOrJobChanged || actualStartDateChanged
      ? db.employmentPeriods.map((period) => {
          const isLinked = period.applicationId
            ? period.applicationId === app.id
            : Boolean(app.employmentPeriodId) && period.id === app.employmentPeriodId;
          if (!isLinked) return period;
          periodsChanged = true;
          return {
            ...period,
            ...(deptOrJobChanged
              ? {
                  department: nextDepartment || '',
                  jobTitle: nextJobTitle || '',
                }
              : {}),
            ...(actualStartDateChanged
              ? {
                  actualStartDate: nextActualStartDate,
                  startDateUnknown: false,
                }
              : {}),
            updatedAt: now,
          };
        })
      : db.employmentPeriods;

  return {
    ...db,
    lastModified: now,
    applications: nextApplications,
    employmentPeriods: periodsChanged ? nextPeriods : db.employmentPeriods,
    auditLogs: [...db.auditLogs, ...logs],
  };
}

export interface CodeValidationResult {
  isValidInteger: boolean;
  activeConflictPeriod?: EmploymentPeriodRecord;
  activeConflictPerson?: PersonRecord;
  historicalPeriods: Array<{
    period: EmploymentPeriodRecord;
    person?: PersonRecord;
  }>;
}

export function inspectEmployeeCode(
  db: PrintexDatabase,
  codeValue: number
): CodeValidationResult {
  if (!Number.isInteger(codeValue) || codeValue <= 0) {
    return { isValidInteger: false, historicalPeriods: [] };
  }

  const matchingPeriods = db.employmentPeriods.filter(
    (p) => !p.archived && p.employeeCode === codeValue
  );
  const activeConflictPeriod = matchingPeriods.find((p) => p.status === 'نشط');
  const activeConflictPerson = activeConflictPeriod
    ? db.people.find((per) => per.id === activeConflictPeriod.personId)
    : undefined;

  const historicalPeriods = matchingPeriods
    .filter((p) => p.status === 'منتهي')
    .map((period) => ({
      period,
      person: db.people.find((per) => per.id === period.personId),
    }));

  return {
    isValidInteger: true,
    activeConflictPeriod,
    activeConflictPerson,
    historicalPeriods,
  };
}

export interface StartWorkInput {
  applicationId: string;
  actualStartDate: string;
  employeeCode: number;
}

export function startEmploymentPeriod(
  db: PrintexDatabase,
  input: StartWorkInput
): PrintexDatabase {
  const app = db.applications.find((a) => a.id === input.applicationId);
  if (!app) {
    throw new Error('لم يتم العثور على طلب التوظيف.');
  }
  if (app.status !== 'معتمد') {
    throw new Error('لا يمكن تسجيل بدء العمل إلا بعد اعتماد الطلب من المدير.');
  }

  const person = db.people.find((p) => p.id === app.personId);
  if (!person) {
    throw new Error('ملف الشخص المرتبط بالطلب غير موجود.');
  }

  const existingActiveForPerson = db.employmentPeriods.find(
    (p) => !p.archived && p.personId === person.id && p.status === 'نشط'
  );
  if (existingActiveForPerson) {
    throw new Error(
      `لا يمكن تسجيل بدء العمل لهذا العامل لأنه على رأس العمل حاليًا بكود وظيفي (${existingActiveForPerson.employeeCode}) منذ ${existingActiveForPerson.actualStartDate}. يجب إنهاء خدمته أولًا.`
    );
  }

  if (!input.actualStartDate?.trim()) {
    throw new Error('تاريخ بدء العمل الفعلي مطلوب.');
  }

  const codeCheck = inspectEmployeeCode(db, input.employeeCode);
  if (!codeCheck.isValidInteger) {
    throw new Error('الكود الوظيفي يجب أن يكون رقمًا صحيحًا موجبًا (مثل 700 أو 812).');
  }
  if (codeCheck.activeConflictPeriod) {
    throw new Error(
      `الكود الوظيفي (${input.employeeCode}) مستخدم حاليًا لعامل على رأس العمل (${
        codeCheck.activeConflictPerson?.fullNameAr || 'غير معروف'
      }). يُمنع تكرار الكود بين عاملين نشطين في نفس الوقت.`
    );
  }

  const now = new Date().toISOString();
  const periodId = generateId();
  const newPeriod: EmploymentPeriodRecord = {
    id: periodId,
    personId: person.id,
    applicationId: app.id,
    employeeCode: input.employeeCode,
    department: app.department || '',
    jobTitle: app.jobTitle || '',
    monthlySalary: app.monthlySalary,
    actualStartDate: input.actualStartDate.trim(),
    status: 'نشط',
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  const label = `${person.fullNameAr} (كود ${input.employeeCode} · طلب ${app.applicationNumber})`;
  const logs: AuditLogRecord[] = [];
  const addLog = (
    entityType: AuditLogRecord['entityType'],
    entityId: string,
    fieldName: string,
    oldValue: string | number | undefined,
    newValue: string | number | undefined
  ) => {
    const entry = buildAuditEntry(
      entityType,
      entityId,
      label,
      fieldName,
      oldValue,
      newValue,
      now
    );
    if (entry) logs.push(entry);
  };

  addLog('application', app.id, 'حالة الطلب', app.status, 'باشر');
  addLog('period', periodId, 'الكود الوظيفي', '—', input.employeeCode);
  addLog(
    'period',
    periodId,
    'تاريخ بدء العمل الفعلي',
    '—',
    input.actualStartDate.trim()
  );

  const nextApplications = db.applications.map((item) =>
    item.id === app.id
      ? {
          ...item,
          status: 'باشر' as const,
          employmentPeriodId: periodId,
          updatedAt: now,
        }
      : item
  );

  return {
    ...db,
    applications: nextApplications,
    employmentPeriods: [...db.employmentPeriods, newPeriod],
    auditLogs: [...db.auditLogs, ...logs],
  };
}

export interface EndPeriodInput {
  periodId: string;
  exitDate: string;
  exitReason: string;
  exitNote?: string;
  banOnExit?: boolean;
  banReason?: string;
}

/**
 * Shared single source of truth for ending an active employment period.
 * Called by BOTH PeopleScreen ("إنهاء خدمة") and ExitScreen ("تسجيل الخروج").
 */
export function endPeriod(
  db: PrintexDatabase,
  input: EndPeriodInput
): PrintexDatabase {
  const period = db.employmentPeriods.find((p) => p.id === input.periodId);
  if (!period) {
    throw new Error('لم يتم العثور على فترة العمل المطلوبة.');
  }
  if (period.status === 'منتهي') {
    throw new Error('فترة العمل هذه منتهية بالفعل.');
  }
  if (!input.exitDate?.trim()) {
    throw new Error('تاريخ انتهاء الخدمة مطلوب.');
  }
  if (!period.startDateUnknown && input.exitDate < period.actualStartDate) {
    throw new Error(
      `تاريخ انتهاء الخدمة لا يمكن أن يسبق تاريخ بدء العمل (${period.actualStartDate}).`
    );
  }
  if (!input.exitReason?.trim()) {
    throw new Error('سبب الخروج مطلوب.');
  }
  if (input.banOnExit && !input.banReason?.trim()) {
    throw new Error('يجب كتابة سبب الحظر عند تفعيل خيار الحظر.');
  }

  const person = db.people.find((p) => p.id === period.personId);
  const now = new Date().toISOString();
  const label = `${person?.fullNameAr || 'عامل'} (كود ${period.employeeCode})`;

  const nextPeriods = db.employmentPeriods.map((item) =>
    item.id === period.id
      ? {
          ...item,
          endDate: input.exitDate.trim(),
          exitReason: input.exitReason.trim(),
          exitNote: (input.exitNote || '').trim(),
          status: 'منتهي' as const,
          updatedAt: now,
        }
      : item
  );

  const nextPeople = input.banOnExit
    ? db.people.map((p) =>
        p.id === period.personId
          ? {
              ...p,
              isBannedFromRehire: true,
              banReason: input.banReason!.trim(),
              updatedAt: now,
            }
          : p
      )
    : db.people;

  const logs: AuditLogRecord[] = [];
  const push = (fieldName: string, oldVal: string | undefined, newVal: string) => {
    const entry = buildAuditEntry(
      'period',
      period.id,
      label,
      fieldName,
      oldVal,
      newVal,
      now
    );
    if (entry) logs.push(entry);
  };

  push('تاريخ انتهاء الخدمة', period.endDate, input.exitDate.trim());
  push('سبب الخروج', period.exitReason, input.exitReason.trim());

  return {
    ...db,
    people: nextPeople,
    employmentPeriods: nextPeriods,
    auditLogs: [...db.auditLogs, ...logs],
  };
}

export interface QuickExitInput {
  fullNameAr: string;
  employeeCode: number;
  knownStartDate?: string;
  department?: string;
  jobTitle?: string;
  exitDate: string;
  exitReason: string;
  exitNote?: string;
}

export function createQuickExitRecord(
  db: PrintexDatabase,
  input: QuickExitInput
): PrintexDatabase {
  if (!input.fullNameAr?.trim()) {
    throw new Error('اسم العامل مطلوب في الخروج السريع.');
  }
  const codeCheck = inspectEmployeeCode(db, input.employeeCode);
  if (!codeCheck.isValidInteger) {
    throw new Error('الكود الوظيفي يجب أن يكون رقمًا صحيحًا موجبًا.');
  }
  if (codeCheck.activeConflictPeriod) {
    throw new Error(
      `الكود الوظيفي (${input.employeeCode}) يحمله عامل على رأس العمل حاليًا (${
        codeCheck.activeConflictPerson?.fullNameAr || 'غير معروف'
      }). لتسجيل خروجه ابحث عنه في تبويب «خروج عامل مسجل».`
    );
  }
  if (!input.exitDate?.trim()) {
    throw new Error('تاريخ الخروج مطلوب.');
  }
  if (input.knownStartDate?.trim() && input.exitDate < input.knownStartDate.trim()) {
    throw new Error(
      `تاريخ الخروج لا يمكن أن يسبق تاريخ التعيين (${input.knownStartDate}).`
    );
  }
  if (!input.exitReason?.trim()) {
    throw new Error('سبب الخروج مطلوب.');
  }

  const now = new Date().toISOString();
  const personId = generateId();
  const periodId = generateId();
  const startDateUnknown = !input.knownStartDate?.trim();
  const effectiveStartDate = startDateUnknown
    ? input.exitDate.trim()
    : input.knownStartDate!.trim();

  const quickPerson: PersonRecord = {
    id: personId,
    nationalityType: 'egyptian',
    fullNameAr: input.fullNameAr.trim(),
    fullNameEn: '',
    phone: '',
    address: '',
    station: '',
    previousJob: '',
    notes: 'سجل مصغر أُنشئ عبر الخروج السريع (التحق قبل بدء تشغيل النظام)',
    isBannedFromRehire: false,
    isQuickExitRecord: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  const quickPeriod: EmploymentPeriodRecord = {
    id: periodId,
    personId,
    employeeCode: input.employeeCode,
    department: (input.department || '').trim(),
    jobTitle: (input.jobTitle || '').trim(),
    actualStartDate: effectiveStartDate,
    startDateUnknown,
    endDate: input.exitDate.trim(),
    exitReason: input.exitReason.trim(),
    exitNote: (input.exitNote || '').trim(),
    isQuickExitRecord: true,
    status: 'منتهي',
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  const label = `${quickPerson.fullNameAr} (خروج سريع · كود ${input.employeeCode})`;
  const logs: AuditLogRecord[] = [
    {
      id: generateId(),
      entityType: 'period',
      entityId: periodId,
      entityLabel: label,
      fieldName: 'الكود الوظيفي',
      oldValue: '—',
      newValue: String(input.employeeCode),
      changedAt: now,
    },
    {
      id: generateId(),
      entityType: 'period',
      entityId: periodId,
      entityLabel: label,
      fieldName: 'تاريخ انتهاء الخدمة',
      oldValue: '—',
      newValue: input.exitDate.trim(),
      changedAt: now,
    },
    {
      id: generateId(),
      entityType: 'period',
      entityId: periodId,
      entityLabel: label,
      fieldName: 'سبب الخروج',
      oldValue: '—',
      newValue: input.exitReason.trim(),
      changedAt: now,
    },
  ];

  if (!startDateUnknown) {
    logs.push({
      id: generateId(),
      entityType: 'period',
      entityId: periodId,
      entityLabel: label,
      fieldName: 'تاريخ بدء العمل الفعلي',
      oldValue: '—',
      newValue: effectiveStartDate,
      changedAt: now,
    });
  }

  return {
    ...db,
    people: [...db.people, quickPerson],
    employmentPeriods: [...db.employmentPeriods, quickPeriod],
    auditLogs: [...db.auditLogs, ...logs],
  };
}

export function recordFormPrintAudit(
  db: PrintexDatabase,
  input: {
    formId: FormId;
    application: ApplicationRecord;
    person: PersonRecord;
  }
): PrintexDatabase {
  const meta = getFormPrintMeta(input.formId);
  const now = new Date().toISOString();
  const entry: AuditLogRecord = {
    id: generateId(),
    entityType: 'application',
    entityId: input.application.id,
    entityLabel: `${input.person.fullNameAr} (${AR.people.profile.appNumberPrefix} ${input.application.applicationNumber})`,
    fieldName: AR.forms.auditFieldName,
    oldValue: '',
    newValue: `${meta.auditFormName} — ${AR.people.profile.appNumberPrefix} ${input.application.applicationNumber}`,
    changedAt: now,
  };

  return {
    ...db,
    auditLogs: [...db.auditLogs, entry],
  };
}

export interface ReportFilterQuery {
  fromDate: string;
  toDate: string;
  religion: 'all' | string;
  gender: 'all' | string;
  category: 'all' | string;
  department: 'all' | string;
  station: 'all' | string;
  nationality: 'all' | 'egyptian' | 'foreign';
  returning: 'all' | 'returning' | 'new';
}

export interface NewHireReportRow {
  periodId: string;
  personId: string;
  employeeCode: number;
  fullNameAr: string;
  identityDisplay: string;
  actualStartDate: string;
  department: string;
  jobTitle: string;
  category: string;
  station: string;
  religion: string;
  gender: string;
  nationalityLabel: string;
  isReturning: boolean;
  hireKind: ApplicationKind;
  previousPeriodsCount: number;
}

export interface LeaverReportRow {
  periodId: string;
  personId: string;
  employeeCode: number;
  fullNameAr: string;
  identityDisplay: string;
  endDate: string;
  exitReason: string;
  exitNote: string;
  department: string;
  jobTitle: string;
  category: string;
  station: string;
  religion: string;
  gender: string;
}

export interface LeaversByReasonGroup {
  reason: string;
  count: number;
  percentage: number;
  rows: LeaverReportRow[];
}

export interface TurnoverSummary {
  initialHeadcount: number;
  baseDate: string;
  hasBaseDate: boolean;
  rangeStartsBeforeBaseDate: boolean;
  startCount: number;
  hiresInRange: number;
  leaversInRange: number;
  endCount: number;
  averageCount: number;
  turnoverRatePercent: number;
}

export interface MultiPeriodWorkerRow {
  personId: string;
  fullNameAr: string;
  identityDisplay: string;
  periodsCount: number;
  employeeCodes: number[];
  codesLabel: string;
  hasActivePeriod: boolean;
  latestStartDate: string;
  department: string;
  station: string;
  religion: string;
  gender: string;
}

export interface MissingSalaryRow {
  applicationId: string;
  applicationNumber: string;
  personId: string;
  fullNameAr: string;
  identityDisplay: string;
  status: ApplicationStatus;
  employeeCode?: number;
  department: string;
  jobTitle: string;
  category: string;
  approvalDate: string;
  actualStartDate: string;
}

export interface ReligionGroupRow {
  religion: string;
  count: number;
  percentage: number;
  hires: NewHireReportRow[];
}

export interface ComputedReportsBundle {
  newHires: NewHireReportRow[];
  returningHiresCount: number;
  leavers: LeaverReportRow[];
  leaversByReason: LeaversByReasonGroup[];
  turnover: TurnoverSummary;
  workedMoreThanOnce: MultiPeriodWorkerRow[];
  missingSalary: MissingSalaryRow[];
  hiresByReligion: ReligionGroupRow[];
}

function deriveGenderSimple(person: PersonRecord | undefined): string {
  if (!person) return '';
  if (person.nationalityType === 'egyptian') {
    const id = String(person.nationalId || '').trim();
    if (/^\d{14}$/.test(id)) {
      return Number(id.charAt(12)) % 2 === 1 ? 'ذكر' : 'أنثى';
    }
  }
  return person.gender || '';
}

function formatPersonIdentityText(person: PersonRecord | undefined): string {
  if (!person) return '—';
  if (person.isQuickExitRecord && !person.nationalId && !person.passportNumber) {
    return 'خروج سريع (دون رقم قومي)';
  }
  if (person.nationalityType === 'egyptian') {
    return person.nationalId || '—';
  }
  const pass = person.passportNumber || '—';
  return person.passportCountry ? `${pass} (${person.passportCountry})` : pass;
}

export function computeReportsData(
  db: PrintexDatabase,
  query: ReportFilterQuery
): ComputedReportsBundle {
  const fromDate = (query.fromDate || '').trim();
  const toDate = (query.toDate || '').trim();

  const peopleMap = new Map<string, PersonRecord>();
  for (const person of db.people) {
    peopleMap.set(person.id, person);
  }

  const appsMap = new Map<string, ApplicationRecord>();
  for (const app of db.applications) {
    appsMap.set(app.id, app);
  }

  // Group non-archived periods per person chronologically to know who returned & total period count
  const sortedPeriodsByPerson = new Map<string, EmploymentPeriodRecord[]>();
  for (const period of db.employmentPeriods) {
    if (period.archived) continue;
    const list = sortedPeriodsByPerson.get(period.personId) || [];
    list.push(period);
    sortedPeriodsByPerson.set(period.personId, list);
  }

  const periodIndexMap = new Map<string, number>();
  for (const [personId, list] of sortedPeriodsByPerson.entries()) {
    const sorted = [...list].sort((a, b) => {
      const dateCmp = (a.actualStartDate || '').localeCompare(
        b.actualStartDate || ''
      );
      if (dateCmp !== 0) return dateCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
    sortedPeriodsByPerson.set(personId, sorted);
    sorted.forEach((p, idx) => periodIndexMap.set(p.id, idx));
  }

  // Track non-archived apps per person to infer latest category if needed
  const appsByPerson = new Map<string, ApplicationRecord[]>();
  for (const app of db.applications) {
    if (app.archived) continue;
    const list = appsByPerson.get(app.personId) || [];
    list.push(app);
    appsByPerson.set(app.personId, list);
  }

  const matchesDemographicFilters = (input: {
    person?: PersonRecord;
    department?: string;
    station?: string;
    category?: string;
    isReturning: boolean;
  }): boolean => {
    const person = input.person;
    if (query.religion !== 'all') {
      if (religionBase(person?.religion) !== religionBase(query.religion)) return false;
    }
    if (query.gender !== 'all') {
      if (deriveGenderSimple(person) !== query.gender) return false;
    }
    if (query.category !== 'all') {
      if ((input.category || '') !== query.category) return false;
    }
    if (query.department !== 'all') {
      if ((input.department || '') !== query.department) return false;
    }
    if (query.station !== 'all') {
      if ((input.station || '') !== query.station) return false;
    }
    if (query.nationality !== 'all') {
      if ((person?.nationalityType || '') !== query.nationality) return false;
    }
    if (query.returning === 'returning' && !input.isReturning) return false;
    if (query.returning === 'new' && input.isReturning) return false;
    return true;
  };

  // Report أ: New hires within [fromDate, toDate]
  const newHires: NewHireReportRow[] = [];
  for (const period of db.employmentPeriods) {
    if (period.archived || period.isQuickExitRecord || period.startDateUnknown) {
      continue;
    }
    const startDate = (period.actualStartDate || '').trim();
    if (!startDate) continue;
    if (fromDate && startDate < fromDate) continue;
    if (toDate && startDate > toDate) continue;

    const person = peopleMap.get(period.personId);
    if (person?.archived) continue;
    const linkedApp = period.applicationId
      ? appsMap.get(period.applicationId)
      : undefined;

    const personPeriods = sortedPeriodsByPerson.get(period.personId) || [];
    const orderIdx = periodIndexMap.get(period.id) ?? 0;
    const archivedPriorEndedPeriods = db.employmentPeriods.filter(
      (p) =>
        p.archived &&
        isEndedOrArchivedPeriod(p) &&
        p.personId === period.personId &&
        p.id !== period.id &&
        ((p.actualStartDate || '') < (period.actualStartDate || '') ||
          ((p.actualStartDate || '') === (period.actualStartDate || '') &&
            (p.createdAt || '') < (period.createdAt || '')))
    );
    const nonArchivedPriorEndedPeriods = personPeriods
      .slice(0, orderIdx)
      .filter(isEndedOrArchivedPeriod);
    const allPriorEndedPeriods = [
      ...nonArchivedPriorEndedPeriods,
      ...archivedPriorEndedPeriods,
    ];
    const inferredPriorCount = orderIdx + archivedPriorEndedPeriods.length;

    let hireKind: ApplicationKind;
    if (linkedApp?.kind === 'new' || linkedApp?.kind === 'return') {
      hireKind = linkedApp.kind;
    } else if (linkedApp) {
      hireKind = resolveApplicationKind(db, linkedApp, person).kind;
    } else {
      const gapMonths = getEffectiveRehireGapMonths(db);
      const latestPriorEnd = getLatestValidEndDate(allPriorEndedPeriods);
      const cutoffDate = latestPriorEnd ? addMonthsISO(latestPriorEnd, gapMonths) : '';
      hireKind =
        cutoffDate && ISO_DATE_RE.test(startDate) && startDate <= cutoffDate
          ? 'return'
          : 'new';
    }

    const isReturning = hireKind === 'return';
    const previousPeriodsCount =
      linkedApp?.previousPeriodsCount !== undefined
        ? linkedApp.previousPeriodsCount
        : inferredPriorCount;

    const department = period.department || linkedApp?.department || '';
    const jobTitle = period.jobTitle || linkedApp?.jobTitle || '';
    const category = linkedApp?.category || '';
    const station = linkedApp?.stationAtApplication || person?.station || '';
    const gender = deriveGenderSimple(person);
    const religion = normalizeReligionForGender(person?.religion, gender);

    if (
      !matchesDemographicFilters({
        person,
        department,
        station,
        category,
        isReturning,
      })
    ) {
      continue;
    }

    newHires.push({
      periodId: period.id,
      personId: period.personId,
      employeeCode: period.employeeCode,
      fullNameAr: person?.fullNameAr || '—',
      identityDisplay: formatPersonIdentityText(person),
      actualStartDate: startDate,
      department,
      jobTitle,
      category,
      station,
      religion,
      gender,
      nationalityLabel:
        person?.nationalityType === 'foreign' ? 'أجنبي' : 'مصري',
      isReturning,
      hireKind,
      previousPeriodsCount,
    });
  }

  newHires.sort((a, b) => {
    const d = b.actualStartDate.localeCompare(a.actualStartDate);
    return d !== 0 ? d : b.employeeCode - a.employeeCode;
  });

  // Report ب: Leavers within [fromDate, toDate] grouped by reason
  const leavers: LeaverReportRow[] = [];
  for (const period of db.employmentPeriods) {
    if (period.archived || period.status !== 'منتهي') continue;
    const endDate = (period.endDate || '').trim();
    if (!endDate) continue;
    if (fromDate && endDate < fromDate) continue;
    if (toDate && endDate > toDate) continue;

    const person = peopleMap.get(period.personId);
    if (person?.archived) continue;
    const linkedApp = period.applicationId
      ? appsMap.get(period.applicationId)
      : undefined;

    const personPeriods = sortedPeriodsByPerson.get(period.personId) || [];
    const isReturning = personPeriods.length >= 2;
    const department = period.department || linkedApp?.department || '';
    const jobTitle = period.jobTitle || linkedApp?.jobTitle || '';
    const category = linkedApp?.category || '';
    const station = linkedApp?.stationAtApplication || person?.station || '';

    if (
      !matchesDemographicFilters({
        person,
        department,
        station,
        category,
        isReturning,
      })
    ) {
      continue;
    }

    leavers.push({
      periodId: period.id,
      personId: period.personId,
      employeeCode: period.employeeCode,
      fullNameAr: person?.fullNameAr || '—',
      identityDisplay: formatPersonIdentityText(person),
      endDate,
      exitReason: (period.exitReason || '').trim() || 'أخرى',
      exitNote: period.exitNote || '',
      department,
      jobTitle,
      category,
      station,
      religion: normalizeReligionForGender(person?.religion, deriveGenderSimple(person)),
      gender: deriveGenderSimple(person),
    });
  }

  leavers.sort((a, b) => b.endDate.localeCompare(a.endDate));

  const reasonBuckets = new Map<string, LeaverReportRow[]>();
  for (const row of leavers) {
    const bucket = reasonBuckets.get(row.exitReason) || [];
    bucket.push(row);
    reasonBuckets.set(row.exitReason, bucket);
  }
  const leaversByReason: LeaversByReasonGroup[] = Array.from(
    reasonBuckets.entries()
  )
    .map(([reason, rows]) => ({
      reason,
      count: rows.length,
      percentage:
        leavers.length > 0
          ? Number(((rows.length / leavers.length) * 100).toFixed(1))
          : 0,
      rows,
    }))
    .sort((a, b) => b.count - a.count);

  // Report ج: Cumulative Headcount + Monthly Turnover Rate
  // Headcount formula: (initialHeadcount at baseDate) + Hires - Leavers
  const initialHeadcount = Number.isFinite(db.settings.initialHeadcount)
    ? Math.max(0, Math.round(db.settings.initialHeadcount))
    : 0;
  const baseDate = (db.settings.headcountBaseDate || '').trim();
  const hasBaseDate = Boolean(baseDate);
  const rangeStartsBeforeBaseDate = Boolean(hasBaseDate && fromDate && fromDate < baseDate);

  const countHires = (minInclusive: string, maxCheck: (d: string) => boolean): number => {
    let total = 0;
    for (const p of db.employmentPeriods) {
      if (p.archived || p.isQuickExitRecord || p.startDateUnknown) continue;
      const d = (p.actualStartDate || '').trim();
      if (!d) continue;
      if (minInclusive && d < minInclusive) continue;
      if (!maxCheck(d)) continue;
      total += 1;
    }
    return total;
  };

  const countLeavers = (minInclusive: string, maxCheck: (d: string) => boolean): number => {
    let total = 0;
    for (const p of db.employmentPeriods) {
      if (p.archived || p.status !== 'منتهي') continue;
      const d = (p.endDate || '').trim();
      if (!d) continue;
      if (minInclusive && d < minInclusive) continue;
      if (!maxCheck(d)) continue;
      total += 1;
    }
    return total;
  };

  const hiresBeforeFrom = fromDate
    ? hasBaseDate && fromDate <= baseDate
      ? 0
      : countHires(baseDate, (d) => d < fromDate)
    : 0;
  const leaversBeforeFrom = fromDate
    ? hasBaseDate && fromDate <= baseDate
      ? 0
      : countLeavers(baseDate, (d) => d < fromDate)
    : 0;

  const startCount = Math.max(
    0,
    initialHeadcount + hiresBeforeFrom - leaversBeforeFrom
  );

  const effectiveRangeMin =
    hasBaseDate && (!fromDate || baseDate > fromDate) ? baseDate : fromDate;

  const hiresInRange = countHires(effectiveRangeMin, (d) =>
    toDate ? d <= toDate : true
  );
  const leaversInRange = countLeavers(effectiveRangeMin, (d) =>
    toDate ? d <= toDate : true
  );

  const endCount =
    hasBaseDate && toDate && toDate < baseDate
      ? initialHeadcount
      : Math.max(0, startCount + hiresInRange - leaversInRange);

  const averageCount = (startCount + endCount) / 2;
  const turnoverRatePercent =
    averageCount > 0
      ? Number(((leaversInRange / averageCount) * 100).toFixed(2))
      : 0;

  const turnover: TurnoverSummary = {
    initialHeadcount,
    baseDate,
    hasBaseDate,
    rangeStartsBeforeBaseDate,
    startCount,
    hiresInRange,
    leaversInRange,
    endCount,
    averageCount,
    turnoverRatePercent,
  };

  // Report د: Worked more than once (non-archived persons with >= 2 periods)
  const workedMoreThanOnce: MultiPeriodWorkerRow[] = [];
  for (const [personId, periods] of sortedPeriodsByPerson.entries()) {
    if (periods.length < 2) continue;
    const person = peopleMap.get(personId);
    if (!person || person.archived) continue;

    const latestPeriod = periods[periods.length - 1];
    const linkedApp = latestPeriod.applicationId
      ? appsMap.get(latestPeriod.applicationId)
      : undefined;
    const personApps = appsByPerson.get(personId) || [];
    const latestApp =
      linkedApp ||
      [...personApps].sort((a, b) =>
        (b.registrationDate || '').localeCompare(a.registrationDate || '')
      )[0];

    const department = latestPeriod.department || latestApp?.department || '';
    const station = latestApp?.stationAtApplication || person.station || '';
    const category = latestApp?.category || '';

    if (
      query.returning !== 'new' &&
      !matchesDemographicFilters({
        person,
        department,
        station,
        category,
        isReturning: true,
      })
    ) {
      continue;
    }
    if (query.returning === 'new') continue;

    const codes = periods.map((p) => p.employeeCode);
    workedMoreThanOnce.push({
      personId,
      fullNameAr: person.fullNameAr,
      identityDisplay: formatPersonIdentityText(person),
      periodsCount: periods.length,
      employeeCodes: codes,
      codesLabel: codes.join(' ، '),
      hasActivePeriod: periods.some((p) => p.status === 'نشط'),
      latestStartDate: latestPeriod.actualStartDate || '',
      department,
      station,
      religion: normalizeReligionForGender(person.religion, deriveGenderSimple(person)),
      gender: deriveGenderSimple(person),
    });
  }

  workedMoreThanOnce.sort((a, b) => b.periodsCount - a.periodsCount);

  // Report هـ: Approved or started hires missing salary (end-of-month payroll saver)
  const missingSalary: MissingSalaryRow[] = [];
  for (const app of db.applications) {
    if (app.archived) continue;
    if (app.status !== 'معتمد' && app.status !== 'باشر') continue;

    const person = peopleMap.get(app.personId);
    if (!person || person.archived) continue;

    const linkedPeriod = app.employmentPeriodId
      ? db.employmentPeriods.find((p) => p.id === app.employmentPeriodId && !p.archived)
      : undefined;

    const salary = app.monthlySalary ?? linkedPeriod?.monthlySalary;
    if (salary !== undefined && salary !== null && Number.isFinite(salary) && salary > 0) {
      continue;
    }

    const effectiveDate = (
      linkedPeriod?.actualStartDate ||
      app.approvalDate ||
      app.registrationDate ||
      ''
    ).trim();
    if (fromDate && effectiveDate && effectiveDate < fromDate) continue;
    if (toDate && effectiveDate && effectiveDate > toDate) continue;

    const personPeriods = sortedPeriodsByPerson.get(app.personId) || [];
    const isReturning = personPeriods.length >= 2;
    const department = linkedPeriod?.department || app.department || '';
    const jobTitle = linkedPeriod?.jobTitle || app.jobTitle || '';
    const category = app.category || '';
    const station = app.stationAtApplication || person.station || '';

    if (
      !matchesDemographicFilters({
        person,
        department,
        station,
        category,
        isReturning,
      })
    ) {
      continue;
    }

    missingSalary.push({
      applicationId: app.id,
      applicationNumber: app.applicationNumber,
      personId: person.id,
      fullNameAr: person.fullNameAr,
      identityDisplay: formatPersonIdentityText(person),
      status: app.status,
      employeeCode: linkedPeriod?.employeeCode,
      department,
      jobTitle,
      category,
      approvalDate: app.approvalDate || '',
      actualStartDate: linkedPeriod?.actualStartDate || '',
    });
  }

  missingSalary.sort((a, b) =>
    (b.actualStartDate || b.approvalDate).localeCompare(
      a.actualStartDate || a.approvalDate
    )
  );

  // Report و: Period hires grouped by religion (normalized base)
  const religionBuckets = new Map<string, NewHireReportRow[]>();
  for (const hire of newHires) {
    const key = religionBase(hire.religion) || 'غير محدد';
    const list = religionBuckets.get(key) || [];
    list.push(hire);
    religionBuckets.set(key, list);
  }
  const hiresByReligion: ReligionGroupRow[] = Array.from(religionBuckets.entries())
    .map(([religion, hires]) => ({
      religion,
      count: hires.length,
      percentage:
        newHires.length > 0
          ? Number(((hires.length / newHires.length) * 100).toFixed(1))
          : 0,
      hires,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    newHires,
    returningHiresCount: newHires.filter((h) => h.isReturning).length,
    leavers,
    leaversByReason,
    turnover,
    workedMoreThanOnce,
    missingSalary,
    hiresByReligion,
  };
}

export function updateLetterheadContact(
  db: PrintexDatabase,
  input: {
    email: string;
    phoneLine: string;
  }
): PrintexDatabase {
  const currentLetterhead = {
    ...DEFAULT_LETTERHEAD,
    ...(db.settings.letterhead || {}),
  };

  const nextEmail = String(input.email ?? '').trim().slice(0, 120);
  const nextPhone = String(input.phoneLine ?? '').trim().slice(0, 60);
  const now = new Date().toISOString();
  const logs: AuditLogRecord[] = [];

  const emailLog = buildAuditEntry(
    'application',
    'settings-letterhead',
    AR.settings.letterheadAuditLabel,
    AR.settings.letterheadAuditEmailField,
    currentLetterhead.email,
    nextEmail,
    now
  );
  if (emailLog) logs.push(emailLog);

  const phoneLog = buildAuditEntry(
    'application',
    'settings-letterhead',
    AR.settings.letterheadAuditLabel,
    AR.settings.letterheadAuditPhoneField,
    currentLetterhead.phoneLine,
    nextPhone,
    now
  );
  if (phoneLog) logs.push(phoneLog);

  return {
    ...db,
    auditLogs: [...db.auditLogs, ...logs],
    settings: {
      ...db.settings,
      letterhead: {
        ...currentLetterhead,
        email: nextEmail,
        phoneLine: nextPhone,
      },
    },
  };
}

const MISSING_FIELD_LABELS: Record<MissingFieldKey, string> = {
  identity: 'الرقم القومي / الجواز',
  phone: 'رقم الهاتف',
  address: 'العنوان',
  station: 'المحطة',
  gender: 'النوع',
  religion: 'الديانة',
  startDate: 'تاريخ بدء العمل',
  department: 'القسم',
  jobTitle: 'الوظيفة',
};

function selectTargetPeriodForPerson(
  db: PrintexDatabase,
  personId: string
): EmploymentPeriodRecord | undefined {
  const periods = db.employmentPeriods.filter(
    (p) => !p.archived && p.personId === personId
  );
  if (periods.length === 0) return undefined;
  const active = periods.find((p) => p.status === 'نشط');
  if (active) return active;
  return [...periods].sort((a, b) =>
    (b.actualStartDate || b.createdAt || '').localeCompare(
      a.actualStartDate || a.createdAt || ''
    )
  )[0];
}

export function getPersonMissingFields(
  db: PrintexDatabase,
  person: PersonRecord
): PersonMissingInfo {
  const missingKeys: MissingFieldKey[] = [];

  if (person.nationalityType === 'foreign') {
    if (!person.passportNumber?.trim() || !person.passportCountry?.trim()) {
      missingKeys.push('identity');
    }
  } else if (!person.nationalId?.trim()) {
    missingKeys.push('identity');
  }

  if (!person.address?.trim()) missingKeys.push('address');
  if (!resolvePersonGender(person)) missingKeys.push('gender');
  if (!person.religion) missingKeys.push('religion');

  const targetPeriod = selectTargetPeriodForPerson(db, person.id);
  if (targetPeriod) {
    if (targetPeriod.startDateUnknown || !targetPeriod.actualStartDate?.trim()) {
      missingKeys.push('startDate');
    }
    if (!targetPeriod.department?.trim()) missingKeys.push('department');
    if (!targetPeriod.jobTitle?.trim()) missingKeys.push('jobTitle');
  }

  return {
    isMissing: missingKeys.length > 0,
    missingKeys,
    missingLabels: missingKeys.map((k) => MISSING_FIELD_LABELS[k]),
    targetPeriodId: targetPeriod?.id,
  };
}

export interface QuickCompleteInput {
  personId: string;
  nationalId?: string;
  passportNumber?: string;
  passportCountry?: string;
  phone?: string;
  address?: string;
  station?: string;
  gender?: GenderType;
  religion?: ReligionType;
  targetPeriodId?: string;
  actualStartDate?: string;
  department?: string;
  jobTitle?: string;
}

export function applyQuickCompletePerson(
  db: PrintexDatabase,
  input: QuickCompleteInput
): PrintexDatabase {
  const person = db.people.find((p) => p.id === input.personId);
  if (!person) {
    throw new Error('لم يتم العثور على ملف الشخص المطلوب.');
  }

  const now = new Date().toISOString();
  const logs: AuditLogRecord[] = [];
  const label = person.fullNameAr;

  const track = (
    entityType: AuditLogRecord['entityType'],
    entityId: string,
    fieldName: string,
    oldVal: string | undefined,
    newVal: string | undefined
  ) => {
    const entry = buildAuditEntry(
      entityType,
      entityId,
      label,
      fieldName,
      oldVal,
      newVal,
      now
    );
    if (entry) logs.push(entry);
  };

  let nextNationalId = person.nationalId;
  let nextBirthDate = person.birthDate;
  let nextPassportNumber = person.passportNumber;
  let nextPassportCountry = person.passportCountry;
  let nextGender = person.gender;

  if (person.nationalityType === 'egyptian' && input.nationalId !== undefined) {
    const cleanId = input.nationalId.trim();
    if (cleanId) {
      const parsed = parseEgyptianNationalId(cleanId);
      if (!parsed.valid) {
        throw new Error(parsed.error);
      }
      const dup = db.people.find(
        (p) =>
          p.id !== person.id &&
          !p.isQuickExitRecord &&
          p.nationalityType === 'egyptian' &&
          (p.nationalId || '').trim() === cleanId
      );
      if (dup) {
        throw new Error(`الرقم القومي (${cleanId}) مسجل بالفعل باسم: ${dup.fullNameAr}.`);
      }
      track('person', person.id, 'الرقم القومي', person.nationalId, cleanId);
      nextNationalId = cleanId;
      nextBirthDate = parsed.data.birthDate;
      nextGender = parsed.data.gender;
    }
  } else if (person.nationalityType === 'foreign') {
    const nextPass =
      input.passportNumber !== undefined
        ? input.passportNumber.trim()
        : person.passportNumber || '';
    const nextCountry =
      input.passportCountry !== undefined
        ? input.passportCountry.trim()
        : person.passportCountry || '';
    if (input.passportNumber !== undefined || input.passportCountry !== undefined) {
      if (nextPass || nextCountry) {
        const passErr = validatePassport(nextPass, nextCountry);
        if (passErr.passportNumber) throw new Error(passErr.passportNumber);
        if (passErr.passportCountry) throw new Error(passErr.passportCountry);
        track(
          'person',
          person.id,
          'الجواز',
          `${person.passportNumber || ''} (${person.passportCountry || ''})`,
          `${nextPass} (${nextCountry})`
        );
        nextPassportNumber = nextPass;
        nextPassportCountry = nextCountry;
      }
    }
  }

  if (person.nationalityType !== 'egyptian' && input.gender) {
    nextGender = input.gender;
  } else if (
    person.nationalityType === 'egyptian' &&
    !nextNationalId &&
    input.gender
  ) {
    nextGender = input.gender;
  }

  let nextPhone = person.phone;
  if (input.phone !== undefined && input.phone.trim()) {
    const phoneErr = validatePhone(input.phone);
    if (phoneErr) throw new Error(phoneErr);
    nextPhone = input.phone.trim();
  }

  const nextAddress =
    input.address !== undefined && input.address.trim()
      ? input.address.trim()
      : person.address;
  const nextStation =
    input.station !== undefined && input.station.trim()
      ? input.station.trim()
      : person.station;
  const effectiveGender =
    person.nationalityType === 'egyptian'
      ? deriveGenderFromEgyptianId(nextNationalId) || nextGender
      : nextGender;

  const rawNextReligion = input.religion || person.religion;
  const nextReligion = (
    normalizeReligionForGender(rawNextReligion, effectiveGender) || undefined
  ) as ReligionType | undefined;

  const nextMilitary: MilitaryStatusType | undefined = isMilitaryRequired({
    nationalityType: person.nationalityType,
    nationalId: nextNationalId,
    gender: effectiveGender,
  })
    ? person.militaryStatus === 'غير مطلوب'
      ? undefined
      : person.militaryStatus
    : 'غير مطلوب';

  track('person', person.id, 'الهاتف', person.phone, nextPhone);
  track('person', person.id, 'العنوان', person.address, nextAddress);
  track('person', person.id, 'المحطة', person.station, nextStation);
  track('person', person.id, 'النوع', person.gender, effectiveGender);
  track('person', person.id, 'الديانة', person.religion, nextReligion);

  const nextPeople = db.people.map((p) =>
    p.id === person.id
      ? {
          ...p,
          nationalId: nextNationalId,
          birthDate: nextBirthDate,
          passportNumber: nextPassportNumber,
          passportCountry: nextPassportCountry,
          gender: effectiveGender,
          militaryStatus: nextMilitary,
          phone: nextPhone,
          address: nextAddress,
          station: nextStation,
          religion: nextReligion,
          updatedAt: now,
        }
      : p
  );

  let nextPeriods = db.employmentPeriods;
  const periodId = input.targetPeriodId || selectTargetPeriodForPerson(db, person.id)?.id;
  if (periodId) {
    const targetPeriod = db.employmentPeriods.find((p) => p.id === periodId);
    if (targetPeriod) {
      let nextStart = targetPeriod.actualStartDate;
      let nextStartUnknown = Boolean(targetPeriod.startDateUnknown);
      if (input.actualStartDate !== undefined && input.actualStartDate.trim()) {
        const cleanDate = input.actualStartDate.trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
          throw new Error('صيغة تاريخ بدء العمل غير صالحة.');
        }
        if (targetPeriod.endDate && cleanDate > targetPeriod.endDate) {
          throw new Error(
            `تاريخ بدء العمل لا يمكن أن يسبق/يتجاوز تاريخ الانتهاء (${targetPeriod.endDate}).`
          );
        }
        track(
          'period',
          targetPeriod.id,
          'تاريخ بدء العمل الفعلي',
          targetPeriod.startDateUnknown ? 'غير محدد' : targetPeriod.actualStartDate,
          cleanDate
        );
        nextStart = cleanDate;
        nextStartUnknown = false;
      }

      const nextDept =
        input.department !== undefined && input.department.trim()
          ? input.department.trim()
          : targetPeriod.department;
      const nextJob =
        input.jobTitle !== undefined && input.jobTitle.trim()
          ? input.jobTitle.trim()
          : targetPeriod.jobTitle;

      track('period', targetPeriod.id, 'القسم', targetPeriod.department, nextDept);
      track('period', targetPeriod.id, 'الوظيفة', targetPeriod.jobTitle, nextJob);

      nextPeriods = db.employmentPeriods.map((p) =>
        p.id === targetPeriod.id
          ? {
              ...p,
              actualStartDate: nextStart,
              startDateUnknown: nextStartUnknown,
              department: nextDept,
              jobTitle: nextJob,
              updatedAt: now,
            }
          : p
      );
    }
  }

  return {
    ...db,
    people: nextPeople,
    employmentPeriods: nextPeriods,
    auditLogs: [...db.auditLogs, ...logs],
  };
}

export function computeMissingFilesReport(
  db: PrintexDatabase,
  query: ReportFilterQuery
): MissingFilesReportRow[] {
  const rows: MissingFilesReportRow[] = [];

  for (const person of db.people) {
    if (person.archived) continue;

    const personPeriods = db.employmentPeriods.filter(
      (p) => !p.archived && p.personId === person.id
    );
    const activePeriod = personPeriods.find((p) => p.status === 'نشط');
    const latestPeriod =
      activePeriod ||
      [...personPeriods].sort((a, b) =>
        (b.actualStartDate || b.createdAt || '').localeCompare(
          a.actualStartDate || a.createdAt || ''
        )
      )[0];

    const personApps = db.applications.filter(
      (a) => !a.archived && a.personId === person.id
    );
    const latestApp = [...personApps].sort((a, b) =>
      (b.registrationDate || '').localeCompare(a.registrationDate || '')
    )[0];

    const department = latestPeriod?.department || latestApp?.department || '';
    const jobTitle = latestPeriod?.jobTitle || latestApp?.jobTitle || '';
    const station = person.station || latestApp?.stationAtApplication || '';
    const category = latestApp?.category || '';
    const gender = deriveGenderSimple(person);
    const isReturning = personPeriods.length >= 2;

    if (
      query.religion !== 'all' &&
      religionBase(person.religion) !== religionBase(query.religion)
    ) {
      continue;
    }
    if (query.gender !== 'all' && gender !== query.gender) continue;
    if (query.category !== 'all' && category !== query.category) continue;
    if (query.department !== 'all' && department !== query.department) continue;
    if (query.station !== 'all' && station !== query.station) continue;
    if (query.nationality !== 'all' && person.nationalityType !== query.nationality) {
      continue;
    }
    if (query.returning === 'returning' && !isReturning) continue;
    if (query.returning === 'new' && isReturning) continue;

    const missing = getPersonMissingFields(db, person);
    if (!missing.isMissing) continue;

    rows.push({
      personId: person.id,
      employeeCode: latestPeriod?.employeeCode,
      fullNameAr: person.fullNameAr,
      identityDisplay: formatPersonIdentityText(person),
      department,
      jobTitle,
      missingCount: missing.missingLabels.length,
      missingLabels: missing.missingLabels,
      missingSummary: missing.missingLabels.join('، '),
      hasActivePeriod: Boolean(activePeriod),
    });
  }

  return rows.sort((a, b) => {
    if (b.missingCount !== a.missingCount) return b.missingCount - a.missingCount;
    return (a.employeeCode ?? 999999) - (b.employeeCode ?? 999999);
  });
}

function enumerateMonthKeysBetween(fromDate: string, toDate: string): string[] {
  const fromMatch = /^(\d{4})-(\d{2})/.exec((fromDate || '').trim());
  const toMatch = /^(\d{4})-(\d{2})/.exec((toDate || '').trim());
  if (!fromMatch || !toMatch) return [];

  let y = Number(fromMatch[1]);
  let m = Number(fromMatch[2]);
  const endY = Number(toMatch[1]);
  const endM = Number(toMatch[2]);

  if (y > endY || (y === endY && m > endM)) return [];

  const keys: string[] = [];
  let guard = 0;
  while ((y < endY || (y === endY && m <= endM)) && guard < 600) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return keys;
}

function getBucketGranularity(monthCount: number): ChartGranularity {
  if (monthCount <= 24) return 'month';
  const approxQuarters = Math.ceil(monthCount / 3);
  if (approxQuarters <= 24) return 'quarter';
  return 'year';
}

function monthKeyToQuarterKey(ym: string): string {
  const [y, mStr] = ym.split('-');
  const q = Math.floor((Number(mStr) - 1) / 3) + 1;
  return `${y}-Q${q}`;
}

function formatBucketLabel(key: string, granularity: ChartGranularity): string {
  if (granularity === 'month') {
    const [y, m] = key.split('-');
    return `${m}/${y.slice(2)}`;
  }
  if (granularity === 'quarter') {
    const [y, q] = key.split('-');
    return `${q} ${y.slice(2)}`;
  }
  return key;
}

function getBucketDateBounds(
  key: string,
  granularity: ChartGranularity,
  overallFrom: string,
  overallTo: string
): { start: string; end: string } {
  let start = '';
  let end = '';
  if (granularity === 'month') {
    const [yStr, mStr] = key.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const lastDay = new Date(y, m, 0).getDate();
    start = `${yStr}-${mStr}-01`;
    end = `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`;
  } else if (granularity === 'quarter') {
    const [yStr, qStr] = key.split('-Q');
    const y = Number(yStr);
    const q = Number(qStr);
    const startM = (q - 1) * 3 + 1;
    const endM = q * 3;
    const lastDay = new Date(y, endM, 0).getDate();
    start = `${yStr}-${String(startM).padStart(2, '0')}-01`;
    end = `${yStr}-${String(endM).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  } else {
    start = `${key}-01-01`;
    end = `${key}-12-31`;
  }

  return {
    start: overallFrom && overallFrom > start ? overallFrom : start,
    end: overallTo && overallTo < end ? overallTo : end,
  };
}

export function computeReportChartsData(
  db: PrintexDatabase,
  query: ReportFilterQuery,
  reports: ComputedReportsBundle
): {
  newHiresChart?: ReportPrintChartPayload;
  leaversChart?: ReportPrintChartPayload;
  turnoverChart?: ReportPrintChartPayload;
} {
  const fromDate = (query.fromDate || '').trim();
  const toDate = (query.toDate || '').trim();

  // Month buckets from range, or fallback to data bounds if custom dates omitted
  let monthKeys = enumerateMonthKeysBetween(fromDate, toDate);
  if (monthKeys.length === 0 && reports.newHires.length > 0) {
    const sortedDates = reports.newHires
      .map((r) => r.actualStartDate)
      .filter(Boolean)
      .sort();
    if (sortedDates.length > 0) {
      monthKeys = enumerateMonthKeysBetween(
        sortedDates[0],
        sortedDates[sortedDates.length - 1]
      );
    }
  }

  const granularity = getBucketGranularity(Math.max(1, monthKeys.length));
  const bucketKeysSet = new Set<string>();
  for (const ym of monthKeys) {
    if (granularity === 'month') bucketKeysSet.add(ym);
    else if (granularity === 'quarter') bucketKeysSet.add(monthKeyToQuarterKey(ym));
    else bucketKeysSet.add(ym.slice(0, 4));
  }
  const bucketKeys = Array.from(bucketKeysSet).slice(0, 24);
  const granularityNote =
    granularity === 'quarter'
      ? AR.reports.charts.granularityQuarter
      : granularity === 'year'
        ? AR.reports.charts.granularityYear
        : AR.reports.charts.granularityMonth;

  // Report أ: Show ONLY when range spans >= 2 months
  let newHiresChart: ReportPrintChartPayload | undefined;
  if (monthKeys.length >= 2 && reports.newHires.length > 0) {
    const countsByBucket = new Map<string, number>();
    for (const k of bucketKeys) countsByBucket.set(k, 0);
    for (const hire of reports.newHires) {
      const ym = hire.actualStartDate.slice(0, 7);
      const bk =
        granularity === 'month'
          ? ym
          : granularity === 'quarter'
            ? monthKeyToQuarterKey(ym)
            : ym.slice(0, 4);
      if (countsByBucket.has(bk)) {
        countsByBucket.set(bk, (countsByBucket.get(bk) || 0) + 1);
      }
    }
    const points: ChartBarPoint[] = bucketKeys.map((k) => ({
      key: k,
      label: formatBucketLabel(k, granularity),
      value: countsByBucket.get(k) || 0,
      colorTone: 'navy',
    }));
    newHiresChart = {
      kind: 'vertical-bars',
      title: AR.reports.charts.newHiresTitle,
      granularityNote,
      points,
    };
  }

  // Report ب: Horizontal bars per exit reason
  let leaversChart: ReportPrintChartPayload | undefined;
  if (reports.leaversByReason.length > 0) {
    leaversChart = {
      kind: 'horizontal-bars',
      title: AR.reports.charts.leaversTitle,
      points: reports.leaversByReason.slice(0, 24).map((g) => ({
        key: g.reason,
        label: g.reason,
        value: g.count,
        subLabel: `${g.percentage}%`,
        colorTone: 'red',
      })),
    };
  }

  // Report ج: Monthly turnover bars (or quarter/year rollup when > 24 months) + 3% threshold
  let turnoverChart: ReportPrintChartPayload | undefined;
  if (bucketKeys.length > 0) {
    const points: ChartBarPoint[] = bucketKeys.map((bk) => {
      const bounds = getBucketDateBounds(bk, granularity, fromDate, toDate);
      const bucketSummary = computeReportsData(db, {
        ...query,
        fromDate: bounds.start,
        toDate: bounds.end,
      }).turnover;
      const rate = bucketSummary.turnoverRatePercent;
      const colorTone: ChartBarPoint['colorTone'] =
        rate < 1.5 ? 'green' : rate <= 3 ? 'amber' : 'red';
      return {
        key: bk,
        label: formatBucketLabel(bk, granularity),
        value: rate,
        secondaryValue: bucketSummary.leaversInRange,
        colorTone,
      };
    });
    turnoverChart = {
      kind: 'turnover-bars',
      title: AR.reports.charts.turnoverTitle,
      granularityNote,
      thresholdPercent: 3,
      thresholdLabel: AR.reports.charts.thresholdLabel,
      points,
    };
  }

  return {
    newHiresChart,
    leaversChart,
    turnoverChart,
  };
}

// ============================================================
// Stage 1.8.1 — Safe Individual Deletion & Trash Bin Operations
// ============================================================

export function formatTrashedCodeDisplay(
  code: number | string | null | undefined
): string {
  if (code === undefined || code === null || code === '') return '—';
  const clean = String(code).replace(/^#+/, '').trim();
  return clean ? `#${clean}` : '—';
}

export function hasActiveEmployeeCode(
  db: PrintexDatabase,
  code: number
): boolean {
  if (!Number.isInteger(code) || code <= 0) return false;
  return db.employmentPeriods.some(
    (p) => !p.archived && p.status === 'نشط' && p.employeeCode === code
  );
}

export function getHighestActiveCode(db: PrintexDatabase): number {
  let maxCode = 0;
  for (const period of db.employmentPeriods) {
    if (
      !period.archived &&
      period.status === 'نشط' &&
      Number.isInteger(period.employeeCode) &&
      period.employeeCode > maxCode
    ) {
      maxCode = period.employeeCode;
    }
  }
  return maxCode;
}

export function listTrashItems(db: PrintexDatabase): TrashedItem[] {
  const list = Array.isArray(db.trash) ? db.trash : [];
  return [...list].sort((a, b) =>
    (b.deletedAt || '').localeCompare(a.deletedAt || '')
  );
}

export function findTrashedItemsByEmployeeCode(
  db: PrintexDatabase,
  code: number
): TrashedItem[] {
  if (!Number.isInteger(code) || code <= 0) return [];
  const list = Array.isArray(db.trash) ? db.trash : [];
  return list.filter((item) => {
    const periods = item.payload?.employmentPeriods || [];
    if (periods.some((p) => p.employeeCode === code)) return true;
    return item.payload?.primaryEmployeeCode === code;
  });
}

export function hasTrashedCode(db: PrintexDatabase, code: number): boolean {
  return findTrashedItemsByEmployeeCode(db, code).length > 0;
}

export function getTrashedEntityIdSet(db: PrintexDatabase): Set<string> {
  const set = new Set<string>();
  const list = Array.isArray(db.trash) ? db.trash : [];
  for (const item of list) {
    if (item.sourceId) set.add(item.sourceId);
    if (item.payload?.person?.id) set.add(item.payload.person.id);
    for (const app of item.payload?.applications || []) {
      if (app.id) set.add(app.id);
    }
    for (const period of item.payload?.employmentPeriods || []) {
      if (period.id) set.add(period.id);
    }
  }
  return set;
}

function computeNextHighestPayrollCodeAfterFree(
  currentHighestPayrollCode: number,
  freedActiveCodes: number[],
  remainingDb: PrintexDatabase
): number {
  const currentHighest = Number.isFinite(currentHighestPayrollCode)
    ? currentHighestPayrollCode
    : 0;
  if (freedActiveCodes.length === 0) {
    return currentHighest;
  }
  const remainingMaxActive = getHighestActiveCode(remainingDb);
  const maxFreed = Math.max(...freedActiveCodes);
  if (maxFreed >= currentHighest && maxFreed > remainingMaxActive) {
    return remainingMaxActive;
  }
  return currentHighest;
}

function extractUniqueAttachmentPaths(
  applications: ApplicationRecord[]
): string[] {
  const seen = new Set<string>();
  const paths: string[] = [];
  for (const app of applications) {
    for (const att of app.attachments || []) {
      const clean = (att.relativePath || '').replace(/\\/g, '/').trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        paths.push(clean);
      }
    }
  }
  return paths;
}

function pickPrimaryPeriodCode(
  periods: EmploymentPeriodRecord[]
): number | null {
  if (periods.length === 0) return null;
  const active = periods.find((p) => !p.archived && p.status === 'نشط');
  if (active && Number.isInteger(active.employeeCode)) {
    return active.employeeCode;
  }
  const sorted = [...periods].sort((a, b) =>
    (b.actualStartDate || b.createdAt || '').localeCompare(
      a.actualStartDate || a.createdAt || ''
    )
  );
  const code = sorted[0]?.employeeCode;
  return Number.isInteger(code) ? code : null;
}

export interface SoftDeletePersonInput {
  personId: string;
  reason?: string;
  deletedByUserId?: string;
  isReadOnly?: boolean;
}

export function softDeletePerson(
  db: PrintexDatabase,
  input: SoftDeletePersonInput
): { nextDb: PrintexDatabase; trashedItem: TrashedItem } {
  if (input.isReadOnly) {
    throw new Error('الحذف معطّل في وضع القراءة فقط (نسخة للاطلاع).');
  }

  const person = db.people.find((p) => p.id === input.personId);
  if (!person) {
    throw new Error('لم يتم العثور على الشخص المطلوب حذفه.');
  }

  const personApps = db.applications.filter((a) => a.personId === person.id);
  const personPeriods = db.employmentPeriods.filter(
    (p) => p.personId === person.id
  );
  const attachmentsRelativePaths = extractUniqueAttachmentPaths(personApps);

  const freedActiveCodes = personPeriods
    .filter((p) => !p.archived && p.status === 'نشط' && Number.isInteger(p.employeeCode))
    .map((p) => p.employeeCode);
  const primaryCode = pickPrimaryPeriodCode(personPeriods);
  const identityText = formatPersonIdentityText(person);
  const snapshotParts = [person.fullNameAr, identityText];
  if (primaryCode !== null) {
    snapshotParts.push(`كود ${primaryCode}`);
  }
  snapshotParts.push(
    `(${personApps.length} طلب · ${personPeriods.length} فترة · ${attachmentsRelativePaths.length} مرفق)`
  );
  const snapshot = snapshotParts.filter(Boolean).join(' — ');

  const now = new Date().toISOString();
  const trashedItem: TrashedItem = {
    id: generateId(),
    kind: 'person',
    sourceId: person.id,
    snapshot,
    deletedAt: now,
    deletedByUserId: input.deletedByUserId?.trim() || 'المستخدم المحلي',
    attachmentsRelativePaths,
    reason: input.reason?.trim() || undefined,
    payload: {
      person,
      applications: personApps,
      employmentPeriods: personPeriods,
      primaryEmployeeCode: primaryCode,
      primaryIdentity: identityText,
      primaryLabel: person.fullNameAr,
    },
  };

  const remainingDbBase: PrintexDatabase = {
    ...db,
    lastModified: now,
    people: db.people.filter((p) => p.id !== person.id),
    applications: db.applications.filter((a) => a.personId !== person.id),
    employmentPeriods: db.employmentPeriods.filter(
      (p) => p.personId !== person.id
    ),
  };

  const nextHighestCode = computeNextHighestPayrollCodeAfterFree(
    db.settings.highestPayrollCode ?? 0,
    freedActiveCodes,
    remainingDbBase
  );

  const auditEntry: AuditLogRecord = {
    id: generateId(),
    entityType: 'person',
    entityId: person.id,
    entityLabel: person.fullNameAr,
    fieldName: 'حذف شخص',
    oldValue: `${primaryCode !== null ? `كود ${primaryCode} · ` : ''}${personApps.length} طلب · ${personPeriods.length} فترة`,
    newValue: 'نُقل إلى سلة المحذوفات',
    changedAt: now,
  };

  const existingTrash = Array.isArray(db.trash) ? db.trash : [];
  const nextDb: PrintexDatabase = {
    ...remainingDbBase,
    trash: [trashedItem, ...existingTrash],
    auditLogs: [...db.auditLogs, auditEntry],
    settings: {
      ...db.settings,
      highestPayrollCode: nextHighestCode,
    },
  };

  return { nextDb, trashedItem };
}

export interface SoftDeleteApplicationInput {
  applicationId: string;
  reason?: string;
  deletedByUserId?: string;
  isReadOnly?: boolean;
}

export function softDeleteApplication(
  db: PrintexDatabase,
  input: SoftDeleteApplicationInput
): { nextDb: PrintexDatabase; trashedItem: TrashedItem } {
  if (input.isReadOnly) {
    throw new Error('الحذف معطّل في وضع القراءة فقط (نسخة للاطلاع).');
  }

  const app = db.applications.find((a) => a.id === input.applicationId);
  if (!app) {
    throw new Error('لم يتم العثور على طلب التوظيف المطلوب حذفه.');
  }

  const person = db.people.find((p) => p.id === app.personId);
  const linkedPeriods = db.employmentPeriods.filter(
    (p) =>
      p.applicationId === app.id ||
      (app.employmentPeriodId ? p.id === app.employmentPeriodId : false)
  );
  const linkedPeriodIdSet = new Set(linkedPeriods.map((p) => p.id));
  const attachmentsRelativePaths = extractUniqueAttachmentPaths([app]);

  const freedActiveCodes = linkedPeriods
    .filter((p) => !p.archived && p.status === 'نشط' && Number.isInteger(p.employeeCode))
    .map((p) => p.employeeCode);
  const primaryCode = pickPrimaryPeriodCode(linkedPeriods);
  const primaryLabel = `${person?.fullNameAr || 'متقدم'} (طلب ${app.applicationNumber})`;
  const snapshotParts = [
    `طلب ${app.applicationNumber}`,
    person?.fullNameAr || '—',
  ];
  if (primaryCode !== null) {
    snapshotParts.push(`كود ${primaryCode}`);
  }
  snapshotParts.push(`(${attachmentsRelativePaths.length} مرفق)`);
  const snapshot = snapshotParts.join(' — ');

  const now = new Date().toISOString();
  const trashedItem: TrashedItem = {
    id: generateId(),
    kind: 'application',
    sourceId: app.id,
    snapshot,
    deletedAt: now,
    deletedByUserId: input.deletedByUserId?.trim() || 'المستخدم المحلي',
    attachmentsRelativePaths,
    reason: input.reason?.trim() || undefined,
    payload: {
      applications: [app],
      employmentPeriods: linkedPeriods,
      primaryEmployeeCode: primaryCode,
      primaryIdentity: app.applicationNumber,
      primaryLabel,
    },
  };

  const remainingDbBase: PrintexDatabase = {
    ...db,
    lastModified: now,
    applications: db.applications.filter((a) => a.id !== app.id),
    employmentPeriods: db.employmentPeriods.filter(
      (p) => !linkedPeriodIdSet.has(p.id)
    ),
  };

  const nextHighestCode = computeNextHighestPayrollCodeAfterFree(
    db.settings.highestPayrollCode ?? 0,
    freedActiveCodes,
    remainingDbBase
  );

  const auditEntry: AuditLogRecord = {
    id: generateId(),
    entityType: 'application',
    entityId: app.id,
    entityLabel: primaryLabel,
    fieldName: 'حذف طلب',
    oldValue: `طلب ${app.applicationNumber}${primaryCode !== null ? ` · كود ${primaryCode}` : ''} (${app.status})`,
    newValue: 'نُقل إلى سلة المحذوفات',
    changedAt: now,
  };

  const existingTrash = Array.isArray(db.trash) ? db.trash : [];
  const nextDb: PrintexDatabase = {
    ...remainingDbBase,
    trash: [trashedItem, ...existingTrash],
    auditLogs: [...db.auditLogs, auditEntry],
    settings: {
      ...db.settings,
      highestPayrollCode: nextHighestCode,
    },
  };

  return { nextDb, trashedItem };
}

export interface RestoreFromTrashResult {
  nextDb: PrintexDatabase;
  restoredItem: TrashedItem;
  reassignedCodes: Array<{ oldCode: number; newCode: number }>;
  notice: string;
}

export function restoreFromTrash(
  db: PrintexDatabase,
  trashId: string,
  options?: { isReadOnly?: boolean }
): RestoreFromTrashResult {
  if (options?.isReadOnly) {
    throw new Error('الاستعادة معطّلة في وضع القراءة فقط (نسخة للاطلاع).');
  }

  const trashList = Array.isArray(db.trash) ? db.trash : [];
  const trashItem = trashList.find((item) => item.id === trashId);
  if (!trashItem) {
    throw new Error('لم يتم العثور على السجل المطلوب في سلة المحذوفات.');
  }
  if (!trashItem.payload) {
    throw new Error('بيانات السجل غير مكتملة ولا يمكن استعادته تلقائيًا.');
  }

  const now = new Date().toISOString();
  const payload = trashItem.payload;
  const nextPeople = [...db.people];
  const existingPersonIds = new Set(nextPeople.map((p) => p.id));

  if (trashItem.kind === 'person') {
    const person = payload.person;
    if (!person) {
      throw new Error('بيانات ملف الشخص مفقودة داخل السلة.');
    }
    if (existingPersonIds.has(person.id)) {
      throw new Error('هذا الشخص موجود بالفعل في السجل النشط ولا يمكن تكراره.');
    }
    if (!person.isQuickExitRecord) {
      if (person.nationalityType === 'egyptian' && person.nationalId) {
        const dup = findPersonByIdentity(nextPeople, {
          nationalityType: 'egyptian',
          nationalId: person.nationalId,
        });
        if (dup) {
          throw new Error(
            `الرقم القومي (${person.nationalId}) مسجل حاليًا لشخص آخر في السجل النشط (${dup.fullNameAr}).`
          );
        }
      } else if (
        person.nationalityType === 'foreign' &&
        person.passportNumber &&
        person.passportCountry
      ) {
        const dup = findPersonByIdentity(nextPeople, {
          nationalityType: 'foreign',
          passportNumber: person.passportNumber,
          passportCountry: person.passportCountry,
        });
        if (dup) {
          throw new Error(
            `رقم الجواز (${person.passportNumber}) مسجل حاليًا لشخص آخر في السجل النشط (${dup.fullNameAr}).`
          );
        }
      }
    }
    nextPeople.push({ ...person, updatedAt: now });
  } else {
    const app = payload.applications[0];
    if (!app) {
      throw new Error('بيانات الطلب مفقودة داخل السلة.');
    }
    if (!existingPersonIds.has(app.personId)) {
      throw new Error(
        'ملف الشخص المرتبط بهذا الطلب غير موجود في السجل النشط — استعد ملف الشخص أولًا.'
      );
    }
    if (db.applications.some((a) => a.id === app.id)) {
      throw new Error('هذا الطلب موجود بالفعل في السجل النشط.');
    }
    const hasActivePeriodToRestore = (payload.employmentPeriods || []).some(
      (p) => !p.archived && p.status === 'نشط'
    );
    if (
      hasActivePeriodToRestore &&
      db.employmentPeriods.some(
        (p) => !p.archived && p.personId === app.personId && p.status === 'نشط'
      )
    ) {
      throw new Error(
        'هذا العامل على رأس العمل حاليًا في فترة عمل أخرى؛ لا يمكن استعادة فترة نشطة متداخلة.'
      );
    }
  }

  const existingAppIds = new Set(db.applications.map((a) => a.id));
  const restoredApps = (payload.applications || [])
    .filter((a) => !existingAppIds.has(a.id))
    .map((a) => ({ ...a, updatedAt: now }));
  const nextApps = [...db.applications, ...restoredApps];

  const existingPeriodIds = new Set(db.employmentPeriods.map((p) => p.id));
  const reservedActiveCodes = new Set<number>(
    db.employmentPeriods
      .filter((p) => !p.archived && p.status === 'نشط')
      .map((p) => p.employeeCode)
  );
  let runningMaxCode = Math.max(
    getHighestActiveCode(db),
    db.settings.highestPayrollCode ?? 0
  );

  const reassignedCodes: Array<{ oldCode: number; newCode: number }> = [];
  const restoredPeriods: EmploymentPeriodRecord[] = [];

  for (const period of payload.employmentPeriods || []) {
    if (existingPeriodIds.has(period.id)) continue;

    let finalCode = period.employeeCode;
    const isActiveRestored = !period.archived && period.status === 'نشط';

    if (isActiveRestored && reservedActiveCodes.has(period.employeeCode)) {
      const oldCode = period.employeeCode;
      const newCode = Math.max(
        runningMaxCode,
        ...Array.from(reservedActiveCodes)
      ) + 1;
      finalCode = newCode;
      runningMaxCode = newCode;
      reservedActiveCodes.add(newCode);
      reassignedCodes.push({ oldCode, newCode });
    } else if (isActiveRestored) {
      reservedActiveCodes.add(finalCode);
      if (finalCode > runningMaxCode) {
        runningMaxCode = finalCode;
      }
    }

    restoredPeriods.push({
      ...period,
      employeeCode: finalCode,
      updatedAt: now,
    });
  }

  const nextPeriods = [...db.employmentPeriods, ...restoredPeriods];
  const nextHighestPayrollCode = Math.max(
    db.settings.highestPayrollCode ?? 0,
    runningMaxCode
  );

  const entityLabel =
    payload.primaryLabel || trashItem.snapshot || trashItem.sourceId;
  const codeChangeText = reassignedCodes
    .map((c) => `تعديل الكود الوظيفي من ${c.oldCode} إلى ${c.newCode}`)
    .join('، ');

  const auditEntry: AuditLogRecord = {
    id: generateId(),
    entityType: trashItem.kind,
    entityId: trashItem.sourceId,
    entityLabel,
    fieldName: 'استعادة من السلة',
    oldValue:
      reassignedCodes.length > 0
        ? `في السلة (${reassignedCodes.map((c) => `كود قديم ${c.oldCode}`).join('، ')})`
        : 'في سلة المحذوفات',
    newValue:
      reassignedCodes.length > 0
        ? `تمت الاستعادة (${codeChangeText})`
        : 'تمت الاستعادة إلى السجل النشط',
    changedAt: now,
  };

  const notice =
    reassignedCodes.length > 0
      ? reassignedCodes
          .map(
            (c) =>
              `${AR.trash.restoreCodeReassignedPrefix} (${c.oldCode}) ${AR.trash.restoreCodeReassignedMiddle} (${c.newCode}) ${AR.trash.restoreCodeReassignedSuffix}`
          )
          .join(' ')
      : AR.trash.restoreSuccessNotice;

  const nextDb: PrintexDatabase = {
    ...db,
    lastModified: now,
    people: nextPeople,
    applications: nextApps,
    employmentPeriods: nextPeriods,
    trash: trashList.filter((item) => item.id !== trashId),
    auditLogs: [...db.auditLogs, auditEntry],
    settings: {
      ...db.settings,
      highestPayrollCode: nextHighestPayrollCode,
    },
  };

  return {
    nextDb,
    restoredItem: trashItem,
    reassignedCodes,
    notice,
  };
}

export interface HardDeleteTrashResult {
  nextDb: PrintexDatabase;
  deletedItem: TrashedItem;
  filesToDelete: string[];
}

export function hardDeleteTrashItem(
  db: PrintexDatabase,
  trashId: string,
  options?: { isReadOnly?: boolean }
): HardDeleteTrashResult {
  if (options?.isReadOnly) {
    throw new Error('الحذف النهائي معطّل في وضع القراءة فقط (نسخة للاطلاع).');
  }

  const trashList = Array.isArray(db.trash) ? db.trash : [];
  const trashItem = trashList.find((item) => item.id === trashId);
  if (!trashItem) {
    throw new Error('لم يتم العثور على السجل المطلوب في سلة المحذوفات.');
  }

  const remainingTrash = trashList.filter((item) => item.id !== trashId);

  const referencedElsewhere = new Set<string>();
  for (const activeApp of db.applications) {
    for (const att of activeApp.attachments || []) {
      const clean = (att.relativePath || '').replace(/\\/g, '/').trim();
      if (clean) referencedElsewhere.add(clean);
    }
  }
  for (const otherTrash of remainingTrash) {
    for (const rel of otherTrash.attachmentsRelativePaths || []) {
      const clean = (rel || '').replace(/\\/g, '/').trim();
      if (clean) referencedElsewhere.add(clean);
    }
  }

  const filesToDelete = (trashItem.attachmentsRelativePaths || [])
    .map((p) => p.replace(/\\/g, '/').trim())
    .filter((p) => p && !referencedElsewhere.has(p));

  const now = new Date().toISOString();
  const auditEntry: AuditLogRecord = {
    id: generateId(),
    entityType: trashItem.kind,
    entityId: trashItem.sourceId,
    entityLabel: trashItem.payload?.primaryLabel || trashItem.snapshot,
    fieldName: 'حذف نهائي من السلة',
    oldValue: trashItem.snapshot,
    newValue: 'محذوف نهائيًا',
    changedAt: now,
  };

  const nextDb: PrintexDatabase = {
    ...db,
    lastModified: now,
    trash: remainingTrash,
    auditLogs: [...db.auditLogs, auditEntry],
  };

  return {
    nextDb,
    deletedItem: trashItem,
    filesToDelete,
  };
}

/**
 * Pure list of active workers who have missing applicable hiring documents.
 * Uses getApplicableDocItemsByNationality (foreigners checked against foreign list)
 * and excludes male-only items (e.g. military status) for females.
 */
export function listMissingDocsWorkers(
  db: PrintexDatabase
): MissingDocsWorkerRow[] {
  const people = Array.isArray(db.people) ? db.people : [];
  const periods = Array.isArray(db.employmentPeriods) ? db.employmentPeriods : [];
  const applications = Array.isArray(db.applications) ? db.applications : [];

  const personById = new Map<string, PersonRecord>();
  for (const person of people) {
    if (person && !person.archived) {
      personById.set(person.id, person);
    }
  }

  const appById = new Map<string, ApplicationRecord>();
  const appByPeriodId = new Map<string, ApplicationRecord>();
  const latestAppByPersonId = new Map<string, ApplicationRecord>();

  for (const app of applications) {
    if (!app || app.archived) continue;
    appById.set(app.id, app);
    if (app.employmentPeriodId) {
      appByPeriodId.set(app.employmentPeriodId, app);
    }
    const existing = latestAppByPersonId.get(app.personId);
    const appKey = app.registrationDate || app.createdAt || '';
    const existingKey = existing
      ? existing.registrationDate || existing.createdAt || ''
      : '';
    if (!existing || appKey >= existingKey) {
      latestAppByPersonId.set(app.personId, app);
    }
  }

  const maleOnlySettings =
    db.settings?.maleOnlyDocLabels !== undefined
      ? { maleOnlyDocLabels: db.settings.maleOnlyDocLabels }
      : undefined;

  const rows: MissingDocsWorkerRow[] = [];

  for (const period of periods) {
    if (!period || period.archived || period.status !== 'نشط') continue;
    const person = personById.get(period.personId);
    if (!person) continue;

    const linkedApp =
      (period.applicationId ? appById.get(period.applicationId) : undefined) ||
      appByPeriodId.get(period.id) ||
      latestAppByPersonId.get(person.id);

    if (!linkedApp) continue;

    const applicableLabels = getApplicableDocItemsByNationality(person, db.settings);
    const sourceList = Array.isArray(linkedApp.documentsChecklist)
      ? linkedApp.documentsChecklist
      : [];
    const gender = resolvePersonGender(person);
    const missingLabels: string[] = [];

    for (let idx = 0; idx < applicableLabels.length; idx += 1) {
      const label = String(applicableLabels[idx] || '').trim();
      if (!label) continue;
      if (gender === 'أنثى' && isMaleOnlyDoc(label, maleOnlySettings)) {
        continue;
      }

      const expectedKey = `doc_${idx}`;
      const matched =
        sourceList.find(
          (item) => item && String(item.label || '').trim() === label
        ) ||
        sourceList.find(
          (item) =>
            item &&
            item.key === expectedKey &&
            (!item.label || String(item.label).trim() === label)
        );

      if (!gender && matched?.status === 'غير منطبق') {
        continue;
      }
      if (matched?.status !== 'موجود') {
        missingLabels.push(label);
      }
    }

    if (missingLabels.length > 0) {
      rows.push({
        personId: person.id,
        periodId: period.id,
        applicationId: linkedApp.id,
        employeeCode: period.employeeCode,
        fullNameAr: person.fullNameAr,
        missingCount: missingLabels.length,
        missingLabels,
      });
    }
  }

  rows.sort((a, b) => {
    const codeDiff = (a.employeeCode || 0) - (b.employeeCode || 0);
    if (codeDiff !== 0) return codeDiff;
    return a.fullNameAr.localeCompare(b.fullNameAr, 'ar');
  });

  return rows;
}

export interface RecordDocsReturnPayload {
  receiverType: DocsReturnReceiverType;
  delegateName?: string;
  delegateId?: string;
  printedBy?: string;
  isReadOnly?: boolean;
  now?: string;
}

/**
 * Records original-documents return acknowledgment on an ended employment period
 * along with a single audit log entry.
 * - Rejects in read-only mode.
 * - Rejects active/non-ended periods.
 * - Idempotent: if period.docsReturn already exists, returns db unchanged (no new audit log).
 */
export function recordDocsReturn(
  db: PrintexDatabase,
  periodId: string,
  payload: RecordDocsReturnPayload
): PrintexDatabase {
  if (payload?.isReadOnly) {
    throw new Error(AR.docsReturn.readOnlyError);
  }

  const period = (db.employmentPeriods || []).find((p) => p.id === periodId);
  if (!period) {
    throw new Error(AR.docsReturn.periodNotFoundError);
  }
  if (period.status !== 'منتهي') {
    throw new Error(AR.docsReturn.periodNotEndedError);
  }

  // Re-printing later reads the stored record and never overwrites or adds a new log
  if (period.docsReturn) {
    return db;
  }

  const receiverType = payload?.receiverType;
  if (receiverType !== 'self' && receiverType !== 'delegate') {
    throw new Error(AR.docsReturn.invalidReceiverError);
  }

  const delegateName =
    receiverType === 'delegate'
      ? String(payload.delegateName || '').trim().slice(0, 120)
      : '';
  const delegateId =
    receiverType === 'delegate'
      ? String(payload.delegateId || '').trim().slice(0, 60)
      : '';

  if (receiverType === 'delegate' && (!delegateName || !delegateId)) {
    throw new Error(AR.docsReturn.delegateRequiredError);
  }

  const nowIso =
    payload.now && !Number.isNaN(Date.parse(payload.now))
      ? payload.now
      : new Date().toISOString();
  const printedBy =
    String(payload.printedBy || '').trim().slice(0, 80) || 'المستخدم المحلي';

  const letterhead = db.settings?.letterhead;
  const companyNameSnapshotAr =
    String(letterhead?.nameAr || '').trim() || DEFAULT_LETTERHEAD.nameAr;
  const companyNameSnapshotEn =
    String(letterhead?.nameEn || '').trim() || DEFAULT_LETTERHEAD.nameEn;

  const record: DocsReturnRecord = {
    returnedAt: nowIso,
    receiverType,
    ...(receiverType === 'delegate' ? { delegateName, delegateId } : {}),
    printedBy,
    printedAt: nowIso,
    companyNameSnapshotAr,
    companyNameSnapshotEn,
  };

  const person = (db.people || []).find((p) => p.id === period.personId);
  const entityLabel = person
    ? `${person.fullNameAr} (كود ${period.employeeCode})`
    : `كود ${period.employeeCode}`;
  const summary =
    receiverType === 'delegate'
      ? `${AR.docsReturn.receiverDelegate}: ${delegateName} (${delegateId})`
      : AR.docsReturn.receiverSelf;

  const auditEntry = buildAuditEntry(
    'period',
    period.id,
    entityLabel,
    'إقرار استلام المستندات',
    '—',
    summary,
    nowIso
  );

  const nextPeriods = db.employmentPeriods.map((p) =>
    p.id === period.id ? { ...p, docsReturn: record, updatedAt: nowIso } : p
  );

  return {
    ...db,
    lastModified: nowIso,
    employmentPeriods: nextPeriods,
    auditLogs: auditEntry ? [...db.auditLogs, auditEntry] : db.auditLogs,
  };
}




