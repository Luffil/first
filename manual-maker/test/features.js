// 새 기능 통합 테스트: 글상자·화살표·메모·기호 / 카드 보기·끌어서 순서 바꾸기·삭제 / 작업 환경 저장 / PPT 도형 (xvfb-run -a node test/features.js)
const { _electron: electron } = require('playwright');
const path = require('path');
const { execSync } = require('child_process');
const fs = require('fs');
const assert = require('assert');
const JSZip = require('jszip');
const realKey = (k) => execSync(`xdotool mousemove 500 700 key ${k}`, { env: process.env });

const ROOT = process.env.APP || path.join(__dirname, '..');
const OUT = process.env.OUT || '/tmp/mm-feat';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const app = await electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox'], env: { ...process.env, MM_TEST_DIR: OUT, MM_TEST_NEWDIR: path.join(OUT, 'newdata') } });
  const win = await app.firstWindow();
  const errors = [];
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('dialog', (d) => d.accept());
  await win.setViewportSize({ width: 1600, height: 960 });
  await win.waitForSelector('#webwrap .tabview.active');
  const shot = (n) => win.screenshot({ path: path.join(OUT, n + '.png') });
  const mm = (fn, arg) => win.evaluate(fn, arg);
  const mode = () => mm(() => document.querySelector('#app').dataset.mode);

  await win.fill('#url', 'file://' + path.join(__dirname, 'fixture.html'));
  await win.keyboard.press('Enter');
  await win.waitForTimeout(1500);

  const wb = await win.locator('#webwrap .tabview.active').boundingBox();
  const capture = async () => {
    await win.mouse.click(wb.x + 160, wb.y + 150);
    await win.waitForTimeout(250);
    realKey('Insert');
    await win.waitForSelector('#app[data-mode="edit"]', { timeout: 8000 });
    await win.waitForSelector('.imgwrap');
  };
  const drag = async (x1, y1, x2, y2) => {
    const w = await win.locator('.imgwrap').boundingBox();
    await win.mouse.move(w.x + w.width * x1, w.y + w.height * y1);
    await win.mouse.down();
    await win.mouse.move(w.x + w.width * ((x1 + x2) / 2), w.y + w.height * ((y1 + y2) / 2), { steps: 4 });
    await win.mouse.move(w.x + w.width * x2, w.y + w.height * y2, { steps: 4 });
    await win.mouse.up();
  };

  // 1) 첫 페이지: 번호 칸 1개 + 글상자(→ 자동 기호) + 화살표 + 번호 없는 메모
  await capture();
  await drag(0.04, 0.24, 0.45, 0.38);
  await win.keyboard.type('번호 설명입니다');
  await win.keyboard.press('Escape');
  await win.keyboard.press('Alt+7');
  assert.equal(await mm(() => window.__mm.state.tool), 'label', '글상자 도구');
  await drag(0.5, 0.45, 0.85, 0.58);
  await win.keyboard.type('스크롤해서 맨 밑 -> 확인');
  assert.ok((await mm(() => window.__mm.state.cur.items[0].text)).includes('→'), '"->" 가 → 로 바뀜');
  await win.keyboard.press('Escape');
  await win.keyboard.press('Alt+8');
  assert.equal(await mm(() => window.__mm.state.tool), 'arrow', '화살표 도구');
  await drag(0.5, 0.62, 0.8, 0.8);
  await win.keyboard.press('Alt+9');
  await win.keyboard.type('번호 없이 따로 적는 메모');
  await win.keyboard.press('Escape');
  const p1 = await mm(() => { const c = window.__mm.state.cur; return { boxes: c.boxes.length, items: c.items.map((i) => i.type), memos: c.memos.length }; });
  assert.deepEqual(p1, { boxes: 1, items: ['label', 'arrow'], memos: 1 }, JSON.stringify(p1));
  // 글상자 · 참고 칸 · 설명칸을 하나씩 따로 꾸미기 (크기 · 굵기 · 밑줄 · 색 · 글꼴)
  await win.click('.label textarea');
  assert.equal(await mm(() => window.__mm.state.fmtTarget), 'item', '글상자를 누르면 막대가 그 글상자를 바꾼다');
  assert.equal(await mm(() => document.querySelector('#fmtWho').textContent), '글상자');
  const lfs0 = await mm(() => Math.round(window.__mm.state.cur.items[0].fs * window.__mm.state.lo.img.scale));
  await win.keyboard.press('Control+B');                       // 글상자는 기본이 굵게 → 끔
  await win.keyboard.press('Control+U');
  await win.keyboard.press('Control+Shift+Period');
  await win.keyboard.press('Control+Shift+Period');
  await win.keyboard.press('Alt+K');
  await win.keyboard.press('Alt+F');
  const lab = await mm(() => { const it = window.__mm.state.cur.items[0], ta = document.querySelector('.label textarea'), c = getComputedStyle(ta); return { ts: it.ts, fs: Math.round(it.fs * window.__mm.state.lo.img.scale), w: c.fontWeight, d: c.textDecorationLine, f: c.fontFamily.slice(0, 20), col: c.color }; });
  assert.equal(lab.ts.bold, false); assert.equal(lab.ts.underline, true); assert.ok(lab.ts.color && lab.ts.font, JSON.stringify(lab));
  assert.equal(lab.fs, lfs0 + 2, '글상자 글씨 크게'); assert.equal(lab.w, '400'); assert.match(lab.d, /underline/);
  assert.equal(await mm(() => document.querySelector('#fmtSize').textContent), String(lab.fs), '막대의 크기 숫자 = 글상자 크기');
  // 참고 칸(번호 없음)
  await win.click('.note.memo .ntext');
  assert.equal(await mm(() => window.__mm.state.fmtTarget), 'item');
  const gl = await mm(() => window.__mm.state.cur.boxes[0].ts || null);
  await win.keyboard.press('Control+B');
  await win.keyboard.press('Control+Shift+Period'); await win.keyboard.press('Control+Shift+Period'); await win.keyboard.press('Control+Shift+Period');
  const memo = await mm(() => { const m = window.__mm.state.cur.memos[0], ta = document.querySelector('.note.memo .ntext'); return { ts: m.ts, fs: m.fs, css: getComputedStyle(ta).fontSize, w: getComputedStyle(ta).fontWeight, lay: window.__mm.state.lo.notes.find((n) => n.memo).fs }; });
  assert.ok(memo.ts.bold === true && memo.fs > 18 && memo.css === memo.fs + 'px' && memo.lay === memo.fs, '참고 칸 글씨: ' + JSON.stringify(memo));
  assert.equal(gl, null, '다른 칸은 그대로');
  // 번호 있는 설명칸: 기본은 설명 전체, "이 칸만"으로 하나만
  await win.click('.note:not(.memo) .ntext');
  assert.equal(await mm(() => window.__mm.state.fmtTarget), 'note');
  await win.keyboard.press('Alt+0');
  assert.equal(await mm(() => window.__mm.state.fmtTarget), 'item');
  await win.keyboard.press('Control+I');
  assert.deepEqual(await mm(() => [window.__mm.state.cur.boxes[0].ts, window.__mm.state.project.settings.noteStyle.italic]), [{ italic: true }, false], '이 칸만 기울임, 전체는 그대로');
  await shot('f1b-format');
  await win.keyboard.press('Alt+R');
  assert.equal(await mm(() => window.__mm.state.cur.boxes[0].ts), undefined, '기본으로 되돌리기');
  // 기호 메뉴: 글상자 칸에 클릭한 기호 넣기
  await win.click('.label textarea');
  realKey('alt+y');
  await win.waitForSelector('#symMenu:not([hidden])');
  await win.click('#symMenu .sym >> nth=3');
  assert.ok((await mm(() => window.__mm.state.cur.items[0].text)).length > 'XX'.length);
  await shot('f1-edit');
  await win.keyboard.press('Escape');
  await win.mouse.click(10, 10);
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('#app[data-mode="browse"]');

  // 2) 둘째 · 셋째 페이지 (순서 바꾸기·삭제 확인용)
  for (const t of ['둘째 칸', '셋째 칸']) {
    await capture();
    await drag(0.04, 0.3, 0.4, 0.45);
    await win.keyboard.type(t);
    await win.keyboard.press('Escape');
    await win.keyboard.press('Control+Enter');
    await win.waitForSelector('#app[data-mode="browse"]');
  }
  const order = () => mm(() => window.__mm.state.project.pages.map((p) => (p.boxes[0] || {}).text || ''));
  assert.deepEqual(await order(), ['번호 설명입니다', '둘째 칸', '셋째 칸']);

  // 3) 카드 끌어서 순서 바꾸기 (셋째 → 맨 앞)
  const th = win.locator('.thumb');
  const b0 = await th.nth(0).boundingBox();
  await th.nth(2).dragTo(th.nth(0), { targetPosition: { x: 4, y: b0.height / 2 } });
  await win.waitForTimeout(200);
  assert.deepEqual(await order(), ['셋째 칸', '번호 설명입니다', '둘째 칸'], '끌어서 놓기로 순서 변경');

  // 4) 한 번 클릭 = 보기만, 입력 잠김 / Enter = 수정 시작 / Escape 로 닫기
  await th.nth(1).click();
  await win.waitForSelector('#app[data-mode="view"]');
  assert.equal(await mm(() => window.__mm.state.cur.items.length), 2);
  await shot('f2-view');
  assert.ok(await mm(() => [...document.querySelectorAll('.ntext, .label textarea')].every((t) => t.readOnly)), '보기 모드: 입력 잠김');
  await win.keyboard.press('ArrowRight');
  await win.waitForTimeout(300);
  assert.equal(await mm(() => window.__mm.state.curIndex), 2, '→ 다음 카드');
  await win.keyboard.press('ArrowLeft');
  await win.waitForTimeout(300);
  await win.keyboard.press('Enter');
  await win.waitForSelector('#app[data-mode="edit"]');
  await win.keyboard.press('Control+Enter');
  await win.waitForSelector('#app[data-mode="browse"]');
  await th.nth(0).click();
  await win.waitForSelector('#app[data-mode="view"]');
  await win.keyboard.press('Escape');
  await win.waitForSelector('#app[data-mode="browse"]');

  // 5) 카드 ✕ 삭제
  await th.nth(2).hover();
  await th.nth(2).locator('.tx').click();
  await win.waitForTimeout(200);
  assert.deepEqual(await order(), ['셋째 칸', '번호 설명입니다'], '✕ 로 카드 삭제');

  // 6) 저장 파일에 작업 환경이 같이 들어가고, 불러오면 이어진다
  await mm(() => { window.__mm.state.favs.push({ name: '시험즐겨찾기', url: 'https://example.com/' }); });
  await win.keyboard.press('Control+s');
  await win.waitForFunction(() => /작업을 저장/.test(document.querySelector('#toast').textContent), null, { timeout: 15000 });
  const file = fs.readdirSync(OUT).find((f) => f.endsWith('.manual.json'));
  const saved = JSON.parse(fs.readFileSync(path.join(OUT, file), 'utf8'));
  assert.ok(saved.workspace && saved.workspace.tabs.length >= 1 && /fixture\.html/.test(saved.workspace.tabs[0].url), '저장 파일에 탭 주소가 있다');
  assert.ok(saved.workspace.favs.some((f) => f.name === '시험즐겨찾기'));
  assert.ok(saved.pages[1].items.length === 2 && saved.pages[1].memos.length === 1, '글상자·화살표·메모가 저장됨');
  await mm(() => { window.__mm.state.favs.length = 0; });
  await mm((j) => window.__mm.loadProject(j, { workspace: true }), JSON.stringify(saved));
  await win.waitForTimeout(500);
  assert.ok(await mm(() => window.__mm.state.favs.some((f) => f.name === '시험즐겨찾기')), '불러오면 즐겨찾기가 돌아온다');
  assert.equal(await mm(() => window.__mm.state.project.pages.length), 2);

  // 7) PPT: 네모칸·글상자·화살표가 PowerPoint 도형으로 들어간다
  await mm(() => window.__mm.run('exportPptx'));
  await win.waitForFunction(() => /PPT 파일을 저장/.test(document.querySelector('#toast').textContent), null, { timeout: 30000 });
  const pptx = fs.readdirSync(OUT).find((f) => f.endsWith('.pptx'));
  const z = await JSZip.loadAsync(fs.readFileSync(path.join(OUT, pptx)));
  const slides = Object.keys(z.files).filter((n) => /ppt\/slides\/slide\d+\.xml$/.test(n));
  const xml = (await Promise.all(slides.map((n) => z.file(n).async('string')))).join('');
  assert.ok(/prst="rect"/.test(xml) && /prst="line"/.test(xml) && /tailEnd type="triangle"/.test(xml) && /스크롤해서 맨 밑 → 확인/.test(xml) && /번호 없이 따로 적는 메모/.test(xml), 'PPT 에 도형과 글이 들어감');

  // 8) A4 세로 2장씩: 페이지 2장 → 종이 1장 (PDF 실제 생성)
  await mm(() => window.__mm.run('sheetA4'));
  assert.equal(await mm(() => window.__mm.state.sheet), 'a4x2');
  fs.rmSync(path.join(OUT, '새 매뉴얼.pdf'), { force: true });
  await mm(() => window.__mm.run('exportPdf'));
  await win.waitForFunction(() => /PDF 파일을 저장/.test(document.querySelector('#toast').textContent), null, { timeout: 30000 });
  const pdf = fs.readFileSync(path.join(OUT, '새 매뉴얼.pdf'), 'latin1');
  assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g) || []).length, 1, 'A4 PDF: 종이 1장');
  const mb = pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
  assert.ok(mb && Math.abs(+mb[1] - 595) < 3 && Math.abs(+mb[2] - 842) < 3, 'A4 PDF: 종이 크기 ' + (mb && mb.slice(1)));
  await mm(() => window.__mm.run('sheetWide'));

  await shot('f3-end');
  assert.deepEqual(errors, [], '콘솔 오류: ' + errors.join(' | '));
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  console.log('FEATURES OK');
})().catch((e) => { console.error('FEATURES FAIL', e); process.exit(1); });
