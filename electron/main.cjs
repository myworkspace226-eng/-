const { app, BrowserWindow, ipcMain, dialog, Menu, session } = require('electron');
const fs = require('fs');
const path = require('path');
const { PrintexStorageManager, atomicWriteBuffer } = require('./storage.cjs');

let mainWindow = null;
let storageManager = null;
let isPrintBusy = false;

const ALLOWED_FORM_IDS = new Set(['applicant', 'approval', 'start']);
const SAFE_RECORD_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function isAllowedAppNavigation(targetUrl, devUrl, distIndexPath) {
  try {
    if (devUrl && targetUrl.startsWith(devUrl)) {
      return true;
    }
    const parsed = new URL(targetUrl);
    if (parsed.protocol === 'file:') {
      const targetFile = path.resolve(decodeURIComponent(parsed.pathname));
      const normalizedTarget =
        process.platform === 'win32' && targetFile.startsWith('\\')
          ? targetFile.slice(1)
          : targetFile;
      if (
        path.resolve(normalizedTarget).toLowerCase() ===
        distIndexPath.toLowerCase()
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function createWindow() {
  Menu.setApplicationMenu(null);

  const buildIcon = path.join(__dirname, '..', 'build', 'icon.png');
  const distIcon = path.join(
    __dirname,
    '..',
    'dist',
    'assets',
    'aistudio',
    'logo.png_cd30aedc.png'
  );
  const publicIcon = path.join(
    __dirname,
    '..',
    'public',
    'assets',
    'aistudio',
    'logo.png_cd30aedc.png'
  );
  const iconPath = fs.existsSync(buildIcon)
    ? buildIcon
    : fs.existsSync(distIcon)
      ? distIcon
      : publicIcon;

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1100,
    minHeight: 720,
    title: 'نظام التعيينات – PRINTEX',
    icon: iconPath,
    backgroundColor: '#F1F5F9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Security hardening: block opening any external links or popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const distIndexPath = path.resolve(__dirname, '..', 'dist', 'index.html');

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppNavigation(targetUrl, devUrl, distIndexPath)) {
      event.preventDefault();
    }
  });

  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(distIndexPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function createHiddenPrintWindow(formId, recordId) {
  if (!ALLOWED_FORM_IDS.has(formId) || !SAFE_RECORD_ID_RE.test(recordId)) {
    throw new Error('معرّف النموذج أو السجل غير صالح للطباعة.');
  }

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const distIndexPath = path.resolve(__dirname, '..', 'dist', 'index.html');

  const printWin = new BrowserWindow({
    show: false,
    width: 794,
    height: 1123,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  printWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  printWin.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppNavigation(targetUrl, devUrl, distIndexPath)) {
      event.preventDefault();
    }
  });

  const hashRoute = `/print/${formId}/${encodeURIComponent(recordId)}`;
  if (devUrl) {
    const urlObj = new URL(devUrl);
    urlObj.hash = `#${hashRoute}`;
    await printWin.loadURL(urlObj.toString());
  } else {
    await printWin.loadFile(distIndexPath, { hash: hashRoute });
  }

  const readyState = await printWin.webContents.executeJavaScript(
    `new Promise((resolve) => {
      const deadline = Date.now() + 12000;
      const check = async () => {
        const errEl = document.querySelector('[data-print-error="true"]');
        if (errEl) {
          resolve({
            ok: false,
            error: errEl.getAttribute('data-error-message') || 'تعذر تجهيز النموذج للطباعة.',
          });
          return;
        }
        const readyEl = document.querySelector('[data-print-ready="true"]');
        if (readyEl) {
          try {
            await document.fonts.ready;
            const imgs = Array.from(document.querySelectorAll('img'));
            await Promise.all(
              imgs.map((img) => {
                if (img.complete) return Promise.resolve();
                return new Promise((res) => {
                  const timer = setTimeout(res, 3000);
                  img.addEventListener('load', () => { clearTimeout(timer); res(); }, { once: true });
                  img.addEventListener('error', () => { clearTimeout(timer); res(); }, { once: true });
                });
              })
            );
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve({ ok: Boolean(document.querySelector('[data-print-ready="true"]')) });
              });
            });
            return;
          } catch {
            resolve({ ok: true });
            return;
          }
        }
        if (Date.now() > deadline) {
          resolve({ ok: false, error: 'انتهت مهلة تجهيز النموذج للطباعة.' });
          return;
        }
        setTimeout(check, 50);
      };
      check();
    });`,
    true
  );

  if (!readyState || !readyState.ok) {
    throw new Error(
      (readyState && readyState.error) || 'تعذر تجهيز النموذج للطباعة.'
    );
  }

  return printWin;
}

app.whenReady().then(() => {
  // Deny all browser permission requests (camera, mic, geolocation, notifications, etc.)
  if (session.defaultSession) {
    session.defaultSession.setPermissionRequestHandler(
      (_webContents, _permission, callback) => {
        callback(false);
      }
    );
  }

  storageManager = new PrintexStorageManager(app);

  // Explicit named IPC channels only
  ipcMain.handle('storage:get-info', () => storageManager.getInfo());
  ipcMain.handle('storage:load', () => storageManager.loadDatabase());
  ipcMain.handle('storage:save', (_event, db) => {
    if (!db || typeof db !== 'object' || !Array.isArray(db.people)) {
      throw new Error('بيانات غير صالحة للحفظ.');
    }
    return storageManager.saveDatabase(db);
  });
  ipcMain.handle('storage:save-attachment', (_event, payload) => {
    if (
      !payload ||
      typeof payload.fileName !== 'string' ||
      typeof payload.base64Data !== 'string'
    ) {
      throw new Error('بيانات المرفق غير صالحة.');
    }
    return storageManager.saveAttachment(payload);
  });
  ipcMain.handle('storage:read-attachment', (_event, relativePath) => {
    if (typeof relativePath !== 'string') return null;
    return storageManager.readAttachment(relativePath);
  });
  ipcMain.handle('storage:set-data-folder', (_event, folderPath) => {
    if (typeof folderPath !== 'string') {
      throw new Error('مسار المجلد غير صالح.');
    }
    return storageManager.setDataFolderPath(folderPath);
  });
  ipcMain.handle('storage:set-readonly', (_event, isReadOnly) =>
    storageManager.setReadOnlyMode(Boolean(isReadOnly))
  );
  ipcMain.handle('dialog:select-folder', async (_event, title) => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: typeof title === 'string' && title ? title : 'اختر المجلد',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('print:form', async (_event, payload) => {
    if (isPrintBusy) {
      return {
        status: 'busy',
        message: 'توجد عملية طباعة جارية حاليًا. يرجى الانتظار حتى تنتهي.',
      };
    }

    const formId = payload && typeof payload.formId === 'string' ? payload.formId : '';
    const recordId =
      payload && typeof payload.recordId === 'string' ? payload.recordId : '';

    isPrintBusy = true;
    let printWin = null;
    try {
      printWin = await createHiddenPrintWindow(formId, recordId);

      const printers = await printWin.webContents.getPrintersAsync();
      if (!Array.isArray(printers) || printers.length === 0) {
        return {
          status: 'error',
          message: 'لا توجد طابعة متاحة. تأكد من توصيل الطابعة أو اختر حفظ PDF',
        };
      }

      const printOutcome = await new Promise((resolve) => {
        printWin.webContents.print(
          {
            silent: false,
            printBackground: true,
            pageSize: 'A4',
            margins: { marginType: 'none' },
          },
          (success, failureReason) => {
            if (success) {
              resolve({ status: 'printed' });
              return;
            }
            const reason = String(failureReason || '').toLowerCase();
            if (reason.includes('cancel')) {
              resolve({ status: 'canceled' });
              return;
            }
            resolve({
              status: 'error',
              message: 'لا توجد طابعة متاحة. تأكد من توصيل الطابعة أو اختر حفظ PDF',
            });
          }
        );
      });

      return printOutcome;
    } catch (err) {
      const msg = err && typeof err.message === 'string' ? err.message.trim() : '';
      const isCleanArabicMessage = /^[\u0600-\u06FF\s0-9.:،؛؟\-–()]+$/.test(msg);
      return {
        status: 'error',
        message: isCleanArabicMessage
          ? msg
          : 'لا توجد طابعة متاحة. تأكد من توصيل الطابعة أو اختر حفظ PDF',
      };
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        printWin.close();
      }
      isPrintBusy = false;
    }
  });

  ipcMain.handle('print:export-pdf', async (_event, payload) => {
    if (isPrintBusy) {
      return {
        status: 'busy',
        message: 'توجد عملية طباعة أو تصدير جارية حاليًا. يرجى الانتظار.',
      };
    }

    const formId = payload && typeof payload.formId === 'string' ? payload.formId : '';
    const recordId =
      payload && typeof payload.recordId === 'string' ? payload.recordId : '';
    const rawFileName =
      payload && typeof payload.suggestedFileName === 'string'
        ? payload.suggestedFileName
        : `PRINTEX-${formId}.pdf`;
    const safeFileName = path
      .basename(rawFileName)
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, '-');
    const normalizedFileName = safeFileName.toLowerCase().endsWith('.pdf')
      ? safeFileName
      : `${safeFileName}.pdf`;

    isPrintBusy = true;
    let printWin = null;
    try {
      const defaultDir = storageManager.getLastPrintedFolderPath();
      const saveResult = await dialog.showSaveDialog(mainWindow, {
        title: 'حفظ النموذج بصيغة PDF',
        defaultPath: path.join(defaultDir, normalizedFileName),
        filters: [{ name: 'ملفات PDF', extensions: ['pdf'] }],
      });

      if (saveResult.canceled || !saveResult.filePath) {
        return { status: 'canceled' };
      }

      printWin = await createHiddenPrintWindow(formId, recordId);

      const pdfBuffer = await printWin.webContents.printToPDF({
        pageSize: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });

      atomicWriteBuffer(saveResult.filePath, pdfBuffer);
      storageManager.setLastPrintedFolderPath(path.dirname(saveResult.filePath));

      return {
        status: 'saved',
        filePath: saveResult.filePath,
      };
    } catch {
      return {
        status: 'error',
        message: 'تعذر حفظ ملف PDF. تأكد من صلاحيات المجلد المختار وأعد المحاولة.',
      };
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        printWin.close();
      }
      isPrintBusy = false;
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
