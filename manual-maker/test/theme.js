// 화면 색상(밝게/어둡게/자동) 전환과 화면별 모양 확인 (xvfb-run -a node test/theme.js) — 스크린샷은 OUT 폴더에 저장
const { _electron: electron } = require('playwright');
const path = require('path');
const { execSync } = require('child_process');
const fs = require('fs');
const assert = require('assert');
const realKey = (k) => execSync(`xdotool mousemove 500 700 key ${k}`, { env: process.env });

const ROOT = process.env.APP || path.join(__dirname, '..');
const OUT = process.env.OUT || '/tmp/mm-theme';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const app = await electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox'], env: { ...process.env, MM_TEST_DIR: OUT } });
  const win = await app.firstWindow();
  const errors = [];
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('dialog', (d) => d.accept());
  await win.setViewportSize({ width: 1500, height: 900 });
  await win.waitForSelector('#webwrap .tabview.active');
  const theme = () => win.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.themePref]);
  const shot = (n) => win.screenshot({ path: path.join(OUT, n + '.png') });

  await win.fill('#url', 'file://' + path.join(__dirname, 'fixture.html'));
  await win.keyboard.press('Enter');
  await win.waitForTimeout(1500);
  const wb = await win.locator('#webwrap .tabview.active').boundingBox();
  await win.mouse.click(wb.x + 160, wb.y + 150);
  realKey('Insert');
  await win.waitForSelector('#app[data-mode="edit"]');
  await win.waitForSelector('.imgwrap');
  const w = await win.locator('.imgwrap').boundingBox();
  await win.mouse.move(w.x + w.width * 0.05, w.y + w.height * 0.25); await win.mouse.down();
  await win.mouse.move(w.x + w.width * 0.45, w.y + w.height * 0.4, { steps: 6 }); await win.mouse.up();
  await win.keyboard.type('다크모드 확인용 설명');
  await win.keyboard.press('Escape');
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('#app[data-mode="browse"]');

  const first = await theme();
  assert.equal(first[1], 'auto');
  // 자동 → 밝게 → 어둡게 → 자동 (Ctrl+Shift+L)
  await win.evaluate(() => window.__mm.run('toggleTheme'));
  assert.deepEqual(await theme(), ['light', 'light']);
  await shot('light-browse');
  await win.evaluate(() => window.__mm.run('toggleTheme'));
  assert.deepEqual(await theme(), ['dark', 'dark']);
  assert.equal(await win.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(0, 0, 0)', '어두운 배경색');
  assert.equal(await win.evaluate(() => localStorage.getItem('mm.theme')), 'dark', '선택이 기억된다');
  await shot('dark-browse');

  // 어두운 상태로 편집 · 보기 · 대화상자 · 도움말
  await win.locator('.thumb').first().dblclick();
  await win.waitForSelector('#app[data-mode="edit"]');
  await win.click('.ntext');
  await shot('dark-edit');
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('#app[data-mode="browse"]');
  await win.locator('.thumb').first().click();
  await win.waitForSelector('#app[data-mode="view"]');
  await shot('dark-view');
  await win.keyboard.press('Escape');
  await win.waitForSelector('#app[data-mode="browse"]');
  await win.evaluate(() => window.__mm.run('styleOpen'));
  await win.waitForFunction(() => window.__mm.state.dialog === 'style');
  await shot('dark-style');
  await win.keyboard.press('Escape');
  await win.evaluate(() => window.__mm.run('help'));
  await win.waitForTimeout(200);
  await shot('dark-help');
  await win.click('[data-help="keys"]');
  await win.fill('#helpFind', '글씨');
  assert.ok(await win.evaluate(() => { const v = [...document.querySelectorAll('#helpKeys .help-row')].filter((r) => r.offsetParent); return v.length > 5 && v.length < 40; }), '단축키 찾기');
  await win.fill('#helpFind', '');
  await shot('dark-help-keys');
  await win.evaluate(() => window.__mm.run('help'));
  await win.evaluate(() => window.__mm.run('toggleTheme'));
  assert.deepEqual(await theme(), [await win.evaluate(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')), 'auto']);
  await shot('auto-browse');

  console.log('console errors:', errors);
  assert.deepEqual(errors, []);
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  console.log('THEME OK');
})().catch((e) => { console.error('THEME FAIL', e); process.exit(1); });
