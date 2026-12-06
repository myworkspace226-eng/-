import {
  AutoBackupResult,
  BackupCreateResult,
  BackupInspectionResult,
  FormId,
  LoadDatabaseResult,
  MoveDataFolderResult,
  PrintActionResult,
  PrintexDatabase,
  RestoreBackupResult,
  StorageInfo,
  WipeDataResult,
} from '../types/hr';
import { DEFAULT_LETTERHEAD } from '../utils/printFormatters';
import { AR } from '../strings/ar';

export interface PrintexElectronBridge {
  isElectron: boolean;
  getInfo: () => Promise<StorageInfo>;
  loadDatabase: () => Promise<LoadDatabaseResult>;
  saveDatabase: (db: PrintexDatabase) => Promise<{ savedAt: string; info: StorageInfo }>;
  saveAttachment: (payload: {
    fileName: string;
    base64Data: string;
  }) => Promise<{ relativePath: string; sizeBytes: number }>;
  readAttachment: (relativePath: string) => Promise<string | null>;
  selectFolder: (
    optionsOrTitle?: string | { title?: string; defaultPath?: string }
  ) => Promise<string | null>;
  setDataFolder: (folderPath: string) => Promise<StorageInfo>;
  setReadOnlyMode: (isReadOnly: boolean) => Promise<StorageInfo>;
  printForm: (payload: { formId: string; recordId: string }) => Promise<PrintActionResult>;
  exportFormPdf: (payload: {
    formId: string;
    recordId: string;
    suggestedFileName: string;
  }) => Promise<PrintActionResult>;
  createBackupZip: (targetFolderPath: string) => Promise<BackupCreateResult>;
  selectAndInspectBackupZip: () => Promise<BackupInspectionResult | null>;
  restoreBackupZip: (payload: {
    zipFilePath: string;
    restoreAsReadOnly: boolean;
  }) => Promise<RestoreBackupResult>;
  moveDataFolder: (destinationFolderPath: string) => Promise<MoveDataFolderResult>;
  wipeAllData: (payload: {
    backupZipPath: string;
    confirmationText: string;
    acknowledged: boolean;
  }) => Promise<WipeDataResult>;
  runAutoDailyBackup: (payload?: {
    targetFolderPath?: string;
    force?: boolean;
  }) => Promise<AutoBackupResult>;
}

declare global {
  interface Window {
    printexAPI?: PrintexElectronBridge;
  }
}

export const BROWSER_DB_KEY = 'printex_hr_database_v1';
export const BROWSER_DB_BAK_KEY = 'printex_hr_database_v1_bak';
export const BROWSER_READONLY_KEY = 'printex_hr_readonly_v1';
export const BROWSER_ATTACHMENTS_PREFIX = 'printex_hr_att_';

export function createInitialDatabase(
  dataFolderPath = 'AppData/Local/PrintexHR'
): PrintexDatabase {
  return {
    schemaVersion: 1,
    lastModified: new Date().toISOString(),
    people: [],
    applications: [],
    employmentPeriods: [],
    auditLogs: [],
    settings: {
      initialHeadcount: 500,
      highestPayrollCode: 0,
      departments: [
        'القص',
        'الخياطة',
        'الجودة',
        'التشطيب والتعبئة',
        'المكواة',
        'المخازن',
        'الصيانة',
        'الشؤون الإدارية',
      ],
      jobTitles: [
        'عامل أوفر',
        'عامل سنجر',
        'عامل أورليه',
        'مساعد خط',
        'مراقب جودة',
        'عامل قص',
        'عامل تعبئة وتغليف',
        'مكوجي',
        'فني صيانة',
        'أمين مخزن',
        'مشرف خط',
      ],
      stations: [
        'العاشر من رمضان - الأردنية',
        'العاشر من رمضان - الحي العاشر',
        'بلبيس',
        'الزقازيق',
        'أبو حماد',
        'منيا القمح',
        'الخانكة',
        'العبور',
        'السلام',
      ],
      exitReasons: ['استقالة', 'انقطاع', 'فصل', 'انتهاء عقد', 'أخرى'],
      documentItems: [
        'أصل شهادة الميلاد',
        'صورة بطاقة الرقم القومي / جواز السفر',
        'شهادة المؤهل الدراسي',
        'الموقف من التجنيد (للذكور)',
        'فيش وتشبيه حديث موجه للمصنع',
        'كعب عمل',
        'عدد 4 صور شخصية',
        'استمارة 111 / الكشف الطبي',
      ],
      dataFolderPath,
      autoBackupEnabled: false,
      autoBackupFolderPath: '',
      companyHeader: {
        nameEn: 'ESSAM M.SOGHYER & CO.',
        nameAr: 'عصام محمد صغير وشركاه',
        addressEn: 'Misr and Sudan St. Ind Zone B2. 10 th of Ramadan, Cairo, Egypt',
        addressAr: 'شارع مصر والسودان . المنطقة الصناعية بـ2، العاشر من رمضان، القاهرة . مصر',
        contactLine: 'هاتف: 0020 55 449 8319 – 0020 55 449 8301 — info@printex.eg.com',
      },
      letterhead: { ...DEFAULT_LETTERHEAD },
    },
  };
}

export function getBrowserStorageInfo(): StorageInfo {
  const isReadOnlyMode = localStorage.getItem(BROWSER_READONLY_KEY) === 'true';
  return {
    isElectron: false,
    dataFolderPath: 'تخزين المتصفح المحلي (معاينة)',
    dataFilePath: 'localStorage/printex_hr_database_v1',
    isReadOnlyMode,
    isHijackedPath: false,
    hijackedReason: '',
    lastBackupFolderPath: '',
  };
}

export const storageService = {
  isElectron(): boolean {
    return Boolean(window.printexAPI?.isElectron);
  },

  async getInfo(): Promise<StorageInfo> {
    if (window.printexAPI?.getInfo) {
      return window.printexAPI.getInfo();
    }
    return getBrowserStorageInfo();
  },

  async selectFolder(
    optionsOrTitle?: string | { title?: string; defaultPath?: string }
  ): Promise<string | null> {
    if (window.printexAPI?.selectFolder) {
      return window.printexAPI.selectFolder(optionsOrTitle);
    }
    return null;
  },

  async setReadOnlyMode(isReadOnly: boolean): Promise<StorageInfo> {
    if (window.printexAPI?.setReadOnlyMode) {
      return window.printexAPI.setReadOnlyMode(isReadOnly);
    }
    localStorage.setItem(BROWSER_READONLY_KEY, isReadOnly ? 'true' : 'false');
    return getBrowserStorageInfo();
  },

  async loadDatabase(): Promise<LoadDatabaseResult> {
    if (window.printexAPI) {
      return window.printexAPI.loadDatabase();
    }

    let recoveredFromBackup = false;
    let db: PrintexDatabase | null = null;

    const tryParse = (raw: string | null): PrintexDatabase | null => {
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PrintexDatabase;
      if (!parsed || !Array.isArray(parsed.people) || !parsed.settings) return null;
      return parsed;
    };

    try {
      db = tryParse(localStorage.getItem(BROWSER_DB_KEY));
    } catch {
      db = null;
    }

    if (!db) {
      try {
        db = tryParse(localStorage.getItem(BROWSER_DB_BAK_KEY));
        if (db) {
          recoveredFromBackup = true;
          localStorage.setItem(BROWSER_DB_KEY, JSON.stringify(db));
        }
      } catch {
        db = null;
      }
    }

    if (!db) {
      db = createInitialDatabase('تخزين المتصفح المحلي (معاينة)');
      localStorage.setItem(BROWSER_DB_KEY, JSON.stringify(db));
    }

    const defaults = createInitialDatabase('تخزين المتصفح المحلي (معاينة)');
    db.settings = {
      ...defaults.settings,
      ...db.settings,
      letterhead: {
        ...DEFAULT_LETTERHEAD,
        ...(db.settings.letterhead || {}),
      },
    };

    return {
      database: db,
      recoveredFromBackup,
      info: getBrowserStorageInfo(),
    };
  },

  async saveDatabase(nextDb: PrintexDatabase): Promise<{ savedAt: string; info: StorageInfo }> {
    if (window.printexAPI) {
      return window.printexAPI.saveDatabase(nextDb);
    }

    const info = getBrowserStorageInfo();
    if (info.isReadOnlyMode) {
      throw new Error('التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن حفظ تعديلات.');
    }

    const payload: PrintexDatabase = {
      ...nextDb,
      schemaVersion: 1,
      lastModified: new Date().toISOString(),
    };

    const serialized = JSON.stringify(payload);
    // Keep shadow backup before overwriting primary key
    const existing = localStorage.getItem(BROWSER_DB_KEY);
    if (existing) {
      localStorage.setItem(BROWSER_DB_BAK_KEY, existing);
    }
    localStorage.setItem(BROWSER_DB_KEY, serialized);

    return {
      savedAt: payload.lastModified,
      info,
    };
  },

  async saveAttachment(
    fileName: string,
    dataUrl: string
  ): Promise<{ relativePath: string; sizeBytes: number }> {
    if (window.printexAPI) {
      return window.printexAPI.saveAttachment({ fileName, base64Data: dataUrl });
    }

    const info = getBrowserStorageInfo();
    if (info.isReadOnlyMode) {
      throw new Error('التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن إرفاق ملفات.');
    }

    const key = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${fileName}`;
    const relativePath = `attachments/${key}`;
    try {
      localStorage.setItem(`${BROWSER_ATTACHMENTS_PREFIX}${relativePath}`, dataUrl);
    } catch {
      throw new Error(
        'مساحة تخزين المتصفح ممتلئة. في تطبيق Electron على Windows تُحفظ المرفقات على القرص الصلب مباشرة.'
      );
    }
    const base64Length = dataUrl.includes(',') ? dataUrl.split(',')[1].length : dataUrl.length;
    return {
      relativePath,
      sizeBytes: Math.round((base64Length * 3) / 4),
    };
  },

  async readAttachment(relativePath: string): Promise<string | null> {
    if (window.printexAPI) {
      return window.printexAPI.readAttachment(relativePath);
    }
    return localStorage.getItem(`${BROWSER_ATTACHMENTS_PREFIX}${relativePath}`);
  },

  async printForm(formId: FormId, recordId: string): Promise<PrintActionResult> {
    if (window.printexAPI?.printForm) {
      // Frozen Electron IPC/App hash route maps 'hiring' via 'approval' slot cleanly
      const ipcFormId = formId === 'hiring' ? 'approval' : formId;
      return window.printexAPI.printForm({ formId: ipcFormId, recordId });
    }
    return {
      status: 'error',
      message: AR.forms.preview.desktopOnlyMessage,
    };
  },

  async exportFormPdf(
    formId: FormId,
    recordId: string,
    suggestedFileName: string
  ): Promise<PrintActionResult> {
    if (window.printexAPI?.exportFormPdf) {
      const ipcFormId = formId === 'hiring' ? 'approval' : formId;
      return window.printexAPI.exportFormPdf({
        formId: ipcFormId,
        recordId,
        suggestedFileName,
      });
    }
    return {
      status: 'error',
      message: AR.forms.preview.desktopOnlyMessage,
    };
  },
};
