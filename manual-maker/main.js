const { app, BrowserWindow, ipcMain, dialog, shell, webContents, Menu, desktopCapturer, globalShortcut, screen, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const SC = require('./src/shortcuts.js');

// 자동 테스트용: 이 환경변수가 있으면 파일 대화상자 없이 이 폴더에 저장한다.
const TEST_DIR = process.env.MM_TEST_DIR || null;
if (TEST_DIR) app.setPath('userData', path.join(TEST_DIR, 'userData'));

let win = null;
let mode = 'browse'; // 'browse' | 'edit'

// ─────────── 작업 저장 폴더 (프로그램 안에서 확인·변경 가능) ───────────
// 설정(어느 폴더를 쓰는지)만 프로그램 데이터 폴더의 config.json 에 두고, 작업 파일은 모두 이 폴더에 모은다.
//   <저장 폴더>/자동저장.manual.json   글·칸·설정 (작아서 자주 저장해도 빠름)
//   <저장 폴더>/작업이미지/<id>.png    캡처 이미지 (한 번만 저장)
const AUTOSAVE = '자동저장.manual.json';
const IMG_DIRNAME = '작업이미지';
let dataDir = null, dataNote = '';
const cfgFile = () => path.join(app.getPath('userData'), 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch (e) { return {}; } };
// 기본 저장 위치 후보: 문서 → 사용자 폴더 → 프로그램 데이터 폴더. 앞에서부터 실제로 쓸 수 있는 첫 곳을 쓴다.
// (Windows 보안의 '제어된 폴더 액세스'나 OneDrive 설정 때문에 문서 폴더에 쓰지 못하는 PC 가 있다)
const defaultDataDirs = () => (TEST_DIR ? [path.join(TEST_DIR, 'data')]
  : [path.join(app.getPath('documents'), '매뉴얼 메이커'), path.join(app.getPath('home'), '매뉴얼 메이커'), path.join(app.getPath('userData'), '작업')]);
// 캡처 이미지 폴더: 저장 폴더 안이 기본이고, 거기에 쓸 수 없으면 프로그램 데이터 폴더로 대신 저장한다 (캡처가 실패하지 않도록)
const imgDirs = () => [path.join(dataDir, IMG_DIRNAME), path.join(app.getPath('userData'), IMG_DIRNAME)];
const imgDir = () => imgDirs()[0];
const idOk = (id) => /^[a-z0-9]{4,40}$/i.test(String(id));
const errText = (e) => `${e && e.code ? e.code + ': ' : ''}${e && e.message ? e.message : e}`;
/** 이미지 한 장을 파일로 저장. 반환: { ok, fallback(대신 저장했는지), primaryError, error } */
async function saveImageFile(id, buf) {
  const res = { ok: false, fallback: false };
  if (!idOk(id)) { res.error = '잘못된 이미지 이름'; return res; }
  for (const [i, dir] of imgDirs().entries()) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      await fsp.writeFile(path.join(dir, `${id}.png`), buf);
      res.ok = true; res.fallback = i > 0;
      return res;
    } catch (e) { if (i === 0) res.primaryError = errText(e); res.error = errText(e); }
  }
  return res;
}
/** 캡처 결과를 화면에 돌려주는 꼴: 그림 바이너리 + 크기 + 파일 저장 결과 (저장에 실패해도 캡처는 계속된다) */
async function captureResult(id, png, size) {
  const saved = await saveImageFile(id, png);
  return { png, width: size.width, height: size.height, saved: saved.ok, fallback: saved.fallback, primaryError: saved.primaryError, saveError: saved.error };
}
async function readImageFile(id) {
  for (const dir of imgDirs()) { try { return await fsp.readFile(path.join(dir, `${id}.png`)); } catch (e) { /* 다음 폴더 */ } }
  return null;
}
/** 폴더에 실제로 파일을 써 보고 지워 본다 ('폴더가 있다 · 읽기 전용이 아니다' 만으로는 보안 프로그램의 쓰기 차단을 알 수 없다) */
function usable(dir) {
  try {
    fs.mkdirSync(path.join(dir, IMG_DIRNAME), { recursive: true });
    const f = path.join(dir, `.쓰기확인-${process.pid}.tmp`);
    fs.writeFileSync(f, 'ok');
    const ok = fs.readFileSync(f, 'utf8') === 'ok';
    fs.unlinkSync(f);
    return ok;
  } catch (e) { return false; }
}
function isInside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
function initDataDir() {
  const cfg = readCfg().dataDir, defaults = defaultDataDirs();
  const cands = [...(cfg ? [cfg] : []), ...defaults];
  let dir = cands.find(usable);
  if (!dir) { dir = app.getPath('userData'); try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* 마지막 수단 */ } }
  if (cfg && dir !== cfg) dataNote = `저장 폴더 "${cfg}" 에 쓸 수 없어 "${dir}" 에 저장해요`;
  else if (!cfg && dir !== defaults[0]) dataNote = `"${defaults[0]}" 에 쓸 수 없어서(보안 프로그램 등) "${dir}" 에 저장해요. 다른 곳을 쓰려면 폴더 바꾸기 (Ctrl+Shift+D)`;
  // 이전에 쓰던 위치(또는 예전 버전)의 작업이 있으면 새 위치로 이어받는다
  const neu = path.join(dir, AUTOSAVE);
  if (!fs.existsSync(neu)) {
    for (const from of [...cands.filter((d) => d !== dir), null]) {
      const src = from ? path.join(from, AUTOSAVE) : path.join(app.getPath('userData'), 'autosave.json');
      if (!fs.existsSync(src)) continue;
      try {
        fs.copyFileSync(src, neu);
        if (from && fs.existsSync(path.join(from, IMG_DIRNAME))) fs.cpSync(path.join(from, IMG_DIRNAME), path.join(dir, IMG_DIRNAME), { recursive: true, force: false });
      } catch (e) { /* 이어받기는 최선만 */ }
      break;
    }
  }
  dataDir = dir;
}
/** 저장 직전에 저장 폴더가 아직 쓸 수 있는지 확인하고, 안 되면 다른 곳으로 옮기고 화면에 알린다 */
function ensureDataDir() {
  if (usable(dataDir)) return;
  const before = dataDir;
  initDataDir();
  if (dataDir !== before && win && !win.isDestroyed()) { win.webContents.send('data-dir', { dir: dataDir, note: dataNote }); dataNote = ''; }
}

// ─────────── 창 · 종료 전 저장 확인 ───────────
let forceClose = false, closeAck = null;
const winBg = () => (nativeTheme.shouldUseDarkColors ? '#000000' : '#ececf0');
function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 960, minWidth: 1100, minHeight: 700,
    title: '매뉴얼 메이커',
    autoHideMenuBar: true,
    backgroundColor: winBg(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: false,          // 맞춤법 검사 사전을 올리지 않아 메모리 절약
    },
  });
  if (!TEST_DIR) win.maximize();   // 처음부터 화면을 꽉 채워 웹페이지가 더 넓게 보이게
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('will-navigate', (e) => e.preventDefault());       // 파일을 창에 잘못 끌어다 놓아도 프로그램 화면이 그 파일로 바뀌지 않게
  // 창을 닫으려 하면 먼저 화면에 "저장할까요?" 를 묻게 한다 (화면이 응답하지 않으면 3초 뒤 그냥 닫는다)
  win.on('close', (e) => {
    if (forceClose || !win || win.webContents.isDestroyed()) return;
    e.preventDefault();
    win.webContents.send('before-close');
    clearTimeout(closeAck);
    closeAck = setTimeout(() => { forceClose = true; if (win) win.close(); }, 3000);
  });
  win.on('blur', () => { if (win && !win.webContents.isDestroyed()) win.webContents.send('alt', false); });
  win.on('closed', () => { win = null; });
}
ipcMain.on('close:ack', () => clearTimeout(closeAck));
ipcMain.on('close:now', () => { clearTimeout(closeAck); forceClose = true; if (win) win.close(); });

// 웹페이지(webview) 안에서 눌린 단축키를 가로채 화면(renderer)으로 전달한다.
const keyOf = (i) => ({ key: i.key, code: i.code, ctrl: i.control, shift: i.shift, alt: i.alt, meta: i.meta });
app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;
  const host = () => { const h = contents.hostWebContents || (win && win.webContents); return h && !h.isDestroyed() ? h : null; };
  // 새 창(window.open, target=_blank)은 같은 화면 안에서 연다 → 캡처 대상이 항상 하나.
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^file:/i.test(url)) contents.loadURL(url);
    return { action: 'deny' };
  });
  // Ctrl + 마우스 휠: 위로 = 키우기, 아래로 = 줄이기 (위쪽 배율 버튼과 같은 동작)
  contents.on('zoom-changed', (_event, direction) => { const h = host(); if (h) h.send('shortcut', direction === 'in' ? 'zoomIn' : 'zoomOut'); });
  contents.on('before-input-event', (event, input) => {
    if (input.key === 'Alt' && !input.isAutoRepeat) { const h = host(); if (h) h.send('alt', input.type === 'keyDown'); return; }      // Alt 를 누르고 있으면 단축키를 보여 준다
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    const k = keyOf(input), id = SC.findForWebview(k, mode);
    if (!id) return;
    event.preventDefault();
    const h = host();
    if (h) h.send('shortcut', id, SC.combo(k));
  });
});

// ───────────────────────── 자동 업데이트 (설치한 프로그램에서만, GitHub 릴리스의 새 버전을 확인) ─────────────────────────
// 새 버전이 있으면 조용히 받아 두고, 받기가 끝나면 화면에서 "다시 시작해서 업데이트" 를 물어본다. 실패해도 프로그램 사용에는 영향이 없다.
let updater = null, updateReady = false;
function initUpdater() {
  if (!app.isPackaged || TEST_DIR || process.env.MM_NO_UPDATE) return;
  const tell = (kind, info) => { if (win && !win.isDestroyed()) win.webContents.send('update', kind, info && info.version); };
  setTimeout(() => {                                  // 시작이 느려지지 않게 조금 뒤에 불러서 확인한다
    try {
      const { autoUpdater } = require('electron-updater');
      updater = autoUpdater;
      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.on('update-available', (i) => tell('available', i));
      autoUpdater.on('update-downloaded', (i) => { updateReady = true; tell('ready', i); });
      autoUpdater.on('error', (e) => console.error('update:', e && e.message));
      autoUpdater.checkForUpdates().catch(() => {});
    } catch (e) { console.error('update init:', e && e.message); }
  }, 8000);
}
ipcMain.on('update:install', () => { if (updater && updateReady) { forceClose = true; updater.quitAndInstall(false, true); } });
ipcMain.handle('app:version', () => app.getVersion());

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  initDataDir();
  createWindow();
  initUpdater();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());

// ───────────────────────── IPC ─────────────────────────
ipcMain.on('toggle-fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
// 화면 색은 프로그램 화면(CSS)만 바꾼다. nativeTheme.themeSource 를 바꾸면 캡처할 웹페이지의 다크모드 설정까지 달라지므로 건드리지 않는다.
ipcMain.on('theme', (_e, p) => { if (win) win.setBackgroundColor(p === 'dark' ? '#000000' : p === 'light' ? '#ececf0' : winBg()); });
ipcMain.on('set-mode', (_e, m) => { mode = m === 'edit' ? 'edit' : 'browse'; });

// ───────────────────────── 다른 프로그램 화면 캡처 (크롬 · 탐색기 · 바탕화면 …) ─────────────────────────
// 프로그램 창을 잠깐 내리고 → 전체 단축키(F8 / Insert, Esc 취소)를 기다렸다가 → 그 순간 화면을 얼려서 → 드래그로 영역을 고른다.
// 단축키는 이 대기 중에만 가로챈다 (다른 프로그램의 Insert / Esc 를 평소에 빼앗지 않는다).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let extBusy = false;
const WAKE = ['restore', 'maximize', 'show', 'focus'];      // 작업 표시줄에서 프로그램 창을 다시 열 때 (최대화된 창은 restore 가 아니라 maximize 로 돌아온다)
function waitTrigger() {
  return new Promise((resolve) => {
    let settledWait = false;
    const keys = ['F8', 'Insert'];
    const timer = setTimeout(() => finish('cancel'), 3 * 60 * 1000);     // 아무 것도 안 누르면 3분 뒤 알아서 풀어 준다 (Esc · F8 을 계속 빼앗지 않게)
    const finish = (v) => {
      clearTimeout(timer); settledWait = true;
      keys.concat('Escape').forEach((k) => { try { globalShortcut.unregister(k); } catch (e) { /* 무시 */ } });
      if (win) WAKE.forEach((ev) => win.removeListener(ev, onRestore));
      resolve(v);
    };
    const onRestore = () => finish('cancel');                 // 작업 표시줄에서 프로그램 창을 다시 열면 취소
    const okKeys = keys.filter((k) => { try { return globalShortcut.register(k, () => finish('go')); } catch (e) { return false; } });
    try { globalShortcut.register('Escape', () => finish('cancel')); } catch (e) { /* 무시 */ }
    if (!okKeys.length) { finish('nokey'); return; }
    if (win) setTimeout(() => { if (!settledWait) WAKE.forEach((ev) => win.once(ev, onRestore)); }, 600);   // 내리는 동작 자체가 일으키는 이벤트는 건너뛴다
  });
}
async function grabDisplay(display) {
  const sf = display.scaleFactor || 1;
  const size = { width: Math.max(1, Math.round(display.size.width * sf)), height: Math.max(1, Math.round(display.size.height * sf)) };
  const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const idx = screen.getAllDisplays().findIndex((d) => d.id === display.id);
  const s = srcs.find((x) => String(x.display_id) === String(display.id)) || srcs[idx] || srcs[0];
  if (!s || s.thumbnail.isEmpty()) throw new Error('화면을 가져오지 못했어요. 화면 캡처가 막혀 있을 수 있어요.');
  return s.thumbnail;
}
function selectRegion(display, img) {
  return new Promise((resolve) => {
    const b = display.bounds;
    const ov = new BrowserWindow({
      x: b.x, y: b.y, width: b.width, height: b.height, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
      alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, hasShadow: false, show: false, backgroundColor: '#000000',
      webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    ov.setAlwaysOnTop(true, 'screen-saver');
    let settled = false;
    const timer = setTimeout(() => finish(null), 3 * 60 * 1000);      // 화면이 멈추거나 방치돼도 전체 화면 창이 남지 않게
    const finish = (v) => {
      if (settled) return; settled = true;
      clearTimeout(timer);
      ipcMain.removeListener('ov:done', onDone);
      if (!ov.isDestroyed()) ov.destroy();
      resolve(v);
    };
    const onDone = (e, v) => { if (e.sender === ov.webContents) finish(v); };
    ipcMain.on('ov:done', onDone);
    ov.on('closed', () => finish(null));
    ov.webContents.on('render-process-gone', () => finish(null));
    ov.loadFile(path.join(__dirname, 'renderer', 'overlay.html')).then(() => {
      ov.webContents.send('ov:init', img.resize({ width: b.width, quality: 'good' }).toJPEG(88));      // 보여 주기만 하므로 화면 크기 JPEG 면 충분 (원본은 여기서 자르기용으로 보관)
      ov.setBounds(b); ov.show(); ov.focus();
    }).catch(() => finish(null));
  });
}
ipcMain.handle('ext:capture', async (_e, id) => {
  if (extBusy || !win) return { cancelled: true };
  extBusy = true;
  let hint = null;
  try {
    const wa = screen.getDisplayMatching(win.getBounds()).workArea, W = 460, H = 56;
    hint = new BrowserWindow({ x: Math.round(wa.x + (wa.width - W) / 2), y: wa.y + wa.height - H - 28, width: W, height: H, frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, focusable: false, show: false, hasShadow: true, thickFrame: false, transparent: true, webPreferences: { sandbox: true } });
    hint.setAlwaysOnTop(true, 'screen-saver');
    await hint.loadFile(path.join(__dirname, 'renderer', 'hint.html'));
    hint.showInactive();
    win.minimize();
    const t = await waitTrigger();
    if (!hint.isDestroyed()) hint.destroy();
    hint = null;
    if (t === 'nokey') return { error: '단축키(F8 / Insert)를 다른 프로그램이 쓰고 있어요. 그 프로그램을 끄고 다시 해 보세요.' };
    if (t !== 'go') return { cancelled: true };
    await sleep(280);                                          // 안내 창이 사라질 시간
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const img = await grabDisplay(display);
    const sel = await selectRegion(display, img);
    if (!sel) return { cancelled: true };
    let out = img;
    if (sel !== 'full') {
      const sz = img.getSize(), kx = sz.width / sel.vw, ky = sz.height / sel.vh;
      out = img.crop({ x: Math.max(0, Math.round(sel.x * kx)), y: Math.max(0, Math.round(sel.y * ky)),
        width: Math.min(sz.width, Math.max(1, Math.round(sel.w * kx))), height: Math.min(sz.height, Math.max(1, Math.round(sel.h * ky))) });
    }
    const size = out.getSize(), png = out.toPNG();
    return captureResult(id, png, size);
  } catch (e) {
    return { error: String((e && e.message) || e) };
  } finally {
    if (hint && !hint.isDestroyed()) hint.destroy();
    extBusy = false;
    if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  }
});
// 그림 파일 고르기 (클립보드 그림은 화면에서 직접 읽는다). 방금 고른 파일만 화면이 읽을 수 있다.
const pickedFiles = new Set();
ipcMain.handle('image:pick', async () => {
  const r = TEST_DIR && process.env.MM_TEST_IMAGES      // 자동 테스트: 대화상자 없이 이 파일들을 고른 것으로 본다
    ? { canceled: false, filePaths: process.env.MM_TEST_IMAGES.split('|') }
    : await dialog.showOpenDialog(win, { title: '그림 파일 불러오기', properties: ['openFile', 'multiSelections'], filters: [{ name: '그림', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp'] }] });
  if (r.canceled) return [];
  pickedFiles.clear();
  const out = [];
  for (const f of r.filePaths.slice(0, 30)) {
    try { if ((await fsp.stat(f)).size <= 60 * 1024 * 1024) { pickedFiles.add(f); out.push({ path: f, name: path.basename(f) }); } } catch (e) { /* 건너뜀 */ }
  }
  return out;
});
ipcMain.handle('image:file', async (_e, f) => (pickedFiles.delete(f) ? fsp.readFile(f) : null));     // 한 장씩 읽는다 (여러 장을 한꺼번에 메모리에 올리지 않게)

// 웹페이지 화면을 PNG 로 캡처 → 이미지 폴더에 바로 저장하고, 화면에는 바이너리 그대로 넘긴다 (base64 변환 없음)
ipcMain.handle('capture', async (_e, wcId, id) => {
  const wc = webContents.fromId(wcId);
  if (!wc || wc.isDestroyed()) throw new Error('웹페이지가 아직 준비되지 않았습니다.');
  const img = await wc.capturePage();
  const size = img.getSize();
  if (!size.width || !size.height) throw new Error('캡처된 화면이 비어 있습니다.');
  const png = img.toPNG();
  return captureResult(id, png, size);
});
ipcMain.handle('image:write', async (_e, id, bytes) => {
  return saveImageFile(id, Buffer.from(bytes));
});
ipcMain.handle('image:read', async (_e, id) => {
  return idOk(id) ? readImageFile(id) : null;
});
// 더 이상 쓰이지 않는 캡처 이미지 정리 (keep = 지금 작업이 쓰는 id 목록)
ipcMain.handle('image:gc', async (_e, keep) => {
  const keepSet = new Set((keep || []).map(String));
  for (const dir of imgDirs()) {
    let files = [];
    try { files = await fsp.readdir(dir); } catch (e) { continue; }          // 폴더가 아직 없으면 할 일 없음
    for (const f of files) {
      const m = f.match(/^([a-z0-9]+)\.png$/i);
      if (!m || keepSet.has(m[1])) continue;
      const file = path.join(dir, f), stat = await fsp.stat(file).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > (TEST_DIR ? 0 : 60000)) await fsp.unlink(file).catch(() => {});
    }
  }
  return true;
});

const autosavePath = () => path.join(dataDir, AUTOSAVE);
ipcMain.handle('autosave:write', async (_e, json) => {
  const attempt = async () => {   // 임시 파일에 쓴 뒤 바꿔치기 → 쓰는 도중 꺼져도 기존 파일이 깨지지 않는다
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = autosavePath() + '.tmp';
    await fsp.writeFile(tmp, json); await fsp.rename(tmp, autosavePath());
  };
  try { await attempt(); return { ok: true }; } catch (e1) {
    try { ensureDataDir(); await attempt(); return { ok: true }; } catch (e2) { return { ok: false, error: errText(e2) }; }
  }
});
ipcMain.handle('autosave:read', async () => { try { return await fsp.readFile(autosavePath(), 'utf8'); } catch (e) { return null; } });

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
  if (!usable(dir)) return { error: '이 폴더에는 파일을 쓸 수 없어요 (보안 프로그램이 막고 있을 수 있어요). 다른 폴더를 골라 주세요.' };
  let copied = false;
  const from = autosavePath(), to = path.join(dir, AUTOSAVE);
  if (path.resolve(dir) !== path.resolve(dataDir)) {
    if (fs.existsSync(from) && !fs.existsSync(to)) { fs.copyFileSync(from, to); copied = true; }
    const fromImg = imgDir(), toImg = path.join(dir, IMG_DIRNAME);      // 캡처 이미지도 함께 옮겨 간다
    if (fs.existsSync(fromImg) && !fs.existsSync(toImg)) fs.cpSync(fromImg, toImg, { recursive: true });
  }
  fs.writeFileSync(cfgFile(), JSON.stringify({ dataDir: dir }, null, 2));
  dataDir = dir;
  // 설치 폴더 안도 고를 수 있다. 막지는 않고, 프로그램을 지울 때 함께 지워질 수 있다는 것만 알려 준다.
  const insideInstall = app.isPackaged && isInside(dir, path.dirname(process.execPath));
  return { dir, copied, insideInstall };
});

const safeName = (s) => String(s || '매뉴얼').replace(/[\\/:*?"<>|]/g, '_').trim() || '매뉴얼';

// 저장 대화상자 (테스트에서는 대화상자 없이 TEST_DIR 에 저장)
async function pickSavePath(title, fileName, filterName, ext) {
  if (TEST_DIR) return path.join(TEST_DIR, fileName);
  ensureDataDir();
  const r = await dialog.showSaveDialog(win, { title, defaultPath: path.join(dataDir, fileName), filters: [{ name: filterName, extensions: [ext] }] });
  return r.canceled || !r.filePath ? null : r.filePath;
}

ipcMain.handle('project:save', async (_e, { json, name }) => {
  const file = await pickSavePath('작업 저장', `${safeName(name)}.manual.json`, '매뉴얼 작업 파일', 'json');
  if (!file) return null;
  await fsp.writeFile(file, json);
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
  return fsp.readFile(file, 'utf8');
});

const EXPORTERS = {
  pdf:  { ext: 'pdf',  name: 'PDF 문서',        run: (m, f) => require('./export/pdf.js').exportPdf(m, f, BrowserWindow) },
  pptx: { ext: 'pptx', name: 'PowerPoint 문서', run: (m, f) => require('./export/pptx.js').exportPptx(m, f) },
  hwpx: { ext: 'hwpx', name: '한글 문서(HWPX)', run: (m, f) => require('./export/hwpx.js').exportHwpx(m, f) },
};

ipcMain.handle('export', async (_e, { format, model }) => {
  const ex = EXPORTERS[format];
  if (!ex) throw new Error('지원하지 않는 형식: ' + format);
  const file = await pickSavePath(`${ex.name}로 내보내기`, `${safeName(model.title)}.${ex.ext}`, ex.name, ex.ext);
  if (!file) return null;
  await ex.run(model, file);
  return file;
});

ipcMain.on('reveal', (_e, file) => { if (file) shell.showItemInFolder(file); });
