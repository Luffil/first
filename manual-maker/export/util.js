// 내보내기 공용 도우미
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 배경 · 워터마크 · 글씨색 (없으면 흰 바탕 기본값) */
const styleOf = (model) => Object.assign({ bgColor: '#FFFFFF', titleColor: '#111827', footColor: '#6B7280', bgImage: null, bgSolid: null, watermark: null }, model.style);
module.exports = { esc, styleOf, FONT: require('../src/layout.js').FONT };
