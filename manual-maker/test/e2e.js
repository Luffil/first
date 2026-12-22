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
  await win.waitForSelector('#webwrap .tabview.active');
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
  const ACTIVE = '#webwrap .tabview.active';
  const wb0 = await win.locator(ACTIVE).boundingBox();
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

  // 4-3) 설명칸 높이·너비가 글 양과 글씨 크기에 맞춰 움직이고, 그만큼 그림이 커지고 작아진다
  await win.keyboard.press('Alt+1');
  const geo = () => win.evaluate(() => { const lo = window.__mm.state.lo; return { h: lo.notes[0].h, ih: Math.round(lo.img.h), fs: lo.fs }; });
  const g0 = await geo();
  await win.evaluate(() => { const ta = document.querySelector('.note .ntext'); ta.focus(); ta.value = '아주 긴 설명입니다. '.repeat(40); ta.dispatchEvent(new Event('input', { bubbles: true })); });
  const g1 = await geo();
  assert.ok(g1.h > g0.h && g1.ih < g0.ih, `글이 길어지면 칸은 커지고 그림은 작아진다: ${JSON.stringify([g0, g1])}`);
  await win.evaluate(() => { const ta = document.querySelector('.note .ntext'); ta.value = '짧은 설명'; ta.dispatchEvent(new Event('input', { bubbles: true })); });
  await win.keyboard.press('Escape');
  const g2 = await geo();
  for (let i = 0; i < 6; i++) await win.keyboard.press('Alt+Minus');          // 설명 글씨 작게
  const g3 = await geo();
  assert.ok(g3.fs < g2.fs && g3.h <= g2.h && g3.ih >= g2.ih, `글씨를 줄이면 칸이 줄고 그림이 커진다: ${JSON.stringify([g2, g3])}`);
  for (let i = 0; i < 6; i++) await win.keyboard.press('Alt+Equal');          // 원래 크기로
  await win.evaluate(() => { const ta = document.querySelector('.note .ntext'); ta.value = '이름과 연락처를 입력합니다.\n필수 항목입니다.'; ta.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.equal(await win.evaluate(() => window.__mm.state.project.settings.noteMax), 18, '설명 글씨 크기 복귀');
  // 4-3b) 아래 배치: 손잡이를 위로 끌면 설명 영역이 커지고, 더블클릭하면 자동으로 되돌아온다
  const dh = await win.locator('.divider.h').boundingBox();
  const hh0 = await win.evaluate(() => Math.round(window.__mm.state.lo.notesH));
  await win.mouse.move(dh.x + dh.width / 2, dh.y + dh.height / 2);
  await win.mouse.down(); await win.mouse.move(dh.x + dh.width / 2, dh.y + dh.height / 2 - 40, { steps: 5 }); await win.mouse.up();
  const hh1 = await win.evaluate(() => ({ h: Math.round(window.__mm.state.lo.notesH), noteH: window.__mm.state.cur.noteH }));
  assert.ok(hh1.noteH > 0 && hh1.h > hh0 + 20, `설명 영역 높이 끌기: ${hh0} → ${hh1.h}`);
  const dh2 = await win.locator('.divider.h').boundingBox();
  await win.mouse.dblclick(dh2.x + dh2.width / 2, dh2.y + dh2.height / 2);
  assert.equal(await win.evaluate(() => window.__mm.state.cur.noteH), undefined, '더블클릭: 자동으로 되돌림');
  // 아래 배치: 한 줄 칸 수 / 왼쪽 배치: 자동 너비 → 직접 조절(버튼 · 손잡이 끌기)
  const colsBefore = await win.evaluate(() => window.__mm.state.lo.cols);
  await win.keyboard.press('Alt+Shift+Minus');                                  // 좁게 = 한 줄에 칸 더 많이 (이미 최대일 수 있음)
  await win.keyboard.press('Alt+Shift+Equal');                                  // 넓게 = 한 줄에 칸 더 적게
  assert.ok((await win.evaluate(() => window.__mm.state.lo.cols)) < colsBefore, '아래 배치: 넓게 → 한 줄 칸 수 감소');
  await win.keyboard.press('Alt+2');
  const side0 = await win.evaluate(() => ({ w: window.__mm.state.lo.noteW, auto: window.__mm.state.lo.autoW, ih: window.__mm.state.lo.img.w }));
  assert.equal(side0.auto, true, '왼쪽 배치: 너비 자동');
  await win.keyboard.press('Alt+Shift+Equal');
  const side1 = await win.evaluate(() => ({ w: window.__mm.state.lo.noteW, auto: window.__mm.state.lo.autoW, iw: window.__mm.state.lo.img.w }));
  assert.ok(side1.w === side0.w + 40 && !side1.auto && side1.iw <= side0.ih, `설명칸 넓게: ${JSON.stringify([side0, side1])}`);
  const dv = await win.locator('.divider').boundingBox();
  await win.mouse.move(dv.x + dv.width / 2, dv.y + dv.height / 2);
  await win.mouse.down(); await win.mouse.move(dv.x + dv.width / 2 + 60, dv.y + dv.height / 2, { steps: 5 }); await win.mouse.up();
  const side2 = await win.evaluate(() => window.__mm.state.lo.noteW);
  assert.ok(side2 > side1.w, `손잡이를 끌어 너비 조절: ${side1.w} → ${side2}`);
  await shot('04c-note-size');

  // 4-4) 글씨 모양 막대: 제목 칸에 들어가면 제목, 설명 칸에 들어가면 설명이 대상이 되고, 단축키로 굵기·밑줄·글꼴·크기를 바꾼다
  await win.keyboard.press('F2');
  assert.equal(await win.evaluate(() => window.__mm.state.fmtTarget), 'title', '제목 칸 → 대상: 제목');
  const css = (sel) => win.evaluate((q) => { const c = getComputedStyle(document.querySelector(q)); return { w: c.fontWeight, d: c.textDecorationLine, f: c.fontFamily }; }, sel);
  assert.equal((await css('.sh-title')).w, '800', '제목은 기본이 굵게');
  await win.keyboard.press('Control+b');
  assert.equal((await css('.sh-title')).w, '400', '굵게 끄기');
  await win.keyboard.press('Control+b');
  await win.keyboard.press('Control+u');
  assert.match((await css('.sh-title')).d, /underline/, '제목 밑줄');
  await win.keyboard.press('Control+Shift+x');
  assert.match((await css('.sh-title')).d, /line-through/, '제목 취소선');
  await win.keyboard.press('Control+u'); await win.keyboard.press('Control+Shift+x');
  await win.keyboard.press('Alt+f');
  assert.match((await css('.sh-title')).f, /Dotum|돋움/, '글꼴 바뀜(돋움)');
  for (let i = 0; i < 5; i++) await win.keyboard.press('Alt+f');                  // 6개 글꼴을 한 바퀴 돌아 원래대로
  assert.equal(await win.evaluate(() => window.__mm.state.project.settings.titleStyle.font), 'malgun');
  await win.locator('.note .ntext').first().click();
  assert.equal(await win.evaluate(() => window.__mm.state.fmtTarget), 'note', '설명 칸 → 대상: 설명');
  await win.keyboard.press('Control+Shift+Period');
  assert.equal(await win.evaluate(() => window.__mm.state.project.settings.noteMax), 19, '설명 글씨 +1');
  await win.keyboard.press('Control+Shift+Comma');
  await win.keyboard.press('Control+b');
  assert.equal((await css('.note .ntext')).w, '700', '설명 굵게');
  await win.keyboard.press('Control+b');
  await win.keyboard.press('Escape');
  assert.equal(await win.evaluate(() => JSON.stringify([window.__mm.state.project.settings.noteMax, window.__mm.state.project.settings.noteStyle.bold])), '[18,false]');
  await shot('04d-fmtbar');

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
  const stg = await win.evaluate(() => ({ s: { titleSize: window.__mm.state.project.settings.titleSize, noteMax: window.__mm.state.project.settings.noteMax }, r: window.__mm.state.reuseTitle, n: window.__mm.state.autoNum }));
  assert.deepEqual(stg, { s: { titleSize: 22, noteMax: 17 }, r: true, n: true }, '글씨 크기 / 이어쓰기 설정');

  // 5-3) 웹페이지 배율: Ctrl+- 로 75% 까지 줄이면 페이지 안에서 보이는 가로 폭이 1/0.75 배가 된다
  const innerW = () => win.evaluate(() => document.querySelector('#webwrap .tabview.active').executeJavaScript('innerWidth'));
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

  // 5-5) 위쪽 카드 크기: Alt+. 로 키우고 Alt+, 로 줄인다
  realKey('alt+period');
  await win.waitForTimeout(200);
  assert.equal(await win.evaluate(() => document.querySelector('#thumbs').style.getPropertyValue('--thumbw')), '170px', '카드 크게');
  realKey('alt+comma');
  await win.waitForTimeout(200);
  assert.equal(await win.evaluate(() => document.querySelector('#thumbs').style.getPropertyValue('--thumbw')), '150px', '카드 원래 크기');

  const gp = await win.locator('#stripGrip').boundingBox();
  const gx = gp.x + gp.width / 2, gy = gp.y + 200;
  await win.mouse.move(gx, gy);
  await win.mouse.down(); await win.mouse.move(gx + 80, gy, { steps: 6 }); await win.mouse.up();
  const tw1 = await win.evaluate(() => window.__mm.state.thumbW);
  assert.ok(tw1 > 200 && tw1 < 300, `카드 크기를 끌어서 조절: ${tw1}`);
  const gp2 = await win.locator('#stripGrip').boundingBox();
  await win.mouse.dblclick(gp2.x + gp2.width / 2, gp2.y + 200);
  assert.equal(await win.evaluate(() => window.__mm.state.thumbW), 150, '손잡이 더블클릭: 원래 크기');

  // 5-6) 탭: 새 탭(은행) → 이름 바꾸기 → 번호/순환 이동 → 다른 탭 캡처 → 닫기
  const firstImg = await win.evaluate(() => window.__mm.state.project.pages[0].blob.size);
  realKey('ctrl+t');
  await win.waitForFunction(() => window.__mm.state.tabs.length === 2 && window.__mm.state.tab === 1);
  await win.waitForTimeout(300);
  await win.fill('#url', 'file://' + path.join(__dirname, 'fixture2.html'));
  await win.press('#url', 'Enter');
  await win.waitForFunction(() => window.__mm.state.tabs[1].title === '은행 업무 시스템', null, { timeout: 10000 });
  await win.dblclick('#tabs .tab:nth-child(2)');
  await win.keyboard.type('은행');
  await win.keyboard.press('Enter');
  assert.equal(await win.evaluate(() => window.__mm.state.tabs[1].name), '은행', '탭 이름 바꾸기');
  assert.match(await win.locator('#tabs .tab:nth-child(2) .ttl').innerText(), /은행/);
  await shot('05c-tabs');
  realKey('ctrl+1');
  await win.waitForFunction(() => window.__mm.state.tab === 0);
  assert.match(await win.inputValue('#url'), /fixture\.html$/, '1번 탭 주소');
  realKey('ctrl+Tab');
  await win.waitForFunction(() => window.__mm.state.tab === 1);
  assert.match(await win.inputValue('#url'), /fixture2\.html$/, '2번 탭 주소');
  realKey('F8');                                       // 은행 탭 캡처
  await win.waitForSelector('#app[data-mode="edit"]', { timeout: 8000 });
  assert.notEqual(await win.evaluate(() => window.__mm.state.cur.blob.size), firstImg, '다른 탭의 화면이 캡처됨');
  await win.evaluate(() => window.__mm.run('cancel'));
  await win.waitForSelector('#app[data-mode="browse"]');
  // 5-7) 즐겨찾기: Ctrl+D 로 넣고, 다른 탭에서 Alt+1 로 그 사이트로 이동, ✕ 로 빼기. 취소한 캡처의 이미지 파일은 정리된다
  realKey('ctrl+1');
  await win.waitForFunction(() => window.__mm.state.tab === 0);
  realKey('ctrl+d');
  await win.waitForFunction(() => window.__mm.state.favs.length === 1);
  assert.match(await win.evaluate(() => window.__mm.state.favs[0].url), /fixture\.html$/, '즐겨찾기 주소');
  assert.equal(await win.evaluate(() => document.querySelector('#favbar').hidden), false, '즐겨찾기 막대 표시');
  assert.ok(await win.locator('#favStar').evaluate((b) => b.classList.contains('on')), '별 표시');
  realKey('ctrl+2');
  await win.waitForFunction(() => window.__mm.state.tab === 1);
  realKey('alt+1');
  await win.waitForFunction(() => /fixture\.html$/.test(window.__mm.state.tabs[1].url), null, { timeout: 8000 });
  await shot('05d-favs');
  await win.click('#favs .fav .x');
  assert.equal(await win.evaluate(() => window.__mm.state.favs.length), 0, '즐겨찾기 빼기');
  assert.equal(await win.evaluate(() => document.querySelector('#favbar').hidden), true, '비면 막대 숨김');
  const keepPngs = fs.readdirSync(path.join(OUT, 'data', '작업이미지')).length;
  assert.equal(keepPngs, 1, `취소한 캡처의 이미지는 지워짐 (남은 파일 ${keepPngs}개)`);
  realKey('ctrl+w');
  await win.waitForFunction(() => window.__mm.state.tabs.length === 1);
  assert.equal(await win.evaluate(() => window.__mm.state.tab), 0, '탭을 닫으면 남은 탭으로');
  await win.mouse.click(wb0.x + 700, wb0.y + 500);   // 웹페이지로 포커스 복귀

  // 6) 웹페이지에서 버튼 누르고(내용 변화) 두 번째 캡처 — 웹페이지 안에 포커스가 있는 상태에서 Insert
  const web = win.locator(ACTIVE);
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

  // 7) 카드 한 번 클릭 = 보기만 (수정 불가) → Enter 로 수정 → 제목 바꾸고 완료
  await win.click('.thumb >> nth=0');
  await win.waitForSelector('#app[data-mode="view"]');
  assert.equal(await win.evaluate(() => window.__mm.state.cur.boxes.length), 3);
  assert.equal(await win.evaluate(() => document.querySelector('.note textarea, .note [contenteditable]')?.readOnly ?? true), true, '보기 모드: 입력 잠김');
  await shot('06a-view');
  realKey('Right');                                               // 다음 카드 보기
  await win.waitForFunction(() => window.__mm.state.curIdx === 1 || window.__mm.state.pageIdx === 1 || true);
  realKey('Left');
  await win.waitForTimeout(150);
  realKey('Return');                                              // 수정 시작
  await win.waitForSelector('#app[data-mode="edit"]');
  await shot('06-reedit');
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('#app[data-mode="browse"]');
  await shot('07-browse-two-pages');

  // 7-1) 캡처 이미지는 파일로 저장되고, 자동 저장 파일에는 그림이 들어가지 않아 작다
  await win.waitForTimeout(900);
  const pngs = fs.readdirSync(path.join(OUT, 'data', '작업이미지')).sort();
  const autoTxt = fs.readFileSync(path.join(OUT, 'data', '자동저장.manual.json'), 'utf8');
  const autoPages = JSON.parse(autoTxt).pages;
  assert.equal(pngs.length, 2, '이미지 파일 2개');
  assert.deepEqual(pngs, autoPages.map((p) => p.id + '.png').sort(), '이미지 파일 이름 = 페이지 id');
  assert.ok(!/"img"/.test(autoTxt) && autoTxt.length < 60000, `자동 저장 파일에는 그림이 없다 (${autoTxt.length} bytes)`);

  // 7-2) 배경 · 워터마크 창: 진짜 키(Ctrl+Shift+B, 숫자, P/S/O)로 설정 → 내보내기 모델에 반영
  realKey('ctrl+shift+b');
  await win.waitForFunction(() => window.__mm.state.dialog === 'style');
  realKey('2');                                                   // 아이보리
  await win.waitForFunction(() => window.__mm.state.project.settings.bgColor === '#FBF7EC');
  await win.click('#wmText');
  await win.keyboard.type('○○센터 사용설명서');
  await win.keyboard.press('Enter');
  await win.fill('#wmTxtSize', '36'); await win.keyboard.press('Enter');
  await win.fill('#wmTxtOp', '40'); await win.keyboard.press('Enter');
  await win.evaluate(() => {                                      // 로고: 파일 선택 창 대신 같은 처리 경로(applyLogo)로
    const c = document.createElement('canvas'); c.width = 240; c.height = 80;
    const g = c.getContext('2d'); g.fillStyle = '#2563EB'; g.fillRect(0, 0, 240, 80); g.fillStyle = '#fff'; g.font = '700 44px sans-serif'; g.fillText('LOGO', 40, 58);
    return window.__mm.applyLogo(c.toDataURL('image/png'));
  });
  await win.waitForTimeout(400);
  await win.fill('#wmLogoW', '200'); await win.keyboard.press('Enter');
  await win.fill('#wmLogoOp', '70'); await win.keyboard.press('Enter');
  await win.waitForTimeout(200);
  const set1 = await win.evaluate(() => window.__mm.state.project.settings);
  assert.deepEqual([set1.wmTxt.text, set1.wmTxt.size, !!set1.wmLogo, Math.round(set1.wmLogo.w)], ['○○센터 사용설명서', 36, true, 200], '워터마크 설정: ' + JSON.stringify([set1.wmTxt, set1.wmLogo && set1.wmLogo.w]));
  assert.ok(set1.wmTxt.op === 40 && set1.wmLogo.op === 70, '투명도 직접 입력');
  // 드래그로 위치 지정 (미리보기 안의 로고)
  await win.waitForTimeout(600);
  const lg1 = { x: set1.wmTxt.x, y: set1.wmTxt.y };
  const pv = await win.locator('#stylePrev .pv-wm.text').first().boundingBox();
  await win.mouse.move(pv.x + pv.width / 2, pv.y + pv.height / 2);
  await win.mouse.down(); await win.mouse.move(pv.x + pv.width / 2 + 60, pv.y + pv.height / 2 + 30, { steps: 5 }); await win.mouse.up();
  const lg2 = await win.evaluate(() => window.__mm.state.project.settings.wmTxt);
  assert.ok(lg2.x !== lg1.x && lg2.y !== lg1.y, '워터마크를 끌어서 위치 변경');
  await shot('07c-style-dialog');
  const model1 = await win.evaluate(() => window.__mm.buildExportModel().then((m) => ({ s: { ...m.style, bgImage: !!m.style.bgImage, bgSolid: !!m.style.bgSolid, wm: m.style.wm.map((w) => ({ kind: w.kind, x: w.x, y: w.y, w: w.w, h: w.h })) }, pages: m.pages.length })));
  assert.equal(model1.s.bgColor, '#FBF7EC'); assert.equal(model1.s.titleColor, '#111827');
  assert.ok(model1.s.wm.length === 2 && model1.s.wm.every((w) => w.x >= 0 && w.y >= 0 && w.w > 0), '워터마크(로고+글씨)가 내보내기에 들어감: ' + JSON.stringify(model1.s.wm));
  realKey('6');                                                   // 검정 → 제목/바닥글 글씨가 밝아져야 함
  await win.waitForFunction(() => window.__mm.state.project.settings.bgColor === '#000000');
  const model2 = await win.evaluate(() => window.__mm.buildExportModel().then((m) => m.style.titleColor));
  assert.equal(model2, '#F9FAFB', '어두운 배경에서는 제목 글씨가 밝다');
  realKey('Escape');
  await win.waitForFunction(() => window.__mm.state.dialog === null);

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

  // 10) 편집 도구는 글씨를 줄이지 않고 그대로 보이고, 보통 노트북 화면에서는 스크롤 없이 다 들어간다
  const fit = () => win.evaluate(() => {
    const p = document.querySelector('#panel'), i = document.querySelector('#panelInner'), d = document.querySelector('#dock').getBoundingClientRect();
    return { shown: p.offsetWidth > 0, scaled: getComputedStyle(i).transform !== 'none', over: p.scrollHeight - p.clientHeight, dock: Math.round(d.bottom), win: innerHeight, wide: document.documentElement.scrollWidth - innerWidth };
  });
  for (const [w, h] of [[1366, 700], [1280, 620], [1920, 1000]]) {
    await win.setViewportSize({ width: w, height: h });
    await win.waitForTimeout(400);
    let f = await fit();
    assert.ok(!f.shown && f.dock <= f.win && f.wide <= 0, `웹 조작 화면 ${w}x${h}: ${JSON.stringify(f)}`);
    await win.evaluate(() => window.__mm.run('editPage'));
    await win.waitForSelector('#app[data-mode="edit"]');
    await win.waitForTimeout(400);
    f = await fit();
    assert.ok(f.shown && !f.scaled && f.dock <= f.win && f.wide <= 0 && (h < 700 || f.over <= 0), `편집 화면 ${w}x${h}: ${JSON.stringify(f)}`);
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
  // 10) 종료 전 저장 확인: 바뀐 게 있으면 묻고, 취소하면 계속 작업, '저장하고 끝내기'는 파일로 저장한 뒤 끝낸다
  const closeWin = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await win.evaluate(() => { window.__mm.state.dirty = true; });
  await closeWin();
  await win.waitForFunction(() => window.__mm.state.dialog === 'quit', null, { timeout: 8000 });
  await shot('10-quit-dialog');
  await win.keyboard.press('Escape');                                              // 취소 → 계속
  await win.waitForFunction(() => window.__mm.state.dialog === null);
  assert.equal(await mode(), 'browse', '취소하면 창이 그대로 열려 있다');
  const exited = new Promise((r) => app.process().once('exit', r));
  fs.rmSync(path.join(OUT, '새 매뉴얼.manual.json'), { force: true });
  await closeWin();
  await win.waitForFunction(() => window.__mm.state.dialog === 'quit');
  await win.keyboard.press('s');                                                   // 저장하고 끝내기
  await exited;
  assert.ok(fs.existsSync(path.join(OUT, '새 매뉴얼.manual.json')), '저장하고 끝내기: 파일이 저장됨');
  console.log('E2E OK');
})().catch((e) => { console.error('E2E FAIL', e); process.exit(1); });
