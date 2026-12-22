(() => {
  'use strict';
  const L = window.Layout, SC = window.SC, api = window.api;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const uid = () => (Math.random().toString(36) + '00000000').slice(2, 10);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const cycle = (arr, cur) => arr[(arr.indexOf(cur) + 1) % arr.length];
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
  /** 이름 바꾸기용 인라인 입력칸 (탭 · 즐겨찾기 공용). 끝나면 onDone(새 이름) — 취소하면 onDone(null) */
  function inlineEdit(target, value, placeholder, onDone) {
    const inp = el('input', '', { value, placeholder, spellcheck: false });
    target.replaceWith(inp); inp.focus(); inp.select();
    let finished = false;
    const fin = (ok) => { if (finished) return; finished = true; onDone(ok ? inp.value.trim() : null); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); });
    inp.addEventListener('blur', () => fin(true));
    inp.addEventListener('click', (e) => e.stopPropagation());
  }

  /* ───────────────────────── 설정(글씨 · 배경 · 워터마크) ───────────────────────── */
  const BG_PRESETS = [['흰색', '#FFFFFF'], ['아이보리', '#FBF7EC'], ['연회색', '#EEF0F3'], ['연파랑', '#E6F0FF'], ['진회색', '#1F2937'], ['검정', '#000000']];
  const WM_POS = [['br', '오른쪽 아래'], ['tr', '오른쪽 위'], ['bl', '왼쪽 아래'], ['tl', '왼쪽 위'], ['c', '가운데']];

  function sanitizeText(t, bold) {
    const d = L.defaultTextStyle(bold); t = t || {};
    return {
      font: L.FONTS.some((f) => f.id === t.font) ? t.font : d.font,
      bold: t.bold === undefined ? d.bold : !!t.bold, italic: !!t.italic, underline: !!t.underline, strike: !!t.strike,
      color: L.TEXT_COLORS.includes(t.color) ? t.color : (/^#[0-9a-f]{6}$/i.test(t.color) ? t.color.toUpperCase() : ''),
    };
  }
  const imgOk = (v) => (typeof v === 'string' && /^data:image\//.test(v) && v.length < 8e6 ? v : '');
  const numIn = (v, lo, hi, d) => (v !== '' && v != null && Number.isFinite(+v) ? clamp(+v, lo, hi) : d);
  /** 로고: src(원본 그림) · x,y(위치) · w(가로 너비, 세로는 원본 비율) · op(진하기 %). 예전 설정(wmImage)도 이어받는다 */
  function sanitizeWmLogo(s) {
    const o = s.wmLogo || {};
    return { src: imgOk(o.src || (!s.wmLogo ? s.wmImage : '')), x: Math.round(numIn(o.x, -500, 1800, 1040)), y: Math.round(numIn(o.y, -300, 1000, 14)), w: Math.round(numIn(o.w, 8, 2000, 200)), op: Math.round(numIn(o.op, 0, 100, 100)) };
  }
  /** 글씨: text · x,y · size(px) · op(진하기 %) · color('' = 배경에 맞춰 자동) */
  function sanitizeWmTxt(s) {
    const o = s.wmTxt || {}, legacy = !s.wmTxt && typeof s.wmText === 'string' ? s.wmText : '';
    return {
      text: String(o.text != null ? o.text : legacy).slice(0, 60),
      x: Math.round(numIn(o.x, -500, 1800, 880)), y: Math.round(numIn(o.y, -300, 1000, 18)),
      size: Math.round(numIn(o.size, 8, 300, 28)), op: Math.round(numIn(o.op, 0, 100, 60)),
      color: L.TEXT_COLORS.includes(o.color) ? o.color : (/^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toUpperCase() : ''),
    };
  }
  function sanitizeSettings(s) {
    s = s || {};
    const n = (v, lo, hi, d) => (Number.isFinite(+v) && v !== '' && v != null ? clamp(Math.round(+v), lo, hi) : d);
    return {
      titleSize: n(s.titleSize, L.TITLE_MIN, L.TITLE_MAX, L.TITLE_DEFAULT),
      noteMax: n(s.noteMax, L.NOTE_MIN, L.NOTE_MAX, L.NOTE_DEFAULT),
      titleStyle: sanitizeText(s.titleStyle, true),
      noteStyle: sanitizeText(s.noteStyle, false),
      bgColor: /^#[0-9a-f]{6}$/i.test(s.bgColor) ? s.bgColor.toUpperCase() : '#FFFFFF',
      bgImage: imgOk(s.bgImage),
      wmLogo: sanitizeWmLogo(s),
      wmTxt: sanitizeWmTxt(s),
    };
  }
  function loadSettingsPref() { try { return sanitizeSettings(JSON.parse(store.get('mm.settings') || '{}')); } catch (e) { return sanitizeSettings(); } }

  const state = {
    mode: 'browse',
    dialog: null,                                                   // 'style' (배경·워터마크) | 'quit' (종료 확인) | null
    project: { name: '새 매뉴얼', pages: [], settings: loadSettingsPref() },
    dirty: false,                                                   // 마지막 저장(Ctrl+S) 이후 바뀐 게 있는지
    defaultLayout: store.get('mm.layout') || 'below',               // 마지막에 고른 설명칸 위치 → 새 페이지에도 자동 적용
    sheet: store.get('mm.sheet') === 'a4x2' ? 'a4x2' : 'wide',          // 내보내기 종이: 'wide'(가로 한 장씩) | 'a4x2'(A4 세로 2장씩)
    reuseTitle: store.get('mm.reuseTitle') === '1',                  // 이전 페이지 제목 이어쓰기
    autoNum: store.get('mm.autoNum') === '1',                        // 제목 뒤 (번호) 자동 올리기
    lastTitle: '',
    fmtTarget: 'note',                                              // 글씨 모양 막대가 바꾸는 대상: 'title' | 'note'
    tabs: [], tab: 0, favs: [], wmSel: 'logo', wmPosI: { logo: 0, text: 0 }, tool: 'box', ready: false, lastField: null,
    thumbW: 150,                                                    // 왼쪽 페이지 카드 너비
    sel: -1,            // 선택된 완성 페이지
    cur: null,          // 편집 중인 페이지(작업 사본)
    curIndex: -1,       // -1 이면 새로 캡처한 페이지
    selBox: null,
    hist: { stack: [], idx: 0 },
    color: L.COLORS[0],
    lo: null,
    k: 1,
  };
  const st = () => state.project.settings;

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

  /* ───────────────────────── 캡처 이미지: 파일 + Blob (문자열로 들고 있지 않아 가볍다) ───────────────────────── */
  // 페이지의 이미지는 저장 폴더의 작업이미지/<id>.png 에 한 번만 저장된다. 메모리에는 Blob 만 두고,
  // 필요할 때(수정·내보내기)에만 파일에서 읽어 온다.
  async function ensureImage(page) {
    if (page.img) return;
    const bytes = await api.imageRead(page.id);
    if (!bytes) throw new Error('캡처 이미지 파일을 찾을 수 없어요 (작업이미지 폴더를 확인해 주세요)');
    setPageBlob(page, new Blob([bytes], { type: 'image/png' }));
  }
  function setPageBlob(page, blob) { page.blob = blob; page.img = URL.createObjectURL(blob); }
  function releasePage(page) { if (page && page.img) { URL.revokeObjectURL(page.img); page.img = null; page.blob = null; } }
  function dataUrlToBlob(u) {
    const comma = u.indexOf(','), bin = atob(u.slice(comma + 1)), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: u.slice(5, u.indexOf(';')) });
  }
  const blobToDataUrl = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
  const liveIds = () => [...state.project.pages.map((p) => p.id), ...(state.cur ? [state.cur.id] : [])];
  const gcImages = () => api.imageGc(liveIds()).catch(() => {});

  // 화면에 풀린(디코딩된) 그림은 크기가 커서 최근 3장만 들고 있는다
  const imgCache = new Map();
  function loadImg(page) {
    const key = page.img;
    if (imgCache.has(key)) { const v = imgCache.get(key); imgCache.delete(key); imgCache.set(key, v); return v; }
    const p = loadDataImg(key);
    imgCache.set(key, p);
    while (imgCache.size > 3) imgCache.delete(imgCache.keys().next().value);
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

  /* ───────────────────────── 웹페이지 탭 (webview 한 탭에 하나, 쓰기 전까지는 만들지 않음) ───────────────────────── */
  const webwrap = $('#webwrap'), urlInput = $('#url');
  const START = new URL('start.html', location.href).href;
  const curTab = () => state.tabs[state.tab];
  const curWeb = () => (curTab() ? curTab().el : null);
  const focusWeb = () => setTimeout(() => {      // 그 사이에 창이나 메뉴가 열렸으면 커서를 빼앗지 않는다
    if (state.mode !== 'browse' || state.dialog || menuOpen() || helpOpen()) return;
    try { curWeb().focus(); } catch (e) { /* 아직 준비 전 */ }
  }, 30);
  const isWebUrl = (u) => /^(https?|file):/i.test(u) && u !== START;

  function normalizeUrl(v) {
    v = v.trim();
    if (!v) return null;
    if (/^(https?|file):\/\//i.test(v)) return v;
    if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(v)) return 'http://' + v;
    if (!/\s/.test(v) && /\.[^\s.]{2,}/.test(v)) return 'https://' + v;
    return 'https://www.google.com/search?q=' + encodeURIComponent(v);
  }
  const onNav = (url) => { if (url) urlInput.value = url === START ? '' : url; renderFavStar(); };
  function go(url) {
    const t = curTab(); if (!t) return;
    t.url = url;
    try { t.el.loadURL(url).catch(() => {}); } catch (e) { t.el.setAttribute('src', url); }   // 아직 준비 전이면 src 로
  }
  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const u = normalizeUrl(urlInput.value); if (u) { go(u); focusWeb(); } }
  });

  /* 웹페이지 배율: 줄이면 한 화면에 더 많이 보이고 캡처에도 그대로 담긴다 */
  const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5];
  const savedZoom = parseFloat(store.get('mm.zoom'));
  state.zoom = ZOOMS.includes(savedZoom) ? savedZoom : 1;
  function applyZoom(tab) {
    (tab ? [tab] : state.tabs).forEach((t) => { try { if (t.el) t.el.setZoomFactor(state.zoom); } catch (e) { /* 준비 전이면 dom-ready 때 다시 */ } });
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
    on('page-title-updated', (e) => { t.title = e.title; renderTabs(); saveTabs(); });
    on('did-fail-load', (e) => { if (e.isMainFrame && e.errorCode !== -3 && t === curTab()) toast(`페이지를 열 수 없어요 (${e.errorDescription})`, 'warn'); });
  }
  /** 탭의 실제 웹페이지(webview)는 처음 보여 줄 때 만든다 → 저장돼 있던 탭을 한꺼번에 띄우지 않아 시작이 빠르고 메모리를 아낀다 */
  function mountTab(t) {
    if (t.el) return;
    t.el = el('webview', 'tabview');
    t.el.setAttribute('partition', 'persist:manual');
    t.el.setAttribute('src', t.url || START);
    bindTab(t);
    webwrap.appendChild(t.el);
  }
  function newTab(url, name, activate = true, title = '') {
    const t = { el: null, url: url || START, title, name: name || '' };
    state.tabs.push(t);
    if (activate) switchTab(state.tabs.length - 1); else renderTabs();
    return t;
  }
  function switchTab(i) {
    if (!state.tabs.length) return;
    state.tab = clamp(i, 0, state.tabs.length - 1);
    mountTab(curTab());
    state.tabs.forEach((t, j) => { if (t.el) t.el.classList.toggle('active', j === state.tab); });
    onNav(curTab().url);
    renderTabs(); saveTabs(); focusWeb();
  }
  function closeTab(i = state.tab) {
    const t = state.tabs[i]; if (!t) return;
    if (t.el) t.el.remove();
    state.tabs.splice(i, 1);
    if (!state.tabs.length) newTab(START); else switchTab(i >= state.tab ? Math.min(state.tab, state.tabs.length - 1) : state.tab - 1);
  }
  const tabLabel = (t) => t.name || t.title || (t.url === START ? '시작 화면' : '새 탭');

  function renderTabs() {
    const box = $('#tabs');
    box.innerHTML = '';
    state.tabs.forEach((t, i) => {
      const d = el('div', 'tab' + (i === state.tab ? ' active' : ''));
      d.dataset.i = i; d.title = `${tabLabel(t)}\n${t.url === START ? '' : t.url}\n(Ctrl+${i + 1} 로 이동 · 더블클릭: 이름 바꾸기)`;
      const x = el('span', 'x', { innerHTML: ICX, title: '탭 닫기 (Ctrl+W)' });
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
    inlineEdit($('.ttl', d), t.name || t.title || '', '탭 이름 (예: 은행)', (v) => { if (v !== null) t.name = v; renderTabs(); saveTabs(); focusWeb(); });
  }
  function saveTabs() {
    store.set('mm.tabs', JSON.stringify(state.tabs.map((t) => ({ url: isWebUrl(t.url) ? t.url : '', name: t.name, title: t.title }))));
    store.set('mm.tab', String(state.tab));
    autosave(true);
  }
  function restoreTabs() {
    let saved = [];
    try { saved = JSON.parse(store.get('mm.tabs') || '[]'); } catch (e) { /* 무시 */ }
    if (!Array.isArray(saved) || !saved.length) saved = [{ url: '', name: '' }];
    saved.slice(0, 12).forEach((s) => newTab(s.url || START, s.name, false, s.title || ''));
    switchTab(parseInt(store.get('mm.tab'), 10) || 0);
  }

  /* ───────────────────────── 즐겨찾기 ───────────────────────── */
  const sameUrl = (a, b) => a.replace(/#.*$/, '').replace(/\/$/, '') === b.replace(/#.*$/, '').replace(/\/$/, '');
  try { state.favs = JSON.parse(store.get('mm.favs') || '[]').filter((f) => f && isWebUrl(f.url)).map((f) => ({ name: String(f.name || '').slice(0, 30), url: f.url })).slice(0, 30); } catch (e) { state.favs = []; }
  const saveFavs = () => { store.set('mm.favs', JSON.stringify(state.favs)); autosave(true); };
  const favIndex = (url) => state.favs.findIndex((f) => sameUrl(f.url, url));

  const ICX = '<svg class="ico"><use href="#i-x"/></svg>';      // ✕ 아이콘
  function renderFavStar() {
    const t = curTab(), on = !!t && isWebUrl(t.url) && favIndex(t.url) >= 0, b = $('#favStar');
    b.classList.toggle('on', on);
  }
  function renderFavs() {
    const bar = $('#favbar'), box = $('#favs');
    bar.hidden = !state.favs.length;
    box.innerHTML = '';
    state.favs.forEach((f, i) => {
      const d = el('div', 'fav', { title: `${f.name}\n${f.url}\n클릭: 이 탭에서 열기 · Ctrl+클릭: 새 탭 · 더블클릭: 이름 바꾸기 · Alt+${i + 1}` });
      const x = el('span', 'x', { innerHTML: ICX, title: '즐겨찾기에서 빼기' });
      x.addEventListener('click', (e) => { e.stopPropagation(); state.favs.splice(i, 1); saveFavs(); renderFavs(); });
      d.append(el('span', 'no', { textContent: i + 1 }), el('span', 'ttl', { textContent: f.name }), x);
      d.addEventListener('click', (e) => (e.ctrlKey ? newTab(f.url) : go(f.url)));
      d.addEventListener('auxclick', (e) => { if (e.button === 1) newTab(f.url); });
      d.addEventListener('dblclick', () => inlineEdit($('.ttl', d), f.name, '즐겨찾기 이름', (v) => { if (v) { f.name = v.slice(0, 30); saveFavs(); } renderFavs(); }));
      box.appendChild(d);
    });
    renderFavStar();
  }
  function toggleFav() {
    const t = curTab();
    if (!t || !isWebUrl(t.url)) { toast('시작 화면은 즐겨찾기에 넣을 수 없어요. 웹페이지를 먼저 열어 주세요', 'warn'); return; }
    const i = favIndex(t.url);
    if (i >= 0) { const [f] = state.favs.splice(i, 1); toast(`즐겨찾기에서 뺐어요: ${f.name}`); }
    else {
      if (state.favs.length >= 30) { toast('즐겨찾기는 30개까지 넣을 수 있어요', 'warn'); return; }
      let host = ''; try { host = new URL(t.url).hostname; } catch (e) { /* 무시 */ }
      const name = (tabLabel(t) !== '새 탭' ? tabLabel(t) : host).slice(0, 20);
      state.favs.push({ name, url: t.url });
      toast(`즐겨찾기에 넣었어요: ${name}  (Alt+${state.favs.length} 로 바로 이동)`, 'ok');
    }
    saveFavs(); renderFavs();
  }

  /* ───────────────────────── 글씨 모양 ───────────────────────── */
  const textStyleKey = (target) => (target === 'title' ? 'titleStyle' : 'noteStyle');
  /* 칸 하나만 따로 꾸미는 글씨 모양(ts): 설명칸 · 참고 칸 · 글상자마다 글꼴 · 굵기 · 기울임 · 밑줄 · 취소선 · 색 · 크기(fs)를 따로 가진다.
     ts 에는 바꾼 값만 들어 있고, 나머지는 설명 전체 모양(글상자는 기본 굵게·검정)을 따른다 */
  function cleanTs(t) {
    if (!t || typeof t !== 'object') return null;
    const o = {};
    if (L.FONTS.some((f) => f.id === t.font)) o.font = t.font;
    ['bold', 'italic', 'underline', 'strike'].forEach((k) => { if (typeof t[k] === 'boolean') o[k] = t[k]; });
    if (typeof t.color === 'string' && /^#[0-9a-f]{6}$/i.test(t.color)) o.color = t.color.toUpperCase();
    return Object.keys(o).length ? o : null;
  }
  const noteEff = (o) => { const n = st().noteStyle; return { ...n, color: n.color || '#111827', ...cleanTs(o && o.ts) }; };
  const labelEff = (o) => ({ font: st().noteStyle.font, bold: true, italic: false, underline: false, strike: false, color: '#111827', ...cleanTs(o && o.ts) });
  /** 글씨 모양을 입력칸에 입히기 (eff 가 없으면 설명 전체 모양(CSS 변수)을 따르도록 비운다) */
  function applyTs(ta, eff) {
    const key = eff ? JSON.stringify(eff) : '';
    if (ta._ts === key) return;               // 그대로면 건드리지 않는다 (글자를 칠 때마다 불리는 길)
    ta._ts = key;
    const s = ta.style;
    if (!eff) { s.fontFamily = s.fontWeight = s.fontStyle = s.textDecoration = s.color = ''; return; }
    s.fontFamily = L.fontOf(eff.font).css; s.fontWeight = eff.bold ? 700 : 400; s.fontStyle = eff.italic ? 'italic' : 'normal'; s.textDecoration = deco(eff); s.color = eff.color;
  }
  const deco = (s) => [s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
  /** 제목/설명 글씨 모양을 시트(CSS 변수)에 반영 */
  function applyTextVars() {
    const t = st().titleStyle, n = st().noteStyle, bgc = L.textColors(st().bgColor);
    const set = (k, v) => sheet.style.setProperty(k, v);
    set('--t-font', L.fontOf(t.font).css); set('--t-weight', t.bold ? 800 : 400); set('--t-style', t.italic ? 'italic' : 'normal'); set('--t-deco', deco(t));
    set('--title-c', t.color || bgc.title); set('--foot-c', bgc.foot);
    set('--n-font', L.fontOf(n.font).css); set('--n-weight', n.bold ? 700 : 400); set('--n-style', n.italic ? 'italic' : 'normal'); set('--n-deco', deco(n)); set('--n-color', n.color || '#111827');
  }
  function buildFontSelect() {
    const sel = $('#fmtFontSel');
    L.FONTS.forEach((f) => { const o = el('option', '', { value: f.id, textContent: f.label }); o.style.fontFamily = f.css; sel.appendChild(o); });
    sel.addEventListener('change', () => fmtSet({ font: sel.value }));
  }
  /** 글씨 모양 막대가 지금 바꾸는 것: 제목 전체 / 설명 전체 / 선택한 칸 하나 */
  const FMT_ACT = { title: 'fmtTitle', note: 'fmtNote', item: 'fmtItem' };
  const FMT_WHO = { box: '설명칸', memo: '참고 칸', label: '글상자' };
  function fmtItem() {
    const si = state.cur && selItem();
    return si && FMT_WHO[si.kind] ? si : null;
  }
  function fmtCur() {
    if (state.fmtTarget === 'item') {
      const si = fmtItem();
      if (si) {
        const o = si.o;
        if (si.kind === 'label') return { si, style: labelEff(o), size: Math.round(o.fs * state.lo.img.scale), who: FMT_WHO.label };
        const ln = state.lo.notes.find((n) => n.id === o.id);
        return { si, style: noteEff(o), size: ln ? ln.fs : st().noteMax, who: (si.kind === 'box' ? o.num + '번 ' : '') + FMT_WHO[si.kind] };
      }
    }
    const t = state.fmtTarget === 'title' ? 'title' : 'note';
    return { style: st()[textStyleKey(t)], size: t === 'title' ? st().titleSize : st().noteMax, who: t === 'title' ? '제목 전체' : '설명 전체' };
  }
  function updateFmtBar() {
    if (state.fmtTarget === 'item' && !fmtItem()) state.fmtTarget = 'note';
    const c = fmtCur(), s = c.style;
    $$('[data-act="fmtTitle"], [data-act="fmtNote"], [data-act="fmtItem"]').forEach((b) => b.classList.toggle('on', b.dataset.act === FMT_ACT[state.fmtTarget]));
    $('#fmtWho').textContent = c.who; $('#fmtWho').hidden = !c.si;
    $('#fmtFontSel').value = s.font;
    $('#fmtSize').textContent = c.size;
    [['fmtBold', 'bold'], ['fmtItalic', 'italic'], ['fmtUnderline', 'underline'], ['fmtStrike', 'strike']].forEach(([a, k]) => $(`[data-act="${a}"]`).classList.toggle('on', !!s[k]));
    $('#fmtColorSw').style.background = s.color || '';
  }
  /** 선택한 칸 하나의 글씨 모양/크기를 바꾼다 (patch: ts 값들, size: 화면 기준 글씨 크기) */
  function fmtItemSet(si, patch, size) {
    const o = si.o;
    if (patch) o.ts = { ...(o.ts || {}), ...patch };
    if (size != null) {
      if (si.kind === 'label') o.fs = clamp(size, 8, 90) / state.lo.img.scale;
      else o.fs = clamp(size, L.FS_OVERRIDE_MIN, L.FS_OVERRIDE_MAX);
    }
    if (si.kind === 'label') {
      const d = $(`.label[data-id="${o.id}"]`, sheet);
      const need = labelNeedH(o, 1 / state.lo.img.scale);
      if (need > o.h) o.h = need;
      if (d) placeLabel(d, o);
    } else applyLayout();
    pushHist(); updateFmtBar();
  }
  function fmtSet(patch) {
    const c = fmtCur();
    if (c.si) { fmtItemSet(c.si, patch); return; }
    Object.assign(st()[textStyleKey(state.fmtTarget)], patch);
    settingsChanged();
  }
  function setFmtTarget(t) {
    if (t === 'item' && !fmtItem()) { toast('먼저 글상자 · 참고 칸 · 설명칸을 눌러 선택하세요', 'warn'); return; }
    if (state.fmtTarget !== t) state.fmtTarget = t;
    updateFmtBar();
  }

  /* 설명칸 높이는 실제 글꼴로 재서 정한다 (편집 화면 · PDF · PPT · HWPX 가 같은 크기) */
  const measureEl = $('#measure'), measureCache = new Map();
  function domMeasure(text, fs, w, ts) {
    const g = st().noteStyle, key = `${(ts && ts.font) || g.font}|${ts && ts.bold !== undefined ? ts.bold : g.bold}|${ts && ts.italic !== undefined ? ts.italic : g.italic}|${fs}|${Math.round(w)}|${text}`;
    let h = measureCache.get(key);
    if (h === undefined) {
      const n = noteEff({ ts });
      // PowerPoint · 한글은 줄바꿈이 브라우저와 조금 달라서, 글줄 폭을 4% 좁게 잡아 칸에 여유를 둔다
      measureEl.style.cssText = `width:${w * 0.96}px;font-size:${fs}px;font-family:${L.fontOf(n.font).css};font-weight:${n.bold ? 700 : 400};font-style:${n.italic ? 'italic' : 'normal'}`;
      measureEl.textContent = text.endsWith('\n') ? text + '\u200b' : text;
      h = measureEl.offsetHeight;
      if (measureCache.size > 1500) measureCache.clear();
      measureCache.set(key, h);
    }
    return h;
  }
  /** 페이지 크기: 가로 한 장씩은 16:9(1280×720), A4 세로 2장씩은 A4 를 가로로 눕힌 비율(1000×707) — 위아래 2장이 A4 세로 한 장을 꽉 채운다.
      편집 화면 · 카드 · 내보내기가 모두 같은 크기·같은 배치를 쓴다 (설명이 없어도 설명칸 자리 1칸을 남겨, 저장하면 그림이 갑자기 커지지 않는다) */
  const PAGE_DIMS = { wide: { W: L.W, H: L.H }, a4x2: { W: 1000, H: 707 } };
  const pg = () => PAGE_DIMS[state.sheet];
  const wmScale = () => pg().W / L.W;      // 워터마크 설정은 1280 기준 → 지금 페이지 크기로 맞춘다
  const layoutOf = (page, extra) => L.layoutPage(page, { noteMax: st().noteMax, measure: domMeasure, ...pg(), minSlots: 1, ...extra });

  /* ───────────────────────── 그림 만들기 (내보내기 · 썸네일 · 워터마크) ───────────────────────── */
  /* ── 화면 안 글상자 · 화살표 (스크린샷 위에 얹는 설명) ── */
  const SVGNS = 'http://www.w3.org/2000/svg';
  let lblCtx = null;
  const LBL_PADX = 8, LBL_PADY = 6, LBL_LH = 1.3;      // 화면 px (테두리 2 + 안쪽 여백) · 줄 간격
  const labelFont = (it, e = labelEff(it)) => `${e.italic ? 'italic ' : ''}${e.bold ? 700 : 400} ${it.fs}px ${L.fontOf(e.font).css}`;
  const labelDefaultFs = (scale) => Math.max(6, Math.round(20 / scale));       // 새 글상자 글씨 크기 (화면 20px)
  /** 글을 칸 너비에 맞춰 줄로 나눈다 (아무 데서나 줄바꿈 — 화면 입력칸과 같은 규칙이라 내보낸 그림도 똑같이 나뉜다) */
  function wrapLines(text, font, maxW) {
    lblCtx = lblCtx || document.createElement('canvas').getContext('2d');
    lblCtx.font = font;
    const lines = [];
    for (const para of String(text).split('\n')) {
      let cur = '', w = 0;
      for (const ch of para) {
        const cw = lblCtx.measureText(ch).width;
        if (w + cw > maxW && cur) { lines.push(cur); cur = ''; w = 0; }
        cur += ch; w += cw;
      }
      lines.push(cur);
    }
    return lines;
  }
  /** 글이 다 들어가려면 필요한 글상자 높이 (이미지 좌표). u = 이미지 px / 화면 px */
  const labelNeedH = (it, u) => Math.ceil(wrapLines(it.text, labelFont(it), it.w - 2 * LBL_PADX * u).length * it.fs * LBL_LH + 2 * LBL_PADY * u);
  function drawLabel(g, it, u) {
    g.save();
    g.beginPath(); g.roundRect(it.x, it.y, it.w, it.h, 6 * u); g.fillStyle = '#FFF4B8'; g.fill();
    g.lineWidth = 2 * u; g.strokeStyle = it.color; g.stroke();
    g.beginPath(); g.rect(it.x, it.y, it.w, it.h); g.clip();
    const e = labelEff(it);
    g.font = labelFont(it, e); g.fillStyle = e.color; g.strokeStyle = e.color; g.lineWidth = Math.max(1, it.fs / 14); g.textBaseline = 'middle'; g.textAlign = 'left';
    wrapLines(it.text, g.font, it.w - 2 * LBL_PADX * u).forEach((ln, i) => {
      const x = it.x + LBL_PADX * u, y = it.y + LBL_PADY * u + (i + 0.5) * it.fs * LBL_LH;
      g.fillText(ln, x, y);
      if (!ln || !(e.underline || e.strike)) return;
      const lw = g.measureText(ln).width;
      if (e.underline) { g.beginPath(); g.moveTo(x, y + it.fs * 0.45); g.lineTo(x + lw, y + it.fs * 0.45); g.stroke(); }
      if (e.strike) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + lw, y); g.stroke(); }
    });
    g.restore();
  }
  /** 화살표의 몸통 선과 머리(삼각형) 좌표. u = 이미지 px / 화면 px */
  function arrowGeom(a, u) {
    const dx = a.x2 - a.x1, dy = a.y2 - a.y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const hl = Math.min(len * 0.6, 16 * u), hw = 8 * u, bx = a.x2 - ux * hl, by = a.y2 - uy * hl;
    return { line: [a.x1, a.y1, bx, by], head: [[a.x2, a.y2], [bx - uy * hw, by + ux * hw], [bx + uy * hw, by - ux * hw]] };
  }
  function drawArrow(g, a, u) {
    const q = arrowGeom(a, u);
    g.save(); g.strokeStyle = a.color; g.fillStyle = a.color; g.lineWidth = 4 * u; g.lineCap = 'round';
    g.beginPath(); g.moveTo(q.line[0], q.line[1]); g.lineTo(q.line[2], q.line[3]); g.stroke();
    g.beginPath(); q.head.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    g.restore();
  }
  /** PPT 용: 스크린샷 위에 얹는 모양들을 슬라이드(1280×720) 좌표로 — PPT 에서 하나씩 고칠 수 있는 도형이 된다 */
  function pageShapes(page, lo) {
    const s = lo.img.scale, X = (v) => lo.img.x + v * s, Y = (v) => lo.img.y + v * s, out = [];
    out.push({ t: 'frame', x: lo.img.x, y: lo.img.y, w: lo.img.w, h: lo.img.h });
    const boxes = L.sortedBoxes(page);
    boxes.forEach((b) => out.push({ t: 'box', x: X(b.x) - 1.5, y: Y(b.y) - 1.5, w: b.w * s + 3, h: b.h * s + 3, color: b.color || L.COLORS[0] }));
    (page.items || []).forEach((it) => {
      if (it.type === 'label') {
        out.push({ t: 'label', x: X(it.x), y: Y(it.y), w: it.w * s, h: it.h * s, text: it.text, fs: it.fs * s, color: it.color, st: textOut(labelEff(it)) });
      }
      else if (it.type === 'arrow') out.push({ t: 'arrow', x1: X(it.x1), y1: Y(it.y1), x2: X(it.x2), y2: Y(it.y2), color: it.color });
    });
    boxes.forEach((b) => { const c = L.badgeCenter(b, page.imgW, page.imgH, 14 / s); out.push({ t: 'badge', x: X(c.x) - 14, y: Y(c.y) - 14, d: 28, num: b.num, color: b.color || L.COLORS[0] }); });
    return out;
  }
  /** 스크린샷 위에 네모칸과 번호표를 구워 넣은 그림. 편집 화면과 같은 모양. */
  async function renderFigure(page, lo) {
    await ensureImage(page);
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
    for (const it of page.items || []) { if (it.type === 'label') drawLabel(g, it, u); else if (it.type === 'arrow') drawArrow(g, it, u); }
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
    const fig = await renderFigure(page, layoutOf(page));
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

  const natCache = new Map();
  /** 로고 그림의 원래 가로·세로 (픽셀) */
  function naturalSize(src) {
    if (!natCache.has(src)) natCache.set(src, loadDataImg(src).then((im) => ({ w: im.naturalWidth || 200, h: im.naturalHeight || 200 })));
    return natCache.get(src);
  }
  let txtCtx = null;
  /** 글씨 워터마크가 차지하는 크기 (1280×720 기준 px) */
  function textBox(t) {
    txtCtx = txtCtx || document.createElement('canvas').getContext('2d');
    txtCtx.font = `800 ${t.size}px ${L.FONT}`;
    return { w: Math.ceil(txtCtx.measureText(t.text).width) + 2, h: Math.ceil(t.size * 1.3) };
  }
  /** 페이지에 놓일 워터마크들의 자리·크기·모양 (로고는 가로 너비만 정하면 세로는 원본 비율) */
  async function wmItems(s, f = 1) {          // f: 1280 기준 설정값 → 페이지 크기 배율
    const out = [];
    if (s.wmLogo.src) {
      const n = await naturalSize(s.wmLogo.src).catch(() => null);
      if (n) out.push({ kind: 'logo', x: s.wmLogo.x * f, y: s.wmLogo.y * f, w: s.wmLogo.w * f, h: s.wmLogo.w * f * n.h / n.w, op: s.wmLogo.op / 100, src: s.wmLogo.src });
    }
    if (s.wmTxt.text) {
      const b = textBox(s.wmTxt), dark = L.textColors(s.bgColor).dark;
      out.push({ kind: 'text', x: s.wmTxt.x * f, y: s.wmTxt.y * f, w: b.w * f, h: b.h * f, op: s.wmTxt.op / 100, text: s.wmTxt.text, size: s.wmTxt.size * f, color: s.wmTxt.color || (dark ? '#FFFFFF' : '#1F2937') });
    }
    return out;
  }
  /** PDF · HWPX 용: 진하기를 그림에 구워 넣은 PNG (로고는 원본 색 그대로). PPT 는 원본 + 투명도 값으로 넣어서 PPT 에서 고칠 수 있다 */
  async function bakeWm(it) {
    const S = Math.min(2, Math.max(0.25, 2400 / it.w)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(it.w * S)); c.height = Math.max(1, Math.ceil(it.h * S));
    const g = c.getContext('2d');
    g.globalAlpha = it.op;
    if (it.kind === 'logo') g.drawImage(await loadDataImg(it.src), 0, 0, c.width, c.height);
    else { g.font = `800 ${it.size * S}px ${L.FONT}`; g.fillStyle = it.color; g.textBaseline = 'middle'; g.fillText(it.text, 0, c.height / 2); }
    return c.toDataURL('image/png');
  }
  const wmOf = (kind) => (kind === 'logo' ? st().wmLogo : st().wmTxt);
  /** 워터마크 요소를 채운다 (k = 1280 기준 → 화면 배율) */
  function fillWm(d, it, k) {
    d.style.cssText = `left:${it.x * k}px;top:${it.y * k}px;width:${it.w * k}px;height:${it.h * k}px;opacity:${it.op}`;
    d.textContent = '';
    if (it.kind === 'logo') d.appendChild(el('img', '', { src: it.src, draggable: false }));
    else { const t = el('span', 'wmt', { textContent: it.text }); t.style.cssText = `font:800 ${it.size * k}px/${it.h * k}px ${L.FONT};color:${it.color}`; d.appendChild(t); }
  }
  /** 끌어서 워터마크 위치를 정한다. getK = 화면 px / 1280 단위, f = 스타일 배율 */
  function bindWmDrag(elm, kind, getK, f) {
    let d = null;
    elm.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || state.mode === 'view') return;
      const o = wmOf(kind); state.wmSel = kind;
      d = { x: e.clientX, y: e.clientY, ox: o.x, oy: o.y };
      elm.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation();
    });
    elm.addEventListener('pointermove', (e) => {
      if (!d) return;
      const o = wmOf(kind), k = getK();
      o.x = Math.round(d.ox + (e.clientX - d.x) / k); o.y = Math.round(d.oy + (e.clientY - d.y) / k);
      elm.style.left = o.x * f() + 'px'; elm.style.top = o.y * f() + 'px';
      syncWmInputs();
    });
    const end = () => { if (!d) return; d = null; settingsChanged(); };
    elm.addEventListener('pointerup', end); elm.addEventListener('pointercancel', end);
  }
  /** 배경 그림을 1920×1080 한 장(JPEG)으로 — 비율을 유지하며 꽉 채움 */
  async function composeBackground(s) {
    const c = document.createElement('canvas');
    c.width = 1920; c.height = 1080;
    const g = c.getContext('2d'), im = await loadDataImg(s.bgImage);
    g.fillStyle = s.bgColor; g.fillRect(0, 0, 1920, 1080);
    const k = Math.max(1920 / im.naturalWidth, 1080 / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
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
  async function readImageFile(file, maxSide, type, quality) {
    const im = await loadDataImg(await blobToDataUrl(file)).catch(() => { throw new Error('그림 파일이 아니거나 열 수 없어요'); });
    const k = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = c.getContext('2d');
    if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL(type, quality);
  }

  /* ───────────────────────── 모드 전환 ───────────────────────── */
  function setMode(m) {
    // 편집 · 보기 중에는 화면 배치가 달라지지만, 뒤에 있는 웹페이지는 크기를 그대로 두어 내용이 다시 배치되지 않게 한다
    if (m === 'browse') { webwrap.style.width = ''; webwrap.style.height = ''; }
    else if (state.mode === 'browse') { const { width, height } = webwrap.getBoundingClientRect(); webwrap.style.width = width + 'px'; webwrap.style.height = height + 'px'; }
    openMenu(null); hideTip();
    state.mode = m;
    $('#app').dataset.mode = m;
    api.setMode(m === 'view' ? 'edit' : m);        // 보기 화면에서도 웹페이지는 숨겨져 있다
    if (m !== 'edit') state.tool = 'box';
    toggleSym(false);
    renderStrip();
    updatePanel();
    if (m === 'browse') focusWeb();
  }

  /* ───────────────────────── 왼쪽 페이지 목록 (너비는 끌어서 / 단축키로) ───────────────────────── */
  const THUMB_MIN = 70, THUMB_MAX = 360, THUMB_DEFAULT = 150;
  const savedThumb = parseInt(store.get('mm.thumbW'), 10);
  state.thumbW = Number.isFinite(savedThumb) ? clamp(savedThumb, THUMB_MIN, THUMB_MAX) : THUMB_DEFAULT;
  function applyThumbSize() { $('#thumbs').style.setProperty('--thumbw', state.thumbW + 'px'); }
  function setThumbW(w, persist = true) { state.thumbW = clamp(Math.round(w), THUMB_MIN, THUMB_MAX); applyThumbSize(); if (persist) store.set('mm.thumbW', String(state.thumbW)); }
  function stepThumb(dir) {
    const next = clamp(state.thumbW + dir * 20, THUMB_MIN, THUMB_MAX);
    if (next === state.thumbW) toast(`카드를 더 ${dir < 0 ? '줄일' : '키울'} 수 없어요`, 'warn'); else setThumbW(next);
  }
  $('#strip').addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); stepThumb(e.deltaY < 0 ? 1 : -1); } }, { passive: false });
  (() => {                                   // 목록 오른쪽 가장자리를 좌우로 끌어 너비를 자유롭게
    const grip = $('#stripGrip');
    let drag = null;
    grip.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, w: state.thumbW }; grip.classList.add('drag'); document.body.classList.add('resizing'); hideTip(); grip.setPointerCapture(e.pointerId); e.preventDefault(); });
    grip.addEventListener('pointermove', (e) => { if (drag) setThumbW(drag.w + e.clientX - drag.x, false); });
    const end = () => { if (!drag) return; drag = null; grip.classList.remove('drag'); document.body.classList.remove('resizing'); store.set('mm.thumbW', String(state.thumbW)); };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
    grip.addEventListener('dblclick', () => setThumbW(THUMB_DEFAULT));
  })();

  // 카드 요소는 페이지마다 한 번만 만들고 다시 쓴다 (선택만 바뀔 때 그림을 다시 그리지 않음)
  const thumbEls = new Map();
  let dragId = null;
  const clearDrop = () => thumbEls.forEach((t) => t.classList.remove('drop-before', 'drop-after', 'dragging'));
  const pageIndex = (id) => state.project.pages.findIndex((p) => p.id === id);
  function movePageTo(fromId, toId, after) {          // 카드를 끌어서 놓은 자리로 순서 바꾸기
    const a = state.project.pages, from = pageIndex(fromId);
    if (from < 0 || fromId === toId) return;
    const [pg] = a.splice(from, 1), to = pageIndex(toId);
    a.splice(after ? to + 1 : to, 0, pg);
    state.sel = a.indexOf(pg);
    if (state.mode === 'view') state.curIndex = state.sel;
    renderStrip(); updatePanel(); autosave();
  }
  function buildThumb(id) {
    const t = el('div', 'thumb', { title: '클릭: 보기 · 더블클릭: 수정 · 끌기: 순서 바꾸기' });
    const tb = el('div', 'tbox'); tb.appendChild(el('img', '', { draggable: false }));
    const x = el('span', 'tx', { innerHTML: ICX, title: '이 페이지 삭제 (Ctrl+Delete)' });
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.mode === 'edit') { toast('지금 편집 중인 페이지를 먼저 완료(Ctrl+Enter)하거나 취소(Esc)하세요', 'warn'); return; }
      const i = pageIndex(id); if (i >= 0) deletePageAt(i);
    });
    t.append(tb, el('div', 'tno'), el('div', 'ttl'), x);
    t.addEventListener('click', () => {
      if (state.mode === 'edit') { toast('지금 편집 중인 페이지를 먼저 완료(Ctrl+Enter)하거나 취소(Esc)하세요', 'warn'); return; }
      const i = pageIndex(id); if (i >= 0) enterView(i);                       // 한 번 클릭 = 보기만
    });
    t.addEventListener('dblclick', () => {
      if (state.mode === 'edit') return;
      const i = pageIndex(id); if (i >= 0) { state.sel = i; enterEdit(state.project.pages[i], i); }   // 더블클릭 = 수정
    });
    t.addEventListener('dragstart', (e) => { dragId = id; t.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); });
    t.addEventListener('dragend', () => { dragId = null; clearDrop(); });
    t.addEventListener('dragover', (e) => {
      if (!dragId || dragId === id) return;
      e.preventDefault();
      const r = t.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      t.classList.toggle('drop-after', after); t.classList.toggle('drop-before', !after);
    });
    t.addEventListener('dragleave', () => t.classList.remove('drop-before', 'drop-after'));
    t.addEventListener('drop', (e) => {
      e.preventDefault();
      const after = t.classList.contains('drop-after'), from = dragId;
      clearDrop(); dragId = null;
      if (from) movePageTo(from, id, after);
    });
    return t;
  }
  function renderStrip() {
    const box = $('#thumbs'), pages = state.project.pages;
    const empty = $('.empty', box);
    if (!pages.length && !empty) box.appendChild(el('div', 'empty', { textContent: '캡처한 화면이 여기에 쌓여요' }));
    else if (pages.length && empty) empty.remove();
    const ids = new Set(pages.map((p) => p.id));
    thumbEls.forEach((t, id) => { if (!ids.has(id)) { t.remove(); thumbEls.delete(id); } });
    pages.forEach((p, i) => {
      let t = thumbEls.get(p.id);
      if (!t) { t = buildThumb(p.id); thumbEls.set(p.id, t); }
      const img = $('img', t);
      if (p.thumb && img.getAttribute('src') !== p.thumb) img.src = p.thumb;
      $('.tno', t).textContent = i + 1;
      const ttl = $('.ttl', t);
      ttl.textContent = p.title || '제목 없음'; ttl.classList.toggle('none', !p.title);
      t.classList.toggle('sel', i === state.sel);
      t.classList.toggle('editing', state.mode === 'edit' && i === state.curIndex);
      t.draggable = state.mode !== 'edit';
      if (box.children[i] !== t) box.insertBefore(t, box.children[i] || null);
    });
    $('#pageCount').textContent = pages.length || '';
    $('#pageTools').hidden = state.sel < 0;
    const s = $('.thumb.sel', box);
    if (s) s.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  /* ───────────────────────── 캡처 → 편집 시작 ───────────────────────── */
  const PAGE_KEYS = ['id', 'title', 'layout', 'cols', 'noteW', 'noteH', 'imgW', 'imgH', 'boxes', 'items', 'memos'];     // 저장되는 값 (그림은 따로 파일로)
  const pick = (p, keys) => { const o = {}; keys.forEach((k) => { if (p[k] !== undefined) o[k] = p[k]; }); return o; };
  /** 지금 선택한 것: { kind: 'box'|'label'|'arrow'|'memo', o } */
  function selItem() {
    const p = state.cur, id = state.selBox;
    if (!p || !id) return null;
    let o = p.boxes.find((x) => x.id === id);
    if (o) return { kind: 'box', o };
    o = (p.items || []).find((x) => x.id === id);
    if (o) return { kind: o.type, o };
    o = (p.memos || []).find((x) => x.id === id);
    return o ? { kind: 'memo', o } : null;
  }
  /** 편집용 사본: 칸만 새로 복사하고, 그림(Blob)은 같은 것을 가리킨다 (복사 없음) */
  const copyPage = (p) => ({ ...pick(p, [...PAGE_KEYS, 'img', 'blob', 'unsaved']), boxes: (p.boxes || []).map((b) => ({ ...b })), items: (p.items || []).map((i) => ({ ...i })), memos: (p.memos || []).map((m) => ({ ...m })) });

  async function capture() {
    if (state.mode !== 'browse') return;
    const id = uid();
    let r;
    try {
      r = await api.capture(curWeb().getWebContentsId(), id);
    } catch (e) {
      toast('캡처하지 못했어요: ' + (e.message || e), 'err'); return;
    }
    flash();
    startPageFromImage(id, r);
  }
  /** 캡처 · 불러오기 · 붙여넣기 결과(r = { png, width, height, saved … })로 새 페이지를 만든다 (저장 폴더에 못 썼으면 알려 준다) */
  function pageFromImage(id, r) {
    const page = { id, title: nextTitle(), layout: state.defaultLayout, imgW: r.width, imgH: r.height, boxes: [], items: [], memos: [] };
    setPageBlob(page, new Blob([r.png], { type: 'image/png' }));
    if (!r.saved) {            // 이미지 파일을 저장하지 못했어도 계속한다 — 나중에 다시 저장해 보고, 안 되면 Ctrl+S 파일에 그림까지 담긴다
      page.unsaved = true;
      toast(`그림은 가져왔지만 저장 폴더에 쓰지 못했어요 (${r.saveError}). 저장 폴더를 바꿔 보세요 (Ctrl+Shift+D). 그동안은 Ctrl+S 로 저장하면 그림까지 파일에 담겨요`, 'warn');
    } else if (r.fallback) {
      toast(`저장 폴더에 이미지를 쓰지 못해 프로그램 폴더에 대신 저장했어요 (${r.primaryError}). 저장 폴더를 확인해 주세요 (Ctrl+Shift+D)`, 'warn');
    }
    return page;
  }
  /** 새 페이지를 만들어 바로 편집을 시작한다 */
  function startPageFromImage(id, r) {
    enterEdit(pageFromImage(id, r), -1);
    if (r.saved && !r.fallback) toast('캡처 완료! 화면을 드래그해서 네모칸을 그리세요 (번호는 자동으로 붙어요)', 'ok');   // 경고가 있으면 위의 경고 알림을 남긴다
  }
  const isPng = (u8) => u8.length > 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47;
  /** 그림 한 장(파일 · 클립보드 · 끌어놓기)을 PNG 로 저장하고 { png, width, height, saved … } 로 돌려준다 (PNG 는 원본 그대로, 나머지는 PNG 로 바꿔서) */
  async function imageToResult(id, blob) {
    const bmp = await createImageBitmap(blob);
    try {
      const raw = new Uint8Array(await blob.arrayBuffer());
      let png = raw;
      if (!isPng(raw)) {
        const c = document.createElement('canvas');
        c.width = bmp.width; c.height = bmp.height;
        c.getContext('2d').drawImage(bmp, 0, 0);
        png = new Uint8Array(await (await new Promise((res) => c.toBlob(res, 'image/png'))).arrayBuffer());
        c.width = c.height = 0;
      }
      const w = await api.imageWrite(id, png);
      return { png, width: bmp.width, height: bmp.height, saved: w.ok, fallback: w.fallback, primaryError: w.primaryError, saveError: w.error };
    } finally { bmp.close(); }
  }
  /** 그림들(Blob 이거나 Blob 을 돌려주는 함수)을 페이지로: 한 장이면 바로 편집, 여러 장이면 한 장씩 읽어 바로 쌓는다 (편집은 카드를 두 번 눌러서) */
  async function addImages(sources) {
    if (state.mode !== 'browse' || !sources.length) return;
    const load = async (src, i) => {
      const id = uid();
      try { return { id, r: await imageToResult(id, typeof src === 'function' ? await src() : src) }; }
      catch (e) { toast(`${i + 1}번째 그림을 읽지 못했어요 (그림 파일이 아니거나 깨졌어요)`, 'warn'); return null; }
    };
    busy(true, '그림을 불러오는 중…');
    try {
      if (sources.length === 1) {
        const one = await load(sources[0], 0);
        busy(false);
        if (one) startPageFromImage(one.id, one.r);
        return;
      }
      let made = 0;
      for (let i = 0; i < sources.length; i++) {
        const one = await load(sources[i], i);
        if (!one) continue;
        const page = pageFromImage(one.id, one.r);
        page.thumb = await makeThumb(page);
        state.project.pages.push(page); state.lastTitle = page.title; made++;
      }
      if (made) { state.sel = state.project.pages.length - 1; renderStrip(); updatePanel(); autosave(); toast(`그림 ${made}장을 페이지로 쌓았어요. 카드를 두 번 누르면 수정할 수 있어요`, 'ok'); }
    } finally { busy(false); }
  }

  async function enterEdit(page, index) {
    try { await ensureImage(page); } catch (e) { toast(e.message, 'err'); return; }
    state.cur = Object.assign({ title: '', layout: 'below' }, copyPage(page));
    state.curIndex = index;
    state.selBox = null;
    state.hist = { stack: [snapshot()], idx: 0 };
    setMode('edit');
    renderSheet();
    sheetHost.focus();   // 숨겨진 웹페이지에 키 입력이 남지 않도록 포커스를 편집 화면으로 옮긴다
  }
  /** 카드 한 번 클릭: 수정 도구 없이 그 페이지를 내보낼 모양 그대로 보기만 한다 (완료 버튼 필요 없음) */
  async function enterView(i) {
    const page = state.project.pages[i];
    if (!page) return;
    try { await ensureImage(page); } catch (e) { toast(e.message, 'err'); return; }
    state.cur = Object.assign({ title: '', layout: 'below' }, copyPage(page));
    state.curIndex = i; state.sel = i; state.selBox = null;
    setMode('view');
    renderSheet();
    sheetHost.focus();
  }
  function leaveView() {
    state.cur = null; state.curIndex = -1; state.selBox = null;
    setMode('browse');
  }
  function leaveEdit() {
    const c = state.cur;
    if (c && state.curIndex < 0 && !state.project.pages.some((p) => p.id === c.id)) { releasePage(c); state.cur = null; gcImages(); }   // 버린 새 캡처
    state.cur = null; state.curIndex = -1; state.selBox = null;
    setMode('browse');
  }

  /* ───────────────────────── 편집 기록(되돌리기) ───────────────────────── */
  const snapshot = () => JSON.stringify({ title: state.cur.title, layout: state.cur.layout, cols: state.cur.cols, noteW: state.cur.noteW, noteH: state.cur.noteH, boxes: state.cur.boxes, items: state.cur.items, memos: state.cur.memos });
  function pushHist() {
    clearTimeout(typeTimer);
    const s = snapshot(), h = state.hist;
    if (s === h.stack[h.idx]) return;
    h.stack.length = h.idx + 1;
    h.stack.push(s);
    if (h.stack.length > 80) h.stack.shift();
    h.idx = h.stack.length - 1;
    updatePanel();
  }
  let typeTimer = null;
  function pushHistSoon() { clearTimeout(typeTimer); typeTimer = setTimeout(pushHist, 700); }
  function restore(i) {
    const h = state.hist;
    if (i < 0 || i >= h.stack.length) return;
    h.idx = i;
    ['cols', 'noteW', 'noteH'].forEach((k) => delete state.cur[k]);
    Object.assign(state.cur, JSON.parse(h.stack[i]));
    if (!state.cur.boxes.some((b) => b.id === state.selBox)) state.selBox = null;
    renderSheet();
  }

  /* ───────────────────────── 편집 화면(시트) ───────────────────────── */
  const sheet = $('#sheet'), sheetScale = $('#sheetScale'), sheetHost = $('#sheetHost');
  let refs = null;      // 시트 안의 주요 요소 (제목 입력, 그림 영역, 바닥글, 크기 손잡이)

  function fitSheet() {
    const w = sheetHost.clientWidth - 28, h = sheetHost.clientHeight - 28;
    const { W, H } = pg(), k = Math.max(0.2, Math.min(w / W, h / H));
    state.k = k;
    sheet.style.width = W + 'px'; sheet.style.height = H + 'px';
    sheetScale.style.width = W * k + 'px';
    sheetScale.style.height = H * k + 'px';
    sheet.style.transform = `scale(${k})`;
  }
  new ResizeObserver(fitSheet).observe(sheetHost);

  function pageNoText() {
    const n = state.project.pages.length, total = state.curIndex < 0 ? n + 1 : n;
    return `${state.curIndex < 0 ? n + 1 : state.curIndex + 1} / ${total}`;
  }

  /** 시트 요소를 처음부터 만든다 (칸 개수가 바뀌었을 때 등). 위치·크기는 applyLayout 이 정한다 */
  function renderSheet(opts = {}) {
    const p = state.cur;
    if (!p) return;
    sheet.innerHTML = '';

    const ti = el('input', 'sh-title', { type: 'text', value: p.title, placeholder: '페이지 제목 (선택)  —  F2', spellcheck: false });
    ti.addEventListener('input', () => { p.title = ti.value; pushHistSoon(); });
    ti.addEventListener('focus', () => setFmtTarget('title'));
    sheet.appendChild(ti);

    const wrap = el('div', 'imgwrap');
    wrap.appendChild(el('img', '', { src: p.img, draggable: false }));
    p.boxes.forEach((b) => wrap.appendChild(buildBox(b)));
    p.items.filter((i) => i.type === 'label').forEach((i) => wrap.appendChild(buildLabel(i)));
    wrap.appendChild(document.createElementNS(SVGNS, 'svg')).setAttribute('class', 'arrows');
    sheet.appendChild(wrap);
    bindDraw(wrap);

    L.sortedBoxes(p).forEach((b) => sheet.appendChild(buildNote(b)));
    p.memos.forEach((m) => sheet.appendChild(buildNote({ ...m, memo: true })));

    const divider = el('div', 'divider');
    bindDivider(divider);
    sheet.appendChild(divider);

    const foot = el('div', 'sh-foot');
    foot.append(el('span', '', { textContent: state.project.name }), el('span', '', { textContent: pageNoText() }));
    sheet.appendChild(foot);

    refs = { ti, wrap, foot, divider };
    applyTextVars();
    applyLayout();
    fitSheet();
    applySel();
    updateSheetStyle();
    updateFmtBar();
    if (state.mode === 'view') $$('textarea, input', sheet).forEach((e) => { e.readOnly = true; e.tabIndex = -1; });   // 보기 화면: 글을 고칠 수 없다
    if (opts.focusNote) focusNote(opts.focusNote);
    if (opts.focusLabel) focusLabel(opts.focusLabel);
  }

  /** 글자 크기·글 양에 맞춰 설명칸 높이와 그림 크기를 다시 계산해, 만들어 둔 요소의 위치만 옮긴다 (입력 중에도 안전) */
  function applyLayout() {
    const p = state.cur;
    if (!p || !refs) return;
    const lo = state.lo = layoutOf(p, { minSlots: 1 });
    px(refs.ti, lo.title);
    refs.ti.style.fontSize = st().titleSize + 'px';
    px(refs.wrap, lo.img);
    px(refs.foot, lo.footer);
    p.boxes.forEach((b) => { const d = $(`.box[data-id="${b.id}"]`, refs.wrap); if (d) placeBox(d, b); });
    p.items.forEach((it) => { if (it.type !== 'label') return; const d = $(`.label[data-id="${it.id}"]`, refs.wrap); if (d) placeLabel(d, it); });
    updateArrows();
    lo.notes.forEach((n) => {
      const d = $(`.note[data-id="${n.id}"]`, sheet);
      if (!d) return;
      d.style.setProperty('--c', n.color);
      px(d, n);
      const ta = $('.ntext', d);
      px(ta, { x: 50, y: 6, w: n.textRect.w, h: n.textRect.h });
      ta.style.fontSize = n.fs + 'px';
      applyTs(ta, n.ts ? noteEff(n) : null);
    });
    const dv = refs.divider;
    dv.style.display = lo.divider ? 'block' : 'none';
    if (lo.divider) {
      px(dv, lo.divider);
      dv.classList.toggle('h', !!lo.divider.horizontal);
      dv.title = (lo.divider.horizontal ? '위아래로 끌어서 설명 영역 높이 조절' : '좌우로 끌어서 설명칸 너비 조절') + ' (더블클릭: 자동으로 되돌리기)';
    }
    updateNoteStatus();
  }

  /** 배경색 · 배경 그림 · 워터마크 · 글씨 모양을 편집 화면에도 똑같이 보여 준다 */
  let styleToken = 0;
  async function updateSheetStyle() {
    if (!state.cur) return;
    const s = st(), token = ++styleToken;
    sheet.style.background = s.bgColor;
    applyTextVars();
    let bg = $('.sh-bg', sheet);
    if (s.bgImage) { if (!bg) { bg = el('img', 'sh-bg', { draggable: false }); sheet.insertBefore(bg, sheet.firstChild); } if (bg.getAttribute('src') !== s.bgImage) bg.src = s.bgImage; } else if (bg) bg.remove();
    const F = wmScale(), items = await wmItems(s, F).catch(() => []);
    if (token !== styleToken) return;
    $$('.sh-wm', sheet).forEach((e) => e.remove());
    items.forEach((it) => {
      const d = el('div', 'sh-wm ' + it.kind, { title: '끌어서 위치 이동 · 워터마크 설정: Ctrl+Shift+B' });
      fillWm(d, it, 1);
      bindWmDrag(d, it.kind, () => state.k * F, () => F);
      sheet.appendChild(d);
    });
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

  /** 설명칸 한 장. b.memo 가 true 면 번호와 상관없는 설명(메모) */
  function buildNote(b) {
    const d = el('div', 'note' + (b.memo ? ' memo' : ''));
    d.dataset.id = b.id;
    const num = el('input', 'numin', b.memo
      ? { type: 'text', value: '※', readOnly: true, tabIndex: -1, title: '번호와 상관없는 설명(메모)' }
      : { type: 'text', value: b.num, title: '번호를 고칠 수 있어요 (Alt+N)', inputMode: 'numeric' });
    num.addEventListener('focus', () => { selectBox(b.id, { quiet: true }); if (!b.memo) num.select(); });
    if (!b.memo) {
      num.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); num.blur(); } });
      num.addEventListener('change', () => changeNumber(b.id, parseInt(num.value, 10)));
    }
    const ta = el('textarea', 'ntext', { value: b.text || '', placeholder: b.memo ? '번호와 상관없이 덧붙일 설명을 입력하세요' : '이 칸에 대한 설명을 입력하세요', spellcheck: false });
    ta.addEventListener('focus', () => { selectBox(b.id, { quiet: true }); setFmtTarget(b.memo ? 'item' : 'note'); });
    ta.addEventListener('input', () => {
      autoSymbols(ta);
      const o = (b.memo ? state.cur.memos : state.cur.boxes).find((x) => x.id === b.id);
      o.text = ta.value;
      applyLayout();            // 글이 늘고 줄면 칸 높이와 그림 크기가 바로 따라온다
      pushHistSoon();
    });
    d.append(num, ta);
    if (b.memo) {
      const x = el('span', 'mx', { innerHTML: ICX, title: '이 메모 지우기' });
      x.addEventListener('click', () => { state.cur.memos = state.cur.memos.filter((m) => m.id !== b.id); if (state.selBox === b.id) state.selBox = null; pushHist(); renderSheet(); });
      d.appendChild(x);
    }
    return d;
  }
  /** 화면(스크린샷) 안에 얹는 글상자 */
  function buildLabel(it) {
    const d = el('div', 'label'); d.dataset.id = it.id;
    const ta = el('textarea', '', { value: it.text || '', placeholder: '글을 쓰세요', spellcheck: false });
    ta.addEventListener('focus', () => { selectBox(it.id, { quiet: true }); setFmtTarget('item'); });
    ta.addEventListener('input', () => {
      autoSymbols(ta);
      const o = state.cur.items.find((x) => x.id === it.id);
      o.text = ta.value;
      const need = labelNeedH(o, 1 / state.lo.img.scale);       // 글이 길어지면 글상자가 아래로 늘어난다
      if (need > o.h) o.h = need;
      placeLabel(d, o); pushHistSoon();
    });
    d.appendChild(ta);
    return d;
  }
  function placeLabel(d, it) {
    const s = state.lo.img.scale;
    d.style.setProperty('--c', it.color);
    d.style.left = it.x * s + 'px'; d.style.top = it.y * s + 'px'; d.style.width = it.w * s + 'px'; d.style.height = it.h * s + 'px';
    const ta = $('textarea', d);
    ta.style.fontSize = it.fs * s + 'px';
    applyTs(ta, labelEff(it));
  }
  /** 화살표 그리기 (이미지 좌표계 SVG) — 선택하면 양 끝에 잡을 수 있는 점이 생긴다 */
  function updateArrows() {
    const svg = refs && $('.arrows', refs.wrap);
    if (!svg) return;
    const p = state.cur, u = 1 / state.lo.img.scale, mk = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
    svg.setAttribute('viewBox', `0 0 ${p.imgW} ${p.imgH}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.textContent = '';
    p.items.filter((i) => i.type === 'arrow').forEach((a) => {
      const q = arrowGeom(a, u), sel = a.id === state.selBox, g = mk('g', { 'data-id': a.id, style: `--c:${a.color}` });
      if (sel) g.appendChild(mk('line', { class: 'sel-ring', x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2, 'stroke-width': 10 * u, 'stroke-linecap': 'round' }));
      g.appendChild(mk('line', { x1: q.line[0], y1: q.line[1], x2: q.line[2], y2: q.line[3], stroke: a.color, 'stroke-width': 4 * u, 'stroke-linecap': 'round' }));
      g.appendChild(mk('polygon', { points: q.head.map((pt) => pt.join(',')).join(' '), fill: a.color }));
      g.appendChild(mk('line', { class: 'hit', 'data-id': a.id, x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2, 'stroke-width': 18 * u }));
      if (sel) [['1', a.x1, a.y1], ['2', a.x2, a.y2]].forEach(([n, x, y]) => g.appendChild(mk('circle', { class: 'ah', 'data-id': a.id, 'data-end': n, cx: x, cy: y, r: 6 * u, 'stroke-width': 2 * u })));
      svg.appendChild(g);
    });
  }
  const focusNote = (id) => { const ta = $(`.note[data-id="${id}"] .ntext`, sheet); if (ta) ta.focus(); };
  const focusLabel = (id) => { const ta = $(`.label[data-id="${id}"] textarea`, sheet); if (ta) ta.focus(); };
  const focusItem = (id) => { focusNote(id); focusLabel(id); };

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
    if (id && !opt.quiet) focusItem(id);
  }
  function applySel() {
    $$('.box, .label', sheet).forEach((d) => {
      const on = d.dataset.id === state.selBox;
      d.classList.toggle('sel', on);
      $$('.handle', d).forEach((h) => h.remove());
      if (on) ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach((dir) => { const h = el('div', 'handle'); h.dataset.d = dir; d.appendChild(h); });
    });
    $$('.note', sheet).forEach((d) => d.classList.toggle('sel', d.dataset.id === state.selBox));
    if (state.fmtTarget === 'item') updateFmtBar();
    updateArrows();
    updatePanel();
  }

  /* ── 설명칸 크기 조절: 손잡이를 끌면 자유롭게 (왼쪽/오른쪽 = 너비, 아래 = 설명 영역 높이) ── */
  function bindDivider(d) {
    let drag = null;
    d.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { h: state.lo.divider.horizontal, x: e.clientX, y: e.clientY, w: state.lo.noteW, hh: state.lo.notesH };
      d.classList.add('drag'); d.setPointerCapture(e.pointerId); e.preventDefault();
    });
    d.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = state.cur;
      if (drag.h) p.noteH = Math.round(drag.hh - (e.clientY - drag.y) / state.k);                          // 위로 끌면 설명 영역이 커진다
      else p.noteW = clamp(Math.round(drag.w + (e.clientX - drag.x) / state.k * (p.layout === 'left' ? 1 : -1)), L.NOTE_W_MIN, L.NOTE_W_MAX);
      applyLayout();
    });
    const end = () => { if (!drag) return; drag = null; d.classList.remove('drag'); pushHist(); };
    d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
    d.addEventListener('dblclick', () => {                       // 더블클릭: 글 양에 맞춰 자동으로 되돌리기
      ['noteW', 'noteH', 'cols'].forEach((k) => delete state.cur[k]);
      pushHist(); applyLayout(); toast('설명칸 크기를 자동으로 되돌렸어요');
    });
  }
  function adjustNoteSize(dir) {            // dir: +1 넓게, -1 좁게 (버튼/단축키)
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
    $('#noteStatus').textContent = p.layout === 'below' ? `한 줄 ${lo.cols}칸 · 높이 ${Math.round(lo.notesH)}` : `너비 ${lo.noteW}${lo.autoW ? ' (자동)' : ''}`;
  }

  /* ── 드래그로 그리기(번호칸 · 글상자 · 화살표) / 이동 / 크기 조절 ── */
  const rectItem = (id) => state.cur.boxes.find((x) => x.id === id) || state.cur.items.find((x) => x.id === id && x.type === 'label');
  const placeAny = (d, b) => (d.classList.contains('label') ? placeLabel(d, b) : placeBox(d, b));
  function bindDraw(wrap) {
    let drag = null;
    const toImg = (e) => {
      const r = wrap.getBoundingClientRect(), p = state.cur;
      return { x: (e.clientX - r.left) / r.width * p.imgW, y: (e.clientY - r.top) / r.height * p.imgH };
    };
    const clampPt = (pt) => ({ x: clamp(pt.x, 0, state.cur.imgW), y: clamp(pt.y, 0, state.cur.imgH) });
    wrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || state.mode !== 'edit' || e.target.tagName === 'TEXTAREA') return;
      const pt = toImg(e), p = state.cur, s = state.lo.img.scale, free = state.tool !== 'box';     // 글상자/화살표 도구를 골랐으면 어디서든 새로 그린다
      const handle = e.target.closest('.handle'), rectEl = e.target.closest('.box, .label'), hit = e.target.closest('.hit'), endPt = e.target.closest('.ah');
      if (!free && endPt) {
        drag = { type: 'aend', which: endPt.dataset.end, a: p.items.find((x) => x.id === endPt.dataset.id), moved: true };
      } else if (!free && hit) {
        const a = p.items.find((x) => x.id === hit.dataset.id);
        if (state.selBox !== a.id) { state.selBox = a.id; applySel(); }
        drag = { type: 'amove', start: pt, a, orig: { ...a }, moved: false };
      } else if (!free && rectEl && !e.shiftKey) {
        const b = rectItem(rectEl.dataset.id);
        if (state.selBox !== b.id) { state.selBox = b.id; applySel(); }
        drag = { type: handle ? 'resize' : 'move', dir: handle && handle.dataset.d, start: pt, orig: { ...b }, b, el: rectEl, moved: false };
      } else {
        state.selBox = null; applySel();
        if (state.tool === 'arrow') {
          const ln = document.createElementNS(SVGNS, 'line');
          ln.setAttribute('stroke', state.color); ln.setAttribute('stroke-width', 4 / s); ln.setAttribute('stroke-dasharray', `${8 / s} ${6 / s}`);
          ln.setAttribute('x1', pt.x); ln.setAttribute('y1', pt.y); ln.setAttribute('x2', pt.x); ln.setAttribute('y2', pt.y);
          $('.arrows', wrap).appendChild(ln);
          drag = { type: 'draw-arrow', start: pt, cur: pt, el: ln };
        } else {
          const draft = el('div', (state.tool === 'label' ? 'label' : 'box') + ' draft');
          draft.style.setProperty('--c', state.tool === 'label' ? '#F59E0B' : state.color);
          wrap.appendChild(draft);
          drag = { type: state.tool === 'label' ? 'draw-label' : 'draw', start: pt, cur: pt, el: draft };
        }
      }
      wrap.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const pt = toImg(e), p = state.cur, s = state.lo.img.scale;
      const dx = drag.start ? pt.x - drag.start.x : 0, dy = drag.start ? pt.y - drag.start.y : 0;
      if (drag.type === 'draw' || drag.type === 'draw-label') {
        drag.cur = clampPt(pt);
        const r = rectOf(drag.start, drag.cur, p), d = drag.el;
        d.style.left = r.x * s + 'px'; d.style.top = r.y * s + 'px'; d.style.width = r.w * s + 'px'; d.style.height = r.h * s + 'px';
      } else if (drag.type === 'draw-arrow') {
        drag.cur = clampPt(pt);
        drag.el.setAttribute('x2', drag.cur.x); drag.el.setAttribute('y2', drag.cur.y);
      } else if (drag.type === 'aend') {
        const q = clampPt(pt), a = drag.a;
        if (drag.which === '1') { a.x1 = q.x; a.y1 = q.y; } else { a.x2 = q.x; a.y2 = q.y; }
        updateArrows();
      } else if (drag.type === 'amove') {
        if (Math.abs(dx) + Math.abs(dy) > 3 / s) drag.moved = true;
        if (!drag.moved) return;
        const o = drag.orig, a = drag.a;
        const ddx = clamp(dx, -Math.min(o.x1, o.x2), p.imgW - Math.max(o.x1, o.x2)), ddy = clamp(dy, -Math.min(o.y1, o.y2), p.imgH - Math.max(o.y1, o.y2));
        a.x1 = o.x1 + ddx; a.x2 = o.x2 + ddx; a.y1 = o.y1 + ddy; a.y2 = o.y2 + ddy;
        updateArrows();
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
        placeAny(drag.el, b);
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
      } else if (d.type === 'draw-label') {
        d.el.remove();
        let r = rectOf(d.start, d.cur, p);
        if (r.w * s < 30 || r.h * s < 20) r = { x: clamp(d.start.x, 0, Math.max(0, p.imgW - 240 / s)), y: clamp(d.start.y, 0, Math.max(0, p.imgH - 70 / s)), w: Math.min(240 / s, p.imgW), h: Math.min(70 / s, p.imgH) };   // 클릭만 해도 기본 크기
        const it = { id: uid(), type: 'label', x: r.x, y: r.y, w: r.w, h: r.h, text: '', fs: labelDefaultFs(s), color: '#F59E0B' };
        p.items.push(it); state.tool = 'box'; state.selBox = it.id;
        pushHist(); renderSheet({ focusLabel: it.id });
      } else if (d.type === 'draw-arrow') {
        d.el.remove();
        if (Math.hypot(d.cur.x - d.start.x, d.cur.y - d.start.y) * s < 24) return;
        const it = { id: uid(), type: 'arrow', x1: d.start.x, y1: d.start.y, x2: d.cur.x, y2: d.cur.y, color: state.color };
        p.items.push(it); state.tool = 'box'; state.selBox = it.id;
        pushHist(); renderSheet();
      } else if (d.moved) {
        pushHist();
      } else if (d.b) {
        focusItem(d.b.id);        // 그냥 클릭 → 그 칸의 설명 쓰기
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
  const keyText = (k) => k.replace(/ \+ /g, '+');
  /** 단축키 글자를 채운다 (data-keys = 단축키 id). 언제 보일지는 style.css 가 정한다 */
  function labelKeys() {
    $$('[data-keys]').forEach((e) => {
      const ks = SC.label(e.dataset.keys).map(keyText);
      if (e.dataset.text) e.textContent = e.dataset.text;
      else if (e.tagName === 'KBD') e.textContent = ks[0] || '';
      else ks.forEach((k) => e.appendChild(el('kbd', '', { textContent: k })));
    });
    $$('button[data-tip]').forEach((b) => { if (!$('.lbl', b)) b.setAttribute('aria-label', b.dataset.tip); });
  }
  /** Alt 를 누르고 있으면 모든 버튼에 단축키를 띄운다 (Alt+글자를 빠르게 칠 때는 깜빡이지 않게 조금 기다린다) */
  let keysTimer = null;
  function showKeys(on) {
    clearTimeout(keysTimer);
    if (on) keysTimer = setTimeout(() => { hideTip(); document.body.classList.add('keys-on'); }, 260);
    else document.body.classList.remove('keys-on');
  }
  /* 버튼 설명: 마우스를 올리고 있으면 이름과 단축키가 나온다 */
  const tip = document.body.appendChild(el('div', '', { id: 'tip', hidden: true }));
  let tipTimer = null, tipFor = null;
  function hideTip() { clearTimeout(tipTimer); tip.hidden = true; tipFor = null; }
  function showTip(b) {
    const keys = b.closest('.menu') ? [] : SC.label(b.dataset.tipkeys || b.dataset.act || '').map(keyText);
    const lbl = $('.lbl', b), text = b.dataset.tip || (lbl ? lbl.textContent.trim() : '');
    if (!b.isConnected || (!b.dataset.tip && !keys.length)) return;
    tip.textContent = text;
    keys.slice(0, 2).forEach((k) => tip.appendChild(el('kbd', '', { textContent: k })));
    tip.hidden = false;
    const t = b.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const below = t.bottom + 8 + h < innerHeight - 4;
    tip.style.left = clamp(t.left + t.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
    tip.style.top = (b.id === 'stripGrip' ? innerHeight / 2 : below ? t.bottom + 8 : t.top - h - 8) + 'px';
  }
  document.addEventListener('mouseover', (e) => {
    const b = e.target.closest && e.target.closest('[data-act], [data-tip]');
    if (b === tipFor) return;
    hideTip();
    if (b) { tipFor = b; tipTimer = setTimeout(() => showTip(b), 450); }
  });
  document.addEventListener('mousedown', hideTip, true);
  document.documentElement.addEventListener('mouseleave', hideTip);

  /* ───────────────────────── 메뉴 (내보내기 · 더 보기) ───────────────────────── */
  function openMenu(id) {
    const was = menuOpen();
    $$('.menu').forEach((m) => { m.hidden = m.id !== id; });
    $$('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.menu === id)));
    $('#menuBack').hidden = !id;
    if (!id) { if (was) focusWeb(); return; }
    const r = $(`[data-menu="${id}"]`).getBoundingClientRect();
    $('#' + id).style.right = Math.max(8, innerWidth - r.right) + 'px';
    $('#' + id).focus();                               // 웹페이지에 있던 커서를 가져와야 Esc 로 닫을 수 있다
  }
  const menuOpen = () => !$('#menuBack').hidden;
  $('#menuBack').addEventListener('mousedown', (e) => { e.preventDefault(); openMenu(null); });
  addEventListener('resize', () => openMenu(null));

  /** 버튼 하나를 (조건에 따라) 흐리게 */
  const off = (act, cond) => $$(`[data-act="${act}"]`).forEach((b) => { b.classList.toggle('off', !!cond); b.disabled = !!cond; });
  const onOff = (act, on) => { const b = $(`[data-act="${act}"]`); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); };
  const SEL_NAME = { box: (o) => `${o.num}번 칸`, memo: () => '참고 칸', label: () => '글상자', arrow: () => '화살표' };

  function updatePanel() {
    const p = state.cur;
    $$('[data-act^="sheet"]').forEach((b) => b.classList.toggle('on', b.dataset.act === (state.sheet === 'a4x2' ? 'sheetA4' : 'sheetWide')));
    if (state.mode === 'edit' && p) {
      $$('[data-act^="layout"]').forEach((b) => b.classList.toggle('on', b.dataset.act === 'layout' + p.layout[0].toUpperCase() + p.layout.slice(1)));
      const si = selItem(), sb = si && si.kind === 'box' ? si.o : null;
      $('#selName').textContent = si && SEL_NAME[si.kind] ? SEL_NAME[si.kind](si.o) : '선택한 칸';
      $('#selHint').hidden = !!si; $('#selTools').hidden = !si;
      off('deleteBox', !si); off('boxNumber', !sb);
      off('undo', state.hist.idx <= 0); off('redo', state.hist.idx >= state.hist.stack.length - 1);
      off('renumber', p.boxes.length < 1);
      off('nextBox', p.boxes.length < 2); off('prevBox', p.boxes.length < 2);
      $('#swatch').style.background = si && si.o.color ? si.o.color : state.color;
      $$('[data-act^="tool"]').forEach((b) => b.classList.toggle('on', b.dataset.act === { box: 'toolBox', label: 'toolLabel', arrow: 'toolArrow' }[state.tool]));
      updateNoteStatus();
      updateFmtBar();
    }
    const s = st();
    onOff('toggleTitleReuse', state.reuseTitle); onOff('toggleTitleNum', state.autoNum);
    $('[data-act="toggleTitleNum"]').classList.toggle('dim', !state.reuseTitle);
    $('#styleState').hidden = !(s.bgColor !== '#FFFFFF' || s.bgImage || s.wmTxt.text || s.wmLogo.src);
    const n = state.project.pages.length;
    ['editPage', 'deletePage'].forEach((a) => off(a, state.sel < 0));
    off('movePageLeft', state.sel <= 0);
    off('movePageRight', state.sel < 0 || state.sel >= n - 1);
    ['exportPdf', 'exportPptx', 'exportHwpx'].forEach((a) => off(a, n < 1));
    off('viewPrev', n < 2); off('viewNext', n < 2);
  }

  /* ───────────────────────── 저장 · 불러오기 ───────────────────────── */
  /** 자동 저장용: 글·칸·설정만 (그림은 이미 파일로 저장돼 있어서 빠르다) */
  const projectJson = () => JSON.stringify({
    app: 'manual-maker', version: 4, name: state.project.name, settings: st(), workspace: getWorkspace(),
    pages: state.project.pages.map((p) => ({ ...pick(p, PAGE_KEYS), thumb: p.thumb })),
  });
  /** 파일로 저장(Ctrl+S)용: 그림까지 파일 하나에 담아 어디로든 옮길 수 있게 */
  async function projectFileJson() {
    const pages = [];
    for (const p of state.project.pages) {
      await ensureImage(p);
      pages.push({ ...pick(p, PAGE_KEYS), thumb: p.thumb, img: await blobToDataUrl(p.blob) });
    }
    return JSON.stringify({ app: 'manual-maker', version: 4, name: state.project.name, settings: st(), workspace: getWorkspace(), pages });
  }
  /** 저장하지 못했던 캡처 이미지를 다시 저장해 본다 */
  async function flushImages() {
    for (const p of state.project.pages) {
      if (!p.unsaved || !p.blob) continue;
      const r = await api.imageWrite(p.id, await p.blob.arrayBuffer()).catch(() => null);
      if (r && r.ok) p.unsaved = false;
    }
  }
  let autoTimer = null, autoWarned = false;
  function autosave(quiet) {
    if (!quiet) state.dirty = true;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(async () => {
      if (!state.ready) { autosave(quiet); return; }        // 이전 작업을 다 불러오기 전에 빈 내용을 덮어쓰지 않는다
      await flushImages();
      const r = await api.autosaveWrite(projectJson()).catch((e) => ({ ok: false, error: String(e) }));
      if (r && r.ok) { autoWarned = false; gcImages(); }
      else if (!autoWarned) { autoWarned = true; toast('자동 저장에 실패했어요. 저장 폴더를 확인해 주세요 (Ctrl+Shift+D): ' + (r && r.error || ''), 'err'); }
    }, 500);
  }

  /* ───────────────────────── 저장 폴더 ───────────────────────── */
  function showDataDir(dir) {
    const c = $('#dataDir');
    c.textContent = '\u200E' + dir;      // 긴 경로는 앞을 줄이고 끝(실제 폴더)을 보여 준다
    c.title = dir;
  }
  /** 저장된 내용(자동 저장 또는 Ctrl+S 파일)을 불러온다. 파일에 그림이 들어 있으면 이미지 폴더로 옮겨 저장한다 */
  async function loadProject(json, opts = {}) {
    const d = JSON.parse(json);
    if (!d || d.app !== 'manual-maker' || !Array.isArray(d.pages)) throw new Error('매뉴얼 작업 파일이 아닙니다');
    const old = state.project.pages;
    const pages = [];
    for (const p of d.pages) {
      const page = { ...pick(p, PAGE_KEYS), id: /^[a-z0-9]{4,40}$/i.test(p.id) ? p.id : uid(), title: p.title || '', layout: p.layout || 'below', boxes: p.boxes || [], thumb: p.thumb || '' };
      if (typeof p.img === 'string' && p.img.startsWith('data:')) {          // 그림이 들어 있는 파일 → 파일로 풀어 저장
        const blob = dataUrlToBlob(p.img);
        await api.imageWrite(page.id, await blob.arrayBuffer());
        setPageBlob(page, blob);
      }
      pages.push(page);
    }
    state.project = { name: d.name || '새 매뉴얼', pages, settings: sanitizeSettings(d.settings) };
    old.forEach(releasePage);
    state.lastTitle = pages.length ? pages[pages.length - 1].title : '';
    state.sel = pages.length ? 0 : -1;
    $('#manualTitle').value = state.project.name;
    if (opts.workspace && d.workspace) applyWorkspace(d.workspace);       // 탭 · 주소 · 즐겨찾기까지 이어받는다
    renderStrip(); updatePanel();
    // 미리보기가 저장돼 있지 않은 옛 파일만, 화면을 먼저 보여 준 뒤 뒤에서 만든다
    for (const p of pages) {
      if (p.thumb) continue;
      try { p.thumb = await makeThumb(p); renderStrip(); } catch (e) { /* 그림을 못 읽으면 건너뜀 */ }
    }
    gcImages();
  }

  /* ───────────────────────── 내보내기 ───────────────────────── */
  const textOut = (s, auto) => { const f = L.fontOf(s.font); return { css: f.css, face: f.face, bold: s.bold, italic: s.italic, underline: s.underline, strike: s.strike, color: s.color || auto }; };
  async function buildExportModel(fmt) {
    const pages = state.project.pages, s = st(), out = [], pptx = fmt === 'pptx', needBadge = !fmt || fmt === 'hwpx';
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], lo = layoutOf(p);
      await ensureImage(p);
      out.push({
        no: i + 1, total: pages.length, title: p.title, layout: p.layout,
        img: { x: lo.img.x, y: lo.img.y, w: lo.img.w, h: lo.img.h },
        // PPT: 깨끗한 스크린샷 + 네모칸 · 번호표 · 글상자 · 화살표를 도형으로 (PPT 에서 하나씩 수정 가능)
        // PDF · HWPX: 네모칸 · 번호표 · 글상자 · 화살표를 그림에 구워 넣는다
        image: pptx ? await blobToDataUrl(p.blob) : (await renderFigure(p, lo)).toDataURL('image/png'),
        shapes: pptx ? pageShapes(p, lo) : undefined,
        titleRect: lo.title, footerRect: lo.footer,
        notes: lo.notes.map((n) => {
          const label = n.memo ? '※' : n.num;
          return { num: label, memo: n.memo, text: n.text, color: n.color, x: n.x, y: n.y, w: n.w, h: n.h, badge: n.badge, textRect: n.textRect, fs: n.fs, st: n.ts ? textOut(noteEff(n)) : undefined, badgeImage: needBadge ? badgePng(label, n.color) : undefined };
        }),
      });
    }
    const col = L.textColors(s.bgColor), wm = [];
    for (const it of await wmItems(s, wmScale())) wm.push({ ...it, baked: pptx ? undefined : await bakeWm(it) });    // PPT 는 원본 + 진하기 값으로 (PPT 에서 고칠 수 있게)
    return {
      title: state.project.name, W: pg().W, H: pg().H, sheet: state.sheet, titleSize: s.titleSize, pages: out,
      text: { title: textOut(s.titleStyle, col.title), note: textOut(s.noteStyle, '#111827') },
      style: {
        bgColor: s.bgColor, titleColor: s.titleStyle.color || col.title, footColor: col.foot,
        bgImage: s.bgImage ? await composeBackground(s) : null,   // 배경 그림(없으면 null)
        bgSolid: solidPng(s.bgColor),                              // 단색 배경을 그림으로 깔아야 하는 형식(HWPX)용
        wm,
      },
    };
  }
  /** 화면 색상 버튼의 아이콘 · 글씨, 그리고 Windows 창 제목줄 색을 지금 선택에 맞춘다 */
  function syncTheme() {
    const p = window.__theme.pref();
    $('#themeLbl').textContent = { auto: '자동', light: '밝게', dark: '어둡게' }[p];
    api.setTheme(p);
  }
  function setSheet(v) {
    state.sheet = v; store.set('mm.sheet', v); updatePanel();
    if (state.cur) { fitSheet(); renderSheet(); updateSheetStyle(); }       // 지금 보고 있는 페이지도 새 종이 모양으로
    toast(v === 'a4x2' ? '종이: A4 세로 한 장에 위아래 2장씩 (페이지도 A4 가로 비율로 바뀌어요)' : '종이: 가로 한 장씩 (16:9)');
  }
  async function doExport(fmt, label) {
    if (!state.project.pages.length) { toast('먼저 페이지를 하나 이상 만들어 주세요', 'warn'); return; }
    busy(true, `${label} 파일을 만드는 중…`);
    try {
      const model = await buildExportModel(fmt);
      const file = await api.exportDoc(fmt, model);
      busy(false);
      if (file) toast(`${label} 파일을 저장했어요: ${file}`, 'ok', { label: '폴더 열기', fn: () => api.reveal(file) });
    } catch (e) {
      busy(false);
      toast(`${label} 만들기 실패: ${(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'err');
    }
  }

  /* ───────────────────────── 배경 · 워터마크 설정 창 ───────────────────────── */
  function settingsChanged() {
    state.project.settings = sanitizeSettings(st());
    store.set('mm.settings', JSON.stringify(st()));    // 다음 매뉴얼에도 그대로 쓰도록 기억
    autosave(); updateSheetStyle(); refreshStylePreview(); updatePanel();
    if (state.cur) applyLayout();                       // 글꼴 · 글씨 크기가 바뀌면 설명칸 높이도 다시 계산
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

  const WM_FIELDS = [['#wmLogoW', 'wmLogo', 'w'], ['#wmLogoOp', 'wmLogo', 'op'], ['#wmLogoX', 'wmLogo', 'x'], ['#wmLogoY', 'wmLogo', 'y'],
    ['#wmTxtSize', 'wmTxt', 'size'], ['#wmTxtOp', 'wmTxt', 'op'], ['#wmTxtX', 'wmTxt', 'x'], ['#wmTxtY', 'wmTxt', 'y']];
  function syncWmInputs() {
    WM_FIELDS.forEach(([q, o, k]) => { const i = $(q); if (document.activeElement !== i) i.value = st()[o][k]; });
    if (document.activeElement !== $('#wmText')) $('#wmText').value = st().wmTxt.text;
    $('#wmTxtColorSw').style.background = st().wmTxt.color || '';
  }
  async function refreshStylePreview() {
    if (state.dialog !== 'style') return;
    const s = st(), col = L.textColors(s.bgColor), box = $('#stylePrev');
    $$('.sw', $('#bgSwatches')).forEach((b) => b.classList.toggle('on', b.dataset.color.toUpperCase() === s.bgColor));
    syncWmInputs();
    const nat = s.wmLogo.src ? await naturalSize(s.wmLogo.src).catch(() => null) : null;
    $('#logoInfo').textContent = nat ? `원본 ${nat.w}×${nat.h}px` : '(아직 없음)';
    box.innerHTML = '';
    const bg = el('div', 'pv-bg'); bg.style.background = s.bgColor;
    if (s.bgImage) bg.style.backgroundImage = `url("${s.bgImage}")`;
    const title = el('div', 'pv-title', { textContent: '페이지 제목' }); title.style.color = s.titleStyle.color || col.title;
    const foot = el('div', 'pv-foot', { textContent: `${state.project.name}` }); foot.style.color = col.foot;
    box.append(bg, title, el('div', 'pv-fig'), foot);
    [4, 35.5, 67].forEach((x) => { const c = el('div', 'pv-card'); c.style.left = x + '%'; box.appendChild(c); });
    const F = wmScale(), items = await wmItems(s, F).catch(() => []);
    if (state.dialog !== 'style') return;
    box.style.aspectRatio = `${pg().W} / ${pg().H}`;
    const k = () => box.clientWidth / pg().W, kf = () => k() * F;
    items.forEach((it) => {
      const d = el('div', 'pv-wm ' + it.kind, { title: '끌어서 위치 이동' });
      fillWm(d, it, k());
      bindWmDrag(d, it.kind, kf, kf);
      box.appendChild(d);
    });
  }
  /** 가운데 대화상자 열기/닫기 (name: 'style' | 'quit'). 열 때 키보드 포커스를 웹페이지에서 빼서 키 입력이 새지 않게 한다 */
  function openDialog(name, open) {
    const dlg = $(name === 'style' ? '#styleDlg' : '#quitDlg');
    if (open) {
      state.dialog = name; dlg.hidden = false;
      if (document.activeElement) document.activeElement.blur();
      dlg.focus();
      if (name === 'style') refreshStylePreview();
    } else {
      dlg.hidden = true; state.dialog = null; focusWeb();
    }
  }
  const toggleStyle = (force) => openDialog('style', force === undefined ? state.dialog !== 'style' : force);
  for (const id of ['#styleDlg', '#quitDlg']) {
    $(id).setAttribute('tabindex', '-1');
    $(id).addEventListener('mousedown', (e) => { if (e.target.closest('.btn')) e.preventDefault(); });
  }
  $('#styleDlg').addEventListener('mousedown', (e) => { if (e.target.id === 'styleDlg') toggleStyle(false); });
  $('#wmText').addEventListener('input', (e) => { state.project.settings.wmTxt.text = e.target.value; settingsChanged(); });
  WM_FIELDS.forEach(([q, o, k]) => $(q).addEventListener('input', (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) { state.project.settings[o][k] = v; state.wmSel = o === 'wmLogo' ? 'logo' : 'text'; settingsChanged(); } }));
  $('#wmText').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); });
  $('#bgCustom').addEventListener('input', (e) => setBg(e.target.value));
  async function pickImage(input, field, maxSide, type, quality, label) {
    const f = input.files[0]; input.value = '';
    if (!f) return;
    try { await setImageSetting(field, await readImageFile(f, maxSide, type, quality)); toast(`${label}을 넣었어요`, 'ok'); } catch (e) { toast(e.message, 'err'); }
  }
  /** 로고: 원본 파일 그대로(색 · 투명 배경 · 크기 유지). 너무 큰 파일만 줄인다 */
  async function applyLogo(src) {
    const n = await loadDataImg(src).catch(() => { throw new Error('그림 파일이 아니거나 열 수 없어요'); });
    const nw = n.naturalWidth || 200, nh = n.naturalHeight || 200, w = Math.min(nw, 400), r = L.watermarkRect('tr', w, w * nh / nw);
    state.project.settings.wmLogo = { src, x: Math.round(r.x), y: Math.round(r.y), w, op: st().wmLogo.op };
    state.wmSel = 'logo'; settingsChanged();
    return { nw, nh, w };
  }
  async function pickLogo(input) {
    const f = input.files[0]; input.value = '';
    if (!f) return;
    try {
      let src = await blobToDataUrl(f);
      if (src.length > 4e6) src = await readImageFile(f, 1600, 'image/png', 1);
      const r = await applyLogo(src);
      toast(r.w < r.nw ? `로고를 넣었어요 (원본 ${r.nw}px → ${r.w}px). '원본 크기로'(O)로 키울 수 있어요` : `로고를 원본 크기(${r.nw}×${r.nh}px)로 넣었어요`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }
  $('#fileBg').addEventListener('change', (e) => pickImage(e.target, 'bgImage', 1600, 'image/jpeg', 0.82, '배경 그림'));
  $('#fileLogo').addEventListener('change', (e) => pickLogo(e.target));

  /* ───────────────────────── 종료 전 저장 확인 ───────────────────────── */
  const editDirty = () => state.mode === 'edit' && state.cur && snapshot() !== state.hist.stack[0];
  const needsSave = () => (state.dirty && state.project.pages.length > 0) || !!editDirty();
  function askQuit() {
    if (state.dialog === 'quit') return;
    if (!needsSave()) { api.closeNow(); return; }
    $('#quitMsg').textContent = (editDirty() ? '편집 중인 페이지도 함께 저장해요. ' : '') + '저장하지 않고 끝내도 작업은 자동 저장돼 있어서 다음에 이어서 할 수 있어요. 파일로 따로 보관하려면 저장하세요.';
    if (state.dialog) openDialog(state.dialog, false);
    openDialog('quit', true);
  }
  async function saveProjectFile() {
    const f = await api.saveProject(await projectFileJson(), state.project.name);
    if (f) state.dirty = false;
    return f;
  }

  /* ───────────────────────── 도움말 ───────────────────────── */
  const HELP_STEPS = [['웹페이지 열기', '주소를 넣고 Enter'], ['화면 캡처', 'Insert 키'], ['드래그', '번호와 설명칸이 생겨요'], ['완료', '왼쪽에 쌓여요'], ['내보내기', 'PDF · PPT · 한글']];
  const HELP_TIPS = [
    ['그리기', [['옮기기', '칸을 끌기'], ['크기 바꾸기', '테두리의 점을 끌기'], ['칸 위에 새 칸 그리기', '`Shift` + 드래그'], ['번호 바꾸기', '설명칸의 번호 누르기'], ['설명칸 넓이', '그림과 설명 사이를 끌기'], ['화살표 글자 →', '`->` 입력']]],
    ['페이지', [['보기', '클릭'], ['수정', '더블클릭'], ['순서 바꾸기', '끌어서 놓기'], ['목록 너비', '목록 오른쪽 끝을 끌기']]],
    ['웹페이지', [['은행 · 보안 사이트', '크롬에서 열고 `다른 프로그램 찍기`'], ['화면이 다 안 들어올 때', '배율을 75~80%로'], ['갖고 있는 그림 쓰기', '창에 끌어다 놓기'], ['탭 · 즐겨찾기 이름', '더블클릭']]],
    ['파일', [['인쇄용으로 2장씩', '`내보내기`에서 A4에 2장씩'], ['로고 넣기', '`배경 · 워터마크`'], ['백업', '저장 폴더를 통째로 복사']]],
  ];
  function helpRow(label, value) {
    const row = el('div', 'help-row'), v = typeof value === 'string' ? el('span') : value;
    if (typeof value === 'string') value.split('`').forEach((t, i) => { if (t) v.appendChild(i % 2 ? el('kbd', '', { textContent: t }) : document.createTextNode(t)); });
    row.append(el('span', '', { textContent: label }), v);
    return row;
  }
  function helpGroup(name, rows) { const g = el('div'); g.append(el('h3', '', { textContent: name }), ...rows); return g; }
  function helpKeys(s) {
    const many = s.keys.length > 4, v = el('span');
    if (many) v.appendChild(el('kbd', '', { textContent: keyText(SC.pretty(s.keys[0])) + '~' + s.keys[s.keys.length - 1].slice(-1) }));
    else s.keys.forEach((k) => v.appendChild(el('kbd', '', { textContent: keyText(SC.pretty(k)) })));
    return v;
  }
  function buildHelp() {
    const card = $('#help .help-card');
    card.innerHTML = '<div class="help-head"><h2>도움말</h2><div class="seg"><button class="btn on" data-help="use">사용법</button><button class="btn" data-help="keys">단축키</button></div>' +
      '<input id="helpFind" type="search" placeholder="단축키 찾기" aria-label="단축키 찾기" spellcheck="false" hidden><button class="btn quiet icon close" aria-label="닫기">' + ICX + '</button></div>' +
      '<div class="help-body"><div id="helpUse"><ol class="steps"></ol><div class="help-cols"></div><div class="help-foot"></div></div><div id="helpKeys" hidden><div class="help-cols"></div><p class="help-none" hidden>찾는 단축키가 없어요. 다른 말로 찾아보세요.</p></div></div>';
    HELP_STEPS.forEach(([t, d], i) => { const li = el('li'); li.append(el('i', '', { textContent: i + 1 }), el('b', '', { textContent: t }), el('span', '', { textContent: d })); $('.steps', card).appendChild(li); });
    HELP_TIPS.forEach(([n, rows]) => $('#helpUse .help-cols').appendChild(helpGroup(n, rows.map((x) => helpRow(...x)))));
    const groups = new Map();
    SC.SHORTCUTS.forEach((s) => groups.set(s.group, [...(groups.get(s.group) || []), s]));
    groups.forEach((items, n) => $('#helpKeys .help-cols').appendChild(helpGroup(n, items.map((s) => helpRow(s.label, helpKeys(s))))));
    api.version().then((v) => { $('.help-foot', card).textContent = `버전 ${v}` + (state.update ? ` · 새 버전 ${state.update} 준비됨` : ''); });
    const find = $('#helpFind');
    const tab = (t) => {
      $$('[data-help]', card).forEach((b) => b.classList.toggle('on', b.dataset.help === t));
      $('#helpUse').hidden = t !== 'use'; $('#helpKeys').hidden = find.hidden = t !== 'keys';
      $('.help-body', card).scrollTop = 0;
      if (t === 'keys') find.focus();
    };
    $$('[data-help]', card).forEach((b) => b.addEventListener('click', () => tab(b.dataset.help)));
    $('.close', card).addEventListener('click', () => toggleHelp(false));
    find.addEventListener('input', () => {
      const q = find.value.replace(/\s/g, '').toLowerCase();
      let any = false;
      $$('#helpKeys .help-cols > div').forEach((g) => {
        const all = $('h3', g).textContent.replace(/\s/g, '').toLowerCase().includes(q);
        let n = 0;
        $$('.help-row', g).forEach((x) => { const ok = all || x.textContent.replace(/\s/g, '').toLowerCase().includes(q); x.hidden = !ok; if (ok) n++; });
        g.hidden = !n; any = any || !!n;
      });
      $('.help-none', card).hidden = any;
    });
  }
  const helpOpen = () => !$('#help').hidden;
  function toggleHelp(force) { const h = $('#help'); h.hidden = force === undefined ? !h.hidden : !force; if (h.hidden) focusWeb(); else h.focus(); }
  $('#help').addEventListener('click', (e) => { if (e.target.id === 'help') toggleHelp(false); });

  /* ───────────────────────── 동작(단축키 · 버튼 공통) ───────────────────────── */
  function stepBox(dir) {
    const list = L.sortedBoxes(state.cur);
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
    if (state.mode === 'view') leaveView();
    return true;
  };
  function removePage(i) {
    const pages = state.project.pages;
    releasePage(pages[i]); pages.splice(i, 1);
    state.sel = Math.min(i, pages.length - 1);
    renderStrip(); updatePanel(); autosave();
  }
  async function deletePageAt(i) {
    if (!confirm(`${i + 1}번째 페이지를 삭제할까요?`)) return;
    removePage(i);
    if (state.mode === 'view') { const n = state.project.pages.length; if (n) await enterView(Math.min(i, n - 1)); else leaveView(); }
  }
  const stepTab = (d) => { const n = state.tabs.length; if (n > 1) switchTab((state.tab + d + n) % n); };
  const digitOf = (combo) => parseInt(String(combo).slice(-1), 10);
  const setLayout = (v) => {
    state.defaultLayout = v; store.set('mm.layout', v);     // 다음 페이지부터 자동으로 이 위치
    if (state.cur.layout === v) { updatePanel(); return; }
    state.cur.layout = v; pushHist(); renderSheet();
    toast('설명칸 위치를 기억했어요. 다음 페이지도 이 위치로 시작해요');
  };
  /** 글씨 크기: 제목은 2px, 설명은 1px 씩 */
  function bump(field, delta, lo, hi, label) {
    const s = st(), v = clamp(s[field] + delta, lo, hi);
    if (v === s[field]) { toast(`${label}는 더 ${delta < 0 ? '줄일' : '키울'} 수 없어요 (${v})`, 'warn'); return; }
    s[field] = v;
    settingsChanged();
    toast(`${label} ${v}`);
  }
  const fmtBump = (dir) => { const c = fmtCur(); return c.si ? fmtItemSet(c.si, null, c.size + dir) : state.fmtTarget === 'title' ? bump('titleSize', dir * 2, L.TITLE_MIN, L.TITLE_MAX, '제목 글씨') : bump('noteMax', dir, L.NOTE_MIN, L.NOTE_MAX, '설명 글씨 최대'); };
  const fmtToggle = (key) => fmtSet({ [key]: !fmtCur().style[key] });

  const actions = {
    /* 웹페이지 · 탭 · 즐겨찾기 */
    capture,
    back: () => { const w = curWeb(); if (w.canGoBack()) w.goBack(); },
    forward: () => { const w = curWeb(); if (w.canGoForward()) w.goForward(); },
    reload: () => curWeb().reload(),
    home: () => go(START),
    favToggle: toggleFav,
    favJump: (combo) => { const f = state.favs[digitOf(combo) - 1]; if (f) go(f.url); else toast(`${digitOf(combo)}번째 즐겨찾기가 없어요`, 'warn'); },
    tabNew: () => { newTab(START); setTimeout(() => { urlInput.focus(); urlInput.select(); }, 60); },
    tabClose: () => closeTab(),
    tabNext: () => stepTab(1),
    tabPrev: () => stepTab(-1),
    tabJump: (combo) => { const i = digitOf(combo) - 1; if (i >= 0 && i < state.tabs.length) switchTab(i); else toast(`${i + 1}번째 탭이 없어요`, 'warn'); },
    tabRename: () => renameTab(),
    zoomOut: () => stepZoom(-1),
    zoomIn: () => stepZoom(1),
    zoomReset: () => setZoom(1),
    fullscreen: () => api.toggleFullscreen(),
    captureExternal: async () => {
      if (state.mode !== 'browse') return;
      const id = uid();
      toast('프로그램이 잠시 내려가요. 찍을 화면을 띄우고 F8 을 누르세요 (Esc 취소)');
      const r = await api.externalCapture(id).catch((e) => ({ error: e.message || String(e) }));
      if (r.cancelled) { toast('다른 화면 찍기를 취소했어요'); return; }
      if (r.error) { toast('다른 화면을 찍지 못했어요: ' + r.error, 'err'); return; }
      flash(); startPageFromImage(id, r);
    },
    importImage: async () => {
      const files = await api.pickImages();
      await addImages(files.map((f) => async () => new Blob([await api.readPicked(f.path)])));
    },
    pasteImage: async () => {
      let blob = null;      // Win+Shift+S 등 다른 캡처 도구로 복사한 그림도 붙여넣을 수 있다
      try {
        for (const it of await navigator.clipboard.read()) { const t = it.types.find((x) => /^image\//.test(x)); if (t) { blob = await it.getType(t); break; } }
      } catch (e) { /* 권한 없음 · 비어 있음 → 아래 안내 */ }
      if (!blob) { toast('클립보드에 그림이 없어요. Win+Shift+S 등으로 먼저 화면을 복사하세요', 'warn'); return; }
      await addImages([blob]);
    },
    urlFocus: () => { urlInput.focus(); urlInput.select(); },
    /* 완성된 페이지 */
    prevPage: () => stepPage(-1),
    nextPage: () => stepPage(1),
    editPage: () => { if (state.sel >= 0) enterEdit(state.project.pages[state.sel], state.sel); else toast('왼쪽에서 수정할 페이지를 먼저 고르세요 (Ctrl+PgUp / PgDn)', 'warn'); },
    movePageLeft: () => movePage(-1),
    movePageRight: () => movePage(1),
    deletePage: () => { if (state.sel >= 0) deletePageAt(state.sel); },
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
      toast(`${state.sel + 1}번째 페이지로 쌓였어요`, 'ok');
    },
    cancel: () => {
      if (state.mode !== 'edit') return;
      if (editDirty() && !confirm('편집한 내용을 버리고 웹페이지로 돌아갈까요?')) return;
      leaveEdit();
    },
    deleteBox: () => {
      const p = state.cur, si = selItem();
      if (!si) { toast('삭제할 칸·글상자·화살표·메모를 먼저 선택하세요', 'warn'); return; }
      if (si.kind === 'box') {
        const sequential = p.boxes.map((b) => b.num).sort((a, b) => a - b).every((n, i) => n === i + 1);
        p.boxes = p.boxes.filter((b) => b.id !== si.o.id);
        if (sequential) L.sortedBoxes(p).forEach((b, i) => { b.num = i + 1; });
      } else if (si.kind === 'memo') p.memos = p.memos.filter((m) => m.id !== si.o.id);
      else p.items = p.items.filter((i) => i.id !== si.o.id);
      state.selBox = null; pushHist(); renderSheet();
    },
    undo: () => restore(state.hist.idx - 1),
    redo: () => restore(state.hist.idx + 1),
    renumber: () => { L.sortedBoxes(state.cur).forEach((b, i) => { b.num = i + 1; }); pushHist(); renderSheet(); toast('번호를 1번부터 다시 매겼어요', 'ok'); },
    color: () => {
      const si = selItem(), nx = cycle(L.COLORS, si && si.o.color ? si.o.color : state.color);
      state.color = nx;
      if (si && si.kind !== 'memo') { si.o.color = nx; pushHist(); renderSheet(); } else { updatePanel(); toast('다음에 그리는 것부터 이 색을 써요'); }
    },
    boxNumber: () => { const i = $(`.note[data-id="${state.selBox}"] .numin`, sheet); if (i) { i.focus(); i.select(); } else toast('번호를 고칠 칸을 먼저 선택하세요', 'warn'); },
    nextBox: () => stepBox(1),
    prevBox: () => stepBox(-1),
    pageTitle: () => { const t = $('.sh-title', sheet); if (t) { t.focus(); t.select(); } },
    toolBox: () => setTool('box'),
    toolLabel: () => setTool(state.tool === 'label' ? 'box' : 'label'),
    toolArrow: () => setTool(state.tool === 'arrow' ? 'box' : 'arrow'),
    addMemo: () => {
      const m = { id: uid(), text: '', color: L.MEMO_COLOR };
      state.cur.memos.push(m); state.selBox = m.id;
      pushHist(); renderSheet({ focusNote: m.id });
    },
    fmtSymbols: () => toggleSym(),
    /* 카드 보기 (한 번 클릭) */
    viewEdit: () => {
      if (state.mode !== 'view') return;
      state.hist = { stack: [snapshot()], idx: 0 };
      setMode('edit'); renderSheet(); sheetHost.focus();
    },
    viewClose: () => leaveView(),
    viewPrev: () => enterView(Math.max(0, state.curIndex - 1)),
    viewNext: () => enterView(Math.min(state.project.pages.length - 1, state.curIndex + 1)),
    viewDelete: () => deletePageAt(state.curIndex),
    noteNarrower: () => adjustNoteSize(-1),
    noteWider: () => adjustNoteSize(1),
    layoutBelow: () => setLayout('below'),
    layoutLeft: () => setLayout('left'),
    layoutRight: () => setLayout('right'),
    /* 글씨 모양 (편집 중, 제목/설명 중 지금 대상) */
    fmtTitle: () => setFmtTarget('title'),
    fmtNote: () => setFmtTarget('note'),
    fmtItem: () => setFmtTarget('item'),
    fmtReset: () => {
      const si = fmtItem();
      if (!si) { toast('되돌릴 글상자 · 참고 칸 · 설명칸을 먼저 선택하세요', 'warn'); return; }
      delete si.o.ts;
      if (si.kind === 'label') si.o.fs = labelDefaultFs(state.lo.img.scale); else delete si.o.fs;
      fmtItemSet(si, null);
      toast('이 칸의 글씨를 기본 모양으로 되돌렸어요');
    },
    fmtFont: () => fmtSet({ font: cycle(L.FONTS.map((f) => f.id), fmtCur().style.font) }),
    fmtSmaller: () => fmtBump(-1),
    fmtBigger: () => fmtBump(1),
    fmtBold: () => fmtToggle('bold'),
    fmtItalic: () => fmtToggle('italic'),
    fmtUnderline: () => fmtToggle('underline'),
    fmtStrike: () => fmtToggle('strike'),
    fmtColor: () => fmtSet({ color: cycle(L.TEXT_COLORS, fmtCur().style.color) }),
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
    styleBg: (combo) => { const p = BG_PRESETS[digitOf(combo) - 1]; if (p) setBg(p[1]); },
    styleBgCustom: () => { const c = $('#bgCustom'); c.value = st().bgColor.toLowerCase(); c.click(); },
    styleBgImage: () => $('#fileBg').click(),
    styleBgImageClear: () => { if (st().bgImage) { setImageSetting('bgImage', ''); toast('배경 그림을 지웠어요'); } },
    styleWmText: () => { const t = $('#wmText'); t.focus(); t.select(); },
    styleLogo: () => $('#fileLogo').click(),
    styleLogoClear: () => { if (st().wmLogo.src) { state.project.settings.wmLogo.src = ''; settingsChanged(); toast('로고를 지웠어요'); } },
    styleLogoOriginal: async () => {
      if (!st().wmLogo.src) { toast('먼저 로고 그림을 골라 주세요 (L)', 'warn'); return; }
      const n = await naturalSize(st().wmLogo.src);
      state.project.settings.wmLogo.w = Math.min(n.w, 2000); settingsChanged();
      toast(`로고를 원본 크기(${n.w}×${n.h}px)로 맞췄어요`);
    },
    styleTextColor: () => { state.project.settings.wmTxt.color = cycle(L.TEXT_COLORS, st().wmTxt.color); settingsChanged(); },
    stylePos: async () => {            // 선택한(마지막으로 끌거나 입력한) 워터마크를 모서리로
      const items = await wmItems(st()), it = items.find((i) => i.kind === (state.wmSel === 'text' ? 'text' : 'logo')) || items[0];
      if (!it) { toast('먼저 로고나 글씨를 넣어 주세요', 'warn'); return; }
      const i = (state.wmPosI[it.kind] = (state.wmPosI[it.kind] + 1) % WM_POS.length), r = L.watermarkRect(WM_POS[i][0], it.w, it.h), o = wmOf(it.kind);
      o.x = Math.round(r.x); o.y = Math.round(r.y); settingsChanged();
      toast(`${it.kind === 'logo' ? '로고' : '글씨'}를 ${WM_POS[i][1]}로 옮겼어요`);
    },
    /* 종료 확인 */
    quitSave: async () => {
      try {
        if (editDirty()) await actions.done();
        if (await saveProjectFile()) api.closeNow();
        else toast('저장을 취소해서 끝내지 않았어요', 'warn');
      } catch (e) { toast('저장하지 못했어요: ' + (e.message || e), 'err'); }
    },
    quitDiscard: () => api.closeNow(),
    quitCancel: () => openDialog('quit', false),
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
    toggleTheme: () => { const t = window.__theme.cycle(); syncTheme(); toast({ auto: '화면 색상: 자동 (Windows 설정을 따라가요)', light: '화면 색상: 밝게', dark: '화면 색상: 어둡게' }[t]); },
    sheetWide: () => setSheet('wide'),
    sheetA4: () => setSheet('a4x2'),
    exportPdf: () => guardBrowse() && doExport('pdf', 'PDF'),
    exportPptx: () => guardBrowse() && doExport('pptx', 'PPT'),
    exportHwpx: () => guardBrowse() && doExport('hwpx', '한글(HWPX)'),
    save: async () => {
      if (!guardBrowse()) return;
      busy(true, '저장하는 중…');
      try {
        const f = await saveProjectFile();
        busy(false);
        if (f) toast('작업을 저장했어요: ' + f, 'ok', { label: '폴더 열기', fn: () => api.reveal(f) });
      } catch (e) { busy(false); toast('저장하지 못했어요: ' + (e.message || e), 'err'); }
    },
    open: async () => {
      if (!guardBrowse()) return;
      if (state.project.pages.length && !confirm('지금 작업 대신 파일을 불러올까요? (저장하지 않은 내용은 사라져요)')) return;
      try {
        const json = await api.openProject();
        if (json) { busy(true, '불러오는 중…'); await loadProject(json, { workspace: true }); busy(false); autosave(); state.dirty = false; toast('작업을 불러왔어요', 'ok'); }
      } catch (e) { busy(false); toast('불러오지 못했어요: ' + (e.message || e), 'err'); }
    },
    newProject: () => {
      if (!guardBrowse()) return;
      if (state.project.pages.length && !confirm('새 매뉴얼을 시작할까요? (저장하지 않은 내용은 사라져요)')) return;
      state.project.pages.forEach(releasePage);
      state.project = { name: '새 매뉴얼', pages: [], settings: sanitizeSettings(st()) };   // 글씨·배경·워터마크 설정은 그대로 이어간다
      state.sel = -1; state.lastTitle = '';
      $('#manualTitle').value = state.project.name;
      renderStrip(); updatePanel(); autosave(); state.dirty = false;
    },
    manualTitle: () => { const t = $('#manualTitle'); t.focus(); t.select(); },
    help: () => toggleHelp(),
  };

  function setTool(t) {
    state.tool = t; updatePanel();
    if (t === 'label') toast('화면을 드래그해 글상자를 그리세요 (클릭만 해도 만들어져요). → ✔ 같은 기호는 위쪽 「기호」에 있어요');
    else if (t === 'arrow') toast('화면에서 시작점부터 끝점(화살표 머리 쪽)까지 드래그하세요');
  }
  /* ── 기호 넣기: 화살표 · 별 · 체크 등 (→ 는 키보드로 '->' 만 쳐도 바뀌어요) ── */
  const SYMBOLS = '← → ↑ ↓ ↔ ↕ ↖ ↗ ↘ ↙ ⇦ ⇨ ⇧ ⇩ ➜ ➔ ▶ ◀ ▲ ▼ ★ ☆ ✔ ✖ ※ ● ○ ■ □ ◆ ① ② ③ ④ ⑤ ❶ ❷ ❸ ♥ ☞ ⚠ ⓘ'.split(' ');
  const AUTO_SYMBOLS = [['<=>', '⇔'], ['->', '→'], ['<-', '←'], ['=>', '⇒']];
  function autoSymbols(ta) {
    const pos = ta.selectionStart, before = ta.value.slice(0, pos);
    const hit = AUTO_SYMBOLS.find(([a]) => before.endsWith(a));
    if (hit) ta.setRangeText(hit[1], pos - hit[0].length, pos, 'end');
  }
  function buildSymMenu() {
    const m = $('#symMenu');
    SYMBOLS.forEach((ch) => { const b = el('button', 'sym', { textContent: ch, type: 'button', title: ch }); b.addEventListener('click', () => insertSymbol(ch)); m.appendChild(b); });
    m.addEventListener('mousedown', (e) => e.preventDefault());       // 글 쓰던 칸의 커서를 유지
  }
  function toggleSym(force) {
    const m = $('#symMenu'), open = force === undefined ? m.hidden : force;
    m.hidden = !open;
    if (open) { const r = $('[data-act="fmtSymbols"]').getBoundingClientRect(); m.style.left = Math.max(8, Math.min(r.left, innerWidth - 400)) + 'px'; m.style.top = r.bottom + 6 + 'px'; }
  }
  function insertSymbol(ch) {
    const f = state.lastField;
    if (!f || !f.isConnected) { toast('먼저 글을 쓸 칸(제목 · 설명 · 글상자)을 눌러 주세요', 'warn'); return; }
    f.focus();
    const a = f.selectionStart == null ? f.value.length : f.selectionStart, b = f.selectionEnd == null ? a : f.selectionEnd;
    f.setRangeText(ch, a, b, 'end');
    f.dispatchEvent(new Event('input', { bubbles: true }));
  }
  document.addEventListener('focusin', (e) => { const t = e.target; if (t.matches && t.matches('.ntext, .label textarea, .sh-title')) state.lastField = t; });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#symMenu, [data-act="fmtSymbols"]')) toggleSym(false); });
  /* 그림 파일을 창에 끌어다 놓으면 페이지로 만든다 */
  document.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    const all = e.dataTransfer ? [...e.dataTransfer.files] : [];
    if (!all.length) return;
    e.preventDefault();
    const fl = all.filter((f) => /^image\//.test(f.type));
    if (!fl.length) toast('그림 파일(PNG · JPG 등)만 끌어다 놓을 수 있어요', 'warn');
    else if (state.mode !== 'browse') toast('그림을 페이지로 만들려면 먼저 웹페이지 화면으로 돌아오세요 (완료 또는 취소)', 'warn');
    else addImages(fl);
  });

  /* ── 작업 환경(탭 · 주소 · 즐겨찾기 · 설정)을 저장 파일에 같이 담아, 불러오면 이어서 쓸 수 있게 ── */
  const getWorkspace = () => ({
    tabs: state.tabs.map((t) => ({ url: isWebUrl(t.url) ? t.url : '', name: t.name, title: t.title })), tab: state.tab,
    favs: state.favs.map((f) => ({ ...f })), layout: state.defaultLayout, reuseTitle: state.reuseTitle, autoNum: state.autoNum, zoom: state.zoom, thumbW: state.thumbW,
  });
  function applyWorkspace(w) {
    if (!w || typeof w !== 'object') return;
    if (Array.isArray(w.tabs) && w.tabs.length) {
      state.tabs.forEach((t) => { if (t.el) t.el.remove(); });
      state.tabs = [];
      w.tabs.slice(0, 12).forEach((t) => newTab(isWebUrl(t && t.url) ? t.url : START, (t && t.name) || '', false, (t && t.title) || ''));
      switchTab(Number.isInteger(w.tab) ? w.tab : 0);
    }
    if (Array.isArray(w.favs)) { state.favs = w.favs.filter((f) => f && isWebUrl(f.url)).map((f) => ({ name: String(f.name || '').slice(0, 30), url: f.url })).slice(0, 30); saveFavs(); renderFavs(); }
    if (['below', 'left', 'right'].includes(w.layout)) { state.defaultLayout = w.layout; store.set('mm.layout', w.layout); }
    if (typeof w.reuseTitle === 'boolean') { state.reuseTitle = w.reuseTitle; store.set('mm.reuseTitle', w.reuseTitle ? '1' : '0'); }
    if (typeof w.autoNum === 'boolean') { state.autoNum = w.autoNum; store.set('mm.autoNum', w.autoNum ? '1' : '0'); }
    if (ZOOMS.includes(w.zoom)) { state.zoom = w.zoom; store.set('mm.zoom', String(w.zoom)); applyZoom(); }
    if (Number.isFinite(w.thumbW)) setThumbW(w.thumbW);
    updatePanel();
  }

  /* ── 제목 이어쓰기 ── */
  /** 새로 캡처한 페이지의 제목: 이전 제목 이어쓰기가 켜져 있으면 직전 제목 (+ 번호 자동 증가) */
  function nextTitle() {
    const t = state.lastTitle || '';
    if (!state.reuseTitle || !t) return '';
    if (!state.autoNum) return t;
    const m = t.match(/^(.*?)\s*\((\d+)\)\s*$/);
    return m ? `${m[1]} (${+m[2] + 1})` : `${t} (2)`;
  }
  function toggle(key, storeKey, label) {
    state[key] = !state[key];
    store.set(storeKey, state[key] ? '1' : '0');
    const c = state.cur;
    if (state.mode === 'edit' && c && state.curIndex < 0 && !c.title) {      // 편집 중인 새 페이지의 제목이 비어 있으면 바로 채워 준다
      c.title = nextTitle();
      const t = $('.sh-title', sheet); if (t) t.value = c.title;
    }
    updatePanel();
    toast(`${label}: ${state[key] ? '켜짐' : '꺼짐'}`, state[key] ? 'ok' : '');
  }

  function run(id, combo) {
    const fn = actions[id];
    if (!fn) return;
    try { const r = fn(combo); if (r && r.catch) r.catch((e) => toast(String(e.message || e), 'err')); } catch (e) { toast(String(e.message || e), 'err'); }
  }

  const KEEP_MENU = ['sheetWide', 'sheetA4', 'toggleTheme', 'thumbSmaller', 'thumbBigger'];
  /* 버튼 클릭 — 포커스를 빼앗지 않도록 mousedown 은 막는다 */
  ['#topbar', '#panel', '#toolbar', '#strip', '#tabbar', '#fmtbar', '#dock', '.menu'].forEach((sel) => $$(sel).forEach((x) => x.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); })));
  document.addEventListener('click', (e) => {
    const m = e.target.closest('[data-menu]');
    if (m) { hideTip(); openMenu(m.getAttribute('aria-expanded') === 'true' ? null : m.dataset.menu); return; }
    const b = e.target.closest('[data-act]');
    if (!b || b.classList.contains('off')) return;
    if (b.closest('.menu') && !KEEP_MENU.includes(b.dataset.act)) openMenu(null);      // 종이 · 색상처럼 바로 이어서 고르는 것은 메뉴를 열어 둔다
    run(b.dataset.act);
  });

  /* 키보드 */
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const inField = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (e.key === 'Alt') { if (!e.repeat) showKeys(true); e.preventDefault(); return; }
    if (menuOpen() && e.key === 'Escape') { openMenu(null); e.preventDefault(); return; }
    if (helpOpen() && (e.key === 'Escape' || e.key === 'F1')) { toggleHelp(false); e.preventDefault(); return; }
    const ev = { key: e.key, code: e.code, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey };
    const id = SC.find(ev, state.dialog || state.mode, inField);
    if (!id) return;
    openMenu(null);
    if ((id === 'cancel' || id === 'styleClose') && inField) { t.blur(); e.preventDefault(); return; }   // 입력칸에서는 Esc 로 먼저 빠져나온다
    e.preventDefault();
    if (e.repeat && !['undo', 'redo', 'nextBox', 'prevBox', 'nextPage', 'prevPage', 'tabNext', 'tabPrev'].includes(id)) return;
    run(id, SC.combo(ev));
  }, true);
  window.addEventListener('keyup', (e) => { if (e.key === 'Alt') showKeys(false); }, true);
  window.addEventListener('blur', () => { showKeys(false); hideTip(); });
  window.addEventListener('mousemove', (e) => { if (!e.altKey && document.body.classList.contains('keys-on')) showKeys(false); });      // 떼는 신호를 놓쳐도 남지 않게
  api.onAlt(showKeys);                                 // 웹페이지 안에 커서가 있을 때
  api.onShortcut((id, combo) => { showKeys(false); openMenu(null); run(id, combo); });
  api.onBeforeClose(askQuit);
  /* 자동 업데이트: 새 버전이 준비되면 알리고, 누르면 지금 작업을 저장한 뒤 다시 시작해서 설치한다 */
  api.onUpdate(async (kind, v) => {
    if (kind === 'available') { toast(`새 버전 ${v} 을(를) 받고 있어요 (계속 쓰셔도 돼요)`); return; }
    state.update = v;
    toast(`새 버전 ${v} 이(가) 준비됐어요`, 'ok', { label: '지금 다시 시작해서 업데이트', fn: async () => { state.dirty = true; await api.autosaveWrite(projectJson()).catch(() => {}); api.installUpdate(); } });
  });
  api.onDataDir((info) => { showDataDir(info.dir); if (info.note) toast(info.note, 'warn'); });      // 저장 폴더를 쓸 수 없게 돼서 다른 곳으로 옮겼을 때

  $('#manualTitle').addEventListener('input', (e) => {
    state.project.name = e.target.value || '새 매뉴얼';
    autosave();
    const f = $('.sh-foot span', sheet); if (f) f.textContent = state.project.name;
  });
  $('#manualTitle').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); });

  /* ───────────────────────── 시작 ───────────────────────── */
  buildHelp();
  syncTheme();
  buildSwatches();
  buildFontSelect();
  labelKeys();
  applyThumbSize();
  const hadTabs = !!store.get('mm.tabs');
  restoreTabs();
  renderFavs();
  buildSymMenu();
  applyZoom();
  updatePanel();
  renderStrip();
  api.setMode('browse');
  (async () => {              // 저장 위치를 확인하고, 이전 작업이 있으면 불러온다 (두 알림은 하나로 합쳐서 경고가 사라지지 않게)
    let info = { dir: '', note: '' }, count = 0;
    try { info = await api.dataInfo(); showDataDir(info.dir); } catch (e) { /* 표시만 못 함 */ }
    try {
      const j = await api.autosaveRead();
      if (j) {
        const d = JSON.parse(j);
        if (d.pages && d.pages.length) { await loadProject(j, { workspace: !hadTabs }); state.dirty = false; count = d.pages.length; }
      }
    } catch (e) { /* 자동 저장본이 깨졌으면 무시 */ }
    state.ready = true;
    const restored = count ? `이전 작업 ${count}장을 불러왔어요 (새로 시작: Ctrl+N)` : '';
    if (info.note) toast(info.note + (restored ? ' · ' + restored : ''), 'warn');
    else if (restored) toast(restored);
  })();

  // 테스트/디버그용
  window.__mm = { loadProject, applyWorkspace, getWorkspace, enterView, state, run, actions, buildExportModel, setImageSetting, applyLogo, settingsChanged, layoutOf, ensureImage, projectJson, askQuit, showKeys, openMenu };
})();
