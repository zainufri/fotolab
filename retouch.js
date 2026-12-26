// Tab Retouch: heal frequency separation, haluskan kulit, gigi, mata, kemerahan, dodge & burn
const RT = [['push','Warp',ico('M3 17c6 0 6-10 14-10M13 3l5 4-5 4')],['slim','Slim',ico('M3 12h6M6 8l4 4-4 4M21 12h-6M18 8l-4 4 4 4')],['bloat','Enlarge',ico('M10 12H3M6 8l-4 4 4 4M14 12h7M18 8l4 4-4 4')],['heal','Heal',ART.heal],['clone','Clone',ART.clone],['smooth','Smooth',ico('M3 12c3-4 6-4 9 0s6 4 9 0')],['teeth','Teeth',ico('M7 4c-4 0-4 6-2 9 1 3 1 7 3 7s2-6 4-6 2 6 4 6 2-4 3-7c2-3 2-9-2-9-2 0-3 1-5 1S9 4 7 4z')],
  ['eyes','Eyes',ico('M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6')],['red','Redness',ico('M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z')],['dodge','Dodge',ico('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3')],['burn','Burn',ico('M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z')]];
T.mode = 'heal'; T.amt = 60; T.hsize = 8; // jari-jari = hsize/500 dari sisi panjang
const needsSource = () => T.mode === 'clone';
const LASSO = ico('M12 4c5 0 9 2.500 9 6s-4 6-9 6-9-2.500-9-6 4-6 9-6M7 15c-2 1-2 3 0 3s2 2 0 3');
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

// box blur 2× dengan bobot: piksel berbobot 0 tidak ikut dirata-rata
function wblur(v, wt, w, h, r) {
  let a = v.map((x, i) => x * wt[i]), b = Float32Array.from(wt);
  const pass = (s, n, len, step, jump) => {
    const d = new Float32Array(s.length);
    for (let l = 0; l < n; l++) {
      const o = l * jump; let sum = 0;
      for (let i = 0; i < Math.min(r, len); i++) sum += s[o + i*step];
      for (let i = 0; i < len; i++) { if (i + r < len) sum += s[o + (i+r)*step]; if (i - r - 1 >= 0) sum -= s[o + (i-r-1)*step]; d[o + i*step] = sum; }
    }
    return d;
  };
  for (let k = 0; k < 2; k++) { a = pass(pass(a, h, w, 1, w), w, h, w, 1); b = pass(pass(b, h, w, 1, w), w, h, w, 1); }
  return a.map((x, i) => b[i] > 1e-6 ? x / b[i] : v[i]);
}
const plane = (d, k, n) => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = d[i*4+k]; return p; };

function retouchStroke(c, s) {
  const g = c.getContext('2d'), W = c.width, H = c.height, L = Math.max(W, H);
  const fine = Math.max(1, Math.round(L*.002)), wide = Math.max(3, Math.round(L*.008));
  const br = Math.ceil(s.r*L), hr = Math.max(wide, br), R = s.mode === 'heal2' ? br*3 : br + wide*2, xs = s.pts.map(p => p[0]*W), ys = s.pts.map(p => p[1]*H);
  const x = Math.floor(Math.min(...xs) - R), y = Math.floor(Math.min(...ys) - R), w = Math.ceil(Math.max(...xs) + R) - x, h = Math.ceil(Math.max(...ys) + R) - y, n = w*h;
  const m = el('canvas', { width: w, height: h }), mg = m.getContext('2d'); dabs(mg, s.pts, s.r, W, H, x, y, s.soft);
  const a = mg.getImageData(0, 0, w, h).data, img = g.getImageData(x, y, w, h), o = img.data, amt = (s.amt ?? 60)/100;
  const inside = new Float32Array(n).map((_, i) => o[i*4+3] ? 1 : 0);
  if (s.mode === 'heal2') { // terang-warna dari sekitar tujuan + tekstur dari sumber
    const src = g.getImageData(x + Math.round(s.dx*W), y + Math.round(s.dy*H), w, h).data;
    const outside = inside.map((v, i) => v * (a[i*4+3] > 12 ? 0 : 1)), has = inside.map((_, i) => src[i*4+3] ? 1 : 0);
    for (let k = 0; k < 3; k++) {
      const low = wblur(plane(o, k, n), outside, w, h, hr), sp = plane(src, k, n), slow = wblur(sp, has, w, h, hr);
      for (let i = 0; i < n; i++) { const t = a[i*4+3]/255; if (t && has[i] && inside[i]) o[i*4+k] += (low[i] + sp[i] - slow[i] - o[i*4+k]) * t; }
    }
  } else if (s.mode === 'smooth') { // ratakan lapisan warna, tekstur pori (halus) tetap
    for (let k = 0; k < 3; k++) {
      const low = wblur(plane(o, k, n), inside, w, h, fine), even = wblur(low, inside, w, h, wide);
      for (let i = 0; i < n; i++) { const t = a[i*4+3]/255 * amt; if (t) o[i*4+k] += (even[i] - low[i]) * t; }
    }
  } else {
    for (let i = 0; i < n*4; i += 4) {
      const t = a[i+3]/255 * amt; if (!t || !o[i+3]) continue;
      let r = o[i]/255, gr = o[i+1]/255, b = o[i+2]/255; const Y = .299*r + .587*gr + .114*b;
      if (s.mode === 'teeth') { // hanya piksel cukup terang; kuning dikurangi
        const k = t * clamp01((Y - .25)/.25), yellow = Math.max(0, Math.min(r, gr) - b);
        b += yellow*.75*k; r -= yellow*.1*k; gr -= yellow*.1*k; r += .09*k; gr += .09*k; b += .1*k;
      } else if (s.mode === 'eyes') { const k = t * clamp01((Y - .1)/.3); [r, gr, b] = [r, gr, b].map(v => v + ((v - .5)*.2 + .1)*k); }
      else if (s.mode === 'red') { const ex = Math.max(0, r - (gr + b)/2); r -= ex*.35*t; gr += ex*.08*t; }
      else { const p = s.mode === 'dodge' ? 1 - .3*t : 1 + .4*t; [r, gr, b] = [r, gr, b].map(v => Math.pow(v, p)); }
      o[i] = clamp01(r)*255; o[i+1] = clamp01(gr)*255; o[i+2] = clamp01(b)*255;
    }
  }
  g.putImageData(img, x, y);
}

// Auto smooth: bilateral di salinan kecil, hanya warna kulit; selisihnya diterapkan ke resolusi penuh
function autoSmooth(c, amt) {
  const g = c.getContext('2d'), W = c.width, H = c.height, k = Math.min(1, 1024 / Math.max(W, H));
  const sm = el('canvas', { width: Math.round(W*k), height: Math.round(H*k) }), sg = sm.getContext('2d'); sg.drawImage(c, 0, 0, sm.width, sm.height);
  const w = sm.width, h = sm.height, id = sg.getImageData(0, 0, w, h), d = id.data, out = new Uint8ClampedArray(d.length);
  const R = 5, sp = [], col = new Float32Array(766);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) sp.push([x, y, Math.exp(-(x*x + y*y)/18)]);
  for (let i = 0; i < 766; i++) col[i] = Math.exp(-((i/3)**2)/800);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y*w + x)*4, r = d[i], gr = d[i+1], b = d[i+2];
    const cb = 128 - .169*r - .331*gr + .5*b, cr = 128 + .5*r - .419*gr - .081*b;
    const skin = clamp01((cb - 72)/8) * clamp01((132 - cb)/8) * clamp01((cr - 130)/8) * clamp01((180 - cr)/8);
    out[i] = out[i+1] = out[i+2] = 128; out[i+3] = 255;
    if (!skin) continue;
    let R0 = 0, G0 = 0, B0 = 0, sum = 0;
    for (const [dx, dy, ws] of sp) {
      const xx = x+dx, yy = y+dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = (yy*w + xx)*4, q = ws * col[Math.abs(d[j]-r) + Math.abs(d[j+1]-gr) + Math.abs(d[j+2]-b)];
      R0 += d[j]*q; G0 += d[j+1]*q; B0 += d[j+2]*q; sum += q;
    }
    out[i] = 128 + (R0/sum - r)*skin; out[i+1] = 128 + (G0/sum - gr)*skin; out[i+2] = 128 + (B0/sum - b)*skin;
  }
  sg.putImageData(new ImageData(out, w, h), 0, 0);
  const up = el('canvas', { width: W, height: H }), ug = up.getContext('2d'); ug.drawImage(sm, 0, 0, W, H);
  const delta = ug.getImageData(0, 0, W, H).data, full = g.getImageData(0, 0, W, H), o = full.data;
  for (let i = 0; i < o.length; i += 4) if (o[i+3]) for (let j = 0; j < 3; j++) o[i+j] += (delta[i+j] - 128)*amt;
  g.putImageData(full, 0, 0);
}
const xHeals = applyHeals;
applyHeals = (c, list) => { for (const s of list) { if (s.mode === 'auto') autoSmooth(c, s.amt/100); else if (s.mode) retouchStroke(c, s); else xHeals(c, [s]); } };

/* ---------- Kuas ---------- */
const xDown = ov.onpointerdown, xUp = ov.onpointerup;
ov.onpointerdown = e => {
  if (tab !== 'Heal' || needsSource()) return xDown(e);
  const v = at(e); ov.setPointerCapture(e.pointerId); path = [toSrc(v)]; start = [v]; overlay(start);
};
ov.onpointerup = ov.onpointercancel = e => {
  if (tab !== 'Heal') return xUp(e);
  if (path && !(T.lasso && !WARP[T.mode] && path.length < 3)) {
    const s = { r: T.lasso && !WARP[T.mode] ? 0 : T.hsize/500, alpha: WARP[T.mode] ? 100 : T.halpha, soft: T.hsoft, pts: path };
    if (T.mode === 'clone') Object.assign(s, { heal: false, dx: T.offset[0], dy: T.offset[1] });
    else if (T.mode === 'heal') s.mode = 'fill';
    else Object.assign(s, { mode: T.mode, amt: T.amt });
    const list = cur.edit.heals, add = () => { list.push(s); changed(); overlay(); };
    if (s.mode === 'fill') { toast('Filling…'); setTimeout(add, 60); } else add(); // beri waktu toast tampil
  }
  path = null; overlay();
};

/* ---------- Panel ---------- */
ICON.Heal[0] = 'Retouch'; PARTS.heals = 'Retouch'; opened.add('Tool').add('Apply with').add('Whole photo');
// baris geser: roda mouse menggeser ke samping, pilihan aktif selalu kelihatan
const ROWS = '#panel :is(.tools,.tiles)';
document.addEventListener('wheel', e => {
  const r = e.target.closest?.(ROWS);
  if (!r || r.scrollWidth <= r.clientWidth) return;
  e.preventDefault(); r.scrollLeft += e.deltaX || e.deltaY;
}, { passive: false });
new MutationObserver(() => {
  for (const r of document.querySelectorAll(ROWS)) {
    const on = r.querySelector(':scope > .on');
    if (!on || r.dataset.seen || !r.clientWidth) continue;
    r.dataset.seen = 1;
    const a = on.getBoundingClientRect(), b = r.getBoundingClientRect();
    r.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }
}).observe(document.body, { childList: true, subtree: true });
TABS.Heal = () => {
  const auto = cur.edit.heals.find(s => s.mode === 'auto'), out = el('output', { value: auto?.amt || 0 });
  const inp = el('input', { type: 'range', min: 0, max: 100, value: auto?.amt || 0, oninput: () => out.value = inp.value,
    onchange: () => { // dihitung saat jari dilepas karena berat
      const list = cur.edit.heals.filter(s => s.mode !== 'auto'); if (+inp.value) list.unshift({ mode: 'auto', amt: +inp.value });
      cur.edit.heals = list; changed();
    } });
  const src = needsSource(), how = (k, label, on) => btn(label, () => { T.lasso = k; panel(); }, on);
  const act = (fn) => () => { fn(); changed(); panel(); };
  const names = el('div', { className: 'tools' }, ...RT.map(([k, n, art]) => { const b = btn('', () => { T.mode = k; T.picking = false; if (k !== 'clone') T.source = null; panel(); }, T.mode === k); b.innerHTML = art + `<span>${n}</span>`; return b; }));
  return [sec('Tool', names,
      ...(T.mode === 'clone' && !T.source ? [note('First pick where to copy from.')] : []),
      ...(src ? [btn(T.source ? 'Change source' : 'Pick source', () => { T.picking = true; panel(); }, T.picking)] : [])),
    sec('Apply with', ...(WARP[T.mode] ? [] : [el('div', { className: 'how' }, how(false, 'Brush', !T.lasso), how(true, 'Lasso', T.lasso))]),
      ...(T.lasso && !WARP[T.mode] ? [note('Circle an area. The ends close when you lift.')] : [mini(T, 'hsize', 'Brush size', 1, 60, showBrush), mini(T, 'hsoft', 'Softness', 0, 100, showBrush)]),
      ...(WARP[T.mode] ? [] : [mini(T, 'halpha', 'Opacity', 1, 100, T.lasso ? () => {} : showBrush)]),
      ...(src || T.mode === 'heal' ? [] : [mini(T, 'amt', 'Strength', 5, 100, () => {})])),
    el('div', { className: 'acts' }, btn('Undo', act(() => cur.edit.heals.pop())), btn('Clear all', act(() => cur.edit.heals = []))),
    sec('Whole photo', el('div', { className: 'sl' }, el('span', { textContent: 'Auto smooth skin' }), out, inp))];
};

/* ---------- Tampilan kuas: selebar area yang benar-benar kena ---------- */
function brushPx(v) { // diameter kuas dalam piksel overlay di titik layar v
  const s = toSrc(v), R = T.hsize/500 * Math.max(engine.base.width, engine.base.height);
  const a = toScr(s), b = toScr([s[0] + R/engine.base.width, s[1]]);
  return 2 * Math.hypot((b[0]-a[0])*ov.width, (b[1]-a[1])*ov.height);
}
function paintBrush(pts) {
  const p = pts.map(q => [q[0]*ov.width, q[1]*ov.height]), d = brushPx(pts.at(-1));
  og.save(); og.lineCap = og.lineJoin = 'round';
  if (T.lasso && !WARP[T.mode]) {
    og.beginPath(); p.forEach(q => og.lineTo(...q)); og.closePath();
    og.fillStyle = '#ff3b5c59'; og.fill();
    for (const [c, w, dash] of [['#000a', 3.5, []], ['#fff', 1.5, [6, 5]]]) { og.strokeStyle = c; og.lineWidth = w; og.setLineDash(dash); og.stroke(); }
    og.restore(); return;
  }
  og.strokeStyle = '#ff3b5c'; og.globalAlpha = .15 + .3*T.halpha/100; og.lineWidth = d;
  og.beginPath(); og.moveTo(...p[0]); p.forEach(q => og.lineTo(q[0] + .01, q[1])); og.stroke();
  og.globalAlpha = 1; og.strokeStyle = '#fff'; og.lineWidth = 1.5; // lingkaran ujung kuas
  og.beginPath(); og.arc(...p.at(-1), d/2, 0, 7); og.stroke();
  og.setLineDash([4, 4]); og.beginPath(); og.arc(...p.at(-1), d/2 * (1 - T.hsoft/100), 0, 7); og.stroke(); og.restore(); // batas bagian penuh
}
const brushOverlay = overlay;
overlay = screen => {
  if (tab !== 'Heal' || !screen?.length) return brushOverlay(screen);
  brushOverlay(null); if (cur) paintBrush(screen);
};
let brushT;
function showBrush() { // contoh ukuran di tengah foto saat slider digeser
  if (!cur) return;
  overlay(); paintBrush([[.5, .5]]);
  clearTimeout(brushT); brushT = setTimeout(() => overlay(), 900);
}
