import {
  ApplicationCategory,
  ApplicationRecord,
  ApplicationStatus,
  AuditLogRecord,
  EmploymentPeriodRecord,
  FormId,
  PersonRecord,
  PracticalTestStatus,
  PrintexDatabase,
} from '../types/hr';
import { generateId } from '../utils/validation';
import { getFormPrintMeta } from '../utils/printFormatters';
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

export interface ManagerDecisionInput {
  applicationId: string;
  decision: 'معتمد' | 'مرفوض' | 'لم يحضر';
  category?: ApplicationCategory;
  practicalTest?: PracticalTestStatus;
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
    throw new Error('لا يمكن تعديل قرار المدير لطلب تمت مباشرته بالفعل.');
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
        practicalTest: input.practicalTest || item.practicalTest,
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
      practicalTest: input.practicalTest || item.practicalTest,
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
    throw new Error('لا يمكن تسجيل المباشرة إلا بعد اعتماد الطلب من المدير.');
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
      `لا يمكن مباشرة هذا العامل لأنه على رأس العمل حاليًا بكود وظيفي (${existingActiveForPerson.employeeCode}) منذ ${existingActiveForPerson.actualStartDate}. يجب إنهاء خدمته أولًا.`
    );
  }

  if (!input.actualStartDate?.trim()) {
    throw new Error('تاريخ المباشرة الفعلية مطلوب.');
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
    'تاريخ المباشرة الفعلية',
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
      `تاريخ انتهاء الخدمة لا يمكن أن يسبق تاريخ المباشرة (${period.actualStartDate}).`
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
      fieldName: 'تاريخ المباشرة الفعلية',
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
