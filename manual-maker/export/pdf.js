// PDF 내보내기 — 화면과 같은 1280×720 좌표로 HTML 을 만들어 Chromium 으로 인쇄한다 (글자는 선택·검색 가능).
const fs = require('fs');
const os = require('os');
const path = require('path');

const { esc, styleOf, textOf, cssDeco, FONT, sheetsOf } = require('./util.js');
const box = (r) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;`;

function buildHtml(model) {
  const font = FONT, S = styleOf(model), T = textOf(model).title, N = textOf(model).note;
  const SH = sheetsOf(model);
  const pageHtml = (p) => {
    const notes = p.notes.map((n) => `
      <div class="note" style="${box(n)}">
        <div class="badge" style="left:${n.badge.x - n.x}px;top:${n.badge.y - n.y}px;background:${n.color}">${esc(n.num)}</div>
        <div class="ntext" style="left:${n.textRect.x - n.x}px;top:${n.textRect.y - n.y}px;width:${n.textRect.w}px;height:${n.textRect.h}px;font-size:${n.fs}px${n.st ? `;font-family:${n.st.css};font-weight:${n.st.bold ? 700 : 400};font-style:${n.st.italic ? 'italic' : 'normal'};text-decoration:${cssDeco(n.st)};color:${n.st.color}` : ''}">${esc(n.text)}</div>
      </div>`).join('');
    return `<div class="pg">
      ${S.bgImage ? `<img class="bgimg" style="left:0;top:0;width:100%;height:100%" src="${S.bgImage}">` : ''}
      ${p.title ? `<div class="title" style="${box(p.titleRect)}">${esc(p.title)}</div>` : ''}
      <img class="fig" style="${box(p.img)}" src="${p.image}">
      ${notes}
      <div class="foot" style="${box(p.footerRect)}"><span>${esc(model.title)}</span><span>${p.no} / ${p.total}</span></div>
      ${S.wm.map((w) => `<img style="${box(w)}" src="${w.baked}">`).join('')}
    </div>`;
  };
  // 한 쪽 = 가로형 페이지 1장(기본) 또는 A4 세로 한 장에 위아래 2장
  const pages = SH.sheets.map((cells) => `<section class="sheet">${cells.map((c) => `<div class="cell" style="left:${c.ox}px;top:${c.oy}px;${c.k === 1 ? '' : `transform:scale(${c.k});`}">${pageHtml(c.p)}</div>`).join('')}</section>`).join('\n');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(model.title)}</title><style>
    @page { size: ${SH.W}px ${SH.H}px; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; font-family: ${font}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet { position: relative; width: ${SH.W}px; height: ${SH.H}px; overflow: hidden; page-break-after: always; break-after: page; background: ${SH.a4 ? '#fff' : S.bgColor}; }
    .cell { position: absolute; width: ${model.W}px; height: ${model.H}px; transform-origin: 0 0; ${SH.a4 ? 'outline: 1px solid #cfd4dc;' : ''} }
    .pg { position: relative; width: ${model.W}px; height: ${model.H}px; overflow: hidden; background: ${S.bgColor}; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    .pg > * { position: absolute; }
    .title { font-family: ${T.css}; font-weight: ${T.bold ? 800 : 400}; font-style: ${T.italic ? 'italic' : 'normal'}; text-decoration: ${cssDeco(T)}; font-size: ${model.titleSize || 26}px; line-height: 46px; color: ${T.color}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .foot { display: flex; justify-content: space-between; font-size: 12px; line-height: 20px; color: ${S.footColor}; }
    .note { background: #fff; border: 1px solid #d0d5dd; border-radius: 10px; }
    .note > * { position: absolute; }
    .badge { width: 30px; height: 30px; border-radius: 50%; border: 2px solid #fff; color: #fff; font: 800 15px/26px ${font}; text-align: center; }
    .ntext { font-family: ${N.css}; font-weight: ${N.bold ? 700 : 400}; font-style: ${N.italic ? 'italic' : 'normal'}; text-decoration: ${cssDeco(N)}; line-height: 1.42; color: ${N.color}; white-space: pre-wrap; overflow-wrap: break-word; word-break: normal; overflow: hidden; }
  </style></head><body>${pages}</body></html>`;
}

async function exportPdf(model, file, BrowserWindow) {
  const tmp = path.join(os.tmpdir(), `manual-maker-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tmp, buildHtml(model));
  const win = new BrowserWindow({ show: false, width: Math.round(model.W), height: Math.round(model.H), webPreferences: { sandbox: true, javascript: false } });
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
