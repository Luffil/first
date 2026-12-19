// PPT 내보내기 — 16:9 한 장에 한 페이지. 제목·설명은 글상자라서 PowerPoint 에서 바로 고칠 수 있다.
const PptxGenJS = require('pptxgenjs');
const { styleOf, textOf } = require('./util.js');
/** 글씨 모양 → pptxgenjs 글자 옵션 */
const runOpts = (t) => ({ fontFace: t.face, bold: t.bold, italic: t.italic, underline: t.underline ? { style: 'sng' } : undefined, strike: t.strike ? 'sngStrike' : undefined });

const IN = (v) => v / 96;                 // 1280px = 13.333in
const FONT = 'Malgun Gothic';
const hex = (c) => c.replace('#', '').toUpperCase();
const b64 = (d) => d.replace(/^data:/, '');

async function exportPptx(model, file) {
  const S = styleOf(model), T = textOf(model).title, N = textOf(model).note;
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: 'MANUAL', width: IN(model.W), height: IN(model.H) });
  pptx.layout = 'MANUAL';
  pptx.title = model.title;
  pptx.subject = model.title;

  for (const p of model.pages) {
    const s = pptx.addSlide();
    s.background = { color: hex(S.bgColor) };
    if (S.bgImage) s.addImage({ data: b64(S.bgImage), x: 0, y: 0, w: IN(model.W), h: IN(model.H) });
    if (p.title) {
      s.addText(p.title, { x: IN(p.titleRect.x), y: IN(p.titleRect.y), w: IN(p.titleRect.w), h: IN(p.titleRect.h),
        ...runOpts(T), fontSize: (model.titleSize || 26) * 0.75, color: hex(T.color), valign: 'middle', margin: 0, fit: 'none' });
    }
    s.addImage({ data: b64(p.image), x: IN(p.img.x), y: IN(p.img.y), w: IN(p.img.w), h: IN(p.img.h) });
    for (const n of p.notes) {
      s.addShape(pptx.ShapeType.roundRect, { x: IN(n.x), y: IN(n.y), w: IN(n.w), h: IN(n.h),
        fill: { color: 'FFFFFF' }, line: { color: 'D0D5DD', width: 0.75 }, rectRadius: 0.09 });
      s.addText(String(n.num), { shape: pptx.ShapeType.ellipse, x: IN(n.badge.x), y: IN(n.badge.y), w: IN(n.badge.d), h: IN(n.badge.d),
        fill: { color: hex(n.color) }, line: { color: 'FFFFFF', width: 1.5 },
        fontFace: FONT, fontSize: 11, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, fit: 'none' });
      s.addText(n.text || ' ', { x: IN(n.textRect.x), y: IN(n.textRect.y), w: IN(n.textRect.w), h: IN(n.textRect.h),
        ...runOpts(N), fontSize: n.fs * 0.75, color: hex(N.color), valign: 'top', align: 'left', margin: 0, fit: 'none', lineSpacingMultiple: 1.05 });
    }
    const f = p.footerRect;
    s.addText(model.title, { x: IN(f.x), y: IN(f.y), w: IN(f.w) / 2, h: IN(f.h), fontFace: FONT, fontSize: 9, color: hex(S.footColor), valign: 'middle', margin: 0 });
    s.addText(`${p.no} / ${p.total}`, { x: IN(f.x) + IN(f.w) / 2, y: IN(f.y), w: IN(f.w) / 2, h: IN(f.h), fontFace: FONT, fontSize: 9, color: hex(S.footColor), align: 'right', valign: 'middle', margin: 0 });
    if (S.watermark) s.addImage({ data: b64(S.watermark.image), x: IN(S.watermark.x), y: IN(S.watermark.y), w: IN(S.watermark.w), h: IN(S.watermark.h) });
  }
  await pptx.writeFile({ fileName: file });
}

module.exports = { exportPptx };
