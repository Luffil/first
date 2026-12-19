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
    watermark: { image: PNG, x: 1000, y: 20, w: 240, h: 40 },
  },
  pages: [{
    no: 1, total: 1, title: '제목입니다', layout: 'below', img: { x: 32, y: 74, w: 600, h: 300 }, image: PNG,
    titleRect: { x: 32, y: 18, w: 1216, h: 46 }, footerRect: { x: 32, y: 692, w: 1216, h: 20 },
    notes: [{ num: 1, text: '설명입니다', color: '#E5322D', x: 32, y: 560, w: 380, h: 80, badge: { x: 42, y: 570, d: 30 }, textRect: { x: 82, y: 566, w: 322, h: 68 }, fs: 18, badgeImage: PNG }],
  }],
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-export-'));

  // PDF (HTML)
  const html = buildHtml(model);
  for (const re of [/font-family: 'Batang'/, /font-style: italic/, /text-decoration: underline/, /color: #DC2626/, /font-family: 'Gulim'/, /text-decoration: line-through/, /color: #2563EB/, /background: #FBF7EC/, /class="bgimg"/]) assert.match(html, re, 'PDF HTML: ' + re);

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
  assert.match(header, /<hh:fontface lang="HANGUL" fontCnt="5">/, 'HWPX: 글꼴 개수 갱신');
  assert.match(header, /<hh:italic\/>/, 'HWPX: 기울임');
  assert.match(header, /<hh:underline type="BOTTOM" shape="SOLID" color="#DC2626"\/>/, 'HWPX: 밑줄');
  assert.match(header, /<hh:strikeout shape="SOLID" color="#2563EB"\/>/, 'HWPX: 취소선');
  assert.match(header, /itemCnt="\d+"/);
  assert.match(section, /textWrap="BEHIND_TEXT"/, 'HWPX: 배경은 글 뒤로');
  assert.match(hpf, /media-type="image\/jpeg"/, 'HWPX: JPEG 배경 등록');
  assert.ok(hx.file(/BinData\/image\d+\.jpg$/).length === 1, 'HWPX: 배경 그림 파일');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('export OK');
})().catch((e) => { console.error('export FAIL', e); process.exit(1); });
