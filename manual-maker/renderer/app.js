(() => {
  'use strict';
  const L = window.Layout, SC = window.SC, api = window.api;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const uid = () => Math.random().toString(36).slice(2, 10);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function el(tag, cls, props) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (props) Object.assign(e, props);
    return e;
  }
  const px = (e, r) => { e.style.left = r.x + 'px'; e.style.top = r.y + 'px'; e.style.width = r.w + 'px'; e.style.height = r.h + 'px'; };
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 용량 초과 등은 무시 */ } },
  };

  /* ───────────────────────── 설정(글씨 크기 · 배경 · 워터마크) ───────────────────────── */
  const BG_PRESETS = [['흰색', '#FFFFFF'], ['아이보리', '#FBF7EC'], ['연회색', '#EEF0F3'], ['연파랑', '#E6F0FF'], ['진회색', '#1F2937'], ['검정', '#000000']];
  const WM_POS = [['br', '오른쪽 아래'], ['tr', '오른쪽 위'], ['bl', '왼쪽 아래'], ['tl', '왼쪽 위'], ['c', '가운데']];
  const WM_SIZE = ['', '작게', '보통', '크게'];
  const WM_OPS = [0.15, 0.25, 0.35, 0.5, 0.7];

  function sanitizeSettings(s) {
    s = s || {};
    const n = (v, lo, hi, d) => (Number.isFinite(+v) && v !== '' && v != null ? clamp(Math.round(+v), lo, hi) : d);
    const img = (v) => (typeof v === 'string' && /^data:image\//.test(v) && v.length < 6e6 ? v : '');
    return {
      titleSize: n(s.titleSize, L.TITLE_MIN, L.TITLE_MAX, L.TITLE_DEFAULT),
      noteMax: n(s.noteMax, L.NOTE_MIN, L.NOTE_MAX, L.NOTE_DEFAULT),
      bgColor: /^#[0-9a-f]{6}$/i.test(s.bgColor) ? s.bgColor.toUpperCase() : '#FFFFFF',
      bgImage: img(s.bgImage),
      wmText: typeof s.wmText === 'string' ? s.wmText.slice(0, 40) : '',
      wmImage: img(s.wmImage),
      wmPos: WM_POS.some((p) => p[0] === s.wmPos) ? s.wmPos : 'br',
      wmSize: n(s.wmSize, 1, 3, 2),
      wmOpacity: WM_OPS.reduce((a, b) => (Math.abs(b - s.wmOpacity) < Math.abs(a - s.wmOpacity) ? b : a), 0.35),
    };
  }
  function loadSettingsPref() { try { return sanitizeSettings(JSON.parse(store.get('mm.settings') || '{}')); } catch (e) { return sanitizeSettings(); } }

  const state = {
    mode: 'browse',
    dialog: null,                                                   // 'style' (배경 · 워터마크 창) | null
    project: { name: '새 매뉴얼', pages: [], settings: loadSettingsPref() },
    defaultLayout: store.get('mm.layout') || 'below',               // 마지막에 고른 설명칸 위치 → 새 페이지에도 자동 적용
    reuseTitle: store.get('mm.reuseTitle') === '1',                  // 이전 페이지 제목 이어쓰기
    autoNum: store.get('mm.autoNum') === '1',                        // 제목 뒤 (번호) 자동 올리기
    lastTitle: '',
    tabs: [], tab: 0,                                               // 웹페이지 탭
    thumbW: 150,                                                    // 위쪽 페이지 카드 너비
    sel: -1,            // 선택된 완성 페이지
    cur: null,          // 편집 중인 페이지(작업 사본)
    curIndex: -1,       // -1 이면 새로 캡처한 페이지
    selBox: null,
    hist: { stack: [], idx: 0 },
    color: L.COLORS[0],
    lo: null,
    k: 1,
  };

  /* ───────────────────────── 알림 · 화면 효과 ───────────────────────── */
  let toastTimer = null;
  function toast(msg, kind, action) {
    const t = $('#toast');
    t.hidden = false; t.className = kind || ''; t.textContent = msg;
    if (action) {
      const b = el('button', '', { textContent: action.label });
      b.addEventListener('click', () => { action.fn(); t.hidden = true; });
      t.appendChild(b);
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, action ? 9000 : 3800);
  }
  function flash() {
    const f = $('#flash'); f.classList.add('go');
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('go')));
  }
  function busy(on, msg) { $('#busy').hidden = !on; if (msg) $('#busyMsg').textContent = msg; }

  /* ───────────────────────── 웹페이지 탭 (webview 한 탭에 하나) ───────────────────────── */
  const webwrap = $('#webwrap'), urlInput = $('#url');
  const START = new URL('start.html', location.href).href;
  const curTab = () => state.tabs[state.tab];
  const curWeb = () => (curTab() ? curTab().el : null);
  const focusWeb = () => { if (state.mode === 'browse' && !state.dialog) setTimeout(() => { try { curWeb().focus(); } catch (e) { /* 아직 준비 전 */ } }, 30); };

  function normalizeUrl(v) {
    v = v.trim();
    if (!v) return null;
    if (/^(https?|file):\/\//i.test(v)) return v;
    if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(v)) return 'http://' + v;
    if (!/\s/.test(v) && /\.[^\s.]{2,}/.test(v)) return 'https://' + v;
    return 'https://www.google.com/search?q=' + encodeURIComponent(v);
  }
  const onNav = (url) => { if (url) urlInput.value = url === START ? '' : url; };
  function go(url) {
    const w = curWeb(); if (!w) return;
    curTab().url = url;
    try { w.loadURL(url).catch(() => {}); } catch (e) { w.setAttribute('src', url); }   // 아직 준비 전이면 src 로
  }
  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const u = normalizeUrl(urlInput.value); if (u) { go(u); focusWeb(); } }
  });

  /* 웹페이지 배율: 줄이면 한 화면에 더 많이 보이고 캡처에도 그대로 담긴다 */
  const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5];
  const savedZoom = parseFloat(store.get('mm.zoom'));
  state.zoom = ZOOMS.includes(savedZoom) ? savedZoom : 1;
  function applyZoom(tab) {
    (tab ? [tab] : state.tabs).forEach((t) => { try { t.el.setZoomFactor(state.zoom); } catch (e) { /* 준비 전이면 dom-ready 때 다시 */ } });
    $('#zoomLbl').textContent = Math.round(state.zoom * 100) + '%';
  }
  function setZoom(z) {
    state.zoom = z; store.set('mm.zoom', String(z)); applyZoom();
    toast(`웹페이지 ${Math.round(z * 100)}%` + (z < 1 ? ' — 한 화면에 더 많이 담겨요 (글씨는 작게 찍혀요)' : ''));
  }
  function stepZoom(dir) {
    const i = ZOOMS.indexOf(state.zoom), j = clamp(i + dir, 0, ZOOMS.length - 1);
    if (j === i) toast(`더 ${dir < 0 ? '줄일' : '키울'} 수 없어요 (${Math.round(state.zoom * 100)}%)`, 'warn'); else setZoom(ZOOMS[j]);
  }

  function bindTab(t) {
    const on = (ev, fn) => t.el.addEventListener(ev, fn);
    on('dom-ready', () => applyZoom(t));
    on('did-finish-load', () => applyZoom(t));       // 다른 사이트로 옮기면 배율이 풀리므로 다시 적용
    on('did-navigate', (e) => { t.url = e.url; applyZoom(t); if (t === curTab()) onNav(e.url); saveTabs(); });
    on('did-navigate-in-page', (e) => { if (e.isMainFrame !== false) { t.url = e.url; if (t === curTab()) onNav(e.url); saveTabs(); } });
    on('page-title-updated', (e) => { t.title = e.title; renderTabs(); });
    on('did-fail-load', (e) => { if (e.isMainFrame && e.errorCode !== -3 && t === curTab()) toast(`페이지를 열 수 없어요 (${e.errorDescription})`, 'warn'); });
  }
  function newTab(url, name, activate = true) {
    const w = el('webview', 'tabview');
    w.setAttribute('partition', 'persist:manual');
    w.setAttribute('src', url || START);
    const t = { el: w, url: url || START, title: '', name: name || '' };
    bindTab(t);
    webwrap.appendChild(w);
    state.tabs.push(t);
    if (activate) switchTab(state.tabs.length - 1); else renderTabs();
    return t;
  }
  function switchTab(i) {
    if (!state.tabs.length) return;
    state.tab = clamp(i, 0, state.tabs.length - 1);
    state.tabs.forEach((t, j) => t.el.classList.toggle('active', j === state.tab));
    onNav(curTab().url);
    renderTabs(); saveTabs(); focusWeb();
  }
  function closeTab(i = state.tab) {
    const t = state.tabs[i]; if (!t) return;
    t.el.remove(); state.tabs.splice(i, 1);
    if (!state.tabs.length) newTab(START); else switchTab(i >= state.tab ? Math.min(state.tab, state.tabs.length - 1) : state.tab - 1);
  }
  const tabLabel = (t) => t.name || t.title || (t.url === START ? '시작 화면' : '새 탭');

  function renderTabs() {
    const box = $('#tabs');
    box.innerHTML = '';
    state.tabs.forEach((t, i) => {
      const d = el('div', 'tab' + (i === state.tab ? ' active' : ''));
      d.dataset.i = i; d.title = `${tabLabel(t)}\n${t.url === START ? '' : t.url}\n(Ctrl+${i + 1} 로 이동 · 더블클릭: 이름 바꾸기)`;
      const x = el('span', 'x', { textContent: '✕', title: '탭 닫기 (Ctrl+W)' });
      x.addEventListener('click', (e) => { e.stopPropagation(); closeTab(i); });
      d.append(el('span', 'tno', { textContent: i + 1 }), el('span', 'ttl', { textContent: tabLabel(t) }), x);
      d.addEventListener('click', () => switchTab(i));
      d.addEventListener('dblclick', () => renameTab(i));
      box.appendChild(d);
    });
    const a = $('.tab.active', box);
    if (a) a.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }
  function renameTab(i = state.tab) {
    const t = state.tabs[i], d = $(`#tabs .tab[data-i="${i}"]`);
    if (!t || !d) return;
    const ttl = $('.ttl', d), inp = el('input', '', { value: t.name || t.title || '', placeholder: '탭 이름 (예: 은행)', spellcheck: false });
    ttl.replaceWith(inp); inp.focus(); inp.select();
    let finished = false;
    const fin = (ok) => { if (finished) return; finished = true; if (ok) t.name = inp.value.trim(); renderTabs(); saveTabs(); focusWeb(); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); });
    inp.addEventListener('blur', () => fin(true));
    inp.addEventListener('click', (e) => e.stopPropagation());
  }
  function saveTabs() {
    store.set('mm.tabs', JSON.stringify(state.tabs.map((t) => ({ url: /^(https?|file):/i.test(t.url) ? t.url : '', name: t.name }))));
    store.set('mm.tab', String(state.tab));
  }
  function restoreTabs() {
    let saved = [];
    try { saved = JSON.parse(store.get('mm.tabs') || '[]'); } catch (e) { /* 무시 */ }
    if (!Array.isArray(saved) || !saved.length) saved = [{ url: '', name: '' }];
    saved.slice(0, 12).forEach((s) => newTab(s.url || START, s.name, false));
    switchTab(parseInt(store.get('mm.tab'), 10) || 0);
  }

  /* ───────────────────────── 이미지 · 그림 렌더 ───────────────────────── */
  const imgCache = new Map();
  function loadImg(page) {
    if (imgCache.has(page.id)) return imgCache.get(page.id);
    const p = loadDataImg(page.img);
    imgCache.set(page.id, p);
    return p;
  }
  function loadDataImg(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('이미지를 읽지 못했습니다'));
      im.src = src;
    });
  }

  /* 설명칸 높이는 실제 글꼴로 재서 정한다 (편집 화면 · PDF · PPT · HWPX 가 같은 크기) */
  const measureEl = $('#measure');
  function domMeasure(text, fs, w) {
    // PowerPoint · 한글은 줄바꿈이 브라우저와 조금 달라서, 글줄 폭을 4% 좁게 잡아 칸에 여유를 둔다
    measureEl.style.width = w * 0.96 + 'px'; measureEl.style.fontSize = fs + 'px';
    measureEl.textContent = text.endsWith('\n') ? text + '\u200b' : text;
    return measureEl.offsetHeight;
  }
  const layoutOf = (page, extra) => L.layoutPage(page, { noteMax: state.project.settings.noteMax, measure: domMeasure, ...extra });

  /** 스크린샷 위에 네모칸과 번호표를 구워 넣은 그림 (내보내기·썸네일용). 편집 화면과 같은 모양. */
  async function renderFigure(page, lo) {
    const im = await loadImg(page);
    const c = document.createElement('canvas');
    c.width = page.imgW; c.height = page.imgH;
    const g = c.getContext('2d');
    g.drawImage(im, 0, 0, page.imgW, page.imgH);
    const u = page.imgW / lo.img.w;               // 화면 1px 이 이미지 몇 px 인지
    const boxes = L.sortedBoxes(page);
    for (const b of boxes) {
      const col = b.color || L.COLORS[0];
      g.fillStyle = hexA(col, 0.09);
      g.fillRect(b.x, b.y, b.w, b.h);
      g.strokeStyle = col; g.lineWidth = 3 * u;
      g.strokeRect(b.x - 1.5 * u, b.y - 1.5 * u, b.w + 3 * u, b.h + 3 * u);
    }
    for (const b of boxes) {
      const r = 14 * u, ctr = L.badgeCenter(b, page.imgW, page.imgH, r);
      drawBadge(g, ctr.x, ctr.y, r, b.color || L.COLORS[0], b.num, u);
    }
    g.strokeStyle = '#d0d5dd'; g.lineWidth = u;  // 사진 테두리
    g.strokeRect(u / 2, u / 2, page.imgW - u, page.imgH - u);
    return c;
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }
  /** 번호표(색 원 + 흰 테두리 + 번호). u = 화면 1px 이 그림 몇 px 인지, r = 반지름(그림 px) */
  function drawBadge(g, cx, cy, r, color, num, u) {
    g.fillStyle = color; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 2 * u; g.beginPath(); g.arc(cx, cy, r - u, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = String(num);
    g.font = `800 ${r * (s.length > 2 ? 0.74 : s.length > 1 ? 0.92 : 1.02)}px ${L.FONT}`;
    g.fillText(s, cx, cy + 0.5 * u);
  }
  /** HWPX 용: 번호표만 담은 투명 PNG (3배 해상도) */
  function badgePng(num, color) {
    const S = 3, c = document.createElement('canvas');
    c.width = c.height = L.BADGE_D * S;
    drawBadge(c.getContext('2d'), c.width / 2, c.width / 2, c.width / 2, color, num, S);
    return c.toDataURL('image/png');
  }

  async function makeThumb(page) {
    const lo = layoutOf(page);
    const fig = await renderFigure(page, lo);
    const c = document.createElement('canvas');
    c.width = 320; c.height = 180;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 320, 180);
    const s = Math.min(312 / fig.width, 172 / fig.height);
    const w = fig.width * s, h = fig.height * s;
    g.imageSmoothingQuality = 'high';
    g.drawImage(fig, (320 - w) / 2, (180 - h) / 2, w, h);
    return c.toDataURL('image/jpeg', 0.82);
  }

  /* ───────────────────────── 워터마크 · 배경 그림 만들기 ───────────────────────── */
  const wmCache = new Map();
  /** 로고 그림 + 글씨를 한 장의 투명 PNG 로 (진하기까지 구워 넣음). 크기는 1280×720 기준 px */
  function makeWatermark(st) {
    if (!st.wmText && !st.wmImage) return Promise.resolve(null);
    const dark = L.textColors(st.bgColor).dark;
    const key = [st.wmText, st.wmImage.length, st.wmImage.slice(-24), st.wmSize, st.wmOpacity, st.wmPos === 'c', dark].join('|');
    if (wmCache.has(key)) return wmCache.get(key);
    const p = (async () => {
      const hL = [0, 26, 40, 60][st.wmSize] * (st.wmPos === 'c' ? 2 : 1), S = 2;
      const logo = st.wmImage ? await loadDataImg(st.wmImage) : null;
      const lw = logo ? Math.min(hL * (logo.naturalWidth / logo.naturalHeight), hL * 6) : 0;
      const font = `800 ${hL * 0.5 * S}px ${L.FONT}`;
      const m = document.createElement('canvas').getContext('2d');
      m.font = font;
      const tw = st.wmText ? m.measureText(st.wmText).width / S : 0, gap = lw && tw ? hL * 0.25 : 0;
      const wL = Math.ceil(lw + gap + tw) + 2;
      const c = document.createElement('canvas');
      c.width = wL * S; c.height = hL * S;
      const g = c.getContext('2d');
      g.globalAlpha = st.wmOpacity;
      if (logo) g.drawImage(logo, 0, 0, lw * S, hL * S);
      if (tw) { g.font = font; g.fillStyle = dark ? '#FFFFFF' : '#1F2937'; g.textBaseline = 'middle'; g.fillText(st.wmText, (lw + gap) * S, hL * S / 2); }
      return { image: c.toDataURL('image/png'), w: wL, h: hL };
    })();
    wmCache.set(key, p);
    if (wmCache.size > 24) wmCache.delete(wmCache.keys().next().value);
    return p;
  }
  /** 배경 그림을 1920×1080 한 장(JPEG)으로 — 비율을 유지하며 꽉 채움 */
  async function composeBackground(st) {
    const c = document.createElement('canvas');
    c.width = 1920; c.height = 1080;
    const g = c.getContext('2d'), im = await loadDataImg(st.bgImage);
    g.fillStyle = st.bgColor; g.fillRect(0, 0, 1920, 1080);
    const s = Math.max(1920 / im.naturalWidth, 1080 / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s;
    g.drawImage(im, (1920 - w) / 2, (1080 - h) / 2, w, h);
    return c.toDataURL('image/jpeg', 0.88);
  }
  function solidPng(color) {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 18;
    const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 32, 18);
    return c.toDataURL('image/png');
  }
  /** 사용자가 고른 그림 파일을 작게 줄여 설정에 넣을 data URL 로 */
  function readImageFile(file, maxSide, type, quality) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onerror = () => rej(new Error('파일을 읽지 못했어요'));
      fr.onload = async () => {
        try {
          const im = await loadDataImg(fr.result);
          const k = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
          const g = c.getContext('2d');
          if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
          g.drawImage(im, 0, 0, c.width, c.height);
          res(c.toDataURL(type, quality));
        } catch (e) { rej(new Error('그림 파일이 아니거나 열 수 없어요')); }
      };
      fr.readAsDataURL(file);
    });
  }

  /* ───────────────────────── 모드 전환 ───────────────────────── */
  function setMode(m) {
    state.mode = m;
    $('#app').dataset.mode = m;
    api.setMode(m);
    renderStrip();
    updatePanel();
    if (m === 'browse') focusWeb();
  }

  /* ───────────────────────── 위쪽 페이지 줄 ───────────────────────── */
  const THUMBS = [100, 130, 150, 190, 240, 300];
  const savedThumb = parseInt(store.get('mm.thumbW'), 10);
  state.thumbW = THUMBS.includes(savedThumb) ? savedThumb : 150;
  function applyThumbSize() { $('#thumbs').style.setProperty('--thumbw', state.thumbW + 'px'); }
  function stepThumb(dir) {
    const i = THUMBS.indexOf(state.thumbW), j = clamp(i + dir, 0, THUMBS.length - 1);
    if (j === i) { toast(`카드를 더 ${dir < 0 ? '줄일' : '키울'} 수 없어요`, 'warn'); return; }
    state.thumbW = THUMBS[j]; store.set('mm.thumbW', String(state.thumbW)); applyThumbSize();
  }
  $('#strip').addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); stepThumb(e.deltaY < 0 ? 1 : -1); } }, { passive: false });

  function renderStrip() {
    const box = $('#thumbs');
    box.innerHTML = '';
    const pages = state.project.pages;
    if (!pages.length) {
      box.appendChild(el('div', 'empty', { textContent: '아직 만든 페이지가 없어요. 웹페이지에서 Insert 키를 눌러 첫 화면을 캡처해 보세요. (완성된 페이지가 여기에 왼쪽부터 쌓입니다)' }));
    }
    pages.forEach((p, i) => {
      const t = el('div', 'thumb' + (i === state.sel ? ' sel' : '') + (state.mode === 'edit' && i === state.curIndex ? ' editing' : ''));
      t.title = '클릭하면 이 페이지를 다시 수정합니다';
      const tb = el('div', 'tbox');
      tb.appendChild(el('img', '', { src: p.thumb || '', draggable: false }));
      t.append(tb, el('div', 'tno', { textContent: i + 1 }),
        el('div', 'ttl' + (p.title ? '' : ' none'), { textContent: p.title || '(제목 없음)' }));
      t.addEventListener('click', () => {
        if (state.mode === 'edit') { toast('지금 편집 중인 페이지를 먼저 완료(Ctrl+Enter)하거나 취소(Esc)하세요', 'warn'); return; }
        state.sel = i; enterEdit(pages[i], i);
      });
      box.appendChild(t);
    });
    $('#pageCount').textContent = pages.length ? `완성된 페이지 ${pages.length}장` : '';
    const s = $('.thumb.sel', box);
    if (s) s.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  /* ───────────────────────── 캡처 → 편집 시작 ───────────────────────── */
  const PAGE_KEYS = ['id', 'title', 'layout', 'cols', 'noteW', 'img', 'imgW', 'imgH', 'boxes'];
  const copyPage = (p) => JSON.parse(JSON.stringify(Object.fromEntries(PAGE_KEYS.filter((k) => p[k] !== undefined).map((k) => [k, p[k]]))));

  async function capture() {
    if (state.mode !== 'browse') return;
    let r;
    try {
      r = await api.capture(curWeb().getWebContentsId());
    } catch (e) {
      toast('캡처하지 못했어요: ' + (e.message || e), 'err'); return;
    }
    flash();
    const page = { id: uid(), title: nextTitle(), layout: state.defaultLayout, img: r.dataUrl, imgW: r.width, imgH: r.height, boxes: [] };
    await loadImg(page);
    enterEdit(page, -1);
    toast('캡처 완료! 화면을 드래그해서 네모칸을 그리세요 (번호는 자동으로 붙어요)', 'ok');
  }

  function enterEdit(page, index) {
    state.cur = Object.assign({ title: '', layout: 'below' }, copyPage(page));
    state.curIndex = index;
    state.selBox = null;
    state.hist = { stack: [snapshot()], idx: 0 };
    setMode('edit');
    renderSheet();
    sheetHost.focus();   // 숨겨진 웹페이지에 키 입력이 남지 않도록 포커스를 편집 화면으로 옮긴다
  }
  function leaveEdit() {
    state.cur = null; state.curIndex = -1; state.selBox = null;
    setMode('browse');
  }

  /* ───────────────────────── 편집 기록(되돌리기) ───────────────────────── */
  const snapshot = () => JSON.stringify({ title: state.cur.title, layout: state.cur.layout, cols: state.cur.cols, noteW: state.cur.noteW, boxes: state.cur.boxes });
  function pushHist() {
    clearTimeout(typeTimer);
    const s = snapshot(), h = state.hist;
    if (s === h.stack[h.idx]) return;
    h.stack.length = h.idx + 1;
    h.stack.push(s);
    if (h.stack.length > 150) h.stack.shift();
    h.idx = h.stack.length - 1;
    updatePanel();
  }
  let typeTimer = null;
  function pushHistSoon() { clearTimeout(typeTimer); typeTimer = setTimeout(pushHist, 700); }
  function restore(i) {
    const h = state.hist;
    if (i < 0 || i >= h.stack.length) return;
    h.idx = i;
    delete state.cur.cols; delete state.cur.noteW;
    Object.assign(state.cur, JSON.parse(h.stack[i]));
    if (!state.cur.boxes.some((b) => b.id === state.selBox)) state.selBox = null;
    renderSheet();
  }

  /* ───────────────────────── 편집 화면(시트) ───────────────────────── */
  const sheet = $('#sheet'), sheetScale = $('#sheetScale'), sheetHost = $('#sheetHost');
  let refs = null;      // 시트 안의 주요 요소 (제목 입력, 그림 영역, 바닥글, 너비 손잡이)

  function fitSheet() {
    const w = sheetHost.clientWidth - 28, h = sheetHost.clientHeight - 28;
    const k = Math.max(0.2, Math.min(w / L.W, h / L.H));
    state.k = k;
    sheetScale.style.width = L.W * k + 'px';
    sheetScale.style.height = L.H * k + 'px';
    sheet.style.transform = `scale(${k})`;
  }
  new ResizeObserver(fitSheet).observe(sheetHost);

  function pageNoText() {
    const total = Math.max(state.project.pages.length, state.curIndex < 0 ? state.project.pages.length + 1 : state.project.pages.length);
    const no = state.curIndex < 0 ? state.project.pages.length + 1 : state.curIndex + 1;
    return `${no} / ${total}`;
  }

  /** 시트 요소를 처음부터 만든다 (칸 개수가 바뀌었을 때 등). 위치·크기는 applyLayout 이 정한다 */
  function renderSheet(opts = {}) {
    const p = state.cur;
    if (!p) return;
    sheet.innerHTML = '';

    const ti = el('input', 'sh-title', { type: 'text', value: p.title, placeholder: '페이지 제목 (선택)  —  F2', spellcheck: false });
    ti.addEventListener('input', () => { p.title = ti.value; pushHistSoon(); });
    sheet.appendChild(ti);

    const wrap = el('div', 'imgwrap');
    wrap.appendChild(el('img', '', { src: p.img, draggable: false }));
    p.boxes.forEach((b) => wrap.appendChild(buildBox(b)));
    sheet.appendChild(wrap);
    bindDraw(wrap);

    L.sortedBoxes(p).forEach((b) => sheet.appendChild(buildNote(b)));

    const divider = el('div', 'divider', { title: '끌어서 설명칸 너비 조절' });
    bindDivider(divider);
    sheet.appendChild(divider);

    const foot = el('div', 'sh-foot');
    foot.append(el('span', '', { textContent: state.project.name }), el('span', '', { textContent: pageNoText() }));
    sheet.appendChild(foot);

    refs = { ti, wrap, foot, divider };
    applyLayout();
    fitSheet();
    applySel();
    updateSheetStyle();
    if (opts.focusNote) focusNote(opts.focusNote);
  }

  /** 글자 크기·글 양에 맞춰 설명칸 높이와 그림 크기를 다시 계산해, 만들어 둔 요소의 위치만 옮긴다 (입력 중에도 안전) */
  function applyLayout() {
    const p = state.cur;
    if (!p || !refs) return;
    const lo = state.lo = layoutOf(p, { minSlots: 1 });
    px(refs.ti, lo.title);
    refs.ti.style.fontSize = state.project.settings.titleSize + 'px';
    px(refs.wrap, lo.img);
    px(refs.foot, lo.footer);
    p.boxes.forEach((b) => { const d = $(`.box[data-id="${b.id}"]`, refs.wrap); if (d) placeBox(d, b); });
    lo.notes.forEach((n) => {
      const d = $(`.note[data-id="${n.id}"]`, sheet);
      if (!d) return;
      d.style.setProperty('--c', n.color);
      px(d, n);
      const ta = $('.ntext', d);
      px(ta, { x: 50, y: 6, w: n.textRect.w, h: n.textRect.h });
      ta.style.fontSize = lo.fs + 'px';
    });
    refs.divider.style.display = lo.divider ? 'block' : 'none';
    if (lo.divider) px(refs.divider, lo.divider);
    updateNoteStatus();
  }

  /** 배경색 · 배경 그림 · 워터마크를 편집 화면에도 똑같이 보여 준다 */
  let styleToken = 0;
  async function updateSheetStyle() {
    if (!state.cur) return;
    const st = state.project.settings, col = L.textColors(st.bgColor), token = ++styleToken;
    sheet.style.background = st.bgColor;
    sheet.style.setProperty('--title-c', col.title);
    sheet.style.setProperty('--foot-c', col.foot);
    let bg = $('.sh-bg', sheet);
    if (st.bgImage) { if (!bg) { bg = el('img', 'sh-bg', { draggable: false }); sheet.insertBefore(bg, sheet.firstChild); } if (bg.getAttribute('src') !== st.bgImage) bg.src = st.bgImage; } else if (bg) bg.remove();
    const wm = await makeWatermark(st).catch(() => null);
    if (token !== styleToken) return;
    let w = $('.sh-wm', sheet);
    if (!wm) { if (w) w.remove(); return; }
    if (!w) { w = el('img', 'sh-wm', { draggable: false }); sheet.appendChild(w); }
    w.src = wm.image;
    px(w, L.watermarkRect(st.wmPos, wm.w, wm.h));
  }

  function buildBox(b) {
    const d = el('div', 'box');
    d.dataset.id = b.id;
    d.appendChild(el('div', 'bbadge'));
    return d;
  }
  function placeBox(d, b) {
    const s = state.lo.img.scale, p = state.cur, r = 14;
    d.style.setProperty('--c', b.color || L.COLORS[0]);
    d.style.left = b.x * s + 'px'; d.style.top = b.y * s + 'px';
    d.style.width = b.w * s + 'px'; d.style.height = b.h * s + 'px';
    const c = L.badgeCenter(b, p.imgW, p.imgH, r / s);
    const bd = d.firstChild;
    bd.style.left = (c.x - b.x) * s - r + 'px';
    bd.style.top = (c.y - b.y) * s - r + 'px';
    bd.textContent = b.num;
  }

  function buildNote(b) {
    const d = el('div', 'note');
    d.dataset.id = b.id;
    const num = el('input', 'numin', { type: 'text', value: b.num, title: '번호를 고칠 수 있어요 (Alt+N)', inputMode: 'numeric' });
    num.addEventListener('focus', () => { selectBox(b.id, { quiet: true }); num.select(); });
    num.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); num.blur(); } });
    num.addEventListener('change', () => changeNumber(b.id, parseInt(num.value, 10)));
    const ta = el('textarea', 'ntext', { value: b.text || '', placeholder: '이 칸에 대한 설명을 입력하세요', spellcheck: false });
    ta.addEventListener('focus', () => selectBox(b.id, { quiet: true }));
    ta.addEventListener('input', () => {
      const box = state.cur.boxes.find((x) => x.id === b.id);
      box.text = ta.value;
      applyLayout();            // 글이 늘고 줄면 칸 높이와 그림 크기가 바로 따라온다
      pushHistSoon();
    });
    d.append(num, ta);
    return d;
  }
  const focusNote = (id) => { const ta = $(`.note[data-id="${id}"] .ntext`, sheet); if (ta) ta.focus(); };

  function changeNumber(id, v) {
    const boxes = state.cur.boxes, b = boxes.find((x) => x.id === id);
    if (!b) return;
    if (!Number.isFinite(v) || v < 1 || v > 99) { toast('번호는 1~99 사이 숫자로 입력하세요', 'warn'); renderSheet(); return; }
    const other = boxes.find((x) => x.num === v && x.id !== id);
    if (other) other.num = b.num;       // 같은 번호가 있으면 서로 바꾼다
    b.num = v;
    pushHist(); renderSheet();
  }

  function selectBox(id, opt = {}) {
    state.selBox = id;
    applySel();
    if (id && !opt.quiet) focusNote(id);
  }
  function applySel() {
    $$('.box', sheet).forEach((d) => {
      const on = d.dataset.id === state.selBox;
      d.classList.toggle('sel', on);
      $$('.handle', d).forEach((h) => h.remove());
      if (on) ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach((dir) => { const h = el('div', 'handle'); h.dataset.d = dir; d.appendChild(h); });
    });
    $$('.note', sheet).forEach((d) => d.classList.toggle('sel', d.dataset.id === state.selBox));
    updatePanel();
  }

  /* ── 설명칸 너비 조절 (왼쪽/오른쪽 배치: 손잡이를 끌기, 아래 배치: 한 줄에 놓는 칸 수) ── */
  function bindDivider(d) {
    let drag = null;
    d.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, w: state.lo.noteW };
      d.classList.add('drag'); d.setPointerCapture(e.pointerId); e.preventDefault();
    });
    d.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = (e.clientX - drag.x) / state.k, dir = state.cur.layout === 'left' ? 1 : -1;
      state.cur.noteW = clamp(Math.round((drag.w + dx * dir) / 10) * 10, L.NOTE_W_MIN, L.NOTE_W_MAX);
      applyLayout();
    });
    const end = () => { if (!drag) return; drag = null; d.classList.remove('drag'); pushHist(); };
    d.addEventListener('pointerup', end);
    d.addEventListener('pointercancel', end);
  }
  function adjustNoteSize(dir) {            // dir: +1 넓게, -1 좁게
    const p = state.cur, lo = state.lo;
    if (p.layout === 'below') {
      const max = Math.min(L.COLS_MAX, Math.max(p.boxes.length, 1)), next = clamp(lo.cols - dir, 1, max);
      if (next === lo.cols) { toast(dir > 0 ? '설명칸이 이미 한 줄에 1칸이에요 (가장 넓어요)' : `이미 한 줄에 ${lo.cols}칸이에요 (가장 좁아요)`, 'warn'); return; }
      p.cols = next;
    } else {
      const next = clamp(lo.noteW + dir * L.NOTE_W_STEP, L.NOTE_W_MIN, L.NOTE_W_MAX);
      if (next === lo.noteW) { toast(`설명칸 너비를 더 ${dir > 0 ? '넓힐' : '좁힐'} 수 없어요 (${next})`, 'warn'); return; }
      p.noteW = next;
    }
    pushHist(); applyLayout();
  }
  function updateNoteStatus() {
    const lo = state.lo, p = state.cur;
    if (!lo || !p) return;
    $('#noteStatus').textContent = p.layout === 'below' ? `한 줄 ${lo.cols}칸` : `너비 ${lo.noteW}${lo.autoW ? ' (자동)' : ''}`;
  }

  /* ── 드래그로 네모칸 그리기 / 이동 / 크기 조절 ── */
  function bindDraw(wrap) {
    let drag = null;
    const toImg = (e) => {
      const r = wrap.getBoundingClientRect(), p = state.cur;
      return { x: (e.clientX - r.left) / r.width * p.imgW, y: (e.clientY - r.top) / r.height * p.imgH };
    };
    wrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const pt = toImg(e), p = state.cur;
      const handle = e.target.closest('.handle'), boxEl = e.target.closest('.box');
      if (boxEl && !e.shiftKey) {
        const b = p.boxes.find((x) => x.id === boxEl.dataset.id);
        if (state.selBox !== b.id) { state.selBox = b.id; applySel(); }
        drag = { type: handle ? 'resize' : 'move', dir: handle && handle.dataset.d, start: pt, orig: { ...b }, b, el: boxEl, moved: false };
      } else {
        state.selBox = null; applySel();
        const draft = el('div', 'box draft');
        draft.style.setProperty('--c', state.color);
        wrap.appendChild(draft);
        drag = { type: 'draw', start: pt, cur: pt, el: draft };
      }
      wrap.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const pt = toImg(e), p = state.cur, s = state.lo.img.scale;
      const dx = pt.x - drag.start.x, dy = pt.y - drag.start.y;
      if (drag.type === 'draw') {
        drag.cur = { x: clamp(pt.x, 0, p.imgW), y: clamp(pt.y, 0, p.imgH) };
        const r = rectOf(drag.start, drag.cur, p);
        const d = drag.el;
        d.style.left = r.x * s + 'px'; d.style.top = r.y * s + 'px'; d.style.width = r.w * s + 'px'; d.style.height = r.h * s + 'px';
      } else {
        if (Math.abs(dx) + Math.abs(dy) > 3 / s) drag.moved = true;
        if (!drag.moved) return;
        const o = drag.orig, b = drag.b, min = 14 / s;
        if (drag.type === 'move') {
          b.x = clamp(o.x + dx, 0, p.imgW - o.w); b.y = clamp(o.y + dy, 0, p.imgH - o.h);
        } else {
          let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h; const d = drag.dir;
          if (d.includes('w')) x1 = clamp(o.x + dx, 0, x2 - min);
          if (d.includes('e')) x2 = clamp(o.x + o.w + dx, x1 + min, p.imgW);
          if (d.includes('n')) y1 = clamp(o.y + dy, 0, y2 - min);
          if (d.includes('s')) y2 = clamp(o.y + o.h + dy, y1 + min, p.imgH);
          b.x = x1; b.y = y1; b.w = x2 - x1; b.h = y2 - y1;
        }
        placeBox(drag.el, b);
      }
    });
    const end = (e) => {
      if (!drag) return;
      const d = drag; drag = null;
      try { wrap.releasePointerCapture(e.pointerId); } catch (_) {}
      const p = state.cur, s = state.lo.img.scale;
      if (d.type === 'draw') {
        d.el.remove();
        const r = rectOf(d.start, d.cur, p);
        if (r.w * s < 14 || r.h * s < 14) return;        // 너무 작으면 그냥 클릭으로 본다
        const b = { id: uid(), x: r.x, y: r.y, w: r.w, h: r.h, num: nextNum(p), text: '', color: state.color };
        p.boxes.push(b);
        state.selBox = b.id;
        pushHist();
        renderSheet({ focusNote: b.id });
      } else if (d.moved) {
        pushHist();
      } else {
        focusNote(d.b.id);        // 그냥 클릭 → 그 칸의 설명 쓰기
      }
    };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
  }
  function rectOf(a, b, p) {
    const x1 = clamp(Math.min(a.x, b.x), 0, p.imgW), y1 = clamp(Math.min(a.y, b.y), 0, p.imgH);
    const x2 = clamp(Math.max(a.x, b.x), 0, p.imgW), y2 = clamp(Math.max(a.y, b.y), 0, p.imgH);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  function nextNum(p) {
    const used = new Set(p.boxes.map((b) => b.num));
    let n = 1; while (used.has(n)) n++;
    return n;
  }

  /* ───────────────────────── 패널 상태 ───────────────────────── */
  /** 모든 버튼 옆에 단축키 표시 (data-keys = 단축키 id) */
  function labelKeys() {
    $$('[data-keys]').forEach((e) => {
      const ks = SC.label(e.dataset.keys);
      if (e.dataset.text) e.textContent = e.dataset.text;
      else if (e.tagName === 'KBD') e.textContent = ks[0] || '';
      else ks.forEach((k) => e.appendChild(el('kbd', '', { textContent: k })));
    });
  }
  /** 버튼 하나를 (조건에 따라) 흐리게 */
  const off = (act, cond) => $(`[data-act="${act}"]`).classList.toggle('off', !!cond);

  function updatePanel() {
    const p = state.cur;
    if (state.mode === 'edit' && p) {
      $$('[data-act^="layout"]').forEach((b) => b.classList.toggle('on', b.dataset.act === 'layout' + p.layout[0].toUpperCase() + p.layout.slice(1)));
      const sb = p.boxes.find((b) => b.id === state.selBox);
      $('#editStatus').textContent = `칸 ${p.boxes.length}개` + (sb ? ` · ${sb.num}번 선택` : '');
      off('deleteBox', !sb); off('boxNumber', !sb);
      off('undo', state.hist.idx <= 0); off('redo', state.hist.idx >= state.hist.stack.length - 1);
      off('renumber', p.boxes.length < 1);
      off('nextBox', p.boxes.length < 2); off('prevBox', p.boxes.length < 2);
      $('#swatch').style.background = sb ? sb.color : state.color;
      updateNoteStatus();
    }
    const st = state.project.settings;
    $('#sizeStatus').textContent = `제목 ${st.titleSize} · 설명 ${st.noteMax}`;
    $('[data-act="toggleTitleReuse"]').classList.toggle('on', state.reuseTitle);
    $('[data-act="toggleTitleNum"]').classList.toggle('on', state.autoNum);
    $('[data-act="toggleTitleNum"]').classList.toggle('dim', !state.reuseTitle);
    $('#reuseState').textContent = state.reuseTitle ? '켜짐' : '꺼짐';
    $('#numState').textContent = state.autoNum ? '켜짐' : '꺼짐';
    $('#styleState').textContent = st.bgColor !== '#FFFFFF' || st.bgImage || st.wmText || st.wmImage ? '설정됨' : '';
    const n = state.project.pages.length;
    $('#selStatus').textContent = state.sel >= 0 ? `${state.sel + 1}번째` : '';
    ['editPage', 'deletePage'].forEach((a) => off(a, state.sel < 0));
    off('movePageLeft', state.sel <= 0);
    off('movePageRight', state.sel < 0 || state.sel >= n - 1);
    ['prevPage', 'nextPage', 'exportPdf', 'exportPptx', 'exportHwpx'].forEach((a) => off(a, n < 1));
    requestAnimationFrame(fitPanel);
  }

  /* ───────────────────────── 저장 · 불러오기 ───────────────────────── */
  const projectJson = () => JSON.stringify({
    app: 'manual-maker', version: 2, name: state.project.name, settings: state.project.settings,
    pages: state.project.pages.map((p) => ({ ...Object.fromEntries(PAGE_KEYS.filter((k) => p[k] !== undefined).map((k) => [k, p[k]])), thumb: p.thumb })),
  });
  let autoTimer = null;
  let autoWarned = false;
  function autosave() {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(async () => {
      const r = await api.autosaveWrite(projectJson()).catch((e) => ({ ok: false, error: String(e) }));
      if (r && r.ok) autoWarned = false;
      else if (!autoWarned) { autoWarned = true; toast('자동 저장에 실패했어요. 저장 폴더를 확인해 주세요 (Ctrl+Shift+D): ' + (r && r.error || ''), 'err'); }
    }, 500);
  }

  /* ───────────────────────── 저장 폴더 ───────────────────────── */
  function showDataDir(dir) {
    const c = $('#dataDir');
    c.textContent = '\u200E' + dir;      // 긴 경로는 앞을 줄이고 끝(실제 폴더)을 보여 준다
    c.title = dir;
  }
  async function refreshDataDir() {
    const info = await api.dataInfo();
    showDataDir(info.dir);
    if (info.note) toast(info.note, 'warn');
    return info.dir;
  }

  /* ───────────────────────── 패널을 창 높이에 맞추기 ───────────────────────── */
  function fitPanel() {
    const p = $('#panel'), inner = $('#panelInner');
    inner.style.transform = 'none'; inner.style.width = '';
    const avail = p.clientHeight - 20, need = inner.scrollHeight;
    const k = Math.max(0.58, Math.min(1, avail / need));
    if (k < 1) { inner.style.width = (100 / k) + '%'; inner.style.transform = `scale(${k})`; }
    p.style.overflowY = k < 1 && avail / need >= 0.58 ? 'hidden' : 'auto';   // 비율로 다 맞췄으면 스크롤바를 없앤다
  }
  new ResizeObserver(() => fitPanel()).observe($('#panel'));

  async function loadProject(json) {
    const d = JSON.parse(json);
    if (!d || d.app !== 'manual-maker' || !Array.isArray(d.pages)) throw new Error('매뉴얼 작업 파일이 아닙니다');
    const pages = d.pages.map((p) => ({ ...copyPage(p), id: p.id || uid(), title: p.title || '', layout: p.layout || 'below', boxes: p.boxes || [], thumb: p.thumb || '' }));
    state.project = { name: d.name || '새 매뉴얼', pages, settings: sanitizeSettings(d.settings) };
    state.lastTitle = pages.length ? pages[pages.length - 1].title : '';
    state.sel = pages.length ? 0 : -1;
    $('#manualTitle').value = state.project.name;
    renderStrip(); updatePanel();
    // 미리보기가 저장돼 있지 않은 옛 파일만, 화면을 먼저 보여 준 뒤 뒤에서 만든다
    for (const p of pages) {
      if (p.thumb) continue;
      try { p.thumb = await makeThumb(p); renderStrip(); } catch (e) { /* 그림을 못 읽으면 건너뜀 */ }
    }
  }

  /* ───────────────────────── 내보내기 ───────────────────────── */
  async function buildExportModel() {
    const pages = state.project.pages, st = state.project.settings, out = [];
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], lo = layoutOf(p);
      const fig = await renderFigure(p, lo);
      out.push({
        no: i + 1, total: pages.length, title: p.title, layout: p.layout,
        img: { x: lo.img.x, y: lo.img.y, w: lo.img.w, h: lo.img.h },
        image: fig.toDataURL('image/png'),
        titleRect: lo.title, footerRect: lo.footer,
        notes: lo.notes.map((n) => ({ num: n.num, text: n.text, color: n.color, x: n.x, y: n.y, w: n.w, h: n.h, badge: n.badge, textRect: n.textRect, fs: n.fs, badgeImage: badgePng(n.num, n.color) })),
      });
    }
    const col = L.textColors(st.bgColor), wm = await makeWatermark(st);
    return {
      title: state.project.name, W: L.W, H: L.H, titleSize: st.titleSize, pages: out,
      style: {
        bgColor: st.bgColor, titleColor: col.title, footColor: col.foot,
        bgImage: st.bgImage ? await composeBackground(st) : null,   // 배경 그림(없으면 null)
        bgSolid: solidPng(st.bgColor),                               // 단색 배경을 그림으로 깔아야 하는 형식(HWPX)용
        watermark: wm ? { image: wm.image, ...L.watermarkRect(st.wmPos, wm.w, wm.h) } : null,
      },
    };
  }
  async function doExport(fmt, label) {
    if (!state.project.pages.length) { toast('먼저 페이지를 하나 이상 만들어 주세요', 'warn'); return; }
    busy(true, `${label} 파일을 만드는 중…`);
    try {
      const model = await buildExportModel();
      const file = await api.exportDoc(fmt, model);
      busy(false);
      if (file) toast(`${label} 파일을 저장했어요: ${file}`, 'ok', { label: '폴더 열기', fn: () => api.reveal(file) });
    } catch (e) {
      busy(false);
      toast(`${label} 만들기 실패: ${(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'err');
    }
  }

  /* ───────────────────────── 배경 · 워터마크 설정 창 ───────────────────────── */
  const st = () => state.project.settings;
  function settingsChanged() {
    state.project.settings = sanitizeSettings(state.project.settings);
    store.set('mm.settings', JSON.stringify(state.project.settings));    // 다음 매뉴얼에도 그대로 쓰도록 기억
    autosave(); updateSheetStyle(); refreshStylePreview(); updatePanel();
  }
  async function setImageSetting(field, dataUrl) { state.project.settings[field] = dataUrl; settingsChanged(); }

  function buildSwatches() {
    const box = $('#bgSwatches');
    box.innerHTML = '';
    BG_PRESETS.forEach(([name, color], i) => {
      const b = el('div', 'sw', { title: `${name} (${i + 1})` });
      b.style.background = color; b.style.color = L.textColors(color).dark ? '#fff' : '#374151';
      b.dataset.color = color; b.textContent = `${i + 1}`;
      b.addEventListener('click', () => setBg(color));
      box.appendChild(b);
    });
  }
  function setBg(color) { state.project.settings.bgColor = color; settingsChanged(); }

  async function refreshStylePreview() {
    if (!state.dialog) return;
    const s = st(), col = L.textColors(s.bgColor), box = $('#stylePrev');
    $$('.sw', $('#bgSwatches')).forEach((b) => b.classList.toggle('on', b.dataset.color.toUpperCase() === s.bgColor));
    $('#wmPosLbl').textContent = WM_POS.find((p) => p[0] === s.wmPos)[1];
    $('#wmSizeLbl').textContent = WM_SIZE[s.wmSize];
    $('#wmOpLbl').textContent = Math.round(s.wmOpacity * 100) + '%';
    if (document.activeElement !== $('#wmText')) $('#wmText').value = s.wmText;
    box.innerHTML = '';
    const bg = el('div', 'pv-bg'); bg.style.background = s.bgColor;
    if (s.bgImage) bg.style.backgroundImage = `url("${s.bgImage}")`;
    const title = el('div', 'pv-title', { textContent: '페이지 제목' }); title.style.color = col.title;
    const foot = el('div', 'pv-foot', { textContent: `${state.project.name}` }); foot.style.color = col.foot;
    box.append(bg, title, el('div', 'pv-fig'), foot);
    [4, 35.5, 67].forEach((x) => { const c = el('div', 'pv-card'); c.style.left = x + '%'; box.appendChild(c); });
    const wm = await makeWatermark(s).catch(() => null);
    if (!wm || !state.dialog) return;
    const r = L.watermarkRect(s.wmPos, wm.w, wm.h), im = el('img', 'pv-wm', { src: wm.image, draggable: false });
    im.style.left = r.x / L.W * 100 + '%'; im.style.top = r.y / L.H * 100 + '%'; im.style.width = r.w / L.W * 100 + '%';
    box.appendChild(im);
  }
  function toggleStyle(force) {
    const open = force === undefined ? !state.dialog : force;
    state.dialog = open ? 'style' : null;
    $('#styleDlg').hidden = !open;
    if (open) { if (document.activeElement) document.activeElement.blur(); $('#styleDlg').focus(); refreshStylePreview(); }
    else focusWeb();
  }
  $('#styleDlg').setAttribute('tabindex', '-1');
  $('#styleDlg').addEventListener('mousedown', (e) => { if (e.target.closest('.btn')) e.preventDefault(); if (e.target.id === 'styleDlg') toggleStyle(false); });
  $('#wmText').addEventListener('input', (e) => { state.project.settings.wmText = e.target.value; settingsChanged(); });
  $('#wmText').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); });
  $('#bgCustom').addEventListener('input', (e) => setBg(e.target.value));
  async function pickImage(input, field, maxSide, type, quality, label) {
    const f = input.files[0]; input.value = '';
    if (!f) return;
    try { await setImageSetting(field, await readImageFile(f, maxSide, type, quality)); toast(`${label}을 넣었어요`, 'ok'); } catch (e) { toast(e.message, 'err'); }
  }
  $('#fileBg').addEventListener('change', (e) => pickImage(e.target, 'bgImage', 1920, 'image/jpeg', 0.85, '배경 그림'));
  $('#fileLogo').addEventListener('change', (e) => pickImage(e.target, 'wmImage', 600, 'image/png', 1, '로고'));
  const cycle = (arr, cur) => arr[(arr.indexOf(cur) + 1) % arr.length];

  /* ───────────────────────── 도움말 ───────────────────────── */
  function buildHelp() {
    const card = $('#help .help-card');
    card.innerHTML = '<h2>⌨ 단축키 도움말</h2><p class="sub">모든 버튼에는 단축키가 있고, 버튼 오른쪽에 표시돼 있어요. (F1 또는 Esc 로 닫기)</p>';
    const cols = el('div', 'help-cols');
    const groups = [];
    SC.SHORTCUTS.forEach((s) => { let g = groups.find((x) => x.n === s.group); if (!g) groups.push(g = { n: s.group, items: [] }); g.items.push(s); });
    groups.forEach((g) => {
      const c = el('div');
      c.appendChild(el('h4', '', { textContent: g.n }));
      g.items.forEach((s) => {
        const r = el('div', 'help-row');
        r.appendChild(el('span', '', { textContent: s.label }));
        const k = el('span');
        (s.keys.length > 4 ? [s.keys[0], s.keys[s.keys.length - 1]] : s.keys).forEach((x, i) => k.appendChild(el('kbd', '', { textContent: (s.keys.length > 4 && i ? '~ ' : '') + SC.pretty(x) })));
        r.appendChild(k); c.appendChild(r);
      });
      cols.appendChild(c);
    });
    card.appendChild(cols);
    const tips = el('div');
    tips.innerHTML = '<h4 style="color:#1d4ed8;margin:14px 0 0">마우스 사용법</h4><ul>' +
      '<li>캡처 화면을 <b>드래그</b> → 네모칸 + 번호 + 설명칸이 자동으로 생겨요.</li>' +
      '<li>네모칸을 끌면 이동, 모서리·가장자리 점을 끌면 크기 조절. <b>Shift+드래그</b>는 기존 칸 위에서도 새 칸 그리기.</li>' +
      '<li>설명칸 왼쪽의 동그란 <b>번호</b>를 눌러 숫자를 고치면 다른 칸과 번호가 서로 바뀌어요.</li>' +
      '<li>설명이 짧거나 글씨를 줄이면 설명칸이 <b>자동으로 작아지고</b> 캡처 그림이 더 크게 보여요. 왼쪽/오른쪽 배치는 칸 사이의 <b>손잡이를 끌어</b> 너비를 바꿔요.</li>' +
      '<li>위쪽에 쌓인 페이지를 <b>클릭</b>하면 다시 열어 수정할 수 있고, <b>카드 크기</b> 버튼(또는 Ctrl+마우스 휠)으로 카드 크기를 바꿔요.</li>' +
      '<li>위쪽 <b>탭</b>으로 은행·엑셀 등 여러 화면을 오가며 캡처할 수 있어요. 탭을 더블클릭하면 이름을 바꿀 수 있어요.</li>' +
      '<li>작업·저장·내보내기 파일은 모두 오른쪽 아래 <b>작업 저장 위치</b> 폴더에 모여요. 폴더 째로 복사해 두면 백업이 끝나요.</li></ul>';
    card.appendChild(tips);
  }
  const helpOpen = () => !$('#help').hidden;
  function toggleHelp(force) { const h = $('#help'); h.hidden = force === undefined ? !h.hidden : !force; }
  $('#help').addEventListener('click', (e) => { if (e.target.id === 'help') toggleHelp(false); });

  /* ───────────────────────── 동작(단축키 · 버튼 공통) ───────────────────────── */
  const sortedNotes = () => L.sortedBoxes(state.cur);
  function stepBox(dir) {
    const list = sortedNotes();
    if (list.length < 1) return;
    let i = list.findIndex((b) => b.id === state.selBox);
    i = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
    selectBox(list[i].id);
  }
  function stepPage(dir) {
    const n = state.project.pages.length;
    if (!n) return;
    state.sel = state.sel < 0 ? (dir > 0 ? 0 : n - 1) : (state.sel + dir + n) % n;
    renderStrip(); updatePanel();
  }
  function movePage(delta) {
    const a = state.project.pages, i = state.sel, j = i + delta;
    if (i < 0 || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    state.sel = j; renderStrip(); updatePanel(); autosave();
  }
  const guardBrowse = () => {
    if (state.mode === 'edit') { toast('먼저 지금 페이지를 완료(Ctrl+Enter)하거나 취소(Esc)하세요', 'warn'); return false; }
    return true;
  };
  const isDirty = () => state.cur && snapshot() !== state.hist.stack[0];
  const stepTab = (d) => { const n = state.tabs.length; if (n > 1) switchTab((state.tab + d + n) % n); };

  const actions = {
    /* 웹페이지 · 탭 */
    capture,
    back: () => { const w = curWeb(); if (w.canGoBack()) w.goBack(); },
    forward: () => { const w = curWeb(); if (w.canGoForward()) w.goForward(); },
    reload: () => curWeb().reload(),
    home: () => go(START),
    tabNew: () => { newTab(START); urlInput.focus(); urlInput.select(); },
    tabClose: () => closeTab(),
    tabNext: () => stepTab(1),
    tabPrev: () => stepTab(-1),
    tabJump: (combo) => { const i = parseInt(String(combo).slice(-1), 10) - 1; if (i >= 0 && i < state.tabs.length) switchTab(i); else toast(`${i + 1}번째 탭이 없어요`, 'warn'); },
    tabRename: () => renameTab(),
    zoomOut: () => stepZoom(-1),
    zoomIn: () => stepZoom(1),
    zoomReset: () => setZoom(1),
    fullscreen: () => api.toggleFullscreen(),
    urlFocus: () => { urlInput.focus(); urlInput.select(); },
    /* 완성된 페이지 */
    prevPage: () => stepPage(-1),
    nextPage: () => stepPage(1),
    editPage: () => { if (state.sel >= 0) enterEdit(state.project.pages[state.sel], state.sel); else toast('위쪽에서 수정할 페이지를 먼저 고르세요 (Ctrl+PgUp / PgDn)', 'warn'); },
    movePageLeft: () => movePage(-1),
    movePageRight: () => movePage(1),
    deletePage: () => {
      const i = state.sel; if (i < 0) return;
      if (!confirm(`${i + 1}번째 페이지를 삭제할까요?`)) return;
      state.project.pages.splice(i, 1);
      state.sel = Math.min(i, state.project.pages.length - 1);
      renderStrip(); updatePanel(); autosave();
    },
    /* 편집 */
    done: async () => {
      if (state.mode !== 'edit') return;
      pushHist();
      const page = copyPage(state.cur);
      page.title = page.title.trim();
      busy(true, '페이지를 정리하는 중…');
      try { page.thumb = await makeThumb(page); } finally { busy(false); }
      const pages = state.project.pages;
      if (state.curIndex < 0) { pages.push(page); state.sel = pages.length - 1; } else { pages[state.curIndex] = page; state.sel = state.curIndex; }
      state.lastTitle = page.title;
      leaveEdit(); autosave();
      toast(`${state.sel + 1}번째 페이지로 쌓였어요 ✔  계속 웹페이지를 조작하세요`, 'ok');
    },
    cancel: () => {
      if (state.mode !== 'edit') return;
      if (isDirty() && !confirm('편집한 내용을 버리고 웹페이지로 돌아갈까요?')) return;
      leaveEdit();
    },
    deleteBox: () => {
      const p = state.cur, id = state.selBox;
      if (!id) { toast('삭제할 칸을 먼저 선택하세요', 'warn'); return; }
      const sorted = p.boxes.map((b) => b.num).sort((a, b) => a - b);
      const sequential = sorted.every((n, i) => n === i + 1);
      p.boxes = p.boxes.filter((b) => b.id !== id);
      if (sequential) L.sortedBoxes(p).forEach((b, i) => { b.num = i + 1; });
      state.selBox = null; pushHist(); renderSheet();
    },
    undo: () => restore(state.hist.idx - 1),
    redo: () => restore(state.hist.idx + 1),
    renumber: () => { L.sortedBoxes(state.cur).forEach((b, i) => { b.num = i + 1; }); pushHist(); renderSheet(); toast('번호를 1번부터 다시 매겼어요', 'ok'); },
    color: () => {
      const p = state.cur, b = p.boxes.find((x) => x.id === state.selBox);
      const nx = cycle(L.COLORS, b ? b.color : state.color);
      state.color = nx;
      if (b) { b.color = nx; pushHist(); renderSheet(); } else { updatePanel(); toast('다음에 그리는 칸부터 이 색을 써요'); }
    },
    boxNumber: () => { const i = $(`.note[data-id="${state.selBox}"] .numin`, sheet); if (i) { i.focus(); i.select(); } else toast('번호를 고칠 칸을 먼저 선택하세요', 'warn'); },
    nextBox: () => stepBox(1),
    prevBox: () => stepBox(-1),
    pageTitle: () => { const t = $('.sh-title', sheet); if (t) { t.focus(); t.select(); } },
    noteNarrower: () => adjustNoteSize(-1),
    noteWider: () => adjustNoteSize(1),
    layoutBelow: () => setLayout('below'),
    layoutLeft: () => setLayout('left'),
    layoutRight: () => setLayout('right'),
    /* 제목 · 글씨 · 배경 */
    toggleTitleReuse: () => toggle('reuseTitle', 'mm.reuseTitle', '이전 제목 이어쓰기'),
    toggleTitleNum: () => toggle('autoNum', 'mm.autoNum', '제목 뒤 (번호) 자동 올리기'),
    titleSmaller: () => bump('titleSize', -2, L.TITLE_MIN, L.TITLE_MAX, '제목 글씨'),
    titleBigger: () => bump('titleSize', 2, L.TITLE_MIN, L.TITLE_MAX, '제목 글씨'),
    noteSmaller: () => bump('noteMax', -1, L.NOTE_MIN, L.NOTE_MAX, '설명 글씨 최대'),
    noteBigger: () => bump('noteMax', 1, L.NOTE_MIN, L.NOTE_MAX, '설명 글씨 최대'),
    thumbSmaller: () => stepThumb(-1),
    thumbBigger: () => stepThumb(1),
    styleOpen: () => toggleStyle(),
    styleClose: () => toggleStyle(false),
    styleBg: (combo) => { const p = BG_PRESETS[parseInt(String(combo).slice(-1), 10) - 1]; if (p) setBg(p[1]); },
    styleBgCustom: () => { const c = $('#bgCustom'); c.value = st().bgColor.toLowerCase(); c.click(); },
    styleBgImage: () => $('#fileBg').click(),
    styleBgImageClear: () => { if (st().bgImage) { setImageSetting('bgImage', ''); toast('배경 그림을 지웠어요'); } },
    styleWmText: () => { const t = $('#wmText'); t.focus(); t.select(); },
    styleLogo: () => $('#fileLogo').click(),
    styleLogoClear: () => { if (st().wmImage) { setImageSetting('wmImage', ''); toast('로고를 지웠어요'); } },
    stylePos: () => { state.project.settings.wmPos = cycle(WM_POS.map((p) => p[0]), st().wmPos); settingsChanged(); },
    styleSize: () => { state.project.settings.wmSize = st().wmSize % 3 + 1; settingsChanged(); },
    styleOpacity: () => { state.project.settings.wmOpacity = cycle(WM_OPS, st().wmOpacity); settingsChanged(); },
    /* 내보내기 · 파일 */
    openDataDir: () => api.dataOpen(),
    changeDataDir: async () => {
      if (!guardBrowse()) return;
      const r = await api.dataChoose();
      if (!r) return;
      if (r.error) { toast(r.error, 'err'); return; }
      showDataDir(r.dir);
      await api.autosaveWrite(projectJson());
      toast(`저장 폴더를 바꿨어요: ${r.dir}` + (r.copied ? ' (지금 작업을 새 폴더로 복사했어요)' : '')
        + (r.insideInstall ? ' ⚠ 설치 폴더 안이라 프로그램을 지울 때 작업 파일도 같이 지워질 수 있어요' : ''), r.insideInstall ? 'warn' : 'ok', { label: '폴더 열기', fn: () => api.dataOpen() });
    },
    exportPdf: () => guardBrowse() && doExport('pdf', 'PDF'),
    exportPptx: () => guardBrowse() && doExport('pptx', 'PPT'),
    exportHwpx: () => guardBrowse() && doExport('hwpx', '한글(HWPX)'),
    save: async () => {
      if (!guardBrowse()) return;
      const f = await api.saveProject(projectJson(), state.project.name);
      if (f) toast('작업을 저장했어요: ' + f, 'ok', { label: '폴더 열기', fn: () => api.reveal(f) });
    },
    open: async () => {
      if (!guardBrowse()) return;
      if (state.project.pages.length && !confirm('지금 작업 대신 파일을 불러올까요? (저장하지 않은 내용은 사라져요)')) return;
      try {
        const json = await api.openProject();
        if (json) { busy(true, '불러오는 중…'); await loadProject(json); busy(false); autosave(); toast('작업을 불러왔어요', 'ok'); }
      } catch (e) { busy(false); toast('불러오지 못했어요: ' + (e.message || e), 'err'); }
    },
    newProject: () => {
      if (!guardBrowse()) return;
      if (state.project.pages.length && !confirm('새 매뉴얼을 시작할까요? (저장하지 않은 내용은 사라져요)')) return;
      state.project = { name: '새 매뉴얼', pages: [], settings: sanitizeSettings(state.project.settings) };   // 글씨 크기·배경·워터마크는 그대로 이어간다
      state.sel = -1; state.lastTitle = '';
      $('#manualTitle').value = state.project.name;
      renderStrip(); updatePanel(); autosave();
    },
    manualTitle: () => { const t = $('#manualTitle'); t.focus(); t.select(); },
    help: () => toggleHelp(),
  };
  function setLayout(v) {
    state.defaultLayout = v; store.set('mm.layout', v);     // 다음 페이지부터 자동으로 이 위치
    if (state.cur.layout === v) { updatePanel(); return; }
    state.cur.layout = v; pushHist(); renderSheet();
    toast('설명칸 위치를 기억했어요. 다음 페이지도 이 위치로 시작해요');
  }

  /* ── 제목 이어쓰기 · 글씨 크기 ── */
  /** 새로 캡처한 페이지의 제목: 이전 제목 이어쓰기가 켜져 있으면 직전 제목 (+ 번호 자동 증가) */
  function nextTitle() {
    const t = state.lastTitle || '';
    if (!state.reuseTitle || !t) return '';
    if (!state.autoNum) return t;
    const m = t.match(/^(.*?)\s*\((\d+)\)\s*$/);
    return m ? `${m[1]} (${+m[2] + 1})` : `${t} (2)`;
  }
  function applyTitleToCurrent() {            // 편집 중인 새 페이지의 제목이 비어 있으면 바로 채워 준다
    const c = state.cur;
    if (state.mode === 'edit' && c && state.curIndex < 0 && !c.title) {
      c.title = nextTitle();
      const t = $('.sh-title', sheet); if (t) t.value = c.title;
    }
  }
  function toggle(key, storeKey, label) {
    state[key] = !state[key];
    store.set(storeKey, state[key] ? '1' : '0');
    applyTitleToCurrent(); updatePanel();
    toast(`${label}: ${state[key] ? '켜짐' : '꺼짐'}`, state[key] ? 'ok' : '');
  }
  function bump(field, delta, lo, hi, label) {
    const s = state.project.settings, v = clamp(s[field] + delta, lo, hi);
    if (v === s[field]) { toast(`${label}는 더 ${delta < 0 ? '줄일' : '키울'} 수 없어요 (${v})`, 'warn'); return; }
    s[field] = v;
    store.set('mm.settings', JSON.stringify(s));
    if (state.mode === 'edit') applyLayout(); else updatePanel();
    autosave();
    toast(`${label} ${v}`);
  }

  function run(id, combo) {
    const fn = actions[id];
    if (!fn) return;
    try { const r = fn(combo); if (r && r.catch) r.catch((e) => toast(String(e.message || e), 'err')); } catch (e) { toast(String(e.message || e), 'err'); }
  }

  /* 버튼 클릭 — 포커스를 빼앗지 않도록 mousedown 은 막는다 */
  $('#panel').addEventListener('mousedown', (e) => { if (e.target.closest('.btn')) e.preventDefault(); });
  $('#toolbar').addEventListener('mousedown', (e) => { if (e.target.closest('.tbtn')) e.preventDefault(); });
  $('#strip').addEventListener('mousedown', (e) => { if (e.target.closest('.tbtn')) e.preventDefault(); });
  $('#tabbar').addEventListener('mousedown', (e) => { if (e.target.closest('.tbtn')) e.preventDefault(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b && !b.classList.contains('off')) run(b.dataset.act);
  });

  /* 키보드 */
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const inField = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (helpOpen() && (e.key === 'Escape' || e.key === 'F1')) { toggleHelp(false); e.preventDefault(); return; }
    const ev = { key: e.key, code: e.code, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey };
    const id = SC.find(ev, state.dialog || state.mode, inField);
    if (!id) return;
    if ((id === 'cancel' || id === 'styleClose') && inField) { t.blur(); e.preventDefault(); return; }   // 입력칸에서는 Esc 로 먼저 빠져나온다
    e.preventDefault();
    if (e.repeat && !['undo', 'redo', 'nextBox', 'prevBox', 'nextPage', 'prevPage', 'tabNext', 'tabPrev'].includes(id)) return;
    run(id, SC.combo(ev));
  }, true);
  api.onShortcut((id, combo) => run(id, combo));

  $('#manualTitle').addEventListener('input', (e) => {
    state.project.name = e.target.value || '새 매뉴얼';
    autosave();
    const f = $('.sh-foot span', sheet); if (f) f.textContent = state.project.name;
  });
  $('#manualTitle').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); });

  /* ───────────────────────── 시작 ───────────────────────── */
  buildHelp();
  buildSwatches();
  labelKeys();
  applyThumbSize();
  restoreTabs();
  applyZoom();
  updatePanel();
  renderStrip();
  api.setMode('browse');
  refreshDataDir().catch(() => {});
  (async () => {
    try {
      const j = await api.autosaveRead();
      if (j) {
        const d = JSON.parse(j);
        if (d.pages && d.pages.length) { await loadProject(j); toast(`이전 작업 ${d.pages.length}장을 불러왔어요 (새로 시작: Ctrl+N)`); }
      }
    } catch (e) { /* 자동 저장본이 깨졌으면 무시 */ }
  })();

  // 테스트/디버그용
  window.__mm = { state, run, actions, buildExportModel, setImageSetting, settingsChanged, layoutOf };
})();
