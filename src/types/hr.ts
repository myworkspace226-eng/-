export type NationalityType = 'egyptian' | 'foreign';

export type ApplicationStatus =
  | 'جديد'
  | 'معتمد'
  | 'باشر'
  | 'مرفوض'
  | 'لم يحضر';

export type DocumentCheckStatus = 'موجود' | 'ناقص';

export type ExitReason =
  | 'استقالة'
  | 'انقطاع'
  | 'فصل'
  | 'انتهاء عقد'
  | 'أخرى';

export type GenderType = 'ذكر' | 'أنثى';
export type MaritalStatusType = 'أعزب' | 'متزوج' | 'مطلق' | 'أرمل';
export type ReligionType = 'مسلم' | 'مسيحي' | 'أخرى';
export type MilitaryStatusType =
  | 'أدى الخدمة'
  | 'معاف'
  | 'مؤجل'
  | 'تحت الطلب'
  | 'لم يبلغ السن'
  | 'غير مطلوب';
export type ApplicationCategory = 'موظف' | 'عامل';
export type PracticalTestStatus = 'تم' | 'غير مطلوب';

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
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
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

export type PrintActionResult =
  | { status: 'printed' }
  | { status: 'saved'; filePath: string }
  | { status: 'canceled' }
  | { status: 'busy'; message: string }
  | { status: 'error'; message: string };

export interface AppSettings {
  initialHeadcount: number;
  highestPayrollCode: number;
  departments: string[];
  jobTitles: string[];
  stations: string[];
  exitReasons: string[];
  documentItems: string[];
  dataFolderPath: string;
  autoBackupEnabled: boolean;
  autoBackupFolderPath: string;
  lastAutoBackupDate?: string;
  companyHeader: CompanyHeaderSettings;
  letterhead?: LetterheadSettings;
}

export interface PrintexDatabase {
  schemaVersion: number;
  lastModified: string;
  people: PersonRecord[];
  applications: ApplicationRecord[];
  employmentPeriods: EmploymentPeriodRecord[];
  auditLogs: AuditLogRecord[];
  settings: AppSettings;
}

export interface StorageInfo {
  isElectron: boolean;
  dataFolderPath: string;
  dataFilePath: string;
  isReadOnlyMode: boolean;
}

export interface LoadDatabaseResult {
  database: PrintexDatabase;
  recoveredFromBackup: boolean;
  info: StorageInfo;
}
