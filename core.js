// 방안뜨기 도안 변환 핵심 알고리즘 (브라우저와 Node 공용)
// 입력: {w, h, data: RGBA Uint8ClampedArray}, 옵션
// 출력: {cols, rows, grid: Uint8Array(rows*cols), 1 = 메움(B), 0 = 빈칸(A), 0행 = 맨 위}
(function (root) {
  const CW = 8; // 작업 해상도: 칸 하나 = 8px

  function luminance(r, g, b) { return 0.299 * r + 0.587 * g + 0.114 * b; }

  // 테두리 픽셀의 중앙값으로 배경색 추정
  function estimateBackground(img) {
    const { w, h, data } = img;
    const rs = [], gs = [], bs = [];
    const push = (x, y) => {
      const i = (y * w + x) * 4;
      const a = data[i + 3] / 255;
      rs.push(data[i] * a + 255 * (1 - a)); gs.push(data[i + 1] * a + 255 * (1 - a)); bs.push(data[i + 2] * a + 255 * (1 - a));
    };
    const step = Math.max(1, Math.floor(Math.max(w, h) / 400));
    for (let x = 0; x < w; x += step) { push(x, 0); push(x, h - 1); }
    for (let y = 0; y < h; y += step) { push(0, y); push(w - 1, y); }
    const med = a => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
    return [med(rs), med(gs), med(bs)];
  }

  // 원본 픽셀을 배경과 합성한 RGB 배열과 밝기, 배경 거리
  function analyze(img, bg) {
    const { w, h, data } = img;
    const n = w * h;
    const L = new Float32Array(n), D = new Float32Array(n), rgb = new Float32Array(n * 3);
    for (let p = 0; p < n; p++) {
      const i = p * 4, a = data[i + 3] / 255;
      const r = data[i] * a + 255 * (1 - a), g = data[i + 1] * a + 255 * (1 - a), b = data[i + 2] * a + 255 * (1 - a);
      rgb[p * 3] = r; rgb[p * 3 + 1] = g; rgb[p * 3 + 2] = b;
      L[p] = luminance(r, g, b);
      D[p] = Math.sqrt((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2);
    }
    return { L, D, rgb };
  }

  // 피사체 영역 경계 상자 (배경과 다른 픽셀이 일정 수 이상인 행과 열)
  function subjectBox(w, h, D, L, tol, lineDark) {
    const colCnt = new Int32Array(w), rowCnt = new Int32Array(h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (D[p] > tol || L[p] < lineDark) { colCnt[x]++; rowCnt[y]++; }
    }
    const minC = Math.max(1, Math.round(h * 0.002)), minR = Math.max(1, Math.round(w * 0.002));
    let x0 = 0, x1 = w - 1, y0 = 0, y1 = h - 1;
    while (x0 < w && colCnt[x0] < minC) x0++;
    while (x1 > x0 && colCnt[x1] < minC) x1--;
    while (y0 < h && rowCnt[y0] < minR) y0++;
    while (y1 > y0 && rowCnt[y1] < minR) y1--;
    if (x0 >= x1 || y0 >= y1) return { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
    return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
  }

  // 작업 이미지로 재표본화 (칸당 CW px, 3x3 슈퍼샘플)
  function resample(src, sw, sh, chans, fill, ox, oy, sx, sy, W, H) {
    const out = new Float32Array(W * H * chans);
    const S = 3;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const acc = new Array(chans).fill(0);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const fx = ox + (x + (i + 0.5) / S) * sx - 0.5, fy = oy + (y + (j + 0.5) / S) * sy - 0.5;
        const xi = Math.floor(fx), yi = Math.floor(fy), tx = fx - xi, ty = fy - yi;
        for (let c = 0; c < chans; c++) {
          const get = (xx, yy) => (xx < 0 || yy < 0 || xx >= sw || yy >= sh) ? fill[c] : src[(yy * sw + xx) * chans + c];
          const v = get(xi, yi) * (1 - tx) * (1 - ty) + get(xi + 1, yi) * tx * (1 - ty) + get(xi, yi + 1) * (1 - tx) * ty + get(xi + 1, yi + 1) * tx * ty;
          acc[c] += v;
        }
      }
      for (let c = 0; c < chans; c++) out[(y * W + x) * chans + c] = acc[c] / (S * S);
    }
    return out;
  }

  // 적분 영상으로 지역 평균
  function boxMean(A, W, H, r) {
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) { s += A[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + s; } }
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const xa = Math.max(0, x - r), xb = Math.min(W, x + r + 1), ya = Math.max(0, y - r), yb = Math.min(H, y + r + 1);
      const s = I[yb * (W + 1) + xb] - I[ya * (W + 1) + xb] - I[yb * (W + 1) + xa] + I[ya * (W + 1) + xa];
      out[y * W + x] = s / ((xb - xa) * (yb - ya));
    }
    return out;
  }

  // 체임퍼 거리 변환: 1인 픽셀에서 가장 가까운 0까지 거리
  function distance(M, W, H) {
    const INF = 1e9, d = new Float32Array(W * H);
    for (let p = 0; p < W * H; p++) d[p] = M[p] ? INF : 0;
    const a = 1, b = 1.4142;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x; if (!d[p]) continue;
      let v = d[p];
      if (x > 0) v = Math.min(v, d[p - 1] + a);
      if (y > 0) { v = Math.min(v, d[p - W] + a); if (x > 0) v = Math.min(v, d[p - W - 1] + b); if (x < W - 1) v = Math.min(v, d[p - W + 1] + b); }
      d[p] = v;
    }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
      const p = y * W + x; if (!d[p]) continue;
      let v = d[p];
      if (x < W - 1) v = Math.min(v, d[p + 1] + a);
      if (y < H - 1) { v = Math.min(v, d[p + W] + a); if (x < W - 1) v = Math.min(v, d[p + W + 1] + b); if (x > 0) v = Math.min(v, d[p + W - 1] + b); }
      d[p] = v;
    }
    return d;
  }

  // Zhang-Suen 세선화 (연결 유지)
  function thin(M, W, H) {
    const m = Uint8Array.from(M);
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0 : m[y * W + x];
    let changed = true;
    const del = [];
    while (changed) {
      changed = false;
      for (let pass = 0; pass < 2; pass++) {
        del.length = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          if (!m[y * W + x]) continue;
          const p2 = at(x, y - 1), p3 = at(x + 1, y - 1), p4 = at(x + 1, y), p5 = at(x + 1, y + 1),
            p6 = at(x, y + 1), p7 = at(x - 1, y + 1), p8 = at(x - 1, y), p9 = at(x - 1, y - 1);
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let A = 0; for (let k = 0; k < 8; k++) if (!seq[k] && seq[k + 1]) A++;
          if (A !== 1) continue;
          if (pass === 0) { if (p2 * p4 * p6 || p4 * p6 * p8) continue; }
          else { if (p2 * p4 * p8 || p2 * p6 * p8) continue; }
          del.push(y * W + x);
        }
        if (del.length) { changed = true; for (const q of del) m[q] = 0; }
      }
    }
    return m;
  }

  // 8연결 덩어리 라벨링
  function label(M, W, H, conn8 = true) {
    const lab = new Int32Array(W * H).fill(-1), sizes = [];
    const st = [];
    for (let s = 0; s < W * H; s++) {
      if (!M[s] || lab[s] >= 0) continue;
      const id = sizes.length; let cnt = 0;
      lab[s] = id; st.push(s);
      while (st.length) {
        const p = st.pop(); cnt++;
        const x = p % W, y = (p / W) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          if (!conn8 && dx && dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const q = ny * W + nx;
          if (M[q] && lab[q] < 0) { lab[q] = id; st.push(q); }
        }
      }
      sizes.push(cnt);
    }
    return { lab, sizes };
  }

  // 1칸 가지(잔가지) 제거: 끝점이면서 이웃이 갈림점인 칸
  function pruneSpurs(G, C, R) {
    const at = (x, y) => (x < 0 || y < 0 || x >= C || y >= R) ? 0 : G[y * C + x];
    const nb = (x, y) => { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && at(x + dx, y + dy)) s++; return s; };
    const rm = [];
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
      if (!G[y * C + x] || nb(x, y) !== 1) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && at(x + dx, y + dy) && nb(x + dx, y + dy) >= 3) rm.push(y * C + x);
      }
    }
    for (const q of rm) G[q] = 0;
  }

  // 꼭짓점만 닿은 대각선을 변으로 잇기 (계단형)
  function connect4(G, C, R, score) {
    const at = (x, y) => (x < 0 || y < 0 || x >= C || y >= R) ? 0 : G[y * C + x];
    let added = 0;
    for (let y = 0; y < R - 1; y++) for (let x = 0; x < C; x++) {
      for (const dx of [-1, 1]) {
        const nx = x + dx;
        if (nx < 0 || nx >= C) continue;
        if (at(x, y) && at(nx, y + 1) && !at(nx, y) && !at(x, y + 1)) {
          const a = y * C + nx, b = (y + 1) * C + x;
          const pick = score[a] >= score[b] ? a : b;
          G[pick] = 1; added++;
        }
      }
    }
    return added;
  }

  function convert(img, o) {
    const opt = Object.assign({
      N: 60, mode: 'line', lineDark: 150, contrast: true, contrastDelta: 40,
      bgTol: 40, coverage: 0.5, solidCov: 0.6, lineWidth: 1, connect4: true,
      minIsland: 0, carveInner: true, lineStrength: 0.35, invert: false, aspect: 1, rows: 0, margin: -1,
    }, o || {});
    const N = Math.max(5, Math.round(opt.N));
    const margin = opt.margin >= 0 ? opt.margin : (N >= 40 ? 2 : 1);
    const bg = estimateBackground(img);
    const { L, D, rgb } = analyze(img, bg);
    const box = subjectBox(img.w, img.h, D, L, opt.bgTol, opt.lineDark);
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    const innerW = N - 2 * margin;
    const aspect = opt.aspect > 0 ? opt.aspect : 1;
    // 칸의 원본 크기(가로). 세로는 aspect 배.
    let cw = bw / innerW;
    let rows;
    if (opt.rows && opt.rows > 2 * margin) {
      rows = Math.round(opt.rows);
      cw = Math.max(cw, bh / ((rows - 2 * margin) * aspect));
    } else {
      rows = Math.ceil(bh / (cw * aspect)) + 2 * margin;
    }
    const ch = cw * aspect;
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    const ox = cx - N * cw / 2, oy = cy - rows * ch / 2;
    const CH = CW; // 작업 칸 높이(px). 비율은 표본화 간격으로 반영
    const W = N * CW, H = rows * CH;
    const sx = cw / CW, sy = ch / CH;
    const wL = resample(L, img.w, img.h, 1, [luminance(bg[0], bg[1], bg[2])], ox, oy, sx, sy, W, H);
    const wD = resample(D, img.w, img.h, 1, [0], ox, oy, sx, sy, W, H);

    // 선(어두운 픽셀) 마스크
    const dark = new Uint8Array(W * H);
    const mean = opt.contrast ? boxMean(wL, W, H, CW) : null;
    for (let p = 0; p < W * H; p++) {
      dark[p] = (wL[p] < opt.lineDark || (mean && wL[p] < mean[p] - opt.contrastDelta)) ? 1 : 0;
    }
    // 칸별 덮임 비율 계산 도우미
    const cellCov = (M) => {
      const cov = new Float32Array(N * rows);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M[y * W + x]) cov[((y / CH) | 0) * N + ((x / CW) | 0)]++;
      for (let i = 0; i < cov.length; i++) cov[i] /= CW * CH;
      return cov;
    };
    const darkCov = cellCov(dark);

    // 두꺼운 어두운 면(눈동자, 칠한 부분)은 면으로, 나머지는 선으로
    const dist = distance(dark, W, H);
    const rCore = CW * 0.55;
    const core = new Uint8Array(W * H);
    for (let p = 0; p < W * H; p++) core[p] = dist[p] >= rCore ? 1 : 0;
    const dcore = distance(core.map(v => 1 - v), W, H);
    const solid = new Uint8Array(W * H);
    for (let p = 0; p < W * H; p++) solid[p] = dark[p] && dcore[p] <= rCore + 0.5 ? 1 : 0;
    const solidCov = cellCov(solid);
    const thinLine = new Uint8Array(W * H);
    for (let p = 0; p < W * H; p++) thinLine[p] = dark[p] && !solid[p] ? 1 : 0;

    // 선: 골격화 → 칸별로 골격이 지나간 길이 집계
    const skel = thin(thinLine, W, H);
    const { lab: sLab, sizes: sSizes } = label(skel, W, H);
    const cnt = new Float32Array(N * rows);
    const cellComps = new Map(); // 칸 → 지나간 골격 덩어리들
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x; if (!skel[p]) continue;
      const c = ((y / CH) | 0) * N + ((x / CW) | 0);
      cnt[c]++;
      let s = cellComps.get(c); if (!s) cellComps.set(c, s = new Set()); s.add(sLab[p]);
    }
    // 1) 골격이 충분히 지나간 칸만 메움 (모서리를 스친 칸은 제외 → 1칸 두께)
    const strongPx = Math.max(2, Math.round(CW * opt.lineStrength));
    const lineGrid = new Uint8Array(N * rows);
    for (let i = 0; i < cnt.length; i++) if (cnt[i] >= strongPx) lineGrid[i] = 1;
    // 작은 골격 덩어리가 통째로 사라지지 않게 가장 진한 칸 하나는 남김
    {
      const best = new Map();
      for (const [c, comps] of cellComps) for (const id of comps) {
        const b = best.get(id); if (!b || cnt[c] > cnt[b]) best.set(id, c);
      }
      for (const [id, c] of best) {
        if (sSizes[id] < CW * 0.4) continue; // 아주 작은 얼룩은 무시
        let any = false;
        for (const [cc, comps] of cellComps) if (comps.has(id) && lineGrid[cc]) { any = true; break; }
        if (!any) lineGrid[c] = 1;
      }
    }
    // 2) 선 연결 보존: 원본에서 이어진 선이 칸에서 끊겼으면 스친 칸으로 다시 잇기
    let repaired = 0;
    for (let iter = 0; iter < 3000; iter++) {
      const { lab: gLab } = label(lineGrid, N, rows);
      let changed = false;
      const cand = [...cellComps.keys()].filter(c => !lineGrid[c]).sort((a, b) => cnt[b] - cnt[a]);
      for (const c of cand) {
        const x = c % N, y = (c / N) | 0;
        const comps = cellComps.get(c);
        const touch = new Set();
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= N || ny >= rows) continue;
          const q = ny * N + nx;
          if (!lineGrid[q]) continue;
          const qc = cellComps.get(q);
          if (qc && [...qc].some(id => comps.has(id))) touch.add(gLab[q]);
        }
        if (touch.size >= 2) { lineGrid[c] = 1; repaired++; changed = true; break; }
      }
      if (!changed) {
        // 한 칸 건너 끊긴 경우: 스친 칸 두 개로 잇기
        let did = false;
        for (const c of cand) {
          const x = c % N, y = (c / N) | 0, comps = cellComps.get(c);
          let touchOne = -1;
          for (let dy = -1; dy <= 1 && touchOne < 0; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= N || ny >= rows) continue;
            const q = ny * N + nx;
            if (lineGrid[q] && cellComps.get(q) && [...cellComps.get(q)].some(id => comps.has(id))) { touchOne = gLab[q]; break; }
          }
          if (touchOne < 0) continue;
          for (let dy = -1; dy <= 1 && !did; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= N || ny >= rows) continue;
            const q = ny * N + nx;
            if (lineGrid[q] || !cellComps.has(q) || ![...cellComps.get(q)].some(id => comps.has(id))) continue;
            for (let ey = -1; ey <= 1 && !did; ey++) for (let ex = -1; ex <= 1; ex++) {
              const mx = nx + ex, my = ny + ey;
              if ((!ex && !ey) || mx < 0 || my < 0 || mx >= N || my >= rows) continue;
              const r = my * N + mx;
              if (lineGrid[r] && gLab[r] !== touchOne && cellComps.get(r) && [...cellComps.get(r)].some(id => comps.has(id))) {
                lineGrid[c] = 1; lineGrid[q] = 1; repaired += 2; did = true; break;
              }
            }
          }
          if (did) break;
        }
        if (!did) break;
      }
    }
    // 두꺼운 어두운 면은 면 그대로
    for (let i = 0; i < lineGrid.length; i++) if (solidCov[i] >= opt.solidCov) lineGrid[i] = 1;

    let grid;
    if (opt.mode === 'fill') {
      // 피사체 영역 = 배경과 다르거나 어두운 픽셀, 구멍 메우기
      const subj = new Uint8Array(W * H);
      for (let p = 0; p < W * H; p++) subj[p] = (wD[p] > opt.bgTol || dark[p]) ? 1 : 0;
      const outside = new Uint8Array(W * H), st = [];
      const seed = (p) => { if (!subj[p] && !outside[p]) { outside[p] = 1; st.push(p); } };
      for (let x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); }
      for (let y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
      while (st.length) {
        const p = st.pop(), x = p % W, y = (p / W) | 0;
        if (x > 0) seed(p - 1); if (x < W - 1) seed(p + 1); if (y > 0) seed(p - W); if (y < H - 1) seed(p + W);
      }
      for (let p = 0; p < W * H; p++) if (!outside[p]) subj[p] = 1;
      const cov = cellCov(subj);
      grid = new Uint8Array(N * rows);
      for (let i = 0; i < grid.length; i++) grid[i] = cov[i] >= opt.coverage ? 1 : 0;
      const fillBase = Uint8Array.from(grid);
      if (opt.carveInner) {
        const base = fillBase;
        const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= rows) ? 0 : base[y * N + x];
        for (let y = 0; y < rows; y++) for (let x = 0; x < N; x++) {
          const i = y * N + x;
          if (lineGrid[i] && solidCov[i] < opt.solidCov && at(x, y) && at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1)) grid[i] = 0;
        }
      }
      // 면 밖에 있는 선(손잡이, 김 등)은 선으로 살림
      {
        const base = fillBase;
        for (let i = 0; i < grid.length; i++) if (lineGrid[i] && !base[i]) grid[i] = 1;
        if (opt.connect4) {
          const extra = new Uint8Array(grid.length);
          for (let i = 0; i < grid.length; i++) extra[i] = lineGrid[i] && !base[i] ? 1 : 0;
          connect4(extra, N, rows, darkCov);
          for (let i = 0; i < grid.length; i++) if (extra[i]) grid[i] = 1;
        }
      }
    } else {
      grid = lineGrid;
      if (opt.connect4) connect4(grid, N, rows, darkCov);
      if (opt.lineWidth >= 2) {
        const base = Uint8Array.from(grid);
        for (let y = 0; y < rows; y++) for (let x = 0; x < N; x++) {
          if (!base[y * N + x]) continue;
          if (x + 1 < N) grid[y * N + x + 1] = 1;
          if (y + 1 < rows) grid[(y + 1) * N + x] = 1;
          if (x + 1 < N && y + 1 < rows) grid[(y + 1) * N + x + 1] = 1;
        }
      }
    }

    // 작은 점 지우기
    if (opt.minIsland > 0) {
      const { lab, sizes } = label(grid, N, rows);
      for (let i = 0; i < grid.length; i++) if (grid[i] && sizes[lab[i]] <= opt.minIsland) grid[i] = 0;
    }
    if (opt.invert) for (let i = 0; i < grid.length; i++) grid[i] = grid[i] ? 0 : 1;
    // 여백은 빈칸
    for (let y = 0; y < rows; y++) for (let x = 0; x < N; x++) {
      if (x < margin || y < margin || x >= N - margin || y >= rows - margin) grid[y * N + x] = 0;
    }
    return { cols: N, rows, grid, margin, repaired, geom: { ox, oy, cw, ch }, stats: stats(grid, N, rows) };
  }

  function stats(grid, cols, rows) {
    let b = 0; for (const v of grid) b += v;
    const { sizes } = label(grid, cols, rows);
    return { filled: b, ratio: b / grid.length, pieces: sizes.length, stitches: cols * 3 + 1 };
  }

  root.FiletCore = { convert, stats, label, estimateBackground, analyze, subjectBox, resample, distance };
})(typeof module !== 'undefined' && module.exports ? (module.exports = {}, module.exports) : window);
