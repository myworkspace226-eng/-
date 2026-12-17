const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('printexAPI', {
  isElectron: true,
  getInfo: () => ipcRenderer.invoke('storage:get-info'),
  loadDatabase: () => ipcRenderer.invoke('storage:load'),
  saveDatabase: (db) => ipcRenderer.invoke('storage:save', db),
  saveAttachment: (payload) => ipcRenderer.invoke('storage:save-attachment', payload),
  readAttachment: (relativePath) => ipcRenderer.invoke('storage:read-attachment', relativePath),
  deleteAttachment: (payload) => ipcRenderer.invoke('storage:delete-attachment', payload),
  deleteTrashAttachments: (payload) =>
    ipcRenderer.invoke('storage:delete-trash-attachments', payload),
  selectFolder: (optionsOrTitle) =>
    ipcRenderer.invoke('dialog:select-folder', optionsOrTitle),
  setDataFolder: (folderPath) => ipcRenderer.invoke('storage:set-data-folder', folderPath),
  setReadOnlyMode: (isReadOnly) => ipcRenderer.invoke('storage:set-readonly', isReadOnly),
  printForm: (payload) => ipcRenderer.invoke('print:form', payload),
  exportFormPdf: (payload) => ipcRenderer.invoke('print:export-pdf', payload),
  createBackupZip: (targetFolderPath) =>
    ipcRenderer.invoke('backup:create', targetFolderPath),
  selectAndInspectBackupZip: () =>
    ipcRenderer.invoke('backup:inspect-dialog'),
  restoreBackupZip: (payload) => ipcRenderer.invoke('backup:restore', payload),
  moveDataFolder: (destinationFolderPath) =>
    ipcRenderer.invoke('backup:move-data-folder', destinationFolderPath),
  wipeAllData: (payload) => ipcRenderer.invoke('backup:wipe-all', payload),
  runAutoDailyBackup: (payload) =>
    ipcRenderer.invoke('backup:run-auto-daily', payload),
  downloadImportTemplate: () =>
    ipcRenderer.invoke('import:download-template'),
  selectAndParseExcel: () =>
    ipcRenderer.invoke('import:parse-excel'),
  commitWorkersImport: (payload) =>
    ipcRenderer.invoke('import:commit', payload),
  printReport: (payload) =>
    ipcRenderer.invoke('print:report', payload),
  exportReportPdf: (payload) =>
    ipcRenderer.invoke('print:report-pdf', payload),
  exportActiveWorkersXlsx: () =>
    ipcRenderer.invoke('export:workers-xlsx'),
});
