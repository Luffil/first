const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  capture: (wcId) => ipcRenderer.invoke('capture', wcId),
  setMode: (m) => ipcRenderer.send('set-mode', m),
  onShortcut: (cb) => ipcRenderer.on('shortcut', (_e, id) => cb(id)),
  autosaveWrite: (json) => ipcRenderer.invoke('autosave:write', json),
  autosaveRead: () => ipcRenderer.invoke('autosave:read'),
  saveProject: (json, name) => ipcRenderer.invoke('project:save', { json, name }),
  openProject: () => ipcRenderer.invoke('project:open'),
  exportDoc: (format, model) => ipcRenderer.invoke('export', { format, model }),
  reveal: (file) => ipcRenderer.send('reveal', file),
});
