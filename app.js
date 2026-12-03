// 뜨개 도안 앱: 방안뜨기 + 대바늘, 작업 목록, 동기화
{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const store = TStore.makeStore();
const LET = FiletXlsx.LET;
const SYM = ['', '겉뜨기', '안뜨기', '바늘비우기', '오른코 겹쳐 2코 모아뜨기', '왼코 겹쳐 2코 모아뜨기', '중심 3코 모아뜨기', '오른코 교차 1×1', '왼코 교차 1×1', '오른코 교차 2×2', '왼코 교차 2×2', '오른코 교차 3×3', '왼코 교차 3×3'];
// 기호 버튼 아래에 붙는 이름 (두 줄)
const SYM_LABEL = ['지우기', '겉뜨기', '안뜨기', '바늘비우기', '오른코 겹쳐|2코 모아', '왼코 겹쳐|2코 모아', '중심|3코 모아', '오른코|교차 1×1', '왼코|교차 1×1', '오른코|교차 2×2', '왼코|교차 2×2', '오른코|교차 3×3', '왼코|교차 3×3'];
const SYM_SHORT = ['지우기', '겉뜨기', '안뜨기', '바늘비우기', '오른코 2코 모아', '왼코 2코 모아', '중심 3코 모아', '오른코 교차 1×1 (2코)', '왼코 교차 1×1 (2코)', '오른코 교차 2×2 (4코)', '왼코 교차 2×2 (4코)', '오른코 교차 3×3 (6코)', '왼코 교차 3×3 (6코)'];
const SYM_W = [1, 1, 1, 1, 1, 1, 1, 2, 2, 4, 4, 6, 6]; // 기호가 차지하는 코 수
const CONT = 255; // 여러 칸 기호의 이어지는 칸
const DEF_PAL = FiletImport.DEFAULT_COLORS;
const KEY = 'tteugae-work';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const newRev = () => Math.random().toString(36).slice(2, 10);
const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isWide = () => matchMedia('(min-width:900px) and (min-aspect-ratio:1/1)').matches;
const isIPad = () => /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// 펜슬로만 칠하기: 아이패드는 처음부터 켜짐. 켜져 있으면 손가락은 도구와 상관없이 이동과 확대만
const penOnly = () => st.prefs.penOnly != null ? st.prefs.penOnly : isIPad();
const lumHex = h => { const n = parseInt(h.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };

const st = {
  work: null, src: null, srcCanvas: null, raw: null, res: null, grid: null, sym: null, pad: { t: 0, b: 0, l: 0, r: 0 },
  edits: new Map(), symE: new Map(), undo: [], key: null, stash: new Map(), setHist: [], lastSet: null,
  editing: false, overlay: false, tool: 'paint', layer: 'color', color: 1, symSel: 3, penDown: false, penSeen: false,
  fmode: 'line', kmode: false, krow: 1, tapStart: null, user: null, syncStatus: 'off', gauges: [], gaugesAt: 0, prefs: {}, filter: 'all', pending: null, imp: null,
};

// ---------- 공용 UI ----------
let toastT = 0;
function toast(t) { if (!t) return; const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3400); }
function show(id) { for (const v of ['login', 'list', 'editor', 'importView']) $('#' + v).hidden = v !== id; }
function openModal(html, mount) { const m = $('#modal'); m.innerHTML = html; m.hidden = false; $('#scrim').classList.add('on'); mount && mount(m); }
function closeModal() { $('#modal').hidden = true; $('#scrim').classList.remove('on'); }
$('#scrim').addEventListener('click', closeModal);
$('#pscrim').addEventListener('click', () => closePanel());
const ICON = {
  pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  over: '<rect x="3" y="3" width="12" height="12" rx="2"/><rect x="9" y="9" width="12" height="12" rx="2"/>',
  set: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  save: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 19h14"/>',
  size: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  bucket: '<path d="M5 11l7-7 7 7-7 7z"/><path d="M19 15c0 2 1.5 3 1.5 4.5a1.5 1.5 0 01-3 0c0-1.5 1.5-2.5 1.5-4.5z"/>',
  photo: '<rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>',
  grid: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 10h16M4 15h16M10 4v16M15 4v16"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M4 6h10M4 12h7M4 18h10"/><path d="M15 9l5 3-5 3z"/>',
};
const svg = k => `<svg viewBox="0 0 24 24">${ICON[k]}</svg>`;
const relTime = t => { const d = (Date.now() - t) / 1000; if (d < 60) return '방금'; if (d < 3600) return Math.floor(d / 60) + '분 전'; if (d < 86400) return Math.floor(d / 3600) + '시간 전'; if (d < 172800) return '어제'; if (d < 604800) return Math.floor(d / 86400) + '일 전'; const x = new Date(t); return (x.getMonth() + 1) + '월 ' + x.getDate() + '일'; };

// ---------- 기호 그리기 (일본식 기호를 단순화한 모양) ----------
function drawSym(ctx, v, x, y, s, col) {
  if (!v) return;
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, s * 0.09); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const m = s * 0.2, cx = x + s / 2, cy = y + s / 2;
  ctx.beginPath();
  if (v === 1) { ctx.moveTo(cx, y + m); ctx.lineTo(cx, y + s - m); }
  else if (v === 2) { ctx.moveTo(x + m, cy); ctx.lineTo(x + s - m, cy); }
  else if (v === 3) { ctx.arc(cx, cy, s * 0.27, 0, Math.PI * 2); }
  else if (v === 4) { ctx.moveTo(x + m, y + s - m); ctx.lineTo(cx + s * 0.08, y + m); ctx.moveTo(cx - s * 0.02, cy - s * 0.05); ctx.lineTo(x + s - m, y + s - m); }
  else if (v === 5) { ctx.moveTo(x + s - m, y + s - m); ctx.lineTo(cx - s * 0.08, y + m); ctx.moveTo(cx + s * 0.02, cy - s * 0.05); ctx.lineTo(x + m, y + s - m); }
  else if (v === 6) { ctx.moveTo(x + m, y + s - m); ctx.lineTo(cx, y + m); ctx.lineTo(x + s - m, y + s - m); ctx.moveTo(cx, y + m); ctx.lineTo(cx, y + s - m); }
  ctx.stroke();
}
// 교차뜨기(꽈배기): w코에 걸쳐 두 묶음이 엇갈림. 오른코 교차는 오른쪽 묶음이 위
// 꽈배기: col 색 선. halo가 있으면 그 색 테두리를 먼저 깔아 밝은 칸과 어두운 칸 어디서나 보이게
function drawCable(ctx, v, x, y, cw, ch, col, halo) {
  const w = SYM_W[v], k = w / 2, rightOver = v % 2 === 1, lw = Math.max(1, Math.min(cw, ch) * 0.09);
  const top = y + ch * 0.14, bot = y + ch * 0.86;
  const strand = (xb, xt, gap) => {
    if (!gap) { ctx.beginPath(); ctx.moveTo(xb, bot); ctx.lineTo(xt, top); ctx.stroke(); return; }
    const at = t => [xb + (xt - xb) * t, bot + (top - bot) * t];
    ctx.beginPath(); ctx.moveTo(...at(0)); ctx.lineTo(...at(0.36)); ctx.moveTo(...at(0.64)); ctx.lineTo(...at(1)); ctx.stroke();
  };
  const lines = () => {
    for (let i = 0; i < k; i++) strand(x + (i + 0.5) * cw, x + (k + i + 0.5) * cw, rightOver); // 왼쪽 묶음 (오른쪽 위로)
    for (let i = 0; i < k; i++) strand(x + (k + i + 0.5) * cw, x + (i + 0.5) * cw, !rightOver); // 오른쪽 묶음 (왼쪽 위로)
  };
  ctx.lineCap = 'round';
  if (halo) { ctx.strokeStyle = halo; ctx.lineWidth = lw * 2.6; lines(); }
  ctx.strokeStyle = col; ctx.lineWidth = lw; lines();
  ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(1, Math.min(cw, ch) * 0.05); ctx.strokeRect(x + 1.5, y + 1.5, w * cw - 3, ch - 3); ctx.globalAlpha = 1;
}
function symIcon(v, size = 28) {
  const c = document.createElement('canvas'); c.width = c.height = size * 2; const ctx = c.getContext('2d'); ctx.scale(2, 2);
  if (v === 0) { ctx.strokeStyle = '#9aa1a8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(6, 6); ctx.lineTo(size - 6, size - 6); ctx.moveTo(size - 6, 6); ctx.lineTo(6, size - 6); ctx.stroke(); }
  else if (SYM_W[v] > 1) drawCable(ctx, v, 0, 4, size / SYM_W[v], size - 8, '#1d2125');
  else drawSym(ctx, v, 0, 0, size, '#1d2125');
  return c.toDataURL();
}
const SYM_ICONS = SYM.map((_, i) => SYM_W[i] > 1 ? symIcon(i, 40) : symIcon(i));

// ---------- 설정 값 ----------
const IDS = { filet: ['N', 'dark', 'lstr', 'cov', 'contrast', 'cdel', 'lw', 'c4', 'carve', 'inv', 'island', 'mg', 'rowsFix', 'picW', 'offX', 'offY', 'trace'], knit: ['N', 'kc', 'island', 'mg', 'rowsFix', 'picW', 'offX', 'offY', 'trace'] };
const DEFAULTS = {
  filet: { fmode: 'line', N: '60', dark: '150', lstr: '35', cov: '50', contrast: true, cdel: '60', lw: '1', c4: true, carve: true, inv: false, island: '0', mg: '-1', rowsFix: '0', picW: '0', offX: '0', offY: '0', trace: '0' },
  knit: { N: '40', kc: '4', island: '1', mg: '-1', rowsFix: '0', picW: '0', offX: '0', offY: '0', trace: '0' },
};
const kind = () => st.work ? st.work.kind : 'filet';
function snap() { const s = {}; if (kind() === 'filet') s.fmode = st.fmode; for (const id of IDS[kind()]) { const el = $('#' + id); s[id] = el.type === 'checkbox' ? el.checked : el.value; } return s; }
function applySnap(s) {
  s = Object.assign({}, DEFAULTS[kind()], s || {});
  for (const id of IDS[kind()]) { const el = $('#' + id); if (el.type === 'checkbox') el.checked = !!s[id]; else el.value = s[id]; }
  $('#Nr').value = s.N; if (kind() === 'filet') st.fmode = s.fmode || 'line';
  modeUI(); traceUI(); labels();
}
// 도안 고정
function lockUI() {
  const on = !!(st.work && st.work.lock);
  $('#lockChart').checked = on; $('#secConv').classList.toggle('locked', on); $('#convLockNote').hidden = !on;
}
function setLock(on) {
  const w = st.work; if (!w || w.source !== 'image' || !st.raw || !!w.lock === on) return;
  clearTimeout(timer);
  if (on) {
    // 세로 단수가 자동이면 지금 단수로 고정 (그림을 바꿔도 도안 크기가 그대로 있게)
    if (!(+$('#rowsFix').value > 0)) { $('#rowsFix').value = st.raw.rows; st.lastSet = snap(); }
    w.lock = { cols: st.raw.cols, rows: st.raw.rows, margin: st.raw.margin, key: st.key, grid: TStore.b64(st.raw.grid) };
    st.lockGrid = Uint8Array.from(st.raw.grid);
    if (st.srcCanvas) st.overlay = true;
    toast('도안을 고정했습니다. 그림 크기와 위치를 바꿔도 칸은 그대로입니다.');
  } else {
    // 푸는 순간에는 화면의 도안이 그대로 남도록, 고정했던 칸을 고친 칸으로 옮겨 둡니다
    const frozen = st.res.grid; w.lock = null; st.lockGrid = null;
    const raw = computeRaw(), res = padded(raw);
    if (res.grid.length === frozen.length) {
      const nb = res.grid, bake = e => { const m = new Map(); for (let i = 0; i < nb.length; i++) { const v = e.has(i) ? e.get(i) : frozen[i]; if (v !== nb[i]) m.set(i, v); } return m; };
      st.edits = bake(st.edits); st.undo = st.undo.map(u => ({ e: bake(u.e), s: u.s }));
    }
    st.raw = raw; syncPalette(raw); st.res = res; st.key = gkey(raw);
    toast('도안 고정을 풀었습니다. 이제 그림을 바꾸면 도안도 다시 만들어집니다.');
  }
  lockUI(); syncToolState(); rebuildGrid(); labels(); afterChange();
}
$('#lockChart').addEventListener('change', e => setLock(e.target.checked));

// 빈 도안: 그림은 밑그림으로만 깔고 칸은 비워 둡니다
const isTrace = () => !!(st.work && st.work.source === 'image' && $('#trace').value === '1');
const traceOp = () => st.prefs.traceOp != null ? st.prefs.traceOp : 0.55;
function traceUI() {
  const t = $('#trace').value === '1';
  for (const b of $$('#tMode button')) b.setAttribute('aria-pressed', b.dataset.t === (t ? '1' : '0'));
  $('#gTraceOp').hidden = !t; $('#convDetails').hidden = t;
  if (st.work) $('#convFilet').hidden = t || st.work.kind !== 'filet';
  $('#traceOp').value = Math.round(traceOp() * 100); $('#traceOpOut').textContent = Math.round(traceOp() * 100) + '%';
}
const sameSnap = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function aspect() {
  const g = st.work && st.work.gauge;
  if (kind() === 'filet') return g ? g.sts / (3 * g.rows) : 1;
  return g ? g.sts / g.rows : 0.733;
}
function convOpt() {
  const v = id => $('#' + id).value, n = id => +$('#' + id).value, c = id => $('#' + id).checked;
  const N = Math.min(250, Math.max(10, parseInt(v('N')) || 60)), rows = parseInt(v('rowsFix')) || 0;
  const pic = { picW: Math.max(0, parseInt(v('picW')) || 0), offX: parseInt(v('offX')) || 0, offY: parseInt(v('offY')) || 0 };
  if (kind() === 'filet') return { ...pic, N, mode: st.fmode, lineDark: n('dark'), lineStrength: n('lstr') / 100, coverage: n('cov') / 100, contrast: c('contrast'), contrastDelta: 100 - n('cdel'), lineWidth: n('lw'), connect4: c('c4'), carveInner: c('carve'), minIsland: n('island'), invert: c('inv'), margin: n('mg'), rows, aspect: aspect() };
  return { ...pic, N, k: n('kc'), minIsland: n('island'), margin: n('mg') < 0 ? 0 : n('mg'), rows, aspect: aspect() };
}
function labels() {
  $('#Nout').textContent = $('#N').value + (kind() === 'knit' ? '코' : '칸');
  $('#darkOut').textContent = $('#dark').value; $('#lstrOut').textContent = $('#lstr').value + '%'; $('#covOut').textContent = $('#cov').value + '%';
  $('#cdelOut').textContent = $('#cdel').value; $('#kOut').textContent = $('#kc').value + '색';
  $('#islandOut').textContent = +$('#island').value ? $('#island').value + '칸 이하' : '끔';
  const u = kind() === 'knit' ? '코' : '칸', pw = +$('#picW').value || 0, N = +$('#N').value || 0;
  const auto = st.raw && st.raw.picCols ? st.raw.picCols : 0;
  $('#picOut').textContent = pw > 0 ? pw + u + ' (도안의 ' + Math.round(pw / Math.max(1, N) * 100) + '%)' : '자동' + (auto ? ' (' + auto + u + ')' : '');
  $('#picR').value = pw > 0 ? pw : (auto || N);
  const ox = +$('#offX').value || 0, oy = +$('#offY').value || 0;
  $('#posOut').textContent = !ox && !oy ? '가운데' : [ox ? (ox > 0 ? '오른쪽 ' : '왼쪽 ') + Math.abs(ox) : '', oy ? (oy > 0 ? '아래 ' : '위 ') + Math.abs(oy) : ''].filter(Boolean).join(', ');
  $('#szOut').textContent = st.res && st.work && st.work.source === 'image' ? st.res.cols + u + ' × ' + st.res.rows + '단' : '';
}
function modeUI() { for (const b of $$('#fMode button')) b.setAttribute('aria-pressed', b.dataset.m === st.fmode); $('#gCov').hidden = st.fmode !== 'fill'; }

// ---------- 변환과 칸 데이터 ----------
function computeRaw() {
  const w = st.work;
  if (w.source === 'image') {
    const o = convOpt(), C = w.kind === 'filet' ? FiletCore : FiletKnit;
    // 도안 고정: 칸은 고정한 그대로 두고 그림의 크기와 위치(겹쳐 보이는 자리)만 다시 계산
    const lk = w.lock && st.lockGrid && st.lockGrid.length === w.lock.cols * w.lock.rows ? w.lock : null;
    const m = lk ? lk.margin : o.margin >= 0 ? o.margin : (w.kind === 'filet' ? (o.N >= 40 ? 2 : 1) : 0);
    const N = lk ? lk.cols : o.N, fixR = lk ? lk.rows : o.rows;
    const conv = pw => C.convert(st.src, Object.assign({}, o, { N: Math.max(3, pw), margin: 0, rows: 0 }));
    let pic = conv(o.picW > 0 ? o.picW : N - 2 * m);
    const R = fixR > 0 ? fixR : pic.rows + 2 * m;
    // 그림 크기가 자동이고 세로 단수를 정했으면, 세로에도 들어가도록 줄임
    for (let t = 0; t < 4 && !(o.picW > 0) && fixR > 0 && pic.rows > R - 2 * m && pic.cols > 3; t++) pic = conv(Math.floor(pic.cols * (R - 2 * m) / pic.rows) - (t ? 1 : 0));
    const x0 = Math.floor((N - pic.cols) / 2) + o.offX, y0 = Math.floor((R - pic.rows) / 2) + o.offY, g = lk ? Uint8Array.from(st.lockGrid) : new Uint8Array(N * R);
    if (!lk && !isTrace()) for (let r = 0; r < pic.rows; r++) { const tr = r + y0; if (tr < 0 || tr >= R) continue; for (let c = 0; c < pic.cols; c++) { const tc = c + x0; if (tc >= 0 && tc < N) g[tr * N + tc] = pic.grid[r * pic.cols + c]; } }
    const geom = { ox: pic.geom.ox - x0 * pic.geom.cw, oy: pic.geom.oy - y0 * pic.geom.ch, cw: pic.geom.cw, ch: pic.geom.ch };
    return { cols: N, rows: R, grid: g, geom, margin: m, palette: pic.palette, repaired: pic.repaired, picCols: pic.cols, picRows: pic.rows, lockKey: lk ? lk.key : null };
  }
  return { cols: w.base.cols, rows: w.base.rows, grid: w.base.grid, geom: null, margin: 0 };
}
function padded(raw) {
  const p = st.pad, cols = raw.cols + p.l + p.r, rows = raw.rows + p.t + p.b, g = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) { const sr = r - p.t; if (sr < 0 || sr >= raw.rows) continue; for (let c = 0; c < cols; c++) { const sc = c - p.l; if (sc >= 0 && sc < raw.cols) g[r * cols + c] = raw.grid[sr * raw.cols + sc]; } }
  const geom = raw.geom ? Object.assign({}, raw.geom, { ox: raw.geom.ox - p.l * raw.geom.cw, oy: raw.geom.oy - p.t * raw.geom.ch }) : null;
  return { cols, rows, grid: g, geom, margin: raw.margin, repaired: raw.repaired };
}
const gkey = r => r.lockKey ? r.lockKey : r.geom ? [r.cols, r.rows, r.margin, r.geom.ox.toFixed(2), r.geom.oy.toFixed(2), r.geom.cw.toFixed(4), r.geom.ch.toFixed(4)].join('|') : 'chart';
const toRaw = (m, cols) => [...m].map(([i, v]) => [Math.floor(i / cols) - st.pad.t, i % cols - st.pad.l, v]);
function fromRaw(list, cols, rows) { const m = new Map(); for (const [rr, cc, v] of list || []) { const r = rr + st.pad.t, c = cc + st.pad.l; if (r >= 0 && r < rows && c >= 0 && c < cols) m.set(r * cols + c, v); } return m; }
function rebuildGrid() {
  const { cols, rows } = st.res;
  st.grid = Uint8Array.from(st.res.grid); for (const [i, v] of st.edits) st.grid[i] = v;
  st.sym = new Uint8Array(cols * rows); for (const [i, v] of st.symE) st.sym[i] = v;
  if (kind() === 'knit') { const n = st.work.palette.length; for (let i = 0; i < st.grid.length; i++) if (st.grid[i] >= n) st.grid[i] = 0; }
}
// 대바늘 이미지 변환: 팔레트를 변환 결과에 맞추고 사용자가 바꾼 이름과 색은 유지
function syncPalette(raw) {
  const w = st.work; if (w.kind !== 'knit' || w.source !== 'image') return;
  const k = raw.palette.length, oldK = w.convK || 0, extras = (w.palette || []).slice(oldK);
  if (oldK === k && w.palette && w.palette.length >= k) return;
  w.palette = raw.palette.map((hex, i) => (w.palette && w.palette[i] && w.palette[i].user && i < k ? w.palette[i] : { hex, name: '' })).concat(extras);
  if (oldK && oldK !== k) { // 사용자가 추가한 색 번호를 새 위치로
    const fix = m => { for (const [i, v] of m) { if (v >= oldK) m.set(i, v - oldK + k); else if (v >= k) m.set(i, 0); } };
    fix(st.edits); st.undo.forEach(u => fix(u.e));
  }
  w.convK = k;
}
let timer = 0;
function schedule() { labels(); clearTimeout(timer); timer = setTimeout(() => run(false), 250); }
function run(fromHist, opening) {
  const w = st.work; if (!w) return;
  if (w.source === 'image' && !opening) {
    const cur = snap();
    if (!fromHist && st.lastSet && !sameSnap(cur, st.lastSet)) { st.setHist.push(st.lastSet); if (st.setHist.length > 60) st.setHist.shift(); }
    st.lastSet = cur;
  }
  const raw = computeRaw();
  const key = gkey(raw);
  let note = '';
  const prevDims = st.res ? st.res.cols + 'x' + st.res.rows : '';
  if (!opening && st.key && key !== st.key) {
    const n0 = st.edits.size + st.symE.size, cols0 = st.res.cols;
    if (n0 || st.undo.length) st.stash.set(st.key, { e: toRaw(st.edits, cols0), s: toRaw(st.symE, cols0), u: st.undo.map(u => ({ e: toRaw(u.e, cols0), s: toRaw(u.s, cols0) })) });
    else st.stash.delete(st.key);
    st.raw = raw; syncPalette(raw); st.res = padded(raw);
    const saved = st.stash.get(key), { cols, rows } = st.res;
    st.edits = saved ? fromRaw(saved.e, cols, rows) : new Map(); st.symE = saved ? fromRaw(saved.s, cols, rows) : new Map();
    st.undo = saved ? saved.u.map(u => ({ e: fromRaw(u.e, cols, rows), s: fromRaw(u.s, cols, rows) })) : [];
    if (saved && (st.edits.size || st.symE.size)) note = '이 설정일 때 고쳤던 ' + (st.edits.size + st.symE.size) + '칸을 다시 불러왔습니다.';
    else if (n0) note = '도안 크기나 위치가 바뀌어서 고친 ' + n0 + '칸은 따로 보관했습니다. 설정을 되돌리면 다시 나타납니다.';
  } else { st.raw = raw; syncPalette(raw); st.res = padded(raw); }
  st.key = key;
  rebuildGrid(); labels();
  if (prevDims !== st.res.cols + 'x' + st.res.rows) V.fitted = false;
  afterChange(!opening); toast(note);
}
function afterChange(save = true) {
  chip(); kUpdate(); $('#sUndo').disabled = !st.setHist.length; updateUndo(); renderPickers();
  requestDraw(); if (save) persist();
}
function updateUndo() { for (const b of $$('[data-act=undo]')) b.disabled = !st.undo.length; }

// ---------- 크기와 칩 ----------
function cellCm() {
  const g = st.work.gauge; if (!g || !(g.sts > 0) || !(g.rows > 0)) return null;
  return { w: (kind() === 'filet' ? 30 : 10) / g.sts, h: 10 / g.rows };
}
function sizeText() { const c = cellCm(); if (!c) return '게이지 없음'; return '약 ' + (st.res.cols * c.w).toFixed(1) + ' × ' + (st.res.rows * c.h).toFixed(1) + 'cm'; }
function syncChip() { if (!SYNC_ON || !st.user) return ''; const t = { idle: '동기화됨', syncing: '동기화 중', offline: '오프라인', error: '동기화 오류', off: '' }[st.syncStatus] || ''; return `<span class="sync ${st.syncStatus}"><i></i>${t}</span>`; }
function chip() {
  if (!st.res) return;
  const { cols, rows } = st.res, k = kind() === 'knit';
  let b = 0; if (!k) for (const v of st.grid) b += v;
  $('#eChip').innerHTML = `<b>${cols}${k ? '코' : '칸'} × ${rows}단</b> ${syncChip()}<br>${sizeText()}, ${k ? (st.work.mode === 'round' ? '원통뜨기' : '평면뜨기') : '기둥 ' + (cols * 3 + 1) + '코, 메움 ' + Math.round(b / st.grid.length * 100) + '%'}`;
}

// ---------- 화면 그리기 ----------
const view = $('#view'), stage = $('#stage');
const V = { s: 1, tx: 0, ty: 0, fitted: false };
const BASE = 16, RL = 38, RT = 24;
let drawReq = 0;
function requestDraw() { if (!drawReq) drawReq = requestAnimationFrame(() => { drawReq = 0; drawView(); }); }
function fitView() {
  if (!st.res) return;
  const w = stage.clientWidth, h = stage.clientHeight, { cols, rows } = st.res;
  const lp = isWide() ? 76 : 0, bp = isWide() && $('#ebody').classList.contains('collapsed') && kind() === 'knit' ? 104 : 50;
  const s = Math.min((w - RL - lp - 16) / (cols * BASE), (h - RT - bp) / (rows * BASE));
  V.s = Math.max(0.12, Math.min(4, s));
  const cs = BASE * V.s;
  V.tx = RL + lp + (w - RL - lp - cols * cs) / 2; V.ty = RT + Math.max(8, (h - RT - bp + 20 - rows * cs) / 2);
  V.fitted = true;
}
function arrowLeft(dan) {
  if (kind() === 'knit') return st.work.mode === 'round' ? true : dan % 2 === 1;
  const odd = dan % 2 === 1; return st.work.dir === 'lr' ? !odd : odd;
}
// 원본 이미지의 일부를 그립니다. 도안이 이미지 밖까지 이어질 때(그림을 줄이거나 옮겼을 때)
// 아이폰, 아이패드의 사파리는 이미지 밖을 가리키는 영역을 통째로 안 그리므로, 이미지 안쪽만 잘라 같은 비율로 그립니다.
function drawClipped(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh) {
  const W = img.width, H = img.height, kx = dw / sw, ky = dh / sh;
  const ax = Math.max(0, sx), ay = Math.max(0, sy), bx = Math.min(W, sx + sw), by = Math.min(H, sy + sh);
  if (bx <= ax || by <= ay) return;
  ctx.drawImage(img, ax, ay, bx - ax, by - ay, dx + (ax - sx) * kx, dy + (ay - sy) * ky, (bx - ax) * kx, (by - ay) * ky);
}
function paintCells(ctx, x0, y0, cs, c0, c1, r0, r1, alpha, trace) {
  const { cols } = st.res, g = st.grid, k = kind() === 'knit', pal = k ? st.work.palette.map(p => p.hex) : null;
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
    const v = g[r * cols + c];
    // 밑그림 위에서는 바탕색(A)과 빈칸을 비워 두어 그림이 보이게 합니다
    if (k) { if (trace && !v) continue; ctx.fillStyle = pal[v] || '#fff'; ctx.globalAlpha = trace ? 1 : alpha; ctx.fillRect(x0 + c * cs, y0 + r * cs, cs + 0.5, cs + 0.5); ctx.globalAlpha = 1; }
    else if (v) { ctx.fillStyle = trace ? 'rgba(29,33,37,.86)' : alpha < 1 ? 'rgba(29,33,37,.78)' : '#1d2125'; ctx.fillRect(x0 + c * cs, y0 + r * cs, cs + 0.5, cs + 0.5); }
  }
  if (k && cs >= 5) for (let r = r0; r < r1; r++) for (let c = Math.max(0, c0 - 5); c < c1; c++) {
    const s = st.sym[r * cols + c]; if (!s || s === CONT) continue;
    const col = lumHex(pal[g[r * cols + c]] || '#ffffff') < 110 ? '#fff' : '#1d2125';
    if (SYM_W[s] > 1) {
      // 꽈배기가 덮는 칸들이 밝고 어두운 색이 섞여 있으면 테두리를 깔아 둡니다
      let dark = 0; const w = SYM_W[s]; for (let q = 0; q < w && c + q < cols; q++) if (lumHex(pal[g[r * cols + c + q]] || '#ffffff') < 110) dark++;
      if (dark === 0) drawCable(ctx, s, x0 + c * cs, y0 + r * cs, cs, cs, '#1d2125');
      else if (dark === w) drawCable(ctx, s, x0 + c * cs, y0 + r * cs, cs, cs, '#fff');
      else drawCable(ctx, s, x0 + c * cs, y0 + r * cs, cs, cs, '#1d2125', 'rgba(255,255,255,.92)');
    } else drawSym(ctx, s, x0 + c * cs, y0 + r * cs, cs, col);
  }
}
function gridLines(ctx, x0, y0, cs, c0, c1, r0, r1) {
  const { rows, cols } = st.res, k = kind() === 'knit';
  if (cs >= 3.5) {
    ctx.lineWidth = 1; ctx.strokeStyle = k ? 'rgba(0,0,0,.16)' : '#cfd3d8'; ctx.beginPath();
    for (let c = c0; c <= c1; c++) if (c % 5) { const x = Math.round(x0 + c * cs) + .5; ctx.moveTo(x, y0 + r0 * cs); ctx.lineTo(x, y0 + r1 * cs); }
    for (let r = r0; r <= r1; r++) if ((rows - r) % 5) { const y = Math.round(y0 + r * cs) + .5; ctx.moveTo(x0 + c0 * cs, y); ctx.lineTo(x0 + c1 * cs, y); }
    ctx.stroke();
  }
  ctx.lineWidth = 1.25; ctx.strokeStyle = k ? 'rgba(0,0,0,.42)' : '#8f969e'; ctx.beginPath();
  for (let c = c0; c <= c1; c++) if (c % 5 === 0 || c === cols) { const x = Math.round(x0 + c * cs); ctx.moveTo(x, y0 + r0 * cs); ctx.lineTo(x, y0 + r1 * cs); }
  for (let r = r0; r <= r1; r++) if ((rows - r) % 5 === 0 || r === 0) { const y = Math.round(y0 + r * cs); ctx.moveTo(x0 + c0 * cs, y); ctx.lineTo(x0 + c1 * cs, y); }
  ctx.stroke();
}
function drawView() {
  if (!st.res || $('#editor').hidden) return;
  const w = stage.clientWidth, h = stage.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
  if (view.width !== Math.round(w * dpr) || view.height !== Math.round(h * dpr)) { view.width = Math.round(w * dpr); view.height = Math.round(h * dpr); }
  if (!V.fitted) fitView();
  const ctx = view.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { cols, rows } = st.res, cs = BASE * V.s, x0 = V.tx, y0 = V.ty;
  ctx.fillStyle = '#eceef0'; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.beginPath(); ctx.rect(RL, RT, w - RL, h - RT); ctx.clip();
  ctx.fillStyle = '#fff'; ctx.fillRect(x0, y0, cols * cs, rows * cs);
  const showSrc = st.overlay && st.srcCanvas && st.res.geom, tr = showSrc && isTrace(), ov = showSrc && !tr;
  // 빈 도안은 밑그림을 칸 아래에, 자동 변환은 원본을 칸 위에 반투명하게 겹칩니다
  if (tr) { const { ox, oy, cw, ch } = st.res.geom; ctx.globalAlpha = traceOp(); drawClipped(ctx, st.srcCanvas, ox, oy, cols * cw, rows * ch, x0, y0, cols * cs, rows * cs); ctx.globalAlpha = 1; }
  const c0 = Math.max(0, Math.floor((RL - x0) / cs)), c1 = Math.min(cols, Math.ceil((w - x0) / cs));
  const r0 = Math.max(0, Math.floor((RT - y0) / cs)), r1 = Math.min(rows, Math.ceil((h - y0) / cs));
  paintCells(ctx, x0, y0, cs, c0, c1, r0, r1, ov ? 0.7 : 1, tr);
  if (ov) { const { ox, oy, cw, ch } = st.res.geom; ctx.globalAlpha = 0.35; drawClipped(ctx, st.srcCanvas, ox, oy, cols * cw, rows * ch, x0, y0, cols * cs, rows * cs); ctx.globalAlpha = 1; }
  gridLines(ctx, x0, y0, cs, c0, c1, r0, r1);
  if (st.kmode) {
    const cur = st.krow, rc = rows - cur; // 지금 단의 화면 줄 번호 (위에서부터)
    const doneTop = Math.max(0, rc + 1); // 그 아래 줄들이 다 뜬 단
    if (doneTop < rows) { ctx.fillStyle = 'rgba(140,146,152,.62)'; ctx.fillRect(x0, y0 + doneTop * cs, cols * cs, (rows - doneTop) * cs); }
    if (cur <= rows) { ctx.strokeStyle = '#c2255c'; ctx.lineWidth = 3; ctx.strokeRect(x0 - 1.5, y0 + rc * cs - 1.5, cols * cs + 3, cs + 3); }
  }
  ctx.restore();
  // 번호 자
  ctx.fillStyle = '#f6f7f8'; ctx.fillRect(0, 0, w, RT); ctx.fillRect(0, 0, RL, h);
  ctx.strokeStyle = '#d6d9dd'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, RT - .5); ctx.lineTo(w, RT - .5); ctx.moveTo(RL - .5, 0); ctx.lineTo(RL - .5, h); ctx.stroke();
  ctx.fillStyle = '#4a525a'; ctx.font = '600 11px -apple-system, "Apple SD Gothic Neo", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const step = cs >= 9 ? 5 : cs >= 4 ? 10 : 20;
  ctx.save(); ctx.beginPath(); ctx.rect(RL, 0, w - RL, RT); ctx.clip();
  for (let c = 1; c <= cols; c++) if (c % step === 0 || c === 1) { const x = x0 + (c - 0.5) * cs; if (x > RL - 10 && x < w + 10) ctx.fillText(c, x, RT / 2); }
  ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.rect(0, RT, RL, h - RT); ctx.clip();
  for (let r = 0; r < rows; r++) {
    const y = y0 + (r + 0.5) * cs; if (y < RT - 10 || y > h + 10) continue;
    const dan = rows - r;
    const curRow = st.kmode && dan === st.krow;
    if (dan % step === 0 || dan === 1 || curRow) { ctx.textAlign = 'right'; ctx.fillStyle = curRow ? '#c2255c' : '#4a525a'; ctx.fillText(dan, cs >= 11 ? RL - 16 : RL - 5, y); }
    if (cs >= 11) { ctx.textAlign = 'center'; ctx.fillStyle = curRow ? '#c2255c' : '#9aa1a8'; ctx.fillText(arrowLeft(dan) ? '←' : '→', RL - 8, y); }
  }
  ctx.restore();
}
new ResizeObserver(() => { V.fitted = false; requestDraw(); }).observe(stage);

// ---------- 손가락, 펜슬 조작 ----------
const ptrs = new Map(); let gest = null;
const local = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function cellAt(p) {
  const cs = BASE * V.s, c = Math.floor((p.x - V.tx) / cs), r = Math.floor((p.y - V.ty) / cs);
  if (p.x < RL || p.y < RT || c < 0 || r < 0 || c >= st.res.cols || r >= st.res.rows) return -1;
  return r * st.res.cols + c;
}
function setColor(i, v) { if (i < 0 || st.grid[i] === v) return false; st.grid[i] = v; if (st.res.grid[i] === v) st.edits.delete(i); else st.edits.set(i, v); return true; }
function setSym(i, v) { if (i < 0 || st.sym[i] === v) return false; st.sym[i] = v; if (!v) st.symE.delete(i); else st.symE.set(i, v); return true; }
const snapUndo = () => ({ e: new Map(st.edits), s: new Map(st.symE) });
function pushUndo(u) { st.undo.push(u); if (st.undo.length > 80) st.undo.shift(); }
function floodFill(i, v) {
  const { cols, rows } = st.res, from = st.grid[i]; if (from === v) return 0;
  const stack = [i], seen = new Uint8Array(cols * rows); let n = 0; seen[i] = 1;
  while (stack.length) { const p = stack.pop(); setColor(p, v); n++; const x = p % cols, y = (p / cols) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue; const q = ny * cols + nx; if (!seen[q] && st.grid[q] === from) { seen[q] = 1; stack.push(q); } } }
  return n;
}
function startPinch() { const [a, b] = [...ptrs.values()]; gest = { type: 'pinch', mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: V.s, tx: V.tx, ty: V.ty }; }
// 여러 칸 기호: 첫 칸(왼쪽)에 기호 번호, 나머지 칸은 CONT
function cableAnchor(i) {
  const { cols } = st.res, r = Math.floor(i / cols); let c = i % cols;
  while (c > 0 && st.sym[r * cols + c] === CONT) c--;
  const a = r * cols + c; return SYM_W[st.sym[a]] > 1 ? a : -1;
}
function clearSym(i) {
  if (i < 0) return false;
  if (st.sym[i] === CONT || SYM_W[st.sym[i]] > 1) { const a = cableAnchor(i); if (a >= 0) { const w = SYM_W[st.sym[a]]; for (let q = 0; q < w; q++) setSym(a + q, 0); return true; } }
  return setSym(i, 0);
}
function placeSym(i, v) {
  if (i < 0) return false;
  const { cols } = st.res, r = Math.floor(i / cols), w = SYM_W[v] || 1;
  if (w === 1) { if (st.sym[i] === CONT || SYM_W[st.sym[i]] > 1) clearSym(i); return setSym(i, v); }
  let c = Math.min(i % cols, cols - w); if (c < 0) return false;
  const a = r * cols + c;
  for (let q = 0; q < w; q++) if (st.sym[a + q]) clearSym(a + q);
  setSym(a, v); for (let q = 1; q < w; q++) setSym(a + q, CONT);
  return true;
}
function symAt(i) { const s = st.sym[i]; if (s !== CONT) return s; const a = cableAnchor(i); return a >= 0 ? st.sym[a] : 0; }
function paintValue(i) {
  if (kind() === 'filet') return st.grid[i] ? 0 : 1;
  if (st.layer === 'sym') return st.symSel && symAt(i) === st.symSel ? 0 : st.symSel;
  return st.color;
}
function applyPaint(i, val, first) {
  if (kind() === 'knit' && st.layer === 'sym') {
    if (SYM_W[val] > 1 && !first) return false; // 꽈배기는 탭 한 번에 하나
    return val ? placeSym(i, val) : clearSym(i);
  }
  return setColor(i, val);
}
view.addEventListener('pointerdown', e => {
  if (!st.res) return;
  const pen = e.pointerType === 'pen';
  if (pen) { st.penDown = true; if (!st.penSeen) { st.penSeen = true; if (!penOnly()) pill('펜슬로 칠하기, 손가락으로 이동과 확대', 2600); } }
  else if (st.penDown) return; // 펜슬을 쓰는 동안 손바닥 무시
  try { view.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
  ptrs.set(e.pointerId, local(e));
  if (ptrs.size === 1) {
    const p = local(e), i = cellAt(p);
    st.tapStart = { x: p.x, y: p.y, t: Date.now() };
    const canPaint = !st.kmode && (pen || (!penOnly() && (st.editing || st.tool === 'fill')));
    if (canPaint && i >= 0) {
      if (kind() === 'knit' && st.tool === 'fill' && st.layer === 'color') { const u = snapUndo(); if (floodFill(i, st.color)) { pushUndo(u); afterChange(); } gest = { type: 'none' }; return; }
      gest = { type: 'paint', pen, before: snapUndo(), val: paintValue(i), changed: false };
      gest.changed = applyPaint(i, gest.val, true); requestDraw();
    } else gest = { type: 'pan', p, tx: V.tx, ty: V.ty };
  } else if (ptrs.size === 2) {
    if (gest && gest.type === 'paint' && !gest.pen) { if (gest.changed) { st.edits = gest.before.e; st.symE = gest.before.s; rebuildGrid(); } }
    else if (gest && gest.type === 'paint' && gest.pen) return;
    startPinch(); requestDraw();
  }
});
view.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const p = local(e); ptrs.set(e.pointerId, p);
  if (!gest) return;
  if (gest.type === 'pan') { V.tx = gest.tx + p.x - gest.p.x; V.ty = gest.ty + p.y - gest.p.y; requestDraw(); }
  else if (gest.type === 'paint') { if (applyPaint(cellAt(p), gest.val)) { gest.changed = true; requestDraw(); } }
  else if (gest.type === 'pinch' && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const s = Math.max(0.12, Math.min(6, gest.s * d / gest.d)), cx = (gest.mid.x - gest.tx) / (BASE * gest.s), cy = (gest.mid.y - gest.ty) / (BASE * gest.s);
    V.s = s; V.tx = mid.x - cx * BASE * s; V.ty = mid.y - cy * BASE * s; requestDraw();
  }
});
function endPtr(e) {
  if (e.pointerType === 'pen') st.penDown = false;
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (gest && gest.type === 'paint' && ptrs.size === 0) { if (gest.changed) { pushUndo(gest.before); afterChange(); } gest = null; return; }
  if (ptrs.size === 1) { const p = [...ptrs.values()][0]; gest = { type: 'pan', p, tx: V.tx, ty: V.ty }; st.tapStart = null; }
  else if (!ptrs.size) {
    // 뜨기 모드: 거의 움직이지 않은 탭이면 그 단으로 이동
    if (st.kmode && st.tapStart && gest && gest.type === 'pan') {
      const p = local(e), moved = Math.hypot(p.x - st.tapStart.x, p.y - st.tapStart.y);
      if (moved < 8 && Date.now() - st.tapStart.t < 500) { const i = cellAt(p); if (i >= 0) setKrow(st.res.rows - Math.floor(i / st.res.cols), true); }
    }
    gest = null; st.tapStart = null;
  }
}
view.addEventListener('pointerup', endPtr); view.addEventListener('pointercancel', endPtr);
view.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey) { const p = local(e), s = Math.max(0.12, Math.min(6, V.s * Math.exp(-e.deltaY / 200))), cx = (p.x - V.tx) / (BASE * V.s), cy = (p.y - V.ty) / (BASE * V.s); V.s = s; V.tx = p.x - cx * BASE * s; V.ty = p.y - cy * BASE * s; }
  else { V.tx -= e.deltaX; V.ty -= e.deltaY; }
  requestDraw();
}, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
$('#fit').addEventListener('click', () => { V.fitted = false; requestDraw(); });
let pillT = 0;
function pill(t, ms) { const p = $('#pill'); clearTimeout(pillT); if (!t) { p.hidden = true; return; } p.textContent = t; p.hidden = false; if (ms) pillT = setTimeout(() => { p.hidden = true; refreshPill(); }, ms); }
function refreshPill() {
  if (penOnly()) { pill(st.tool === 'fill' ? '채우기: 펜슬로 탭한 칸과 이어진 같은 색을 모두 칠합니다' : ''); return; }
  if (st.tool === 'fill') pill('채우기: 탭한 칸과 이어진 같은 색을 모두 칠합니다');
  else if (st.editing) pill('수정 중: 한 손가락으로 칠하고, 두 손가락으로 이동');
  else pill('');
}

// ---------- 한 단씩 뜨기 ----------
function setKmode(on, quiet) {
  st.kmode = on; st.editing = false; if (on) st.tool = 'paint';
  $('#ebody').classList.toggle('kmode', on); document.body.classList.toggle('kmode', on); $('#kbar').hidden = !on;
  if (on) { pill(''); setKrow(st.krow, false); centerRow(); if (!quiet) toast('뜨기 모드: 칸 수정이 잠깁니다. 다 뜬 단은 회색으로 바뀝니다.'); }
  else refreshPill();
  syncToolState(); requestDraw();
}
function setKrow(n, center) {
  if (!st.res) return;
  const rows = st.res.rows, old = st.krow; st.krow = Math.max(1, Math.min(rows + 1, n));
  kUpdate(); requestDraw(); if (center) centerRow(); if (st.krow !== old) persist();
}
function centerRow() {
  if (!st.res) return;
  if (!V.fitted) fitView();
  const cs = BASE * V.s, r = st.res.rows - Math.min(st.krow, st.res.rows), h = stage.clientHeight;
  V.ty = (h - 150) / 2 - (r + 0.5) * cs + RT; requestDraw();
}
// 한 단의 뜨는 순서대로 묶어 읽기
function rowText(dan) {
  const { cols, rows } = st.res, r = rows - dan, left = arrowLeft(dan), k = kind() === 'knit';
  const order = left ? [...Array(cols).keys()].reverse() : [...Array(cols).keys()];
  const items = [], doneCable = new Set();
  for (const c of order) {
    const i = r * cols + c;
    if (k) {
      const s = st.sym[i];
      if (s === CONT || SYM_W[s] > 1) { const a = cableAnchor(i); if (a < 0 || doneCable.has(a)) continue; doneCable.add(a); const v = st.sym[a]; items.push({ key: 'c' + a, label: `<em>${SYM[v]}</em> (${LET(st.grid[a])}, ${SYM_W[v]}코)`, n: 1, solo: true }); continue; }
      const key = st.grid[i] + '|' + s, last = items[items.length - 1];
      if (last && last.key === key) last.n++; else items.push({ key, label: LET(st.grid[i]) + (s ? ' <em>' + SYM[s] + '</em>' : ''), n: 1 });
    } else {
      const v = st.grid[i], key = 'f' + v, last = items[items.length - 1];
      if (last && last.key === key) last.n++; else items.push({ key, label: v ? '메움' : '빈칸', n: 1 });
    }
  }
  return items.map(x => x.solo ? x.label : x.label + ' ' + x.n).join(', ');
}
function kUpdate() {
  if (!st.res || !st.kmode) return;
  const rows = st.res.rows, n = st.krow, k = kind() === 'knit', u = k ? '코' : '칸';
  if (n > rows) { $('#kRow').textContent = '완성!'; $('#kSub').textContent = rows + '단을 모두 떴습니다'; $('#kIns').innerHTML = '수고했어요. "1단부터 다시"를 누르면 처음부터 다시 셉니다.'; }
  else {
    const left = arrowLeft(n);
    $('#kRow').textContent = n + '단 / ' + rows + '단';
    $('#kSub').textContent = (left ? '← 오른쪽에서 왼쪽으로' : '→ 왼쪽에서 오른쪽으로') + ', ' + st.res.cols + u + (k ? '' : ' (기둥 ' + (st.res.cols * 3 + 1) + '코)');
    $('#kIns').innerHTML = rowText(n);
  }
  $('#kPrev').disabled = n <= 1; $('#kNext').disabled = n > rows;
}
$('#kPrev').addEventListener('click', () => setKrow(st.krow - 1, true));
$('#kNext').addEventListener('click', () => { setKrow(st.krow + 1, true); if (st.krow > st.res.rows) toast('마지막 단까지 다 떴어요!'); });
$('#kReset').addEventListener('click', () => setKrow(1, true));

// ---------- 도구 막대 ----------
function tools() {
  const k = kind() === 'knit', img = st.work.source === 'image';
  const t = [['edit', 'pen', '칠하기'], ...(k ? [['fill', 'bucket', '채우기']] : []), ['undo', 'undo', '되돌리기'], ...(img ? [['over', 'over', '원본 겹침']] : []), ['size', 'size', k ? '코와 단' : '칸과 단'], ['kmode', 'play', '뜨기'], ['set', 'set', '설정'], ['save', 'save', '저장']];
  const html = wide => t.filter(x => !(wide && x[0] === 'set')).map(([a, ic, l]) => `<button class="tb" data-act="${a}" ${a === 'edit' || a === 'fill' || a === 'over' || a === 'kmode' ? 'aria-pressed="false"' : ''}>${svg(ic)}${l}</button>`).join('');
  $('#rail').innerHTML = html(true); $('#bar').innerHTML = html(false);
  syncToolState();
}
function syncToolState() {
  const po = penOnly();
  for (const b of $$('[data-act=edit]')) b.setAttribute('aria-pressed', po ? st.tool !== 'fill' : st.editing && st.tool !== 'fill');
  for (const b of $$('[data-act=fill]')) b.setAttribute('aria-pressed', st.tool === 'fill');
  for (const b of $$('[data-act=over]')) b.setAttribute('aria-pressed', st.overlay);
  for (const b of $$('[data-act=kmode]')) b.setAttribute('aria-pressed', st.kmode);
  updateUndo();
  // 뜨기 모드에서는 고치는 도구를 잠금
  for (const b of $$('[data-act=edit],[data-act=fill],[data-act=undo],[data-act=size]')) if (st.kmode) b.disabled = true; else if (b.dataset.act !== 'undo') b.disabled = false;
  if (!st.kmode) updateUndo();
}
function onTool(a) {
  if (a === 'edit') { if (penOnly()) st.tool = 'paint'; else if (st.tool === 'fill') { st.tool = 'paint'; st.editing = true; } else st.editing = !st.editing; refreshPill(); }
  else if (a === 'fill') { st.tool = st.tool === 'fill' ? 'paint' : 'fill'; if (st.tool === 'fill') { st.layer = 'color'; renderPickers(); } refreshPill(); }
  else if (a === 'undo') { const u = st.undo.pop(); if (u) { st.edits = u.e; st.symE = u.s; rebuildGrid(); afterChange(); } }
  else if (a === 'over') { st.overlay = !st.overlay; requestDraw(); }
  else if (a === 'size') sizeModal();
  else if (a === 'set') openPanel();
  else if (a === 'save') saveModal();
  else if (a === 'kmode') setKmode(!st.kmode);
  syncToolState();
}
for (const el of [$('#rail'), $('#bar')]) el.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) onTool(b.dataset.act); });

// ---------- 색과 기호 고르기 ----------
function pickerHtml() {
  const pal = st.work.palette;
  const sw = pal.map((p, i) => `<button class="sw" data-c="${i}" aria-pressed="${st.layer === 'color' && st.color === i}" style="background:${escH(p.hex)};color:${lumHex(p.hex) < 120 ? '#fff' : '#1d2125'}" aria-label="${LET(i)} ${escH(p.name)}">${LET(i)}</button>`).join('');
  const sy = SYM.map((_, i) => `<button class="sy${SYM_W[i] > 1 ? ' wide' : ''}" data-s="${i}" aria-pressed="${st.layer === 'sym' && st.symSel === i}" aria-label="${SYM_SHORT[i]}" title="${SYM_SHORT[i]}"><img src="${SYM_ICONS[i]}" width="${SYM_W[i] > 1 ? 40 : 28}" height="28" alt=""><small>${SYM_LABEL[i].split('|').join('<br>')}</small></button>`).join('');
  return { sw, sy };
}
function renderPickers() {
  if (!st.work || kind() !== 'knit') { $('#strip').innerHTML = ''; $('#dock').innerHTML = ''; $('#dock').classList.remove('knit'); return; }
  const { sw, sy } = pickerHtml(), add = '<button class="sw add" data-add="1" aria-label="색 추가">＋</button>';
  $('#strip').innerHTML = sw + add + '<span class="vsep"></span>' + sy;
  $('#dock').innerHTML = sw + add + '<span class="vsep"></span>' + sy; $('#dock').classList.add('knit');
  $('#panelColors').innerHTML = sw; $('#panelSyms').innerHTML = sy;
  // 범례: 쓴 색과 기호, 개수
  const pal = st.work.palette, cc = new Array(pal.length).fill(0), sc = new Map();
  if (st.grid && st.sym && st.res) { for (const v of st.grid) if (v < cc.length) cc[v]++; for (const v of st.sym) if (v && v !== CONT) sc.set(v, (sc.get(v) || 0) + 1); }
  const lgC = pal.map((p, i) => cc[i] ? `<div class="lg"><i style="background:${escH(p.hex)}"></i><span>${LET(i)}${p.name ? ' ' + escH(p.name) : ''}</span><b>${cc[i]}코</b></div>` : '').join('');
  const lgS = [...sc.keys()].sort((x, y) => x - y).map(v => `<div class="lg"><img src="${SYM_ICONS[v]}" alt=""><span>${SYM[v]}</span><b>${sc.get(v)}${SYM_W[v] > 1 ? '곳' : '코'}</b></div>`).join('');
  $('#legend').innerHTML = lgC + lgS || '<p class="note">아직 칠한 칸이 없습니다.</p>';
  for (const b of $$('#knitMode button')) b.setAttribute('aria-pressed', b.dataset.m === (st.work.mode || 'flat'));
}
function onPick(e) {
  const c = e.target.closest('[data-c]'), s = e.target.closest('[data-s]'), a = e.target.closest('[data-add]');
  if (c) { const i = +c.dataset.c; if (st.layer === 'color' && st.color === i) colorModal(i); else { st.layer = 'color'; st.color = i; renderPickers(); } }
  else if (s) { st.layer = 'sym'; st.symSel = +s.dataset.s; if (st.tool === 'fill') st.tool = 'paint'; syncToolState(); refreshPill(); renderPickers(); }
  else if (a) addColor();
}
for (const el of ['#strip', '#dock', '#panelColors', '#panelSyms']) $(el).addEventListener('click', onPick);
$('#addColor').addEventListener('click', addColor);
$('#knitMode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; st.work.mode = b.dataset.m; renderPickers(); chip(); requestDraw(); persist(); });
function addColor() {
  const pal = st.work.palette; if (pal.length >= 16) { toast('색은 16개까지 쓸 수 있습니다.'); return; }
  const used = new Set(pal.map(p => p.hex.toLowerCase()));
  const hex = DEF_PAL.find(h => !used.has(h)) || '#888888';
  pal.push({ hex, name: '', user: true }); st.layer = 'color'; st.color = pal.length - 1; renderPickers(); persist(); colorModal(st.color);
}
function colorModal(i) {
  const p = st.work.palette[i], img = st.work.source === 'image';
  const others = st.work.palette.map((q, j) => j === i ? '' : `<button class="sw" data-merge="${j}" style="background:${escH(q.hex)};color:${lumHex(q.hex) < 120 ? '#fff' : '#1d2125'}">${LET(j)}</button>`).join('');
  let count = 0; for (const v of st.grid) if (v === i) count++;
  openModal(`<h3>색 ${LET(i)} <button class="btn ghost sm" data-x>닫기</button></h3>
    <div class="grp"><span class="lab">이름</span><input id="cName" type="text" value="${escH(p.name)}" placeholder="예: 아이보리"></div>
    <div class="grp"><span class="lab">색 <b>${count}코</b></span><input id="cHex" type="color" value="${escH(p.hex)}" style="width:100%;height:46px;border:1px solid var(--line);border-radius:12px;background:#fff"></div>
    ${st.work.palette.length > 1 ? `<div class="grp"><span class="lab">다른 색으로 합치기</span><div class="picks">${others}</div>${img ? '<p class="note">합치면 이미지 변환을 끝내고 지금 칸 상태로 고정합니다.</p>' : ''}</div>` : ''}
    <button class="btn pri" data-ok>완료</button>`, m => {
    const done = () => { p.name = $('#cName').value.trim(); p.hex = $('#cHex').value; p.user = true; closeModal(); renderPickers(); requestDraw(); persist(); };
    m.querySelector('[data-ok]').onclick = done; m.querySelector('[data-x]').onclick = done;
    for (const b of m.querySelectorAll('[data-merge]')) b.onclick = () => { closeModal(); mergeColor(i, +b.dataset.merge); };
  });
}
function mergeColor(from, to) {
  if (st.work.source === 'image') freeze(true);
  const fix = v => v === from ? (to > from ? to - 1 : to) : (v > from ? v - 1 : v);
  const g = st.work.base.grid; for (let i = 0; i < g.length; i++) g[i] = fix(g[i]);
  const fm = m => { for (const [i, v] of m) m.set(i, fix(v)); };
  fm(st.edits); st.undo.forEach(u => fm(u.e));
  st.work.palette.splice(from, 1);
  st.color = Math.min(st.color, st.work.palette.length - 1);
  st.raw = computeRaw(); st.res = padded(st.raw); rebuildGrid();
  // 합친 결과가 바탕과 같아진 수정은 정리
  for (const [i, v] of [...st.edits]) if (st.res.grid[i] === v) st.edits.delete(i);
  afterChange(); toast(LET(from) + ' 색을 ' + LET(fix(from)) + ' 색으로 합쳤습니다.');
}
// 이미지 변환 끝내기: 지금 칸 상태를 바탕 데이터로 고정
function freeze(silent) {
  const w = st.work; if (w.source !== 'image') return;
  w.base = { cols: st.res.cols, rows: st.res.rows, grid: Uint8Array.from(st.grid) };
  w.source = 'chart'; w.settings = undefined; w.key = undefined; w.stash = []; w.setHist = []; w.convK = undefined; w.lock = null; st.lockGrid = null;
  st.pad = { t: 0, b: 0, l: 0, r: 0 }; w.pad = st.pad; st.edits = new Map(); st.undo = []; st.stash = new Map(); st.setHist = []; st.key = 'chart';
  st.overlay = false; st.src = null; st.srcCanvas = null;
  store.blobDel(w.id).catch(() => {});
  st.raw = computeRaw(); st.res = padded(st.raw); rebuildGrid();
  setupEditorUI(); afterChange();
  if (!silent) toast('이미지 변환을 끝내고 지금 칸 상태로 고정했습니다.');
}
$('#freeze').addEventListener('click', () => openModal(`<h3>이미지 변환 끝내기</h3><p class="note">지금 도안을 칸 데이터로 고정합니다. 이후에는 변환 설정과 원본 겹쳐 보기를 쓸 수 없고, 칸 수정과 저장은 그대로 됩니다.</p><div class="two"><button class="btn" data-n>취소</button><button class="btn pri" data-y>고정하기</button></div>`, m => { m.querySelector('[data-n]').onclick = closeModal; m.querySelector('[data-y]').onclick = () => { closeModal(); freeze(); }; }));

// ---------- 패널 (좁은 화면: 시트, 아이패드 가로: 오른쪽) ----------
function openPanel() { $('#panel').classList.add('open'); $('#pscrim').classList.add('on'); }
function closePanel() { $('#panel').classList.remove('open'); $('#pscrim').classList.remove('on'); }
$('#pClose').addEventListener('click', closePanel);
function setCollapsed(v) { $('#ebody').classList.toggle('collapsed', v); st.prefs.collapsed = v; savePrefs(); V.fitted = false; requestDraw(); }
$('#pFold').addEventListener('click', () => setCollapsed(true));
$('#edgetab').addEventListener('click', () => setCollapsed(false));
function setupEditorUI() {
  const w = st.work, k = w.kind === 'knit', img = w.source === 'image';
  $('#eName').textContent = w.name;
  $('#secPick').hidden = !k; $('#secConv').hidden = !img; $('#secPic').hidden = !img; $('#secSrc').hidden = !img; $('#secDir').hidden = k;
  for (const el of $$('#secConv [data-k]')) el.hidden = el.dataset.k !== w.kind;
  traceUI(); lockUI();
  $('#nLab').textContent = k ? '가로 코수' : '가로 칸수';
  $('#pTitle').textContent = k ? '색과 기호, 설정' : '설정';
  $('#dir').value = w.dir || 'rl';
  if (img) { $('#srcName').textContent = (w.imgName || '원본 이미지') + '\n설정을 바꾸면 바로 다시 만듭니다'; $('#srcThumb').src = st.srcCanvas ? st.srcCanvas.toDataURL('image/jpeg', 0.6) : ''; }
  $('#ebody').classList.toggle('collapsed', !!st.prefs.collapsed);
  $('#penOnly').checked = penOnly();
  gaugeNow(); tools(); renderPickers(); refreshPill();
}
// 변환 설정 입력
const setMode = m => { st.fmode = m; modeUI(); schedule(); };
$('#fMode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); });
$('#N').addEventListener('input', () => { $('#Nr').value = $('#N').value; schedule(); });
$('#Nr').addEventListener('input', () => { $('#N').value = $('#Nr').value; schedule(); });
$('#Nm').addEventListener('click', () => { $('#N').value = Math.max(10, (+$('#N').value || 60) - 1); $('#Nr').value = $('#N').value; schedule(); });
$('#Np').addEventListener('click', () => { $('#N').value = Math.min(250, (+$('#N').value || 60) + 1); $('#Nr').value = $('#N').value; schedule(); });
for (const id of ['dark', 'lstr', 'cov', 'contrast', 'cdel', 'lw', 'c4', 'carve', 'inv', 'island', 'mg', 'rowsFix', 'kc', 'picW']) $('#' + id).addEventListener('input', schedule);
const curPic = () => +$('#picW').value || (st.raw && st.raw.picCols) || +$('#N').value;
$('#picR').addEventListener('input', () => { $('#picW').value = $('#picR').value; schedule(); });
$('#picM').addEventListener('click', () => { $('#picW').value = Math.max(3, curPic() - 1); schedule(); });
$('#picP').addEventListener('click', () => { $('#picW').value = Math.min(400, curPic() + 1); schedule(); });
$('#picAuto').addEventListener('click', () => { $('#picW').value = 0; schedule(); });
const nudge = (dx, dy) => { $('#offX').value = (+$('#offX').value || 0) + dx; $('#offY').value = (+$('#offY').value || 0) + dy; schedule(); };
$('#offL').addEventListener('click', () => nudge(-1, 0)); $('#offR').addEventListener('click', () => nudge(1, 0));
$('#offU').addEventListener('click', () => nudge(0, -1)); $('#offD').addEventListener('click', () => nudge(0, 1));
$('#offC').addEventListener('click', () => { $('#offX').value = 0; $('#offY').value = 0; schedule(); });
$('#tMode').addEventListener('click', e => {
  const b = e.target.closest('[data-t]'); if (!b || $('#trace').value === b.dataset.t) return;
  const t = b.dataset.t === '1'; $('#trace').value = t ? '1' : '0'; st.overlay = t;
  traceUI(); syncToolState(); schedule();
  toast(t ? '칸을 비우고 그림을 밑그림으로 깔았습니다. 그림을 따라 칠하세요. "설정 되돌리기"로 돌아갈 수 있습니다.' : '그림을 다시 자동으로 칸에 옮겼습니다. 직접 칠한 칸은 그대로 남습니다.');
});
$('#traceOp').addEventListener('input', () => { st.prefs.traceOp = +$('#traceOp').value / 100; savePrefs(); traceUI(); requestDraw(); });
$('#dir').addEventListener('input', () => { st.work.dir = $('#dir').value; requestDraw(); persist(); });
$('#penOnly').addEventListener('change', () => { st.prefs.penOnly = $('#penOnly').checked; savePrefs(); if (st.prefs.penOnly) st.editing = false; syncToolState(); refreshPill(); toast(st.prefs.penOnly ? '이제 펜슬로만 칠합니다. 손가락은 이동과 확대만 합니다.' : '손가락으로도 칠할 수 있습니다. "칠하기"를 켜고 쓰세요.'); });
$('#sUndo').addEventListener('click', () => { let s = st.setHist.pop(); if (!s) return; clearTimeout(timer); const was = $('#trace').value, lk = st.work.lock; if (lk) s = Object.assign({}, s, { N: String(lk.cols), rowsFix: String(lk.rows) }); applySnap(s); if ($('#trace').value !== was) { st.overlay = isTrace(); syncToolState(); } st.lastSet = snap(); run(true); });
$('#sReset').addEventListener('click', () => { const d = Object.assign({}, DEFAULTS[kind()], { N: $('#N').value, rowsFix: $('#rowsFix').value, picW: $('#picW').value, offX: $('#offX').value, offY: $('#offY').value, trace: $('#trace').value }); if (sameSnap(d, snap())) return; clearTimeout(timer); applySnap(d); run(false); });
$('#srcChange').addEventListener('click', () => { st.pending = { flow: 'replaceSrc' }; $('#fileImg').click(); });


// ---------- 설정 설명 (? 버튼) ----------
const PAT = {
  ring: ['..#####..', '.#.....#.', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '.#.....#.', '..#####..'],
  ringThick: ['..#####..', '.#######.', '###...###', '##.....##', '##.....##', '##.....##', '###...###', '.#######.', '..#####..'],
  ringGap: ['..##.##..', '.#.....#.', '#.......#', '.........', '#.......#', '#.......#', '.........', '.#.....#.', '..##.##..'],
  disc: ['..#####..', '.#######.', '#########', '#########', '#########', '#########', '#########', '.#######.', '..#####..'],
  discSmall: ['.........', '...###...', '..#####..', '.#######.', '.#######.', '.#######.', '..#####..', '...###...', '.........'],
  face: ['..#####..', '.#######.', '##.###.##', '##.###.##', '#########', '#.#####.#', '##.....##', '.#######.', '..#####..'],
  frame: ['#########', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '#########'],
  frameCross: ['#########', '#...#...#', '#...#...#', '#...#...#', '#########', '#...#...#', '#...#...#', '#...#...#', '#########'],
  diag: ['#.......', '.#......', '..#.....', '...#....', '....#...', '.....#..', '......#.', '.......#'],
  stair: ['##......', '.##.....', '..##....', '...##...', '....##..', '.....##.', '......##', '.......#'],
  heart: ['.........', '.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'],
};
const inv = p => p.map(r => [...r].map(ch => ch === '#' ? '.' : '#').join(''));
const pad = (p, n) => { const w = p[0].length + 2 * n, e = '.'.repeat(w); return [...Array(n).fill(e), ...p.map(r => '.'.repeat(n) + r + '.'.repeat(n)), ...Array(n).fill(e)]; };
function mini(p) {
  const cs = 10, rows = p.length, cols = p[0].length, c = document.createElement('canvas'); c.width = cols * cs + 1; c.height = rows * cs + 1;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#1d2125';
  p.forEach((r, i) => [...r].forEach((ch, j) => { if (ch === '#') x.fillRect(j * cs, i * cs, cs, cs); }));
  x.strokeStyle = '#cfd3d8'; x.lineWidth = 1; x.beginPath();
  for (let j = 0; j <= cols; j++) { x.moveTo(j * cs + .5, 0); x.lineTo(j * cs + .5, rows * cs); }
  for (let i = 0; i <= rows; i++) { x.moveTo(0, i * cs + .5); x.lineTo(cols * cs, i * cs + .5); }
  x.stroke(); return c.toDataURL();
}
const INFO = {
  fmode: { t: '표현 방식', b: '<p>그림을 칸으로 바꾸는 방법입니다.</p><p><b>윤곽선</b>: 그림의 테두리 선만 따라서 칸을 칠하고, 안쪽은 비워 둡니다.</p><ul><li>이런 그림에 좋아요: 펜으로 그린 그림, 색칠공부 같은 선 그림, 일러스트</li></ul><p><b>면 채움</b>: 모양 전체를 꽉 채워서 칠하고, 눈이나 무늬 같은 안쪽 선은 빈칸으로 남깁니다.</p><ul><li>이런 그림에 좋아요: 사진, 그림자 같은 실루엣, 로고</li></ul><p>잘 모르겠으면 둘 다 눌러 보고 원래 그림과 더 비슷한 쪽을 고르세요. 바꿔도 고친 칸은 따로 보관됩니다.</p>', ex: [['윤곽선: 동그라미 → 고리', PAT.ring], ['면 채움: 동그라미 → 꽉 찬 원', PAT.disc]] },
  dark: { t: '선으로 볼 어두운 정도', b: '<p>그림에서 얼마나 진한 부분까지 선으로 볼지 정합니다. 숫자가 클수록 연한 선까지 잡습니다.</p><ul><li><b>낮추면</b>: 진한 검은 선만 남아요. 잔선이나 색칠 경계까지 잡힐 때 낮추세요.</li><li><b>높이면</b>: 연한 회색 선이나 연필 선도 잡혀요. 선이 빠지거나 끊길 때 높이세요.</li></ul><p>기본값 150에서 시작해 10~20씩 바꿔 보세요.</p>', ex: [['낮게: 진한 테두리만', PAT.frame], ['높게: 안쪽 연한 선까지', PAT.frameCross]] },
  lstr: { t: '칸 판정 강도', b: '<p>선이 칸을 얼마나 지나가야 그 칸을 메울지 정합니다.</p><ul><li><b>낮추면</b>: 조금만 걸쳐도 메워서 선이 두껍고 진해져요.</li><li><b>높이면</b>: 선이 칸을 충분히 지나가야 메워서 선이 가늘고 깔끔해져요.</li></ul><p>끊긴 선은 강도와 상관없이 자동으로 다시 잇습니다.</p>', ex: [['낮게: 두꺼운 선', PAT.ringThick], ['높게: 가는 선', PAT.ring]] },
  cov: { t: '면 채움 기준', b: '<p>면 채움 방식에서, 칸 안이 그림으로 얼마나 차 있어야 메움칸으로 할지 정합니다.</p><ul><li><b>낮추면</b>: 가장자리 칸까지 메워서 모양이 조금 커지고 통통해져요.</li><li><b>높이면</b>: 확실히 찬 칸만 메워서 모양이 조금 작고 날씬해져요.</li></ul>', ex: [['낮게: 통통하게', PAT.disc], ['높게: 날씬하게', PAT.discSmall]] },
  contrast: { t: '연한 색 선도 찾기, 연한 선 민감도', b: '<p>검은 선이 아니어도 주변보다 어두운 선(연필, 색 펜, 흐린 선)을 선으로 찾습니다.</p><ul><li><b>켜면</b>: 색깔 있는 그림에서 선이 덜 빠져요.</li><li><b>민감도를 높이면</b>: 더 연한 선까지 찾아요. 낮추면 뚜렷한 선만 찾아요.</li></ul><p>색칠한 경계까지 선으로 잡혀서 지저분해지면 민감도를 낮추거나 끄세요.</p>', ex: [['끄면: 연한 부분이 빠짐', PAT.ringGap], ['켜면: 선이 이어짐', PAT.ring]] },
  lw: { t: '선 두께', b: '<p>윤곽선을 몇 칸 두께로 그릴지 정합니다.</p><ul><li><b>1칸</b>: 가늘고 섬세해요. 대부분 이걸 쓰면 됩니다.</li><li><b>2칸</b>: 굵고 또렷해요. 칸수가 많은 큰 도안이나 멀리서 볼 작품에 좋아요.</li></ul>', ex: [['1칸', PAT.ring], ['2칸', PAT.ringThick]] },
  c4: { t: '대각선을 계단형으로 잇기', b: '<p>비스듬한 선에서 칸끼리 모서리만 닿으면, 실제 뜨개에서는 선이 끊겨 보일 수 있습니다. 켜면 칸을 하나씩 더 채워서 변끼리 닿는 계단 모양으로 잇습니다.</p><ul><li><b>켜면</b>: 선이 끊김 없이 이어져 보여요. 대신 조금 두꺼워져요.</li><li><b>끄면</b>: 더 가늘지만 비스듬한 부분이 점선처럼 보일 수 있어요.</li></ul>', ex: [['끄면: 모서리만 닿음', PAT.diag], ['켜면: 계단으로 이어짐', PAT.stair]] },
  carve: { t: '면 안의 선은 빈칸으로', b: '<p>면 채움 방식에서 모양 안쪽의 선(눈, 입, 무늬)을 빈칸으로 남겨서 보이게 합니다.</p><ul><li><b>켜면</b>: 꽉 찬 모양 안에 얼굴이나 무늬가 보여요.</li><li><b>끄면</b>: 안쪽 선 없이 실루엣만 남아요.</li></ul>', ex: [['끄면: 실루엣만', PAT.disc], ['켜면: 안쪽 선이 보임', PAT.face]] },
  inv: { t: '메움칸과 빈칸 반전', b: '<p>메움칸과 빈칸을 서로 바꿉니다. 그림은 빈칸(구멍)으로 보이게 하고 바탕을 메우고 싶을 때 씁니다.</p><ul><li>예: 테이블보 가운데에 하트 모양 구멍을 내고 싶을 때</li></ul>', ex: [['그대로', PAT.heart], ['반전', inv(PAT.heart)]] },
  mg: { t: '여백', b: '<p>그림 둘레에 비워 둘 칸 수입니다. 자동이면 방안뜨기는 가로 40칸 이상일 때 2칸, 그보다 작으면 1칸이고, 대바늘은 0칸입니다.</p><ul><li><b>0칸</b>: 그림이 가장자리까지 꽉 차요.</li><li><b>늘리면</b>: 테두리에 여유가 생겨서 가장자리 마무리가 편해요.</li></ul>', ex: [['0칸', PAT.heart], ['2칸', pad(PAT.heart, 2)]] },
  canvas: { t: '도안 크기', b: '<p>완성할 도안 전체의 가로 칸수(대바늘은 코수)와 세로 단수입니다.</p><ul><li><b>세로 단수 0</b>: 그림 비율에 맞춰 자동으로 정해요.</li><li><b>숫자를 넣으면</b>: 그 크기로 고정해요. 그림은 아래 "그림 크기"만큼 들어가고, 남는 곳은 빈칸(대바늘은 바탕색 A)이 돼요.</li></ul><p>도안 크기는 그대로 두고 가장자리에 단이나 칸만 붙이고 자르려면 도구 막대의 "칸과 단"을 쓰세요.</p>', ex: [['그림에 맞춘 도안', PAT.heart], ['도안을 크게 고정', pad(PAT.heart, 3)]] },
  picW: { t: '그림 크기', b: '<p>도안 안에서 그림이 차지하는 가로 칸수(코수)입니다. 세로는 그림 비율대로 따라가요.</p><ul><li><b>자동</b>: 여백을 뺀 도안 너비에 꽉 차게 넣어요. 세로 단수를 정했으면 세로에도 들어가도록 줄여요.</li><li><b>숫자를 넣으면</b>: 그 크기로 만들어요. 도안보다 크면 넘치는 부분은 잘려요.</li></ul><p>테이블보 가운데에 작은 무늬를 넣을 때처럼, 도안은 크게 두고 그림만 작게 할 때 써요.</p>', ex: [['자동 (꽉 차게)', pad(PAT.heart, 1)], ['그림만 작게', pad(['.###.', '#####', '#####', '.###.', '..#..'], 3)]] },
  trace: { t: '시작 도안', b: '<p>이미지로 만든 도안을 어떻게 시작할지 고릅니다.</p><ul><li><b>자동 변환</b>: 그림을 읽어 칸을 자동으로 채워요. 틀린 칸만 고치면 돼요.</li><li><b>빈 도안</b>: 그림은 밑그림으로만 깔리고 칸은 모두 비어 있어요. 펜슬로 그림을 따라 직접 칠하세요. 대바늘은 그림에서 뽑은 색이 팔레트에 들어 있어요.</li></ul><p>둘 사이를 바꿔도 직접 칠하거나 지운 칸은 그대로 남아요. 밑그림은 도구 막대의 "원본 겹침"으로 켜고 끄고, "밑그림 진하기"로 진하기를 바꿔요. 저장하는 PNG와 Excel에는 밑그림이 들어가지 않아요.</p>' },
  lock: { t: '도안 고정', b: '<p>켜면 지금 그려 둔 도안(칸)은 그대로 두고, 그림만 움직이거나 크기를 바꿀 수 있어요. 원본 겹침도 함께 켜져요.</p><ul><li><b>켰을 때</b>: 그림 크기와 위치를 바꿔도 칸은 바뀌지 않아요. 그림의 다른 부분에 맞춰 이어 그리거나, 그림을 다시 맞춰 볼 때 좋아요. 도안 크기와 변환 설정은 잠겨요.</li><li><b>껐을 때</b>: 그림 크기나 위치를 바꾸면 도안을 새로 만들고, 그전에 고친 칸은 따로 보관돼요. 끄는 순간에는 화면의 도안이 그대로 남아요.</li></ul><p>세로 단수가 자동(0)이면 켤 때 지금 단수로 정해져요.</p>' },
  pos: { t: '그림 위치', b: '<p>화살표를 누를 때마다 그림이 1칸씩 움직입니다. "가운데로"를 누르면 가운데로 돌아와요. 도안 밖으로 나간 부분은 잘려요.</p><p>그림 크기나 위치를 바꾸면 그전에 고친 칸은 따로 보관되고, "설정 되돌리기"로 다시 돌아와요. 그려 둔 칸을 그대로 두고 그림만 옮기려면 "도안 고정"을 켜세요.</p>', ex: [['가운데', pad(PAT.heart, 2)], ['왼쪽 위로 옮김', [...pad(PAT.heart, 2).slice(2).map(r => r.slice(2) + '..'), '.............', '.............']]] },
  knitMode: { t: '뜨는 방식', b: '<p>도안을 읽는 방향이 달라집니다.</p><ul><li><b>평면뜨기</b>: 앞뒤로 왔다 갔다 뜰 때. 1단은 오른쪽에서 왼쪽, 2단은 왼쪽에서 오른쪽으로 번갈아 읽어요.</li><li><b>원통뜨기</b>: 둥글게 돌려 뜰 때(모자, 넥워머). 모든 단을 오른쪽에서 왼쪽으로 읽어요.</li></ul><p>왼쪽 단 번호 옆 화살표가 이 방향대로 바뀝니다.</p>' },
  penOnly: { t: '펜슬로만 칠하기', b: '<p>켜면 칠하기나 채우기가 선택되어 있어도 손가락으로 도안을 만지면 칠하지 않고, 화면 이동과 확대만 합니다. 칠하기와 채우기는 펜슬로만 됩니다.</p><ul><li>아이패드에서는 처음부터 켜져 있어요.</li><li>아이폰처럼 펜슬이 없는 기기에서는 꺼 두고, "칠하기"를 켜서 손가락으로 칠하세요.</li></ul><p>이 설정은 기기마다 따로 저장됩니다.</p>' },
  dir: { t: '1단 시작 방향', b: '<p>1단을 어느 쪽에서 시작해 뜨는지 정합니다. 2단부터는 단마다 방향이 바뀌어요.</p><ul><li><b>오른쪽 → 왼쪽</b>: 오른손잡이가 보통 뜨는 방향이에요.</li><li><b>왼쪽 → 오른쪽</b>: 왼손잡이이거나 반대쪽에서 시작할 때 고르세요.</li></ul><p>왼쪽 단 번호 옆 화살표가 이 방향대로 바뀝니다.</p>' },
};
function infoModal(k) {
  const d = INFO[k]; if (!d) return;
  const ex = d.ex ? `<div class="exs">${d.ex.map(([cap, p]) => `<figure><img src="${mini(p)}" width="${p[0].length * 10 + 1}" height="${p.length * 10 + 1}" alt=""><figcaption>${cap}</figcaption></figure>`).join('')}</div>` : '';
  openModal(`<h3>${d.t} <button class="btn ghost sm" data-x>닫기</button></h3><div class="ibody">${d.b}</div>${ex}`, m => { m.querySelector('[data-x]').onclick = closeModal; });
}
document.addEventListener('click', e => { const b = e.target.closest('.info'); if (!b) return; e.preventDefault(); e.stopPropagation(); infoModal(b.dataset.info); }, true);

// ---------- 칸과 단 (코와 단) ----------
function adjust(side, d) {
  if (!st.raw || !d) return false;
  const { cols, rows } = st.res, nc = cols + (side === 'l' || side === 'r' ? d : 0), nr = rows + (side === 't' || side === 'b' ? d : 0);
  if (nc < 2 || nr < 2 || nc > 400 || nr > 600) { toast(nc < 2 || nr < 2 ? '더 줄일 수 없습니다.' : '더 늘릴 수 없습니다.'); return false; }
  const dr = side === 't' ? d : 0, dc = side === 'l' ? d : 0;
  const remap = m => { const o = new Map(); for (const [i, v] of m) { const r = Math.floor(i / cols) + dr, c = i % cols + dc; if (r >= 0 && r < nr && c >= 0 && c < nc) o.set(r * nc + c, v); } return o; };
  st.pad[side] += d;
  st.edits = remap(st.edits); st.symE = remap(st.symE); st.undo = st.undo.map(u => ({ e: remap(u.e), s: remap(u.s) }));
  if (side === 't') V.ty -= d * BASE * V.s; if (side === 'l') V.tx -= d * BASE * V.s;
  st.res = padded(st.raw); rebuildGrid(); afterChange();
  return true;
}
function sizeModal() {
  const k = kind() === 'knit', u = k ? '코' : '칸';
  const html = () => `<h3>${k ? '코와 단' : '칸과 단'} <span class="note">${st.res.cols}${u} × ${st.res.rows}단</span></h3>
    ${[['t', '위 단', '단'], ['b', '아래 단', '단'], ['l', '왼쪽 ' + u, u], ['r', '오른쪽 ' + u, u]].map(([s, l, uu]) => `<div class="stp"><span>${l}</span><button class="btn sm" data-a="${s}" data-d="-1">− 1${uu} 빼기</button><button class="btn sm" data-a="${s}" data-d="1">＋ 1${uu} 추가</button></div>`).join('')}
    <div class="hr"></div>
    <div class="grp"><span class="lab">숫자로 정하기 (가운데 기준)</span><div class="two"><input id="szC" type="number" min="2" max="400" value="${st.res.cols}" inputmode="numeric" aria-label="${u}수"><input id="szR" type="number" min="2" max="600" value="${st.res.rows}" inputmode="numeric" aria-label="단수"></div></div>
    <p class="note">늘어난 곳은 ${k ? '바탕색(A)' : '빈칸'}으로 채우고, 줄이면 가장자리부터 잘라 냅니다. 그림 크기는 그대로입니다.</p>
    <div class="two"><button class="btn" data-set>숫자대로 맞추기</button><button class="btn pri" data-x>완료</button></div>`;
  const mount = m => {
    m.querySelector('[data-x]').onclick = closeModal;
    for (const b of m.querySelectorAll('[data-a]')) b.onclick = () => { adjust(b.dataset.a, +b.dataset.d); m.innerHTML = html(); mount(m); };
    m.querySelector('[data-set]').onclick = () => {
      const tc = Math.max(2, Math.min(400, +$('#szC').value || st.res.cols)), tr = Math.max(2, Math.min(600, +$('#szR').value || st.res.rows));
      const dc = tc - st.res.cols, dr = tr - st.res.rows;
      if (dc) { const l = Math.trunc(dc / 2); adjust('l', l); adjust('r', dc - l); }
      if (dr) { const t = Math.trunc(dr / 2); adjust('t', t); adjust('b', dr - t); }
      m.innerHTML = html(); mount(m);
    };
  };
  openModal(html(), mount);
}

// ---------- 게이지 ----------
function gaugeNow() {
  const g = st.work.gauge, c = cellCm();
  $('#gaugeNow').innerHTML = g ? `<div>${escH(g.name || '스와치')}<br><small>${g.sts}코 ${g.rows}단, ${kind() === 'filet' ? '칸' : '코'} ${c.w.toFixed(2)} × ${c.h.toFixed(2)}cm</small></div>` : '<div><small>게이지를 넣으면 완성 크기를 계산하고, 그림 비율도 맞춥니다.</small></div>';
}
function gaugeModal() {
  const w = st.work, g = w.gauge || {};
  const listHtml = () => st.gauges.length ? st.gauges.map(x => `<div class="gl" data-g="${x.id}" aria-pressed="${g.sts === x.sts && g.rows === x.rows}"><div>${escH(x.name)}<br><small>${x.sts}코 ${x.rows}단</small></div><button class="x" data-del="${x.id}" aria-label="지우기">×</button></div>`).join('') : '<p class="note">저장한 게이지가 없습니다.</p>';
  openModal(`<h3>게이지와 크기 <button class="btn ghost sm" data-x>닫기</button></h3>
    <div class="res"><span class="note">완성 예상 크기</span><span class="big" id="gBig">-</span><span class="note" id="gCell"></span></div>
    <div class="grp"><span class="lab">스와치 (10cm × 10cm 안)</span><div class="two"><input id="gS" type="number" step="0.5" min="1" placeholder="코수" value="${g.sts || ''}" inputmode="decimal"><input id="gR" type="number" step="0.5" min="1" placeholder="단수" value="${g.rows || ''}" inputmode="decimal"></div>
      <p class="note">코수는 기둥과 사슬을 모두 셉니다${kind() === 'filet' ? ' (방안뜨기 1칸 = 3코)' : ''}. 블로킹을 한다면 블로킹 뒤에 재세요.</p></div>
    <div class="grp"><span class="lab">저장한 게이지</span><div class="grp" id="gList">${listHtml()}</div>
      <div class="two"><input id="gName" type="text" placeholder="이름 (예: 40번 레이스실, 1.0mm)"><button class="btn" data-save>이 값 저장</button></div></div>
    <div class="two"><button class="btn" data-clear>게이지 지우기</button><button class="btn pri" data-ok>적용</button></div>`, m => {
    const calc = () => {
      const s = +$('#gS').value, r = +$('#gR').value;
      if (s > 0 && r > 0) { const cw = (kind() === 'filet' ? 30 : 10) / s, ch = 10 / r; $('#gBig').textContent = (st.res.cols * cw).toFixed(1) + ' × ' + (st.res.rows * ch).toFixed(1) + ' cm'; $('#gCell').textContent = (kind() === 'filet' ? '칸' : '코') + ' 하나 ' + cw.toFixed(2) + ' × ' + ch.toFixed(2) + 'cm'; }
      else { $('#gBig').textContent = '-'; $('#gCell').textContent = '코수와 단수를 넣어 주세요'; }
    };
    calc(); $('#gS').oninput = calc; $('#gR').oninput = calc;
    const bindList = () => {
      for (const el of m.querySelectorAll('[data-g]')) el.onclick = e => { if (e.target.closest('[data-del]')) return; const x = st.gauges.find(q => q.id === el.dataset.g); $('#gS').value = x.sts; $('#gR').value = x.rows; $('#gName').value = x.name; calc(); };
      for (const el of m.querySelectorAll('[data-del]')) el.onclick = () => { st.gauges = st.gauges.filter(q => q.id !== el.dataset.del); saveGauges(); $('#gList').innerHTML = listHtml(); bindList(); };
    };
    bindList();
    m.querySelector('[data-save]').onclick = () => { const s = +$('#gS').value, r = +$('#gR').value; if (!(s > 0 && r > 0)) { toast('코수와 단수를 먼저 넣어 주세요.'); return; } st.gauges.push({ id: newId(), name: $('#gName').value.trim() || s + '코 ' + r + '단', sts: s, rows: r }); saveGauges(); $('#gList').innerHTML = listHtml(); bindList(); toast('게이지를 저장했습니다.'); };
    m.querySelector('[data-x]').onclick = closeModal;
    m.querySelector('[data-clear]').onclick = () => { setGauge(null); closeModal(); };
    m.querySelector('[data-ok]').onclick = () => { const s = +$('#gS').value, r = +$('#gR').value; if (!(s > 0 && r > 0)) { toast('코수와 단수를 넣어 주세요.'); return; } setGauge({ sts: s, rows: r, name: $('#gName').value.trim() || (st.gauges.find(x => x.sts === s && x.rows === r) || {}).name || '' }); closeModal(); };
  });
}
function setGauge(g) {
  st.work.gauge = g; st.prefs.lastGauge = st.prefs.lastGauge || {}; st.prefs.lastGauge[kind()] = g; savePrefs();
  gaugeNow();
  if (st.work.source === 'image') run(false); else { chip(); persist(); }
}
$('#openGauge').addEventListener('click', gaugeModal);
$('#eChip').addEventListener('click', gaugeModal);
function saveGauges() { st.gaugesAt = Date.now(); store.kvSet('gauges', { list: st.gauges, updatedAt: st.gaugesAt }); if (sync) sync.saveGauges({ list: st.gauges, updatedAt: st.gaugesAt }); }

// ---------- 저장하고 보내기 ----------
function layoutPng(cols, rows, cs, legendRows) { const padL = Math.max(44, cs * 2.4), padT = Math.max(22, cs * 1.2); return { padL, padT, w: Math.ceil(padL + cols * cs + 12), h: Math.ceil(padT + rows * cs + 40 + legendRows * 30) }; }
function renderPng(cs) {
  const { cols, rows } = st.res, k = kind() === 'knit', pal = k ? st.work.palette : null;
  const usedSyms = k ? [...new Set(st.sym)].filter(v => v > 0 && v !== CONT).sort((a, b) => a - b) : [];
  const legendRows = k ? Math.ceil(pal.length / 4) + (usedSyms.length ? Math.ceil(usedSyms.length / 3) : 0) : 0;
  const L = layoutPng(cols, rows, cs, legendRows), cv = document.createElement('canvas'); cv.width = L.w; cv.height = L.h;
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, L.w, L.h);
  const x0 = L.padL, y0 = L.padT;
  paintCells(ctx, x0, y0, cs, 0, cols, 0, rows, 1);
  gridLines(ctx, x0, y0, cs, 0, cols, 0, rows);
  const fs = Math.max(11, Math.min(15, cs * 0.5));
  ctx.fillStyle = '#4a525a'; ctx.font = `600 ${fs}px -apple-system, "Apple SD Gothic Neo", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  for (let c = 1; c <= cols; c++) if (c % 5 === 0 || c === 1) ctx.fillText(c, x0 + (c - 0.5) * cs, y0 - 4);
  ctx.textBaseline = 'middle';
  for (let r = 0; r < rows; r++) {
    const dan = rows - r, y = y0 + (r + 0.5) * cs;
    if (dan % 5 === 0 || dan === 1) { ctx.textAlign = 'right'; ctx.fillStyle = '#4a525a'; ctx.fillText(dan, x0 - cs * 1.1 - 4, y); }
    ctx.textAlign = 'center'; ctx.fillStyle = '#8a929a'; ctx.fillText(arrowLeft(dan) ? '←' : '→', x0 - cs * 0.6 - 2, y);
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = '600 15px -apple-system, "Apple SD Gothic Neo", sans-serif'; ctx.fillStyle = '#1d2125';
  const foot = k ? `${cols}코 × ${rows}단, ${st.work.mode === 'round' ? '원통뜨기' : '평면뜨기'}, ${sizeText()}` : `${cols}칸 × ${rows}단, 1단 기둥 ${cols * 3 + 1}코, ${sizeText()}`;
  let ly = y0 + rows * cs + 28; ctx.fillText(foot, x0, ly);
  if (k) {
    ctx.font = '500 14px -apple-system, "Apple SD Gothic Neo", sans-serif';
    pal.forEach((p, i) => { const col = i % 4, row = Math.floor(i / 4), x = x0 + col * 180, y = ly + 14 + row * 30; ctx.fillStyle = p.hex; ctx.fillRect(x, y, 20, 20); ctx.strokeStyle = '#999'; ctx.strokeRect(x + .5, y + .5, 20, 20); ctx.fillStyle = '#1d2125'; ctx.fillText(LET(i) + (p.name ? ' ' + p.name : ' ' + p.hex.toUpperCase()), x + 28, y + 15); });
    const sy0 = ly + 14 + Math.ceil(pal.length / 4) * 30;
    usedSyms.forEach((v, i) => { const x = x0 + (i % 3) * 260, y = sy0 + Math.floor(i / 3) * 30, bw = SYM_W[v] > 1 ? 44 : 20; ctx.strokeStyle = '#999'; ctx.strokeRect(x + .5, y + .5, bw, 20); if (SYM_W[v] > 1) drawCable(ctx, v, x, y, bw / SYM_W[v], 21, '#1d2125'); else drawSym(ctx, v, x, y, 21, '#1d2125'); ctx.fillStyle = '#1d2125'; ctx.fillText(SYM[v], x + bw + 8, y + 15); });
  }
  // 검증: 칸 중심 색과 데이터 비교
  const px = ctx.getImageData(0, 0, L.w, L.h).data; let bad = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = Math.floor(x0 + (c + 0.2) * cs), y = Math.floor(y0 + (r + 0.2) * cs), q = (y * L.w + x) * 4, v = st.grid[r * cols + c];
    if (k) {
      const n = parseInt(pal[v].hex.slice(1), 16), ok = (fx, fy) => { const xx = Math.floor(x0 + (c + fx) * cs), yy = Math.floor(y0 + (r + fy) * cs), qq = (yy * L.w + xx) * 4; return Math.abs(px[qq] - (n >> 16)) + Math.abs(px[qq + 1] - ((n >> 8) & 255)) + Math.abs(px[qq + 2] - (n & 255)) <= 30; };
      if (!ok(0.2, 0.2) && !ok(0.8, 0.5) && !ok(0.2, 0.8)) bad++;
    }
    else if ((px[q] < 128 ? 1 : 0) !== v) bad++;
  }
  return { cv, bad };
}
function blobToDataURL(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }
function dataURLtoBlob(u) { const [h, d] = u.split(','), mime = (h.match(/data:([^;]+)/) || [, 'application/octet-stream'])[1]; return new Blob([TStore.unb64(d)], { type: mime }); }
async function encodeWork(w, blob) {
  const o = Object.assign({}, w); delete o.dirty; delete o.syncedRev;
  if (o.base) o.base = { cols: o.base.cols, rows: o.base.rows, grid: TStore.b64(o.base.grid) };
  return JSON.stringify({ v: 1, w: o, src: blob ? await blobToDataURL(blob) : null });
}
function decodeWork(s) { const o = JSON.parse(s), w = o.w; if (w.base) w.base.grid = TStore.unb64(w.base.grid); return { work: w, blob: o.src ? dataURLtoBlob(o.src) : null }; }
async function deliver(blob, filename, type) {
  const file = new File([blob], filename, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return '공유 화면을 열었습니다.'; } catch (e) { if (e && e.name === 'AbortError') return '보내기를 취소했습니다.'; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 8000);
  return '파일을 내려받았습니다.';
}
const fileBase = () => (st.work.name || '도안').replace(/[\\/:*?"<>|]/g, '').trim() || '도안';
function info() {
  const { cols, rows } = st.res, w = st.work, k = w.kind === 'knit', g = w.gauge;
  const out = [['도안 이름', w.name], [k ? '가로 코수' : '가로 칸수', cols], ['총 단수', rows]];
  if (!k) { let b = 0; for (const v of st.grid) b += v; out.push(['1단 기둥 코수', cols * 3 + 1], ['메움칸 비율', (b / st.grid.length * 100).toFixed(1) + '%'], ['A/B 의미', 'A = 빈칸(망), B = 메움칸'], ['1단 방향', w.dir === 'lr' ? '왼쪽 → 오른쪽, 이후 단마다 번갈아' : '오른쪽 → 왼쪽, 이후 단마다 번갈아'], ['시작 사슬', '기둥 코수 ' + (cols * 3 + 1) + '코 + 사용하는 방식의 시작 사슬']); }
  else out.push(['뜨는 방식', w.mode === 'round' ? '원통뜨기 (매 단 오른쪽 → 왼쪽)' : '평면뜨기 (1단 오른쪽 → 왼쪽, 이후 번갈아)']);
  if (g) out.push(['게이지', (g.name ? g.name + ', ' : '') + '10cm 안 ' + g.sts + '코 ' + g.rows + '단'], ['완성 예상 크기', sizeText()]);
  return out;
}
async function savePng() {
  const q = st.prefs.pngQ || 40, { cv, bad } = renderPng(q);
  let bytes = TStore.unb64(cv.toDataURL('image/png').split(',')[1]);
  try { await persistNow(); const w = await store.get(st.work.id), blob = await store.blobGet(st.work.id); bytes = FiletImport.pngAddText(bytes, KEY, await encodeWork(w, blob)); } catch (e) { /* 데이터 없이 저장 */ }
  return { blob: new Blob([bytes], { type: 'image/png' }), bad, size: cv.width + ' × ' + cv.height + 'px' };
}
function saveModal() {
  const q = st.prefs.pngQ || 40, { cols, rows } = st.res, est = q2 => { const L = layoutPng(cols, rows, q2, 0); return '약 ' + L.w.toLocaleString() + ' × ' + L.h.toLocaleString() + 'px'; };
  openModal(`<h3>저장하고 보내기 <button class="btn ghost sm" data-x>닫기</button></h3>
    <div class="grp"><span class="lab">PNG 화질 <b id="qSize">${est(q)}</b></span><div class="seg" id="qSeg">${[[20, '보통'], [40, '고화질'], [60, '최고']].map(([v, l]) => `<button data-q="${v}" aria-pressed="${q === v}">${l}<small>칸 ${v}px</small></button>`).join('')}</div></div>
    <button class="btn pri" data-png>도안 이미지 (.png)</button>
    <p class="note" style="margin-top:-6px">PNG 안에 도안 데이터가 들어 있어서, 이 앱의 "Excel이나 CSV, 저장한 PNG 불러오기"로 다시 열면 그대로 이어 작업할 수 있습니다.</p>
    <button class="btn" data-xlsx>Excel 파일 (.xlsx)</button>
    <button class="btn" data-csv>A/B 데이터 복사</button>
    <p class="note" id="expNote">공유 화면에서 "파일에 저장"을 고르거나 카카오톡, 메일로 바로 보냅니다.</p>`, m => {
    m.querySelector('[data-x]').onclick = closeModal;
    for (const b of m.querySelectorAll('[data-q]')) b.onclick = () => { st.prefs.pngQ = +b.dataset.q; savePrefs(); for (const x of m.querySelectorAll('[data-q]')) x.setAttribute('aria-pressed', x === b); $('#qSize').textContent = est(+b.dataset.q); };
    m.querySelector('[data-png]').onclick = async () => { $('#expNote').textContent = '만드는 중…'; const r = await savePng(); $('#expNote').textContent = (await deliver(r.blob, fileBase() + '.png', 'image/png')) + ' ' + r.size + ', 검증: 칸 색과 데이터 불일치 ' + r.bad + '칸'; };
    m.querySelector('[data-xlsx]').onclick = async () => {
      const k = kind() === 'knit';
      const bytes = FiletXlsx.buildXlsx({ grid: st.grid, cols, rows, info: info(), kind: k ? 'knit' : 'filet', palette: k ? st.work.palette : null, sym: k ? st.sym : null, symNames: SYM });
      const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      $('#expNote').textContent = await deliver(blob, fileBase() + '.xlsx', blob.type);
    };
    m.querySelector('[data-csv]').onclick = async () => {
      const k = kind() === 'knit', lines = ['단,' + Array.from({ length: cols }, (_, i) => i + 1).join(',')];
      for (let r = 0; r < rows; r++) lines.push((rows - r) + ',' + Array.from({ length: cols }, (_, c) => { const v = st.grid[r * cols + c]; return k ? LET(v) : v ? 'B' : 'A'; }).join(','));
      try { await navigator.clipboard.writeText(lines.join('\n')); $('#expNote').textContent = '칸 데이터를 CSV 형식으로 복사했습니다.'; } catch (e) { $('#expNote').textContent = '복사하지 못했습니다.'; }
    };
  });
}

// ---------- 작업 저장 ----------
function makeThumb() {
  const { cols, rows } = st.res, s = Math.max(1, Math.min(6, Math.floor(200 / Math.max(cols, rows * 0.75))));
  const cv = document.createElement('canvas'); cv.width = cols * s; cv.height = rows * s;
  const ctx = cv.getContext('2d'), k = kind() === 'knit', pal = k ? st.work.palette.map(p => p.hex) : null;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  const tr = isTrace() && st.srcCanvas && st.res.geom;
  if (tr) { const { ox, oy, cw, ch } = st.res.geom; ctx.globalAlpha = 0.3; drawClipped(ctx, st.srcCanvas, ox, oy, cols * cw, rows * ch, 0, 0, cols * s, rows * s); ctx.globalAlpha = 1; }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const v = st.grid[r * cols + c]; if (k) { if (tr && !v) continue; ctx.fillStyle = pal[v] || '#fff'; ctx.fillRect(c * s, r * s, s, s); } else if (v) { ctx.fillStyle = '#1d2125'; ctx.fillRect(c * s, r * s, s, s); } }
  return cv.toDataURL('image/png');
}
let saveT = 0;
function persist() { clearTimeout(saveT); saveT = setTimeout(persistNow, 700); }
async function persistNow() {
  clearTimeout(saveT);
  const w = st.work; if (!w || !st.res) return;
  const { cols } = st.res;
  w.cols = st.res.cols; w.rows = st.res.rows; w.pad = Object.assign({}, st.pad);
  if (w.source === 'image') { w.settings = snap(); w.key = st.key; w.stash = [...st.stash]; w.setHist = st.setHist.slice(-40); }
  w.edits = toRaw(st.edits, cols); w.sym = toRaw(st.symE, cols); w.undo = st.undo.slice(-40).map(u => ({ e: toRaw(u.e, cols), s: toRaw(u.s, cols) }));
  w.progress = { row: st.krow };
  w.updatedAt = Date.now(); w.rev = newRev(); w.dirty = true; w.thumb = makeThumb();
  try { await store.put(w); } catch (e) { toast('기기에 저장하지 못했습니다. 저장 공간을 확인해 주세요.'); }
  if (sync && st.user) sync.schedule();
}

// ---------- 작업 열기 ----------
async function imageFromBlob(blob, max = 1600) {
  const url = URL.createObjectURL(blob);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(im, 0, 0, w, h);
    return { cv, img: { w, h, data: cv.getContext('2d').getImageData(0, 0, w, h).data } };
  } finally { URL.revokeObjectURL(url); }
}
async function openWork(w) {
  st.work = w; st.pad = Object.assign({ t: 0, b: 0, l: 0, r: 0 }, w.pad || {});
  st.edits = new Map(); st.symE = new Map(); st.undo = []; st.res = null; st.raw = null;
  st.overlay = false; st.editing = false; st.tool = 'paint'; st.kmode = false; st.krow = (w.progress && w.progress.row) || 1;
  $('#ebody').classList.remove('kmode'); document.body.classList.remove('kmode'); $('#kbar').hidden = true; st.layer = 'color'; st.color = Math.min(1, (w.palette || []).length - 1); st.symSel = 3;
  st.stash = new Map(w.stash || []); st.setHist = w.setHist || []; st.key = null; st.src = null; st.srcCanvas = null;
  st.lockGrid = w.lock && w.lock.grid ? TStore.unb64(w.lock.grid) : null;
  if (!w.palette) w.palette = [];
  if (w.source === 'image') {
    const blob = await store.blobGet(w.id);
    if (!blob) { toast('원본 이미지가 없어 칸 데이터로 엽니다.'); w.source = 'chart'; w.base = { cols: w.cols, rows: w.rows, grid: new Uint8Array(w.cols * w.rows) }; }
    else { const r = await imageFromBlob(blob); st.src = r.img; st.srcCanvas = r.cv; applySnap(w.settings); st.overlay = isTrace() || !!w.lock; }
  }
  show('editor'); setupEditorUI();
  run(true, true);
  const { cols, rows } = st.res;
  if (w.source !== 'image' || w.key === st.key) {
    st.edits = fromRaw(w.edits, cols, rows); st.symE = fromRaw(w.sym, cols, rows);
    st.undo = (w.undo || []).map(u => ({ e: fromRaw(u.e, cols, rows), s: fromRaw(u.s, cols, rows) }));
  }
  st.lastSet = w.source === 'image' ? snap() : null;
  rebuildGrid(); V.fitted = false; afterChange(false); syncToolState();
}
$('#eBack').addEventListener('click', async () => { await persistNow(); closePanel(); st.work = null; showList(); });
$('#eName').addEventListener('click', () => renameModal(st.work, n => { st.work.name = n; $('#eName').textContent = n; persist(); }));
function renameModal(w, done) {
  openModal(`<h3>이름 바꾸기</h3><input id="rnIn" type="text" value="${escH(w.name)}"><div class="two"><button class="btn" data-n>취소</button><button class="btn pri" data-y>바꾸기</button></div>`, m => {
    m.querySelector('[data-n]').onclick = closeModal;
    m.querySelector('[data-y]').onclick = () => { const n = $('#rnIn').value.trim(); if (n) done(n); closeModal(); };
  });
}

// ---------- 새 도안 ----------
function baseWork(kind, source, name) {
  const g = (st.prefs.lastGauge || {})[kind] || null;
  return { id: newId(), name: name || '새 도안', kind, source, createdAt: Date.now(), updatedAt: Date.now(), rev: newRev(), dirty: true, pad: { t: 0, b: 0, l: 0, r: 0 }, edits: [], sym: [], undo: [], palette: kind === 'knit' ? [] : undefined, mode: 'flat', dir: 'rl', gauge: g };
}
function chartWork({ kind, cols, rows, grid, palette, name }) {
  const w = baseWork(kind, 'chart', name);
  w.base = { cols, rows, grid: Uint8Array.from(grid) };
  if (kind === 'knit') { let mx = 0; for (const v of grid) mx = Math.max(mx, v); const n = Math.max(2, mx + 1); w.palette = (palette && palette.length ? palette.map(p => ({ hex: p.hex, name: p.name || '' })) : []).slice(0, Math.max(n, (palette || []).length)); while (w.palette.length < n) w.palette.push({ hex: DEF_PAL[w.palette.length % DEF_PAL.length], name: '' }); }
  return w;
}
async function startWork(w, blob) {
  if (blob) await store.blobPut(w.id, blob);
  await store.put(w);
  await openWork(w); await persistNow();
}
function newModal() {
  let k = st.filter === 'knit' ? 'knit' : st.prefs.lastKind || 'filet';
  const html = () => `<h3>새 도안 <button class="btn ghost sm" data-x>닫기</button></h3>
    <div class="kind"><button data-k="filet" aria-pressed="${k === 'filet'}"><b>방안뜨기</b><span>메움칸과 빈칸, 코바늘</span></button><button data-k="knit" aria-pressed="${k === 'knit'}"><b>대바늘</b><span>배색과 기호</span></button></div>
    <span class="lab">시작 방법</span>
    <button class="opt" data-f="image"><span class="ic">${svg('photo')}</span><span><b>이미지로 만들기</b><span>사진이나 그림을 도안으로 바꿉니다</span></span></button>
    <button class="opt" data-f="trace"><span class="ic">${svg('pen')}</span><span><b>그림 위에 직접 그리기</b><span>그림을 밑그림으로 깔고 빈 도안에 직접 칠합니다</span></span></button>
    <button class="opt" data-f="chartimg"><span class="ic">${svg('grid')}</span><span><b>도안 이미지 불러오기</b><span>캡처나 다른 사이트에서 만든 도안 PNG, JPG</span></span></button>
    <button class="opt" data-f="table"><span class="ic">${svg('file')}</span><span><b>Excel이나 CSV, 저장한 PNG 불러오기</b><span>이 앱에서 저장한 PNG는 그대로 되살립니다</span></span></button>
    <button class="opt" data-f="blank"><span class="ic">${svg('plus')}</span><span><b>빈 도안</b><span>칸수와 단수를 정하고 처음부터 그립니다</span></span></button>`;
  const mount = m => {
    m.querySelector('[data-x]').onclick = closeModal;
    for (const b of m.querySelectorAll('[data-k]')) b.onclick = () => { k = b.dataset.k; m.innerHTML = html(); mount(m); };
    for (const b of m.querySelectorAll('[data-f]')) b.onclick = () => {
      st.prefs.lastKind = k; savePrefs();
      const f = b.dataset.f; st.pending = { flow: f, kind: k };
      if (f === 'blank') { blankModal(k); return; }
      closeModal(); (f === 'table' ? $('#fileAny') : $('#fileImg')).click();
    };
  };
  openModal(html(), mount);
}
$('#newBtn').addEventListener('click', newModal);
function blankModal(k) {
  openModal(`<h3>빈 도안 (${k === 'knit' ? '대바늘' : '방안뜨기'})</h3><div class="two"><div class="grp"><span class="lab">${k === 'knit' ? '가로 코수' : '가로 칸수'}</span><input id="bC" type="number" value="${k === 'knit' ? 40 : 60}" min="2" max="400" inputmode="numeric"></div><div class="grp"><span class="lab">세로 단수</span><input id="bR" type="number" value="${k === 'knit' ? 40 : 40}" min="2" max="600" inputmode="numeric"></div></div>
    <div class="grp"><span class="lab">이름</span><input id="bN" type="text" value="새 도안"></div><div class="two"><button class="btn" data-n>취소</button><button class="btn pri" data-y>만들기</button></div>`, m => {
    m.querySelector('[data-n]').onclick = closeModal;
    m.querySelector('[data-y]').onclick = async () => {
      const cols = Math.max(2, Math.min(400, +$('#bC').value || 40)), rows = Math.max(2, Math.min(600, +$('#bR').value || 40));
      closeModal(); await startWork(chartWork({ kind: k, cols, rows, grid: new Uint8Array(cols * rows), palette: k === 'knit' ? DEF_PAL.slice(0, 4).map(hex => ({ hex, name: '' })) : null, name: $('#bN').value.trim() || '새 도안' }));
    };
  });
}
const baseName = f => (f.name || '새 도안').replace(/\.[^.]+$/, '').replace(/^IMG_\d+$/i, '새 도안');
async function fileToSrcBlob(f) {
  // 원본은 최대 1600px로 줄여 보관 (동기화 용량)
  const { cv } = await imageFromBlob(f, 1600);
  const jpeg = /jpe?g|heic|heif/i.test(f.type || f.name);
  return await new Promise(res => cv.toBlob(res, jpeg ? 'image/jpeg' : 'image/png', 0.9));
}
$('#fileImg').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; const p = st.pending; st.pending = null;
  if (!f || !p) return;
  try {
    if (p.flow === 'replaceSrc') { const blob = await fileToSrcBlob(f); await store.blobPut(st.work.id, blob); st.work.imgName = f.name; const r = await imageFromBlob(blob); st.src = r.img; st.srcCanvas = r.cv; setupEditorUI(); run(false); return; }
    if (p.flow === 'image' || p.flow === 'trace') {
      const tr = p.flow === 'trace', blob = await fileToSrcBlob(f), w = baseWork(p.kind, 'image', baseName(f)); w.imgName = f.name; w.settings = Object.assign({}, DEFAULTS[p.kind], tr ? { trace: '1' } : {});
      await startWork(w, blob);
      toast(tr ? (penOnly() ? '그림을 따라 펜슬로 칠하세요.' : '칠하기를 켜고 그림을 따라 칠하세요.') + ' 칸수와 밑그림 진하기는 설정에서 바꿉니다.' : p.kind === 'knit' ? '설정에서 색 수와 코수를 조절해 보세요.' : '설정에서 표현 방식과 칸수를 조절해 보세요.'); return;
    }
    if (p.flow === 'chartimg') {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (await tryOwnPng(bytes)) return;
      const { img, cv } = await imageFromBlob(f, 2200);
      openImport({ img, cv, kind: p.kind, name: baseName(f) });
    }
  } catch (err) { toast('이미지를 열 수 없습니다. 다른 파일로 시도해 주세요.'); }
});
async function tryOwnPng(bytes) {
  const t = FiletImport.pngReadText(bytes)[KEY]; if (!t) return false;
  const { work, blob } = decodeWork(t);
  work.id = newId(); work.dirty = true; work.syncedRev = undefined; work.rev = newRev(); work.updatedAt = Date.now();
  await startWork(work, blob); toast('저장한 PNG에서 도안을 그대로 되살렸습니다.');
  return true;
}
$('#fileAny').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; const p = st.pending; st.pending = null;
  if (!f || !p) return;
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (/\.png$/i.test(f.name) || f.type === 'image/png') {
      if (await tryOwnPng(bytes)) return;
      const { img, cv } = await imageFromBlob(f, 2200); openImport({ img, cv, kind: p.kind, name: baseName(f) }); return;
    }
    const sheets = /\.csv$/i.test(f.name) || f.type === 'text/csv' ? FiletImport.readCsv(new TextDecoder().decode(bytes)) : await FiletImport.readXlsx(bytes);
    const t = FiletImport.tableToChart(sheets, p.kind);
    await startWork(chartWork({ kind: p.kind, cols: t.cols, rows: t.rows, grid: t.grid, palette: t.palette, name: baseName(f) }));
    toast(`${t.cols}${p.kind === 'knit' ? '코' : '칸'} × ${t.rows}단 도안을 불러왔습니다.`);
  } catch (err) { toast('파일을 읽지 못했습니다. Excel(.xlsx)이나 CSV인지 확인해 주세요.'); }
});

// ---------- 도안 이미지 격자 찾기 화면 ----------
const icv = $('#icv');
function openImport({ img, cv, kind, name }) {
  st.imp = { img, cv, kind, name, try: 0, manual: false, quad: null, cols: 0, rows: 0, drag: -1, loupe: null };
  show('importView'); $('#iColsLab').textContent = kind === 'knit' ? '가로 코수' : '가로 칸수';
  detectNow();
}
function detectNow() {
  const I = st.imp, d = FiletImport.detectGrid(I.img, I.try);
  const u = I.kind === 'knit' ? '코' : '칸';
  if (d.ok) { I.quad = d.quad; I.cols = d.cols; I.rows = d.rows; I.manual = false; $('#iBanner').className = 'banner'; $('#iBanner').innerHTML = `격자를 찾았습니다: <b>${d.cols}${u} × ${d.rows}단</b>${d.lined ? '' : ' (격자선이 없어 그림이 있는 범위로 맞췄습니다)'}. 분홍 선이 칸과 맞는지 확인해 주세요.`; }
  else { const { w, h } = I.img; I.quad = [[w * 0.1, h * 0.1], [w * 0.9, h * 0.1], [w * 0.9, h * 0.9], [w * 0.1, h * 0.9]]; I.cols = I.cols || 20; I.rows = I.rows || 20; I.manual = true; $('#iBanner').className = 'banner warn'; $('#iBanner').textContent = '격자를 자동으로 찾지 못했습니다. 모서리를 맞추고 칸수와 단수를 넣어 주세요.'; }
  importUI();
}
function importUI() {
  const I = st.imp;
  $('#iDims').hidden = !I.manual; $('#iCols').value = I.cols; $('#iRows').value = I.rows;
  $('#iManual').textContent = I.manual ? '자동으로 찾기' : '직접 맞추기';
  $('#iHint').textContent = I.manual ? '네 모서리 점을 도안의 바깥 모서리에 맞춰 주세요. 끄는 동안 확대경이 나옵니다.' : '';
  drawImport();
}
function imgLayout() { const W = icv.clientWidth, H = icv.clientHeight, I = st.imp; const k = Math.min((W - 24) / I.img.w, (H - 24) / I.img.h); return { k, ix: (W - I.img.w * k) / 2, iy: (H - I.img.h * k) / 2, W, H }; }
function drawImport() {
  const I = st.imp; if (!I || $('#importView').hidden) return;
  const dpr = Math.min(3, devicePixelRatio || 1), L = imgLayout();
  icv.width = L.W * dpr; icv.height = L.H * dpr;
  const ctx = icv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#2a2c30'; ctx.fillRect(0, 0, L.W, L.H);
  ctx.drawImage(I.cv, L.ix, L.iy, I.img.w * L.k, I.img.h * L.k);
  const P = ([x, y]) => [L.ix + x * L.k, L.iy + y * L.k];
  const H = FiletImport.homography(I.quad);
  ctx.strokeStyle = 'rgba(214,40,100,.9)'; ctx.lineWidth = 1.2; ctx.beginPath();
  for (let c = 0; c <= I.cols; c++) { const a = P(H(c / I.cols, 0)), b = P(H(c / I.cols, 1)); ctx.moveTo(...a); ctx.lineTo(...b); }
  for (let r = 0; r <= I.rows; r++) { const a = P(H(0, r / I.rows)), b = P(H(1, r / I.rows)); ctx.moveTo(...a); ctx.lineTo(...b); }
  ctx.stroke();
  if (I.manual) {
    for (const q of I.quad) { const [x, y] = P(q); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.fill(); ctx.strokeStyle = '#c2255c'; ctx.lineWidth = 3; ctx.stroke(); }
    if (I.drag >= 0) { // 확대경
      const [px, py] = P(I.quad[I.drag]), r = 60, lx = px < L.W / 2 ? L.W - r - 14 : r + 14, ly = r + 14, z = 3;
      ctx.save(); ctx.beginPath(); ctx.arc(lx, ly, r, 0, 7); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillRect(lx - r, ly - r, 2 * r, 2 * r);
      ctx.translate(lx - px * z, ly - py * z); ctx.scale(z, z); ctx.drawImage(I.cv, L.ix, L.iy, I.img.w * L.k, I.img.h * L.k); ctx.restore();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(lx, ly, r, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#c2255c'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(lx - 10, ly); ctx.lineTo(lx + 10, ly); ctx.moveTo(lx, ly - 10); ctx.lineTo(lx, ly + 10); ctx.stroke();
    }
  }
}
new ResizeObserver(() => drawImport()).observe(icv);
icv.addEventListener('pointerdown', e => {
  const I = st.imp; if (!I || !I.manual) return;
  const r = icv.getBoundingClientRect(), L = imgLayout(), x = e.clientX - r.left, y = e.clientY - r.top;
  let best = -1, bd = 40; I.quad.forEach((q, i) => { const d = Math.hypot(L.ix + q[0] * L.k - x, L.iy + q[1] * L.k - y); if (d < bd) { bd = d; best = i; } });
  if (best < 0) return; I.drag = best; try { icv.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } drawImport();
});
icv.addEventListener('pointermove', e => {
  const I = st.imp; if (!I || I.drag < 0) return;
  const r = icv.getBoundingClientRect(), L = imgLayout();
  I.quad[I.drag] = [Math.max(0, Math.min(I.img.w, (e.clientX - r.left - L.ix) / L.k)), Math.max(0, Math.min(I.img.h, (e.clientY - r.top - L.iy) / L.k))]; drawImport();
});
const endDrag = () => { if (st.imp) { st.imp.drag = -1; drawImport(); } };
icv.addEventListener('pointerup', endDrag); icv.addEventListener('pointercancel', endDrag);
$('#iCols').addEventListener('input', () => { st.imp.cols = Math.max(2, Math.min(400, +$('#iCols').value || 2)); drawImport(); });
$('#iRows').addEventListener('input', () => { st.imp.rows = Math.max(2, Math.min(600, +$('#iRows').value || 2)); drawImport(); });
$('#iRetry').addEventListener('click', () => { st.imp.try = (st.imp.try + 1) % 4; detectNow(); });
$('#iManual').addEventListener('click', () => { const I = st.imp; if (I.manual) { detectNow(); return; } I.manual = true; $('#iBanner').className = 'banner'; $('#iBanner').textContent = '모서리 점을 끌어서 맞추고, 칸수와 단수를 확인해 주세요.'; importUI(); });
$('#iBack').addEventListener('click', () => { st.imp = null; showList(); });
$('#iApply').addEventListener('click', async () => {
  const I = st.imp, colors = FiletImport.sampleCells(I.img, I.quad, I.cols, I.rows), c = FiletImport.classify(colors, I.cols, I.rows, I.kind);
  st.imp = null;
  await startWork(chartWork({ kind: I.kind, cols: I.cols, rows: I.rows, grid: c.grid, palette: c.palette, name: I.name }));
  toast('도안을 불러왔습니다. 틀린 칸은 칠하기로 고쳐 주세요.');
});

// ---------- 목록 ----------
async function showList() {
  show('list'); acctBtn(); document.body.classList.remove('kmode');
  let ws = (await store.all()).filter(w => !w.deleted);
  if (st.filter !== 'all') ws = ws.filter(w => w.kind === st.filter);
  ws.sort((a, b) => b.updatedAt - a.updatedAt);
  $('#lSync').className = 'sync ' + (st.user ? st.syncStatus : '');
  $('#lSync').innerHTML = SYNC_ON && st.user ? syncChip().replace(/^<span class="sync [^"]*">|<\/span>$/g, '') : '';
  $('#cards').innerHTML = ws.length ? ws.map(w => `<div class="card" data-id="${escH(w.id)}"><img src="${w.thumb || ''}" alt=""><div class="meta"><div class="nm">${escH(w.name)}</div><div class="sm"><span class="badge ${w.kind === 'knit' ? 'k' : ''}">${w.kind === 'knit' ? '대바늘' : '방안'}</span>${w.cols}${w.kind === 'knit' ? '코' : '칸'} × ${w.rows}단, ${relTime(w.updatedAt)}</div></div><button class="more" data-more="${escH(w.id)}" aria-label="더 보기">⋯</button></div>`).join('')
    : `<div class="empty">${st.filter === 'all' ? '아직 도안이 없습니다.<br>아래 "새 도안"으로 시작해 보세요.' : '이 종류의 도안이 없습니다.'}</div>`;
}
$('#cards').addEventListener('click', async e => {
  const more = e.target.closest('[data-more]'), card = e.target.closest('[data-id]');
  if (more) { cardMenu(more.dataset.more); return; }
  if (card) { const w = await store.get(card.dataset.id); if (w) openWork(w); }
});
$('#lFilter').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; st.filter = b.dataset.f; for (const x of $$('#lFilter button')) x.setAttribute('aria-pressed', x === b); showList(); });
async function cardMenu(id) {
  const w = await store.get(id); if (!w) return;
  openModal(`<h3>${escH(w.name)} <button class="btn ghost sm" data-x>닫기</button></h3><button class="btn" data-r>이름 바꾸기</button><button class="btn" data-c>복제</button><button class="btn danger" data-d>삭제</button>`, m => {
    m.querySelector('[data-x]').onclick = closeModal;
    m.querySelector('[data-r]').onclick = () => renameModal(w, async n => { w.name = n; w.updatedAt = Date.now(); w.rev = newRev(); w.dirty = true; await store.put(w); if (sync && st.user) sync.schedule(); showList(); });
    m.querySelector('[data-c]').onclick = async () => { const blob = await store.blobGet(id), c = decodeWork(await encodeWork(w, null)).work; c.id = newId(); c.name = w.name + ' 복사본'; c.updatedAt = Date.now(); c.rev = newRev(); c.dirty = true; c.syncedRev = undefined; if (blob) await store.blobPut(c.id, blob); await store.put(c); if (sync && st.user) sync.schedule(); closeModal(); showList(); };
    m.querySelector('[data-d]').onclick = () => openModal(`<h3>삭제할까요?</h3><p class="note">"${escH(w.name)}"을(를) 지웁니다. 로그인되어 있으면 다른 기기에서도 지워집니다.</p><div class="two"><button class="btn" data-n>취소</button><button class="btn pri" data-y style="background:#b3261e;border-color:#b3261e">삭제</button></div>`, m2 => {
      m2.querySelector('[data-n]').onclick = closeModal;
      m2.querySelector('[data-y]').onclick = async () => { if (st.user) { w.deleted = true; w.updatedAt = Date.now(); w.rev = newRev(); w.dirty = true; await store.put(w); sync.schedule(500); } else { await store.del(id); await store.blobDel(id); } closeModal(); showList(); };
    });
  });
}

// ---------- 계정과 동기화 ----------
let SYNC_ON = false, sync = null, adapter = null;
function acctBtn() { $('#acct').textContent = st.user ? (st.user.email || '?')[0].toUpperCase() : '·'; }
$('#acct').addEventListener('click', () => {
  if (!SYNC_ON) { openModal(`<h3>계정과 동기화 <button class="btn ghost sm" data-x>닫기</button></h3><p class="note">동기화가 아직 설정되지 않았습니다. 설치 안내(README)의 Firebase 설정을 마치면 로그인해서 아이폰과 아이패드의 작업을 맞출 수 있습니다. 지금은 이 기기에만 저장됩니다.</p>`, m => { m.querySelector('[data-x]').onclick = closeModal; }); return; }
  if (!st.user) { closeModal(); show('login'); return; }
  const t = { idle: '동기화됨', syncing: '동기화 중', offline: '오프라인 (연결되면 올립니다)', error: '동기화 오류 (잠시 뒤 다시 시도합니다)', off: '꺼짐' }[st.syncStatus];
  openModal(`<h3>계정 <button class="btn ghost sm" data-x>닫기</button></h3><p style="margin:0">${escH(st.user.email)}</p><p class="note">상태: ${t}</p><button class="btn" data-s>지금 동기화</button><button class="btn danger" data-o>로그아웃</button><p class="note">로그아웃해도 이 기기에 있는 도안은 남습니다.</p>`, m => {
    m.querySelector('[data-x]').onclick = closeModal;
    m.querySelector('[data-s]').onclick = () => { sync.pushAll(); closeModal(); toast('동기화를 시작했습니다.'); };
    m.querySelector('[data-o]').onclick = async () => { await adapter.signOut(); closeModal(); toast('로그아웃했습니다.'); };
  });
});
function loginBusy(b) { for (const id of ['lgIn', 'lgUp', 'lgReset']) $('#' + id).disabled = b; }
async function authDo(fn) { $('#lgErr').textContent = ''; loginBusy(true); try { await fn(); } catch (e) { $('#lgErr').textContent = TSync.authMsg(e); } finally { loginBusy(false); } }
$('#lgIn').addEventListener('click', () => authDo(() => adapter.signIn($('#lgEmail').value.trim(), $('#lgPw').value)));
$('#lgUp').addEventListener('click', () => authDo(() => adapter.signUp($('#lgEmail').value.trim(), $('#lgPw').value)));
$('#lgReset').addEventListener('click', () => authDo(async () => { const e = $('#lgEmail').value.trim(); if (!e) throw { code: 'auth/invalid-email' }; await adapter.reset(e); $('#lgErr').textContent = '비밀번호 재설정 메일을 보냈습니다.'; }));
$('#lgPw').addEventListener('keydown', e => { if (e.key === 'Enter') $('#lgIn').click(); });
$('#lgSkip').addEventListener('click', () => { st.prefs.skipLogin = true; savePrefs(); showList(); });
function onSyncChange(id, type, x) {
  if (!$('#list').hidden) showList();
  if (st.work && st.work.id === id) {
    if (type === 'deleted') { toast('다른 기기에서 이 도안을 지웠습니다.'); st.work = null; showList(); }
    else store.get(id).then(async w => { if (w && st.work && st.work.id === id) { const wasK = st.kmode; await openWork(w); if (wasK) setKmode(true, true); toast('다른 기기에서 고친 최신 내용으로 다시 불러왔습니다.'); } });
  } else if (x && x.overwroteLocal) toast('다른 기기에서 더 나중에 고친 내용으로 맞췄습니다.');
}
function onSyncStatus(s) { st.syncStatus = s; if (st.work && !$('#editor').hidden) chip(); if (!$('#list').hidden) { $('#lSync').className = 'sync ' + (st.user ? s : ''); $('#lSync').innerHTML = st.user ? syncChip().replace(/^<span class="sync [^"]*">|<\/span>$/g, '') : ''; } }
function onRemoteGauges(d) { if (d && d.updatedAt > st.gaugesAt) { st.gauges = d.list || []; st.gaugesAt = d.updatedAt; store.kvSet('gauges', d); } else if (st.gaugesAt > ((d && d.updatedAt) || 0) && st.gauges.length) sync.saveGauges({ list: st.gauges, updatedAt: st.gaugesAt }); }

// ---------- 시작 ----------
function savePrefs() { store.kvSet('prefs', st.prefs).catch(() => {}); }
async function ensureSample() {
  if (st.prefs.sampled) return;
  st.prefs.sampled = true; savePrefs();
  try {
    const blob = await (await fetch('sample.png')).blob();
    const w = baseWork('filet', 'image', '예시: 찻주전자'); w.imgName = '직접 그린 찻주전자'; w.settings = Object.assign({}, DEFAULTS.filet); w.dirty = false;
    await store.blobPut(w.id, blob);
    // 목록용 칸 데이터와 미리보기
    st.work = w; const r = await imageFromBlob(blob); st.src = r.img; st.srcCanvas = r.cv; applySnap(w.settings); st.pad = { t: 0, b: 0, l: 0, r: 0 };
    st.raw = computeRaw(); st.res = padded(st.raw); st.key = gkey(st.raw); st.edits = new Map(); st.symE = new Map(); st.undo = []; rebuildGrid();
    w.cols = st.res.cols; w.rows = st.res.rows; w.key = st.key; w.thumb = makeThumb(); w.updatedAt = Date.now() - 60000;
    await store.put(w); st.work = null;
  } catch (e) { /* 예시 없이 시작 */ }
}
(async () => {
  store.persist();
  try { st.prefs = (await store.kvGet('prefs')) || {}; } catch (e) { st.prefs = {}; }
  try { const g = await store.kvGet('gauges'); if (g) { st.gauges = g.list || []; st.gaugesAt = g.updatedAt || 0; } } catch (e) { /* 없음 */ }
  await ensureSample();
  SYNC_ON = !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey && window.firebase);
  if (!SYNC_ON) { showList(); return; }
  try {
    adapter = TSync.firebaseAdapter(window.FIREBASE_CONFIG);
    sync = TSync.makeSync({ store, adapter, encode: encodeWork, decode: decodeWork, onChange: onSyncChange, onStatus: onSyncStatus });
  } catch (e) { SYNC_ON = false; showList(); return; }
  let first = true;
  const fallback = setTimeout(() => { if (first) { first = false; st.prefs.skipLogin ? showList() : show('login'); } }, 2500);
  adapter.onAuth(user => {
    st.user = user; acctBtn();
    if (user) { sync.start(user.uid, onRemoteGauges); if (!$('#login').hidden || first) showList(); }
    else { sync.stop(); if (first && !st.prefs.skipLogin) show('login'); else if (first) showList(); }
    if (first) { first = false; clearTimeout(fallback); }
  });
})();
window.addEventListener('pagehide', () => { if (st.work) persistNow(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && st.work) persistNow(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
// 시험용
window.__app = { st, V, store, run, persistNow, adjust, openWork, showList, setKrow };
}
