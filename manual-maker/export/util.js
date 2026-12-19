// 내보내기 공용 도우미
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 배경 · 워터마크 · 글씨색 (없으면 흰 바탕 기본값) */
const styleOf = (model) => Object.assign({ bgColor: '#FFFFFF', titleColor: '#111827', footColor: '#6B7280', bgImage: null, bgSolid: null, watermark: null }, model.style);
const FONT = require('../src/layout.js').FONT;
const baseText = (bold, color) => ({ css: FONT, face: '맑은 고딕', bold, italic: false, underline: false, strike: false, color });
/** 제목 · 설명 글씨 모양 (글꼴, 굵기, 기울임, 밑줄, 취소선, 색) */
const textOf = (model) => {
  const S = styleOf(model), t = model.text || {};
  return { title: Object.assign(baseText(true, S.titleColor), t.title), note: Object.assign(baseText(false, '#111827'), t.note) };
};
const cssDeco = (t) => [t.underline && 'underline', t.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
module.exports = { esc, styleOf, textOf, cssDeco, FONT };
