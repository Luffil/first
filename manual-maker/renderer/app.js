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
  const WM_SIZE = ['', '작게', '보통', '크게'];
  const WM_OPS = [0.15, 0.25, 0.35, 0.5, 0.7];

  function sanitizeText(t, bold) {
    const d = L.defaultTextStyle(bold); t = t || {};
    return {
      font: L.FONTS.some((f) => f.id === t.font) ? t.font : d.font,
      bold: t.bold === undefined ? d.bold : !!t.bold, italic: !!t.italic, underline: !!t.underline, strike: !!t.strike,
      color: L.TEXT_COLORS.includes(t.color) ? t.color : (/^#[0-9a-f]{6}$/i.test(t.color) ? t.color.toUpperCase() : ''),
    };
  }
  function sanitizeSettings(s) {
    s = s || {};
    const n = (v, lo, hi, d) => (Number.isFinite(+v) && v !== '' && v != null ? clamp(Math.round(+v), lo, hi) : d);
    const img = (v) => (typeof v === 'string' && /^data:image\//.test(v) && v.length < 6e6 ? v : '');
    return {
      titleSize: n(s.titleSize, L.TITLE_MIN, L.TITLE_MAX, L.TITLE_DEFAULT),
      noteMax: n(s.noteMax, L.NOTE_MIN, L.NOTE_MAX, L.NOTE_DEFAULT),
      titleStyle: sanitizeText(s.titleStyle, true),
      noteStyle: sanitizeText(s.noteStyle, false),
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
    dialog: null,                                                   // 'style' (배경·워터마크) | 'quit' (종료 확인) | null
    project: { name: '새 매뉴얼', pages: [], settings: loadSettingsPref() },
    dirty: false,                                                   // 마지막 저장(Ctrl+S) 이후 바뀐 게 있는지
    defaultLayout: store.get('mm.layout') || 'below',               // 마지막에 고른 설명칸 위치 → 새 페이지에도 자동 적용
    reuseTitle: store.get('mm.reuseTitle') === '1',                  // 이전 페이지 제목 이어쓰기
    autoNum: store.get('mm.autoNum') === '1',                        // 제목 뒤 (번호) 자동 올리기
    lastTitle: '',
    fmtTarget: 'note',                                              // 글씨 모양 막대가 바꾸는 대상: 'title' | 'note'
    tabs: [], tab: 0, favs: [],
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
  const focusWeb = () => { if (state.mode === 'browse' && !state.dialog) setTimeout(() => { try { curWeb().focus(); } catch (e) { /* 아직 준비 전 */ } }, 30); };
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
    inlineEdit($('.ttl', d), t.name || t.title || '', '탭 이름 (예: 은행)', (v) => { if (v !== null) t.name = v; renderTabs(); saveTabs(); focusWeb(); });
  }
  function saveTabs() {
    store.set('mm.tabs', JSON.stringify(state.tabs.map((t) => ({ url: isWebUrl(t.url) ? t.url : '', name: t.name, title: t.title }))));
    store.set('mm.tab', String(state.tab));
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
  const saveFavs = () => store.set('mm.favs', JSON.stringify(state.favs));
  const favIndex = (url) => state.favs.findIndex((f) => sameUrl(f.url, url));

  function renderFavStar() {
    const t = curTab(), on = !!t && isWebUrl(t.url) && favIndex(t.url) >= 0, b = $('#favStar');
    b.classList.toggle('on', on);
    $('span', b).textContent = on ? '★' : '☆';
  }
  function renderFavs() {
    const bar = $('#favbar'), box = $('#favs');
    bar.hidden = !state.favs.length;
    box.innerHTML = '';
    state.favs.forEach((f, i) => {
      const d = el('div', 'fav', { title: `${f.name}\n${f.url}\n클릭: 이 탭에서 열기 · Ctrl+클릭: 새 탭 · 더블클릭: 이름 바꾸기 · Alt+${i + 1}` });
      const x = el('span', 'x', { textContent: '✕', title: '즐겨찾기에서 빼기' });
      x.addEventListener('click', (e) => { e.stopPropagation(); state.favs.splice(i, 1); saveFavs(); renderFavs(); });
      d.append(el('span', 'no', { textContent: i + 1 }), el('span', 'ttl', { textContent: f.name }), x);
      d.addEventListener('click', (e) => (e.ctrlKey ? newTab(f.url) : go(f.url)));
      d.addEventListener('auxclick', (e) => { if (e.button === 1) newTab(f.url); });
      d.addEventListener('dblclick', () => inlineEdit($('.ttl', d), f.name, '즐겨찾기 이름', (v) => { if (v) { f.name = v.slice(0, 30); saveFavs(); } renderFavs(); }));
      box.appendChild(d);
    });
    renderFavStar();
    queueFitPanel();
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
  function updateFmtBar() {
    const s = st()[textStyleKey(state.fmtTarget)];
    $$('[data-act="fmtTitle"], [data-act="fmtNote"]').forEach((b) => b.classList.toggle('on', b.dataset.act === (state.fmtTarget === 'title' ? 'fmtTitle' : 'fmtNote')));
    $('#fmtFontSel').value = s.font;
    $('#fmtSize').textContent = state.fmtTarget === 'title' ? st().titleSize : st().noteMax;
    [['fmtBold', 'bold'], ['fmtItalic', 'italic'], ['fmtUnderline', 'underline'], ['fmtStrike', 'strike']].forEach(([a, k]) => $(`[data-act="${a}"]`).classList.toggle('on', s[k]));
    $('#fmtColorSw').style.background = s.color || '';
  }
  function fmtSet(patch) {
    Object.assign(st()[textStyleKey(state.fmtTarget)], patch);
    settingsChanged();
  }
  const setFmtTarget = (t) => { if (state.fmtTarget !== t) { state.fmtTarget = t; updateFmtBar(); } };

  /* 설명칸 높이는 실제 글꼴로 재서 정한다 (편집 화면 · PDF · PPT · HWPX 가 같은 크기) */
  const measureEl = $('#measure'), measureCache = new Map();
  function domMeasure(text, fs, w) {
    const n = st().noteStyle, key = `${n.font}|${n.bold}|${n.italic}|${fs}|${Math.round(w)}|${text}`;
    let h = measureCache.get(key);
    if (h === undefined) {
      // PowerPoint · 한글은 줄바꿈이 브라우저와 조금 달라서, 글줄 폭을 4% 좁게 잡아 칸에 여유를 둔다
      measureEl.style.cssText = `width:${w * 0.96}px;font-size:${fs}px;font-family:${L.fontOf(n.font).css};font-weight:${n.bold ? 700 : 400};font-style:${n.italic ? 'italic' : 'normal'}`;
      measureEl.textContent = text.endsWith('\n') ? text + '\u200b' : text;
      h = measureEl.offsetHeight;
      if (measureCache.size > 1500) measureCache.clear();
      measureCache.set(key, h);
    }
    return h;
  }
  const layoutOf = (page, extra) => L.layoutPage(page, { noteMax: st().noteMax, measure: domMeasure, ...extra });

  /* ───────────────────────── 그림 만들기 (내보내기 · 썸네일 · 워터마크) ───────────────────────── */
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

  const wmCache = new Map();
  /** 로고 그림 + 글씨를 한 장의 투명 PNG 로 (진하기까지 구워 넣음). 크기는 1280×720 기준 px */
  function makeWatermark(s) {
    if (!s.wmText && !s.wmImage) return Promise.resolve(null);
    const dark = L.textColors(s.bgColor).dark;
    const key = [s.wmText, s.wmImage.length, s.wmImage.slice(-24), s.wmSize, s.wmOpacity, s.wmPos === 'c', dark].join('|');
    if (wmCache.has(key)) return wmCache.get(key);
    const p = (async () => {
      const hL = [0, 26, 40, 60][s.wmSize] * (s.wmPos === 'c' ? 2 : 1), S = 2;
      const logo = s.wmImage ? await loadDataImg(s.wmImage) : null;
      const lw = logo ? Math.min(hL * (logo.naturalWidth / logo.naturalHeight), hL * 6) : 0;
      const font = `800 ${hL * 0.5 * S}px ${L.FONT}`;
      const m = document.createElement('canvas').getContext('2d');
      m.font = font;
      const tw = s.wmText ? m.measureText(s.wmText).width / S : 0, gap = lw && tw ? hL * 0.25 : 0;
      const wL = Math.ceil(lw + gap + tw) + 2;
      const c = document.createElement('canvas');
      c.width = wL * S; c.height = hL * S;
      const g = c.getContext('2d');
      g.globalAlpha = s.wmOpacity;
      if (logo) g.drawImage(logo, 0, 0, lw * S, hL * S);
      if (tw) { g.font = font; g.fillStyle = dark ? '#FFFFFF' : '#1F2937'; g.textBaseline = 'middle'; g.fillText(s.wmText, (lw + gap) * S, hL * S / 2); }
      return { image: c.toDataURL('image/png'), w: wL, h: hL };
    })();
    wmCache.set(key, p);
    if (wmCache.size > 12) wmCache.delete(wmCache.keys().next().value);
    return p;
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
    state.mode = m;
    $('#app').dataset.mode = m;
    api.setMode(m);
    renderStrip();
    updatePanel();
    if (m === 'browse') focusWeb();
  }

  /* ───────────────────────── 위쪽 페이지 줄 (카드 크기는 끌어서 / 버튼으로) ───────────────────────── */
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
  (() => {                                   // 아래쪽 손잡이를 위아래로 끌어 크기를 자유롭게 (16:9 카드라 세로 1px ≈ 가로 1.6px)
    const grip = $('#stripGrip');
    let drag = null;
    grip.addEventListener('pointerdown', (e) => { drag = { y: e.clientY, w: state.thumbW }; grip.classList.add('drag'); grip.setPointerCapture(e.pointerId); e.preventDefault(); });
    grip.addEventListener('pointermove', (e) => { if (drag) setThumbW(drag.w + (e.clientY - drag.y) * 1.6, false); });
    const end = () => { if (!drag) return; drag = null; grip.classList.remove('drag'); store.set('mm.thumbW', String(state.thumbW)); };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
    grip.addEventListener('dblclick', () => setThumbW(THUMB_DEFAULT));
  })();

  // 카드 요소는 페이지마다 한 번만 만들고 다시 쓴다 (선택만 바뀔 때 그림을 다시 그리지 않음)
  const thumbEls = new Map();
  function buildThumb(id) {
    const t = el('div', 'thumb', { title: '클릭하면 이 페이지를 다시 수정합니다' });
    const tb = el('div', 'tbox'); tb.appendChild(el('img', '', { draggable: false }));
    t.append(tb, el('div', 'tno'), el('div', 'ttl'));
    t.addEventListener('click', () => {
      if (state.mode === 'edit') { toast('지금 편집 중인 페이지를 먼저 완료(Ctrl+Enter)하거나 취소(Esc)하세요', 'warn'); return; }
      const i = state.project.pages.findIndex((p) => p.id === id);
      if (i >= 0) { state.sel = i; enterEdit(state.project.pages[i], i); }
    });
    return t;
  }
  function renderStrip() {
    const box = $('#thumbs'), pages = state.project.pages;
    const empty = $('.empty', box);
    if (!pages.length && !empty) box.appendChild(el('div', 'empty', { textContent: '아직 만든 페이지가 없어요. 웹페이지에서 Insert 키를 눌러 첫 화면을 캡처해 보세요. (완성된 페이지가 여기에 왼쪽부터 쌓입니다)' }));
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
      ttl.textContent = p.title || '(제목 없음)'; ttl.classList.toggle('none', !p.title);
      t.classList.toggle('sel', i === state.sel);
      t.classList.toggle('editing', state.mode === 'edit' && i === state.curIndex);
      if (box.children[i] !== t) box.insertBefore(t, box.children[i] || null);
    });
    $('#pageCount').textContent = pages.length ? `완성된 페이지 ${pages.length}장` : '';
    const s = $('.thumb.sel', box);
    if (s) s.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  /* ───────────────────────── 캡처 → 편집 시작 ───────────────────────── */
  const PAGE_KEYS = ['id', 'title', 'layout', 'cols', 'noteW', 'noteH', 'imgW', 'imgH', 'boxes'];     // 저장되는 값 (그림은 따로 파일로)
  const pick = (p, keys) => { const o = {}; keys.forEach((k) => { if (p[k] !== undefined) o[k] = p[k]; }); return o; };
  /** 편집용 사본: 칸만 새로 복사하고, 그림(Blob)은 같은 것을 가리킨다 (복사 없음) */
  const copyPage = (p) => ({ ...pick(p, [...PAGE_KEYS, 'img', 'blob', 'unsaved']), boxes: (p.boxes || []).map((b) => ({ ...b })) });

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
    const page = { id, title: nextTitle(), layout: state.defaultLayout, imgW: r.width, imgH: r.height, boxes: [] };
    setPageBlob(page, new Blob([r.png], { type: 'image/png' }));
    if (!r.saved) {            // 이미지 파일을 저장하지 못했어도 캡처는 계속한다 — 나중에 다시 저장해 보고, 안 되면 Ctrl+S 파일에 그림까지 담긴다
      page.unsaved = true;
      toast(`캡처는 됐지만 이미지를 저장 폴더에 쓰지 못했어요 (${r.saveError}). 저장 폴더를 바꿔 보세요 (Ctrl+Shift+D). 그동안은 Ctrl+S 로 저장하면 그림까지 파일에 담겨요`, 'warn');
    } else if (r.fallback) {
      toast(`저장 폴더에 이미지를 쓰지 못해 프로그램 폴더에 대신 저장했어요 (${r.primaryError}). 저장 폴더를 확인해 주세요 (Ctrl+Shift+D)`, 'warn');
    }
    enterEdit(page, -1);
    if (r.saved && !r.fallback) toast('캡처 완료! 화면을 드래그해서 네모칸을 그리세요 (번호는 자동으로 붙어요)', 'ok');   // 경고가 있으면 위의 경고 알림을 남긴다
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
  function leaveEdit() {
    const c = state.cur;
    if (c && state.curIndex < 0 && !state.project.pages.some((p) => p.id === c.id)) { releasePage(c); state.cur = null; gcImages(); }   // 버린 새 캡처
    state.cur = null; state.curIndex = -1; state.selBox = null;
    setMode('browse');
  }

  /* ───────────────────────── 편집 기록(되돌리기) ───────────────────────── */
  const snapshot = () => JSON.stringify({ title: state.cur.title, layout: state.cur.layout, cols: state.cur.cols, noteW: state.cur.noteW, noteH: state.cur.noteH, boxes: state.cur.boxes });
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
    const k = Math.max(0.2, Math.min(w / L.W, h / L.H));
    state.k = k;
    sheetScale.style.width = L.W * k + 'px';
    sheetScale.style.height = L.H * k + 'px';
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
    sheet.appendChild(wrap);
    bindDraw(wrap);

    L.sortedBoxes(p).forEach((b) => sheet.appendChild(buildNote(b)));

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
    if (opts.focusNote) focusNote(opts.focusNote);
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
    lo.notes.forEach((n) => {
      const d = $(`.note[data-id="${n.id}"]`, sheet);
      if (!d) return;
      d.style.setProperty('--c', n.color);
      px(d, n);
      const ta = $('.ntext', d);
      px(ta, { x: 50, y: 6, w: n.textRect.w, h: n.textRect.h });
      ta.style.fontSize = lo.fs + 'px';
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
    const wm = await makeWatermark(s).catch(() => null);
    if (token !== styleToken) return;
    let w = $('.sh-wm', sheet);
    if (!wm) { if (w) w.remove(); return; }
    if (!w) { w = el('img', 'sh-wm', { draggable: false }); sheet.appendChild(w); }
    w.src = wm.image;
    px(w, L.watermarkRect(s.wmPos, wm.w, wm.h));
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
    ta.addEventListener('focus', () => { selectBox(b.id, { quiet: true }); setFmtTarget('note'); });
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
  let fitQueued = false;
  function queueFitPanel() { if (!fitQueued) { fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitPanel(); }); } }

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
      updateFmtBar();
    }
    const s = st();
    $('#sizeStatus').textContent = `제목 ${s.titleSize} · 설명 ${s.noteMax}`;
    $('[data-act="toggleTitleReuse"]').classList.toggle('on', state.reuseTitle);
    $('[data-act="toggleTitleNum"]').classList.toggle('on', state.autoNum);
    $('[data-act="toggleTitleNum"]').classList.toggle('dim', !state.reuseTitle);
    $('#reuseState').textContent = state.reuseTitle ? '켜짐' : '꺼짐';
    $('#numState').textContent = state.autoNum ? '켜짐' : '꺼짐';
    $('#styleState').textContent = s.bgColor !== '#FFFFFF' || s.bgImage || s.wmText || s.wmImage ? '설정됨' : '';
    const n = state.project.pages.length;
    $('#selStatus').textContent = state.sel >= 0 ? `${state.sel + 1}번째` : '';
    ['editPage', 'deletePage'].forEach((a) => off(a, state.sel < 0));
    off('movePageLeft', state.sel <= 0);
    off('movePageRight', state.sel < 0 || state.sel >= n - 1);
    ['prevPage', 'nextPage', 'exportPdf', 'exportPptx', 'exportHwpx'].forEach((a) => off(a, n < 1));
    queueFitPanel();
  }

  /* ───────────────────────── 저장 · 불러오기 ───────────────────────── */
  /** 자동 저장용: 글·칸·설정만 (그림은 이미 파일로 저장돼 있어서 빠르다) */
  const projectJson = () => JSON.stringify({
    app: 'manual-maker', version: 3, name: state.project.name, settings: st(),
    pages: state.project.pages.map((p) => ({ ...pick(p, PAGE_KEYS), thumb: p.thumb })),
  });
  /** 파일로 저장(Ctrl+S)용: 그림까지 파일 하나에 담아 어디로든 옮길 수 있게 */
  async function projectFileJson() {
    const pages = [];
    for (const p of state.project.pages) {
      await ensureImage(p);
      pages.push({ ...pick(p, PAGE_KEYS), thumb: p.thumb, img: await blobToDataUrl(p.blob) });
    }
    return JSON.stringify({ app: 'manual-maker', version: 3, name: state.project.name, settings: st(), pages });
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
  function autosave() {
    state.dirty = true;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(async () => {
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
  /* ───────────────────────── 패널을 창 높이에 맞추기 ───────────────────────── */
  function fitPanel() {
    const p = $('#panel'), inner = $('#panelInner');
    inner.style.transform = 'none'; inner.style.width = '';
    const avail = p.clientHeight - 20, need = inner.scrollHeight;
    const k = Math.max(0.58, Math.min(1, avail / need));
    if (k < 1) { inner.style.width = (100 / k) + '%'; inner.style.transform = `scale(${k})`; }
    p.style.overflowY = k < 1 && avail / need >= 0.58 ? 'hidden' : 'auto';   // 비율로 다 맞췄으면 스크롤바를 없앤다
  }
  new ResizeObserver(queueFitPanel).observe($('#panel'));

  /** 저장된 내용(자동 저장 또는 Ctrl+S 파일)을 불러온다. 파일에 그림이 들어 있으면 이미지 폴더로 옮겨 저장한다 */
  async function loadProject(json) {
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
  async function buildExportModel() {
    const pages = state.project.pages, s = st(), out = [];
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
    const col = L.textColors(s.bgColor), wm = await makeWatermark(s);
    return {
      title: state.project.name, W: L.W, H: L.H, titleSize: s.titleSize, pages: out,
      text: { title: textOut(s.titleStyle, col.title), note: textOut(s.noteStyle, '#111827') },
      style: {
        bgColor: s.bgColor, titleColor: s.titleStyle.color || col.title, footColor: col.foot,
        bgImage: s.bgImage ? await composeBackground(s) : null,   // 배경 그림(없으면 null)
        bgSolid: solidPng(s.bgColor),                              // 단색 배경을 그림으로 깔아야 하는 형식(HWPX)용
        watermark: wm ? { image: wm.image, ...L.watermarkRect(s.wmPos, wm.w, wm.h) } : null,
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

  async function refreshStylePreview() {
    if (state.dialog !== 'style') return;
    const s = st(), col = L.textColors(s.bgColor), box = $('#stylePrev');
    $$('.sw', $('#bgSwatches')).forEach((b) => b.classList.toggle('on', b.dataset.color.toUpperCase() === s.bgColor));
    $('#wmPosLbl').textContent = WM_POS.find((p) => p[0] === s.wmPos)[1];
    $('#wmSizeLbl').textContent = WM_SIZE[s.wmSize];
    $('#wmOpLbl').textContent = Math.round(s.wmOpacity * 100) + '%';
    if (document.activeElement !== $('#wmText')) $('#wmText').value = s.wmText;
    box.innerHTML = '';
    const bg = el('div', 'pv-bg'); bg.style.background = s.bgColor;
    if (s.bgImage) bg.style.backgroundImage = `url("${s.bgImage}")`;
    const title = el('div', 'pv-title', { textContent: '페이지 제목' }); title.style.color = s.titleStyle.color || col.title;
    const foot = el('div', 'pv-foot', { textContent: `${state.project.name}` }); foot.style.color = col.foot;
    box.append(bg, title, el('div', 'pv-fig'), foot);
    [4, 35.5, 67].forEach((x) => { const c = el('div', 'pv-card'); c.style.left = x + '%'; box.appendChild(c); });
    const wm = await makeWatermark(s).catch(() => null);
    if (!wm || state.dialog !== 'style') return;
    const r = L.watermarkRect(s.wmPos, wm.w, wm.h), im = el('img', 'pv-wm', { src: wm.image, draggable: false });
    im.style.left = r.x / L.W * 100 + '%'; im.style.top = r.y / L.H * 100 + '%'; im.style.width = r.w / L.W * 100 + '%';
    box.appendChild(im);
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
  $('#wmText').addEventListener('input', (e) => { state.project.settings.wmText = e.target.value; settingsChanged(); });
  $('#wmText').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); });
  $('#bgCustom').addEventListener('input', (e) => setBg(e.target.value));
  async function pickImage(input, field, maxSide, type, quality, label) {
    const f = input.files[0]; input.value = '';
    if (!f) return;
    try { await setImageSetting(field, await readImageFile(f, maxSide, type, quality)); toast(`${label}을 넣었어요`, 'ok'); } catch (e) { toast(e.message, 'err'); }
  }
  $('#fileBg').addEventListener('change', (e) => pickImage(e.target, 'bgImage', 1600, 'image/jpeg', 0.82, '배경 그림'));
  $('#fileLogo').addEventListener('change', (e) => pickImage(e.target, 'wmImage', 500, 'image/png', 1, '로고'));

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
      '<li>설명이 짧거나 글씨를 줄이면 설명칸이 <b>자동으로 작아지고</b> 캡처 그림이 더 크게 보여요. 설명칸과 그림 사이의 <b>손잡이를 끌어</b> 자유롭게 줄이고 늘릴 수 있어요 (더블클릭: 자동으로 되돌리기).</li>' +
      '<li>제목·설명 칸을 누르면 위쪽에 <b>글씨 모양 막대</b>(글꼴·크기·굵게·기울임·밑줄·취소선·색)가 나와요.</li>' +
      '<li>위쪽에 쌓인 페이지를 <b>클릭</b>하면 다시 열어 수정할 수 있고, 카드 아래쪽 <b>손잡이를 끌어</b> 카드 크기를 바꿔요 (Ctrl+마우스 휠도 가능).</li>' +
      '<li>위쪽 <b>탭</b>으로 은행·엑셀 등 여러 화면을 오가며 캡처할 수 있어요. 탭을 더블클릭하면 이름을 바꿀 수 있어요.</li>' +
      '<li><b>☆ 즐겨찾기</b>로 자주 가는 사이트를 넣어 두고 한 번에 이동해요 (Alt+숫자).</li>' +
      '<li>작업·저장·내보내기 파일은 모두 오른쪽 아래 <b>작업 저장 위치</b> 폴더에 모여요. 폴더 째로 복사해 두면 백업이 끝나요.</li></ul>';
    card.appendChild(tips);
  }
  const helpOpen = () => !$('#help').hidden;
  function toggleHelp(force) { const h = $('#help'); h.hidden = force === undefined ? !h.hidden : !force; }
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
    return true;
  };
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
  const fmtBump = (dir) => (state.fmtTarget === 'title' ? bump('titleSize', dir * 2, L.TITLE_MIN, L.TITLE_MAX, '제목 글씨') : bump('noteMax', dir, L.NOTE_MIN, L.NOTE_MAX, '설명 글씨 최대'));
  const fmtToggle = (key) => fmtSet({ [key]: !st()[textStyleKey(state.fmtTarget)][key] });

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
      releasePage(state.project.pages[i]);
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
      if (editDirty() && !confirm('편집한 내용을 버리고 웹페이지로 돌아갈까요?')) return;
      leaveEdit();
    },
    deleteBox: () => {
      const p = state.cur, id = state.selBox;
      if (!id) { toast('삭제할 칸을 먼저 선택하세요', 'warn'); return; }
      const sequential = p.boxes.map((b) => b.num).sort((a, b) => a - b).every((n, i) => n === i + 1);
      p.boxes = p.boxes.filter((b) => b.id !== id);
      if (sequential) L.sortedBoxes(p).forEach((b, i) => { b.num = i + 1; });
      state.selBox = null; pushHist(); renderSheet();
    },
    undo: () => restore(state.hist.idx - 1),
    redo: () => restore(state.hist.idx + 1),
    renumber: () => { L.sortedBoxes(state.cur).forEach((b, i) => { b.num = i + 1; }); pushHist(); renderSheet(); toast('번호를 1번부터 다시 매겼어요', 'ok'); },
    color: () => {
      const b = state.cur.boxes.find((x) => x.id === state.selBox);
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
    /* 글씨 모양 (편집 중, 제목/설명 중 지금 대상) */
    fmtTitle: () => setFmtTarget('title'),
    fmtNote: () => setFmtTarget('note'),
    fmtFont: () => fmtSet({ font: cycle(L.FONTS.map((f) => f.id), st()[textStyleKey(state.fmtTarget)].font) }),
    fmtSmaller: () => fmtBump(-1),
    fmtBigger: () => fmtBump(1),
    fmtBold: () => fmtToggle('bold'),
    fmtItalic: () => fmtToggle('italic'),
    fmtUnderline: () => fmtToggle('underline'),
    fmtStrike: () => fmtToggle('strike'),
    fmtColor: () => fmtSet({ color: cycle(L.TEXT_COLORS, st()[textStyleKey(state.fmtTarget)].color) }),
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
    styleLogoClear: () => { if (st().wmImage) { setImageSetting('wmImage', ''); toast('로고를 지웠어요'); } },
    stylePos: () => { state.project.settings.wmPos = cycle(WM_POS.map((p) => p[0]), st().wmPos); settingsChanged(); },
    styleSize: () => { state.project.settings.wmSize = st().wmSize % 3 + 1; settingsChanged(); },
    styleOpacity: () => { state.project.settings.wmOpacity = cycle(WM_OPS, st().wmOpacity); settingsChanged(); },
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
        if (json) { busy(true, '불러오는 중…'); await loadProject(json); busy(false); autosave(); state.dirty = false; toast('작업을 불러왔어요', 'ok'); }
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

  /* 버튼 클릭 — 포커스를 빼앗지 않도록 mousedown 은 막는다 */
  ['#panel', '#toolbar', '#strip', '#tabbar', '#fmtbar'].forEach((sel) => $(sel).addEventListener('mousedown', (e) => { if (e.target.closest('.btn, .tbtn')) e.preventDefault(); }));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b && !b.classList.contains('off')) run(b.dataset.act);
  });

  /* 키보드 */
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const inField = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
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
  api.onBeforeClose(askQuit);
  api.onDataDir((info) => { showDataDir(info.dir); if (info.note) toast(info.note, 'warn'); });      // 저장 폴더를 쓸 수 없게 돼서 다른 곳으로 옮겼을 때

  $('#manualTitle').addEventListener('input', (e) => {
    state.project.name = e.target.value || '새 매뉴얼';
    autosave();
    const f = $('.sh-foot span', sheet); if (f) f.textContent = state.project.name;
  });
  $('#manualTitle').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); });

  /* ───────────────────────── 시작 ───────────────────────── */
  buildHelp();
  buildSwatches();
  buildFontSelect();
  labelKeys();
  applyThumbSize();
  restoreTabs();
  renderFavs();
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
        if (d.pages && d.pages.length) { await loadProject(j); state.dirty = false; count = d.pages.length; }
      }
    } catch (e) { /* 자동 저장본이 깨졌으면 무시 */ }
    const restored = count ? `이전 작업 ${count}장을 불러왔어요 (새로 시작: Ctrl+N)` : '';
    if (info.note) toast(info.note + (restored ? ' · ' + restored : ''), 'warn');
    else if (restored) toast(restored);
  })();

  // 테스트/디버그용
  window.__mm = { state, run, actions, buildExportModel, setImageSetting, settingsChanged, layoutOf, ensureImage, projectJson, askQuit };
})();
