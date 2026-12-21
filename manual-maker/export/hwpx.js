// HWPX(한글) 내보내기.
// 한 페이지 = 한 쪽(16:9 가로). 스크린샷 그림은 "글 앞으로" 그림, 제목·설명은 "글 앞으로" 표(글상자 역할)라서
// 한글에서 열어 글자를 그대로 고칠 수 있다. 번호표는 그림으로 넣는다.
// 스타일 정의(header.xml)는 kordoc 이 만든 기본 서식을 바탕으로, 필요한 글자모양·테두리만 덧붙인다.
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');

const HU = 75; // 1px(96dpi) = 75 HWPUNIT
const hu = (v) => Math.round(v * HU);
const { esc, styleOf, textOf, sheetsOf } = require('./util.js');

const SECPR = (w, h) => `<hp:secPr textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:pagePr landscape="${h > w ? 'WIDELY' : 'NARROWLY'}" width="${w}" height="${h}" gutterType="LEFT_ONLY"><hp:margin header="0" footer="0" gutter="0" left="0" right="0" top="0" bottom="0"/></hp:pagePr><hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr><hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr></hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>`;

/** header.xml 에 글자모양 · 문단모양 · 테두리를 덧붙이는 도우미 */
function makeHeader() {
  let h = fs.readFileSync(path.join(__dirname, 'header.template.xml'), 'utf8');
  const bump = (tag, add) => {
    const m = h.match(new RegExp(`<hh:${tag} itemCnt="(\\d+)">`));
    if (!m) throw new Error('header 서식 템플릿이 예상과 다릅니다: ' + tag);
    const n = Number(m[1]);
    h = h.replace(m[0], `<hh:${tag} itemCnt="${n + add.length}">`).replace(`</hh:${tag}>`, add.join('') + `</hh:${tag}>`);
    return n;
  };

  const charKeys = new Map(), chars = [];
  const baseChar = (h.match(/<hh:charPr id=/g) || []).length;
  // 쓰는 글꼴만 7개 언어 글꼴 목록 끝에 덧붙인다 (기존 함초롬 글꼴 3개는 id 0~2)
  const faces = [];
  const fontId = (face) => { if (!face) return 1; let i = faces.indexOf(face); if (i < 0) { faces.push(face); i = faces.length - 1; } return 3 + i; };
  const charPr = (px, color, bold, x = {}) => {
    const key = `${px}|${color}|${bold}|${x.face}|${x.italic}|${x.underline}|${x.strike}`;
    if (charKeys.has(key)) return charKeys.get(key);
    const id = baseChar + chars.length;
    const z = (v) => `hangul="${v}" latin="${v}" hanja="${v}" japanese="${v}" other="${v}" symbol="${v}" user="${v}"`;
    const fid = fontId(x.face);
    chars.push(`<hh:charPr id="${id}" height="${Math.round(px * 75)}" textColor="${color}" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"${x.italic ? ' italic="1"' : ''}${bold ? ' bold="1"' : ''}><hh:fontRef ${z(fid)}/><hh:ratio ${z(100)}/><hh:spacing ${z(0)}/><hh:relSz ${z(100)}/><hh:offset ${z(0)}/>${x.italic ? '<hh:italic/>' : ''}${bold ? '<hh:bold/>' : ''}${x.underline ? `<hh:underline type="BOTTOM" shape="SOLID" color="${color}"/>` : ''}${x.strike ? `<hh:strikeout shape="SOLID" color="${color}"/>` : ''}</hh:charPr>`);
    charKeys.set(key, id);
    return id;
  };

  const basePara = (h.match(/<hh:paraPr id=/g) || []).length;
  const paraXml = (id, align) => `<hh:paraPr id="${id}" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0" textDir="AUTO"><hh:align horizontal="${align}" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="BREAK_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:autoSpacing eAsianEng="0" eAsianNum="0"/><hh:margin><hc:intent value="0" unit="HWPUNIT"/><hc:left value="0" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/><hc:prev value="0" unit="HWPUNIT"/><hc:next value="0" unit="HWPUNIT"/></hh:margin><hh:lineSpacing type="PERCENT" value="142"/><hh:border borderFillIDRef="1" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>`;
  const PARA_LEFT = basePara, PARA_RIGHT = basePara + 1;

  const baseBorder = (h.match(/<hh:borderFill id=/g) || []).length; // id 는 1부터 → 다음 id = baseBorder + 1
  const BF_NONE = 1, BF_CARD = baseBorder + 1;
  const card = `<hh:borderFill id="${BF_CARD}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/><hh:leftBorder type="SOLID" width="0.12 mm" color="#D0D5DD"/><hh:rightBorder type="SOLID" width="0.12 mm" color="#D0D5DD"/><hh:topBorder type="SOLID" width="0.12 mm" color="#D0D5DD"/><hh:bottomBorder type="SOLID" width="0.12 mm" color="#D0D5DD"/><hc:fillBrush><hc:winBrush faceColor="#FFFFFF" hatchColor="#FFFFFF" alpha="0"/></hc:fillBrush></hh:borderFill>`;

  return {
    charPr, PARA_LEFT, PARA_RIGHT, BF_NONE, BF_CARD,
    finish() {
      if (faces.length) {
        const add = faces.map((f, k) => `<hh:font id="${3 + k}" face="${esc(f)}" type="TTF" isEmbedded="0"><hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/></hh:font>`).join('');
        h = h.replace(/<hh:fontface lang="(\w+)" fontCnt="3">([\s\S]*?)<\/hh:fontface>/g, (m, lang, body) => `<hh:fontface lang="${lang}" fontCnt="${3 + faces.length}">${body}${add}</hh:fontface>`);
      }
      bump('charProperties', chars);
      bump('paraProperties', [paraXml(PARA_LEFT, 'LEFT'), paraXml(PARA_RIGHT, 'RIGHT')]);
      bump('borderFills', [card]);
      return h;
    },
  };
}

function exportHwpx(model, file) {
  const SH = sheetsOf(model), PW = hu(SH.W), PH = hu(SH.H), S = styleOf(model);
  let tf = { k: 1, ox: 0, oy: 0 };        // 지금 그리는 칸의 줄임 배율 · 종이 위 위치 (A4 2장씩일 때만 달라진다)
  const K = (v) => hu(v * tf.k);
  const H = makeHeader(), T = textOf(model).title, N = textOf(model).note;
  let idSeq = 5000, z = 0;
  const nextId = () => ++idSeq;

  // 이미지 등록 (같은 그림은 한 번만 저장)
  const bin = new Map();
  const addImage = (dataUrl) => {
    if (bin.has(dataUrl)) return bin.get(dataUrl);
    const n = bin.size + 1;
    const m = dataUrl.match(/^data:image\/(png|jpeg);base64,/);
    if (!m) throw new Error('지원하지 않는 그림 형식입니다 (PNG/JPEG 만 가능)');
    const jpg = m[1] === 'jpeg';
    const it = { id: `image${n}`, href: `BinData/image${n}.${jpg ? 'jpg' : 'png'}`, mime: jpg ? 'image/jpeg' : 'image/png', buf: Buffer.from(dataUrl.slice(m[0].length), 'base64') };
    bin.set(dataUrl, it);
    return it;
  };

  const pos = (x, y) => `<hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="0" allowOverlap="1" holdAnchorAndSO="0" vertRelTo="PAPER" horzRelTo="PAPER" vertAlign="TOP" horzAlign="LEFT" vertOffset="${hu(tf.oy + y * tf.k)}" horzOffset="${hu(tf.ox + x * tf.k)}"/>`;

  const pic = (dataUrl, r, wrap = 'IN_FRONT_OF_TEXT') => {
    const it = addImage(dataUrl), w = K(r.w), h = K(r.h);
    return `<hp:pic xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" id="${nextId()}" zOrder="${z++}" numberingType="PICTURE" textWrap="${wrap}" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${nextId()}" reverse="0"><hp:offset x="0" y="0"/><hp:orgSz width="${w}" height="${h}"/><hp:curSz width="${w}" height="${h}"/><hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="${Math.round(w / 2)}" centerY="${Math.round(h / 2)}" rotateimage="1"/><hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo><hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${w}" y="0"/><hc:pt2 x="${w}" y="${h}"/><hc:pt3 x="0" y="${h}"/></hp:imgRect><hp:imgClip left="0" right="${w}" top="0" bottom="${h}"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="${w}" dimheight="${h}"/><hc:img binaryItemIDRef="${it.id}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:effects/><hp:sz width="${w}" widthRelTo="ABSOLUTE" height="${h}" heightRelTo="ABSOLUTE" protect="0"/>${pos(r.x, r.y)}<hp:outMargin left="0" right="0" top="0" bottom="0"/></hp:pic>`;
  };

  const paras = (text, charId, paraId) =>
    String(text).split('\n').map((ln) => `<hp:p paraPrIDRef="${paraId}" styleIDRef="0"><hp:run charPrIDRef="${charId}">${ln ? `<hp:t>${esc(ln)}</hp:t>` : '<hp:t/>'}</hp:run></hp:p>`).join('');

  // 한 칸짜리 표 = 글상자 (종이 기준 절대 위치)
  const box = (r, bf, margin, inner) => {
    const w = K(r.w), h = K(r.h);
    return `<hp:tbl id="${nextId()}" zOrder="${z++}" numberingType="TABLE" textWrap="IN_FRONT_OF_TEXT" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="1" colCnt="1" cellSpacing="0" borderFillIDRef="${bf}" noShading="0"><hp:sz width="${w}" widthRelTo="ABSOLUTE" height="${h}" heightRelTo="ABSOLUTE" protect="0"/>${pos(r.x, r.y)}<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:tr><hp:tc name="" header="0" hasMargin="1" protect="0" editable="1" dirty="0" borderFillIDRef="${bf}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${margin.v || 'TOP'}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${inner}</hp:subList><hp:cellAddr colAddr="0" rowAddr="0"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${w}" height="${h}"/><hp:cellMargin left="${K(margin.l)}" right="${K(margin.r)}" top="${K(margin.t)}" bottom="${K(margin.b)}"/></hp:tc></hp:tr></hp:tbl>`;
  };

  /** 페이지 한 장을 한 칸(c)에 그리는 개체들 */
  const drawPage = (c) => {
    tf = { k: c.k, ox: c.ox, oy: c.oy };
    const p = c.p, fsz = (v) => v * c.k;
    // 배경: 맨 뒤에 깔리는 그림 (색만 정했으면 그 색의 작은 그림을 페이지 크기로 늘려 깐다)
    let objs = S.bgImage || S.bgSolid ? pic(S.bgImage || S.bgSolid, { x: 0, y: 0, w: model.W, h: model.H }, 'BEHIND_TEXT') : '';
    if (p.title) objs += box(p.titleRect, H.BF_NONE, { l: 0, r: 0, t: 0, b: 0, v: 'CENTER' }, paras(p.title, H.charPr(fsz(model.titleSize || 26), T.color, T.bold, T), H.PARA_LEFT));
    objs += pic(p.image, p.img);
    for (const n of p.notes) {
      const tx = n.st || N;
      objs += box(n, H.BF_CARD, { l: n.textRect.x - n.x, r: 8, t: n.textRect.y - n.y, b: 6 }, paras(n.text, H.charPr(fsz(n.fs), tx.color, tx.bold, tx), H.PARA_LEFT));
      objs += pic(n.badgeImage, { x: n.badge.x, y: n.badge.y, w: n.badge.d, h: n.badge.d });
    }
    const f = p.footerRect, half = { x: f.x, y: f.y, w: f.w / 2, h: f.h }, half2 = { x: f.x + f.w / 2, y: f.y, w: f.w / 2, h: f.h };
    const gray = H.charPr(fsz(12), S.footColor, false);
    objs += box(half, H.BF_NONE, { l: 0, r: 0, t: 0, b: 0, v: 'CENTER' }, paras(model.title, gray, H.PARA_LEFT));
    objs += box(half2, H.BF_NONE, { l: 0, r: 0, t: 0, b: 0, v: 'CENTER' }, paras(`${p.no} / ${p.total}`, gray, H.PARA_RIGHT));
    S.wm.forEach((w) => { objs += pic(w.baked, w); });
    return objs;
  };
  // 한 쪽 = 가로형 페이지 1장(기본) 또는 A4 세로 한 장에 위아래 2장
  const sections = SH.sheets.map((cells, i) => {
    let objs = cells.map(drawPage).join('');
    if (SH.a4 && cells.length > 1) {      // 위아래 두 장 사이에 가는 구분선 (높이 1px 짜리 칸의 테두리)
      tf = { k: 1, ox: 0, oy: 0 };
      objs += box({ x: cells[0].ox, y: (cells[0].oy + cells[1].oy + model.H * cells[0].k) / 2, w: model.W * cells[0].k, h: 1 }, H.BF_CARD, { l: 0, r: 0, t: 0, b: 0 }, paras(' ', H.charPr(1, '#FFFFFF', false), H.PARA_LEFT));
    }
    const lead = i === 0 ? `<hp:run charPrIDRef="0">${SECPR(PW, PH)}</hp:run>` : '';
    return `<hp:p paraPrIDRef="${H.PARA_LEFT}" styleIDRef="0"${i > 0 ? ' pageBreak="1"' : ''}>${lead}<hp:run charPrIDRef="0">${objs}<hp:t/></hp:run></hp:p>`;
  });

  const section = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>\n<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core">\n${sections.join('\n')}\n</hs:sec>`;
  const header = H.finish();

  const items = [...bin.values()].map((b) => `<opf:item id="${b.id}" href="${b.href}" media-type="${b.mime}" isEmbeded="1"/>`).join('\n    ');
  const hpf = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head">
  <opf:metadata>
    <opf:title>${esc(model.title)}</opf:title>
    <opf:meta name="generator" content="manual-maker"/>
  </opf:metadata>
  <opf:manifest>
    <opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>
    <opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/>
    ${items}
  </opf:manifest>
  <opf:spine>
    <opf:itemref idref="header" linear="no"/>
    <opf:itemref idref="section0" linear="yes"/>
  </opf:spine>
</opf:package>`;
  const container = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>\n<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf">\n  <ocf:rootfiles>\n    <ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/>\n  </ocf:rootfiles>\n</ocf:container>`;
  const preview = model.pages.map((p) => [p.title, ...p.notes.map((n) => `${n.num}. ${n.text}`)].filter(Boolean).join('\n')).join('\n\n');

  const zip = new JSZip();
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', container);
  zip.file('Contents/content.hpf', hpf);
  zip.file('Contents/header.xml', header);
  zip.file('Contents/section0.xml', section);
  zip.file('Preview/PrvText.txt', preview);
  for (const b of bin.values()) zip.file(b.href, b.buf);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }).then((buf) => fs.writeFileSync(file, buf));
}

module.exports = { exportHwpx };
