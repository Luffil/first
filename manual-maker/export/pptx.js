// PPT 내보내기 — 16:9 한 장에 한 페이지. 제목·설명은 글상자라서 PowerPoint 에서 바로 고칠 수 있다.
const PptxGenJS = require('pptxgenjs');
const { styleOf, textOf } = require('./util.js');
/** 글씨 모양 → pptxgenjs 글자 옵션 */
const runOpts = (t) => ({ fontFace: t.face, bold: t.bold, italic: t.italic, underline: t.underline ? { style: 'sng' } : undefined, strike: t.strike ? 'sngStrike' : undefined });

const IN = (v) => v / 96;                 // 1280px = 13.333in
const FONT = 'Malgun Gothic';
const hex = (c) => c.replace('#', '').toUpperCase();
const b64 = (d) => d.replace(/^data:/, '');

/** 스크린샷 위의 네모칸 · 번호표 · 글상자 · 화살표를 PPT 도형으로 (하나씩 선택해서 고칠 수 있다) */
function addShapes(pptx, s, shapes, N) {
  const T = pptx.ShapeType;
  for (const sh of shapes) {
    if (sh.t === 'frame') {
      s.addShape(T.rect, { x: IN(sh.x), y: IN(sh.y), w: IN(sh.w), h: IN(sh.h), fill: { color: 'FFFFFF', transparency: 100 }, line: { color: 'D0D5DD', width: 0.75 } });
    } else if (sh.t === 'box') {
      s.addShape(T.rect, { x: IN(sh.x), y: IN(sh.y), w: IN(sh.w), h: IN(sh.h), fill: { color: hex(sh.color), transparency: 91 }, line: { color: hex(sh.color), width: 2.25 } });
    } else if (sh.t === 'label') {
      s.addText(sh.text || ' ', { shape: T.roundRect, x: IN(sh.x), y: IN(sh.y), w: IN(sh.w), h: IN(sh.h), rectRadius: 0.05,
        fill: { color: 'FFF4B8' }, line: { color: hex(sh.color), width: 1.5 },
        ...runOpts(sh.st || N), fontSize: Math.max(6, sh.fs * 0.75), color: hex((sh.st || N).color), valign: 'top', align: 'left', margin: 5, fit: 'none' });
    } else if (sh.t === 'arrow') {
      s.addShape(T.line, { x: IN(Math.min(sh.x1, sh.x2)), y: IN(Math.min(sh.y1, sh.y2)), w: IN(Math.abs(sh.x2 - sh.x1)), h: IN(Math.abs(sh.y2 - sh.y1)),
        flipH: sh.x2 < sh.x1, flipV: sh.y2 < sh.y1, line: { color: hex(sh.color), width: 3, endArrowType: 'triangle' } });
    } else if (sh.t === 'badge') {
      s.addText(String(sh.num), { shape: T.ellipse, x: IN(sh.x), y: IN(sh.y), w: IN(sh.d), h: IN(sh.d),
        fill: { color: hex(sh.color) }, line: { color: 'FFFFFF', width: 1.5 },
        fontFace: FONT, fontSize: 10.5, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, fit: 'none' });
    }
  }
}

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
    addShapes(pptx, s, p.shapes || [], N);
    for (const n of p.notes) {
      s.addShape(pptx.ShapeType.roundRect, { x: IN(n.x), y: IN(n.y), w: IN(n.w), h: IN(n.h),
        fill: { color: 'FFFFFF' }, line: { color: 'D0D5DD', width: 0.75 }, rectRadius: 0.09 });
      s.addText(String(n.num), { shape: pptx.ShapeType.ellipse, x: IN(n.badge.x), y: IN(n.badge.y), w: IN(n.badge.d), h: IN(n.badge.d),
        fill: { color: hex(n.color) }, line: { color: 'FFFFFF', width: 1.5 },
        fontFace: FONT, fontSize: 11, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, fit: 'none' });
      const tx = n.st || N;
      s.addText(n.text || ' ', { x: IN(n.textRect.x), y: IN(n.textRect.y), w: IN(n.textRect.w), h: IN(n.textRect.h),
        ...runOpts(tx), fontSize: n.fs * 0.75, color: hex(tx.color), valign: 'top', align: 'left', margin: 0, fit: 'none', lineSpacingMultiple: 1.05 });
    }
    const f = p.footerRect;
    s.addText(model.title, { x: IN(f.x), y: IN(f.y), w: IN(f.w) / 2, h: IN(f.h), fontFace: FONT, fontSize: 9, color: hex(S.footColor), valign: 'middle', margin: 0 });
    s.addText(`${p.no} / ${p.total}`, { x: IN(f.x) + IN(f.w) / 2, y: IN(f.y), w: IN(f.w) / 2, h: IN(f.h), fontFace: FONT, fontSize: 9, color: hex(S.footColor), align: 'right', valign: 'middle', margin: 0 });
    // 워터마크: 로고는 원본 그림 + 투명도, 글씨는 진짜 글상자 + 글자 투명도 → PowerPoint 에서 크기·위치·진하기를 고칠 수 있다
    for (const w of S.wm) {
      const transparency = Math.round((1 - w.op) * 100);
      if (w.kind === 'logo') s.addImage({ data: b64(w.src), x: IN(w.x), y: IN(w.y), w: IN(w.w), h: IN(w.h), transparency });
      else s.addText(w.text, { x: IN(w.x), y: IN(w.y), w: IN(w.w + 24), h: IN(w.h), fontFace: FONT, fontSize: w.size * 0.75, bold: true, color: hex(w.color), transparency, valign: 'middle', align: 'left', margin: 0, wrap: false, fit: 'none' });
    }
  }
  await pptx.writeFile({ fileName: file });
}

module.exports = { exportPptx };
