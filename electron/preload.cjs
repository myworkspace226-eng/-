const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('printexAPI', {
  isElectron: true,
  getInfo: () => ipcRenderer.invoke('storage:get-info'),
  loadDatabase: () => ipcRenderer.invoke('storage:load'),
  saveDatabase: (db) => ipcRenderer.invoke('storage:save', db),
  saveAttachment: (payload) => ipcRenderer.invoke('storage:save-attachment', payload),
  readAttachment: (relativePath) => ipcRenderer.invoke('storage:read-attachment', relativePath),
  selectFolder: (title) => ipcRenderer.invoke('dialog:select-folder', title),
  setDataFolder: (folderPath) => ipcRenderer.invoke('storage:set-data-folder', folderPath),
  setReadOnlyMode: (isReadOnly) => ipcRenderer.invoke('storage:set-readonly', isReadOnly),
  printForm: (payload) => ipcRenderer.invoke('print:form', payload),
  exportFormPdf: (payload) => ipcRenderer.invoke('print:export-pdf', payload),
});
