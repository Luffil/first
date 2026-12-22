// 화면 배치 · 메뉴 · 단축키 표시 확인 (xvfb-run -a node test/layout.js)
const { _electron: electron } = require('playwright');
const path = require('path');
const { execSync } = require('child_process');
const fs = require('fs');
const assert = require('assert');
const xdo = (a) => execSync(`xdotool ${a}`, { env: process.env });

const ROOT = process.env.APP || path.join(__dirname, '..');
const OUT = process.env.OUT || '/tmp/mm-layout';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const app = await electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox'], env: { ...process.env, MM_TEST_DIR: OUT } });
  const win = await app.firstWindow(), errors = [];
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('dialog', (d) => d.accept());
  // setViewportSize 는 안쪽 웹페이지 크기까지 바꿔 버려서 실제 창 크기를 바꾼다
  const resize = (w, h) => app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setContentSize(...s), [w, h]);
  await resize(1366, 768);
  await win.waitForSelector('#webwrap .tabview.active');
  const mm = (f, a) => win.evaluate(f, a), shot = (n) => win.screenshot({ path: path.join(OUT, n + '.png') });
  const shown = (q) => mm((s) => { const e = document.querySelector(s); return !!e && e.offsetWidth > 0; }, q);
  const mode = (m) => win.waitForSelector(`#app[data-mode="${m}"]`);
  const keysOn = () => mm(() => document.body.classList.contains('keys-on'));
  await win.waitForTimeout(900);
  await shot('start');
  await win.fill('#url', 'file://' + path.join(__dirname, 'fixture.html'));
  await win.keyboard.press('Enter');
  await win.waitForTimeout(1200);

  const at = await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows()[0].getContentBounds(); return [b.x, b.y]; });
  const pt = (x, y) => `${Math.round(at[0] + x)} ${Math.round(at[1] + y)}`;      // 창 안 좌표 → 모니터 좌표

  // 1) 편집을 열고 닫아도 뒤의 웹페이지 크기는 그대로다
  const inner = () => mm(() => document.querySelector('.tabview.active').executeJavaScript('[innerWidth, innerHeight]'));
  const size0 = await inner();
  await win.click('[data-act="capture"]');
  await mode('edit');
  await win.waitForTimeout(400);
  assert.ok(await shown('#panel'), '편집할 때는 도구가 보인다');
  assert.deepEqual(await inner(), size0, '편집 중에도 웹페이지 크기는 그대로');

  // 2) 선택한 칸이 있을 때만 그 칸의 도구가 나온다
  assert.ok(!(await shown('#selTools')) && await shown('#selHint'), '선택 전에는 안내만');
  const w = await win.locator('.imgwrap').boundingBox();
  await win.mouse.move(w.x + w.width * 0.05, w.y + w.height * 0.25); await win.mouse.down();
  await win.mouse.move(w.x + w.width * 0.45, w.y + w.height * 0.4, { steps: 6 }); await win.mouse.up();
  await win.keyboard.type('이름과 연락처를 입력합니다');
  assert.ok(await shown('#selTools'), '칸을 그리면 칸 도구');
  assert.equal(await win.locator('#selName').innerText(), '1번 칸');
  await shot('edit');

  // 3) 메뉴가 열려 있을 때 Esc 는 메뉴만 닫는다
  await win.click('[data-menu="moreMenu"]');
  assert.ok(await shown('#moreMenu'));
  await win.keyboard.press('Escape');
  assert.ok(!(await shown('#moreMenu')), 'Esc 로 메뉴 닫힘');
  assert.equal(await mm(() => window.__mm.state.mode), 'edit', '편집은 그대로');
  await win.click('[data-act="done"]');
  await mode('browse');
  await win.waitForTimeout(300);
  { const now = await inner(); assert.deepEqual(now, size0, '돌아와도 웹페이지 크기는 그대로: ' + size0 + ' → ' + now); }

  // 4) 웹페이지 안에 커서가 있어도 Alt 를 누르고 있으면 단축키가 보이고, 떼거나 창을 벗어나면 사라진다
  const wb = await win.locator('.tabview.active').boundingBox();
  await win.mouse.click(wb.x + 160, wb.y + 150);
  assert.ok(!(await shown('[data-act="back"] kbd')), '평소에는 숨김');
  xdo('keydown alt'); await win.waitForTimeout(700);
  assert.ok(await keysOn() && await shown('[data-act="back"] kbd'), 'Alt 를 누르면 표시');
  await shot('keys');
  xdo('keyup alt'); await win.waitForTimeout(200);
  assert.ok(!(await keysOn()), 'Alt 를 떼면 사라짐');
  await mm(() => window.__mm.showKeys(true)); await win.waitForTimeout(400);
  await mm(() => window.dispatchEvent(new Event('blur')));
  assert.ok(!(await keysOn()), '창을 벗어나면 사라짐');

  xdo(`mousemove ${pt(wb.x + 160, wb.y + 150)} click 1`);
  xdo('key alt+period'); await win.waitForTimeout(600);
  assert.equal(await mm(() => window.__mm.state.thumbW), 170, 'Alt+. 로 카드 크게');
  assert.ok(!(await keysOn()), '단축키를 빠르게 치면 표시가 남지 않는다');
  xdo('key alt+comma'); await win.waitForTimeout(200);

  // 4-2) 진짜 마우스로 목록 너비를 웹페이지 위까지 끌어 넓힌다
  const g = await win.locator('#stripGrip').boundingBox(), gx = Math.round(g.x + 4);
  xdo(`mousemove ${pt(gx, 400)} mousedown 1 mousemove ${pt(gx + 20, 400)}`); await win.waitForTimeout(100);
  xdo(`mousemove ${pt(gx + 60, 400)}`); await win.waitForTimeout(100);
  xdo(`mousemove ${pt(gx + 90, 400)} mouseup 1`); await win.waitForTimeout(200);
  const tw = await mm(() => window.__mm.state.thumbW);
  assert.ok(tw > 225 && tw < 250, `목록 너비 끌기: ${tw}`);
  await shot('wide-list');
  xdo(`mousemove ${pt(gx + 90, 400)} click --repeat 2 --delay 60 1`); await win.waitForTimeout(200);
  assert.equal(await mm(() => window.__mm.state.thumbW), 150, '더블클릭: 원래 너비');

  // 5) 내보내기 메뉴: 종이를 골라도 열려 있고, 바깥(웹페이지)을 누르면 닫힌다
  await win.click('[data-menu="exportMenu"]');
  await win.click('[data-act="sheetA4"]');
  assert.ok(await shown('#exportMenu'), '종이를 고른 뒤 바로 형식을 고를 수 있다');
  assert.equal(await mm(() => window.__mm.state.sheet), 'a4x2');
  await win.waitForTimeout(200);
  await shot('export');
  await win.mouse.click(wb.x + 200, wb.y + 400);
  assert.ok(!(await shown('#exportMenu')), '바깥을 누르면 닫힘');
  await mm(() => window.__mm.run('sheetWide'));

  // 6) 버튼에 마우스를 올리면 이름과 단축키
  await win.hover('[data-act="home"]'); await win.waitForTimeout(700);
  assert.match(await win.locator('#tip').innerText(), /시작 화면\s*Alt\+Home/);

  // 7) 페이지가 많아도 목록만 스크롤되고 화면은 넘치지 않는다. 긴 제목도 괜찮다
  await mm(() => { const s = window.__mm.state, p = s.project.pages[0]; p.title = '아주 긴 제목 '.repeat(20); for (let i = 0; i < 14; i++) s.project.pages.push({ ...p, id: 'copy' + i + 'xx' }); window.__mm.run('nextPage'); });
  const o = await mm(() => { const t = document.querySelector('#thumbs'); return { list: t.scrollHeight > t.clientHeight, side: t.scrollWidth - t.clientWidth, page: document.documentElement.scrollHeight - innerHeight, tools: Math.round(document.querySelector('#pageTools').getBoundingClientRect().bottom) <= innerHeight }; });
  assert.ok(o.list && o.side <= 0 && o.page <= 0 && o.tools, JSON.stringify(o));
  await win.waitForTimeout(3000);
  await shot('many');
  // 8) 가장 작은 창에서도 옆으로 넘치지 않는다
  await resize(1100, 700);
  await win.locator('.thumb').first().dblclick(); await mode('edit'); await win.waitForTimeout(500);
  assert.ok(await mm(() => document.documentElement.scrollWidth <= innerWidth && ['#dock', '#topbar', '#fmtbar'].every((q) => { const e = document.querySelector(q); return e.scrollWidth <= e.clientWidth + 1; })), '1100px 에서 넘치지 않음');
  await shot('small');

  assert.deepEqual(errors, []);
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  console.log('LAYOUT OK');
})().catch((e) => { console.error('LAYOUT FAIL', e); process.exit(1); });
