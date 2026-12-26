// Content-aware fill: PatchMatch + siklus EM di piramida multi-skala. 100% lokal, Canvas 2D.
// data = RGBA, hole[i] = 1 untuk piksel yang diisi.

const FM_GRAD = 1.2;    // bobot gradien Sobel terhadap warna
const FM_SPATIAL = 90;  // penalti jarak sumber (vertikal dihitung 2x: langit tetap dari langit)
const FM_BIAS = 32;     // batas penyesuaian terang/warna per patch sumber
const FM_CONF = .6;     // bobot piksel lubang yang sudah terisi pada putaran sebelumnya

// Interpolasi halus (pull-push): nilai berbobot 0 diisi dari sekitarnya. v = n*3.
function pullPush(v, wt, w, h) {
  if (w <= 1 && h <= 1) return v;
  const W = (w+1) >> 1, H = (h+1) >> 1, d = new Float32Array(W*H*3), dw = new Float32Array(W*H);
  let gap = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y*w+x, j = (y>>1)*W + (x>>1);
    if (!wt[i]) { gap = true; continue; }
    dw[j]++; for (let k = 0; k < 3; k++) d[j*3+k] += v[i*3+k];
  }
  if (!gap) return v;
  for (let j = 0; j < W*H; j++) if (dw[j]) { for (let k = 0; k < 3; k++) d[j*3+k] /= dw[j]; dw[j] = 1; }
  pullPush(d, dw, W, H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y*w+x; if (wt[i]) continue;
    const u = Math.min(W-1, Math.max(0, x/2 - .25)), t = Math.min(H-1, Math.max(0, y/2 - .25));
    const a = u|0, b = t|0, fx = u-a, fy = t-b, a1 = Math.min(W-1, a+1), b1 = Math.min(H-1, b+1);
    for (let k = 0; k < 3; k++) v[i*3+k] = (d[(b*W+a)*3+k]*(1-fx) + d[(b*W+a1)*3+k]*fx)*(1-fy) + (d[(b1*W+a)*3+k]*(1-fx) + d[(b1*W+a1)*3+k]*fx)*fy;
  }
  return v;
}

// Haluskan hanya piksel di daftar list (relaksasi menuju membran harmonik)
function relax(v, list, w, h, passes) {
  for (let p = 0; p < passes; p++) for (let t = 0; t < list.length; t++) {
    const i = list[p & 1 ? list.length-1-t : t], x = i % w, y = (i/w) | 0;
    const a = x ? i-1 : i, b = x < w-1 ? i+1 : i, c = y ? i-w : i, d = y < h-1 ? i+w : i;
    for (let k = 0; k < 3; k++) v[i*3+k] = (v[a*3+k] + v[b*3+k] + v[c*3+k] + v[d*3+k]) / 4;
  }
}

// Setengah resolusi; warna hanya dirata-rata dari piksel valid supaya isi lubang tidak bocor keluar
function halve(L) {
  const { w, h } = L, W = (w+1) >> 1, H = (h+1) >> 1, img = new Float32Array(W*H*3), hole = new Uint8Array(W*H), bad = new Uint8Array(W*H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = y*W+x; let n = 0;
    for (let j = 2*y; j < Math.min(h, 2*y+2); j++) for (let i = 2*x; i < Math.min(w, 2*x+2); i++) {
      const q = j*w+i; if (L.hole[q]) hole[o] = 1;
      if (L.bad[q]) { bad[o] = 1; continue; }
      n++; for (let k = 0; k < 3; k++) img[o*3+k] += L.img[q*3+k];
    }
    if (n) for (let k = 0; k < 3; k++) img[o*3+k] /= n;
  }
  return { img, hole, bad, w: W, h: H };
}

// Pusat patch sumber yang SELURUH pikselnya di dalam gambar dan di luar lubang
function findSources(L, P) {
  const { w, h, bad } = L, S = new Int32Array((w+1)*(h+1)), valid = new Uint8Array(w*h), list = [];
  for (let y = 0; y < h; y++) for (let x = 0, r = 0; x < w; x++) { r += bad[y*w+x]; S[(y+1)*(w+1)+x+1] = S[y*(w+1)+x+1] + r; }
  for (let y = P; y < h-P; y++) for (let x = P; x < w-P; x++) {
    const a = (y-P)*(w+1), b = (y+P+1)*(w+1);
    if (S[b+x+P+1] - S[a+x+P+1] - S[b+x-P] + S[a+x-P] === 0) { valid[y*w+x] = 1; list.push(y*w+x); }
  }
  return { valid, list };
}

// Fitur per piksel: R, G, B, Ix, Iy (Sobel luma)
function features(L, F, idx) {
  const { w, h, img, hole, bad } = L;
  for (const i of idx) {
    const x = i % w, y = (i/w) | 0;
    const lum = (dx, dy) => {
      let q = Math.min(h-1, Math.max(0, y+dy))*w + Math.min(w-1, Math.max(0, x+dx));
      if (bad[q] && !hole[i]) q = i; // piksel valid tidak ikut membaca isi lubang
      return .299*img[q*3] + .587*img[q*3+1] + .114*img[q*3+2];
    };
    const a = lum(-1,-1), b = lum(0,-1), c = lum(1,-1), d = lum(-1,0), e = lum(1,0), f = lum(-1,1), g = lum(0,1), k = lum(1,1);
    F[i*5] = img[i*3]; F[i*5+1] = img[i*3+1]; F[i*5+2] = img[i*3+2];
    F[i*5+3] = (c + 2*e + k - a - 2*d - f) * FM_GRAD/4;
    F[i*5+4] = (f + 2*g + k - a - 2*b - c) * FM_GRAD/4;
  }
}

// Isi awal tingkat terkasar ala Criminisi: kupas dari tepi, garis kontras kuat didahulukan
function onionFill(L, src, P, rnd) {
  const { w, h, img, hole, bad } = L, n = w*h;
  const known = new Uint8Array(n), conf = new Float32Array(n), todo = new Set();
  for (let i = 0; i < n; i++) { if (hole[i]) todo.add(i); else if (!bad[i]) { known[i] = 1; conf[i] = 1; } }
  const lum = i => .299*img[i*3] + .587*img[i*3+1] + .114*img[i*3+2];
  const nnf = new Int32Array(n).fill(-1);
  while (todo.size) {
    let p = -1, top = -1, pc = 0;
    for (const i of todo) {
      const x = i % w, y = (i/w) | 0;
      const k = (dx, dy) => x+dx >= 0 && y+dy >= 0 && x+dx < w && y+dy < h && known[(y+dy)*w+x+dx];
      if (!(k(-1,0) || k(1,0) || k(0,-1) || k(0,1))) continue;
      let c = 0, grad = 0, gx = 0, gy = 0;
      for (let dy = -P; dy <= P; dy++) for (let dx = -P; dx <= P; dx++) {
        if (!k(dx, dy)) continue;
        const q = i + dy*w + dx; c += conf[q];
        if (k(dx-1, dy) && k(dx+1, dy) && k(dx, dy-1) && k(dx, dy+1)) {
          const a = lum(q+1) - lum(q-1), b = lum(q+w) - lum(q-w), m = a*a + b*b;
          if (m > grad) { grad = m; gx = a; gy = b; }
        }
      }
      // normal tepi lubang, lalu seberapa kuat isophote (tegak lurus gradien) menembusnya
      const nx = k(-1,0) - k(1,0), ny = k(0,-1) - k(0,1), len = Math.hypot(nx, ny) || 1;
      const data = Math.abs(-gy*nx + gx*ny) / len / 255;
      c /= (2*P+1)**2;
      const pr = c * (.03 + data);
      if (pr > top) { top = pr; p = i; pc = c; }
    }
    if (p < 0) break;
    const px = p % w, py = (p/w) | 0;
    let best = Infinity, bs = -1;
    const test = s => {
      if (s < 0 || s >= n || !src.valid[s]) return;
      let sum = 0;
      for (let dy = -P; dy <= P; dy++) for (let dx = -P; dx <= P; dx++) {
        const x = px+dx, y = py+dy; if (x < 0 || y < 0 || x >= w || y >= h || !known[y*w+x]) continue;
        const a = (y*w+x)*3, b = (s + dy*w + dx)*3;
        sum += (img[a]-img[b])**2 + (img[a+1]-img[b+1])**2 + (img[a+2]-img[b+2])**2;
      }
      sum += FM_SPATIAL * (Math.abs(s % w - px) + 2*Math.abs(((s/w) | 0) - py)) / Math.max(w, h) * (2*P+1);
      if (sum < best) { best = sum; bs = s; }
    };
    for (const o of [-1, 1, -w, w]) if (nnf[p+o] >= 0) test(nnf[p+o] - o);
    if (src.list.length <= 1500) src.list.forEach(test);
    else for (let t = 0; t < 1500; t++) test(src.list[(rnd()*src.list.length) | 0]);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = px+dx, y = py+dy, q = y*w+x; if (x < 0 || y < 0 || x >= w || y >= h || !todo.has(q)) continue;
      const s = bs + dy*w + dx;
      for (let k = 0; k < 3; k++) img[q*3+k] = img[s*3+k];
      nnf[q] = s; conf[q] = pc; known[q] = 1; todo.delete(q);
    }
  }
  return nnf;
}

// Satu tingkat piramida: siklus EM (cari NNF, lalu voting patch tumpang tindih)
function emLevel(L, P, src, init, o, rnd) {
  const { w, h, img, hole, bad } = L, n = w*h, D = 2*P+1;
  const conf = new Float32Array(n);
  for (let i = 0; i < n; i++) conf[i] = hole[i] ? FM_CONF : bad[i] ? 0 : 1;
  // target = semua patch yang menyentuh lubang (termasuk yang berpusat di luar, pengunci sambungan)
  const targets = [], inner = [];
  const S = new Int32Array((w+1)*(h+1));
  for (let y = 0; y < h; y++) for (let x = 0, r = 0; x < w; x++) { r += hole[y*w+x]; S[(y+1)*(w+1)+x+1] = S[y*(w+1)+x+1] + r; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x-P), x1 = Math.min(w, x+P+1), a = Math.max(0, y-P)*(w+1), b = Math.min(h, y+P+1)*(w+1);
    if (S[b+x1] - S[a+x1] - S[b+x0] + S[a+x0]) targets.push(y*w+x);
    if (hole[y*w+x]) inner.push(y*w+x);
  }
  const total = new Float32Array(n);
  for (const t of targets) {
    const x = t % w, y = (t/w) | 0; let s = 0;
    for (let j = Math.max(-P, -y); j <= Math.min(P, h-1-y); j++) for (let i = Math.max(-P, -x); i <= Math.min(P, w-1-x); i++) s += conf[t + j*w + i];
    total[t] = s || 1;
  }
  // jarak (perkiraan) tiap target dari tepi lubang, untuk bobot keyakinan saat voting
  const depth = new Float32Array(n);
  for (let i = 0; i < n; i++) depth[i] = hole[i] ? 1e6 : 0;
  for (let i = 0; i < n; i++) if (depth[i]) depth[i] = Math.min(depth[i], (i % w ? depth[i-1] : 1e6) + 1, (i >= w ? depth[i-w] : 1e6) + 1);
  for (let i = n-1; i >= 0; i--) if (depth[i]) depth[i] = Math.min(depth[i], (i % w < w-1 ? depth[i+1] : 1e6) + 1, (i < n-w ? depth[i+w] : 1e6) + 1);

  const nnf = new Int32Array(n).fill(-1), best = new Float32Array(n);
  for (const t of targets) {
    const s = init ? init(t % w, (t/w) | 0) : -1;
    nnf[t] = s >= 0 && src.valid[s] ? s : src.list[(rnd()*src.list.length) | 0];
  }

  const scale = FM_SPATIAL / Math.max(w, h), skip = targets.length > 90000 ? 2 : 1;
  const F = new Float32Array(n*5), all = new Int32Array(n).map((_, i) => i);
  features(L, F, all);
  const cost = (t, s, limit) => {
    const tx = t % w, ty = (t/w) | 0;
    const sp = scale * (Math.abs(s % w - tx) + 2*Math.abs(((s/w) | 0) - ty));
    if (sp >= limit) return Infinity;
    const thr = (limit - sp) * total[t] / skip, shift = s - t;
    const i0 = tx < P ? -tx : -P, i1 = tx + P >= w ? w-1-tx : P, j0 = ty < P ? -ty : -P, j1 = ty + P >= h ? h-1-ty : P;
    let sum = 0;
    for (let j = j0; j <= j1; j += skip) {
      for (let p = t + j*w + i0, e = t + j*w + i1; p <= e; p++) {
        const c = conf[p]; if (!c) continue;
        const a = p*5, b = (p + shift)*5;
        const r = F[a]-F[b], g = F[a+1]-F[b+1], bl = F[a+2]-F[b+2], gx = F[a+3]-F[b+3], gy = F[a+4]-F[b+4];
        sum += c * (r*r + g*g + bl*bl + gx*gx + gy*gy);
      }
      if (sum >= thr) return Infinity;
    }
    return sum * skip / total[t] + sp;
  };

  // voting: rata-rata semua patch sumber yang menutupi piksel, berbobot Gaussian + keyakinan + koherensi
  const acc = new Float32Array(n*4);
  const vote = (sharp, adapt = true) => {
    const gs = new Float32Array(D), sd = P * (sharp ? .4 : .7);
    for (let i = 0; i < D; i++) gs[i] = Math.exp(-((i-P)**2) / (2*sd*sd));
    const sample = [];
    for (let t = 0, step = Math.max(1, targets.length >> 9); t < targets.length; t += step) sample.push(best[targets[t]]);
    sample.sort((a, b) => a - b);
    const sig = (sample[(sample.length * .75) | 0] || 0) * (sharp ? .25 : .6) + 4;
    acc.fill(0);
    for (const t of targets) {
      const s = nnf[t], x = t % w, y = (t/w) | 0, shift = s - t;
      let coh = 0;
      if (x && nnf[t-1] === s-1) coh++; if (x < w-1 && nnf[t+1] === s+1) coh++;
      if (y && nnf[t-w] === s-w) coh++; if (y < h-1 && nnf[t+w] === s+w) coh++;
      const wt = (Math.exp(-best[t] / sig) + 1e-4) * (1 + coh*coh*(sharp ? .5 : .15)) * Math.pow(1.2, -Math.min(depth[t], 24));
      // bias warna/cahaya: patch sumber disesuaikan ke rona posisi target, supaya tidak belang
      let br = 0, bg = 0, bb = 0, bw = 0;
      if (adapt) for (let j = Math.max(-P, -y); j <= Math.min(P, h-1-y); j++) for (let i = Math.max(-P, -x); i <= Math.min(P, w-1-x); i++) {
        const p = t + j*w + i, c = conf[p]; if (!c) continue;
        const a = p*3, q = (p + shift)*3;
        br += c*(img[a]-img[q]); bg += c*(img[a+1]-img[q+1]); bb += c*(img[a+2]-img[q+2]); bw += c;
      }
      if (bw) { br = Math.max(-FM_BIAS, Math.min(FM_BIAS, br/bw)); bg = Math.max(-FM_BIAS, Math.min(FM_BIAS, bg/bw)); bb = Math.max(-FM_BIAS, Math.min(FM_BIAS, bb/bw)); }
      for (let j = Math.max(-P, -y); j <= Math.min(P, h-1-y); j++) for (let i = Math.max(-P, -x); i <= Math.min(P, w-1-x); i++) {
        const p = t + j*w + i; if (!hole[p]) continue;
        const q = (p + shift)*3, g = wt * gs[i+P] * gs[j+P];
        acc[p*4] += (img[q]+br)*g; acc[p*4+1] += (img[q+1]+bg)*g; acc[p*4+2] += (img[q+2]+bb)*g; acc[p*4+3] += g;
      }
    }
    for (const p of inner) if (acc[p*4+3] > 0) for (let k = 0; k < 3; k++) img[p*3+k] = Math.max(0, Math.min(255, acc[p*4+k] / acc[p*4+3]));
  };

  // upsample: rona awal dari tingkat kasar, teksturnya disusun ulang dari NNF pada resolusi ini
  if (init) { best.fill(0); vote(false, !!o.seeded); features(L, F, inner); }

  for (let em = 0; em < o.em; em++) {
    for (const t of targets) best[t] = cost(t, nnf[t], Infinity);
    for (let it = 0; it < o.pm; it++) {
      const step = it & 1 ? -1 : 1; // ganjil maju, genap mundur
      for (let u = 0; u < targets.length; u++) {
        const t = targets[step > 0 ? u : targets.length-1-u], tx = t % w, ty = (t/w) | 0;
        let b = best[t], bs = nnf[t];
        const test = s => { if (s !== bs && src.valid[s]) { const d = cost(t, s, b); if (d < b) { b = d; bs = s; } } };
        if (tx - step >= 0 && tx - step < w && nnf[t-step] >= 0) test(nnf[t-step] + step);
        if (ty - step >= 0 && ty - step < h && nnf[t-step*w] >= 0) test(nnf[t-step*w] + step*w);
        for (let rad = o.radius; rad >= 1; rad *= .5) {
          const x = bs % w + Math.round((rnd()*2-1)*rad), y = ((bs/w) | 0) + Math.round((rnd()*2-1)*rad);
          if (x >= 0 && y >= 0 && x < w && y < h) test(y*w+x);
        }
        best[t] = b; nnf[t] = bs;
      }
    }
    vote(o.final && em === o.em-1);
    features(L, F, inner); // umpan balik ke putaran berikutnya
  }
  return { nnf, inner };
}

// Koreksi warna/cahaya frekuensi rendah: selisih di tepi lubang disebar halus ke dalam,
// tekstur tajam hasil PatchMatch tidak disentuh
function matchTone(L, nnf, inner) {
  const { w, h, img, hole, bad } = L, n = w*h, diff = new Float32Array(n*3), wt = new Float32Array(n), edge = [];
  for (const p of inner) {
    const x = p % w, y = (p/w) | 0, s = nnf[p]; let c = 0;
    for (const [dx, dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      if (x+dx < 0 || y+dy < 0 || x+dx >= w || y+dy >= h) continue;
      const o = dy*w + dx, q = p+o; if (hole[q] || bad[q]) continue;
      c++; for (let k = 0; k < 3; k++) diff[p*3+k] += (img[q*3+k] - img[p*3+k]) - (img[(s+o)*3+k] - img[s*3+k]); // loncatan di sambungan yang tidak ada di sumbernya
    }
    if (c) { for (let k = 0; k < 3; k++) diff[p*3+k] = Math.max(-48, Math.min(48, diff[p*3+k] / c)); wt[p] = 1; edge.push(p); }
  }
  if (!edge.length) return;
  const smooth = new Float32Array(n*3), R = 6;
  for (const p of edge) {
    const x = p % w, y = (p/w) | 0; let c = 0; const s = [0,0,0];
    for (let j = Math.max(0, y-R); j <= Math.min(h-1, y+R); j++) for (let i = Math.max(0, x-R); i <= Math.min(w-1, x+R); i++) {
      const q = j*w+i; if (!wt[q]) continue; c++; for (let k = 0; k < 3; k++) s[k] += diff[q*3+k];
    }
    for (let k = 0; k < 3; k++) smooth[p*3+k] = s[k] / c;
  }
  pullPush(smooth, wt, w, h);
  relax(smooth, inner.filter(p => !wt[p]), w, h, 12);
  for (const p of inner) for (let k = 0; k < 3; k++) img[p*3+k] = Math.max(0, Math.min(255, img[p*3+k] + smooth[p*3+k]));
}

// Anti-gagal: difusi halus dari tepi valid kalau tidak ada patch sumber sama sekali
function diffuse(L) {
  const { w, h, img, hole, bad } = L, wt = new Float32Array(w*h), list = [];
  for (let i = 0; i < w*h; i++) { if (!bad[i]) wt[i] = 1; if (hole[i]) list.push(i); }
  if (!wt.some(v => v)) return; // tidak ada satu pun piksel valid
  pullPush(img, wt, w, h);
  relax(img, list, w, h, 40);
}

// Mengisi data (RGBA) di tempat. Mengembalikan NNF resolusi penuh, atau null bila memakai difusi.
function inpaint(data, hole, w, h) {
  let seed = (1234567 + w*h) >>> 0; // acak tetap, supaya hasil sama setiap dirender ulang
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const n = w*h, base = { img: new Float32Array(n*3), hole, bad: new Uint8Array(n), w, h };
  let area = 0;
  for (let i = 0; i < n; i++) {
    base.bad[i] = hole[i] || !data[i*4+3] ? 1 : 0; area += hole[i];
    for (let k = 0; k < 3; k++) base.img[i*3+k] = data[i*4+k];
  }
  if (!area) return null;

  // piramida: levels[0] = terkasar. Berhenti bila sudah kecil atau sumber habis.
  const big = area > 2500, size = (l, coarse) => coarse ? (big ? 5 : 4) : l.w > w*.6 ? 3 : 4;
  let levels = [];
  for (let L = base; ; L = halve(L)) {
    const coarse = Math.max(L.w, L.h) <= (area > 40000 ? 128 : 64);
    let P = size(L, coarse), src = findSources(L, P);
    while (src.list.length < 8 && P > 2) src = findSources(L, --P);
    if (src.list.length < (levels.length ? 8 : 1)) break;
    levels.unshift({ L, P, src });
    if (coarse || Math.min(L.w, L.h) < 24) break;
  }

  let nnf = null;
  if (!levels.length) diffuse(base);
  else {
    let prev = null, inner;
    levels.forEach(({ L, P, src }, li) => {
      const final = li === levels.length-1, heavy = L.hole.reduce((a, v) => a + v, 0) > 60000;
      let init;
      if (!prev) { // tingkat terkasar
        for (let i = 0; i < L.w*L.h; i++) if (L.hole[i]) L.img.fill(0, i*3, i*3+3);
        if (L.hole.reduce((a, v) => a + v, 0) <= 5000) {
          const first = onionFill(L, src, P, rnd); init = (x, y) => first[y*L.w+x];
        } else diffuse(L);
      } else {
        const { nnf: c, L: C } = prev;
        for (let i = 0; i < L.w*L.h; i++) if (L.hole[i]) { // warna hasil tingkat kasar (bilinear)
          const u = Math.min(C.w-1, Math.max(0, (i % L.w)/2 - .25)), v = Math.min(C.h-1, Math.max(0, ((i/L.w) | 0)/2 - .25));
          const a = u|0, b = v|0, fx = u-a, fy = v-b, a1 = Math.min(C.w-1, a+1), b1 = Math.min(C.h-1, b+1);
          for (let k = 0; k < 3; k++) L.img[i*3+k] = (C.img[(b*C.w+a)*3+k]*(1-fx) + C.img[(b*C.w+a1)*3+k]*fx)*(1-fy) + (C.img[(b1*C.w+a)*3+k]*(1-fx) + C.img[(b1*C.w+a1)*3+k]*fx)*fy;
        }
        init = (x, y) => {
          const cx = x >> 1, cy = y >> 1, s = c[cy*C.w+cx]; if (s < 0) return -1;
          const sx = (s % C.w)*2 + x - cx*2, sy = ((s/C.w) | 0)*2 + y - cy*2;
          return sx >= 0 && sy >= 0 && sx < L.w && sy < L.h ? sy*L.w+sx : -1;
        };
      }
      const r = emLevel(L, P, src, init, {
        em: final && li ? (heavy ? 2 : 3) : li === 0 ? 6 : Math.max(heavy ? 2 : 3, 5 - li),
        pm: final && heavy ? 4 : li === 0 ? 6 : 5,
        radius: li === 0 || !final ? Math.max(L.w, L.h) : Math.max(L.w, L.h) / 2,
        final, seeded: !!prev
      }, rnd);
      prev = { nnf: r.nnf, L }; inner = r.inner;
    });
    nnf = prev.nnf;
    matchTone(base, nnf, inner);
  }
  for (let i = 0; i < n; i++) if (hole[i]) { for (let k = 0; k < 3; k++) data[i*4+k] = base.img[i*3+k]; data[i*4+3] = 255; }
  return nnf;
}

/* ---------- Sapuan Heal ---------- */
// Jarak (chamfer) tiap piksel ke area sapuan
function maskDistance(rgba, w, h) {
  const d = new Float32Array(w*h);
  for (let i = 0; i < w*h; i++) d[i] = rgba[i*4+3] > 12 ? 0 : 1e6;
  const relaxAt = (i, x, y, s) => {
    if (!d[i]) return;
    if (x-s >= 0 && x-s < w) d[i] = Math.min(d[i], d[i-s] + 1);
    if (y-s >= 0 && y-s < h) {
      const j = i - s*w; d[i] = Math.min(d[i], d[j] + 1);
      if (x > 0) d[i] = Math.min(d[i], d[j-1] + 1.414);
      if (x < w-1) d[i] = Math.min(d[i], d[j+1] + 1.414);
    }
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) relaxAt(y*w+x, x, y, 1);
  for (let y = h-1; y >= 0; y--) for (let x = w-1; x >= 0; x--) relaxAt(y*w+x, x, y, -1);
  return d;
}

// Hasilkan tambalan berukuran ROI: warna terisi + alpha berbulu (feather)
function makePatch(c, s, x, y, w, h, feather) {
  const W = c.width, H = c.height;
  const m = el('canvas', { width: w, height: h }), mg = m.getContext('2d', { willReadFrequently: true }); dabs(mg, s.pts, s.r, W, H, x, y, s.soft);
  const dist = maskDistance(mg.getImageData(0, 0, w, h).data, w, h);
  let area = 0; for (let i = 0; i < w*h; i++) if (dist[i] < feather) area++;
  if (!area) return null;

  // sisi ROI maksimal 1536 px; lubang sangat luas diturunkan sampai minimal 1024 px
  const side = Math.max(w, h), cap = Math.max(1024, Math.min(1536, side * Math.sqrt(220000 / area)));
  const k = Math.min(1, cap / side), sw = Math.max(1, Math.round(w*k)), sh = Math.max(1, Math.round(h*k));
  const small = el('canvas', { width: sw, height: sh }), sg = small.getContext('2d', { willReadFrequently: true });
  sg.imageSmoothingQuality = 'high'; sg.drawImage(c, x, y, w, h, 0, 0, sw, sh);
  // lubang = sapuan + pita feather, supaya sisa tepi objek ikut terhapus
  const hole = new Uint8Array(sw*sh);
  for (let j = 0; j < h; j++) { const row = Math.min(sh-1, (j*sh/h) | 0)*sw; for (let i = 0; i < w; i++) if (dist[j*w+i] < feather) hole[row + Math.min(sw-1, (i*sw/w) | 0)] = 1; }

  const img = sg.getImageData(0, 0, sw, sh), before = k < 1 && img.data.slice();
  const nnf = inpaint(img.data, hole, sw, sh);
  sg.putImageData(img, 0, 0);

  const out = el('canvas', { width: w, height: h }), o = out.getContext('2d', { willReadFrequently: true });
  o.imageSmoothingQuality = 'high'; o.drawImage(small, 0, 0, w, h);
  const res = o.getImageData(0, 0, w, h), r = res.data;

  if (k < 1 && nnf) { // kembalikan detail tajam: (asli - versi kecil) diambil dari posisi sumber
    const orig = c.getContext('2d').getImageData(x, y, w, h).data;
    const low = el('canvas', { width: sw, height: sh }); low.getContext('2d').putImageData(new ImageData(before, sw, sh), 0, 0);
    const up = el('canvas', { width: w, height: h }), ug = up.getContext('2d', { willReadFrequently: true });
    ug.imageSmoothingQuality = 'high'; ug.drawImage(low, 0, 0, w, h);
    const u = ug.getImageData(0, 0, w, h).data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const p = j*w+i; if (dist[p] >= feather) continue;
      const a = Math.min(sw-1, (i*sw/w) | 0), b = Math.min(sh-1, (j*sh/h) | 0), t = nnf[b*sw+a]; if (t < 0) continue;
      const qx = Math.round(i + (t % sw - a)/k), qy = Math.round(j + (((t/sw) | 0) - b)/k);
      if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
      const q = qy*w+qx; if (dist[q] < feather || !orig[q*4+3]) continue;
      for (let z = 0; z < 3; z++) r[p*4+z] += orig[q*4+z] - u[q*4+z];
    }
  }

  for (let i = 0; i < w*h; i++) { // penuh di area sapuan, memudar halus ke luar
    const t = Math.max(0, 1 - dist[i]/feather);
    r[i*4+3] = 255 * t*t*(3 - 2*t);
  }
  o.putImageData(res, 0, 0);
  return out;
}

const fillCache = new Map();
let healSalt = ''; // sapuan sebelumnya yang diproses terpisah (dipakai patch.js), supaya cache tidak basi
function fillStroke(c, s, key) {
  const g = c.getContext('2d'), W = c.width, H = c.height, br = Math.ceil(s.r*Math.max(W, H)), xs = s.pts.map(p => p[0]*W), ys = s.pts.map(p => p[1]*H);
  const feather = Math.max(4, Math.min(8, Math.round(Math.max(W, H)*.0025)));
  // ROI adaptif: kotak pembatas sapuan + margin luas sebagai sumber tekstur
  const pad = Math.ceil(Math.max(128, br*3, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))) + br + feather;
  const x = Math.max(0, Math.floor(Math.min(...xs) - pad)), y = Math.max(0, Math.floor(Math.min(...ys) - pad));
  const w = Math.min(W, Math.ceil(Math.max(...xs) + pad)) - x, h = Math.min(H, Math.ceil(Math.max(...ys) + pad)) - y;
  if (w < 1 || h < 1) return;
  let patch = fillCache.get(key);
  if (!patch) {
    patch = makePatch(c, s, x, y, w, h, feather);
    if (!patch) return;
    fillCache.set(key, patch); if (fillCache.size > 30) fillCache.delete(fillCache.keys().next().value);
  }
  g.drawImage(patch, x, y);
}
const fillBase = applyHeals;
applyHeals = (c, strokes) => strokes.forEach((s, i) => {
  const a = (s.alpha ?? 100)/100, before = a < 1 && el('canvas', { width: c.width, height: c.height });
  if (before) before.getContext('2d').drawImage(c, 0, 0);
  if (s.mode === 'fill') fillStroke(c, s, `${cur?.blobId}|${c.width}|${healSalt}|${JSON.stringify(strokes.slice(0, i+1))}`); else fillBase(c, [s]);
  if (before) { const g = c.getContext('2d'); g.save(); g.globalAlpha = 1 - a; g.drawImage(before, 0, 0); g.restore(); } // campur kembali dengan foto sebelum sapuan
});
