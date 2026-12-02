const { app, BrowserWindow, ipcMain, dialog, Menu, session } = require('electron');
const fs = require('fs');
const path = require('path');
const { PrintexStorageManager } = require('./storage.cjs');

let mainWindow = null;
let storageManager = null;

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
    try {
      if (devUrl && targetUrl.startsWith(devUrl)) {
        return;
      }
      const parsed = new URL(targetUrl);
      if (parsed.protocol === 'file:') {
        const targetFile = path.resolve(decodeURIComponent(parsed.pathname));
        // On Windows file URL pathname starts with /C:/...
        const normalizedTarget =
          process.platform === 'win32' && targetFile.startsWith('\\')
            ? targetFile.slice(1)
            : targetFile;
        if (
          path.resolve(normalizedTarget).toLowerCase() ===
          distIndexPath.toLowerCase()
        ) {
          return;
        }
      }
    } catch {
      // deny malformed URLs
    }
    event.preventDefault();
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
