// PDF 내보내기 — 화면과 같은 1280×720 좌표로 HTML 을 만들어 Chromium 으로 인쇄한다 (글자는 선택·검색 가능).
const fs = require('fs');
const os = require('os');
const path = require('path');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const box = (r) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;`;

function buildHtml(model) {
  const font = "'Malgun Gothic','Apple SD Gothic Neo','NanumGothic','Noto Sans CJK KR','Noto Sans KR',sans-serif";
  const pages = model.pages.map((p) => {
    const notes = p.notes.map((n) => `
      <div class="note" style="${box(n)}">
        <div class="badge" style="left:${n.badge.x - n.x}px;top:${n.badge.y - n.y}px;background:${n.color}">${esc(n.num)}</div>
        <div class="ntext" style="left:${n.textRect.x - n.x}px;top:${n.textRect.y - n.y}px;width:${n.textRect.w}px;height:${n.textRect.h}px;font-size:${n.fs}px">${esc(n.text)}</div>
      </div>`).join('');
    return `<section class="sheet">
      ${p.title ? `<div class="title" style="${box(p.titleRect)}">${esc(p.title)}</div>` : ''}
      <img class="fig" style="${box(p.img)}" src="${p.image}">
      ${notes}
      <div class="foot" style="${box(p.footerRect)}"><span>${esc(model.title)}</span><span>${p.no} / ${p.total}</span></div>
    </section>`;
  }).join('\n');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(model.title)}</title><style>
    @page { size: ${model.W}px ${model.H}px; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; font-family: ${font}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet { position: relative; width: ${model.W}px; height: ${model.H}px; overflow: hidden; page-break-after: always; break-after: page; background: #fff; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    .sheet > * { position: absolute; }
    .title { font: 800 ${model.titleSize || 26}px/46px ${font}; color: #111827; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .foot { display: flex; justify-content: space-between; font-size: 12px; line-height: 20px; color: #6b7280; }
    .note { background: #fff; border: 1px solid #d0d5dd; border-radius: 10px; }
    .note > * { position: absolute; }
    .badge { width: 30px; height: 30px; border-radius: 50%; border: 2px solid #fff; color: #fff; font: 800 15px/26px ${font}; text-align: center; }
    .ntext { line-height: 1.42; color: #111827; white-space: pre-wrap; word-break: break-all; overflow: hidden; }
  </style></head><body>${pages}</body></html>`;
}

async function exportPdf(model, file, BrowserWindow) {
  const tmp = path.join(os.tmpdir(), `manual-maker-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tmp, buildHtml(model));
  const win = new BrowserWindow({ show: false, width: model.W, height: model.H, webPreferences: { sandbox: true, javascript: false } });
  try {
    await win.loadFile(tmp);
    // 이미지 디코딩이 끝날 때까지 한 박자 쉰다
    await new Promise((r) => setTimeout(r, 150));
    const buf = await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    fs.writeFileSync(file, buf);
  } finally {
    win.destroy();
    fs.rm(tmp, () => {});
  }
}

module.exports = { exportPdf, buildHtml };
