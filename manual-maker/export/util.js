// 내보내기 공용 도우미
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
module.exports = { esc, FONT: require('../src/layout.js').FONT };
