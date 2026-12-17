// 실제 Electron 창을 띄워 사용자처럼 조작하는 통합 테스트 (리눅스: xvfb-run node test/e2e.js)
const { _electron: electron } = require('playwright');
const path = require('path');
const { execSync } = require('child_process');
const realKey = (k) => execSync(`xdotool mousemove 500 700 key ${k}`, { env: process.env });
const realType = (s) => execSync(`xdotool type --delay 40 ${s}`, { env: process.env });
const fs = require('fs');
const assert = require('assert');

const ROOT = process.env.APP || path.join(__dirname, '..');
const OUT = process.env.OUT || '/tmp/mm-out';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT, '--no-sandbox'],
    env: { ...process.env, MM_TEST_DIR: OUT, MM_TEST_NEWDIR: path.join(OUT, 'newdata') },
  });
  const win = await app.firstWindow();
  const errors = [];
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(String(e)));
  await win.setViewportSize({ width: 1600, height: 960 });
  await win.waitForSelector('#web');
  const shot = (n) => win.screenshot({ path: path.join(OUT, n + '.png') });
  const mode = () => win.evaluate(() => document.querySelector('#app').dataset.mode);
  const pages = () => win.evaluate(() => window.__mm.state.project.pages.length);

  // 1) 웹페이지 열기 (주소창 + Enter)
  const fixture = 'file://' + path.join(__dirname, 'fixture.html');
  await win.click('#url');
  await win.fill('#url', fixture);
  await win.keyboard.press('Enter');
  await win.waitForTimeout(1500);
  await shot('01-browse');

  // 2) Insert 로 캡처 → 편집 모드
  // 웹페이지 안에 포커스가 있는 상태에서 진짜 키보드(X11) 입력으로 Insert → 메인 프로세스가 가로채야 한다
  const wb0 = await win.locator('#web').boundingBox();
  await win.mouse.click(wb0.x + 160, wb0.y + 150);
  await win.waitForTimeout(300);
  realType('hong');
  await win.waitForTimeout(300);
  realKey('Insert');
  await win.waitForSelector('#app[data-mode="edit"]', { timeout: 8000 });
  assert.equal(await mode(), 'edit');
  await win.waitForSelector('.imgwrap');
  await shot('02-edit-empty');

  // 3) 드래그로 박스 3개
  const drag = async (x1, y1, x2, y2) => {
    const wrap = await win.locator('.imgwrap').boundingBox();
    await win.mouse.move(wrap.x + wrap.width * x1, wrap.y + wrap.height * y1);
    await win.mouse.down();
    await win.mouse.move(wrap.x + wrap.width * ((x1 + x2) / 2), wrap.y + wrap.height * ((y1 + y2) / 2), { steps: 4 });
    await win.mouse.move(wrap.x + wrap.width * x2, wrap.y + wrap.height * y2, { steps: 4 });
    await win.mouse.up();
  };
  await drag(0.04, 0.24, 0.45, 0.38);
  await win.keyboard.type('이름과 연락처를 입력합니다.\n필수 항목입니다.');
  await drag(0.04, 0.46, 0.45, 0.58);
  await win.keyboard.type('회원 등급을 선택하세요');
  await drag(0.04, 0.64, 0.2, 0.78);
  await win.keyboard.type('저장 버튼을 누르면 회원이 등록됩니다. 등록 결과는 아래에 표시됩니다.');
  const boxes = await win.evaluate(() => window.__mm.state.cur.boxes.map((b) => [b.num, b.text.slice(0, 8)]));
  assert.deepEqual(boxes.map((b) => b[0]), [1, 2, 3], '자동 번호 1,2,3');
  await win.keyboard.press('Escape');            // 입력칸에서 빠져나오기 (취소 아님)
  assert.equal(await mode(), 'edit');
  await win.keyboard.press('F2');
  await win.keyboard.type('1. 회원 등록하기');
  await win.keyboard.press('Escape');
  await shot('03-edit-below');

  // 4) 레이아웃 변경 (Alt+2) + 번호 수정 + 삭제 후 되돌리기
  await win.keyboard.press('Alt+2');
  await shot('04-edit-left');
  await win.keyboard.press('Alt+3');
  await win.keyboard.press('Alt+2');
  await win.click('.note:nth-of-type(3) .numin', { clickCount: 1 }).catch(() => {});
  // 번호 2↔3 서로 바꾸기
  await win.evaluate(() => { const i = [...document.querySelectorAll('.numin')][2]; i.focus(); i.value = '2'; i.dispatchEvent(new Event('change')); });
  const nums = await win.evaluate(() => window.__mm.state.cur.boxes.map((b) => b.num));
  assert.deepEqual(nums, [1, 3, 2], '번호 교환');
  await win.keyboard.press('Control+z');
  assert.deepEqual(await win.evaluate(() => window.__mm.state.cur.boxes.map((b) => b.num)), [1, 2, 3], '실행취소');

  // 4-2) 크기 조절 · 이동 · 삭제 후 번호 정리 · 되돌리기
  await win.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await win.locator('.imgwrap').click({ position: { x: 5, y: 5 } }).catch(() => {});   // 빈 곳 클릭 = 선택 해제 (작은 드래그는 무시)
  const bx = await win.locator('.box').nth(0).boundingBox();
  await win.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2);                  // 1번 칸 선택(클릭)
  await win.keyboard.press('Escape');
  const hb = await win.locator('.box.sel .handle[data-d="e"]').boundingBox();
  const w0 = await win.evaluate(() => window.__mm.state.cur.boxes.find((b) => b.num === 1).w);
  await win.mouse.move(hb.x + 5, hb.y + 5); await win.mouse.down(); await win.mouse.move(hb.x + 65, hb.y + 5, { steps: 5 }); await win.mouse.up();
  const w1 = await win.evaluate(() => window.__mm.state.cur.boxes.find((b) => b.num === 1).w);
  assert.ok(w1 > w0 + 10, `크기 조절 ${w0} → ${w1}`);
  const x0 = await win.evaluate(() => window.__mm.state.cur.boxes.find((b) => b.num === 1).x);
  const bb = await win.locator('.box.sel').boundingBox();
  await win.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await win.mouse.down(); await win.mouse.move(bb.x + bb.width / 2 + 40, bb.y + bb.height / 2, { steps: 5 }); await win.mouse.up();
  assert.ok((await win.evaluate(() => window.__mm.state.cur.boxes.find((b) => b.num === 1).x)) > x0 + 10, '이동');
  await win.evaluate(() => document.activeElement && document.activeElement.blur());
  await win.keyboard.press('Alt+ArrowDown');                       // 다음 칸 설명으로
  await win.keyboard.press('Escape');                         // 입력칸 빠져나오기
  await win.keyboard.press('Delete');
  const left = await win.evaluate(() => window.__mm.state.cur.boxes.map((b) => b.num).sort());
  assert.deepEqual(left, [1, 2], '삭제 후 번호가 1부터 이어짐: ' + left);
  await win.keyboard.press('Control+z');
  assert.equal(await win.evaluate(() => window.__mm.state.cur.boxes.length), 3, '삭제 되돌리기');
  await shot('04b-edit-moved');

  // 5) 완료 → 쌓이기
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('#app[data-mode="browse"]');
  assert.equal(await pages(), 1);
  await shot('05-browse-after-1');

  // 5-2) 새 기능: 제목 이어쓰기 + (번호) 자동 + 글씨 크기 — 웹페이지에 포커스가 있는 상태에서 진짜 키 입력
  await win.mouse.click(wb0.x + 700, wb0.y + 500);
  realKey('alt+t'); realKey('alt+shift+t');
  realKey('alt+bracketleft'); realKey('alt+bracketleft'); realKey('alt+minus');
  await win.waitForTimeout(400);
  const stg = await win.evaluate(() => ({ s: window.__mm.state.project.settings, r: window.__mm.state.reuseTitle, n: window.__mm.state.autoNum }));
  assert.deepEqual(stg, { s: { titleSize: 22, noteMax: 17 }, r: true, n: true }, '글씨 크기 / 이어쓰기 설정');

  // 5-3) 웹페이지 배율: Ctrl+- 로 75% 까지 줄이면 페이지 안에서 보이는 가로 폭이 1/0.75 배가 된다
  const innerW = () => win.evaluate(() => document.querySelector('#web').executeJavaScript('innerWidth'));
  const w100 = await innerW();
  realKey('ctrl+minus'); realKey('ctrl+minus'); realKey('ctrl+minus');
  await win.waitForTimeout(500);
  assert.equal(await win.evaluate(() => window.__mm.state.zoom), 0.75, '배율 75%');
  const w75 = await innerW();
  assert.ok(Math.abs(w75 / w100 - 1 / 0.75) < 0.03, `배율 적용: ${w100} → ${w75}`);
  realKey('ctrl+0');
  await win.waitForTimeout(400);
  assert.equal(await innerW(), w100, '100% 로 복귀');

  // 5-4) Ctrl + 마우스 휠 (진짜 마우스 입력): 아래로 = 줄이기, 위로 = 키우기
  const wheel = (btn) => execSync(`xdotool mousemove 600 520 keydown ctrl click ${btn} keyup ctrl`, { env: process.env });
  wheel(5);
  await win.waitForTimeout(500);
  assert.equal(await win.evaluate(() => window.__mm.state.zoom), 0.9, 'Ctrl+휠 아래로 → 90%');
  wheel(4);
  await win.waitForTimeout(500);
  assert.equal(await win.evaluate(() => window.__mm.state.zoom), 1, 'Ctrl+휠 위로 → 100%');

  // 6) 웹페이지에서 버튼 누르고(내용 변화) 두 번째 캡처 — 웹페이지 안에 포커스가 있는 상태에서 Insert
  const web = win.locator('#web');
  const wb = await web.boundingBox();
  await win.mouse.click(wb.x + 160, wb.y + 204);        // 연락처 입력칸 클릭 (webview 안)
  await win.waitForTimeout(300);
  realType('010');
  realKey('F8');
  await win.waitForSelector('#app[data-mode="edit"]', { timeout: 8000 });
  await win.waitForSelector('.imgwrap');
  const nx = await win.evaluate(() => ({ l: window.__mm.state.cur.layout, t: window.__mm.state.cur.title }));
  assert.deepEqual(nx, { l: 'left', t: '1. 회원 등록하기 (2)' }, '두 번째 페이지: 설명칸 위치 기억 + 제목 이어쓰기: ' + JSON.stringify(nx));
  await shot('05b-second-page-defaults');
  const w2 = await win.locator('.imgwrap').boundingBox();
  await win.mouse.move(w2.x + w2.width * 0.05, w2.y + w2.height * 0.2);
  await win.mouse.down(); await win.mouse.move(w2.x + w2.width * 0.4, w2.y + w2.height * 0.3, { steps: 6 }); await win.mouse.up();
  await win.keyboard.type('입력한 이름이 보입니다');
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('#app[data-mode="browse"]');
  assert.equal(await pages(), 2);

  // 7) 첫 페이지 다시 수정 (썸네일 클릭) → 제목 바꾸고 완료
  await win.click('.thumb >> nth=0');
  await win.waitForSelector('#app[data-mode="edit"]');
  assert.equal(await win.evaluate(() => window.__mm.state.cur.boxes.length), 3);
  await shot('06-reedit');
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('#app[data-mode="browse"]');
  await shot('07-browse-two-pages');

  // 8) 내보내기 3종 + 저장
  realKey('ctrl+p');
  await win.waitForFunction(() => /PDF 파일을 저장/.test(document.querySelector('#toast').textContent), null, { timeout: 30000 });
  realKey('ctrl+shift+p');
  await win.waitForFunction(() => /PPT 파일을 저장/.test(document.querySelector('#toast').textContent), null, { timeout: 30000 });
  realKey('ctrl+shift+h');
  await win.waitForFunction(() => /HWPX\) 파일을 저장/.test(document.querySelector('#toast').textContent), null, { timeout: 30000 });
  realKey('ctrl+s');
  await win.waitForFunction(() => /작업을 저장/.test(document.querySelector('#toast').textContent), null, { timeout: 15000 });
  realKey('F1');
  await win.waitForTimeout(200);
  await shot('08-help');
  realKey('F1');   // 도움말 닫기

  // 9) 저장 폴더: 화면에 경로가 보이고, 단축키로 바꾸면 자동 저장 파일이 새 폴더에 생긴다
  const label0 = await win.evaluate(() => document.querySelector('#dataDir').title);
  assert.equal(label0, path.join(OUT, 'data'), '저장 위치 표시: ' + label0);
  assert.ok(fs.existsSync(path.join(OUT, 'data', '자동저장.manual.json')), '기본 저장 폴더에 자동 저장 파일');
  realKey('ctrl+shift+d');
  await win.waitForFunction(() => /저장 폴더를 바꿨어요/.test(document.querySelector('#toast').textContent), null, { timeout: 10000 });
  assert.equal(await win.evaluate(() => document.querySelector('#dataDir').title), path.join(OUT, 'newdata'));
  assert.ok(fs.existsSync(path.join(OUT, 'newdata', '자동저장.manual.json')), '새 폴더로 자동 저장 파일 이동');
  assert.equal(JSON.parse(fs.readFileSync(path.join(OUT, 'newdata', '자동저장.manual.json'), 'utf8')).pages.length, 2);

  // 10) 오른쪽 패널이 창 높이에 딱 맞는다 (작은 노트북 화면 포함) — 웹 조작 화면 / 편집 화면 모두
  const fit = () => win.evaluate(() => {
    const p = document.querySelector('#panel'), r = document.querySelector('#panelInner').getBoundingClientRect();
    return { bottom: Math.round(r.bottom), win: window.innerHeight, scroll: getComputedStyle(p).overflowY !== 'hidden' && p.scrollHeight > p.clientHeight + 1, w: Math.round(r.width), pw: p.clientWidth };
  });
  for (const [w, h] of [[1366, 700], [1280, 620], [1920, 1000]]) {
    await win.setViewportSize({ width: w, height: h });
    await win.waitForTimeout(400);
    let f = await fit();
    assert.ok(f.bottom <= f.win && !f.scroll, `웹 조작 화면 ${w}x${h}: ${JSON.stringify(f)}`);
    await win.evaluate(() => window.__mm.run('editPage'));
    await win.waitForSelector('#app[data-mode="edit"]');
    await win.waitForTimeout(400);
    f = await fit();
    assert.ok(f.bottom <= f.win && !f.scroll, `편집 화면 ${w}x${h}: ${JSON.stringify(f)}`);
    await shot(`09-fit-edit-${w}x${h}`);
    await win.evaluate(() => window.__mm.run('cancel'));
    await win.waitForSelector('#app[data-mode="browse"]');
    await win.waitForTimeout(300);
    await shot(`09-fit-browse-${w}x${h}`);
  }
  await win.setViewportSize({ width: 1600, height: 960 });

  const saved = JSON.parse(fs.readFileSync(path.join(OUT, '새 매뉴얼.manual.json'), 'utf8'));
  assert.ok(saved.pages.length === 2 && saved.pages.every((p) => /^data:image\/jpeg/.test(p.thumb)), '저장 파일에 미리보기가 들어 있다');
  console.log('files:', fs.readdirSync(OUT));
  console.log('console errors:', errors);
  await app.close();
  console.log('E2E OK');
})().catch((e) => { console.error('E2E FAIL', e); process.exit(1); });
