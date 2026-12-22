const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  capture: invoke('capture'),                        // (웹뷰 id, 이미지 id) → { png(바이너리), width, height }
  externalCapture: invoke('ext:capture'),            // 다른 프로그램 화면: 창을 내리고 F8 을 기다려 영역을 고른다
  pickImages: invoke('image:pick'),
  readPicked: invoke('image:file'),
  imageWrite: invoke('image:write'),
  imageRead: invoke('image:read'),
  imageGc: invoke('image:gc'),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  setMode: (m) => ipcRenderer.send('set-mode', m),
  setTheme: (p) => ipcRenderer.send('theme', p),
  version: invoke('app:version'),
  onUpdate: (cb) => ipcRenderer.on('update', (_e, kind, version) => cb(kind, version)),
  installUpdate: () => ipcRenderer.send('update:install'),
  onShortcut: (cb) => ipcRenderer.on('shortcut', (_e, id, combo) => cb(id, combo)),
  onAlt: (cb) => ipcRenderer.on('alt', (_e, on) => cb(on)),
  onDataDir: (cb) => ipcRenderer.on('data-dir', (_e, info) => cb(info)),
  onBeforeClose: (cb) => ipcRenderer.on('before-close', () => { ipcRenderer.send('close:ack'); cb(); }),
  closeNow: () => ipcRenderer.send('close:now'),
  autosaveWrite: invoke('autosave:write'),
  autosaveRead: invoke('autosave:read'),
  dataInfo: invoke('data:info'),
  dataOpen: invoke('data:open'),
  dataChoose: invoke('data:choose'),
  saveProject: (json, name) => ipcRenderer.invoke('project:save', { json, name }),
  openProject: invoke('project:open'),
  exportDoc: (format, model) => ipcRenderer.invoke('export', { format, model }),
  reveal: (file) => ipcRenderer.send('reveal', file),
});
