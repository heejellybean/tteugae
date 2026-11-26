// 대바늘 배색 도안 변환: 이미지를 정한 색 수로 줄여 칸마다 색 번호를 매김
(function (root) {
  const C = (typeof module !== 'undefined' && module.exports) ? require('./core.js').FiletCore : root.FiletCore;

  // sRGB → Lab (색 차이 계산용)
  function lab(r, g, b) {
    const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const R = f(r), G = f(g), B = f(b);
    let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    const h = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    x = h(x); y = h(y); z = h(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

  // 결정적 k-평균 (첫 중심 = seed 색, 이후 가장 먼 점 우선)
  function kmeans(points, weights, k, seedRgb) {
    const n = points.length;
    if (!n) return { centers: [], assign: new Int32Array(0) };
    k = Math.max(1, Math.min(k, n));
    const L = points.map(p => lab(p[0], p[1], p[2]));
    const centers = [];
    let first = 0;
    if (seedRgb) { const s = lab(...seedRgb); let best = Infinity; for (let i = 0; i < n; i++) { const d = d2(L[i], s); if (d < best) { best = d; first = i; } } }
    centers.push(L[first].slice());
    const dist = new Float64Array(n).fill(Infinity);
    while (centers.length < k) {
      let far = -1, fd = -1;
      for (let i = 0; i < n; i++) { dist[i] = Math.min(dist[i], d2(L[i], centers[centers.length - 1])); const w = dist[i] * (weights ? weights[i] : 1); if (w > fd) { fd = w; far = i; } }
      if (fd <= 0) break;
      centers.push(L[far].slice());
    }
    const assign = new Int32Array(n);
    for (let it = 0; it < 20; it++) {
      let moved = 0;
      for (let i = 0; i < n; i++) { let b = 0, bd = Infinity; for (let j = 0; j < centers.length; j++) { const d = d2(L[i], centers[j]); if (d < bd) { bd = d; b = j; } } if (assign[i] !== b) { assign[i] = b; moved++; } }
      const acc = centers.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < n; i++) { const w = weights ? weights[i] : 1, a = acc[assign[i]]; a[0] += L[i][0] * w; a[1] += L[i][1] * w; a[2] += L[i][2] * w; a[3] += w; }
      acc.forEach((a, j) => { if (a[3] > 0) centers[j] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]; });
      if (!moved && it) break;
    }
    // 중심의 실제 RGB = 소속 점 평균
    const rgb = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { const w = weights ? weights[i] : 1, a = rgb[assign[i]]; a[0] += points[i][0] * w; a[1] += points[i][1] * w; a[2] += points[i][2] * w; a[3] += w; }
    return { centers: rgb.map(a => a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : [128, 128, 128]), labs: centers, assign };
  }

  // 가까운 색 묶기: 중심 사이 Lab 거리가 limit 미만이면 합침
  function mergeClose(res, limit) {
    let centers = res.centers.map(c => c.slice()), labs = res.labs.map(c => c.slice());
    const map = centers.map((_, i) => i);
    let merged = true;
    while (merged && centers.length > 1) {
      merged = false;
      let bi = -1, bj = -1, bd = Infinity;
      for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) { const d = Math.sqrt(d2(labs[i], labs[j])); if (d < bd) { bd = d; bi = i; bj = j; } }
      if (bd < limit) {
        for (let t = 0; t < map.length; t++) { if (map[t] === bj) map[t] = bi; else if (map[t] > bj) map[t]--; }
        labs[bi] = labs[bi].map((v, q) => (v + labs[bj][q]) / 2); centers[bi] = centers[bi].map((v, q) => (v + centers[bj][q]) / 2);
        labs.splice(bj, 1); centers.splice(bj, 1); merged = true;
      }
    }
    const assign = Int32Array.from(res.assign, a => map[a]);
    return { centers, labs, assign };
  }

  // 같은 색 덩어리가 작으면 둘레에서 가장 많은 색으로 바꿈
  function cleanIslands(grid, cols, rows, maxSize) {
    if (maxSize <= 0) return 0;
    const seen = new Int32Array(grid.length).fill(-1); let changed = 0;
    for (let s = 0; s < grid.length; s++) {
      if (seen[s] >= 0) continue;
      const v = grid[s], comp = [s], st = [s]; seen[s] = s;
      while (st.length) { const p = st.pop(), x = p % cols, y = (p / cols) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue; const q = ny * cols + nx; if (seen[q] < 0 && grid[q] === v) { seen[q] = s; comp.push(q); st.push(q); } } }
      if (comp.length > maxSize) continue;
      const cnt = new Map();
      for (const p of comp) { const x = p % cols, y = (p / cols) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue; const w = grid[ny * cols + nx]; if (w !== v) cnt.set(w, (cnt.get(w) || 0) + 1); } }
      let best = -1, bc = 0; for (const [w, c] of cnt) if (c > bc) { bc = c; best = w; }
      if (best >= 0) { for (const p of comp) grid[p] = best; changed += comp.length; }
    }
    return changed;
  }

  // 이미지 → 대바늘 배색 도안
  function convert(img, o) {
    const opt = Object.assign({ N: 40, k: 4, margin: 0, aspect: 0.733, rows: 0, minIsland: 1, bgTol: 30, crop: true }, o || {});
    const N = Math.max(5, Math.round(opt.N)), margin = Math.max(0, opt.margin | 0);
    const bg = C.estimateBackground(img);
    const { L, D, rgb } = C.analyze(img, bg);
    const box = opt.crop ? C.subjectBox(img.w, img.h, D, L, opt.bgTol, 0) : { x0: 0, y0: 0, x1: img.w, y1: img.h };
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, innerW = N - 2 * margin, aspect = opt.aspect > 0 ? opt.aspect : 0.733;
    let cw = bw / innerW, rows;
    if (opt.rows && opt.rows > 2 * margin) { rows = Math.round(opt.rows); cw = Math.max(cw, bh / ((rows - 2 * margin) * aspect)); }
    else rows = Math.max(1, Math.round(bh / (cw * aspect))) + 2 * margin;
    const ch = cw * aspect, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    const ox = cx - N * cw / 2, oy = cy - rows * ch / 2;
    const S = 4; // 칸마다 4x4 표본 평균
    const cell = C.resample(rgb, img.w, img.h, 3, bg, ox, oy, cw / S, ch / S, N * S, rows * S);
    const pts = [], W = N * S;
    for (let r = 0; r < rows; r++) for (let c = 0; c < N; c++) {
      let a = 0, b = 0, d = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const p = ((r * S + j) * W + c * S + i) * 3; a += cell[p]; b += cell[p + 1]; d += cell[p + 2]; }
      pts.push([a / (S * S), b / (S * S), d / (S * S)]);
    }
    let res = kmeans(pts, null, opt.k, bg);
    res = mergeClose(res, 6);
    // 바탕색(테두리 색에 가장 가까운 묶음)을 A로, 나머지는 많이 쓰인 순서
    const k = res.centers.length, counts = new Array(k).fill(0);
    for (const a of res.assign) counts[a]++;
    const bgLab = lab(...bg);
    let bgIdx = 0, bd = Infinity; res.labs.forEach((l, i) => { const d = d2(l, bgLab); if (d < bd) { bd = d; bgIdx = i; } });
    const order = [bgIdx, ...[...Array(k).keys()].filter(i => i !== bgIdx).sort((a, b) => counts[b] - counts[a])];
    const remap = new Int32Array(k); order.forEach((old, nw) => remap[old] = nw);
    const grid = new Uint8Array(N * rows);
    for (let i = 0; i < grid.length; i++) grid[i] = remap[res.assign[i]];
    // 여백은 바탕색
    for (let r = 0; r < rows; r++) for (let c = 0; c < N; c++) if (r < margin || c < margin || r >= rows - margin || c >= N - margin) grid[r * N + c] = 0;
    cleanIslands(grid, N, rows, opt.minIsland);
    const palette = order.map(i => hex(res.centers[i]));
    return { cols: N, rows, grid, palette, margin, geom: { ox, oy, cw, ch } };
  }

  root.FiletKnit = { convert, kmeans, mergeClose, cleanIslands, lab, hex };
})(typeof module !== 'undefined' && module.exports ? module.exports : window);
