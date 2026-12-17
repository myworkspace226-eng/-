export type NationalityType = 'egyptian' | 'foreign';

export type ApplicationStatus =
  | 'جديد'
  | 'معتمد'
  | 'باشر'
  | 'مرفوض'
  | 'لم يحضر';

export type DocumentCheckStatus = 'موجود' | 'ناقص' | 'غير منطبق';

export type ExitReason =
  | 'استقالة'
  | 'انقطاع'
  | 'فصل'
  | 'انتهاء عقد'
  | 'أخرى';

export type GenderType = 'ذكر' | 'أنثى';
export type MaritalStatusType = 'أعزب' | 'متزوج' | 'مطلق' | 'أرمل';
export type ReligionType = 'مسلم' | 'مسلمة' | 'مسيحي' | 'مسيحية' | 'أخرى';
export type MilitaryStatusType =
  | 'أدى الخدمة'
  | 'معاف'
  | 'مؤجل'
  | 'تحت الطلب'
  | 'لم يبلغ السن'
  | 'غير مطلوب';
export type ApplicationCategory = 'موظف' | 'عامل';
export type PracticalTestStatus = 'تم' | 'غير مطلوب';
export type ApplicationKind = 'new' | 'return';
export type DocsMode = 'closed' | 'view' | 'edit';
export type DocsModeAction = 'view' | 'edit' | 'close';

export interface ApplicationJobDetailsChanges {
  category?: ApplicationCategory | '';
  department?: string;
  jobTitle?: string;
  practicalTest?: PracticalTestStatus | '';
  approvalDate?: string;
}

export interface DocumentChecklistItem {
  key: string;
  label: string;
  status: DocumentCheckStatus;
  note: string;
}

export interface AttachmentRecord {
  id: string;
  fileName: string;
  relativePath: string;
  mimeType: string;
  sizeBytes: number;
  addedAt: string;
}

export interface PersonRecord {
  id: string;
  nationalityType: NationalityType;
  nationalId?: string;
  passportNumber?: string;
  passportCountry?: string;
  birthDate?: string; // Optional YYYY-MM-DD (auto-derived for Egyptians when omitted)
  gender?: GenderType; // Auto-derived for Egyptians, manual for foreign
  maritalStatus?: MaritalStatusType;
  religion?: ReligionType;
  militaryStatus?: MilitaryStatusType; // Egyptian males only; 'غير مطلوب' for females & foreigners
  lastSalary?: number;
  educationLevel?: string; // Optional qualification
  fullNameAr: string;
  fullNameEn: string;
  phone: string;
  address: string;
  station: string;
  previousJob: string;
  notes: string;
  isBannedFromRehire: boolean;
  banReason?: string;
  isQuickExitRecord?: boolean;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationRecord {
  id: string;
  applicationNumber: string; // Format: YYYY-NNNN
  personId: string;
  registrationDate: string; // YYYY-MM-DD (Date 1)
  status: ApplicationStatus;
  kind?: ApplicationKind;
  previousPeriodsCount?: number;
  stationAtApplication: string;
  previousJobAtApplication: string;
  educationLevel?: string; // Optional qualification at application time
  applicantNotes: string;
  rehireExceptionNote?: string;
  // Manager decision fields (Stage 2 / 3.5)
  category?: ApplicationCategory;
  practicalTest?: PracticalTestStatus;
  interviewDate?: string; // Optional YYYY-MM-DD
  department?: string;
  jobTitle?: string;
  monthlySalary?: number;
  approvalDate?: string; // YYYY-MM-DD (Date 2)
  managerNotes?: string;
  rejectionOrNoShowReason?: string;
  // Documents & Attachments
  documentsChecklist: DocumentChecklistItem[];
  attachments: AttachmentRecord[];
  // Link to resulting employment period
  employmentPeriodId?: string;
  customValues?: Record<string, string>;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DocsReturnReceiverType = 'self' | 'delegate';

export interface DocsReturnRecord {
  returnedAt: string;
  receiverType: DocsReturnReceiverType;
  delegateName?: string;
  delegateId?: string;
  printedBy: string;
  printedAt: string;
  companyNameSnapshotAr: string;
  companyNameSnapshotEn: string;
}

export interface EmploymentPeriodRecord {
  id: string;
  personId: string;
  applicationId?: string;
  employeeCode: number; // Integer e.g. 700, 812
  department: string;
  jobTitle: string;
  monthlySalary?: number;
  actualStartDate: string; // YYYY-MM-DD (Date 3)
  startDateUnknown?: boolean;
  endDate?: string; // YYYY-MM-DD (Date 4)
  exitReason?: ExitReason | string;
  exitNote?: string;
  isQuickExitRecord?: boolean;
  status: 'نشط' | 'منتهي';
  docsReturn?: DocsReturnRecord;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  entityType: 'person' | 'application' | 'period';
  entityId: string;
  entityLabel: string;
  fieldName: string;
  oldValue: string;
  newValue: string;
  changedAt: string;
}

export interface CompanyHeaderSettings {
  nameEn: string;
  nameAr: string;
  addressEn: string;
  addressAr: string;
  contactLine: string;
  logoDataUrl?: string;
}

export type LetterheadLogoPosition = 'right' | 'left' | 'center';

export interface LetterheadSettings {
  nameEn: string;
  nameAr: string;
  addressEn: string;
  addressAr: string;
  phoneLine: string;
  email: string;
  logoPath: string;
  logoPosition: LetterheadLogoPosition;
}

export type FormId = 'hiring';

export interface PrintTheme {
  fontSheetPt?: number;
  fontTablePt?: number;
  fontBarPt?: number;
  fontSigTitlePt?: number;
  fontFooterPt?: number;
  fontNotesPt?: number;
  sigBoxHeightMm?: number;
  workerBoxHeightMm?: number;
  notesBlankHeightMm?: number;
  salaryMinHeightMm?: number;
  sheetPaddingPx?: number;
  sectionGapPx?: number;
  cellPaddingPx?: number;
  sigGapPx?: number;
  colorNavy?: string;
  colorHeaderBg?: string;
  colorBorder?: string;
  colorText?: string;
}

export type ResolvedPrintTheme = Required<PrintTheme>;

export type CustomFieldType = 'text' | 'number' | 'date';
export type CustomSectionColumns = 2 | 4;

export interface CustomField {
  id: string;
  label: string;
  type: CustomFieldType;
}

export interface CustomSection {
  id: string;
  title: string;
  columns: CustomSectionColumns;
  fields: CustomField[];
}

export type PrintActionResult =
  | { status: 'printed' }
  | { status: 'saved'; filePath: string }
  | { status: 'canceled' }
  | { status: 'busy'; message: string }
  | { status: 'error'; message: string };

export interface AppSettings {
  initialHeadcount: number;
  headcountBaseDate?: string; // YYYY-MM-DD تاريخ الأساس لحساب الدوران
  highestPayrollCode: number;
  rehireGapMonths?: number; // 1..24 شهور الانقطاع لاعتبار العودة (افتراضي 6)
  departments: string[];
  jobTitles: string[];
  stations: string[];
  exitReasons: string[];
  documentItems: string[];
  foreignDocumentItems?: string[];
  maleOnlyDocLabels?: string[];
  dataFolderPath: string;
  autoBackupEnabled: boolean;
  autoBackupFolderPath: string;
  lastAutoBackupDate?: string;
  reminderDays?: number; // 1..30 أيام التذكير بالنسخ الاحتياطي (افتراضي 3)
  lastBackupAt?: string; // ISO timestamp لآخر نسخة احتياطية يدوية أو يومية ناجحة
  companyHeader: CompanyHeaderSettings;
  letterhead?: LetterheadSettings;
  printTheme?: PrintTheme;
  customSections?: CustomSection[];
}

export interface MissingDocsWorkerRow {
  personId: string;
  periodId: string;
  applicationId?: string;
  employeeCode: number;
  fullNameAr: string;
  missingCount: number;
  missingLabels: string[];
}

export interface BackupReminderStatus {
  reminderDays: number;
  lastBackupAt?: string;
  hasBackup: boolean;
  daysSinceBackup: number | null;
  overdueDays: number;
  isOverdue: boolean;
  tone: 'green' | 'amber' | 'red';
}

export type ExportWorkersXlsxResult =
  | { status: 'saved'; filePath: string; rowCount: number }
  | { status: 'canceled' }
  | { status: 'error'; message: string };

export interface TrashedItem {
  id: string;
  kind: 'person' | 'application';
  sourceId: string;
  snapshot: string;
  deletedAt: string;
  deletedByUserId: string;
  attachmentsRelativePaths: string[];
  reason?: string;
  payload?: {
    person?: PersonRecord;
    applications: ApplicationRecord[];
    employmentPeriods: EmploymentPeriodRecord[];
    primaryEmployeeCode?: number | null;
    primaryIdentity?: string;
    primaryLabel?: string;
  };
}

export interface PrintexDatabase {
  schemaVersion: number;
  lastModified: string;
  people: PersonRecord[];
  applications: ApplicationRecord[];
  employmentPeriods: EmploymentPeriodRecord[];
  auditLogs: AuditLogRecord[];
  trash?: TrashedItem[];
  settings: AppSettings;
}

export interface StorageInfo {
  isElectron: boolean;
  dataFolderPath: string;
  dataFilePath: string;
  isReadOnlyMode: boolean;
  isHijackedPath?: boolean;
  hijackedReason?: string;
  lastBackupFolderPath?: string;
}

export interface LoadDatabaseResult {
  database: PrintexDatabase;
  recoveredFromBackup: boolean;
  info: StorageInfo;
}

export interface DatabaseCounts {
  people: number;
  applications: number;
  employmentPeriods: number;
  auditLogs: number;
}

export interface BackupCreateResult {
  filePath: string;
  fileName: string;
  counts: DatabaseCounts;
  attachmentCount: number;
  sizeBytes: number;
}

export interface BackupInspectionResult {
  valid: boolean;
  zipFilePath: string;
  exportedAt?: string;
  counts: DatabaseCounts;
  attachmentCount: number;
  error?: string;
}

export interface RestoreBackupResult extends LoadDatabaseResult {
  safetyBackupPath: string;
}

export interface MoveDataFolderResult {
  info: StorageInfo;
  previousFolderPath: string;
  counts: DatabaseCounts;
  attachmentCount: number;
  oldFolderNote: string;
}

export interface WipeDataResult {
  loadResult: LoadDatabaseResult;
  wipedAt: string;
}

export interface AutoBackupResult {
  ran: boolean;
  filePath?: string;
  deletedCount?: number;
  keptCount?: number;
  backupDate?: string;
  skippedReason?: string;
}

export type ImportRowStatus = 'valid' | 'duplicate' | 'error';
export type ImportDuplicateAction = 'ignore' | 'new_period';

export interface ParsedImportWorkerRow {
  rowNumber: number;
  status: ImportRowStatus;
  errors: string[];
  warnings: string[];
  duplicateReason?: string;
  matchedPersonId?: string;
  matchedPersonName?: string;
  canImportAsNewPeriod: boolean;
  defaultDuplicateAction: ImportDuplicateAction;
  kind?: ApplicationKind;
  previousPeriodsCount?: number;
  rawDateValue?: string;
  fullNameAr: string;
  fullNameEn: string;
  employeeCode: number | null;
  nationalityType: NationalityType;
  nationalId?: string;
  passportNumber?: string;
  passportCountry?: string;
  birthDate?: string;
  gender?: GenderType;
  department: string;
  jobTitle: string;
  category?: ApplicationCategory;
  actualStartDate: string;
  startDateUnknown: boolean;
  phone: string;
  address: string;
  station: string;
  educationLevel?: string;
  religion?: ReligionType;
  maritalStatus?: MaritalStatusType;
  militaryStatus?: MilitaryStatusType;
  documentsChecklist?: DocumentChecklistItem[];
}

export interface ImportParseSummary {
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  sanitizedFormulaCount: number;
}

export interface ImportParseResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  fileName?: string;
  error?: string;
  summary?: ImportParseSummary;
  rows?: ParsedImportWorkerRow[];
}

export interface ImportTemplateResult {
  status: 'saved' | 'canceled' | 'error';
  filePath?: string;
  message?: string;
}

export interface ImportCommitRowDecision {
  rowNumber: number;
  duplicateAction?: ImportDuplicateAction;
}

export interface ImportCommitResult {
  ok: boolean;
  importedCount: number;
  ignoredCount: number;
  safetyBackupPath: string;
  totalActiveAfter: number;
  suggestedInitialHeadcount: number;
  suggestedBaseDate: string;
  loadResult: LoadDatabaseResult;
}

export type MissingFieldKey =
  | 'identity'
  | 'phone'
  | 'address'
  | 'station'
  | 'gender'
  | 'religion'
  | 'startDate'
  | 'department'
  | 'jobTitle';

export interface PersonMissingInfo {
  isMissing: boolean;
  missingKeys: MissingFieldKey[];
  missingLabels: string[];
  targetPeriodId?: string;
}

export interface MissingFilesReportRow {
  personId: string;
  employeeCode?: number;
  fullNameAr: string;
  identityDisplay: string;
  department: string;
  jobTitle: string;
  missingCount: number;
  missingLabels: string[];
  missingSummary: string;
  hasActivePeriod: boolean;
}

export type ChartGranularity = 'month' | 'quarter' | 'year';

export interface ChartBarPoint {
  key: string;
  label: string;
  value: number;
  secondaryValue?: number;
  colorTone?: 'navy' | 'green' | 'amber' | 'red';
  subLabel?: string;
}

export interface ReportPrintKpi {
  label: string;
  value: string | number;
  tone?: 'default' | 'navy' | 'green' | 'amber' | 'red';
}

export interface ReportPrintTableSection {
  sectionTitle?: string;
  sectionCountLabel?: string;
  headers: string[];
  rows: Array<{
    cells: Array<{
      text: string;
      badgeTone?: 'green' | 'red' | 'amber' | 'navy' | 'gray';
      ltr?: boolean;
      mono?: boolean;
      bold?: boolean;
    }>;
  }>;
}

export type ReportFooterMode = 'approvals' | 'internalOnly' | 'standard';

export interface ReportPrintChartPayload {
  kind: 'horizontal-bars' | 'vertical-bars' | 'turnover-bars';
  title: string;
  granularityNote?: string;
  thresholdPercent?: number;
  thresholdLabel?: string;
  points: ChartBarPoint[];
}

export interface ReportPrintPayload {
  reportKey: string;
  title: string;
  fromDate: string;
  toDate: string;
  generatedAt: string;
  filterSummary: string;
  letterhead: LetterheadSettings;
  notices: string[];
  kpis: ReportPrintKpi[];
  chart?: ReportPrintChartPayload;
  formulaText?: string;
  tables: ReportPrintTableSection[];
  emptyMessage?: string;
  footerMode: ReportFooterMode;
  suggestedFileName: string;
}


