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

// ─────────── 작업 저장 폴더 (프로그램 안에서 확인·변경 가능) ───────────
// 설정(어느 폴더를 쓰는지)만 프로그램 데이터 폴더의 config.json 에 두고, 작업 파일은 모두 이 폴더에 모은다.
const AUTOSAVE = '자동저장.manual.json';
let dataDir = null, dataNote = '';
const cfgFile = () => path.join(app.getPath('userData'), 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch (e) { return {}; } };
const defaultDataDir = () => (TEST_DIR ? path.join(TEST_DIR, 'data') : path.join(app.getPath('documents'), '매뉴얼 메이커'));
function usable(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); return true; } catch (e) { return false; }
}
function isInside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
function initDataDir() {
  let dir = readCfg().dataDir;
  if (dir && !usable(dir)) { dataNote = `저장 폴더 "${dir}" 를 사용할 수 없어 기본 폴더로 돌아왔어요`; dir = null; }
  if (!dir) {
    dir = defaultDataDir();
    if (!usable(dir)) { dir = app.getPath('userData'); fs.mkdirSync(dir, { recursive: true }); }
    // 예전 버전(자동 저장이 프로그램 데이터 폴더에 있던 때)의 작업 이어받기
    const old = path.join(app.getPath('userData'), 'autosave.json'), neu = path.join(dir, AUTOSAVE);
    if (fs.existsSync(old) && !fs.existsSync(neu)) { try { fs.copyFileSync(old, neu); } catch (e) { /* 무시 */ } }
  }
  dataDir = dir;
}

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
  if (!TEST_DIR) win.maximize();   // 처음부터 화면을 꽉 채워 웹페이지가 더 넓게 보이게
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
  // Ctrl + 마우스 휠: 위로 = 키우기, 아래로 = 줄이기 (위쪽 배율 버튼과 같은 동작)
  contents.on('zoom-changed', (_event, direction) => {
    const host = contents.hostWebContents || (win && win.webContents);
    if (host && !host.isDestroyed()) host.send('shortcut', direction === 'in' ? 'zoomIn' : 'zoomOut');
  });
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    const id = SC.findForWebview(
      { key: input.key, code: input.code, ctrl: input.control, shift: input.shift, alt: input.alt, meta: input.meta }, mode);
    if (!id) return;
    event.preventDefault();
    const host = contents.hostWebContents || (win && win.webContents);
    if (host && !host.isDestroyed()) host.send('shortcut', id, SC.combo({ key: input.key, code: input.code, ctrl: input.control, shift: input.shift, alt: input.alt, meta: input.meta }));
  });
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  initDataDir();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());

// ───────────────────────── IPC ─────────────────────────
ipcMain.on('toggle-fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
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

const autosavePath = () => path.join(dataDir, AUTOSAVE);
ipcMain.handle('autosave:write', async (_e, json) => {
  try {   // 임시 파일에 쓴 뒤 바꿔치기 → 쓰는 도중 꺼져도 기존 파일이 깨지지 않는다
    const tmp = autosavePath() + '.tmp';
    fs.writeFileSync(tmp, json); fs.renameSync(tmp, autosavePath());
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('autosave:read', async () => (fs.existsSync(autosavePath()) ? fs.readFileSync(autosavePath(), 'utf8') : null));

ipcMain.handle('data:info', async () => { const n = dataNote; dataNote = ''; return { dir: dataDir, note: n }; });
ipcMain.handle('data:open', async () => { await shell.openPath(dataDir); return dataDir; });
ipcMain.handle('data:choose', async () => {
  let dir;
  if (TEST_DIR) dir = process.env.MM_TEST_NEWDIR;
  else {
    const r = await dialog.showOpenDialog(win, { title: '매뉴얼 저장 폴더 선택', defaultPath: dataDir, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    dir = r.filePaths[0];
  }
  if (!dir) return null;
  if (!usable(dir)) return { error: '이 폴더에는 파일을 저장할 수 없어요. 다른 폴더를 골라 주세요.' };
  let copied = false;
  const from = autosavePath(), to = path.join(dir, AUTOSAVE);
  if (path.resolve(dir) !== path.resolve(dataDir) && fs.existsSync(from) && !fs.existsSync(to)) { fs.copyFileSync(from, to); copied = true; }
  fs.writeFileSync(cfgFile(), JSON.stringify({ dataDir: dir }, null, 2));
  dataDir = dir;
  // 설치 폴더 안도 고를 수 있다. 막지는 않고, 프로그램을 지울 때 함께 지워질 수 있다는 것만 알려 준다.
  const insideInstall = app.isPackaged && isInside(dir, path.dirname(process.execPath));
  return { dir, copied, insideInstall };
});

const safeName = (s) => String(s || '매뉴얼').replace(/[\\/:*?"<>|]/g, '_').trim() || '매뉴얼';

ipcMain.handle('project:save', async (_e, { json, name }) => {
  let file;
  if (TEST_DIR) file = path.join(TEST_DIR, `${safeName(name)}.manual.json`);
  else {
    const r = await dialog.showSaveDialog(win, {
      title: '작업 저장', defaultPath: path.join(dataDir, `${safeName(name)}.manual.json`),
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
      title: '작업 불러오기', defaultPath: dataDir, properties: ['openFile'],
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
      title: `${ex.name}로 내보내기`, defaultPath: path.join(dataDir, `${safeName(model.title)}.${ex.ext}`),
      filters: [{ name: ex.name, extensions: [ex.ext] }],
    });
    if (r.canceled || !r.filePath) return null;
    file = r.filePath;
  }
  await ex.run(model, file);
  return file;
});

ipcMain.on('reveal', (_e, file) => { if (file) shell.showItemInFolder(file); });
