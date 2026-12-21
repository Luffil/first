// PPT 내보내기 — 16:9 한 장에 한 페이지(기본), 또는 A4 세로 한 장에 위아래 2장(model.sheet === 'a4x2').
// 제목·설명·네모칸·글상자·화살표·워터마크가 모두 PowerPoint 도형이라 PowerPoint 에서 바로 고칠 수 있다.
const PptxGenJS = require('pptxgenjs');
const { styleOf, textOf, sheetsOf, CELL_LINE } = require('./util.js');
/** 글씨 모양 → pptxgenjs 글자 옵션 */
const runOpts = (t) => ({ fontFace: t.face, bold: t.bold, italic: t.italic, underline: t.underline ? { style: 'sng' } : undefined, strike: t.strike ? 'sngStrike' : undefined });

const FONT = 'Malgun Gothic';
const PX_PER_IN = 96;
const hex = (c) => c.replace('#', '').toUpperCase();
const b64 = (d) => d.replace(/^data:/, '');

/** 페이지 좌표(1280×720 기준 px) → 종이 위 인치. k 배로 줄여 (ox, oy)px 에 놓는다 (기본: 그대로) */
function mapper({ k, ox, oy }) {
  const X = (v) => (ox + v * k) / PX_PER_IN, Y = (v) => (oy + v * k) / PX_PER_IN, D = (v) => (v * k) / PX_PER_IN;
  return { X, Y, D, F: (pt) => Math.max(1, pt * k), LW: (w) => Math.max(0.25, w * k), k };
}

/** 스크린샷 위의 네모칸 · 번호표 · 글상자 · 화살표를 PPT 도형으로 (하나씩 선택해서 고칠 수 있다) */
function addShapes(pptx, s, shapes, N, m) {
  const T = pptx.ShapeType, { X, Y, D, F, LW } = m;
  for (const sh of shapes) {
    if (sh.t === 'frame') {
      s.addShape(T.rect, { x: X(sh.x), y: Y(sh.y), w: D(sh.w), h: D(sh.h), fill: { color: 'FFFFFF', transparency: 100 }, line: { color: 'D0D5DD', width: LW(0.75) } });
    } else if (sh.t === 'box') {
      s.addShape(T.rect, { x: X(sh.x), y: Y(sh.y), w: D(sh.w), h: D(sh.h), fill: { color: hex(sh.color), transparency: 91 }, line: { color: hex(sh.color), width: LW(2.25) } });
    } else if (sh.t === 'label') {
      s.addText(sh.text || ' ', { shape: T.roundRect, x: X(sh.x), y: Y(sh.y), w: D(sh.w), h: D(sh.h), rectRadius: 0.05 * m.k,
        fill: { color: 'FFF4B8' }, line: { color: hex(sh.color), width: LW(1.5) },
        ...runOpts(sh.st || N), fontSize: F(Math.max(6, sh.fs * 0.75)), color: hex((sh.st || N).color), valign: 'top', align: 'left', margin: 5 * m.k, fit: 'none' });
    } else if (sh.t === 'arrow') {
      s.addShape(T.line, { x: X(Math.min(sh.x1, sh.x2)), y: Y(Math.min(sh.y1, sh.y2)), w: D(Math.abs(sh.x2 - sh.x1)), h: D(Math.abs(sh.y2 - sh.y1)),
        flipH: sh.x2 < sh.x1, flipV: sh.y2 < sh.y1, line: { color: hex(sh.color), width: LW(3), endArrowType: 'triangle' } });
    } else if (sh.t === 'badge') {
      s.addText(String(sh.num), { shape: T.ellipse, x: X(sh.x), y: Y(sh.y), w: D(sh.d), h: D(sh.d),
        fill: { color: hex(sh.color) }, line: { color: 'FFFFFF', width: LW(1.5) },
        fontFace: FONT, fontSize: F(10.5), bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, fit: 'none' });
    }
  }
}

/** 페이지 한 장을 슬라이드 s 위의 한 칸(c)에 그린다 */
function drawPage(pptx, s, model, c, ctx) {
  const { S, T, N, a4 } = ctx, p = c.p, m = mapper(c), { X, Y, D, F, LW } = m;
  if (a4) {            // 한 칸 = 작은 한 장: 배경색 + 테두리를 직접 그린다 (종이 자체는 흰색)
    s.addShape(pptx.ShapeType.rect, { x: X(0), y: Y(0), w: D(model.W), h: D(model.H), fill: { color: hex(S.bgColor) }, line: { color: hex(CELL_LINE), width: 0.75 } });
  }
  if (S.bgImage) s.addImage({ data: b64(S.bgImage), x: X(0), y: Y(0), w: D(model.W), h: D(model.H) });
  if (p.title) {
    s.addText(p.title, { x: X(p.titleRect.x), y: Y(p.titleRect.y), w: D(p.titleRect.w), h: D(p.titleRect.h),
      ...runOpts(T), fontSize: F((model.titleSize || 26) * 0.75), color: hex(T.color), valign: 'middle', margin: 0, fit: 'none' });
  }
  s.addImage({ data: b64(p.image), x: X(p.img.x), y: Y(p.img.y), w: D(p.img.w), h: D(p.img.h) });
  addShapes(pptx, s, p.shapes || [], N, m);
  for (const n of p.notes) {
    s.addShape(pptx.ShapeType.roundRect, { x: X(n.x), y: Y(n.y), w: D(n.w), h: D(n.h),
      fill: { color: 'FFFFFF' }, line: { color: 'D0D5DD', width: LW(0.75) }, rectRadius: 0.09 * m.k });
    s.addText(String(n.num), { shape: pptx.ShapeType.ellipse, x: X(n.badge.x), y: Y(n.badge.y), w: D(n.badge.d), h: D(n.badge.d),
      fill: { color: hex(n.color) }, line: { color: 'FFFFFF', width: LW(1.5) },
      fontFace: FONT, fontSize: F(11), bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, fit: 'none' });
    const tx = n.st || N;
    s.addText(n.text || ' ', { x: X(n.textRect.x), y: Y(n.textRect.y), w: D(n.textRect.w), h: D(n.textRect.h),
      ...runOpts(tx), fontSize: F(n.fs * 0.75), color: hex(tx.color), valign: 'top', align: 'left', margin: 0, fit: 'none', lineSpacingMultiple: 1.05 });
  }
  const f = p.footerRect;
  s.addText(model.title, { x: X(f.x), y: Y(f.y), w: D(f.w) / 2, h: D(f.h), fontFace: FONT, fontSize: F(9), color: hex(S.footColor), valign: 'middle', margin: 0 });
  s.addText(`${p.no} / ${p.total}`, { x: X(f.x) + D(f.w) / 2, y: Y(f.y), w: D(f.w) / 2, h: D(f.h), fontFace: FONT, fontSize: F(9), color: hex(S.footColor), align: 'right', valign: 'middle', margin: 0 });
  // 워터마크: 로고는 원본 그림 + 투명도, 글씨는 진짜 글상자 + 글자 투명도 → PowerPoint 에서 크기·위치·진하기를 고칠 수 있다
  for (const w of S.wm) {
    const transparency = Math.round((1 - w.op) * 100);
    if (w.kind === 'logo') s.addImage({ data: b64(w.src), x: X(w.x), y: Y(w.y), w: D(w.w), h: D(w.h), transparency });
    else s.addText(w.text, { x: X(w.x), y: Y(w.y), w: D(w.w + 24), h: D(w.h), fontFace: FONT, fontSize: F(w.size * 0.75), bold: true, color: hex(w.color), transparency, valign: 'middle', align: 'left', margin: 0, wrap: false, fit: 'none' });
  }
}

async function exportPptx(model, file) {
  const SH = sheetsOf(model);
  const ctx = { S: styleOf(model), T: textOf(model).title, N: textOf(model).note, a4: SH.a4 };
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: 'MANUAL', width: SH.W / PX_PER_IN, height: SH.H / PX_PER_IN });
  pptx.layout = 'MANUAL';
  pptx.title = model.title;
  pptx.subject = model.title;

  for (const cells of SH.sheets) {
    const s = pptx.addSlide();
    s.background = { color: SH.a4 ? 'FFFFFF' : hex(ctx.S.bgColor) };
    for (const c of cells) drawPage(pptx, s, model, c, ctx);
  }
  await pptx.writeFile({ fileName: file });
}

module.exports = { exportPptx };
