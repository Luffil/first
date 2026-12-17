// 단위 테스트: 단축키 충돌 없음 / 모든 버튼에 단축키 / 모든 단축키에 동작 / 레이아웃 계산
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const SC = require('../src/shortcuts.js');
const Layout = require('../src/layout.js');

// 1) 같은 범위에서 겹치는 키가 없어야 한다
const seen = {};
for (const s of SC.SHORTCUTS) {
  for (const k of s.keys) {
    for (const scope of s.scope === 'all' ? ['browse', 'edit'] : [s.scope]) {
      const key = scope + ':' + k;
      assert.ok(!seen[key], `단축키 충돌: ${key} (${seen[key]} / ${s.id})`);
      seen[key] = s.id;
    }
  }
}

// 2) 화면의 모든 버튼(data-act)에 단축키가 있고, app.js 에 동작이 있어야 한다
const html = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
const acts = [...html.matchAll(/data-act="(\w+)"/g)].map((m) => m[1]);
for (const a of new Set(acts)) {
  assert.ok(SC.SHORTCUTS.some((s) => s.id === a), `버튼 "${a}" 에 단축키가 없습니다`);
  assert.ok(new RegExp(`\\b${a}\\b\\s*[:,(]|\\b${a}\\b,`).test(app), `동작 "${a}" 이 app.js 에 없습니다`);
}
for (const s of SC.SHORTCUTS) {
  assert.ok(new RegExp(`\\b${s.id}\\b`).test(app), `단축키 "${s.id}" 의 동작이 없습니다`);
  assert.ok(acts.includes(s.id) || html.includes(`data-keys="${s.id}"`), `단축키 "${s.id}" 에 해당하는 버튼/입력칸이 화면에 없습니다`);
}

// 3) 키 해석
const ev = (key, o = {}) => ({ key, ctrl: !!o.ctrl, shift: !!o.shift, alt: !!o.alt });
assert.equal(SC.find(ev('Insert'), 'browse', false), 'capture');
assert.equal(SC.find(ev('Insert'), 'edit', false), null);
assert.equal(SC.find(ev('Enter', { ctrl: true }), 'edit', true), 'done');
assert.equal(SC.find(ev('z', { ctrl: true }), 'edit', true), null, '입력칸에서는 글자 되돌리기를 방해하지 않는다');
assert.equal(SC.find(ev('z', { ctrl: true }), 'edit', false), 'undo');
assert.equal(SC.find(ev('P', { ctrl: true, shift: true }), 'browse', false), 'exportPptx');
assert.equal(SC.findForWebview(ev('Delete'), 'edit'), null);
assert.equal(SC.findForWebview(ev('Insert'), 'browse'), 'capture');
assert.equal(SC.findForWebview(ev('p', { ctrl: true }), 'browse'), 'exportPdf');
assert.equal(SC.findForWebview(ev('z', { ctrl: true }), 'browse'), null, '웹페이지 안 Ctrl+Z 는 건드리지 않는다');

// 3-2) 한글 입력기가 켜져 있어 key 가 'ㅅ' 으로 와도 물리 키(code)로 Alt+T 를 알아본다
assert.equal(SC.find({ key: 'ㅅ', code: 'KeyT', alt: true }, 'browse', false), 'toggleTitleReuse');
assert.equal(SC.find({ key: 'ㄴ', code: 'KeyS', ctrl: true }, 'browse', false), 'save');
assert.equal(SC.find({ key: '[', code: 'BracketLeft', alt: true }, 'edit', true), 'titleSmaller');

// 4) 레이아웃
const mk = (layout, n) => ({ layout, imgW: 1300, imgH: 745, boxes: Array.from({ length: n }, (_, i) => ({ id: 'b' + i, x: 0, y: 0, w: 10, h: 10, num: i + 1, text: '설명 '.repeat(i + 1), color: '#E5322D' })) });
for (const layout of ['below', 'left', 'right']) {
  for (const n of [0, 1, 2, 3, 4, 5, 6, 9]) {
    const lo = Layout.layoutPage(mk(layout, n));
    assert.equal(lo.notes.length, n);
    const inside = (r) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= Layout.W + 0.5 && r.y + r.h <= Layout.H + 0.5;
    assert.ok(inside(lo.img) && inside(lo.fig), `${layout}/${n}: 그림이 페이지 밖으로 나감`);
    lo.notes.forEach((r) => assert.ok(inside(r), `${layout}/${n}: 설명칸이 페이지 밖으로 나감`));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = lo.notes[i], b = lo.notes[j];
      assert.ok(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5, `${layout}/${n}: 설명칸끼리 겹침`);
    }
    const f = lo.fig;
    lo.notes.forEach((r) => assert.ok(r.x + r.w <= f.x + 0.5 || f.x + f.w <= r.x + 0.5 || r.y + r.h <= f.y + 0.5 || f.y + f.h <= r.y + 0.5, `${layout}/${n}: 설명칸과 그림이 겹침`));
  }
}
console.log(`unit OK (단축키 ${SC.SHORTCUTS.length}개, 버튼 ${new Set(acts).size}개)`);
