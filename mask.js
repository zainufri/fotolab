// Masking ala Lightroom (pin + titik tarik) dan panel visual untuk Mask, Crop, Heal
T.shape = -1;
const art = (body, vb = '0 0 40 30') => `<svg class="art" viewBox="${vb}" aria-hidden="true">${body}</svg>`;
const ico = d => art(`<path d="${d}"/>`, '0 0 24 24');
const ART = {
  brush: art('<path d="M5 24C10 10 18 26 24 16"/><path d="M24 16L34 4"/>'),
  linear: art('<path d="M3 7h34"/><path d="M3 15h34" stroke-dasharray="4 3"/><path d="M3 23h34" opacity=".35"/>'),
  radial: art('<ellipse cx="20" cy="15" rx="16" ry="12"/><ellipse cx="20" cy="15" rx="8" ry="6" stroke-dasharray="3 3"/><circle cx="20" cy="15" r="1"/>'),
  add: ico('M12 5v14M5 12h14'), sub: ico('M5 12h14'), eye: ico('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6'),
  undo: ico('M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6'), trash: ico('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'),
  picker: ico('M12 6l6 6M16 8l2.6-2.6a2.1 2.1 0 0 0-3-3L13 5M14.5 8.5L6 17l-1 3 3-1 8.5-8.5'),
  flipH: ico('M12 3v18M9 7L3 17h6zM15 7l6 10h-6z'), flipV: ico('M3 12h18M7 9l10-6v6zM7 15l10 6v-6z'),
  left: ico('M4 12a8 8 0 1 0 3-6M7 2v4h4'), half: ico('M5 10a7 7 0 0 1 14 0M16 8l3 3 3-3M19 14a7 7 0 0 1-14 0M8 16l-3-3-3 3'),
  rotate: ico('M20 12a8 8 0 1 1-3-6M17 2v4h-4'), heal: ico('M4 15L15 4l5 5L9 20zM10 10l4 4'),
  clone: ico('M9 9h11v11H9zM5 15V4h11'), target: ico('M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 1v6M12 17v6M1 12h6M17 12h6')
};
function tile(icon, label, fn, on) {
  const b = btn('', fn, on); b.classList.add('tile'); b.innerHTML = icon + `<span>${label}</span>`; b.ariaLabel = label; return b;
}
const tiles = (...k) => el('div', { className: 'tiles' }, ...k);
const note = t => el('p', { className: 'note', textContent: t });

// nomor tetap melekat pada mask/shape walau urutannya digeser
function numbered(list) {
  for (const x of list) if (!x.n) { let n = 1; while (list.some(y => y.n === n)) n++; x.n = n; }
  return list;
}
// seret tile untuk menyusun ulang; ketuk biasa tetap memilih
function sortable(box, list, done) {
  const items = [...box.children].slice(0, list.length);
  items.forEach((b, i) => {
    let from = null, moved = false;
    const clear = () => { from = null; items.forEach(t => t.classList.remove('dragging', 'over')); b.style.transform = ''; };
    const target = e => items.indexOf(document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest('.tile')).find(t => t && t !== b && items.includes(t)));
    b.classList.add('sort');
    b.onpointerdown = e => { if (e.button) return; from = [e.clientX, e.clientY]; moved = false; b.setPointerCapture(e.pointerId); };
    b.onpointermove = e => {
      if (!from) return;
      const dx = e.clientX - from[0], dy = e.clientY - from[1];
      if (!moved && Math.hypot(dx, dy) < 8) return;
      moved = true; b.classList.add('dragging'); b.style.transform = `translate(${dx}px,${dy}px)`;
      const j = target(e); items.forEach((t, k) => t.classList.toggle('over', k === j));
    };
    b.onpointerup = e => {
      if (!from) return;
      const j = moved ? target(e) : -1; clear();
      if (j >= 0) { list.splice(j, 0, ...list.splice(i, 1)); done(); }
    };
    b.onpointercancel = clear;
    const click = b.onclick;
    b.onclick = e => { if (moved) return void (moved = false); click(e); };
  });
  return box;
}
TABS.Mask = () => {
  const list = numbered(cur.edit.masks), m = list[T.mask];
  const add = () => { list.push({ adj: {}, comps: [], range: { type: 0, lo: 0, hi: 100, tol: 25, col: [.5,.5,.5] } }); T.mask = list.length-1; T.shape = -1; changed(); panel(); };
  const masks = sec('Masks', sortable(tiles(...list.map((x, i) => tile(ART.radial, 'Mask ' + x.n, () => { T.mask = i; T.shape = -1; panel(); }, i === T.mask)), ...(list.length < 4 ? [tile(ART.add, 'New', add)] : [])),
    list, () => { T.mask = Math.max(0, list.indexOf(m)); changed(); panel(); }), ...(list.length > 1 ? [note('Drag to reorder. Masks apply from first to last.')] : []));
  if (!m) return [masks, note('Tap New to create a mask.')];
  if (!m.comps[T.shape]) T.shape = -1;
  numbered(m.comps);
  const k = m.comps[T.shape], redraw = () => { changed(); panel(); };
  const mode = op => () => { T.op = op; if (k) k.op = op; redraw(); };
  const op = k ? k.op : T.op;
  return [masks,
    sec('Apply with', el('div', { className: 'how' }, ...[['brush', 'Brush'], ['lasso', 'Lasso'], ['linear', 'Linear'], ['radial', 'Radial']].map(([t, n]) =>
        btn(n, () => { T.tool = t === 'lasso' ? 'brush' : t; T.lasso = t === 'lasso'; T.shape = -1; panel(); }, t === (T.tool === 'brush' && T.lasso ? 'lasso' : T.tool)))),
      note(T.tool === 'brush' && T.lasso ? 'Circle an area. The ends close when you lift.' : { brush: 'Paint on the photo.', linear: 'Drag on the photo from strong to faded.', radial: 'Drag from the center outward.' }[T.tool]),
      ...(T.tool === 'brush' && !T.lasso && !k ? [mini(T, 'size', 'Brush size', 1, 30, () => {})] : []),
      ...(T.tool === 'brush' && !k ? [mini(T, 'alpha', 'Opacity', 1, 100, () => {}), ...(T.lasso ? [] : [mini(T, 'soft', 'Softness', 0, 100, () => {})])] : []),
      el('div', { className: 'how' }, btn('Add area', mode(1), op > 0), btn('Subtract area', mode(-1), op < 0))),
    sec('Shapes', ...(m.comps.length ? [sortable(tiles(...m.comps.map((c, i) => tile(ART[c.type], (c.op < 0 ? '− ' : '+ ') + c.n, () => { T.shape = i; panel(); }, i === T.shape))),
        m.comps, () => { T.shape = m.comps.indexOf(k); redraw(); })] : [note('Nothing drawn yet.')]),
      ...(m.comps.length > 1 ? [note('Drag to reorder. A subtract shape only cuts the shapes before it.')] : []),
      ...(k?.type === 'radial' ? [mini({ get f() { return k.f ?? 50; }, set f(v) { k.f = v; } }, 'f', 'Feather', 0, 100),
        mini({ get q() { return Math.round((k.sq ?? 1)*100); }, set q(v) { k.sq = v/100; } }, 'q', 'Oval (100 = circle)', 10, 300)] : []),
      ...(k?.type === 'brush' && k.r ? [mini({ get s() { return Math.round(k.r*100); }, set s(v) { k.r = v/100; } }, 's', 'Brush size', 1, 30)] : []),
      ...(k?.type === 'brush' ? [mini({ get a() { return k.alpha ?? 100; }, set a(v) { k.alpha = T.alpha = v; } }, 'a', 'Opacity', 1, 100)] : []),
      ...(k?.type === 'brush' && k.r ? [mini({ get h() { return k.soft ?? 50; }, set h(v) { k.soft = T.soft = v; } }, 'h', 'Softness', 0, 100)] : [])),
    el('div', { className: 'acts' }, btn('Show overlay', () => { T.show = !T.show; panel(); }, T.show),
      btn('Undo', () => { m.comps.pop(); T.shape = -1; redraw(); }),
      ...(k ? [btn('Delete shape', () => { m.comps.splice(T.shape, 1); T.shape = -1; redraw(); })] : []),
      btn('Delete mask', () => { list.splice(T.mask, 1); T.mask = 0; T.shape = -1; redraw(); })),
    sec('Adjust this area', ...['exposure','contrast','highlights','shadows','temp','tint','saturation','clarity'].map(a => Object.assign(mini(m.adj, a, a[0].toUpperCase()+a.slice(1), -100, 100), { inert: !!cur.edit.adj.bw && /^(temp|tint|saturation)$/.test(a) }))),
    sec('Limit by', tiles(...['None','Luminance','Color'].map((n, i) => btn(n, () => { m.range.type = i; redraw(); }, m.range.type === i))),
      ...(m.range.type === 1 ? [mini(m.range, 'lo', 'Min', 0, 100), mini(m.range, 'hi', 'Max', 0, 100)] : []),
      ...(m.range.type === 2 ? [tiles(tile(ART.picker, 'Pick color', () => { T.colorPick = true; panel(); }, T.colorPick)), mini(m.range, 'tol', 'Tolerance', 1, 100)] : []))];
};

/* ---------- Pin & titik tarik di atas foto ---------- */
function toScr(s) { // kebalikan toSrc (Newton)
  let [x, y] = s;
  for (let i = 0; i < 8; i++) {
    const h = 1e-3, f = toSrc([x, y]), a = toSrc([x+h, y]), b = toSrc([x, y+h]);
    const ex = s[0]-f[0], ey = s[1]-f[1], p = (a[0]-f[0])/h, q = (b[0]-f[0])/h, r = (a[1]-f[1])/h, t = (b[1]-f[1])/h, D = p*t - q*r || 1;
    x += (ex*t - q*ey)/D; y += (p*ey - ex*r)/D;
  }
  return [x, y];
}
const pinOf = c => c.type === 'linear' ? [(c.pts[0][0]+c.pts[1][0])/2, (c.pts[0][1]+c.pts[1][1])/2] : c.pts[0];
const shapes = () => cur.edit.masks[T.mask]?.comps || [];
// titik pada elips (koordinat sumber); t = 0 searah titik tarik utama, t = PI/2 sumbu samping
function ovalPt(c, t, scale = 1) {
  const W = engine.base.width, H = engine.base.height, [a, b] = c.pts;
  const dx = (b[0]-a[0])*W, dy = (b[1]-a[1])*H, x = Math.cos(t)*scale, y = Math.sin(t)*(c.sq ?? 1)*scale;
  return [a[0] + (dx*x - dy*y)/W, a[1] + (dy*x + dx*y)/H];
}
const baseOverlay = overlay;
overlay = screen => {
  baseOverlay(screen);
  if (!cur || tab !== 'Mask') return;
  const W = ov.width, H = ov.height, BW = engine.base.width, BH = engine.base.height;
  const line = (pts, dash = []) => { // titik dalam koordinat sumber
    for (const [c, w] of [['#000a', 3.5], ['#fff', 1.5]]) { og.strokeStyle = c; og.lineWidth = w; og.setLineDash(dash); og.beginPath(); pts.map(toScr).forEach(p => og.lineTo(p[0]*W, p[1]*H)); og.stroke(); }
    og.setLineDash([]);
  };
  const dot = (s, r, fill, text) => {
    const [x, y] = toScr(s); og.beginPath(); og.arc(x*W, y*H, r, 0, 7); og.fillStyle = fill; og.fill(); og.lineWidth = 2; og.strokeStyle = fill === '#fff' ? '#000' : '#fff'; og.stroke();
    if (text) { og.fillStyle = fill === '#fff' ? '#000' : '#fff'; og.font = '600 11px system-ui'; og.textAlign = 'center'; og.textBaseline = 'middle'; og.fillText(text, x*W, y*H); }
  };
  const c = shapes()[T.shape];
  if (c?.type === 'linear') {
    const [a, b] = c.pts.map(p => [p[0]*BW, p[1]*BH]), d = [b[0]-a[0], b[1]-a[1]], len = Math.hypot(...d) || 1, n = [-d[1]/len, d[0]/len], L = BW + BH;
    [0, .5, 1].forEach(t => line(Array.from({ length: 21 }, (_, i) => { const u = (i/10 - 1)*L*.6; return [(a[0]+d[0]*t+n[0]*u)/BW, (a[1]+d[1]*t+n[1]*u)/BH]; }), t === .5 ? [6, 5] : []));
    c.pts.forEach(p => dot(p, 8, '#fff'));
  } else if (c?.type === 'radial') {
    const ring = r => Array.from({ length: 49 }, (_, i) => ovalPt(c, i/48*2*Math.PI, r));
    line(ring(1)); line(ring(1 - (c.f ?? 50)/100), [6, 5]); dot(c.pts[1], 8, '#fff'); dot(ovalPt(c, Math.PI/2), 8, '#fff');
  } else if (c?.type === 'brush') line(c.pts.length > 1 ? c.pts : [c.pts[0], c.pts[0]], [4, 4]);
  numbered(shapes()).forEach((k, i) => dot(pinOf(k), 11, i === T.shape ? '#fff' : '#000c', String(k.n)));
};

let drag = null;
const baseDown = ov.onpointerdown, baseMove = ov.onpointermove, baseUp = ov.onpointerup;
ov.onpointerdown = e => {
  if (tab !== 'Mask' || T.colorPick) return baseDown(e);
  const m = cur.edit.masks[T.mask]; if (!m) return toast('Create a mask first');
  const v = at(e), s = toSrc(v), box = ov.getBoundingClientRect();
  const near = p => { const q = toScr(p); return Math.hypot((q[0]-v[0])*box.width, (q[1]-v[1])*box.height) < 20; };
  ov.setPointerCapture(e.pointerId);
  const c = m.comps[T.shape], h = c && c.type !== 'brush' ? c.pts.findIndex((p, i) => (c.type === 'linear' || i === 1) && near(p)) : -1;
  if (h >= 0) { drag = { c, h }; return; }
  if (c?.type === 'radial' && near(ovalPt(c, Math.PI/2))) { drag = { c, side: true }; return; }
  const i = m.comps.findLastIndex(k => near(pinOf(k)));
  if (i >= 0) { T.shape = i; drag = { c: m.comps[i], from: s, orig: structuredClone(m.comps[i].pts) }; return panel(); }
  drag = { from: s, at: v, make: true };
  if (T.tool === 'brush') { drag = { c: { type: 'brush', op: T.op, r: T.lasso ? 0 : T.size/100, alpha: T.alpha, soft: T.soft, pts: [s] }, paint: true }; m.comps.push(drag.c); T.shape = -1; changed(); }
};
ov.onpointermove = e => {
  if (tab !== 'Mask') return baseMove(e);
  if (!drag) return;
  const v = at(e), s = toSrc(v);
  if (drag.make) {
    if (Math.hypot(v[0]-drag.at[0], v[1]-drag.at[1]) < .02) return;
    drag = { c: { type: T.tool, op: T.op, r: T.size/100, pts: [drag.from, s] }, h: 1 }; shapes().push(drag.c); T.shape = shapes().length-1;
  }
  if (drag.paint) drag.c.pts.push(s);
  else if (drag.side) { // jarak tegak lurus dari sumbu utama
    const W = engine.base.width, H = engine.base.height, [a, b] = drag.c.pts, dx = (b[0]-a[0])*W, dy = (b[1]-a[1])*H;
    drag.c.sq = Math.max(.1, Math.min(3, Math.abs(dx*(s[1]-a[1])*H - dy*(s[0]-a[0])*W) / (dx*dx + dy*dy || 1)));
  }
  else if (drag.orig) drag.c.pts = drag.orig.map(p => [p[0]+s[0]-drag.from[0], p[1]+s[1]-drag.from[1]]);
  else drag.c.pts[drag.h] = s;
  changed();
};
ov.onpointerup = ov.onpointercancel = e => {
  if (tab !== 'Mask') return baseUp(e);
  if (drag?.paint) T.shape = shapes().indexOf(drag.c);
  if (drag?.paint && !drag.c.r && drag.c.pts.length < 3) shapes().pop(); // ketukan saja, bukan lasso
  if (drag?.c) { changed(); panel(); }
  drag = null;
};

/* ---------- Crop & Heal visual ---------- */
const box = (w, h, dash) => art(`<rect x="${20-w/2}" y="${15-h/2}" width="${w}" height="${h}" rx="2"${dash ? ' stroke-dasharray="4 3"' : ''}/>`);
const guide = f => art('<rect x="2" y="2" width="36" height="26"/>' + f.map(t => `<path d="M${2+36*t} 2v26M2 ${2+26*t}h36"/>`).join(''));
// rasio = lebar:tinggi hasil; 'orig' mengikuti foto. T.flip membalik landscape/portrait.
const RATIOS = [['1:1', 1, 24, 24], ['16:9', 16/9, 28, 16], ['4:5', 4/5, 21, 26], ['2:3', 2/3, 18, 27], ['3:4', 3/4, 20, 26], ['9:16', 9/16, 16, 28]];
const MORE = [['5:7', 5/7], ['21:9', 21/9], ['2.39:1', 2.39]];
const flipName = n => T.flip ? n.split(':').reverse().join(':') : n;
const ratioOf = (name, c) => {
  const o = engine.base.width / engine.base.height;
  const r = name === 'orig' ? (c.turn & 1 ? 1/o : o) : [...RATIOS, ...MORE].find(x => x[0] === name)?.[1] ?? T.custom;
  return T.flip ? 1/r : r;
};
function fitRatio(c, r) { // kotak terbesar di tengah dengan rasio r
  const W = engine.base.width, H = engine.base.height, k = c.turn & 1 ? 1/r : r;
  let w = 1, h = W/(H*k); if (h > 1) { h = 1; w = H*k/W; }
  Object.assign(c, { w, h, x: (1-w)/2, y: (1-h)/2 });
}
function setRatio(name) {
  const c = getCrop(); T.preset = name; T.ratio = name ? ratioOf(name, c) : 0;
  if (T.ratio) fitRatio(c, T.ratio);
  changed(); panel();
}
function swapRatio() {
  const c = getCrop();
  if (T.ratio) { T.flip = !T.flip; return setRatio(T.preset); }
  // Free: balik orientasi kotak yang sekarang, tetap tidak dikunci
  const W = engine.base.width, H = engine.base.height, r = c.turn & 1 ? (c.h*H)/(c.w*W) : (c.w*W)/(c.h*H);
  T.flip = !T.flip; fitRatio(c, 1/r); changed(); panel();
}
addEventListener('keydown', e => {
  if (tab !== 'Crop' || !cur || e.key.toLowerCase() !== 'x' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || e.target.matches('input:not([type=range])')) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) swapRatio(); // di tab Crop, X bukan "reject"
}, true);

function turnBy(n) { const c = getCrop(); c.turn = (c.turn + n) % 4; T.ratio = 0; changed(); panel(); }
// flip disimpan relatif ke foto sebelum diputar; arah di layar tergantung rotasi
const flipKey = (c, axis) => (axis === 'h') !== !!(c.turn & 1) ? 'fh' : 'fv';
const isFlipped = (c, axis) => !!c[flipKey(c, axis)];
function flip(axis) {
  const c = getCrop(), k = flipKey(c, axis);
  c[k] = c[k] ? 0 : 1;
  if (k === 'fh') c.x = 1 - c.x - c.w; else c.y = 1 - c.y - c.h; // area yang dipotong tetap sama
  changed(); panel();
}
TABS.Crop = () => {
  const c = getCrop();
  const on = n => !!T.ratio && T.preset === n;
  const custom = async () => {
    const [a, b] = (await ask('Width:height ratio', '3:2') || '').split(':').map(Number);
    if (a > 0 && b > 0) { T.custom = a/b; T.flip = false; setRatio('custom'); } else panel();
  };
  const inMore = T.ratio && (T.preset === 'custom' || MORE.some(m => m[0] === T.preset));
  const more = el('select', { ariaLabel: 'More ratios', onchange: () => more.value === 'custom' ? custom() : more.value && setRatio(more.value) },
    ...[['', 'More'], ...MORE.map(([n]) => [n, flipName(n)]), ['custom', 'Custom…']].map(([v, t]) => el('option', { value: v, textContent: t, selected: !!inMore && v === T.preset })));
  return [sec('Ratio', tiles(tile(box(34, 24, true), 'Free', () => setRatio(''), !T.ratio), tile(box(30, 22), 'Original', () => setRatio('orig'), on('orig')),
      ...RATIOS.map(([n, , w, h]) => tile(T.flip ? box(h, w) : box(w, h), flipName(n), () => setRatio(n), on(n))),
      tile(ico('M4 8h14l-4-4M20 16H6l4 4'), 'Swap', swapRatio)), more),
    sec('Rotate', mini(c, 'angle', 'Straighten (°)', -45, 45), tiles(tile(ART.left, 'Rotate left', () => turnBy(3)), tile(ART.rotate, 'Rotate right', () => turnBy(1)), tile(ART.half, 'Rotate 180°', () => turnBy(2)),
      tile(ART.flipH, 'Flip horizontal', () => flip('h'), isFlipped(c, 'h')), tile(ART.flipV, 'Flip vertical', () => flip('v'), isFlipped(c, 'v')), tile(ART.undo, 'Reset', () => { cur.edit.crop = null; T.ratio = 0; changed(); panel(); }))),
    sec('Grid', tiles(...GUIDES.map(([g, n]) => tile(guideArt(g), n, () => setGuide(g), T.guide === g))),
      ...(TURNS[T.guide] ? [row(btn('Rotate guide', turnGuide))] : []))];
};
const guideArt = g => art('<rect x="2" y="2" width="36" height="26"/>' + guidePaths(g, 36, 26).map(l => `<path d="M${l.map(([x, y]) => `${(x+2).toFixed(1)} ${(y+2).toFixed(1)}`).join('L')}"/>`).join(''));
function setGuide(g) { T.guide = g; T.gturn = 0; panel(); render(); }
function turnGuide() { T.gturn = (T.gturn + 1) % (TURNS[T.guide] || 1); overlay(); }
addEventListener('keydown', e => { // O: ganti grid, Shift+O: putar arahnya
  if (tab !== 'Crop' || !cur || e.key.toLowerCase() !== 'o' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]') || e.target.matches('input:not([type=range])')) return;
  e.preventDefault();
  if (e.shiftKey) turnGuide(); else setGuide(GUIDES[(GUIDES.findIndex(x => x[0] === T.guide) + 1) % GUIDES.length][0]);
});
TABS.Heal = () => [sec('Heal', tiles(tile(ART.heal, 'Heal', () => { T.heal = true; panel(); }, T.heal), tile(ART.clone, 'Clone', () => { T.heal = false; panel(); }, !T.heal)),
  tiles(tile(ART.target, 'Source', () => { T.picking = true; panel(); }, T.picking), tile(ART.undo, 'Undo', () => { cur.edit.heals.pop(); changed(); }), tile(ART.trash, 'All', () => { cur.edit.heals = []; changed(); })),
  mini(T, 'size', 'Brush size', 1, 30, () => {}), note(T.source ? 'Brush over the area to fix.' : 'Tap Source, then tap a clean area of the photo.'))];

/* ---------- Grain ---------- */
DEF.gsize = 25; DEF.grough = 50;
const dots = list => art(list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join(''));
TABS.Effects = () => {
  const a = cur.edit.adj; a.gsize ??= DEF.gsize; a.grough ??= DEF.grough;
  const range = el('input', { type: 'range', min: 0, max: 400, step: .1, value: a.grain || 0, ariaLabel: 'Grain amount' });
  const num = el('input', { type: 'number', min: 0, max: 400, step: .1, value: a.grain || 0, ariaLabel: 'Grain amount (%)' });
  const set = (v, from) => { a.grain = Math.round(Math.min(400, Math.max(0, +v || 0))*10)/10; if (from !== range) range.value = a.grain; if (from !== num) num.value = a.grain; changed(); };
  range.oninput = () => set(range.value, range); num.oninput = () => set(num.value, num);
  const mono = el('input', { type: 'checkbox', checked: !a.gcolor, onchange: () => { a.gcolor = mono.checked ? 0 : 100; changed(); } });
  const dist = (n, v, pts) => tile(dots(pts), n, () => { a.gunif = v; changed(); panel(); }, !!a.gunif === !!v);
  const choice = (key, list) => tiles(...list.map(([v, n]) => btn(n, () => { a[key] = v; changed(); panel(); }, (a[key] || 0) === v)));
  return [sec('Presence', ...many([['texture','Texture'],['clarity','Clarity'],['dehaze','Dehaze']])),
    sec('Mirror', choice('mirror', [[0,'Off'],[1,'Left → right'],[2,'Right → left'],[3,'Top → bottom'],[4,'Bottom → top']])),
    sec('Kaleidoscope', choice('kal', [[0,'Off'],[4,'4'],[6,'6'],[8,'8'],[12,'12']])),
    sec('Grain', el('div', { className: 'sl' }, el('span', { textContent: 'Amount (%)' }), num, range), slider('gsize', 'Size', 0, 100), slider('grough', 'Roughness', 0, 100),
      el('p', { className: 'note', textContent: 'Distribution' }),
      tiles(dist('Gaussian', 0, [[20,15,3],[15,12,2],[25,17,2],[18,20,1.5],[24,9,1.5],[9,18,1],[31,13,1]]), dist('Uniform', 100, [[7,8,2],[20,8,2],[33,8,2],[7,22,2],[20,22,2],[33,22,2]])),
      el('label', { className: 'check' }, mono, ' Monochromatic'))];
};
