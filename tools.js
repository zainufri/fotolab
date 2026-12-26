// Masking, heal/clone, crop: peta mask, kanvas interaktif, dan panelnya
const btn = (t, f, on) => el('button', { textContent: t, onclick: f, className: on ? 'on' : '' });
const row = (...k) => el('nav', {}, ...k);
function mini(o, k, label, min, max, done = changed) {
  const out = el('output', { value: Math.round(o[k] || 0) });
  const i = el('input', { type: 'range', min, max, value: o[k] || 0, oninput: () => { o[k] = +i.value; out.value = i.value; done(); } });
  return el('div', { className: 'sl' }, el('span', { textContent: label }), out, i);
}
// Sapuan lembut dalam piksel; pts ternormalisasi, r relatif sisi panjang
function dabs(g, pts, r, W, H, ox = 0, oy = 0, soft = 50) {
  if (!r) { // lasso
    if (pts.length < 3) return;
    g.save(); g.fillStyle = g.strokeStyle = '#fff'; g.beginPath(); pts.forEach(p => g.lineTo(p[0]*W - ox, p[1]*H - oy)); g.closePath(); g.fill();
    g.globalAlpha = .4; g.lineJoin = 'round'; g.lineWidth = Math.max(1, Math.max(W, H)*.003); g.stroke(); g.restore(); return; // tepi sedikit lembut
  }
  const R = Math.max(1, r * Math.max(W, H));
  const dab = (x, y) => { const q = g.createRadialGradient(x, y, R*Math.min(.98, 1 - soft/100), x, y, R); q.addColorStop(0, '#fff'); q.addColorStop(1, '#fff0'); g.fillStyle = q; g.fillRect(x-R, y-R, R*2, R*2); };
  pts.forEach((p, i) => {
    const a = pts[i-1] || p, n = Math.max(1, Math.ceil(Math.hypot((p[0]-a[0])*W, (p[1]-a[1])*H) / (R*.25)));
    for (let k = 1; k <= n; k++) dab((a[0]+(p[0]-a[0])*k/n)*W - ox, (a[1]+(p[1]-a[1])*k/n)*H - oy);
  });
}
function applyHeals(c, heals) {
  const g = c.getContext('2d'), W = c.width, H = c.height;
  for (const s of heals) {
    const R = Math.ceil(s.r * Math.max(W, H)) + 1, xs = s.pts.map(p => p[0]*W), ys = s.pts.map(p => p[1]*H);
    const x = Math.floor(Math.min(...xs) - R), y = Math.floor(Math.min(...ys) - R);
    const w = Math.ceil(Math.max(...xs) + R) - x, h = Math.ceil(Math.max(...ys) + R) - y;
    const m = el('canvas', { width: w, height: h }), mg = m.getContext('2d'); dabs(mg, s.pts, s.r, W, H, x, y, s.soft);
    const a = mg.getImageData(0, 0, w, h).data, d = g.getImageData(x, y, w, h), o = d.data;
    const src = g.getImageData(x + Math.round(s.dx*W), y + Math.round(s.dy*H), w, h).data, diff = [0, 0, 0];
    if (s.heal) { // rata-rata selisih warna di tepi kuas
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (a[i+3] > 5 && a[i+3] < 120 && o[i+3] && src[i+3]) { n++; for (let k = 0; k < 3; k++) diff[k] += o[i+k] - src[i+k]; }
      for (let k = 0; k < 3; k++) diff[k] /= n || 1;
    }
    for (let i = 0; i < a.length; i += 4) { const t = a[i+3] / 255; if (t && src[i+3]) for (let k = 0; k < 3; k++) o[i+k] += (src[i+k] + diff[k] - o[i+k]) * t; }
    g.putImageData(d, x, y);
  }
}
// Satu mask = alpha kanvas; add = source-over, subtract = destination-out
function maskAlpha(m, W, H, raster) {
  const c = el('canvas', { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true });
  for (const k of m.comps) {
    const t = el('canvas', { width: W, height: H }), q = t.getContext('2d');
    if (k.type === 'smart' || k.type === 'wand') { if (raster) q.drawImage(raster.canvasFor(k), 0, 0, W, H); }
    else if (k.type === 'brush') dabs(q, k.pts, k.r, W, H, 0, 0, k.soft);
    else if (k.type === 'radial') { // elips: sumbu utama ke arah titik tarik, sumbu lain = R * sq
      const [a, b] = k.pts.map(p => [p[0]*W, p[1]*H]), R = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1, L = (W + H) * 20;
      q.translate(...a); q.rotate(Math.atan2(b[1]-a[1], b[0]-a[0])); q.scale(1, k.sq ?? 1);
      const gr = q.createRadialGradient(0, 0, 0, 0, 0, R);
      gr.addColorStop(Math.min(.99, 1 - (k.f ?? 50)/100), '#fff'); gr.addColorStop(1, '#fff0'); q.fillStyle = gr; q.fillRect(-L, -L, 2*L, 2*L);
    } else {
      const [a, b] = k.pts.map(p => [p[0]*W, p[1]*H]);
      const gr = q.createLinearGradient(...a, ...b);
      gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#fff0'); q.fillStyle = gr; q.fillRect(0, 0, W, H);
    }
    g.globalCompositeOperation = k.op < 0 ? 'destination-out' : 'source-over'; g.globalAlpha = (k.alpha ?? 100)/100; g.drawImage(t, 0, 0);
  }
  const out = g.getImageData(0, 0, W, H).data;
  if (m.inv) for (let i = 3; i < out.length; i += 4) out[i] = 255 - out[i];
  return out;
}

/* ---------- Kanvas interaktif ---------- */
const ov = el('canvas', { id: 'ov' }), og = ov.getContext('2d');
// Lapisan vektor di atas overlay: nomor, pin, dan garis seleksi tetap tajam saat di-zoom
const ovs = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ovs.id = 'ovs'; ovs.toggleAttribute('hidden', true);
const vec = (tag, attrs, text) => { const e = document.createElementNS(ovs.namespaceURI, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text) e.textContent = text; ovs.append(e); return e; };
const vunit = () => ov.width / ((parseFloat(ov.style.width) || ov.width) * (window.ZOOM || 1)); // satuan per 1 px layar
function vline(pts, dash = []) { // titik 0..1 terhadap overlay
  const u = vunit(), d = 'M' + pts.map(p => (p[0]*ov.width).toFixed(2) + ' ' + (p[1]*ov.height).toFixed(2)).join('L');
  for (const [c, w] of [['#000a', 3.5], ['#fff', 1.5]]) vec('path', { d, fill: 'none', stroke: c, 'stroke-width': w*u, 'stroke-dasharray': dash.map(v => v*u).join(' '), 'stroke-linejoin': 'round' });
}
function vdot(p, r, fill, text) {
  const u = vunit(), x = p[0]*ov.width, y = p[1]*ov.height, ink = fill === '#fff' ? '#000' : '#fff';
  vec('circle', { cx: x, cy: y, r: r*u, fill, stroke: ink, 'stroke-width': 2*u });
  if (text) vec('text', { x, y, dy: '.35em', fill: ink, stroke: 'none', 'font-size': 11*u, 'font-weight': 600, 'font-family': 'system-ui', 'text-anchor': 'middle' }, text);
}
$('main').insertBefore(ov, $('#view').nextSibling);
const T = { mask: 0, tool: 'brush', op: 1, size: 5, alpha: 100, soft: 50, halpha: 100, hsoft: 50, heal: true, source: null, offset: null, picking: false, colorPick: false, ratio: 0, guide: 'thirds', gturn: 0, show: true };
const turnMap = ([x, y], k) => [[x, y], [y, 1-x], [1-x, 1-y], [1-y, x]][k & 3];
const getCrop = () => cur.edit.crop ||= { x: 0, y: 0, w: 1, h: 1, angle: 0, turn: 0 };
function toSrc(v) { // cermin dari geometri di shader
  const e = shown(), c = e.crop || { x: 0, y: 0, w: 1, h: 1, angle: 0, turn: 0 }, n = k => (e.adj[k] || 0) / 100;
  const t = turnMap(v, c.turn), A = engine.base.width / engine.base.height, ang = c.angle * Math.PI / 180;
  const f = (q, on) => on ? 1 - q : q;
  let x = (f(c.x + t[0]*c.w, c.fh) - .5)*A - n('offx')*.5, y = f(c.y + t[1]*c.h, c.fv) - .5 + n('offy')*.5;
  const a = -(n('rotate')*.7854 + ang), C = Math.cos(a), S = Math.sin(a); [x, y] = [C*x - S*y, S*x + C*y];
  const z = (Math.cos(ang) + Math.max(A, 1/A)*Math.abs(Math.sin(ang))) * (1 + n('scale')*.5); x /= z * (1 + n('aspect')*.5); y /= z;
  const fr = Math.hypot(x, y), th = n('fisheye')*1.35; // sama dengan shader
  if (th > 0 && fr > 0) { const R = Math.sqrt((A*A + 1)/4), m = R*Math.tan(th*Math.min(fr/R, 1.1))/Math.tan(th)/fr; x *= m; y *= m; }
  const k1 = n('distortion')*.3, k2 = n('dist2')*.3, r2 = x*x + y*y, rc = (A*A + 1)/4;
  const d = Math.max(1 + k1*r2 + k2*r2*r2, .2) / (n('dfill') > 0 ? Math.max(1 + k1*rc + k2*rc*rc, 1) : 1); x *= d; y *= d;
  const w = Math.max(1 + n('vertical')*.5*y + n('horizontal')*.5*x/A, .15);
  const X = x/w/A + .5, Y = y/w + .5, m = homography(e.quad), hz = Math.max(m[6]*X + m[7]*Y + m[8], 1e-4);
  return [(m[0]*X + m[1]*Y + m[2])/hz, (m[3]*X + m[4]*Y + m[5])/hz];
}
let path = null, start = null, orig = null;
/* ---------- Grid komposisi (hanya di overlay, tidak ikut ekspor) ---------- */
const GUIDES = [['thirds','Thirds'], ['phi','Golden'], ['diagonal','Diagonal'], ['triangle','Triangle'], ['spiral','Spiral'], ['grid','Grid'], ['ratios','Ratios'], ['none','None']];
const TURNS = { spiral: 4, triangle: 2 }; // jumlah arah yang bisa diputar
// garis bantu sebagai daftar polyline di kotak w×h
function guidePaths(mode, w, h, turn = 0) {
  const out = [], line = (...p) => out.push(p);
  const cross = list => list.forEach(f => { line([w*f, 0], [w*f, h]); line([0, h*f], [w, h*f]); });
  if (mode === 'thirds') cross([1/3, 2/3]);
  else if (mode === 'phi') cross([.381966, .618034]);
  else if (mode === 'grid') cross([1,2,3,4,5].map(i => i/6));
  else if (mode === 'diagonal') {
    const s = Math.min(w, h);
    line([0, 0], [w, h]); line([w, 0], [0, h]);
    line([0, 0], [s, s]); line([w, 0], [w-s, s]); line([0, h], [s, h-s]); line([w, h], [w-s, h-s]);
  } else if (mode === 'triangle') {
    const t = w*w / (w*w + h*h);
    line([0, 0], [w, h]); line([w, 0], [w*t, h*t]); line([0, h], [w*(1-t), h*(1-t)]);
  } else if (mode === 'spiral') { // busur 90° di dalam persegi-persegi persegi panjang emas
    const F = 1.618034, pts = [], map = w >= h ? (u, v) => [u/F*w, v*h] : (u, v) => [v*w, u/F*h];
    let x = 0, y = 0, rw = F, rh = 1;
    for (let i = 0; i < 9; i++) {
      const k = i % 4, s = k % 2 ? rw : rh;
      const [cx, cy] = k === 0 ? [x+s, y+rh] : k === 1 ? [x, y+s] : k === 2 ? [x+rw-s, y] : [x+s, y+rh-s];
      for (let j = 0; j <= 16; j++) { const a = Math.PI + (k + j/16) * Math.PI/2; pts.push(map(cx + Math.cos(a)*s, cy + Math.sin(a)*s)); }
      if (k === 0) { x += s; rw -= s; } else if (k === 1) { y += s; rh -= s; } else if (k === 2) rw -= s; else rh -= s;
    }
    out.push(pts);
  } else if (mode === 'ratios') {
    for (const r of [1, 4/5, 16/9]) {
      const bw = Math.min(w, h*r), bh = bw/r, x = (w-bw)/2, y = (h-bh)/2;
      line([x, y], [x+bw, y], [x+bw, y+bh], [x, y+bh], [x, y]);
    }
  }
  const n = TURNS[mode] ? turn % TURNS[mode] : 0;
  return n ? out.map(l => l.map(([x, y]) => [n & 1 ? w-x : x, n & 2 ? h-y : y])) : out;
}
function overlay(screen) {
  const on = cur && ['Mask', 'Point', 'Heal', 'Crop'].includes(tab);
  ov.hidden = !on; ovs.toggleAttribute('hidden', !on); ovs.replaceChildren(); if (!on) return;
  Object.assign(ov.style, { left: view.offsetLeft+'px', top: view.offsetTop+'px', width: view.offsetWidth+'px', height: view.offsetHeight+'px' });
  const W = ov.width = view.offsetWidth * Math.min(4, window.ZOOM || 1), H = ov.height = view.offsetHeight * Math.min(4, window.ZOOM || 1);
  for (const k of ['left', 'top', 'width', 'height', 'transform']) ovs.style[k] = ov.style[k];
  ovs.setAttribute('viewBox', `0 0 ${ov.width} ${ov.height}`); ovs.setAttribute('preserveAspectRatio', 'none');
  if (ov.nextSibling !== ovs) ov.after(ovs);
  og.strokeStyle = '#fff'; og.lineWidth = 1.5;
  if (screen?.length) { og.beginPath(); screen.forEach(p => og.lineTo(p[0]*W, p[1]*H)); og.stroke(); }
  if (tab !== 'Crop' || onPts()) return;
  const c = getCrop(), p = turnMap([c.x, c.y], 4-c.turn), q = turnMap([c.x+c.w, c.y+c.h], 4-c.turn);
  const x = Math.min(p[0], q[0])*W, y = Math.min(p[1], q[1])*H, w = Math.abs(q[0]-p[0])*W, h = Math.abs(q[1]-p[1])*H;
  og.fillStyle = '#000a'; og.fillRect(0, 0, W, H); og.clearRect(x, y, w, h); og.strokeRect(x, y, w, h);
  const lines = guidePaths(T.guide, w, h, T.gturn);
  for (const [color, width] of [['#0006', 2], ['#fff9', 1]]) { // tepi gelap supaya terlihat di foto terang
    og.strokeStyle = color; og.lineWidth = width; og.beginPath();
    for (const l of lines) l.forEach(([px, py], i) => i ? og.lineTo(x+px, y+py) : og.moveTo(x+px, y+py));
    og.stroke();
  }
  og.fillStyle = '#fff'; for (const i of [0,1]) for (const j of [0,1]) og.fillRect(x+w*i-6, y+h*j-6, 12, 12);
}
const at = e => { const r = ov.getBoundingClientRect(); return [(e.clientX-r.left)/r.width, (e.clientY-r.top)/r.height].map(v => Math.min(1, Math.max(0, v))); };
ov.onpointerdown = e => {
  const v = at(e), s = toSrc(v); ov.setPointerCapture(e.pointerId);
  if (tab === 'Crop') {
    const c = getCrop(), t = turnMap(v, c.turn);
    const cx = [c.x, c.x+c.w], cy = [c.y, c.y+c.h], i = cx.findIndex(x => Math.abs(x-t[0]) < .06), j = cy.findIndex(y => Math.abs(y-t[1]) < .06);
    start = t; orig = { ...c }; path = i >= 0 && j >= 0 ? [cx[1-i], cy[1-j]] : 'move';
  } else if (tab === 'Heal') {
    if (e.altKey || T.picking) { T.source = s; T.offset = null; T.picking = false; return panel(); }
    if (!T.source) return alert('Pick a source first: tap Pick source, or Alt+click.');
    T.offset ||= [T.source[0]-s[0], T.source[1]-s[1]]; path = [s]; start = [v];
  } else {
    const m = cur.edit.masks[T.mask]; if (!m) return;
    if (T.colorPick) {
      const b = engine.base, d = b.getContext('2d').getImageData(s[0]*(b.width-1), s[1]*(b.height-1), 1, 1).data;
      m.range.col = [d[0]/255, d[1]/255, d[2]/255]; m.range.type = 2; T.colorPick = false; changed(); return panel();
    }
    path = { type: T.tool, op: T.op, r: T.size/100, pts: T.tool === 'brush' ? [s] : [s, s] }; m.comps.push(path); changed();
  }
};
ov.onpointermove = e => {
  if (!path) return;
  const v = at(e);
  if (tab === 'Crop') {
    const c = getCrop(), t = turnMap(v, c.turn);
    if (path === 'move') {
      c.x = Math.min(1-c.w, Math.max(0, orig.x+t[0]-start[0])); c.y = Math.min(1-c.h, Math.max(0, orig.y+t[1]-start[1]));
    } else {
      const [ax, ay] = path, sx = t[0] < ax ? -1 : 1, sy = t[1] < ay ? -1 : 1;
      let w = Math.max(.05, Math.abs(t[0]-ax)), h = Math.max(.05, Math.abs(t[1]-ay));
      if (T.ratio) {
        const k = (c.turn & 1 ? 1/T.ratio : T.ratio) * engine.base.height / engine.base.width;
        w = Math.min(w, sx < 0 ? ax : 1-ax, (sy < 0 ? ay : 1-ay)*k); h = w/k;
      }
      Object.assign(c, { x: sx < 0 ? ax-w : ax, y: sy < 0 ? ay-h : ay, w, h });
    }
    changed(); overlay();
  } else if (tab === 'Heal') { path.push(toSrc(v)); start.push(v); overlay(start); }
  else { const s = toSrc(v); if (path.type === 'brush') path.pts.push(s); else path.pts[1] = s; changed(); }
};
ov.onpointerup = ov.onpointercancel = () => {
  if (tab === 'Heal' && path) { cur.edit.heals.push({ heal: T.heal, r: T.size/100, pts: path, dx: T.offset[0], dy: T.offset[1] }); changed(); overlay(); }
  path = null;
};
new ResizeObserver(() => overlay()).observe($('main'));

/* ---------- Panel ---------- */
delete TABS['Tahap 2'];
TABS.Mask = () => {
  const list = cur.edit.masks, m = list[T.mask], set = (k, v) => () => { T[k] = v; panel(); };
  const add = () => { list.push({ adj: {}, comps: [], range: { type: 0, lo: 0, hi: 100, tol: 25, col: [.5,.5,.5] } }); T.mask = list.length-1; changed(); panel(); };
  return [sec('Masks (max 4)', row(...list.map((_, i) => btn('M'+(i+1), set('mask', i), i === T.mask)), ...(list.length < 4 ? [btn('+ Mask', add)] : []))),
  ...(m ? [sec('Tools', row(...['brush','linear','radial'].map(k => btn(k[0].toUpperCase()+k.slice(1), set('tool', k), T.tool === k))),
    row(btn('Add', set('op', 1), T.op > 0), btn('Subtract', set('op', -1), T.op < 0), btn('Overlay', set('show', !T.show), T.show), btn('Undo stroke', () => { m.comps.pop(); changed(); }), btn('Delete mask', () => { list.splice(T.mask, 1); T.mask = 0; changed(); panel(); })),
    mini(T, 'size', 'Brush size', 1, 30, () => {})),
  sec('Range', row(...['None','Luminance','Color'].map((n, i) => btn(n, () => { m.range.type = i; changed(); panel(); }, m.range.type === i))),
    ...(m.range.type === 1 ? [mini(m.range, 'lo', 'Min', 0, 100), mini(m.range, 'hi', 'Max', 0, 100)] : []),
    ...(m.range.type === 2 ? [btn('Pick color', () => { T.colorPick = true; panel(); }, T.colorPick), mini(m.range, 'tol', 'Tolerance', 1, 100)] : [])),
  sec('Local adjustments', ...['exposure','contrast','highlights','shadows','temp','tint','saturation','clarity'].map(k => mini(m.adj, k, k[0].toUpperCase()+k.slice(1), -100, 100)))] : [])];
};
TABS.Heal = () => [sec('Heal / Clone', row(btn('Heal', () => { T.heal = true; panel(); }, T.heal), btn('Clone', () => { T.heal = false; panel(); }, !T.heal),
  btn('Pick source', () => { T.picking = true; panel(); }, T.picking), btn('Undo', () => { cur.edit.heals.pop(); changed(); }), btn('Delete all', () => { cur.edit.heals = []; changed(); })),
  mini(T, 'size', 'Brush size', 1, 30, () => {}), el('p', { textContent: T.source ? 'Source ready. Brush over the area to fix.' : 'Tap Pick source, then tap the area to copy from.' }))];
TABS.Crop = () => {
  const c = getCrop(), W = engine.base.width, H = engine.base.height;
  const ratio = r => () => {
    T.ratio = r;
    if (r) { const k = c.turn & 1 ? 1/r : r; let w = 1, h = W/(H*k); if (h > 1) { h = 1; w = H*k/W; } Object.assign(c, { w, h, x: (1-w)/2, y: (1-h)/2 }); }
    changed(); panel();
  };
  return [sec('Ratio', row(...[['Free',0],['1:1',1],['4:5',.8],['16:9',16/9],['2:3',2/3]].map(([n, r]) => btn(n, ratio(r), T.ratio === r)),
    btn('Custom', async () => { const [a, b] = (await ask('Width:height ratio', '3:2') || '').split(':').map(Number); if (a > 0 && b > 0) ratio(a/b)(); }))),
  sec('Rotation', mini(c, 'angle', 'Straighten (°)', -45, 45), row(btn('Rotate 90°', () => { c.turn = (c.turn+1) % 4; T.ratio = 0; changed(); panel(); }), btn('Reset crop', () => { cur.edit.crop = null; T.ratio = 0; changed(); panel(); }))),
  sec('Overlay', row(...['thirds','grid','golden'].map(g => btn(g[0].toUpperCase()+g.slice(1), () => { T.guide = g; panel(); }, T.guide === g))))];
};
const baseShown = shown; // tab Crop menampilkan frame penuh
shown = () => {
  let e = baseShown();
  // saat memakai alat, mirror/kaleidoskop disembunyikan supaya posisi jari pas dengan foto
  if (['Crop', 'Mask', 'Point', 'Heal'].includes(tab) || onPts()) e = { ...e, adj: { ...e.adj, mirror: 0, kal: 0 } };
  return (tab === 'Crop' || onPts()) && e.crop ? { ...e, crop: { ...e.crop, x: 0, y: 0, w: 1, h: 1 } } : e;
};
const baseRender = render;
render = () => { if (engine) engine.ov = maskView(); baseRender(); requestAnimationFrame(() => overlay(tab === 'Heal' && path ? start : null)); };
