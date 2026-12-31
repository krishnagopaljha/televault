const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('teleVault', {
  getInitialState: () => ipcRenderer.invoke('app:getInitialState'),
  saveConfig: (partial) => ipcRenderer.invoke('config:save', partial),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  getDriveLetters: () => ipcRenderer.invoke('drive:getLetters'),
  openDriveFolder: () => ipcRenderer.invoke('shell:openDriveFolder'),
  revealFile: (relPath) => ipcRenderer.invoke('shell:revealFile', relPath),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),

  startAuth: (payload) => ipcRenderer.invoke('tg:startAuth', payload),
  submitCode: (code) => ipcRenderer.invoke('tg:submitCode', code),
  submitPassword: (password) => ipcRenderer.invoke('tg:submitPassword', password),
  cancelAuth: () => ipcRenderer.invoke('tg:cancelAuth'),
  logout: () => ipcRenderer.invoke('tg:logout'),
  listChats: () => ipcRenderer.invoke('tg:listChats'),

  toggleWatch: (enabled) => ipcRenderer.invoke('sync:toggleWatch', enabled),
  scanNow: () => ipcRenderer.invoke('sync:scanNow'),
  pullMissing: () => ipcRenderer.invoke('sync:pullMissing'),
  downloadFile: (relPath) => ipcRenderer.invoke('sync:downloadFile', relPath),
  deleteFile: (relPath) => ipcRenderer.invoke('sync:deleteFile', relPath),
  importFiles: (filePaths) => ipcRenderer.invoke('sync:importFiles', filePaths),
  backupIndex: () => ipcRenderer.invoke('sync:backupIndex'),
  restoreIndex: () => ipcRenderer.invoke('sync:restoreIndex'),

  toggleWebdav: (enabled, port) => ipcRenderer.invoke('webdav:toggle', { enabled, port }),
  mountDrive: (letter) => ipcRenderer.invoke('drive:mount', letter),
  unmountDrive: (letter) => ipcRenderer.invoke('drive:unmount', letter),

  getDroppedFilePaths: (files) => Array.from(files).map((f) => webUtils.getPathForFile(f)).filter(Boolean),

  onLog: (cb) => ipcRenderer.on('app:log', (_e, data) => cb(data)),
  onTgStatus: (cb) => ipcRenderer.on('tg:status', (_e, data) => cb(data)),
  onAuthStep: (cb) => ipcRenderer.on('tg:authStep', (_e, data) => cb(data)),
  onSyncState: (cb) => ipcRenderer.on('sync:state', (_e, data) => cb(data)),
  onFilesUpdated: (cb) => ipcRenderer.on('sync:files', (_e, data) => cb(data)),
  onDriveStatus: (cb) => ipcRenderer.on('drive:status', (_e, data) => cb(data))
});
