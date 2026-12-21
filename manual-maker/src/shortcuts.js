/*
 * 단축키 정의 — 메인 프로세스(웹페이지 안에서 눌린 키 가로채기)와
 * 화면(renderer)이 같은 표를 쓰도록 한 파일에 모아 둡니다.
 *
 * scope : 'all'(어디서나) | 'browse'(웹페이지 조작 중) | 'edit'(캡처 편집 중)
 * field : true 이면 글자 입력칸에 커서가 있어도 동작
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SC = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const SHORTCUTS = [
    // ── 웹페이지 조작 ───────────────────────────────
    { id: 'capture',   keys: ['Insert', 'F8'],        scope: 'browse', field: true,  group: '웹페이지 조작', label: '화면 캡처 시작' },
    { id: 'captureExternal', keys: ['Ctrl+Shift+E'],  scope: 'browse', field: true,  group: '웹페이지 조작', label: '다른 프로그램 화면 찍기 (크롬 · 폴더 · 바탕화면)' },
    { id: 'importImage', keys: ['Ctrl+Shift+I'],      scope: 'browse', field: true,  group: '웹페이지 조작', label: '그림 파일 불러와 페이지 만들기' },
    { id: 'pasteImage', keys: ['Ctrl+Shift+V'],       scope: 'browse', field: true,  group: '웹페이지 조작', label: '클립보드 그림 붙여넣어 페이지 만들기' },
    { id: 'back',      keys: ['Alt+Left'],            scope: 'browse', field: true,  group: '웹페이지 조작', label: '뒤로' },
    { id: 'forward',   keys: ['Alt+Right'],           scope: 'browse', field: true,  group: '웹페이지 조작', label: '앞으로' },
    { id: 'reload',    keys: ['F5'],                  scope: 'browse', field: true,  group: '웹페이지 조작', label: '새로고침' },
    { id: 'home',      keys: ['Alt+Home'],            scope: 'browse', field: true,  group: '웹페이지 조작', label: '시작 화면' },
    { id: 'favToggle', keys: ['Ctrl+D'],             scope: 'browse', field: true,  group: '즐겨찾기', label: '지금 페이지를 즐겨찾기에 넣기/빼기' },
    { id: 'favJump',   keys: ['Alt+1', 'Alt+2', 'Alt+3', 'Alt+4', 'Alt+5', 'Alt+6', 'Alt+7', 'Alt+8', 'Alt+9'], scope: 'browse', field: true, group: '즐겨찾기', label: 'N번째 즐겨찾기로 이동 (Alt+숫자)' },
    { id: 'tabNew',    keys: ['Ctrl+T'],             scope: 'browse', field: true,  group: '웹페이지 탭', label: '새 탭 열기' },
    { id: 'tabClose',  keys: ['Ctrl+W'],             scope: 'browse', field: true,  group: '웹페이지 탭', label: '현재 탭 닫기' },
    { id: 'tabNext',   keys: ['Ctrl+Tab'],           scope: 'browse', field: true,  group: '웹페이지 탭', label: '다음 탭' },
    { id: 'tabPrev',   keys: ['Ctrl+Shift+Tab'],     scope: 'browse', field: true,  group: '웹페이지 탭', label: '이전 탭' },
    { id: 'tabJump',   keys: ['Ctrl+1', 'Ctrl+2', 'Ctrl+3', 'Ctrl+4', 'Ctrl+5', 'Ctrl+6', 'Ctrl+7', 'Ctrl+8', 'Ctrl+9'], scope: 'browse', field: true, group: '웹페이지 탭', label: 'N번째 탭으로 이동 (Ctrl+숫자)' },
    { id: 'tabRename', keys: ['Ctrl+Shift+N'],       scope: 'browse', field: true,  group: '웹페이지 탭', label: '탭 이름 바꾸기 (탭 더블클릭도 가능)' },
    { id: 'zoomOut',   keys: ['Ctrl+-'],            scope: 'browse', field: true,  group: '웹페이지 조작', label: '웹페이지 줄이기 (한 화면에 더 많이)' },
    { id: 'zoomIn',    keys: ['Ctrl+='],            scope: 'browse', field: true,  group: '웹페이지 조작', label: '웹페이지 키우기' },
    { id: 'zoomReset', keys: ['Ctrl+0'],            scope: 'browse', field: true,  group: '웹페이지 조작', label: '웹페이지 원래 크기(100%)' },
    { id: 'fullscreen',keys: ['F11'],               scope: 'all',    field: true,  group: '웹페이지 조작', label: '전체화면 켜기/끄기' },
    { id: 'urlFocus',  keys: ['Ctrl+L'],              scope: 'browse', field: true,  group: '웹페이지 조작', label: '주소창으로 이동' },
    // ── 완성된 페이지 관리 ───────────────────────────
    { id: 'prevPage',  keys: ['Ctrl+PageUp'],         scope: 'browse', field: true,  group: '완성된 페이지', label: '이전 페이지 선택' },
    { id: 'nextPage',  keys: ['Ctrl+PageDown'],       scope: 'browse', field: true,  group: '완성된 페이지', label: '다음 페이지 선택' },
    { id: 'editPage',  keys: ['F2'],                  scope: 'browse', field: true,  group: '완성된 페이지', label: '선택한 페이지 수정' },
    { id: 'movePageLeft',  keys: ['Alt+Shift+Left'],  scope: 'browse', field: true,  group: '완성된 페이지', label: '페이지 앞으로 보내기' },
    { id: 'movePageRight', keys: ['Alt+Shift+Right'], scope: 'browse', field: true,  group: '완성된 페이지', label: '페이지 뒤로 보내기' },
    { id: 'deletePage',keys: ['Ctrl+Delete'],         scope: 'browse', field: true,  group: '완성된 페이지', label: '선택한 페이지 삭제' },
    // ── 캡처 편집 ──────────────────────────────────
    { id: 'done',      keys: ['Ctrl+Enter'],          scope: 'edit',   field: true,  group: '캡처 편집', label: '완료 (맨 위에 쌓기)' },
    { id: 'cancel',    keys: ['Escape'],              scope: 'edit',   field: true,  group: '캡처 편집', label: '취소 / 입력칸 빠져나가기' },
    { id: 'deleteBox', keys: ['Delete', 'Backspace'], scope: 'edit',   field: false, group: '캡처 편집', label: '선택한 칸 · 글상자 · 화살표 · 메모 삭제' },
    { id: 'undo',      keys: ['Ctrl+Z'],              scope: 'edit',   field: false, group: '캡처 편집', label: '실행 취소' },
    { id: 'redo',      keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], scope: 'edit', field: false, group: '캡처 편집', label: '다시 실행' },
    { id: 'renumber',  keys: ['Ctrl+R'],              scope: 'edit',   field: true,  group: '캡처 편집', label: '번호 1부터 다시 매기기' },
    { id: 'color',     keys: ['Alt+C'],               scope: 'edit',   field: true,  group: '캡처 편집', label: '칸 색상 바꾸기' },
    { id: 'boxNumber', keys: ['Alt+N'],               scope: 'edit',   field: true,  group: '캡처 편집', label: '선택한 칸 번호 고치기' },
    { id: 'nextBox',   keys: ['Alt+Down'],            scope: 'edit',   field: true,  group: '캡처 편집', label: '다음 칸 설명으로 이동' },
    { id: 'prevBox',   keys: ['Alt+Up'],              scope: 'edit',   field: true,  group: '캡처 편집', label: '이전 칸 설명으로 이동' },
    { id: 'pageTitle', keys: ['F2'],                  scope: 'edit',   field: true,  group: '캡처 편집', label: '페이지 제목 입력' },
    { id: 'fmtTitle',   keys: ['Alt+4'],            scope: 'edit',   field: true,  group: '글씨 모양', label: '글씨 모양 대상: 제목' },
    { id: 'fmtNote',    keys: ['Alt+5'],            scope: 'edit',   field: true,  group: '글씨 모양', label: '글씨 모양 대상: 설명 전체' },
    { id: 'fmtItem',    keys: ['Alt+0'],            scope: 'edit',   field: true,  group: '글씨 모양', label: '글씨 모양 대상: 선택한 칸 하나만 (글상자·메모·설명칸)' },
    { id: 'fmtReset',   keys: ['Alt+R'],            scope: 'edit',   field: true,  group: '글씨 모양', label: '선택한 칸 글씨를 기본으로 되돌리기' },
    { id: 'fmtFont',    keys: ['Alt+F'],            scope: 'edit',   field: true,  group: '글씨 모양', label: '글꼴 바꾸기 (차례로)' },
    { id: 'fmtSmaller', keys: ['Ctrl+Shift+,'],     scope: 'edit',   field: true,  group: '글씨 모양', label: '글씨 작게' },
    { id: 'fmtBigger',  keys: ['Ctrl+Shift+.'],     scope: 'edit',   field: true,  group: '글씨 모양', label: '글씨 크게' },
    { id: 'fmtBold',    keys: ['Ctrl+B'],           scope: 'edit',   field: true,  group: '글씨 모양', label: '굵게' },
    { id: 'fmtItalic',  keys: ['Ctrl+I'],           scope: 'edit',   field: true,  group: '글씨 모양', label: '기울임' },
    { id: 'fmtUnderline', keys: ['Ctrl+U'],         scope: 'edit',   field: true,  group: '글씨 모양', label: '밑줄' },
    { id: 'fmtStrike',  keys: ['Ctrl+Shift+X'],     scope: 'edit',   field: true,  group: '글씨 모양', label: '취소선' },
    { id: 'fmtColor',   keys: ['Alt+K'],            scope: 'edit',   field: true,  group: '글씨 모양', label: '글씨 색 바꾸기 (차례로)' },
    { id: 'toolBox',    keys: ['Alt+6'],            scope: 'edit',   field: true,  group: '그리기 도구', label: '네모칸 + 번호 (기본)' },
    { id: 'toolLabel',  keys: ['Alt+7'],            scope: 'edit',   field: true,  group: '그리기 도구', label: '화면 안에 글상자(설명) 넣기' },
    { id: 'toolArrow',  keys: ['Alt+8'],            scope: 'edit',   field: true,  group: '그리기 도구', label: '화살표 그리기' },
    { id: 'addMemo',    keys: ['Alt+9'],            scope: 'edit',   field: true,  group: '그리기 도구', label: '참고 설명 칸(번호 없음) 추가' },
    { id: 'fmtSymbols', keys: ['Alt+Y'],            scope: 'edit',   field: true,  group: '글씨 모양', label: '기호 넣기 (화살표 ← → ↑ ↓ ★ ※ 등)' },
    { id: 'noteNarrower', keys: ['Alt+Shift+-'],     scope: 'edit',   field: true,  group: '캡처 편집', label: '설명칸 좁게 (아래 배치는 한 줄에 더 많이)' },
    { id: 'noteWider',    keys: ['Alt+Shift+='],     scope: 'edit',   field: true,  group: '캡처 편집', label: '설명칸 넓게 (아래 배치는 한 줄에 더 적게)' },
    { id: 'layoutBelow', keys: ['Alt+1'],             scope: 'edit',   field: true,  group: '캡처 편집', label: '설명 위치: 아래' },
    { id: 'layoutLeft',  keys: ['Alt+2'],             scope: 'edit',   field: true,  group: '캡처 편집', label: '설명 위치: 왼쪽' },
    { id: 'layoutRight', keys: ['Alt+3'],             scope: 'edit',   field: true,  group: '캡처 편집', label: '설명 위치: 오른쪽' },
    // ── 제목 · 글씨 ────────────────────────────────
    { id: 'toggleTitleReuse', keys: ['Alt+T'],       scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '이전 제목 이어쓰기 켜기/끄기' },
    { id: 'toggleTitleNum',   keys: ['Alt+Shift+T'], scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '제목 뒤 (번호) 자동 올리기 켜기/끄기' },
    { id: 'thumbSmaller',  keys: ['Alt+,'],         scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '위쪽 페이지 카드 작게' },
    { id: 'thumbBigger',   keys: ['Alt+.'],         scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '위쪽 페이지 카드 크게' },
    { id: 'styleOpen',     keys: ['Ctrl+Shift+B'],  scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '배경 · 워터마크(로고/글씨) 설정' },
    { id: 'titleSmaller',     keys: ['Alt+['],       scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '제목 글씨 작게' },
    { id: 'titleBigger',      keys: ['Alt+]'],       scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '제목 글씨 크게' },
    { id: 'noteSmaller',      keys: ['Alt+-'],       scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '설명 글씨 작게' },
    { id: 'noteBigger',       keys: ['Alt+='],       scope: 'all',    field: true,  group: '제목 · 글씨 · 배경', label: '설명 글씨 크게' },
    // ── 배경 · 워터마크 창 ──────────────────────────
    { id: 'styleBg',        keys: ['1', '2', '3', '4', '5', '6'], scope: 'style', field: false, group: '배경 · 워터마크 창', label: '배경색 고르기 (1~6)' },
    { id: 'styleBgCustom',  keys: ['C'],      scope: 'style', field: false, group: '배경 · 워터마크 창', label: '배경색 직접 고르기' },
    { id: 'styleBgImage',   keys: ['I'],      scope: 'style', field: false, group: '배경 · 워터마크 창', label: '배경 그림 고르기' },
    { id: 'styleBgImageClear', keys: ['X'],   scope: 'style', field: false, group: '배경 · 워터마크 창', label: '배경 그림 지우기' },
    { id: 'styleWmText',    keys: ['T'],      scope: 'style', field: false, group: '배경 · 워터마크 창', label: '워터마크 글씨 입력' },
    { id: 'styleLogo',      keys: ['L'],      scope: 'style', field: false, group: '배경 · 워터마크 창', label: '로고 그림 고르기' },
    { id: 'styleLogoClear', keys: ['K'],      scope: 'style', field: false, group: '배경 · 워터마크 창', label: '로고 지우기' },
    { id: 'stylePos',       keys: ['P'],      scope: 'style', field: false, group: '배경 · 워터마크 창', label: '선택한 워터마크를 모서리로 (차례로)' },
    { id: 'styleLogoOriginal', keys: ['O'], scope: 'style', field: false, group: '배경 · 워터마크 창', label: '로고를 원본 크기로' },
    { id: 'styleTextColor', keys: ['G'], scope: 'style', field: false, group: '배경 · 워터마크 창', label: '워터마크 글씨 색 바꾸기 (차례로)' },
    { id: 'styleClose',     keys: ['Escape', 'Enter'], scope: 'style', field: true, group: '배경 · 워터마크 창', label: '창 닫기' },
    // ── 카드 보기 (카드를 한 번 클릭 = 보기만) ───────────
    { id: 'viewEdit',   keys: ['Enter', 'F2'],        scope: 'view', field: false, group: '카드 보기', label: '이 페이지 수정하기 (더블클릭도 가능)' },
    { id: 'viewClose',  keys: ['Escape'],             scope: 'view', field: false, group: '카드 보기', label: '보기 닫고 웹페이지로' },
    { id: 'viewPrev',   keys: ['Left', 'PageUp'],     scope: 'view', field: false, group: '카드 보기', label: '이전 페이지 보기' },
    { id: 'viewNext',   keys: ['Right', 'PageDown'],  scope: 'view', field: false, group: '카드 보기', label: '다음 페이지 보기' },
    { id: 'viewDelete', keys: ['Ctrl+Delete'],        scope: 'view', field: false, group: '카드 보기', label: '이 페이지 삭제' },
    // ── 종료 전 저장 확인 창 ─────────────────────────
    { id: 'quitSave',    keys: ['S', 'Enter'],  scope: 'quit', field: false, group: '종료 확인 창', label: '저장하고 끝내기' },
    { id: 'quitDiscard', keys: ['N'],           scope: 'quit', field: false, group: '종료 확인 창', label: '저장 안 하고 끝내기' },
    { id: 'quitCancel',  keys: ['Escape'],      scope: 'quit', field: false, group: '종료 확인 창', label: '취소 (계속 작업)' },
    // ── 내보내기 / 파일 ─────────────────────────────
    { id: 'exportPdf',  keys: ['Ctrl+P'],             scope: 'all',    field: true,  group: '내보내기 · 파일', label: 'PDF로 만들기' },
    { id: 'exportPptx', keys: ['Ctrl+Shift+P'],       scope: 'all',    field: true,  group: '내보내기 · 파일', label: 'PPT로 만들기' },
    { id: 'toggleTheme', keys: ['Ctrl+Shift+L'],     scope: 'all',    field: true,  group: '내보내기 · 파일', label: '화면 색상 바꾸기 (자동 · 밝게 · 어둡게)' },
    { id: 'sheetWide', keys: ['Alt+Shift+1'],         scope: 'all',    field: true,  group: '내보내기 · 파일', label: '종이: 가로 한 장씩' },
    { id: 'sheetA4',   keys: ['Alt+Shift+2'],         scope: 'all',    field: true,  group: '내보내기 · 파일', label: '종이: A4 세로, 위아래 2장씩' },
    { id: 'exportHwpx', keys: ['Ctrl+Shift+H'],       scope: 'all',    field: true,  group: '내보내기 · 파일', label: 'HWPX(한글)로 만들기' },
    { id: 'openDataDir',   keys: ['Ctrl+Shift+O'], scope: 'all', field: true,  group: '내보내기 · 파일', label: '저장 폴더 열기' },
    { id: 'changeDataDir', keys: ['Ctrl+Shift+D'], scope: 'all', field: true,  group: '내보내기 · 파일', label: '저장 폴더 바꾸기' },
    { id: 'save',       keys: ['Ctrl+S'],             scope: 'all',    field: true,  group: '내보내기 · 파일', label: '작업 저장' },
    { id: 'open',       keys: ['Ctrl+O'],             scope: 'all',    field: true,  group: '내보내기 · 파일', label: '작업 불러오기' },
    { id: 'newProject', keys: ['Ctrl+N'],             scope: 'all',    field: true,  group: '내보내기 · 파일', label: '새 매뉴얼' },
    { id: 'manualTitle',keys: ['Ctrl+Shift+M'],             scope: 'all',    field: true,  group: '내보내기 · 파일', label: '매뉴얼 제목 입력' },
    { id: 'help',       keys: ['F1'],                 scope: 'all',    field: true,  group: '내보내기 · 파일', label: '단축키 도움말' },
  ];

  const KEYMAP = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Esc: 'Escape', Del: 'Delete', Ins: 'Insert' };

  const PUNCT = { BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Minus: '-', Equal: '=' };
  /** 한글 입력기가 켜져 있으면 key 가 'ㅅ' 처럼 나오므로, 글자·숫자·기호는 키보드의 물리 위치(code)로 읽는다 */
  function physicalKey(code) {
    if (!code) return null;
    let m = code.match(/^Key([A-Z])$/);
    if (m) return m[1];
    m = code.match(/^Digit(\d)$/);
    if (m) return m[1];
    return PUNCT[code] || null;
  }

  /** e = { key, code, ctrl, shift, alt, meta } → 'Ctrl+Alt+Shift+Key' */
  function combo(e) {
    let k = physicalKey(e.code) || KEYMAP[e.key] || e.key;
    if (!k || ['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return '';
    if (k.length === 1) k = k.toUpperCase();
    const p = [];
    if (e.ctrl || e.meta) p.push('Ctrl');
    if (e.alt) p.push('Alt');
    if (e.shift) p.push('Shift');
    p.push(k);
    return p.join('+');
  }

  function inScope(s, mode) { return s.scope === 'all' || s.scope === mode; }

  /** 현재 모드에서 이 키 조합에 해당하는 단축키 id (없으면 null). inField: 입력칸에 커서가 있는지 */
  function find(e, mode, inField) {
    const c = combo(e);
    if (!c) return null;
    for (const s of SHORTCUTS) {
      if (!inScope(s, mode)) continue;
      if (inField && !s.field) continue;
      if (s.keys.includes(c)) return s.id;
    }
    return null;
  }

  /** 웹페이지(webview) 안에서 눌렸을 때: 일반 타이핑을 방해하지 않는 조합만 가로챈다 */
  function findForWebview(e, mode) {
    const id = find(e, mode, true);
    if (!id) return null;
    const c = combo(e);
    const safe = /^(Ctrl|Alt)\+/.test(c) || /^(Insert|F\d+)$/.test(c);
    return safe ? id : null;
  }

  function pretty(k) {
    return k.replace(/Left/g, '←').replace(/Right/g, '→').replace(/Up$/, '↑').replace(/Down$/, '↓')
      .replace('Escape', 'Esc').replace('PageUp', 'PgUp').replace('PageDown', 'PgDn').replace(/\+/g, ' + ');
  }
  function label(id) {
    const s = SHORTCUTS.find((x) => x.id === id);
    return s ? s.keys.map(pretty) : [];
  }

  return { SHORTCUTS, combo, find, findForWebview, pretty, label };
});
