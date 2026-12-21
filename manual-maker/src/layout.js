/*
 * 페이지 레이아웃 — 편집 화면 / 썸네일 / PDF / PPT / HWPX 가 모두 같은 숫자를 쓰도록
 * 1280 × 720 (16:9) 기준 좌표를 계산합니다. (단위: px, 96dpi = 13.333in × 7.5in)
 *
 * 설명칸(카드)의 높이는 "글자 크기 × 글 양"에 맞춰 자동으로 정해지고,
 * 카드가 작아진 만큼 스크린샷 영역이 커집니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Layout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const W = 1280, H = 720, PAD = 32;                       // 기본 페이지(가로 16:9). A4 세로 2장씩 내보낼 때는 opts.W / opts.H 로 다른 크기를 준다
  const pageAreas = (pw, ph) => ({
    title: { x: PAD, y: 18, w: pw - PAD * 2, h: 46 },
    footer: { x: PAD, y: ph - 28, w: pw - PAD * 2, h: 20 },
    content: { x: PAD, y: 74, w: pw - PAD * 2, h: ph - 74 - 34 },
  });
  const BADGE_D = 30;
  // 글씨 크기 기본값/범위 (px)
  const TITLE_DEFAULT = 26, TITLE_MIN = 14, TITLE_MAX = 40;
  const NOTE_DEFAULT = 18, NOTE_MIN = 10, NOTE_MAX = 24;
  // 설명칸(카드) 너비 조절 — 왼쪽/오른쪽 배치는 너비(px), 아래 배치는 한 줄에 놓는 칸 수
  const NOTE_W_DEFAULT = 360, NOTE_W_MIN = 240, NOTE_W_MAX = 560, NOTE_W_STEP = 40, COLS_MAX = 4;
  const MIN_CARD = 52, GAP = 12, TEXT_PAD_Y = 12;
  // 글꼴 (Windows 에 기본으로 있는 한글 글꼴). css = 화면/PDF 용 글꼴 목록, face = PPT/HWPX 에 적는 글꼴 이름
  const FONTS = [
    { id: 'malgun', label: '맑은 고딕', face: '맑은 고딕', css: "'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo','NanumGothic','Noto Sans CJK KR',sans-serif" },
    { id: 'dotum', label: '돋움', face: '돋움', css: "'Dotum','돋움','NanumGothic','Noto Sans CJK KR',sans-serif" },
    { id: 'gulim', label: '굴림', face: '굴림', css: "'Gulim','굴림','NanumGothic','Noto Sans CJK KR',sans-serif" },
    { id: 'batang', label: '바탕', face: '바탕', css: "'Batang','바탕','NanumMyeongjo','Noto Serif CJK KR',serif" },
    { id: 'gungsuh', label: '궁서', face: '궁서', css: "'Gungsuh','궁서','NanumMyeongjo','Noto Serif CJK KR',serif" },
    { id: 'nanum', label: '나눔고딕', face: '나눔고딕', css: "'NanumGothic','나눔고딕','Malgun Gothic','Noto Sans CJK KR',sans-serif" },
  ];
  const fontOf = (id) => FONTS.find((f) => f.id === id) || FONTS[0];
  const TEXT_COLORS = ['', '#111827', '#DC2626', '#2563EB', '#16A34A', '#D97706', '#7C3AED', '#FFFFFF'];   // '' = 자동(배경에 맞춤)
  const defaultTextStyle = (bold) => ({ font: 'malgun', bold: !!bold, italic: false, underline: false, strike: false, color: '' });
  const MEMO_COLOR = '#6B7280';      // 번호 없는 설명(메모)의 표시 색
  const COLORS = ['#E5322D', '#2563EB', '#16A34A', '#F59E0B', '#9333EA', '#0891B2'];
  const FONT = "'Malgun Gothic','Apple SD Gothic Neo','NanumGothic','Noto Sans CJK KR','Noto Sans KR',sans-serif";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* ── 글자 높이 어림 (화면에서는 실제 글꼴로 잰 값을 measure 로 넘겨 쓴다) ── */
  const CJK = /[ᄀ-ᇿ㄰-㆏가-힯一-鿿　-〿＀-￯]/;
  function charW(ch, fs) {
    if (CJK.test(ch)) return fs * 1.0;
    if (ch === ' ') return fs * 0.32;
    if (/[A-Z0-9MW@#%&]/.test(ch)) return fs * 0.62;
    return fs * 0.54;
  }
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
  const estimateHeight = (text, fs, width) => countLines(text, fs, width - 4) * fs * 1.42;

  function sortedBoxes(page) {
    return page.boxes.slice().sort((a, b) => a.num - b.num);
  }

  /** 박스 번호표 중심 위치 (이미지 좌표). 이미지 밖으로 잘리지 않게 안쪽으로 밀어 넣는다 */
  function badgeCenter(box, imgW, imgH, r) {
    return { x: clamp(box.x, r + 1, imgW - r - 1), y: clamp(box.y, r + 1, imgH - r - 1) };
  }

  const cardHeight = (text, fs, textW, measure, ts) =>
    (!text || !text.trim()) ? MIN_CARD : Math.max(MIN_CARD, Math.ceil(measure(text, fs, textW, ts)) + TEXT_PAD_Y);
  const FS_OVERRIDE_MIN = 8, FS_OVERRIDE_MAX = 48;
  const ownFs = (b) => (b && Number.isFinite(b.fs) ? clamp(Math.round(b.fs), FS_OVERRIDE_MIN, FS_OVERRIDE_MAX) : 0);

  /**
   * opts.minSlots : 편집 중에는 설명칸 자리를 미리 1칸 잡아 두어, 첫 칸을 그릴 때 그림 크기가 튀지 않게 한다
   * opts.noteMax  : 설명 글씨 최대 크기(px). 칸이 모자라면 이보다 작게 줄어든다
   * opts.measure  : (text, fontSize, width) → 글자 높이(px). 없으면 어림 계산
   * page.layout   : 'below' | 'left' | 'right'
   * page.cols     : (아래 배치) 한 줄에 놓는 설명칸 수. 없으면 자동(최대 3)
   * page.noteW    : (왼쪽/오른쪽 배치) 설명칸 너비. 없으면 글 양에 맞춰 자동
   * page.noteH    : (아래 배치) 설명 영역 전체 높이. 없으면 글 양에 맞춰 자동
   */
  function layoutPage(page, opts) {
    opts = opts || {};
    const measure = opts.measure || estimateHeight;
    const maxFs = opts.noteMax || NOTE_DEFAULT, minFs = Math.min(11, maxFs);
    // 설명칸 목록: 번호 있는 칸(번호순) 다음에, 번호와 상관없는 메모(page.memos)가 이어진다
    const boxes = [...sortedBoxes(page), ...(page.memos || []).map((m) => ({ id: m.id, num: null, memo: true, text: m.text, color: m.color || MEMO_COLOR, fs: m.fs, ts: m.ts }))];
    const n = Math.max(boxes.length, opts.minSlots || 0);
    const mode = page.layout || 'below';
    const below = mode === 'below';
    const PW = opts.W || W, PH = opts.H || H, A = pageAreas(PW, PH), C = A.content;

    const cols = below ? clamp(page.cols || Math.min(Math.max(n, 1), 3), 1, Math.min(COLS_MAX, Math.max(n, 1))) : 1;
    const texts = Array.from({ length: n }, (_, i) => (boxes[i] && boxes[i].text) || '');
    // 아래 배치에서 설명 영역 높이를 직접 정했으면(끌기) 그 높이에 맞춘다: 모자라면 글씨를 줄이고, 남으면 칸을 늘린다
    const rowCount = below ? Math.ceil(Math.max(n, 1) / cols) : 0;
    const target = below && n && page.noteH ? clamp(page.noteH, rowCount * MIN_CARD + (rowCount - 1) * GAP, Math.round(C.h * 0.7)) : 0;
    const budget = below ? (target || Math.round(C.h * 0.6)) : C.h;     // 설명칸이 차지할 수 있는 최대 높이

    const own = boxes.map(ownFs);          // 칸마다 따로 정한 글씨 크기(없으면 0)
    const plan = (fs, textW) => {
      const hs = texts.map((t, i) => cardHeight(t, own[i] || fs, textW, measure, boxes[i] && boxes[i].ts));
      if (below) {
        const rows = [];
        hs.forEach((h, i) => { const r = Math.floor(i / cols); rows[r] = Math.max(rows[r] || 0, h); });
        return { hs, rows, total: rows.reduce((a, b) => a + b, 0) + (rows.length - 1) * GAP };
      }
      return { hs, rows: null, total: hs.reduce((a, b) => a + b, 0) + (n - 1) * GAP };
    };
    // 왼쪽/오른쪽 배치: 너비를 직접 정하지 않았으면 글 양에 맞춰 가장 좁게 → 그림이 그만큼 넓어진다
    let noteW = clamp(page.noteW || NOTE_W_DEFAULT, NOTE_W_MIN, NOTE_W_MAX), autoW = false;
    if (!below && n && !page.noteW) {
      autoW = true;
      for (let w = NOTE_W_MIN; w < NOTE_W_DEFAULT; w += 20) {
        if (plan(maxFs, w - 58).total <= C.h * 0.8) { noteW = w; break; }
      }
    }
    const cw = below ? (C.w - (cols - 1) * GAP) / cols : noteW;
    const textW = cw - 58;

    let fs = maxFs;
    let p = n ? plan(fs, textW) : { hs: [], rows: [], total: 0 };
    while (n && p.total > budget && fs > minFs) { fs--; p = plan(fs, textW); }
    if (n && p.total > budget) {                              // 그래도 넘치면 칸을 비율로 줄인다 (글자는 칸 안에서 스크롤)
      const gaps = (below ? p.rows.length - 1 : n - 1) * GAP, k = (budget - gaps) / (p.total - gaps);
      if (below) p.rows = p.rows.map((h) => Math.max(MIN_CARD, h * k)); else p.hs = p.hs.map((h) => Math.max(MIN_CARD, h * k));
      p.total = budget;
    }
    if (target && p.total < target) {
      const extra = (target - p.total) / p.rows.length;
      p.rows = p.rows.map((h) => h + extra);
      p.total = target;
    }

    let fig = { ...C }, divider = null;
    const rects = [];
    if (n > 0) {
      if (below) {
        fig = { x: C.x, y: C.y, w: C.w, h: C.h - p.total - 14 };
        divider = { x: C.x, y: fig.y + fig.h + 2, w: C.w, h: 10, horizontal: true };
        const rowY = [];
        let y = fig.y + fig.h + 14;
        p.rows.forEach((h, r) => { rowY[r] = y; y += h + GAP; });
        for (let i = 0; i < n; i++) {
          const r = Math.floor(i / cols);
          rects.push({ x: C.x + (i % cols) * (cw + GAP), y: rowY[r], w: cw, h: p.rows[r] });
        }
      } else {
        const figW = C.w - noteW - 18, nx = mode === 'left' ? C.x : C.x + figW + 18;
        fig = { x: mode === 'left' ? C.x + noteW + 18 : C.x, y: C.y, w: figW, h: C.h };
        divider = { x: (mode === 'left' ? C.x + noteW : C.x + figW) + 4, y: C.y, w: 10, h: C.h };
        let y = C.y;
        for (let i = 0; i < n; i++) { rects.push({ x: nx, y, w: noteW, h: p.hs[i] }); y += p.hs[i] + GAP; }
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
      return {
        id: b.id, num: b.num, memo: !!b.memo, text: b.text || '', color: b.color || COLORS[0],
        x: r.x, y: r.y, w: r.w, h: r.h,
        badge: { x: r.x + 10, y: r.y + 10, d: BADGE_D },
        textRect: { x: r.x + 50, y: r.y + 6, w: r.w - 58, h: r.h - TEXT_PAD_Y }, fs: own[i] || fs, ts: b.ts,
      };
    });
    return { W: PW, H: PH, title: A.title, footer: A.footer, fig, img, notes, fs, divider, cols, noteW, autoW, notesH: n ? p.total : 0 };
  }

  /* ── 배경 · 워터마크 ── */
  function luminance(hex) {
    const n = parseInt(String(hex).replace('#', ''), 16) || 0;
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  }
  /** 배경이 어두우면 제목·바닥글 글씨를 밝게 */
  function textColors(bg) {
    const dark = luminance(bg) < 0.28;
    return { dark, title: dark ? '#F9FAFB' : '#111827', foot: dark ? '#9CA3AF' : '#6B7280' };
  }
  /** 워터마크(w×h)를 놓을 자리. pos: br 오른쪽 아래 · tr 오른쪽 위 · bl 왼쪽 아래 · tl 왼쪽 위 · c 가운데 */
  function watermarkRect(pos, w, h) {
    const M = 24, bottom = H - 38 - h;       // 아래쪽은 바닥글(쪽 번호) 위에 놓는다
    const x = { br: W - M - w, tr: W - M - w, bl: M, tl: M, c: (W - w) / 2 }[pos];
    const y = { br: bottom, bl: bottom, tr: 12, tl: 12, c: (H - h) / 2 }[pos];
    return { x: x == null ? W - M - w : x, y: y == null ? bottom : y, w, h };
  }

  return {
    TITLE_DEFAULT, TITLE_MIN, TITLE_MAX, NOTE_DEFAULT, NOTE_MIN, NOTE_MAX,
    NOTE_W_MIN, NOTE_W_MAX, NOTE_W_STEP, COLS_MAX,
    W, H, BADGE_D, COLORS, MEMO_COLOR, FONT, FONTS, fontOf, TEXT_COLORS, defaultTextStyle,
    layoutPage, FS_OVERRIDE_MIN, FS_OVERRIDE_MAX, badgeCenter, sortedBoxes, textColors, watermarkRect,
  };
});
