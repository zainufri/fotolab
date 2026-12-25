// Stabilisasi video non-AI: Shi–Tomasi → Lucas–Kanade piramida → RANSAC rigid → Gaussian dua arah.
// Semua koordinat di resolusi analisis, sumbu y ke bawah (sama dengan uv tekstur tanpa flipY).
const Stab = (() => {
  const pix = (I, W, H, x, y) => { // bilinear + clamp tepi
    x = x < 0 ? 0 : x > W - 1.001 ? W - 1.001 : x; y = y < 0 ? 0 : y > H - 1.001 ? H - 1.001 : y;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0;
    return (I[i] * (1 - fx) + I[i + 1] * fx) * (1 - fy) + (I[i + W] * (1 - fx) + I[i + W + 1] * fx) * fy;
  };
  function level(I, W, H) { // citra + gradien Sobel ternormalisasi
    const gx = new Float32Array(W * H), gy = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, a = I[i-W-1], b = I[i-W], c = I[i-W+1], d = I[i-1], f = I[i+1], g = I[i+W-1], h = I[i+W], k = I[i+W+1];
      gx[i] = (c + 2*f + k - a - 2*d - g) / 8; gy[i] = (g + 2*h + k - a - 2*b - c) / 8;
    }
    return { I, gx, gy, W, H };
  }
  function pyramid(I, W, H) {
    const w = W >> 1, h = H >> 1, S = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2*y*W + 2*x; S[y*w+x] = (I[i] + I[i+1] + I[i+W] + I[i+W+1]) / 4; }
    return [level(I, W, H), level(S, w, h)];
  }
  function corners({ gx, gy, W, H }, max = 180, dist = 12) {
    const R = new Float32Array(W * H); let top = 0;
    for (let y = 8; y < H - 8; y++) for (let x = 8; x < W - 8; x++) {
      let A = 0, B = 0, C = 0;
      for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const i = (y+j)*W + x+k; A += gx[i]*gx[i]; B += gx[i]*gy[i]; C += gy[i]*gy[i]; }
      const r = R[y*W+x] = (A + C) / 2 - Math.sqrt(((A - C) / 2) ** 2 + B * B);
      if (r > top) top = r;
    }
    const found = [], out = [];
    for (let y = 8; y < H - 8; y++) for (let x = 8; x < W - 8; x++) {
      const i = y*W + x, r = R[i];
      if (r > top * .01 && r >= R[i-1] && r >= R[i+1] && r >= R[i-W] && r >= R[i+W]) found.push([x, y, r]);
    }
    for (const p of found.sort((a, b) => b[2] - a[2])) {
      if (out.every(q => (p[0]-q[0])**2 + (p[1]-q[1])**2 >= dist * dist)) out.push(p);
      if (out.length >= max) break;
    }
    return out;
  }
  function track(P0, P1, x, y) { // null = titik dibuang
    let u = 0, v = 0, err = 0;
    for (let l = 1; l >= 0; l--) {
      const a = P0[l], J = P1[l].I, { W, H } = a, s = l ? .5 : 1, px = x * s, py = y * s;
      if (l === 0) { u *= 2; v *= 2; }
      const T = [], X = [], Y = []; let A = 0, B = 0, C = 0;
      for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) {
        const ix = pix(a.gx, W, H, px+k, py+j), iy = pix(a.gy, W, H, px+k, py+j);
        T.push(pix(a.I, W, H, px+k, py+j)); X.push(ix); Y.push(iy); A += ix*ix; B += ix*iy; C += iy*iy;
      }
      const det = A*C - B*B;
      if (det < 1e-4) { if (l) continue; return null; }
      for (let it = 0; it < 5; it++) {
        let bx = 0, by = 0, n = 0; err = 0;
        for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++, n++) {
          const t = pix(J, W, H, px+k+u, py+j+v) - T[n]; bx -= X[n]*t; by -= Y[n]*t; err += Math.abs(t);
        }
        const du = (C*bx - B*by) / det, dv = (A*by - B*bx) / det; u += du; v += dv;
        if (du*du + dv*dv < 1e-4) break;
      }
      err /= 81;
    }
    const W = P0[0].W, H = P0[0].H, nx = x + u, ny = y + v;
    return err > .12 || Math.hypot(u, v) > W * .2 || nx < 0 || ny < 0 || nx > W-1 || ny > H-1 ? null : [nx, ny];
  }
  const rigid = (p, q, cx, cy, da) => { // translasi terhadap pusat untuk sudut da
    const c = Math.cos(da), s = Math.sin(da);
    return [q[0] - (cx + (p[0]-cx)*c - (p[1]-cy)*s), q[1] - (cy + (p[0]-cx)*s + (p[1]-cy)*c)];
  };
  function ransac(pairs, W, H) {
    const cx = W/2, cy = H/2, N = pairs.length;
    if (N < 10) return null;
    const inliers = (dx, dy, da) => pairs.filter(([p, q]) => { const t = rigid(p, q, cx, cy, da); return (t[0]-dx)**2 + (t[1]-dy)**2 < 4; });
    let best = [];
    for (let it = 0; it < 80; it++) {
      const [p1, q1] = pairs[Math.random()*N | 0], [p2, q2] = pairs[Math.random()*N | 0];
      if (Math.hypot(p2[0]-p1[0], p2[1]-p1[1]) < 10) continue;
      const d = Math.atan2(q2[1]-q1[1], q2[0]-q1[0]) - Math.atan2(p2[1]-p1[1], p2[0]-p1[0]), da = Math.atan2(Math.sin(d), Math.cos(d));
      const set = inliers(...rigid(p1, q1, cx, cy, da), da);
      if (set.length > best.length) best = set;
    }
    let fit;
    for (let pass = 0; pass < 2; pass++) { // least-squares (Umeyama tanpa skala)
      if (best.length < 10) return null;
      const m = [0, 0, 0, 0];
      for (const [p, q] of best) { m[0] += p[0]; m[1] += p[1]; m[2] += q[0]; m[3] += q[1]; }
      const [px, py, qx, qy] = m.map(v => v / best.length); let dot = 0, cross = 0;
      for (const [p, q] of best) { const ax = p[0]-px, ay = p[1]-py, bx = q[0]-qx, by = q[1]-qy; dot += ax*bx + ay*by; cross += ax*by - ay*bx; }
      const da = Math.atan2(cross, dot);
      fit = [...rigid([px, py], [qx, qy], cx, cy, da), da];
      best = inliers(...fit);
    }
    return fit;
  }
  function motion(P0, P1) { // [dx, dy, da] dari frame sebelumnya, atau null
    const pairs = [];
    for (const [x, y] of corners(P0[0])) {
      const q = track(P0, P1, x, y); if (!q) continue;
      const back = track(P1, P0, q[0], q[1]);
      if (back && Math.hypot(back[0]-x, back[1]-y) <= 1.5) pairs.push([[x, y], q]);
    }
    return ransac(pairs, P0[0].W, P0[0].H);
  }
  function trajectory(moves) { // isi frame gagal dengan interpolasi, lalu akumulasi
    const N = moves.length, ok = moves.flatMap((m, i) => m ? [i] : []);
    let k = 0; const sum = [0, 0, 0], C = [new Float64Array(N), new Float64Array(N), new Float64Array(N)];
    for (let i = 1; i < N; i++) {
      while (k < ok.length && ok[k] < i) k++;
      const a = ok[k-1] ?? ok[k], b = ok[k] ?? a;
      const m = moves[i] || (a === undefined ? [0, 0, 0] : moves[a].map((v, j) => v + (moves[b][j] - v) * (b > a ? (i - a) / (b - a) : 0)));
      for (let j = 0; j < 3; j++) C[j][i] = sum[j] += m[j];
    }
    return C;
  }
  function gauss(a, r) {
    const N = a.length, s = r * .5, w = [];
    for (let k = -r; k <= r; k++) w.push(Math.exp(-k*k / (2*s*s)));
    const total = w.reduce((x, y) => x + y);
    return a.map((_, t) => { let v = 0; for (let k = -r; k <= r; k++) v += w[k+r] * a[Math.max(0, Math.min(N-1, t+k))]; return v / total; });
  }
  // -> { list: [[offX, offY, sudut]] dalam uv, zoom }
  function solve(C, W, H, { smooth = 30, maxZoom = 1.25, lock = false }) {
    const d = C.map(c => gauss(c, smooth).map((v, i) => v - c[i])), N = d[0].length, hw = W/2, hh = H/2;
    if (lock) d[2].fill(0);
    const need = (x, y, a) => {
      const c = Math.cos(a), s = Math.abs(Math.sin(a)), ax = Math.abs(x), ay = Math.abs(y);
      return ax >= hw || ay >= hh ? Infinity : Math.max(1, (hw*c + hh*s) / (hw - ax), (hw*s + hh*c) / (hh - ay));
    };
    let zoom = 1;
    const k = new Float64Array(N).map((_, t) => {
      const s = need(d[0][t], d[1][t], d[2][t]); zoom = Math.max(zoom, Math.min(s, maxZoom));
      if (s <= maxZoom) return 1;
      let lo = 0, hi = 1;
      for (let i = 0; i < 20; i++) { const m = (lo+hi)/2; need(d[0][t]*m, d[1][t]*m, d[2][t]*m) <= maxZoom ? lo = m : hi = m; }
      return lo;
    });
    // soft clamp: min-filter lalu Gaussian agar halus dan tetap tidak melewati batas
    const R = 8, low = k.map((_, t) => { let m = 1; for (let i = Math.max(0, t-R); i <= Math.min(N-1, t+R); i++) m = Math.min(m, k[i]); return m; });
    const soft = gauss(low, R);
    return { zoom, list: Array.from(soft, (f, t) => [d[0][t]*f / W, d[1][t]*f / H, d[2][t]*f]) };
  }
  return { pyramid, motion, trajectory, solve };
})();
