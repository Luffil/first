// 다른 프로그램 화면 찍기(전체 단축키 + 영역 선택) · 그림 파일 불러오기 · 붙여넣기 · 끌어놓기 (xvfb-run -a node test/external.js)
const { _electron: electron } = require('playwright');
const path = require('path');
const { execSync } = require('child_process');
const fs = require('fs');
const assert = require('assert');
const zlib = require('zlib');

const ROOT = process.env.APP || path.join(__dirname, '..');
const OUT = process.env.OUT || '/tmp/mm-ext';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 작은 PNG 만들기 (w×h 단색)
function png(w, h, rgb) {
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const f1 = path.join(OUT, 'a.png'), f2 = path.join(OUT, 'b.png');
fs.writeFileSync(f1, png(300, 200, [200, 40, 40])); fs.writeFileSync(f2, png(120, 90, [40, 40, 200]));

(async () => {
  const app = await electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox'], env: { ...process.env, MM_TEST_DIR: OUT, MM_TEST_IMAGES: f1 } });
  const win = await app.firstWindow();
  const errors = [];
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(String(e)));
  win.on('dialog', (d) => d.accept());
  await win.setViewportSize({ width: 1400, height: 900 });
  await win.waitForSelector('#webwrap .tabview.active');
  const mm = (fn, a) => win.evaluate(fn, a);
  const mode = () => mm(() => document.querySelector('#app').dataset.mode);

  // 1) 그림 파일 불러오기 (한 장 → 바로 편집)
  await mm(() => window.__mm.run('importImage'));
  await win.waitForSelector('#app[data-mode="edit"]', { timeout: 8000 });
  assert.deepEqual(await mm(() => [window.__mm.state.cur.imgW, window.__mm.state.cur.imgH]), [300, 200], '불러온 그림 크기');
  await win.keyboard.press('Escape');
  await win.evaluate(() => window.__mm.run('cancel'));
  await win.waitForSelector('#app[data-mode="browse"]');

  // 2) 클립보드 그림 붙여넣기
  await mm(async (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([u], { type: 'image/png' }) })]); }, fs.readFileSync(f2).toString('base64'));
  await mm(() => window.__mm.run('pasteImage'));
  await win.waitForSelector('#app[data-mode="edit"]', { timeout: 8000 });
  assert.deepEqual(await mm(() => [window.__mm.state.cur.imgW, window.__mm.state.cur.imgH]), [120, 90], '붙여넣은 그림 크기');
  // 설명 없이 저장해도 편집 화면에서 본 그림 크기 그대로 저장된다 (저장하면 갑자기 커지지 않는다)
  const seen = await mm(() => { const i = window.__mm.state.lo.img; return [Math.round(i.w), Math.round(i.h)]; });
  await mm(() => window.__mm.run('done'));
  await win.waitForSelector('#app[data-mode="browse"]');
  assert.equal(await mm(() => window.__mm.state.project.pages.length), 1);
  const saved = await mm(() => window.__mm.buildExportModel('pptx').then((m) => [Math.round(m.pages[0].img.w), Math.round(m.pages[0].img.h)]));
  assert.deepEqual(saved, seen, '편집 화면과 저장 결과의 그림 크기가 같다');
  // A4 2장씩: 페이지가 A4 가로 비율(1000×707)이 되고 그림은 틀 안에 있다
  await mm(() => window.__mm.run('sheetA4'));
  const a4 = await mm(() => window.__mm.buildExportModel('pptx').then((m) => ({ W: m.W, H: m.H, img: m.pages[0].img, foot: m.pages[0].footerRect })));
  assert.deepEqual([a4.W, a4.H], [1000, 707]);
  assert.ok(a4.img.x >= 0 && a4.img.x + a4.img.w <= a4.W && a4.img.y >= 0 && a4.img.y + a4.img.h <= a4.foot.y, 'A4: 그림이 틀 안에 있다 ' + JSON.stringify(a4.img));
  await mm(() => window.__mm.run('sheetWide'));

  // 3) 다른 프로그램 화면 찍기: 단축키(F8)를 기다렸다가 → 영역 선택 화면에서 드래그
  const p = mm(() => window.__mm.run('captureExternal'));
  await win.waitForTimeout(1500);
  execSync('xdotool key F8', { env: process.env });
  let ov = null;
  for (let i = 0; i < 40 && !ov; i++) { await win.waitForTimeout(250); ov = app.windows().find((w) => /overlay\.html/.test(w.url())); }
  assert.ok(ov, '영역 선택 화면이 떴다');
  await ov.waitForFunction(() => document.querySelector('#shot').naturalWidth > 0, null, { timeout: 8000 });
  await ov.mouse.move(100, 100); await ov.mouse.down(); await ov.mouse.move(420, 300, { steps: 5 }); await ov.mouse.up();
  await win.waitForSelector('#app[data-mode="edit"]', { timeout: 10000 });
  const dim = await mm(() => [window.__mm.state.cur.imgW, window.__mm.state.cur.imgH]);
  assert.ok(Math.abs(dim[0] - 320) <= 2 && Math.abs(dim[1] - 200) <= 2, '고른 영역만 잘려 들어옴: ' + dim);
  await p;
  await mm(() => window.__mm.run('cancel'));
  await win.waitForSelector('#app[data-mode="browse"]');

  // 4) 취소: F8 대신 Esc
  const p2 = mm(() => window.__mm.run('captureExternal'));
  await win.waitForTimeout(1500);
  execSync('xdotool key Escape', { env: process.env });
  await p2;
  await win.waitForFunction(() => /취소/.test(document.querySelector('#toast').textContent), null, { timeout: 8000 });
  assert.equal(await mode(), 'browse');

  // 5) 그림 파일 두 장을 창에 끌어다 놓기 → 바로 페이지 두 장
  const before = await mm(() => window.__mm.state.project.pages.length);
  await mm(async ([a, b]) => {
    const f = (n) => { const bin = atob(n), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new File([u], 'x.png', { type: 'image/png' }); };
    const dt = new DataTransfer(); dt.items.add(f(a)); dt.items.add(f(b));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [fs.readFileSync(f1).toString('base64'), fs.readFileSync(f2).toString('base64')]);
  await win.waitForFunction((n) => window.__mm.state.project.pages.length === n + 2, before, { timeout: 8000 });
  assert.equal(await mode(), 'browse');
  console.log('console errors:', errors);
  assert.deepEqual(errors, []);
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  console.log('EXTERNAL OK');
})().catch((e) => { console.error('EXTERNAL FAIL', e); process.exit(1); });
