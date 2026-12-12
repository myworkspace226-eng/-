const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { createDefaultDatabase, atomicWriteBuffer } = require('./storage.cjs');

const MAX_AUTO_BACKUPS = 14;
const MAX_INSPECT_ZIP_BYTES = 500 * 1024 * 1024;
const SAFE_WIPE_KEYWORD = 'امسح';

const HIJACKED_SEGMENT_EXACT = new Set([
  'onedrive',
  'desktop',
  'documents',
  'pictures',
  'dropbox',
  'google drive',
  'googledrive',
  'icloud',
  'icloud drive',
  'سطح المكتب',
  'المستندات',
  'الصور',
]);

function isHijackedDataPath(targetPath, appInstance = null) {
  if (!targetPath || typeof targetPath !== 'string') {
    return { hijacked: false, reason: '' };
  }

  const resolved = path.resolve(targetPath);
  const normalizedSlashes = resolved.replace(/\\/g, '/');
  const segments = normalizedSlashes
    .split('/')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  for (const seg of segments) {
    if (seg === 'onedrive' || seg.startsWith('onedrive ') || seg.startsWith('onedrive-')) {
      return {
        hijacked: true,
        reason: 'المسار يقع داخل مجلد OneDrive المعرض للمزامنة والتعارض.',
      };
    }
    if (HIJACKED_SEGMENT_EXACT.has(seg)) {
      return {
        hijacked: true,
        reason: `المسار يقع داخل مجلد (${seg}) المعرض للمزامنة التلقائية عبر OneDrive.`,
      };
    }
  }

  if (appInstance && typeof appInstance.getPath === 'function') {
    const riskyKeys = [
      { key: 'desktop', label: 'سطح المكتب (Desktop)' },
      { key: 'documents', label: 'المستندات (Documents)' },
      { key: 'pictures', label: 'الصور (Pictures)' },
    ];
    for (const item of riskyKeys) {
      try {
        const riskyDir = path.resolve(appInstance.getPath(item.key));
        const cmpResolved =
          process.platform === 'win32' ? resolved.toLowerCase() : resolved;
        const cmpRisky =
          process.platform === 'win32' ? riskyDir.toLowerCase() : riskyDir;
        if (
          cmpResolved === cmpRisky ||
          cmpResolved.startsWith(cmpRisky + path.sep.toLowerCase()) ||
          cmpResolved.startsWith(cmpRisky + '/')
        ) {
          return {
            hijacked: true,
            reason: `المسار يقع داخل مجلد ${item.label} المعرض لمزامنة OneDrive.`,
          };
        }
      } catch {
        // ignore if Electron path unavailable in headless test
      }
    }
  }

  return { hijacked: false, reason: '' };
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

function getLocalDateISO(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function computeDatabaseCounts(db) {
  return {
    people: Array.isArray(db?.people) ? db.people.length : 0,
    applications: Array.isArray(db?.applications) ? db.applications.length : 0,
    employmentPeriods: Array.isArray(db?.employmentPeriods)
      ? db.employmentPeriods.length
      : 0,
    auditLogs: Array.isArray(db?.auditLogs) ? db.auditLogs.length : 0,
  };
}

function validateSafeZipEntryName(rawEntryName) {
  const name = String(rawEntryName || '');
  if (!name || name.includes('\0')) {
    return { valid: false, reason: 'اسم ملف غير صالح داخل الأرشيف.' };
  }
  const slashNorm = name.replace(/\\/g, '/');
  if (
    slashNorm.startsWith('/') ||
    /^[a-zA-Z]:/.test(slashNorm) ||
    slashNorm.split('/').includes('..')
  ) {
    return {
      valid: false,
      reason: `تم رفض مسار غير آمن داخل ملف النسخة الاحتياطية: ${name}`,
    };
  }
  return { valid: true, normalized: slashNorm };
}

function isNestedPath(parentCandidate, childCandidate) {
  const p = path.resolve(parentCandidate);
  const c = path.resolve(childCandidate);
  const pCmp = process.platform === 'win32' ? p.toLowerCase() : p;
  const cCmp = process.platform === 'win32' ? c.toLowerCase() : c;
  return (
    cCmp === pCmp ||
    cCmp.startsWith(pCmp + path.sep) ||
    cCmp.startsWith(pCmp + '/')
  );
}

function listAttachmentFiles(attachmentsDir) {
  if (!fs.existsSync(attachmentsDir)) return [];
  const entries = fs.readdirSync(attachmentsDir, { withFileTypes: true });
  return entries
    .filter(
      (entry) =>
        entry.isFile() &&
        !entry.name.startsWith('.') &&
        !entry.name.endsWith('.tmp')
    )
    .map((entry) => {
      const fullPath = path.join(attachmentsDir, entry.name);
      const stat = fs.statSync(fullPath);
      return {
        name: entry.name,
        fullPath,
        sizeBytes: stat.size,
      };
    });
}

function createBackupZip(storageManager, targetFolderPath, options = {}) {
  if (!targetFolderPath || typeof targetFolderPath !== 'string') {
    throw new Error('يرجى اختيار مجلد صالح لحفظ النسخة الاحتياطية.');
  }

  const resolvedTargetDir = path.resolve(targetFolderPath);
  if (!fs.existsSync(resolvedTargetDir)) {
    fs.mkdirSync(resolvedTargetDir, { recursive: true });
  }
  if (!fs.statSync(resolvedTargetDir).isDirectory()) {
    throw new Error('المسار المختار ليس مجلدًا صالحًا.');
  }

  const loaded = storageManager.loadDatabase();
  const db = loaded.database;
  const counts = computeDatabaseCounts(db);
  const exportedAt = new Date().toISOString();

  const attachmentsDir = storageManager.getAttachmentsFolderPath();
  const attachmentFiles = listAttachmentFiles(attachmentsDir);

  const fileName =
    options.fixedFileName ||
    `PRINTEX-Backup-${getLocalTimestampForFile()}.zip`;
  const zipFilePath = path.join(resolvedTargetDir, fileName);

  const zip = new AdmZip();
  zip.addFile('data.json', Buffer.from(JSON.stringify(db, null, 2), 'utf8'));
  zip.addFile(
    'settings.json',
    Buffer.from(JSON.stringify(db.settings || {}, null, 2), 'utf8')
  );
  const trashItems = Array.isArray(db?.trash) ? db.trash : [];
  const trashSummary = trashItems.map((item) => {
    const periods = Array.isArray(item?.payload?.employmentPeriods)
      ? item.payload.employmentPeriods
      : [];
    const employeeCodes = periods
      .map((p) => Number(p?.employeeCode))
      .filter((c) => Number.isInteger(c) && c > 0);
    return {
      id: item?.id || '',
      kind: item?.kind || '',
      sourceId: item?.sourceId || '',
      deletedAt: item?.deletedAt || '',
      employeeCodes,
    };
  });

  zip.addFile(
    'manifest.json',
    Buffer.from(
      JSON.stringify(
        {
          appId: 'com.printex.hr',
          version: '1.8.1',
          exportedAt,
          counts,
          trashCount: trashSummary.length,
          trash: trashSummary,
          attachmentCount: attachmentFiles.length,
        },
        null,
        2
      ),
      'utf8'
    )
  );

  for (const att of attachmentFiles) {
    const content = fs.readFileSync(att.fullPath);
    zip.addFile(`attachments/${att.name}`, content);
  }

  const zipBuffer = zip.toBuffer();
  atomicWriteBuffer(zipFilePath, zipBuffer);

  const stat = fs.statSync(zipFilePath);
  if (!stat.isFile() || stat.size <= 0) {
    throw new Error('فشل التحقق من ملف النسخة الاحتياطية بعد إنشائه.');
  }

  if (!options.isAuto && !options.isSafety) {
    storageManager.setLastBackupFolderPath(resolvedTargetDir);
  }

  return {
    filePath: zipFilePath,
    fileName,
    counts,
    attachmentCount: attachmentFiles.length,
    sizeBytes: stat.size,
  };
}

function inspectBackupZip(zipFilePath) {
  const emptyCounts = {
    people: 0,
    applications: 0,
    employmentPeriods: 0,
    auditLogs: 0,
  };

  if (!zipFilePath || typeof zipFilePath !== 'string') {
    return {
      valid: false,
      zipFilePath: '',
      counts: emptyCounts,
      attachmentCount: 0,
      error: 'يرجى اختيار ملف نسخة احتياطية (ZIP).',
    };
  }

  const resolvedZip = path.resolve(zipFilePath);
  if (!fs.existsSync(resolvedZip)) {
    return {
      valid: false,
      zipFilePath: resolvedZip,
      counts: emptyCounts,
      attachmentCount: 0,
      error: 'ملف النسخة الاحتياطية المختار غير موجود.',
    };
  }

  const stat = fs.statSync(resolvedZip);
  if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_INSPECT_ZIP_BYTES) {
    return {
      valid: false,
      zipFilePath: resolvedZip,
      counts: emptyCounts,
      attachmentCount: 0,
      error: 'حجم ملف النسخة الاحتياطية غير صالح أو فارغ.',
    };
  }

  try {
    const zip = new AdmZip(resolvedZip);
    const entries = zip.getEntries();

    let dataEntry = null;
    let settingsEntry = null;
    let manifestEntry = null;
    let attachmentCount = 0;

    for (const entry of entries) {
      const check = validateSafeZipEntryName(entry.entryName);
      if (!check.valid) {
        return {
          valid: false,
          zipFilePath: resolvedZip,
          counts: emptyCounts,
          attachmentCount: 0,
          error: check.reason,
        };
      }
      if (entry.isDirectory) continue;

      const norm = check.normalized;
      if (norm === 'data.json') {
        dataEntry = entry;
      } else if (norm === 'settings.json') {
        settingsEntry = entry;
      } else if (norm === 'manifest.json') {
        manifestEntry = entry;
      } else if (norm.startsWith('attachments/')) {
        const rel = norm.slice('attachments/'.length);
        if (!rel || rel.includes('/')) {
          return {
            valid: false,
            zipFilePath: resolvedZip,
            counts: emptyCounts,
            attachmentCount: 0,
            error: `بنية مجلد المرفقات غير صالحة داخل النسخة الاحتياطية: ${norm}`,
          };
        }
        attachmentCount += 1;
      }
    }

    if (!dataEntry) {
      return {
        valid: false,
        zipFilePath: resolvedZip,
        counts: emptyCounts,
        attachmentCount: 0,
        error: 'ملف النسخة الاحتياطية لا يحتوي على قاعدة البيانات (data.json).',
      };
    }

    const parsedDb = JSON.parse(dataEntry.getData().toString('utf8'));
    if (
      !parsedDb ||
      !Array.isArray(parsedDb.people) ||
      !Array.isArray(parsedDb.applications) ||
      !Array.isArray(parsedDb.employmentPeriods) ||
      !parsedDb.settings ||
      typeof parsedDb.settings !== 'object'
    ) {
      return {
        valid: false,
        zipFilePath: resolvedZip,
        counts: emptyCounts,
        attachmentCount: 0,
        error: 'بنية قاعدة البيانات داخل النسخة الاحتياطية غير صالحة أو تالفة.',
      };
    }

    if (settingsEntry) {
      JSON.parse(settingsEntry.getData().toString('utf8'));
    }

    let exportedAt = parsedDb.lastModified || undefined;
    if (manifestEntry) {
      try {
        const manifest = JSON.parse(manifestEntry.getData().toString('utf8'));
        if (typeof manifest?.exportedAt === 'string') {
          exportedAt = manifest.exportedAt;
        }
      } catch {
        // optional manifest parse ignore
      }
    }

    return {
      valid: true,
      zipFilePath: resolvedZip,
      exportedAt,
      counts: computeDatabaseCounts(parsedDb),
      attachmentCount,
    };
  } catch (err) {
    return {
      valid: false,
      zipFilePath: resolvedZip,
      counts: emptyCounts,
      attachmentCount: 0,
      error:
        err instanceof Error
          ? `تعذر قراءة ملف النسخة الاحتياطية: ${err.message}`
          : 'ملف النسخة الاحتياطية تالف أو غير مدعوم.',
    };
  }
}

function restoreBackupZip(storageManager, { zipFilePath, restoreAsReadOnly }) {
  const inspection = inspectBackupZip(zipFilePath);
  if (!inspection.valid) {
    throw new Error(inspection.error || 'ملف النسخة الاحتياطية غير صالح.');
  }

  // 1) Mandatory safety backup of current data BEFORE modifying active folder
  const safetyDir = storageManager.getSafetyBackupsDir();
  const safetyResult = createBackupZip(storageManager, safetyDir, {
    fixedFileName: `PRINTEX-PreRestore-${getLocalTimestampForFile()}.zip`,
    isSafety: true,
  });

  const zip = new AdmZip(inspection.zipFilePath);
  const entries = zip.getEntries();

  const dataEntry = entries.find((e) => !e.isDirectory && e.entryName.replace(/\\/g, '/') === 'data.json');
  const settingsEntry = entries.find((e) => !e.isDirectory && e.entryName.replace(/\\/g, '/') === 'settings.json');

  const parsedDb = JSON.parse(dataEntry.getData().toString('utf8'));
  if (settingsEntry) {
    const parsedSettings = JSON.parse(settingsEntry.getData().toString('utf8'));
    if (parsedSettings && typeof parsedSettings === 'object') {
      parsedDb.settings = {
        ...parsedSettings,
        ...(parsedDb.settings || {}),
      };
    }
  }

  const activeFolder = storageManager.getDataFolderPath();
  const defaults = createDefaultDatabase(activeFolder).settings;
  parsedDb.settings = {
    ...defaults,
    ...(parsedDb.settings || {}),
    letterhead: {
      ...defaults.letterhead,
      ...(parsedDb.settings && parsedDb.settings.letterhead
        ? parsedDb.settings.letterhead
        : {}),
    },
    dataFolderPath: activeFolder,
  };

  // 2) Replace attachments inside active data folder safely
  const attachmentsDir = path.resolve(storageManager.getAttachmentsFolderPath());
  if (!fs.existsSync(attachmentsDir)) {
    fs.mkdirSync(attachmentsDir, { recursive: true });
  }
  const existingAtts = listAttachmentFiles(attachmentsDir);
  for (const att of existingAtts) {
    fs.unlinkSync(att.fullPath);
  }

  for (const entry of entries) {
    if (entry.isDirectory) continue;
    const norm = entry.entryName.replace(/\\/g, '/');
    if (!norm.startsWith('attachments/')) continue;
    const fileName = norm.slice('attachments/'.length);
    if (!fileName || fileName.includes('/') || fileName.includes('..')) {
      throw new Error(`تم رفض مسار مرفق غير آمن: ${entry.entryName}`);
    }
    const targetAttPath = path.resolve(attachmentsDir, fileName);
    if (!targetAttPath.startsWith(attachmentsDir + path.sep)) {
      throw new Error(`تم رفض كتابة مرفق خارج مجلد المرفقات: ${entry.entryName}`);
    }
    atomicWriteBuffer(targetAttPath, entry.getData());
  }

  // 3) Write restored database and apply chosen mode (Primary vs ReadOnly)
  const dataPath = storageManager.getDataFilePath();
  atomicWriteBuffer(dataPath, Buffer.from(JSON.stringify(parsedDb, null, 2), 'utf8'));

  storageManager.setReadOnlyMode(Boolean(restoreAsReadOnly));
  const loadResult = storageManager.loadDatabase();

  return {
    ...loadResult,
    safetyBackupPath: safetyResult.filePath,
  };
}

function moveDataFolder(storageManager, destinationFolderPath, appInstance = null) {
  const currentInfo = storageManager.getInfo();
  if (currentInfo.isReadOnlyMode) {
    throw new Error('نقل مجلد البيانات معطّل في وضع القراءة فقط (نسخة للاطلاع).');
  }
  if (!destinationFolderPath || typeof destinationFolderPath !== 'string') {
    throw new Error('يرجى اختيار مسار مجلد وجهة صالح.');
  }

  const sourceFolder = path.resolve(storageManager.getDataFolderPath());
  const destFolder = path.resolve(destinationFolderPath);

  const cmpSrc =
    process.platform === 'win32' ? sourceFolder.toLowerCase() : sourceFolder;
  const cmpDest =
    process.platform === 'win32' ? destFolder.toLowerCase() : destFolder;

  if (cmpSrc === cmpDest) {
    throw new Error('المجلد المختار هو نفسه مجلد البيانات الحالي.');
  }
  if (isNestedPath(sourceFolder, destFolder) || isNestedPath(destFolder, sourceFolder)) {
    throw new Error('لا يمكن أن يكون المجلد الجديد داخل المجلد القديم أو يحتوي عليه.');
  }

  const hijackCheck = isHijackedDataPath(destFolder, appInstance);
  if (hijackCheck.hijacked) {
    throw new Error(
      `ممنوع اختيار هذا المسار: ${hijackCheck.reason} اختر مجلدًا محليًا مباشرًا مثل C:\\PrintexHR أو D:\\PrintexHR.`
    );
  }

  const sourceLoad = storageManager.loadDatabase();
  const expectedCounts = computeDatabaseCounts(sourceLoad.database);

  const destAttachmentsDir = path.join(destFolder, 'attachments');
  fs.mkdirSync(destFolder, { recursive: true });
  fs.mkdirSync(destAttachmentsDir, { recursive: true });

  // Verify write permission at destination before copying
  const probeFile = path.join(destFolder, `.write-test-${process.pid}.tmp`);
  fs.writeFileSync(probeFile, 'ok');
  fs.unlinkSync(probeFile);

  const nextDbPayload = {
    ...sourceLoad.database,
    settings: {
      ...sourceLoad.database.settings,
      dataFolderPath: destFolder,
    },
  };
  const destDataFile = path.join(destFolder, 'data.json');
  atomicWriteBuffer(
    destDataFile,
    Buffer.from(JSON.stringify(nextDbPayload, null, 2), 'utf8')
  );

  const srcBakFile = `${storageManager.getDataFilePath()}.bak`;
  if (fs.existsSync(srcBakFile)) {
    atomicWriteBuffer(`${destDataFile}.bak`, fs.readFileSync(srcBakFile));
  }

  const srcAttachments = listAttachmentFiles(storageManager.getAttachmentsFolderPath());
  for (const att of srcAttachments) {
    const destAttPath = path.join(destAttachmentsDir, att.name);
    atomicWriteBuffer(destAttPath, fs.readFileSync(att.fullPath));
  }

  // Strict verification before switching active folder pointer
  const verifiedDb = JSON.parse(fs.readFileSync(destDataFile, 'utf8'));
  const destCounts = computeDatabaseCounts(verifiedDb);
  if (
    destCounts.people !== expectedCounts.people ||
    destCounts.applications !== expectedCounts.applications ||
    destCounts.employmentPeriods !== expectedCounts.employmentPeriods ||
    destCounts.auditLogs !== expectedCounts.auditLogs
  ) {
    throw new Error('فشل التحقق من تطابق السجلات بعد النسخ. تم الإبقاء على المسار القديم سليمًا.');
  }

  for (const att of srcAttachments) {
    const destAttPath = path.join(destAttachmentsDir, att.name);
    if (!fs.existsSync(destAttPath) || fs.statSync(destAttPath).size !== att.sizeBytes) {
      throw new Error(`فشل التحقق من نسخ المرفق: ${att.name}. تم الإبقاء على المسار القديم.`);
    }
  }

  const updatedInfo = storageManager.setDataFolderPath(destFolder);
  return {
    info: updatedInfo,
    previousFolderPath: sourceFolder,
    counts: destCounts,
    attachmentCount: srcAttachments.length,
    oldFolderNote: 'امسح المجلد القديم يدويًا من OneDrive وسلة محذوفاته',
  };
}

function wipeAllData(
  storageManager,
  { backupZipPath, confirmationText, acknowledged }
) {
  const currentInfo = storageManager.getInfo();
  if (currentInfo.isReadOnlyMode) {
    throw new Error('مسح البيانات معطّل تمامًا في وضع القراءة فقط (نسخة للاطلاع).');
  }

  if (String(confirmationText || '').trim() !== SAFE_WIPE_KEYWORD) {
    throw new Error(`يجب كتابة كلمة «${SAFE_WIPE_KEYWORD}» يدويًا لتأكيد المسح.`);
  }

  if (acknowledged !== true) {
    throw new Error('يجب تأكيد مربع «أفهم أن المسح نهائي» قبل المتابعة.');
  }

  if (!backupZipPath || typeof backupZipPath !== 'string') {
    throw new Error('القفل الإجباري: يجب إنشاء نسخة احتياطية ZIP قبل تنفيذ المسح.');
  }

  const dataFolder = storageManager.getDataFolderPath();
  if (isNestedPath(dataFolder, backupZipPath)) {
    throw new Error('يجب حفظ النسخة الاحتياطية خارج مجلد البيانات النشط قبل المسح.');
  }

  const zipInspection = inspectBackupZip(backupZipPath);
  if (!zipInspection.valid) {
    throw new Error(
      `النسخة الاحتياطية المطلوبة قبل المسح غير صالحة: ${zipInspection.error || ''}`
    );
  }

  // Delete ONLY data.json, data.json.bak, and files inside active attachments folder
  const dataPath = storageManager.getDataFilePath();
  const bakPath = `${dataPath}.bak`;
  if (fs.existsSync(dataPath)) fs.unlinkSync(dataPath);
  if (fs.existsSync(bakPath)) fs.unlinkSync(bakPath);

  const attachmentsDir = storageManager.getAttachmentsFolderPath();
  const attachments = listAttachmentFiles(attachmentsDir);
  for (const att of attachments) {
    fs.unlinkSync(att.fullPath);
  }

  // Re-initialize empty database cleanly
  const loadResult = storageManager.loadDatabase();
  return {
    loadResult,
    wipedAt: new Date().toISOString(),
  };
}

function runAutoDailyBackup(
  storageManager,
  { targetFolderPath, force = false } = {}
) {
  const info = storageManager.getInfo();
  if (info.isReadOnlyMode) {
    return { ran: false, skippedReason: 'readonly' };
  }

  const loaded = storageManager.loadDatabase();
  const db = loaded.database;

  if (!force && !db.settings.autoBackupEnabled) {
    return { ran: false, skippedReason: 'disabled' };
  }

  const folder = (targetFolderPath || db.settings.autoBackupFolderPath || '').trim();
  if (!folder) {
    return { ran: false, skippedReason: 'no_folder' };
  }

  const today = getLocalDateISO();
  if (!force && db.settings.lastAutoBackupDate === today) {
    return {
      ran: false,
      skippedReason: 'already_ran_today',
      backupDate: today,
    };
  }

  const resolvedDir = path.resolve(folder);
  const autoFileName = `PRINTEX-Auto-${today}.zip`;
  const created = createBackupZip(storageManager, resolvedDir, {
    fixedFileName: autoFileName,
    isAuto: true,
  });

  // Rotation: keep latest 14 auto backup ZIPs, delete older ones
  const autoPattern = /^PRINTEX-Auto-\d{4}-\d{2}-\d{2}.*\.zip$/i;
  const allAutoFiles = fs
    .readdirSync(resolvedDir, { withFileTypes: true })
    .filter((d) => d.isFile() && autoPattern.test(d.name))
    .map((d) => {
      const fullPath = path.join(resolvedDir, d.name);
      return {
        name: d.name,
        fullPath,
        mtimeMs: fs.statSync(fullPath).mtimeMs,
      };
    })
    .sort((a, b) => {
      const nameCmp = b.name.localeCompare(a.name);
      return nameCmp !== 0 ? nameCmp : b.mtimeMs - a.mtimeMs;
    });

  let deletedCount = 0;
  for (const oldFile of allAutoFiles.slice(MAX_AUTO_BACKUPS)) {
    try {
      fs.unlinkSync(oldFile.fullPath);
      deletedCount += 1;
    } catch {
      // ignore locked old file
    }
  }

  // Persist lastAutoBackupDate safely on disk
  storageManager.saveDatabase({
    ...db,
    settings: {
      ...db.settings,
      lastAutoBackupDate: today,
    },
  });

  return {
    ran: true,
    filePath: created.filePath,
    deletedCount,
    keptCount: Math.min(allAutoFiles.length, MAX_AUTO_BACKUPS),
    backupDate: today,
  };
}

module.exports = {
  isHijackedDataPath,
  createBackupZip,
  inspectBackupZip,
  restoreBackupZip,
  moveDataFolder,
  wipeAllData,
  runAutoDailyBackup,
  computeDatabaseCounts,
  MAX_AUTO_BACKUPS,
};
