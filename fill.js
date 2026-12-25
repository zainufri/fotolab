// Content-aware fill (PatchMatch bertingkat). data = RGBA, hole[i] = 1 untuk piksel yang diisi.
function inpaint(data, hole, w, h) {
  const P = 3, n = w*h;
  let seed = 1234567 + n; // acak tetap, supaya hasil sama setiap dirender ulang
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const valid = new Uint8Array(n), list = [];
  for (let y = P; y < h-P; y++) for (let x = P; x < w-P; x++) {
    let ok = 1;
    for (let j = -P; j <= P && ok; j++) for (let i = -P; i <= P; i++) { const q = (y+j)*w + x+i; if (hole[q] || !data[q*4+3]) { ok = 0; break; } }
    if (ok) { valid[y*w+x] = 1; list.push(y*w+x); }
  }
  if (!list.length) return null;
  const nnf = new Int32Array(n).fill(-1);

  // tebakan awal: dari tingkat yang lebih kecil, atau rata-rata dari tepi ke tengah
  let coarse = null;
  if (Math.min(w, h) >= 40) {
    const W = w >> 1, H = h >> 1, d = new Uint8ClampedArray(W*H*4), m = new Uint8Array(W*H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const q = [2*y*w + 2*x, 2*y*w + 2*x+1, (2*y+1)*w + 2*x, (2*y+1)*w + 2*x+1];
      m[y*W+x] = q.some(i => hole[i]) ? 1 : 0;
      for (let k = 0; k < 4; k++) d[(y*W+x)*4+k] = (data[q[0]*4+k] + data[q[1]*4+k] + data[q[2]*4+k] + data[q[3]*4+k]) / 4;
    }
    const c = inpaint(d, m, W, H);
    if (c) coarse = { d, nnf: c, W, H };
  }
  if (coarse) {
    const { d, W, H } = coarse;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y*w+x; if (!hole[i]) continue;
      const cx = Math.min(W-1, x >> 1), cy = Math.min(H-1, y >> 1), s = coarse.nnf[cy*W+cx];
      for (let k = 0; k < 3; k++) data[i*4+k] = d[(cy*W+cx)*4+k];
      if (s >= 0) { const j = Math.floor(s/W)*2*w + w*(y & 1) + (s % W)*2 + (x & 1); if (valid[j]) nnf[i] = j; }
    }
  } else {
    let todo = []; for (let i = 0; i < n; i++) if (hole[i]) todo.push(i);
    const known = hole.map(v => 1 - v);
    while (todo.length) {
      const next = [], done = [];
      for (const i of todo) {
        const s = [0,0,0]; let c = 0;
        for (const j of [i-1, i+1, i-w, i+w]) if (known[j] && data[j*4+3]) { c++; for (let k = 0; k < 3; k++) s[k] += data[j*4+k]; }
        if (c) { for (let k = 0; k < 3; k++) data[i*4+k] = s[k]/c; done.push(i); } else next.push(i);
      }
      if (!done.length) break;
      done.forEach(i => known[i] = 1); todo = next;
    }
  }

  // piksel yang patch-nya menyentuh lubang
  const targets = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hole[y*w+x]) targets.push(y*w+x);
  const dist = (a, b, best) => {
    const ax = a % w, ay = (a/w) | 0; let sum = 0;
    for (let j = -P; j <= P; j++) {
      const yy = Math.min(h-1, Math.max(0, ay+j));
      for (let i = -P; i <= P; i++) {
        const p = (yy*w + Math.min(w-1, Math.max(0, ax+i)))*4, q = (b + j*w + i)*4;
        const r = data[p]-data[q], g = data[p+1]-data[q+1], bl = data[p+2]-data[q+2];
        sum += r*r + g*g + bl*bl;
      }
      if (sum >= best) return sum;
    }
    return sum;
  };
  const best = new Float64Array(n), passes = n > 60000 ? 2 : 4;
  for (const i of targets) { if (nnf[i] < 0) nnf[i] = list[(rnd()*list.length) | 0]; }
  for (let pass = 0; pass < passes; pass++) {
    for (const i of targets) best[i] = dist(i, nnf[i], Infinity);
    const step = pass & 1 ? -1 : 1;
    for (let t = 0; t < targets.length; t++) {
      const i = targets[step > 0 ? t : targets.length-1-t];
      const test = j => { if (j >= 0 && j < n && valid[j]) { const d = dist(i, j, best[i]); if (d < best[i]) { best[i] = d; nnf[i] = j; } } };
      for (const o of [step, step*w]) if (hole[i-o]) test(nnf[i-o] + o);
      for (let rad = Math.max(w, h) >> 1; rad >= 1; rad >>= 1)
        test((((nnf[i]/w) | 0) + Math.round((rnd()*2-1)*rad))*w + (nnf[i] % w) + Math.round((rnd()*2-1)*rad));
    }
    // voting: tiap piksel = rata-rata dari semua patch yang menutupinya
    const acc = new Float64Array(n*4);
    for (const i of targets) {
      const x = i % w, y = (i/w) | 0, s = nnf[i], wt = 1 / (1 + best[i]/400)**2 + 1e-9;
      for (let j = -P; j <= P; j++) for (let k = -P; k <= P; k++) {
        const xx = x+k, yy = y+j; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const p = yy*w+xx; if (!hole[p]) continue;
        const q = (s + j*w + k)*4;
        acc[p*4] += data[q]*wt; acc[p*4+1] += data[q+1]*wt; acc[p*4+2] += data[q+2]*wt; acc[p*4+3] += wt;
      }
    }
    for (const i of targets) if (acc[i*4+3]) for (let k = 0; k < 3; k++) data[i*4+k] = acc[i*4+k] / acc[i*4+3];
  }
  return nnf;
}

/* ---------- Sapuan Heal ---------- */
const fillCache = new Map();
function fillStroke(c, s, key) {
  const g = c.getContext('2d'), W = c.width, H = c.height, br = Math.ceil(s.r*Math.max(W, H)), xs = s.pts.map(p => p[0]*W), ys = s.pts.map(p => p[1]*H);
  const pad = Math.ceil(Math.max(40, br*2, (Math.max(...xs) - Math.min(...xs))/2, (Math.max(...ys) - Math.min(...ys))/2));
  const x = Math.max(0, Math.floor(Math.min(...xs) - pad)), y = Math.max(0, Math.floor(Math.min(...ys) - pad));
  const w = Math.min(W, Math.ceil(Math.max(...xs) + pad)) - x, h = Math.min(H, Math.ceil(Math.max(...ys) + pad)) - y;
  if (w < 1 || h < 1) return;
  let patch = fillCache.get(key);
  if (!patch) {
    const k = Math.min(1, 640 / Math.max(w, h)), sw = Math.max(1, Math.round(w*k)), sh = Math.max(1, Math.round(h*k));
    const m = el('canvas', { width: w, height: h }), mg = m.getContext('2d'); dabs(mg, s.pts, s.r, W, H, x, y, s.soft);
    const small = el('canvas', { width: sw, height: sh }), sg = small.getContext('2d'); sg.drawImage(c, x, y, w, h, 0, 0, sw, sh);
    const mm = el('canvas', { width: sw, height: sh }), mmg = mm.getContext('2d'); mmg.drawImage(m, 0, 0, sw, sh);
    const img = sg.getImageData(0, 0, sw, sh), a = mmg.getImageData(0, 0, sw, sh).data, hole = new Uint8Array(sw*sh);
    for (let i = 0; i < hole.length; i++) hole[i] = a[i*4+3] > 12 ? 1 : 0;
    if (!inpaint(img.data, hole, sw, sh)) return;
    sg.putImageData(img, 0, 0);
    // hanya area sapuan yang ditempel, tepinya lembut
    const out = el('canvas', { width: w, height: h }), og_ = out.getContext('2d'); og_.drawImage(small, 0, 0, w, h);
    const o = og_.getImageData(0, 0, w, h), ma = mg.getImageData(0, 0, w, h).data;
    for (let i = 3; i < ma.length; i += 4) o.data[i] = Math.min(255, ma[i]*2.5);
    og_.putImageData(o, 0, 0); patch = out;
    fillCache.set(key, patch); if (fillCache.size > 30) fillCache.delete(fillCache.keys().next().value);
  }
  g.drawImage(patch, x, y);
}
const fillBase = applyHeals;
applyHeals = (c, strokes) => strokes.forEach((s, i) => {
  const a = (s.alpha ?? 100)/100, before = a < 1 && el('canvas', { width: c.width, height: c.height });
  if (before) before.getContext('2d').drawImage(c, 0, 0);
  if (s.mode === 'fill') fillStroke(c, s, `${cur?.blobId}|${c.width}|${JSON.stringify(strokes.slice(0, i+1))}`); else fillBase(c, [s]);
  if (before) { const g = c.getContext('2d'); g.save(); g.globalAlpha = 1 - a; g.drawImage(before, 0, 0); g.restore(); } // campur kembali dengan foto sebelum sapuan
});
