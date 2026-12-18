const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  capture: (wcId) => ipcRenderer.invoke('capture', wcId),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  setMode: (m) => ipcRenderer.send('set-mode', m),
  onShortcut: (cb) => ipcRenderer.on('shortcut', (_e, id, combo) => cb(id, combo)),
  autosaveWrite: (json) => ipcRenderer.invoke('autosave:write', json),
  autosaveRead: () => ipcRenderer.invoke('autosave:read'),
  dataInfo: () => ipcRenderer.invoke('data:info'),
  dataOpen: () => ipcRenderer.invoke('data:open'),
  dataChoose: () => ipcRenderer.invoke('data:choose'),
  saveProject: (json, name) => ipcRenderer.invoke('project:save', { json, name }),
  openProject: () => ipcRenderer.invoke('project:open'),
  exportDoc: (format, model) => ipcRenderer.invoke('export', { format, model }),
  reveal: (file) => ipcRenderer.send('reveal', file),
});
