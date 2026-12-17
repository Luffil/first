/*
 * 페이지 레이아웃 — 편집 화면 / 썸네일 / PDF / PPT / HWPX 가 모두 같은 숫자를 쓰도록
 * 1280 × 720 (16:9) 기준 좌표를 계산합니다. (단위: px, 96dpi = 13.333in × 7.5in)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Layout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const W = 1280, H = 720, PAD = 32;
  const TITLE = { x: PAD, y: 18, w: W - PAD * 2, h: 46 };
  const FOOTER = { x: PAD, y: H - 28, w: W - PAD * 2, h: 20 };
  const CONTENT = { x: PAD, y: 74, w: W - PAD * 2, h: H - 74 - 34 };
  const BADGE_D = 30;
  // 글씨 크기 기본값/범위 (px)
  const TITLE_DEFAULT = 26, TITLE_MIN = 14, TITLE_MAX = 40;
  const NOTE_DEFAULT = 18, NOTE_MIN = 10, NOTE_MAX = 24;
  const COLORS = ['#E5322D', '#2563EB', '#16A34A', '#F59E0B', '#9333EA', '#0891B2'];
  const FONT = "'Malgun Gothic','Apple SD Gothic Neo','NanumGothic','Noto Sans CJK KR','Noto Sans KR',sans-serif";

  const CJK = /[ᄀ-ᇿ㄰-㆏가-힯一-鿿　-〿＀-￯]/;
  function charW(ch, fs) {
    if (CJK.test(ch)) return fs * 1.0;
    if (ch === ' ') return fs * 0.32;
    if (/[A-Z0-9MW@#%&]/.test(ch)) return fs * 0.62;
    return fs * 0.54;
  }
  /** 글자 수 어림으로 줄 수 계산 */
  function countLines(text, fs, width) {
    let lines = 0;
    for (const para of String(text).split('\n')) {
      let cur = 0, n = 1;
      for (const ch of para) {
        const cw = charW(ch, fs);
        if (cur + cw > width) { n++; cur = 0; }
        cur += cw;
      }
      lines += n;
    }
    return lines;
  }
  /** 칸 크기에 맞는 가장 큰 글자 크기(px) */
  function noteFontSize(text, w, h, max) {
    max = max || NOTE_DEFAULT;
    if (!text || !text.trim()) return Math.min(max, 17);
    const min = Math.min(11, max);
    for (let fs = max; fs >= min; fs--) {
      if (countLines(text, fs, w - 4) * fs * 1.42 <= h) return fs;
    }
    return min;
  }

  function sortedBoxes(page) {
    return page.boxes.slice().sort((a, b) => a.num - b.num);
  }

  /** 박스 번호표 중심 위치 (이미지 좌표). 이미지 밖으로 잘리지 않게 안쪽으로 밀어 넣는다 */
  function badgeCenter(box, imgW, imgH, r) {
    const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    return { x: cl(box.x, r + 1, imgW - r - 1), y: cl(box.y, r + 1, imgH - r - 1) };
  }

  /** opts.minSlots: 편집 중에는 설명칸 자리를 미리 1칸 잡아 두어, 첫 칸을 그릴 때 그림 크기가 튀지 않게 한다 */
  function layoutPage(page, opts) {
    const boxes = sortedBoxes(page);
    const n = Math.max(boxes.length, (opts && opts.minSlots) || 0);
    const mode = page.layout || 'below';
    const C = CONTENT;
    let fig = { ...C };
    const rects = [];
    if (n > 0) {
      if (mode === 'below') {
        const cols = Math.min(n, 3), rows = Math.ceil(n / cols), gap = 12;
        const rh = rows === 1 ? 100 : rows === 2 ? 88 : 74;
        const nh = rows * rh + (rows - 1) * gap;
        fig = { x: C.x, y: C.y, w: C.w, h: C.h - nh - 14 };
        const cw = (C.w - (cols - 1) * gap) / cols;
        for (let i = 0; i < n; i++) {
          rects.push({ x: C.x + (i % cols) * (cw + gap), y: fig.y + fig.h + 14 + Math.floor(i / cols) * (rh + gap), w: cw, h: rh });
        }
      } else {
        const nw = 360, gap = 12, figW = C.w - nw - 18;
        const nh = Math.min(140, (C.h - (n - 1) * gap) / n);
        const nx = mode === 'left' ? C.x : C.x + figW + 18;
        fig = { x: mode === 'left' ? C.x + nw + 18 : C.x, y: C.y, w: figW, h: C.h };
        for (let i = 0; i < n; i++) rects.push({ x: nx, y: C.y + i * (nh + gap), w: nw, h: nh });
      }
    }
    // 이미지는 칸 안에 비율을 유지하며 맞춘다
    const iw = page.imgW || 1280, ih = page.imgH || 720;
    const s = Math.min(fig.w / iw, fig.h / ih, 2);
    const img = { w: iw * s, h: ih * s, scale: s };
    img.x = fig.x + (fig.w - img.w) / 2;
    img.y = fig.y + (fig.h - img.h) / 2;

    const notes = boxes.map((b, i) => {
      const r = rects[i];
      const textRect = { x: r.x + 50, y: r.y + 6, w: r.w - 58, h: r.h - 12 };
      return {
        id: b.id, num: b.num, text: b.text || '', color: b.color || COLORS[0],
        x: r.x, y: r.y, w: r.w, h: r.h,
        badge: { x: r.x + 10, y: r.y + 10, d: BADGE_D },
        textRect, fs: noteFontSize(b.text, textRect.w, textRect.h, opts && opts.noteMax),
      };
    });
    return { W, H, title: TITLE, footer: FOOTER, fig, img, notes };
  }

  return { TITLE_DEFAULT, TITLE_MIN, TITLE_MAX, NOTE_DEFAULT, NOTE_MIN, NOTE_MAX, W, H, PAD, TITLE, FOOTER, CONTENT, BADGE_D, COLORS, FONT, layoutPage, noteFontSize, badgeCenter, sortedBoxes };
});
