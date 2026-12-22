// 화면 색상: 자동(Windows 설정을 따라감) / 밝게 / 어둡게. 깜빡임이 없게 화면을 그리기 전에 먼저 적용한다.
(function () {
  const KEY = 'mm.theme', mq = matchMedia('(prefers-color-scheme: dark)');
  const read = () => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto'; } catch (e) { return 'auto'; } };
  const apply = () => {
    const p = read(), d = document.documentElement;
    d.dataset.theme = p === 'auto' ? (mq.matches ? 'dark' : 'light') : p;
    d.dataset.themePref = p;
  };
  apply();
  mq.addEventListener('change', apply);
  window.__theme = {
    pref: read,
    cycle() { const n = { auto: 'light', light: 'dark', dark: 'auto' }[read()]; try { localStorage.setItem(KEY, n); } catch (e) { /* 무시 */ } apply(); return n; },
  };
})();
