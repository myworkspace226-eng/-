const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const { PrintexStorageManager } = require('./storage.cjs');

let mainWindow = null;
let storageManager = null;

function createWindow() {
  Menu.setApplicationMenu(null);

  const fs = require('fs');
  const distIcon = path.join(__dirname, '..', 'dist', 'assets', 'aistudio', 'logo.png_cd30aedc.png');
  const publicIcon = path.join(__dirname, '..', 'public', 'assets', 'aistudio', 'logo.png_cd30aedc.png');
  const iconPath = fs.existsSync(distIcon) ? distIcon : publicIcon;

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
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  storageManager = new PrintexStorageManager(app);

  ipcMain.handle('storage:get-info', () => storageManager.getInfo());
  ipcMain.handle('storage:load', () => storageManager.loadDatabase());
  ipcMain.handle('storage:save', (_event, db) => storageManager.saveDatabase(db));
  ipcMain.handle('storage:save-attachment', (_event, payload) =>
    storageManager.saveAttachment(payload)
  );
  ipcMain.handle('storage:read-attachment', (_event, relativePath) =>
    storageManager.readAttachment(relativePath)
  );
  ipcMain.handle('storage:set-data-folder', (_event, folderPath) =>
    storageManager.setDataFolderPath(folderPath)
  );
  ipcMain.handle('storage:set-readonly', (_event, isReadOnly) =>
    storageManager.setReadOnlyMode(isReadOnly)
  );
  ipcMain.handle('dialog:select-folder', async (_event, title) => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: title || 'اختر المجلد',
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
