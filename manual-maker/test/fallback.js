// 저장 폴더에 캡처 이미지를 쓸 수 없는 상황에서도 캡처가 되는지 확인 (xvfb-run node test/fallback.js)
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const OUT = process.env.OUT || '/tmp/mm-fallback';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'userData'), { recursive: true });

const launch = () => electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox'], env: { ...process.env, MM_TEST_DIR: OUT } });
const toastText = (win) => win.evaluate(() => document.querySelector('#toast').textContent);

(async () => {
  let app = await launch();
  let win = await app.firstWindow();
  await win.setViewportSize({ width: 1600, height: 960 });
  await win.waitForSelector('#webwrap .tabview.active');
  await win.waitForTimeout(1500);

  assert.equal(await win.evaluate(() => document.querySelector('#dataDir').title), path.join(OUT, 'data'), '처음엔 정상 저장 폴더');
  // 실행 중에 저장 폴더가 막힌 상황: '작업이미지' 자리에 같은 이름의 파일을 둔다
  fs.rmSync(path.join(OUT, 'data', '작업이미지'), { recursive: true, force: true });
  fs.writeFileSync(path.join(OUT, 'data', '작업이미지'), 'x');

  // 1) 저장 폴더에는 못 쓰지만 프로그램 폴더에는 쓸 수 있음 → 캡처 성공 + 대신 저장했다고 알림
  await win.evaluate(() => window.__mm.actions.capture());
  await win.waitForSelector('#app[data-mode="edit"]', { timeout: 8000 });
  const id1 = await win.evaluate(() => window.__mm.state.cur.id);
  assert.ok(fs.existsSync(path.join(OUT, 'userData', '작업이미지', `${id1}.png`)), '프로그램 폴더에 대신 저장됨');
  assert.match(await toastText(win), /프로그램 폴더에 대신 저장/, '알림: ' + await toastText(win));
  await win.evaluate(() => window.__mm.actions.done());
  await win.waitForSelector('#app[data-mode="browse"]');
  // 저장된 곳에서 다시 읽어 와서 수정할 수 있다
  await win.evaluate(() => window.__mm.actions.editPage());
  await win.waitForSelector('#app[data-mode="edit"]');
  await win.evaluate(() => window.__mm.actions.cancel());
  await win.waitForSelector('#app[data-mode="browse"]');

  // 2) 프로그램 폴더에도 못 쓰는 경우 → 그래도 캡처는 되고, 'Ctrl+S' 파일에는 그림이 담긴다
  fs.rmSync(path.join(OUT, 'userData', '작업이미지'), { recursive: true, force: true });
  fs.writeFileSync(path.join(OUT, 'userData', '작업이미지'), 'x');
  await win.evaluate(() => window.__mm.actions.capture());
  await win.waitForSelector('#app[data-mode="edit"]', { timeout: 8000 });
  assert.equal(await win.evaluate(() => window.__mm.state.cur.unsaved), true, '저장 못 한 이미지 표시');
  assert.match(await toastText(win), /캡처는 됐지만 이미지를 저장 폴더에 쓰지 못했어요/, '알림: ' + await toastText(win));
  await win.evaluate(() => window.__mm.actions.done());
  await win.waitForSelector('#app[data-mode="browse"]');
  await win.evaluate(() => window.__mm.actions.save());
  await win.waitForFunction(() => /작업을 저장했어요/.test(document.querySelector('#toast').textContent), null, { timeout: 15000 });
  const saved = JSON.parse(fs.readFileSync(path.join(OUT, '새 매뉴얼.manual.json'), 'utf8'));
  assert.equal(saved.pages.length, 2);
  assert.ok(saved.pages.every((p) => /^data:image\/png;base64,/.test(p.img)), '저장 파일에 그림이 담겨 있다');

  // 3) 저장 폴더를 정상으로 되돌리면, 못 저장했던 이미지가 자동 저장 때 다시 저장된다
  fs.rmSync(path.join(OUT, 'data', '작업이미지'), { force: true });
  const id2 = await win.evaluate(() => window.__mm.state.project.pages[1].id);
  await win.evaluate(() => window.__mm.settingsChanged());
  await win.waitForTimeout(1500);
  assert.ok(fs.existsSync(path.join(OUT, 'data', '작업이미지', `${id2}.png`)), '다시 저장된 이미지');

  // 4) 다음 실행 때 저장 폴더가 막혀 있으면: 쓸 수 있는 다른 곳을 골라 쓰고 알려 준다
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].destroy());
  await new Promise((r) => setTimeout(r, 800));
  fs.rmSync(path.join(OUT, 'data', '작업이미지'), { recursive: true, force: true });
  fs.writeFileSync(path.join(OUT, 'data', '작업이미지'), 'x');
  fs.rmSync(path.join(OUT, 'userData', '작업이미지'), { recursive: true, force: true });
  app = await launch();
  win = await app.firstWindow();
  await win.waitForSelector('#webwrap .tabview.active');
  await win.waitForFunction(() => /쓸 수 없어/.test(document.querySelector('#toast').textContent) || !document.querySelector('#toast').hidden, null, { timeout: 8000 });
  const dd = await win.evaluate(() => document.querySelector('#dataDir').title);
  assert.equal(dd, path.join(OUT, 'userData'), '쓸 수 있는 다른 폴더로 옮겨 감: ' + dd);
  assert.match(await toastText(win), /쓸 수 없어/, '알림: ' + await toastText(win));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].destroy());
  console.log('FALLBACK OK');
  process.exit(0);
})().catch((e) => { console.error('FALLBACK FAIL', e); process.exit(1); });
