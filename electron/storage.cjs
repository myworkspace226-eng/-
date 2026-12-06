const fs = require('fs');
const os = require('os');
const path = require('path');

const SCHEMA_VERSION = 1;

function getDefaultLocalDataFolder(app) {
  if (process.platform === 'win32') {
    const localAppData =
      process.env.LOCALAPPDATA ||
      path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'PrintexHR');
  }
  const xdgData =
    process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdgData, 'PrintexHR');
}

function createDefaultDatabase(dataFolderPath) {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    lastModified: now,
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
      dataFolderPath: dataFolderPath || '',
      autoBackupEnabled: false,
      autoBackupFolderPath: '',
      companyHeader: {
        nameEn: 'ESSAM M.SOGHYER & CO.',
        nameAr: 'عصام محمد صغير وشركاه',
        addressEn: 'Misr and Sudan St. Ind Zone B2. 10 th of Ramadan, Cairo, Egypt',
        addressAr: 'شارع مصر والسودان . المنطقة الصناعية بـ2، العاشر من رمضان، القاهرة . مصر',
        contactLine: 'هاتف: 0020 55 449 8319 – 0020 55 449 8301 — info@printex.eg.com',
      },
      letterhead: {
        nameEn: 'ESSAM M.SOGHYER & CO.',
        nameAr: 'عصام محمد صغير وشركاه',
        addressEn: 'Misr and Sudan St. — Ind Zone B2, 10th of Ramadan, Cairo, Egypt',
        addressAr:
          'شارع مصر والسودان . المنطقة الصناعية بـ2 ، العاشر من رمضان ، القاهرة . مصر',
        phoneLine: '0020 55 449 8319 – 0020 55 449 8301',
        email: 'info@printex.eg.com',
        logoPath: './assets/aistudio/logo.png_cd30aedc.png',
        logoPosition: 'right',
      },
    },
  };
}

function ensureDirSync(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function atomicWriteBuffer(targetPath, buffer) {
  const dir = path.dirname(targetPath);
  ensureDirSync(dir);

  const tmpPath = path.join(
    dir,
    `.${path.basename(targetPath)}.${process.pid}.${Date.now()}.tmp`
  );

  let fd;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o600);
    fs.writeSync(fd, buffer, 0, buffer.length, 0);
    fs.fsyncSync(fd);
  } finally {
    if (fd !== undefined) {
      fs.closeSync(fd);
    }
  }

  // Keep a verified .bak copy before replacing main target
  if (fs.existsSync(targetPath)) {
    const bakPath = `${targetPath}.bak`;
    const bakTmpPath = `${targetPath}.bak.${process.pid}.${Date.now()}.tmp`;
    try {
      const existingData = fs.readFileSync(targetPath);
      let bakFd;
      try {
        bakFd = fs.openSync(bakTmpPath, 'w', 0o600);
        fs.writeSync(bakFd, existingData, 0, existingData.length, 0);
        fs.fsyncSync(bakFd);
      } finally {
        if (bakFd !== undefined) {
          fs.closeSync(bakFd);
        }
      }
      fs.renameSync(bakTmpPath, bakPath);
    } catch {
      if (fs.existsSync(bakTmpPath)) {
        try {
          fs.unlinkSync(bakTmpPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }

  fs.renameSync(tmpPath, targetPath);
}

function cleanupStaleTempFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  try {
    const entries = fs.readdirSync(dirPath);
    for (const entry of entries) {
      if (entry.endsWith('.tmp') && entry.startsWith('.')) {
        try {
          fs.unlinkSync(path.join(dirPath, entry));
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }
}

class PrintexStorageManager {
  constructor(app) {
    this.app = app;
    this.userConfigPath = path.join(app.getPath('userData'), 'printex-config.json');
    this.defaultDataFolder = getDefaultLocalDataFolder(app);
    this.config = this.loadLocalConfig();
    ensureDirSync(this.getDataFolderPath());
    ensureDirSync(this.getAttachmentsFolderPath());
    cleanupStaleTempFiles(this.getDataFolderPath());
    cleanupStaleTempFiles(this.getAttachmentsFolderPath());
  }

  loadLocalConfig() {
    try {
      if (fs.existsSync(this.userConfigPath)) {
        const raw = fs.readFileSync(this.userConfigPath, 'utf8');
        const parsed = JSON.parse(raw);
        return {
          dataFolderPath: parsed.dataFolderPath || this.defaultDataFolder,
          isReadOnlyMode: Boolean(parsed.isReadOnlyMode),
          lastPrintedFolderPath:
            typeof parsed.lastPrintedFolderPath === 'string'
              ? parsed.lastPrintedFolderPath
              : '',
          lastBackupFolderPath:
            typeof parsed.lastBackupFolderPath === 'string'
              ? parsed.lastBackupFolderPath
              : '',
        };
      }
    } catch {
      // fall back to default
    }
    return {
      dataFolderPath: this.defaultDataFolder,
      isReadOnlyMode: false,
      lastPrintedFolderPath: '',
      lastBackupFolderPath: '',
    };
  }

  saveLocalConfig() {
    const buf = Buffer.from(JSON.stringify(this.config, null, 2), 'utf8');
    atomicWriteBuffer(this.userConfigPath, buf);
  }

  getDataFolderPath() {
    return this.config.dataFolderPath || this.defaultDataFolder;
  }

  getDataFilePath() {
    return path.join(this.getDataFolderPath(), 'data.json');
  }

  getAttachmentsFolderPath() {
    return path.join(this.getDataFolderPath(), 'attachments');
  }

  getSafetyBackupsDir() {
    const dir = path.join(this.app.getPath('userData'), 'safety-backups');
    ensureDirSync(dir);
    return dir;
  }

  getDefaultPrintedFolderPath() {
    const printedDir = path.join(this.getDataFolderPath(), 'printed');
    ensureDirSync(printedDir);
    return printedDir;
  }

  getLastPrintedFolderPath() {
    const candidate = this.config.lastPrintedFolderPath;
    if (candidate && typeof candidate === 'string') {
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          return candidate;
        }
      } catch {
        // fall back to default printed folder
      }
    }
    return this.getDefaultPrintedFolderPath();
  }

  setLastPrintedFolderPath(folderPath) {
    if (!folderPath || typeof folderPath !== 'string') return;
    try {
      const resolved = path.resolve(folderPath);
      this.config.lastPrintedFolderPath = resolved;
      this.saveLocalConfig();
    } catch {
      // ignore invalid path save
    }
  }

  getLastBackupFolderPath() {
    const candidate = this.config.lastBackupFolderPath;
    if (candidate && typeof candidate === 'string') {
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          return candidate;
        }
      } catch {
        // fall back
      }
    }
    return '';
  }

  setLastBackupFolderPath(folderPath) {
    if (!folderPath || typeof folderPath !== 'string') return;
    try {
      const resolved = path.resolve(folderPath);
      this.config.lastBackupFolderPath = resolved;
      this.saveLocalConfig();
    } catch {
      // ignore
    }
  }

  getInfo() {
    const dataFolderPath = this.getDataFolderPath();
    let hijackStatus = { hijacked: false, reason: '' };
    try {
      const { isHijackedDataPath } = require('./backup.cjs');
      hijackStatus = isHijackedDataPath(dataFolderPath, this.app);
    } catch {
      // ignore
    }
    return {
      isElectron: true,
      dataFolderPath,
      dataFilePath: this.getDataFilePath(),
      isReadOnlyMode: Boolean(this.config.isReadOnlyMode),
      isHijackedPath: hijackStatus.hijacked,
      hijackedReason: hijackStatus.reason,
      lastBackupFolderPath: this.getLastBackupFolderPath(),
    };
  }

  loadDatabase() {
    const dataPath = this.getDataFilePath();
    const bakPath = `${dataPath}.bak`;

    const tryParse = (filePath) => {
      if (!fs.existsSync(filePath)) return null;
      const raw = fs.readFileSync(filePath, 'utf8');
      if (!raw || !raw.trim()) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.people) || !parsed.settings) {
        return null;
      }
      return parsed;
    };

    let recoveredFromBackup = false;
    let db = null;

    try {
      db = tryParse(dataPath);
    } catch {
      db = null;
    }

    if (!db) {
      try {
        db = tryParse(bakPath);
        if (db) {
          recoveredFromBackup = true;
          const buf = Buffer.from(JSON.stringify(db, null, 2), 'utf8');
          atomicWriteBuffer(dataPath, buf);
        }
      } catch {
        db = null;
      }
    }

    if (!db) {
      db = createDefaultDatabase(this.getDataFolderPath());
      const buf = Buffer.from(JSON.stringify(db, null, 2), 'utf8');
      atomicWriteBuffer(dataPath, buf);
    }

    const defaultSettings = createDefaultDatabase(this.getDataFolderPath()).settings;
    db.settings = {
      ...defaultSettings,
      ...db.settings,
      letterhead: {
        ...defaultSettings.letterhead,
        ...(db.settings && db.settings.letterhead ? db.settings.letterhead : {}),
      },
      dataFolderPath: this.getDataFolderPath(),
    };

    return {
      database: db,
      recoveredFromBackup,
      info: this.getInfo(),
    };
  }

  saveDatabase(nextDb) {
    if (this.config.isReadOnlyMode) {
      throw new Error('التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن حفظ تعديلات.');
    }

    const dataPath = this.getDataFilePath();
    const payload = {
      ...nextDb,
      schemaVersion: SCHEMA_VERSION,
      lastModified: new Date().toISOString(),
      settings: {
        ...nextDb.settings,
        dataFolderPath: this.getDataFolderPath(),
      },
    };

    const jsonString = JSON.stringify(payload, null, 2);
    // Verify serialization succeeded cleanly before touching disk
    JSON.parse(jsonString);
    atomicWriteBuffer(dataPath, Buffer.from(jsonString, 'utf8'));

    return {
      savedAt: payload.lastModified,
      info: this.getInfo(),
    };
  }

  saveAttachment({ fileName, base64Data }) {
    if (this.config.isReadOnlyMode) {
      throw new Error('التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن إرفاق ملفات.');
    }

    const attachmentsDir = this.getAttachmentsFolderPath();
    ensureDirSync(attachmentsDir);

    const safeName = path
      .basename(fileName || 'attachment.jpg')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;
    const targetPath = path.resolve(attachmentsDir, uniqueName);

    if (!targetPath.startsWith(path.resolve(attachmentsDir))) {
      throw new Error('مسار مرفق غير صالح.');
    }

    const cleanBase64 = base64Data.includes(',')
      ? base64Data.split(',')[1]
      : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    atomicWriteBuffer(targetPath, buffer);

    return {
      relativePath: path.posix.join('attachments', uniqueName),
      sizeBytes: buffer.length,
    };
  }

  readAttachment(relativePath) {
    const dataDir = path.resolve(this.getDataFolderPath());
    const normalizedRel = String(relativePath || '').replace(/\\/g, '/');
    const targetPath = path.resolve(dataDir, normalizedRel);

    if (!targetPath.startsWith(dataDir) || !fs.existsSync(targetPath)) {
      return null;
    }

    const buffer = fs.readFileSync(targetPath);
    const ext = path.extname(targetPath).toLowerCase();
    const mimeType =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';

    return `data:${mimeType};base64,${buffer.toString('base64')}`;
  }

  setDataFolderPath(newFolderPath) {
    if (!newFolderPath || typeof newFolderPath !== 'string') {
      throw new Error('مسار المجلد غير صالح.');
    }
    const resolved = path.resolve(newFolderPath);
    ensureDirSync(resolved);
    ensureDirSync(path.join(resolved, 'attachments'));
    this.config.dataFolderPath = resolved;
    this.saveLocalConfig();
    return this.getInfo();
  }

  setReadOnlyMode(isReadOnly) {
    this.config.isReadOnlyMode = Boolean(isReadOnly);
    this.saveLocalConfig();
    return this.getInfo();
  }
}

module.exports = {
  PrintexStorageManager,
  createDefaultDatabase,
  atomicWriteBuffer,
};
