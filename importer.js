// 도안 불러오기: PNG 안 데이터, Excel/CSV, 도안 이미지 격자 찾기
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const K = isNode ? require('./knit.js').FiletKnit : root.FiletKnit;
  const enc = new TextEncoder(), dec = new TextDecoder();

  // ---------- PNG 텍스트 덩어리 ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b, c = 0xFFFFFFFF) => { for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return c; };
  function pngAddText(bytes, keyword, text) {
    const kw = enc.encode(keyword), body = enc.encode(text); // iTXt: 키워드, 0, 압축 0, 방식 0, 언어 "", 0, 번역 "", 0, 본문(UTF-8)
    const data = new Uint8Array(kw.length + 5 + body.length);
    data.set(kw, 0); data.set([0, 0, 0, 0, 0], kw.length); data.set(body, kw.length + 5);
    const type = enc.encode('iTXt'), chunk = new Uint8Array(12 + data.length), dv = new DataView(chunk.buffer);
    dv.setUint32(0, data.length); chunk.set(type, 4); chunk.set(data, 8);
    dv.setUint32(8 + data.length, (crc32(data, crc32(type)) ^ 0xFFFFFFFF) >>> 0);
    // IEND 앞에 끼워 넣기
    const iend = bytes.length - 12, out = new Uint8Array(bytes.length + chunk.length);
    out.set(bytes.subarray(0, iend), 0); out.set(chunk, iend); out.set(bytes.subarray(iend), iend + chunk.length);
    return out;
  }
  function pngReadText(bytes) {
    const out = {};
    if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return out;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let p = 8;
    while (p + 8 <= bytes.length) {
      const len = dv.getUint32(p), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
      if (type === 'iTXt' || type === 'tEXt') {
        const d = bytes.subarray(p + 8, p + 8 + len); const z = d.indexOf(0);
        const key = dec.decode(d.subarray(0, z));
        if (type === 'tEXt') out[key] = dec.decode(d.subarray(z + 1));
        else { let q = z + 3; q = d.indexOf(0, q) + 1; q = d.indexOf(0, q) + 1; out[key] = dec.decode(d.subarray(q)); }
      }
      if (type === 'IEND') break;
      p += 12 + len;
    }
    return out;
  }

  // ---------- ZIP 읽기 (Excel) ----------
  async function inflateRaw(u8) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([u8]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('zip');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const files = new Map();
    for (let i = 0; i < n; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      const lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true), start = lo + 30 + lnl + lxl;
      const raw = u8.subarray(start, start + csize);
      files.set(name, method === 0 ? raw : await inflateRaw(raw));
      p += 46 + nl + xl + cl;
    }
    return files;
  }
  const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const attr = (s, a) => { const m = s.match(new RegExp('\\b' + a + '="([^"]*)"')); return m ? m[1] : null; };
  const colNum = s => { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n; };

  async function readXlsx(u8) {
    const files = await unzip(u8), txt = name => files.has(name) ? dec.decode(files.get(name)) : '';
    const wb = txt('xl/workbook.xml'), rels = txt('xl/_rels/workbook.xml.rels');
    const relMap = {}; for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) relMap[attr(m[0], 'Id')] = attr(m[0], 'Target');
    const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => ({ name: unesc(attr(m[0], 'name') || ''), target: relMap[attr(m[0], 'r:id')] }));
    const shared = [...txt('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unesc([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
    // 칸 배경색: cellXfs → fills
    const st = txt('xl/styles.xml');
    const fillsXml = (st.match(/<fills[^>]*>([\s\S]*?)<\/fills>/) || [, ''])[1];
    const fills = [...fillsXml.matchAll(/<fill>([\s\S]*?)<\/fill>/g)].map(m => { const f = m[1].match(/<fgColor[^>]*rgb="([0-9A-Fa-f]{8})"/); return /patternType="solid"/.test(m[1]) && f ? '#' + f[1].slice(2).toLowerCase() : null; });
    const xfsXml = (st.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/) || [, ''])[1];
    const xfFill = [...xfsXml.matchAll(/<xf\b[^>]*\/?>/g)].map(m => fills[+(attr(m[0], 'fillId') || 0)] || null);
    const out = [];
    for (const s of sheets) {
      const path = s.target ? 'xl/' + s.target.replace(/^\/?xl\//, '').replace(/^\//, '') : '';
      const x = txt(path); if (!x) continue;
      const cells = new Map();
      for (const m of x.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = m[1], inner = m[2] || '', ref = attr(a, 'r'); if (!ref) continue;
        const mm = ref.match(/^([A-Z]+)(\d+)$/); if (!mm) continue;
        const t = attr(a, 't'), sI = attr(a, 's');
        let v = '';
        if (t === 'inlineStr') v = unesc([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(q => q[1]).join(''));
        else { const vm = inner.match(/<v>([\s\S]*?)<\/v>/); if (vm) v = t === 's' ? shared[+vm[1]] || '' : unesc(vm[1]); }
        cells.set((+mm[2] - 1) + ',' + (colNum(mm[1]) - 1), { v: String(v).trim(), fill: sI != null ? xfFill[+sI] : null });
      }
      out.push({ name: s.name, cells });
    }
    return out;
  }
  function readCsv(text) {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim().length);
    const sep = [',', '\t', ';'].sort((a, b) => (lines[0].split(b).length) - (lines[0].split(a).length))[0];
    const cells = new Map();
    lines.forEach((l, r) => l.split(sep).forEach((v, c) => cells.set(r + ',' + c, { v: v.trim().replace(/^"|"$/g, ''), fill: null })));
    return [{ name: 'CSV', cells }];
  }

  // 표 → 도안: 번호 행/열은 건너뛰고 값의 종류로 메움칸 또는 색을 정함
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const DEFAULT_COLORS = ['#f3ece0', '#c2255c', '#2b3a67', '#e0a526', '#3f8f6b', '#7a4fa3', '#e07a5f', '#5c6b73', '#9bc1e0', '#1d2125'];
  function tableToChart(sheets, kind) {
    const prefer = ['방안뜨기 도안', '대바늘 도안', '배색 도안'];
    const sheet = sheets.find(s => prefer.includes(s.name)) || sheets.find(s => s.cells.size > 4) || sheets[0];
    if (!sheet) throw new Error('empty');
    let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
    for (const k of sheet.cells.keys()) { const [r, c] = k.split(',').map(Number); r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
    const get = (r, c) => (sheet.cells.get(r + ',' + c) || { v: '', fill: null });
    const isNumRow = r => { let n = 0, tot = 0; for (let c = c0 + 1; c <= c1; c++) { const v = get(r, c).v; if (v !== '') { tot++; if (/^\d+$/.test(v)) n++; } } return tot > 0 && n / tot > 0.8; };
    const isNumCol = c => { let n = 0, tot = 0; for (let r = r0 + 1; r <= r1; r++) { const v = get(r, c).v; if (v !== '') { tot++; if (/^\d+$/.test(v)) n++; } } return tot > 0 && n / tot > 0.8; };
    if (isNumRow(r0) || /^(단|row|rows)$/i.test(get(r0, c0).v)) r0++;
    if (isNumCol(c0)) c0++;
    if (isNumRow(r1)) r1--;
    if (isNumCol(c1)) c1--;
    const cols = c1 - c0 + 1, rows = r1 - r0 + 1;
    if (cols < 2 || rows < 2) throw new Error('small');
    const vals = [], fillOf = new Map(), count = new Map();
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const cell = get(r, c), v = cell.v.toUpperCase();
      vals.push(v); count.set(v, (count.get(v) || 0) + 1);
      if (cell.fill) { const m = fillOf.get(v) || new Map(); m.set(cell.fill, (m.get(cell.fill) || 0) + 1); fillOf.set(v, m); }
    }
    const kinds = [...count.keys()];
    const grid = new Uint8Array(cols * rows);
    let note = '';
    // 값이 한 가지뿐이고 칸 색이 칠해져 있으면 색으로 읽음
    const byFill = kinds.length <= 1 && [...fillOf.values()].some(m => m.size > 1);
    if (byFill && kind === 'knit') {
      const fl = []; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fl.push((get(r, c).fill || '#ffffff').toLowerCase());
      const fc = new Map(); fl.forEach(f => fc.set(f, (fc.get(f) || 0) + 1));
      const lumOf = h => { const n = parseInt(h.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
      const keys = [...fc.keys()].sort((a, b) => (fc.get(b) * (0.5 + lumOf(b) / 255)) - (fc.get(a) * (0.5 + lumOf(a) / 255)));
      const idx = new Map(keys.map((k, i) => [k, i]));
      fl.forEach((f, i) => { grid[i] = Math.min(idx.get(f), 254); });
      return { kind, cols, rows, grid, palette: keys.map(h => ({ hex: h, name: '' })), name: sheet.name };
    }
    if (kind === 'filet') {
      let filled;
      const has = s => kinds.includes(s);
      if (byFill) { filled = new Set(); note = 'color'; }
      else if (kinds.every(v => v === 'A' || v === 'B' || v === '')) filled = new Set(['B']);
      else if (kinds.every(v => v === '0' || v === '1' || v === '')) filled = new Set(['1']);
      else if (kinds.some(v => ['X', '■', '●', '#'].includes(v))) filled = new Set(['X', '■', '●', '#']);
      else if (kinds.length === 2 && has('')) filled = new Set(kinds.filter(v => v !== ''));
      else if (fillOf.size) {
        // 값이 없으면 칸 색의 밝기로 판단
        filled = new Set();
        note = 'color';
      } else { const sorted = kinds.sort((a, b) => count.get(a) - count.get(b)); filled = new Set([sorted[0]]); }
      if (note === 'color') {
        for (let r = r0, i = 0; r <= r1; r++) for (let c = c0; c <= c1; c++, i++) { const f = get(r, c).fill; if (f) { const n = parseInt(f.slice(1), 16); const L = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); grid[i] = L < 128 ? 1 : 0; } }
      } else vals.forEach((v, i) => { grid[i] = filled.has(v) ? 1 : 0; });
      return { kind, cols, rows, grid, name: sheet.name };
    }
    // 대바늘: 값마다 색 하나. 글자 값이면 글자 순, 빈칸은 A로
    let keys = kinds.slice();
    const allLetters = keys.every(v => v === '' || /^[A-Z]$/.test(v));
    keys.sort((a, b) => allLetters ? (a === '' ? -1 : b === '' ? 1 : a < b ? -1 : 1) : count.get(b) - count.get(a));
    if (keys.includes('') && keys.length > 1 && allLetters && keys.includes('A')) keys = keys.filter(k => k !== '');
    const index = new Map(keys.map((k, i) => [k, i]));
    if (!index.has('')) index.set('', 0);
    vals.forEach((v, i) => { grid[i] = Math.min(index.get(v) || 0, 254); });
    const palette = keys.map((k, i) => {
      const m = fillOf.get(k); let best = null, bc = 0; if (m) for (const [f, c] of m) if (c > bc) { bc = c; best = f; }
      return { hex: best || DEFAULT_COLORS[i % DEFAULT_COLORS.length], name: '' };
    });
    return { kind, cols, rows, grid, palette, name: sheet.name };
  }

  // ---------- 도안 이미지 격자 찾기 ----------
  function luma(img) {
    const { w, h, data } = img, L = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) { const a = data[p * 4 + 3] / 255; L[p] = (0.299 * data[p * 4] + 0.587 * data[p * 4 + 1] + 0.114 * data[p * 4 + 2]) * a + 255 * (1 - a); }
    return L;
  }
  function profiles(L, w, h, x0, x1, y0, y1) {
    const P = new Float64Array(w), Q = new Float64Array(h);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const p = y * w + x;
      if (x + 1 < w) P[x] += Math.abs(L[p + 1] - L[p]);
      if (y + 1 < h) Q[y] += Math.abs(L[p + w] - L[p]);
    }
    return { P, Q };
  }
  function detrend(P, r) {
    const n = P.length, out = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { s += P[j]; c++; } out[i] = Math.max(0, P[i] - s / c); }
    return out;
  }
  // 반복 간격 후보: 자기상관 봉우리, 약수 쪽으로 보정
  function acf(D, mean, p) { const n = D.length; let s = 0; for (let i = 0; i + p < n; i++) s += (D[i] - mean) * (D[i + p] - mean); return s / (n - p); }
  function periods(D, minP, maxP) {
    const n = D.length, R = new Float64Array(maxP + 2);
    let mean = 0; for (const v of D) mean += v; mean /= n;
    for (let p = minP; p <= maxP + 1; p++) R[p] = acf(D, mean, p);
    const peaks = [];
    for (let p = minP + 1; p <= maxP; p++) if (R[p] > 0 && R[p] >= R[p - 1] && R[p] >= R[p + 1]) peaks.push(p);
    peaks.sort((a, b) => R[b] - R[a]);
    const out = [];
    for (let p of peaks.slice(0, 8)) {
      // 5칸마다 굵은 선 때문에 여러 배 간격이 잡히는 경우: 충분히 강한 약수로 계속 내려감
      let changed = true;
      while (changed) {
        changed = false;
        for (const d of [5, 4, 3, 2]) {
          const q = Math.round(p / d); if (q < minP) continue;
          let b = q; for (const t of [q - 1, q + 1]) if (t >= minP && R[t] > R[b]) b = t;
          if (b < p && R[b] > 0.35 * R[p]) { p = b; changed = true; break; }
        }
      }
      if (!out.some(q => Math.abs(q - p) <= 1)) out.push(p);
    }
    return { R, list: out, mean };
  }
  // 소수 간격 다듬기: 전체 길이에 걸쳐 빗살이 가장 잘 맞는 간격을 0.01px 단위로 찾음
  function combScore(D, p, withPhase, step) {
    const n = D.length; let best = -1, bph = 0;
    for (let ph = 0; ph < p; ph += step || 0.25) { let s = 0, c = 0; for (let x = ph; x < n - 0.5; x += p) { s += D[Math.round(x)]; c++; } if (c && s / c > best) { best = s / c; bph = ph; } }
    return withPhase ? { s: best, ph: bph } : best;
  }
  function fine(D, p, span) {
    let bp = p, bs = -1;
    for (let q = Math.max(2.5, p - span); q <= p + span; q += 0.01) { const s = combScore(D, q); if (s > bs) { bs = s; bp = q; } }
    return bp;
  }
  // 잡은 간격 사이사이에 작은 선이 고르게 있으면(5칸마다 굵은 선 등) 그 작은 간격이 진짜 칸 크기
  function subLines(D, bp, d, relax) {
    const n = D.length, sub = bp / d; if (sub < 2.5) return false;
    const { s: main, ph } = combScore(D, bp, true);
    const at = x => D[Math.round(x)] || 0;
    let inter = 0, ni = 0, mid = 0, nm = 0;
    for (let x = ph; x < n - bp; x += bp) {
      for (let j = 1; j < d; j++) { inter += at(x + j * sub); ni++; }
      for (let j = 0; j < d; j++) { mid += at(x + (j + 0.5) * sub); nm++; }
    }
    inter /= ni || 1; mid /= nm || 1;
    return inter > (relax ? 1.6 : 2.5) * mid + 1e-9 && inter > (relax ? 0.06 : 0.12) * main;
  }
  // 간격이 맞는 정도: 빗살 위치마다 경계 봉우리가 있는 비율
  function hitRate(D, p) {
    const n = D.length, { ph } = combScore(D, p, true);
    const sorted = Array.from(D).sort((a, b) => a - b), thr = 0.2 * sorted[Math.floor(n * 0.97)];
    let hit = 0, tot = 0;
    for (let x = ph; x < n - 1; x += p) { const i = Math.round(x); tot++; if (Math.max(D[i - 1] || 0, D[i], D[i + 1] || 0) > thr) hit++; }
    return tot >= 3 ? hit / tot : 0;
  }
  // 칸 크기 추정: 자기상관 후보마다 소수 간격으로 다듬고 작은 선이 있으면 나눔 → 가장 잘 맞는 것
  function estimate(D, maxP) {
    const cands = periods(D, 3, maxP).list;
    const res = [];
    for (const c of cands) {
      let bp = fine(D, c, 1);
      for (let guard = 0; guard < 6; guard++) {
        let changed = false;
        for (const d of [5, 4, 3, 2]) if (subLines(D, bp, d)) { bp = fine(D, bp / d, 0.3); changed = true; break; }
        if (!changed) break;
      }
      res.push({ bp, hr: hitRate(D, bp) });
    }
    if (!res.length) return 0;
    // 잘 맞는 것들 중 가장 작은 간격 (큰 간격은 굵은 선만 맞는 경우가 많음)
    const H = Math.max(...res.map(r => r.hr));
    return res.filter(r => r.hr >= H * 0.75).sort((a, b) => a.bp - b.bp)[0].bp;
  }
  // 선 위치 맞추기: 위치 = a + k * p (소수 간격)
  function fitLines(D, p) {
    const n = D.length;
    let best = -1, phase = 0;
    for (let ph = 0; ph < p; ph += 0.25) { let s = 0; for (let x = ph; x < n; x += p) s += D[Math.round(x)] || 0; if (s > best) { best = s; phase = ph; } }
    const pts = [];
    for (let x = phase, k = 0; x < n - 0.5; x += p, k++) {
      let bx = Math.round(x), bv = -1; for (let t = Math.max(0, Math.round(x - p * 0.3)); t <= Math.min(n - 1, Math.round(x + p * 0.3)); t++) if (D[t] > bv) { bv = D[t]; bx = t; }
      pts.push([k, bx, bv]);
    }
    const vs = pts.map(q => q[2]).sort((a, b) => a - b), thr = vs[Math.floor(vs.length * 0.5)] * 0.5;
    const good = pts.filter(q => q[2] > thr);
    let a = phase, b = p;
    if (good.length >= 3) {
      let sk = 0, sx = 0, skk = 0, skx = 0; const m = good.length;
      for (const [k, x] of good) { sk += k; sx += x; skk += k * k; skx += k * x; }
      const bb = (m * skx - sk * sx) / (m * skk - sk * sk), aa = (sx - bb * sk) / m;
      if (bb > p * 0.97 && bb < p * 1.03) { a = aa; b = bb; }
    }
    return { a, b };
  }
  // 선의 세기: 선 위치의 경계 에너지 − 칸 가운데 에너지 (지정 범위 안에서)
  function lineStrength(L, w, h, vertical, pos, from, to) {
    let s = 0, m = 0, c = 0;
    const X = Math.round(pos);
    for (let t = from; t < to; t++) {
      if (vertical) {
        if (X < 1 || X >= w - 1) return -1;
        const p = t * w + X;
        s += Math.max(Math.abs(L[p] - L[p - 1]), Math.abs(L[p + 1] - L[p]));
      } else {
        if (X < 1 || X >= h - 1) return -1;
        const p = X * w + t;
        s += Math.max(Math.abs(L[p] - L[p - w]), Math.abs(L[p + w] - L[p]));
      }
      c++;
    }
    return c ? s / c : 0;
  }
  function extent(L, w, h, vertical, a, b, from, to) {
    const n = vertical ? w : h, ks = [];
    for (let k = Math.ceil(-a / b); a + k * b < n - 1; k++) ks.push(k);
    const str = ks.map(k => lineStrength(L, w, h, vertical, a + k * b, from, to));
    const sorted = str.filter(v => v >= 0).sort((x, y) => y - x);
    const ref = sorted.length ? sorted[Math.floor(sorted.length * 0.25)] : 0;
    const on = str.map(v => v > ref * 0.35);
    // 가장 긴 연속 구간 (중간에 2개까지 빠져도 이어진 것으로 봄)
    let best = [0, -1], i = 0;
    while (i < ks.length) {
      if (!on[i]) { i++; continue; }
      let j = i, last = i, gap = 0;
      while (j + 1 < ks.length && (on[j + 1] || gap < 2)) { j++; if (on[j]) { last = j; gap = 0; } else gap++; }
      if (last - i > best[1] - best[0]) best = [i, last];
      i = last + 1;
    }
    return { k0: ks[best[0]], k1: ks[best[1]] };
  }
  // 배경과 다른 픽셀의 범위 (격자선이 없는 도안용)
  function contentBox(L, w, h) {
    const hist = new Array(256).fill(0); for (const v of L) hist[Math.max(0, Math.min(255, v | 0))]++;
    let mode = 0; for (let i = 1; i < 256; i++) if (hist[i] > hist[mode]) mode = i;
    const colC = new Int32Array(w), rowC = new Int32Array(h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(L[y * w + x] - mode) > 30) { colC[x]++; rowC[y]++; }
    let x0 = 0, x1 = w - 1, y0 = 0, y1 = h - 1;
    while (x0 < w - 1 && colC[x0] < 2) x0++; while (x1 > x0 && colC[x1] < 2) x1--;
    while (y0 < h - 1 && rowC[y0] < 2) y0++; while (y1 > y0 && rowC[y1] < 2) y1--;
    return { x0, x1: x1 + 1, y0, y1: y1 + 1 };
  }
  function detectGrid(img, tryIndex = 0) {
    const { w, h } = img, L = luma(img);
    const { P, Q } = profiles(L, w, h, 0, w, 0, h);
    const Dx = detrend(P, 6), Dy = detrend(Q, 6);
    const maxPx = Math.max(6, Math.floor(w / 4)), maxPy = Math.max(6, Math.floor(h / 4));
    let bx = estimate(Dx, maxPx), by = estimate(Dy, maxPy);
    if (!bx || !by) return { ok: false };
    // 한쪽이 다른 쪽의 정수배면, 큰 쪽에도 작은 선이 있는지 느슨하게 다시 확인
    for (let it = 0; it < 2; it++) {
      const r = bx / by;
      for (const k of [5, 4, 3, 2]) {
        if (Math.abs(r - k) < k * 0.06 && subLines(Dx, bx, k, true)) { bx = fine(Dx, bx / k, 0.3); break; }
        if (Math.abs(1 / r - k) < k * 0.06 && subLines(Dy, by, k, true)) { by = fine(Dy, by / k, 0.3); break; }
      }
    }
    // 다시 찾기: 정사각형 칸으로 맞추기, 두 배, 절반 순으로 바꿔 봄
    const alt = [[bx, by], [(bx + by) / 2, (bx + by) / 2], [bx * 2, by * 2], [bx / 2, by / 2]];
    const pick = alt[tryIndex % alt.length];
    const fx = fitLines(Dx, tryIndex ? fine(Dx, pick[0], 0.2) : pick[0]), fy = fitLines(Dy, tryIndex ? fine(Dy, pick[1], 0.2) : pick[1]);
    // 범위 1: 격자선이 이어진 구간 (두 번 번갈아 좁힘)
    let ex = extent(L, w, h, true, fx.a, fx.b, 0, h), ey = extent(L, w, h, false, fy.a, fy.b, 0, w);
    for (let it = 0; it < 2; it++) {
      const ya = Math.max(0, Math.round(fy.a + ey.k0 * fy.b)), yb = Math.min(h, Math.round(fy.a + ey.k1 * fy.b));
      const xa = Math.max(0, Math.round(fx.a + ex.k0 * fx.b)), xb = Math.min(w, Math.round(fx.a + ex.k1 * fx.b));
      ex = extent(L, w, h, true, fx.a, fx.b, ya, yb); ey = extent(L, w, h, false, fy.a, fy.b, xa, xb);
    }
    // 범위 2: 격자선이 약하면(선 없는 픽셀 도안) 내용이 있는 범위를 칸에 맞춤
    const cb = contentBox(L, w, h);
    const kx0 = Math.round((cb.x0 - fx.a) / fx.b), kx1 = Math.round((cb.x1 - fx.a) / fx.b);
    const ky0 = Math.round((cb.y0 - fy.a) / fy.b), ky1 = Math.round((cb.y1 - fy.a) / fy.b);
    // 격자선 여부: 칸 경계 위치에서 경계가 위에서 아래까지 끊김 없이 이어지는 비율
    const coverage = (vertical, pos, from, to) => {
      const X = Math.round(pos); let on = 0, c = 0;
      for (let t = from; t < to; t++) {
        let e;
        if (vertical) { if (X < 1 || X >= w - 1) return -1; const q = t * w + X; e = Math.max(Math.abs(L[q] - L[q - 1]), Math.abs(L[q + 1] - L[q])); }
        else { if (X < 1 || X >= h - 1) return -1; const q = X * w + t; e = Math.max(Math.abs(L[q] - L[q - w]), Math.abs(L[q + w] - L[q])); }
        c++; if (e > 9) on++;
      }
      return c ? on / c : 0;
    };
    const gridness = (vertical, a, b, k0, k1, from, to) => {
      let on = 0, n = 0;
      for (let k = k0; k <= k1; k++) { const s = coverage(vertical, a + k * b, from, to); if (s < 0) continue; n++; if (s > 0.7) on++; }
      return n ? on / n : 0;
    };
    const gx = gridness(true, fx.a, fx.b, ex.k0, ex.k1, Math.round(fy.a + ey.k0 * fy.b), Math.round(fy.a + ey.k1 * fy.b));
    const gy = gridness(false, fy.a, fy.b, ey.k0, ey.k1, Math.round(fx.a + ex.k0 * fx.b), Math.round(fx.a + ex.k1 * fx.b));
    const lined = gx >= 0.75 && gy >= 0.75;
    if (!lined) { ex = { k0: kx0, k1: kx1 }; ey = { k0: ky0, k1: ky1 }; }
    const cols = ex.k1 - ex.k0, rows = ey.k1 - ey.k0;
    if (cols < 2 || rows < 2) return { ok: false };
    const x0 = fx.a + ex.k0 * fx.b + 0.5, y0 = fy.a + ey.k0 * fy.b + 0.5;
    const quad = [[x0, y0], [x0 + cols * fx.b, y0], [x0 + cols * fx.b, y0 + rows * fy.b], [x0, y0 + rows * fy.b]];
    return { ok: true, cols, rows, quad, cw: fx.b, ch: fy.b, tries: alt.length, lined };
  }

  // 네 모서리(왼위, 오른위, 오른아래, 왼아래) → 사영 변환
  function homography(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    let g = 0, hh = 0;
    if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) { const den = dx1 * dy2 - dx2 * dy1; g = (dx3 * dy2 - dx2 * dy3) / den; hh = (dx1 * dy3 - dx3 * dy1) / den; }
    const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0;
    return (u, v) => { const z = g * u + hh * v + 1; return [(a * u + b * v + c) / z, (d * u + e * v + f) / z]; };
  }
  // 칸마다 안쪽(가장자리 25% 제외) 평균 색
  function sampleCells(img, quad, cols, rows) {
    const H = homography(quad), { w, h, data } = img, out = new Array(cols * rows);
    const S = 4;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      let R = 0, G = 0, B = 0, n = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const u = (c + 0.3 + 0.4 * (i + 0.5) / S) / cols, v = (r + 0.3 + 0.4 * (j + 0.5) / S) / rows;
        const [x, y] = H(u, v), xi = Math.round(x), yi = Math.round(y);
        if (xi < 0 || yi < 0 || xi >= w || yi >= h) continue;
        const p = (yi * w + xi) * 4, a = data[p + 3] / 255;
        R += data[p] * a + 255 * (1 - a); G += data[p + 1] * a + 255 * (1 - a); B += data[p + 2] * a + 255 * (1 - a); n++;
      }
      out[r * cols + c] = n ? [R / n, G / n, B / n] : [255, 255, 255];
    }
    return out;
  }
  function otsu(vals) {
    const hist = new Array(256).fill(0); for (const v of vals) hist[Math.max(0, Math.min(255, Math.round(v)))]++;
    const tot = vals.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } }
    return { th, sep: best / (tot * tot) };
  }
  function classify(colors, cols, rows, kind, maxColors = 8) {
    const grid = new Uint8Array(cols * rows);
    if (kind === 'filet') {
      const Ls = colors.map(c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]);
      const { th, sep } = otsu(Ls);
      if (sep < 40) return { grid }; // 대비가 거의 없으면 모두 빈칸
      Ls.forEach((v, i) => { grid[i] = v <= th ? 1 : 0; });
      return { grid };
    }
    let res = K.kmeans(colors, null, maxColors, [255, 255, 255]);
    res = K.mergeClose(res, 14);
    const k = res.centers.length, counts = new Array(k).fill(0); for (const a of res.assign) counts[a]++;
    // 가장 밝고 많은 색을 A(바탕)로
    const score = i => counts[i] * (0.5 + (0.299 * res.centers[i][0] + 0.587 * res.centers[i][1] + 0.114 * res.centers[i][2]) / 255);
    const order = [...Array(k).keys()].sort((a, b) => score(b) - score(a));
    const remap = new Int32Array(k); order.forEach((o, i) => remap[o] = i);
    for (let i = 0; i < grid.length; i++) grid[i] = remap[res.assign[i]];
    return { grid, palette: order.map(i => ({ hex: K.hex(res.centers[i]), name: '' })) };
  }

  root.FiletImport = { pngAddText, pngReadText, unzip, readXlsx, readCsv, tableToChart, detectGrid, homography, sampleCells, classify, otsu, LETTERS, DEFAULT_COLORS };
})(typeof module !== 'undefined' && module.exports ? module.exports : window);
