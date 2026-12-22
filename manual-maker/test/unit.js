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
    for (const scope of s.scope === 'all' ? ['browse', 'edit', 'view', 'style', 'quit'] : [s.scope]) {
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
// 화면을 단순하게 하려고 버튼 없이 단축키로만 두는 것 (같은 일을 하는 다른 버튼이나 마우스 동작이 있다)
const NO_BUTTON = ['prevPage', 'nextPage', 'titleSmaller', 'titleBigger', 'noteSmaller', 'noteBigger'];
for (const s of SC.SHORTCUTS) {
  assert.ok(new RegExp(`\\b${s.id}\\b`).test(app), `단축키 "${s.id}" 의 동작이 없습니다`);
  if (!NO_BUTTON.includes(s.id)) assert.ok(acts.includes(s.id) || html.includes(`data-keys="${s.id}"`), `단축키 "${s.id}" 에 해당하는 버튼/입력칸이 화면에 없습니다`);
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

assert.deepEqual(['Ctrl+PageUp', 'Alt+Up', 'Alt+Shift+Left'].map(SC.pretty), ['Ctrl + PgUp', 'Alt + ↑', 'Alt + Shift + ←']);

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
// 5) 설명칸은 글자 크기·글 양에 맞춰 줄어들고, 줄어든 만큼 그림이 커진다
const long = '설명이 조금 긴 문장입니다. '.repeat(6);
const withText = (layout, n, text, extra) => ({ ...mk(layout, n), ...extra, boxes: mk(layout, n).boxes.map((b) => ({ ...b, text })) });
for (const layout of ['below', 'left', 'right']) {
  const big = Layout.layoutPage(withText(layout, 3, long), { noteMax: 24 });
  const small = Layout.layoutPage(withText(layout, 3, long), { noteMax: 12 });
  const sum = (lo) => lo.notes.reduce((a, n) => a + n.h, 0);
  assert.ok(sum(small) < sum(big), `${layout}: 글씨를 줄이면 설명칸 높이도 줄어야 함 (${sum(big)} → ${sum(small)})`);
  assert.ok(small.img.w * small.img.h > big.img.w * big.img.h, `${layout}: 설명칸이 줄면 그림이 커져야 함`);
  const short = Layout.layoutPage(withText(layout, 3, '짧은 설명'), { noteMax: 18 });
  assert.ok(sum(short) <= sum(Layout.layoutPage(withText(layout, 3, long), { noteMax: 18 })), `${layout}: 설명이 짧으면 칸이 작거나 같아야 함`);
  assert.ok(short.notes.every((n) => n.h >= 52), '칸 최소 높이');
  assert.ok(small.notes.every((n) => n.y + n.h <= Layout.H), `${layout}: 설명칸이 페이지 밖으로 나가지 않음`);
}
// 설명칸 너비(왼쪽/오른쪽)와 한 줄 칸 수(아래)
const narrow = Layout.layoutPage({ ...mk('left', 2), noteW: 240 }), wide = Layout.layoutPage({ ...mk('left', 2), noteW: 520 });
assert.ok(narrow.notes[0].w === 240 && wide.notes[0].w === 520 && narrow.img.w > wide.img.w, '설명칸 너비 조절');
assert.ok(narrow.divider && !narrow.divider.horizontal && Layout.layoutPage(mk('below', 2)).divider.horizontal === true, '손잡이: 왼쪽/오른쪽 = 세로, 아래 = 가로');
const c1 = Layout.layoutPage({ ...mk('below', 4), cols: 1 }), c4 = Layout.layoutPage({ ...mk('below', 4), cols: 4 });
assert.ok(c1.cols === 1 && c4.cols === 4 && c1.notes[0].w > c4.notes[0].w, '한 줄 칸 수 조절');
// 아래 배치: 설명 영역 높이를 끌어서 정한다 (noteH) — 모자라면 글씨가 줄고, 남으면 칸이 늘어난다
const longText = '설명이 꽤 긴 문장입니다. '.repeat(10);
const bt = (extra) => Layout.layoutPage({ ...withText('below', 3, longText), ...extra }, { noteMax: 20 });
const autoH = bt({}), big = bt({ noteH: 330 }), tiny = bt({ noteH: 120 });
assert.ok(Math.abs(big.notesH - 330) < 1 && Math.abs(tiny.notesH - 120) < 1, `설명 영역 높이가 끈 값을 따름: ${big.notesH}, ${tiny.notesH}`);
assert.ok(big.img.h < autoH.img.h || autoH.notesH >= 330, '설명 영역을 키우면 그림이 작아짐');
assert.ok(tiny.img.h > big.img.h && tiny.fs <= big.fs, '설명 영역을 줄이면 그림이 커지고 글씨가 같거나 작아짐');
assert.ok(bt({ noteH: 99999 }).notesH <= Math.round(Layout.CONTENT_H_FOR_TEST || 612 * 0.7) + 1, '설명 영역 최대 높이 제한');
// 글꼴 · 글씨 모양 기본값
assert.equal(Layout.FONTS.length, 6);
assert.equal(Layout.fontOf('nope').id, 'malgun', '모르는 글꼴은 맑은 고딕으로');
assert.deepEqual(Layout.defaultTextStyle(true), { font: 'malgun', bold: true, italic: false, underline: false, strike: false, color: '' });
// 배경 · 워터마크
assert.equal(Layout.textColors('#000000').dark, true);
assert.equal(Layout.textColors('#FBF7EC').dark, false);
for (const pos of ['br', 'tr', 'bl', 'tl', 'c']) {
  const r = Layout.watermarkRect(pos, 200, 40);
  assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= Layout.W && r.y + r.h <= Layout.H, `워터마크 ${pos} 가 페이지 안에 있음`);
}
console.log(`unit OK (단축키 ${SC.SHORTCUTS.length}개, 버튼 ${new Set(acts).size}개)`);
