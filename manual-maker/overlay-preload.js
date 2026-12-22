const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ov', {
  onInit: (cb) => ipcRenderer.on('ov:init', (_e, png) => cb(png)),
  done: (v) => ipcRenderer.send('ov:done', v),
});
