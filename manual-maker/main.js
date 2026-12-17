const { app, BrowserWindow, ipcMain, dialog, shell, webContents, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const SC = require('./src/shortcuts.js');

// 자동 테스트용: 이 환경변수가 있으면 파일 대화상자 없이 이 폴더에 저장한다.
const TEST_DIR = process.env.MM_TEST_DIR || null;
if (TEST_DIR) app.setPath('userData', path.join(TEST_DIR, 'userData'));

let win = null;
let mode = 'browse'; // 'browse' | 'edit'

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 960, minWidth: 1100, minHeight: 700,
    backgroundColor: '#eef0f4',
    title: '매뉴얼 메이커',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('closed', () => { win = null; });
}

// 웹페이지(webview) 안에서 눌린 단축키를 가로채 화면(renderer)으로 전달한다.
app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;
  // 새 창(window.open, target=_blank)은 같은 화면 안에서 연다 → 캡처 대상이 항상 하나.
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^file:/i.test(url)) contents.loadURL(url);
    return { action: 'deny' };
  });
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    const id = SC.findForWebview(
      { key: input.key, code: input.code, ctrl: input.control, shift: input.shift, alt: input.alt, meta: input.meta }, mode);
    if (!id) return;
    event.preventDefault();
    const host = contents.hostWebContents || (win && win.webContents);
    if (host && !host.isDestroyed()) host.send('shortcut', id);
  });
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());

// ───────────────────────── IPC ─────────────────────────
ipcMain.on('set-mode', (_e, m) => { mode = m === 'edit' ? 'edit' : 'browse'; });

// 웹페이지 화면을 PNG로 캡처
ipcMain.handle('capture', async (_e, wcId) => {
  const wc = webContents.fromId(wcId);
  if (!wc || wc.isDestroyed()) throw new Error('웹페이지가 아직 준비되지 않았습니다.');
  const img = await wc.capturePage();
  const size = img.getSize();
  if (!size.width || !size.height) throw new Error('캡처된 화면이 비어 있습니다.');
  return { dataUrl: img.toDataURL(), width: size.width, height: size.height };
});

const autosavePath = () => path.join(app.getPath('userData'), 'autosave.json');
ipcMain.handle('autosave:write', async (_e, json) => { fs.writeFileSync(autosavePath(), json); return true; });
ipcMain.handle('autosave:read', async () => (fs.existsSync(autosavePath()) ? fs.readFileSync(autosavePath(), 'utf8') : null));

const safeName = (s) => String(s || '매뉴얼').replace(/[\\/:*?"<>|]/g, '_').trim() || '매뉴얼';

ipcMain.handle('project:save', async (_e, { json, name }) => {
  let file;
  if (TEST_DIR) file = path.join(TEST_DIR, `${safeName(name)}.manual.json`);
  else {
    const r = await dialog.showSaveDialog(win, {
      title: '작업 저장', defaultPath: `${safeName(name)}.manual.json`,
      filters: [{ name: '매뉴얼 작업 파일', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return null;
    file = r.filePath;
  }
  fs.writeFileSync(file, json);
  return file;
});

ipcMain.handle('project:open', async () => {
  let file;
  if (TEST_DIR) file = path.join(TEST_DIR, process.env.MM_TEST_OPEN || 'none.json');
  else {
    const r = await dialog.showOpenDialog(win, {
      title: '작업 불러오기', properties: ['openFile'],
      filters: [{ name: '매뉴얼 작업 파일', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    file = r.filePaths[0];
  }
  return fs.readFileSync(file, 'utf8');
});

const EXPORTERS = {
  pdf:  { ext: 'pdf',  name: 'PDF 문서',        run: (m, f) => require('./export/pdf.js').exportPdf(m, f, BrowserWindow) },
  pptx: { ext: 'pptx', name: 'PowerPoint 문서', run: (m, f) => require('./export/pptx.js').exportPptx(m, f) },
  hwpx: { ext: 'hwpx', name: '한글 문서(HWPX)', run: (m, f) => require('./export/hwpx.js').exportHwpx(m, f) },
};

ipcMain.handle('export', async (_e, { format, model }) => {
  const ex = EXPORTERS[format];
  if (!ex) throw new Error('지원하지 않는 형식: ' + format);
  let file;
  if (TEST_DIR) file = path.join(TEST_DIR, `${safeName(model.title)}.${ex.ext}`);
  else {
    const r = await dialog.showSaveDialog(win, {
      title: `${ex.name}로 내보내기`, defaultPath: `${safeName(model.title)}.${ex.ext}`,
      filters: [{ name: ex.name, extensions: [ex.ext] }],
    });
    if (r.canceled || !r.filePath) return null;
    file = r.filePath;
  }
  await ex.run(model, file);
  return file;
});

ipcMain.on('reveal', (_e, file) => { if (file) shell.showItemInFolder(file); });
