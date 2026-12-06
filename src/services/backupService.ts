import {
  AutoBackupResult,
  BackupCreateResult,
  BackupInspectionResult,
  MoveDataFolderResult,
  PrintexDatabase,
  RestoreBackupResult,
  WipeDataResult,
} from '../types/hr';
import {
  BROWSER_ATTACHMENTS_PREFIX,
  BROWSER_DB_BAK_KEY,
  BROWSER_DB_KEY,
  createInitialDatabase,
  storageService,
} from './storageService';

const DESKTOP_ONLY_BACKUP_ERROR =
  'إنشاء واستعادة ملفات ZIP ونقل مجلد البيانات متاحان داخل تطبيق سطح المكتب (Windows Electron).';

export const backupService = {
  async pickFolderAndCreateBackup(
    title: string,
    defaultPath?: string
  ): Promise<BackupCreateResult | null> {
    if (!window.printexAPI) {
      throw new Error(DESKTOP_ONLY_BACKUP_ERROR);
    }
    const folder = await window.printexAPI.selectFolder({ title, defaultPath });
    if (!folder) return null;
    return window.printexAPI.createBackupZip(folder);
  },

  async createBackupInFolder(targetFolderPath: string): Promise<BackupCreateResult> {
    if (!window.printexAPI) {
      throw new Error(DESKTOP_ONLY_BACKUP_ERROR);
    }
    return window.printexAPI.createBackupZip(targetFolderPath);
  },

  async selectAndInspectBackupZip(): Promise<BackupInspectionResult | null> {
    if (!window.printexAPI) {
      throw new Error(DESKTOP_ONLY_BACKUP_ERROR);
    }
    return window.printexAPI.selectAndInspectBackupZip();
  },

  async restoreBackupZip(
    zipFilePath: string,
    restoreAsReadOnly: boolean
  ): Promise<RestoreBackupResult> {
    if (!window.printexAPI) {
      throw new Error(DESKTOP_ONLY_BACKUP_ERROR);
    }
    return window.printexAPI.restoreBackupZip({
      zipFilePath,
      restoreAsReadOnly,
    });
  },

  async pickAndMoveDataFolder(title: string): Promise<MoveDataFolderResult | null> {
    if (!window.printexAPI) {
      throw new Error(DESKTOP_ONLY_BACKUP_ERROR);
    }
    const folder = await window.printexAPI.selectFolder({ title });
    if (!folder) return null;
    return window.printexAPI.moveDataFolder(folder);
  },

  async moveDataFolderToPath(
    destinationFolderPath: string
  ): Promise<MoveDataFolderResult> {
    if (!window.printexAPI) {
      throw new Error(DESKTOP_ONLY_BACKUP_ERROR);
    }
    return window.printexAPI.moveDataFolder(destinationFolderPath);
  },

  async wipeAllData(payload: {
    backupZipPath: string;
    confirmationText: string;
    acknowledged: boolean;
  }): Promise<WipeDataResult> {
    if (window.printexAPI) {
      return window.printexAPI.wipeAllData(payload);
    }

    // Browser preview enforcement of the same 4 locks
    const info = await storageService.getInfo();
    if (info.isReadOnlyMode) {
      throw new Error('مسح البيانات معطّل تمامًا في وضع القراءة فقط (نسخة للاطلاع).');
    }
    if (!payload.backupZipPath) {
      throw new Error('القفل الإجباري: أنشئ النسخة الاحتياطية أولًا قبل المسح.');
    }
    if (payload.confirmationText.trim() !== 'امسح') {
      throw new Error('يجب كتابة كلمة «امسح» يدويًا لتأكيد المسح.');
    }
    if (!payload.acknowledged) {
      throw new Error('يجب تأكيد مربع «أفهم أن المسح نهائي».');
    }

    localStorage.removeItem(BROWSER_DB_KEY);
    localStorage.removeItem(BROWSER_DB_BAK_KEY);
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(BROWSER_ATTACHMENTS_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
    const emptyDb: PrintexDatabase = createInitialDatabase(info.dataFolderPath);
    localStorage.setItem(BROWSER_DB_KEY, JSON.stringify(emptyDb));
    const loadResult = await storageService.loadDatabase();
    return {
      loadResult,
      wipedAt: new Date().toISOString(),
    };
  },

  async runAutoDailyBackup(options?: {
    targetFolderPath?: string;
    force?: boolean;
  }): Promise<AutoBackupResult> {
    if (!window.printexAPI) {
      return { ran: false, skippedReason: 'not_electron' };
    }
    return window.printexAPI.runAutoDailyBackup({
      targetFolderPath: options?.targetFolderPath,
      force: Boolean(options?.force),
    });
  },
};
