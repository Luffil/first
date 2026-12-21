// 내보내기 공용 도우미
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 배경 · 워터마크 · 글씨색 (없으면 흰 바탕 기본값) */
const styleOf = (model) => Object.assign({ bgColor: '#FFFFFF', titleColor: '#111827', footColor: '#6B7280', bgImage: null, bgSolid: null, wm: [] }, model.style);
const FONT = require('../src/layout.js').FONT;
const baseText = (bold, color) => ({ css: FONT, face: '맑은 고딕', bold, italic: false, underline: false, strike: false, color });
/** 제목 · 설명 글씨 모양 (글꼴, 굵기, 기울임, 밑줄, 취소선, 색) */
const textOf = (model) => {
  const S = styleOf(model), t = model.text || {};
  return { title: Object.assign(baseText(true, S.titleColor), t.title), note: Object.assign(baseText(false, '#111827'), t.note) };
};
const cssDeco = (t) => [t.underline && 'underline', t.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
/**
 * 내보내기 종이 배치. model.sheet === 'a4x2' 면 A4 세로 한 장에 가로형 페이지를 위아래 2장씩 줄여 넣고,
 * 그 밖에는 가로형 페이지 한 장이 한 쪽이다. 모든 형식(PDF · PPT · HWPX)이 이 값을 같이 쓴다.
 * 좌표는 96dpi px (1280×720 기준 페이지를 k 배로 줄여 (ox, oy) 에 놓는다).
 */
const A4_PX = { w: 793.7, h: 1122.5 };            // 210 × 297 mm
const CELL_LINE = '#cfd4dc';                       // A4 2장씩일 때 작은 페이지의 테두리 색
function sheetsOf(model) {
  if (model.sheet !== 'a4x2') {
    return { W: model.W, H: model.H, a4: false, sheets: model.pages.map((p) => [{ p, k: 1, ox: 0, oy: 0 }]) };
  }
  const M = 30, GAP = 36, k = (A4_PX.w - 2 * M) / model.W, ch = model.H * k;
  const y0 = (A4_PX.h - (2 * ch + GAP)) / 2, cells = [y0, y0 + ch + GAP];
  const sheets = [];
  for (let i = 0; i < model.pages.length; i += 2) {
    sheets.push(model.pages.slice(i, i + 2).map((p, j) => ({ p, k, ox: M, oy: cells[j] })));
  }
  return { W: A4_PX.w, H: A4_PX.h, a4: true, sheets };
}
module.exports = { esc, styleOf, textOf, cssDeco, FONT, sheetsOf, CELL_LINE };
