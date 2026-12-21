// 내보내기 단위 테스트 (Electron 없이): 글꼴 · 굵기 · 기울임 · 밑줄 · 취소선 · 색 · 배경 · 워터마크가 파일 안에 들어가는지
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const JSZip = require('jszip');
const { exportPptx } = require('../export/pptx.js');
const { exportHwpx } = require('../export/hwpx.js');
const { buildHtml } = require('../export/pdf.js');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const model = {
  title: '테스트 매뉴얼', W: 1280, H: 720, titleSize: 30,
  text: {
    title: { css: "'Batang','바탕',serif", face: '바탕', bold: false, italic: true, underline: true, strike: false, color: '#DC2626' },
    note: { css: "'Gulim','굴림',sans-serif", face: '굴림', bold: true, italic: false, underline: false, strike: true, color: '#2563EB' },
  },
  style: {
    bgColor: '#FBF7EC', titleColor: '#DC2626', footColor: '#6B7280', bgImage: JPG, bgSolid: PNG,
    wm: [
      { kind: 'logo', x: 1000, y: 20, w: 120, h: 40, op: 0.5, src: PNG, baked: PNG },
      { kind: 'text', x: 880, y: 24, w: 200, h: 36, op: 0.6, text: '우리센터', size: 28, color: '#1F2937', baked: PNG },
    ],
  },
  pages: [{
    no: 1, total: 1, title: '제목입니다', layout: 'below', img: { x: 32, y: 74, w: 600, h: 300 }, image: PNG,
    shapes: [
      { t: 'frame', x: 32, y: 74, w: 600, h: 300 },
      { t: 'box', x: 60, y: 100, w: 200, h: 80, color: '#E5322D' },
      { t: 'label', x: 300, y: 120, w: 220, h: 60, text: '맨 아래로 스크롤 ↓', fs: 18, color: '#F59E0B', st: { css: "'Batang',serif", face: '궁서', bold: false, italic: true, underline: true, strike: false, color: '#16A34A' } },
      { t: 'arrow', x1: 520, y1: 300, x2: 400, y2: 200, color: '#2563EB' },
      { t: 'badge', x: 46, y: 86, d: 28, num: 1, color: '#E5322D' },
    ],
    titleRect: { x: 32, y: 18, w: 1216, h: 46 }, footerRect: { x: 32, y: 692, w: 1216, h: 20 },
    notes: [{ num: 1, text: '설명입니다', color: '#E5322D', x: 32, y: 560, w: 380, h: 80, badge: { x: 42, y: 570, d: 30 }, textRect: { x: 82, y: 566, w: 322, h: 68 }, fs: 18, badgeImage: PNG },
      { num: '※', memo: true, text: '참고용 메모', color: '#6B7280', x: 420, y: 560, w: 380, h: 80, badge: { x: 430, y: 570, d: 30 }, textRect: { x: 470, y: 566, w: 322, h: 68 }, fs: 24, badgeImage: PNG,
        st: { css: "'Dotum','돋움',sans-serif", face: '돋움', bold: true, italic: false, underline: true, strike: false, color: '#7C3AED' } }],
  }],
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-export-'));

  // PDF (HTML)
  const html = buildHtml(model);
  for (const re of [/font-family: 'Batang'/, /font-style: italic/, /text-decoration: underline/, /color: #DC2626/, /font-family: 'Gulim'/, /text-decoration: line-through/, /color: #2563EB/, /background: #FBF7EC/, /class="bgimg"/]) assert.match(html, re, 'PDF HTML: ' + re);

  assert.match(html, /font-size:24px;font-family:'Dotum'[^"]*font-weight:700[^"]*text-decoration:underline;color:#7C3AED/, 'PDF: 참고 칸 따로 꾸민 글씨');

  // PPTX
  const pptx = path.join(dir, 't.pptx');
  await exportPptx(model, pptx);
  const px = await JSZip.loadAsync(fs.readFileSync(pptx));
  const slide = await px.file('ppt/slides/slide1.xml').async('string');
  assert.match(slide, /typeface="바탕"/, 'PPT: 제목 글꼴');
  assert.match(slide, /typeface="굴림"/, 'PPT: 설명 글꼴');
  assert.match(slide, /i="1"/, 'PPT: 기울임');
  assert.match(slide, /u="sng"/, 'PPT: 밑줄');
  assert.match(slide, /strike="sngStrike"/, 'PPT: 취소선');
  assert.match(slide, /DC2626/, 'PPT: 제목 색');
  // PPT 에서 하나씩 고칠 수 있는 도형 / 워터마크 (그림이 아니라 진짜 도형 · 글상자)
  assert.match(slide, /typeface="돋움"/, 'PPT: 참고 칸 글꼴');
  assert.match(slide, /7C3AED/, 'PPT: 참고 칸 글씨 색');
  assert.match(slide, /typeface="궁서"/, 'PPT: 글상자 글꼴');
  assert.match(slide, /16A34A/, 'PPT: 글상자 글씨 색');
  assert.match(slide, /prst="rect"/, 'PPT: 네모칸은 도형');
  assert.match(slide, /prst="line"/, 'PPT: 화살표는 선 도형');
  assert.match(slide, /<a:tailEnd type="triangle"/, 'PPT: 화살표 머리');
  assert.match(slide, /flipH="1"/, 'PPT: 오른쪽→왼쪽 화살표는 좌우 뒤집기');
  assert.match(slide, /맨 아래로 스크롤 ↓/, 'PPT: 글상자 글(기호 포함)');
  assert.match(slide, /우리센터/, 'PPT: 워터마크 글씨는 진짜 글');
  assert.match(slide, /<a:alphaModFix amt="50000"/, 'PPT: 로고 투명도 50%');
  assert.match(slide, /<a:alpha val="60000"\/>/, 'PPT: 워터마크 글씨 진하기 60%');
  assert.ok(Object.keys(px.files).some((f) => /ppt\/media\/.*\.(jpe?g)$/i.test(f)), 'PPT: 배경 그림(JPEG)');

  // HWPX
  const hwpx = path.join(dir, 't.hwpx');
  await exportHwpx(model, hwpx);
  const hx = await JSZip.loadAsync(fs.readFileSync(hwpx));
  const header = await hx.file('Contents/header.xml').async('string');
  const section = await hx.file('Contents/section0.xml').async('string');
  const hpf = await hx.file('Contents/content.hpf').async('string');
  assert.equal((header.match(/face="바탕"/g) || []).length, 7, 'HWPX: 바탕 글꼴이 7개 언어에 모두 등록');
  assert.equal((header.match(/face="굴림"/g) || []).length, 7, 'HWPX: 굴림 글꼴 등록');
  assert.equal((header.match(/face="돋움"/g) || []).length, 7, 'HWPX: 참고 칸 글꼴 등록');
  assert.match(header, /<hh:fontface lang="HANGUL" fontCnt="6">/, 'HWPX: 글꼴 개수 갱신');
  assert.match(header, /<hh:italic\/>/, 'HWPX: 기울임');
  assert.match(header, /<hh:underline type="BOTTOM" shape="SOLID" color="#DC2626"\/>/, 'HWPX: 밑줄');
  assert.match(header, /<hh:strikeout shape="SOLID" color="#2563EB"\/>/, 'HWPX: 취소선');
  assert.match(header, /itemCnt="\d+"/);
  assert.match(section, /textWrap="BEHIND_TEXT"/, 'HWPX: 배경은 글 뒤로');
  assert.ok((section.match(/<hp:pic /g) || []).length >= 4, 'HWPX: 배경 + 스크린샷 + 번호표 + 워터마크 2개');
  assert.match(hpf, /media-type="image\/jpeg"/, 'HWPX: JPEG 배경 등록');
  assert.ok(hx.file(/BinData\/image\d+\.jpg$/).length === 1, 'HWPX: 배경 그림 파일');

  // ── A4 세로 한 장에 위아래 2장씩 (페이지 3장 → 종이 2장) ──
  const m3 = { ...model, sheet: 'a4x2', pages: [1, 2, 3].map((no) => ({ ...model.pages[0], no, total: 3 })) };
  const ahtml = buildHtml(m3);
  assert.equal((ahtml.match(/class="sheet"/g) || []).length, 2, 'A4 PDF: 종이 2장');
  assert.equal((ahtml.match(/class="cell"/g) || []).length, 3, 'A4 PDF: 작은 페이지 3칸');
  assert.match(ahtml, /@page \{ size: 793\.7px 1122\.5px/, 'A4 PDF: 종이 크기');
  assert.match(ahtml, /transform:scale\(0\.57/, 'A4 PDF: 줄여서 배치');
  const apptx = path.join(dir, 'a.pptx');
  await exportPptx(m3, apptx);
  const az = await JSZip.loadAsync(fs.readFileSync(apptx));
  const pres = await az.file('ppt/presentation.xml').async('string');
  const sz = pres.match(/<p:sldSz cx="(\d+)" cy="(\d+)"/);
  assert.ok(sz && Math.abs(+sz[1] - 7562088) < 3000 && Math.abs(+sz[2] - 10692130) < 3000 && +sz[2] > +sz[1], 'A4 PPT: 세로 A4 슬라이드 ' + (sz && sz.slice(1)));
  assert.equal(Object.keys(az.files).filter((n) => /ppt\/slides\/slide\d+\.xml$/.test(n)).length, 2, 'A4 PPT: 슬라이드 2장');
  const s1 = await az.file('ppt/slides/slide1.xml').async('string');
  assert.equal((s1.match(/설명입니다/g) || []).length, 2, 'A4 PPT: 첫 장에 설명이 2개(페이지 2장분)');
  assert.match(s1, /prst="line"/, 'A4 PPT: 줄여도 화살표는 도형');
  const ahwpx = path.join(dir, 'a.hwpx');
  await exportHwpx(m3, ahwpx);
  const ah = await JSZip.loadAsync(fs.readFileSync(ahwpx));
  const asec = await ah.file('Contents/section0.xml').async('string');
  assert.equal((asec.match(/pageBreak="1"/g) || []).length, 1, 'A4 HWPX: 종이 2장');
  assert.match(asec, /<hs:sec/, "A4 HWPX: 섹션");
  assert.match(asec, /width="595\d\d" height="841\d\d"/, 'A4 HWPX: 종이 크기(세로 A4)');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('export OK');
})().catch((e) => { console.error('export FAIL', e); process.exit(1); });
