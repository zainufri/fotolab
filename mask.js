// Masking ala Lightroom (pin + titik tarik) dan panel visual untuk Mask, Crop, Heal
T.shape = -1;
const art = (body, vb = '0 0 40 30') => `<svg class="art" viewBox="${vb}" aria-hidden="true">${body}</svg>`;
const ico = d => art(`<path d="${d}"/>`, '0 0 24 24');
const ART = {
  wand: art('<path d="M10 25L26 9M28 3v4M33 8h4M31 5l3-3M31 11l3 3"/>'),
  lasso: art('<path d="M20 4c9 0 15 4 15 9s-7 10-16 10S5 19 5 13 11 4 20 4M11 21c-3 2-2 6 2 6"/>'),
  brush: art('<path d="M5 24C10 10 18 26 24 16"/><path d="M24 16L34 4"/>'),
  linear: art('<path d="M3 7h34"/><path d="M3 15h34" stroke-dasharray="4 3"/><path d="M3 23h34" opacity=".35"/>'),
  radial: art('<ellipse cx="20" cy="15" rx="16" ry="12"/><ellipse cx="20" cy="15" rx="8" ry="6" stroke-dasharray="3 3"/><circle cx="20" cy="15" r="1"/>'),
  add: ico('M12 5v14M5 12h14'), sub: ico('M5 12h14'), eye: ico('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6'),
  undo: ico('M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6'), trash: ico('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'),
  picker: ico('M12 6l6 6M16 8l2.6-2.6a2.1 2.1 0 0 0-3-3L13 5M14.5 8.5L6 17l-1 3 3-1 8.5-8.5'),
  flipH: ico('M12 3v18M9 7L3 17h6zM15 7l6 10h-6z'), flipV: ico('M3 12h18M7 9l10-6v6zM7 15l10 6v-6z'),
  left: ico('M9 11h11v10H9zM16 4h-4a7 7 0 0 0-7 7v2M2 10l3 3 3-3'),
  half: art('<path d="M5 11a7 7 0 0 1 14 0M16 8l3 3 3-3"/><text x="12" y="21" text-anchor="middle" style="fill:currentColor;stroke:none;font:600 8px system-ui,sans-serif">180°</text>', '0 0 24 24'),
  rotate: ico('M4 11h11v10H4zM8 4h4a7 7 0 0 1 7 7v2M16 10l3 3 3-3'), heal: ico('M4 15L15 4l5 5L9 20zM10 10l4 4'),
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
const STATIC = ['brush', 'smart', 'wand']; // butuh piksel diam: foto saja
const newMask = () => { const list = cur.edit.masks; list.push({ adj: {}, comps: [], range: { type: 0, lo: 0, hi: 100, tol: 25, col: [.5,.5,.5] } }); T.mask = list.length-1; T.shape = -1; return list[T.mask]; };
// alat yang sedang dipilih
const toolName = () => T.tool === 'brush' && T.lasso ? 'lasso' : T.tool;
function setTool(t) { T.werase = false; T.tool = t === 'lasso' ? 'brush' : t; T.lasso = t === 'lasso'; T.shape = -1; T.cursor = null; }
// memilih shape: alat dan nilai slidernya ikut, sehingga satu set slider cukup
function pickShape(i) {
  T.shape = i; const k = shapes()[i]; if (!k) return panel();
  T.werase = !!k.erase;
  if (k.erase) { T.tool = 'wand'; T.lasso = false; T.size = Math.round(k.r*100); T.op = k.op; return panel(); }
  if (k.type === 'smart' || k.type === 'brush') {
    const lasso = k.type === 'brush' && !k.r;
    T.tool = 'brush'; T.lasso = lasso;
    if (!lasso) { T.edges = k.type === 'smart'; T.size = Math.round(k.r*100); T.soft = k.type === 'smart' ? Math.round(k.feather*100) : k.soft ?? 50; }
    if (k.type === 'smart') { T.pTol = k.tol; T.pAuto = k.auto; }
    T.alpha = k.alpha ?? 100;
  } else { T.tool = k.type; T.lasso = false; if (k.type === 'wand') T.wTol = k.sens; T.alpha = k.alpha ?? 100; }
  T.op = k.op; panel();
}
// slider alat: berlaku untuk goresan berikutnya, dan untuk shape terpilih bila jenisnya sama
function opt(key, label, min, max, apply, types) {
  return mini(T, key, label, min, max, () => {
    const k = shapes()[T.shape];
    if (k && types.includes(k.type)) { apply(k); changed(); }
    overlay();
  });
}
const switch_ = (label, on, fn) => el('label', { className: 'switch' }, el('span', { textContent: label }), el('input', { type: 'checkbox', checked: on, onchange: e => fn(e.target.checked) }));
const more = (title, ...kids) => el('details', { className: 'sub' }, el('summary', { textContent: title }), ...kids);

function toolOptions() {
  const video = isVideo(), t = toolName();
  if (t === 'brush') {
    const edges = T.edges && !video;
    return [opt('size', 'Size', 1, 30, k => k.r = T.size/100, ['brush', 'smart']),
      switch_('Stop at edges', T.edges, v => { T.edges = v; T.shape = -1; panel(); }),
      more('More brush options',
        opt('soft', 'Softness', 0, 100, k => k.type === 'smart' ? k.feather = T.soft/100 : k.soft = T.soft, ['brush', 'smart']),
        opt('alpha', 'Opacity', 1, 100, k => k.alpha = T.alpha, ['brush', 'smart']),
        ...(edges ? [opt('pTol', 'Edge tolerance', 1, 100, k => { [k.sl, k.sc] = brushSigma(T.pTol); k.tol = T.pTol; }, ['smart']),
          switch_('Sample color while dragging', T.pAuto, v => { T.pAuto = v; const k = shapes()[T.shape]; if (k?.type === 'smart') { k.auto = v; changed(); } })] : []))];
  }
  if (t === 'wand') return [
    el('div', { className: 'how' }, ...[['Select', false], ['Erase', true]].map(([n, v]) => btn(n, () => { T.werase = v; T.shape = -1; panel(); }, !!T.werase === v))),
    T.werase ? opt('size', 'Eraser size', 1, 30, k => k.r = T.size/100, ['brush']) :
    opt('wTol', 'Tolerance', 1, 100, k => { k.tol = wandT(T.wTol); k.feather = Math.max(.01, k.tol*.25); k.sens = T.wTol; }, ['wand']),
    note(T.werase ? 'Drag over the parts you don’t want selected.' : 'Tap more areas to add them to the same selection.')];
  if (t === 'lasso') return [opt('alpha', 'Opacity', 1, 100, k => k.alpha = T.alpha, ['brush'])];
  return [];
}

const shapePanel = () => {
  const video = isVideo(), list = numbered(cur.edit.masks), m = list[T.mask];
  if (video && (T.tool === 'brush' || T.tool === 'wand')) { T.tool = 'radial'; T.lasso = false; }
  const add = () => { newMask(); changed(); panel(); };
  const masks = sec('Masks', sortable(tiles(...list.map((x, i) => tile(ART.radial, 'Mask ' + x.n, () => { T.mask = i; T.shape = -1; panel(); }, i === T.mask)), ...(list.length < 4 ? [tile(ART.add, 'New', add)] : [])),
    list, () => { T.mask = Math.max(0, list.indexOf(m)); changed(); panel(); }));
  if (m && !m.comps[T.shape]) T.shape = -1;
  if (m) numbered(m.comps);
  const k = m?.comps[T.shape], redraw = () => { changed(); panel(); };
  const tools = [['brush', 'Brush'], ['wand', 'Wand'], ['lasso', 'Lasso'], ['linear', 'Linear'], ['radial', 'Radial']].filter(([t]) => !video || t === 'linear' || t === 'radial');
  const mode = op => () => { T.op = op; if (k) k.op = op; k ? redraw() : panel(); };
  const op = k && !k.erase ? k.op : T.op, t = toolName();
  const select = sec('Select area',
    el('div', { className: 'tools pick' }, ...tools.map(([id, n]) => { const b = btn('', () => { setTool(id); panel(); }, id === t); b.innerHTML = ART[id] + `<span>${n}</span>`; return b; })),
    el('div', { className: 'how' }, btn('Add', mode(1), op > 0), btn('Subtract', mode(-1), op < 0)),
    ...toolOptions());
  if (!m) return [masks, select];
  return [masks, select,
    ...(m.comps.length ? [sec('Shapes', sortable(tiles(...m.comps.map((c, i) => tile(ART[c.type === 'smart' ? 'brush' : c.type], (c.op < 0 ? '− ' : '+ ') + c.n, () => pickShape(i), i === T.shape))),
        m.comps, () => { T.shape = m.comps.indexOf(k); redraw(); }),
      ...(k?.type === 'radial' ? [mini({ get f() { return k.f ?? 50; }, set f(v) { k.f = v; } }, 'f', 'Feather', 0, 100),
        mini({ get q() { return Math.round((k.sq ?? 1)*100); }, set q(v) { k.sq = v/100; } }, 'q', 'Oval', 10, 300)] : []))] : []),
    el('div', { className: 'acts bar' }, btn('Show', () => { T.show = !T.show; panel(); }, T.show),
      btn('Invert', () => { m.inv = !m.inv; redraw(); }, !!m.inv),
      btn('Undo', () => { const last = m.comps.at(-1); if (last?.type === 'wand' && last.pts.length > 1) last.pts.pop(); else m.comps.pop(); T.shape = -1; redraw(); }),
      Object.assign(btn('− Shape', () => { m.comps.splice(T.shape, 1); T.shape = -1; redraw(); }), { title: 'Delete the selected shape', disabled: !k }),
      btn('Clear', () => { m.comps.length = 0; m.inv = false; T.shape = -1; redraw(); }),
      Object.assign(btn('✕ Mask', () => { list.splice(T.mask, 1); T.mask = 0; T.shape = -1; redraw(); }), { title: 'Delete this mask' })),
    sec('Adjust', ...['exposure','contrast','highlights','shadows','temp','tint','saturation','clarity'].map(a => Object.assign(mini(m.adj, a, a[0].toUpperCase()+a.slice(1), -100, 100), { inert: !!cur.edit.adj.bw && /^(temp|tint|saturation)$/.test(a) }))),
    sec('Limit by', tiles(...['None','Luminance','Color'].map((n, i) => btn(n, () => { m.range.type = i; redraw(); }, m.range.type === i))),
      ...(m.range.type === 1 ? [mini(m.range, 'lo', 'Min', 0, 100), mini(m.range, 'hi', 'Max', 0, 100)] : []),
      ...(m.range.type === 2 ? [tiles(tile(ART.picker, 'Pick color', () => { T.colorPick = true; panel(); }, T.colorPick)), mini(m.range, 'tol', 'Tolerance', 1, 100)] : []))];
};
TABS.Mask = shapePanel;
TABS.Point = () => upPanel();

/* ---------- Pin & titik tarik di atas foto ---------- */
function toScr(s, map = toSrc) { // kebalikan toSrc (Newton)
  let [x, y] = s;
  for (let i = 0; i < 8; i++) {
    const h = 1e-3, f = map([x, y]), a = map([x+h, y]), b = map([x, y+h]);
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
  if (cur && tab === 'Point') return pointOverlay();
  if (!cur || tab !== 'Mask') return;
  brushCursor();
  const W = ov.width, H = ov.height, BW = engine.base.width, BH = engine.base.height;
  const line = (pts, dash) => vline(pts.map(p => toScr(p)), dash); // titik dalam koordinat sumber
  const dot = (p, r, fill, text) => vdot(toScr(p), r, fill, text);
  const c = drag?.paint && !drag.c.r ? drag.c : shapes()[T.shape]; // lasso tampil sejak masih ditarik
  if (c?.type === 'linear') {
    const [a, b] = c.pts.map(p => [p[0]*BW, p[1]*BH]), d = [b[0]-a[0], b[1]-a[1]], len = Math.hypot(...d) || 1, n = [-d[1]/len, d[0]/len], L = BW + BH;
    [0, .5, 1].forEach(t => line(Array.from({ length: 21 }, (_, i) => { const u = (i/10 - 1)*L*.6; return [(a[0]+d[0]*t+n[0]*u)/BW, (a[1]+d[1]*t+n[1]*u)/BH]; }), t === .5 ? [6, 5] : []));
    c.pts.forEach(p => dot(p, 8, '#fff'));
  } else if (c?.type === 'radial') {
    const ring = r => Array.from({ length: 49 }, (_, i) => ovalPt(c, i/48*2*Math.PI, r));
    line(ring(1)); line(ring(1 - (c.f ?? 50)/100), [6, 5]); dot(c.pts[1], 8, '#fff'); dot(ovalPt(c, Math.PI/2), 8, '#fff');
  } else if (c?.type === 'brush' || c?.type === 'smart') { // lasso (tanpa radius) selalu ditutup lurus ke titik pertama
    line(c.type === 'brush' && !c.r ? [...c.pts, c.pts[0]] : c.pts.length > 1 ? c.pts : [c.pts[0], c.pts[0]], [4, 4]);
  }
  numbered(shapes()).forEach((k, i) => !k.erase && (i === T.shape || (k.type !== 'smart' && k.type !== 'wand')) && dot(pinOf(k), 11, i === T.shape ? '#fff' : '#000c', String(k.n)));
};

let drag = null;
const baseDown = ov.onpointerdown, baseMove = ov.onpointermove, baseUp = ov.onpointerup;
ov.onpointerdown = e => {
  if (tab === 'Point') return pointDown(e);
  if (tab !== 'Mask' || T.colorPick) return baseDown(e);
  if (e.button || !e.isPrimary) return;
  const v = at(e), s = toSrc(v), box = ov.getBoundingClientRect();
  const near = p => { const q = toScr(p); return Math.hypot((q[0]-v[0])*box.width, (q[1]-v[1])*box.height) < 20; };
  ov.setPointerCapture(e.pointerId);
  let m = cur.edit.masks[T.mask];
  const c = m?.comps[T.shape], h = c && (c.type === 'linear' || c.type === 'radial') ? c.pts.findIndex((p, i) => (c.type === 'linear' || i === 1) && near(p)) : -1;
  if (h >= 0) { drag = { c, h }; return; }
  if (c?.type === 'radial' && near(ovalPt(c, Math.PI/2))) { drag = { c, side: true }; return; }
  // shape hasil seleksi warna tidak bisa diseret lewat pin, supaya bisa dicat di atasnya
  const erasing = T.tool === 'wand' && T.werase;
  const i = m && !erasing ? m.comps.findLastIndex(k => !k.erase && k.type !== 'smart' && k.type !== 'wand' && near(pinOf(k))) : -1;
  if (i >= 0) { drag = { from: s, c: m.comps[i], orig: structuredClone(m.comps[i].pts) }; return pickShape(i); }
  if (erasing) { // penghapus hasil wand: goresan kuas pengurang
    if (!m) return;
    const k = { type: 'brush', erase: true, op: -1, r: T.size/100, alpha: 100, soft: 30, pts: [s] };
    m.comps.push(k); drag = { c: k, paint: true }; T.shape = -1; return changed();
  }
  if (T.tool === 'wand') { drag = { tap: v }; return; } // dijalankan saat dilepas, supaya cubit tidak memilih
  if (T.tool === 'brush') {
    m ||= newMask();
    const smart = T.edges && !T.lasso && !isVideo(), [sl, sc] = brushSigma(T.pTol);
    const k = smart ? { type: 'smart', op: T.op, r: T.size/100, alpha: T.alpha, feather: T.soft/100, flow: 1, sl, sc, tol: T.pTol, auto: T.pAuto, pts: [s] }
      : { type: 'brush', op: T.op, r: T.lasso ? 0 : T.size/100, alpha: T.alpha, soft: T.soft, pts: [s] };
    m.comps.push(k); drag = { c: k, paint: true }; T.shape = -1; return changed();
  }
  drag = { from: s, at: v, make: true };
};
ov.onpointermove = e => {
  if (tab === 'Point') return pointMove(e);
  if (tab !== 'Mask') return baseMove(e);
  const v = at(e);
  if (((T.tool === 'brush' && !T.lasso) || (T.tool === 'wand' && T.werase)) && !T.colorPick) { T.cursor = v; if (!drag) return overlay(); }
  if (!drag) return;
  if (drag.tap) { if (Math.hypot(v[0]-drag.tap[0], v[1]-drag.tap[1]) > .02) drag = null; return; }
  const s = toSrc(v);
  if (drag.make) {
    if (Math.hypot(v[0]-drag.at[0], v[1]-drag.at[1]) < .02) return;
    const m = cur.edit.masks[T.mask] || newMask();
    drag = { c: { type: T.tool, op: T.op, r: T.size/100, pts: [drag.from, s] }, h: 1 }; m.comps.push(drag.c); T.shape = m.comps.length-1;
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
  if (tab === 'Point') return pointUp(e);
  if (tab !== 'Mask') return baseUp(e);
  if (drag?.tap && e.type === 'pointerup') {
    const [x, y] = toSrc(drag.tap), tol = wandT(T.wTol);
    if (x >= 0 && y >= 0 && x <= 1 && y <= 1) {
      const m = cur.edit.masks[T.mask] || newMask();
      const last = m.comps.at(-1); // ketukan berikutnya melanjutkan seleksi yang sama
      if (last?.type === 'wand' && last.op === T.op) last.pts.push([x, y]);
      else m.comps.push({ type: 'wand', op: T.op, alpha: 100, tol, feather: Math.max(.01, tol*.25), sens: T.wTol, pts: [[x, y]] });
      T.shape = m.comps.length-1; changed(); panel();
    }
  }
  if (drag?.paint) T.shape = drag.c.erase ? -1 : shapes().indexOf(drag.c);
  if (drag?.paint && !drag.c.erase && !drag.c.r && drag.c.pts.length < 3) { shapes().pop(); T.shape = -1; } // ketukan saja, bukan lasso
  if (drag?.c) { changed(); panel(); }
  drag = null;
};
/* ====================================================================
   Seleksi non-AI: kuas yang berhenti di tepi warna dan Magic Wand (foto
   saja), serta U Point / Selective Control Points (foto & video).
   Kuas & wand disimpan sebagai shape di dalam mask (titik + pengaturan),
   lalu dirasterkan PickRaster. Jadi history/undo tetap ringan.
   ==================================================================== */
const PICK_MAX = 1280; // sisi panjang kanvas kerja
const SRGB_LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i/255; return c <= .04045 ? c/12.92 : ((c + .055)/1.055)**2.4; });
function oklab(r, g, b) { // r,g,b 0..255 (sRGB)
  r = SRGB_LIN[r|0]; g = SRGB_LIN[g|0]; b = SRGB_LIN[b|0];
  const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b), m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b), s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
  return [.2104542553*l + .7936177850*m - .0040720468*s, 1.9779984951*l - 2.4285922050*m + .4505937099*s, .0259040371*l + .7827717662*m - .8086757660*s];
}
const smooth = (a, b, x) => { if (a === b) return x < a ? 0 : 1; const t = Math.min(1, Math.max(0, (x - a)/(b - a))); return t*t*(3 - 2*t); };
const union = (a, b) => { if (!a) return b; if (!b) return a; const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0]+a[2], b[0]+b[2]) - x, Math.max(a[1]+a[3], b[1]+b[3]) - y]; };
// slider 1..100 -> toleransi
const brushSigma = t => [.04 + .26*(t - 1)/99, .02 + .16*(t - 1)/99];
const wandT = t => .02 + .33*(t - 1)/99;

class PickRaster {
  constructor(img) {
    const k = Math.min(1, PICK_MAX / Math.max(img.width, img.height));
    const W = this.W = Math.max(1, Math.round(img.width*k)), H = this.H = Math.max(1, Math.round(img.height*k)), n = W*H;
    const c = el('canvas', { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data; c.width = 0;
    const lab = this.lab = new Float32Array(n*3);
    for (let i = 0; i < n; i++) lab.set(oklab(d[i*4], d[i*4+1], d[i*4+2]), i*3);
    this.cache = new WeakMap(); this.live = null;
  }
  // kanvas alpha (W×H) untuk satu shape; goresan yang memanjang hanya diproses bagian barunya
  canvasFor(k) {
    const head = JSON.stringify({ ...k, pts: undefined, op: 0, alpha: 0, n: 0 });
    let e = this.cache.get(k);
    const prefix = e && e.head === head && JSON.stringify(k.pts.slice(0, e.n)) === e.pts;
    if (prefix && k.pts.length === e.n) return e.canvas;
    if (!(prefix && e.buf && k.pts.length > e.n)) {
      const canvas = el('canvas', { width: this.W, height: this.H });
      e = { head, canvas, g: canvas.getContext('2d'), n: 0 };
      this.cache.set(k, e);
      if (k.type === 'smart') { // cadangan untuk melanjutkan hanya disimpan untuk satu goresan
        if (this.live) this.live.buf = this.live.img = null;
        this.live = e; e.buf = new Float32Array(this.W*this.H); e.img = e.g.createImageData(this.W, this.H); e.stroke = { n: 0, c0: null, last: null };
      }
    }
    if (k.type === 'wand') this.wand(k, e.g);
    else {
      const r = this.extend(k, e);
      if (r) {
        const [x, y, w, h] = r;
        for (let j = y; j < y+h; j++) for (let i = x; i < x+w; i++) { const p = j*this.W + i; e.img.data[p*4+3] = e.buf[p]*255 + .5; }
        e.g.putImageData(e.img, 0, 0, x, y, w, h);
      }
    }
    e.n = k.pts.length; e.pts = JSON.stringify(k.pts);
    return e.canvas;
  }
  sample(x, y) { // rata-rata 3×3 di OKLab
    const { W, H, lab } = this, cx = Math.min(W-1, Math.max(0, Math.round(x))), cy = Math.min(H-1, Math.max(0, Math.round(y))), s = [0, 0, 0];
    let n = 0;
    for (let j = Math.max(0, cy-1); j <= Math.min(H-1, cy+1); j++) for (let i = Math.max(0, cx-1); i <= Math.min(W-1, cx+1); i++, n++)
      for (let k = 0; k < 3; k++) s[k] += lab[(j*W+i)*3+k];
    return s.map(v => v/n);
  }
  extend(o, e) { // proses titik goresan yang belum diolah
    const { W, H } = this, s = e.stroke, R = Math.max(1, o.r * Math.max(W, H)), step = Math.max(1, R*.2);
    let dirty = null;
    const dab = (x, y) => {
      if (!s.c0) s.c0 = this.sample(x - .5, y - .5);
      else if (o.auto) { const c = this.sample(x - .5, y - .5); s.c0 = s.c0.map((v, i) => v + (c[i] - v)*.15); }
      dirty = union(dirty, this.dab(o, e.buf, x, y, R, s.c0));
    };
    for (; s.n < o.pts.length; s.n++) {
      const p = [o.pts[s.n][0]*W, o.pts[s.n][1]*H];
      if (!s.last) { dab(...p); s.last = p; continue; }
      const a = s.last, d = Math.hypot(p[0]-a[0], p[1]-a[1]), n = Math.floor(d/step);
      for (let k = 1; k <= n; k++) dab(a[0] + (p[0]-a[0])*k*step/d, a[1] + (p[1]-a[1])*k*step/d);
      if (n) s.last = [a[0] + (p[0]-a[0])*n*step/d, a[1] + (p[1]-a[1])*n*step/d];
    }
    return dirty;
  }
  // bobot bilateral satu cap kuas. Dalam satu goresan diambil nilai maksimum, jadi tepi tidak menumpuk
  dab(o, buf, x0, y0, R, c0) {
    const { W, H, lab } = this;
    const x1 = Math.max(0, Math.floor(x0 - R)), y1 = Math.max(0, Math.floor(y0 - R)), x2 = Math.min(W, Math.ceil(x0 + R)), y2 = Math.min(H, Math.ceil(y0 + R));
    if (x2 <= x1 || y2 <= y1) return null;
    const inner = R*(1 - o.feather), kl = 1/(2*o.sl*o.sl), kc = 1/(2*o.sc*o.sc);
    for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) {
      const d = Math.hypot(x + .5 - x0, y + .5 - y0); if (d >= R) continue;
      const i = y*W + x, ws = (d <= inner ? 1 : smooth(R, inner, d)) * o.flow;
      if (ws <= buf[i]) continue;
      const j = i*3, dl = lab[j] - c0[0], da = lab[j+1] - c0[1], db = lab[j+2] - c0[2];
      const w = ws * Math.exp(-dl*dl*kl - (da*da + db*db)*kc);
      if (w > buf[i]) buf[i] = w;
    }
    return [x1, y1, x2 - x1, y2 - y1];
  }
  wand(o, g) { // BFS 4 arah dari titik klik
    const { W, H, lab } = this, n = W*H;
    const q = this.queue ||= new Int32Array(n), seen = this.seen ||= new Uint8Array(n), val = this.val ||= new Float32Array(n);
    val.fill(0);
    let x1 = W, x2 = 0, y1 = H, y2 = 0;
    for (const [px, py] of o.pts) { // tiap titik ketuk punya warna acuan sendiri
    const sx = Math.min(W-1, Math.max(0, Math.floor(px*W))), sy = Math.min(H-1, Math.max(0, Math.floor(py*H)));
    const c0 = this.sample(sx, sy), T0 = o.tol, T1 = T0 + o.feather;
    seen.fill(0);
    let head = 0, tail = 0;
    const start = sy*W + sx; q[tail++] = start; seen[start] = 1; val[start] = 1;
    x1 = Math.min(x1, sx); x2 = Math.max(x2, sx); y1 = Math.min(y1, sy); y2 = Math.max(y2, sy);
    const visit = i => {
      if (seen[i]) return; seen[i] = 1;
      const j = i*3, dl = lab[j] - c0[0], da = lab[j+1] - c0[1], db = lab[j+2] - c0[2];
      const e = Math.sqrt(dl*dl + 1.44*(da*da + db*db)); // wc = 1.2
      if (e <= T0) { val[i] = 1; q[tail++] = i; }
      else if (e < T1) val[i] = Math.max(val[i], 1 - smooth(T0, T1, e)); // tepi lembut, tidak merambat lagi
      else return;
      const x = i % W, y = (i/W)|0;
      x1 = Math.min(x1, x); x2 = Math.max(x2, x);
      y1 = Math.min(y1, y); y2 = Math.max(y2, y);
    };
    while (head < tail) {
      const i = q[head++], x = i % W;
      if (x > 0) visit(i-1);
      if (x < W-1) visit(i+1);
      if (i >= W) visit(i-W);
      if (i < n-W) visit(i+W);
    }
    }
    // box blur 3×3 pada kotak hasil, lalu gabungkan
    x1 = Math.max(0, x1-1); y1 = Math.max(0, y1-1); x2 = Math.min(W-1, x2+1); y2 = Math.min(H-1, y2+1);
    const w = x2-x1+1, h = y2-y1+1, tmp = new Float32Array(w*h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = x+x1, row = (y+y1)*W;
      tmp[y*w+x] = (val[row + Math.max(0, gx-1)] + val[row + gx] + val[row + Math.min(W-1, gx+1)]) / 3;
    }
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      img.data[(y*w+x)*4+3] = (tmp[Math.max(0, y-1)*w+x] + tmp[y*w+x] + tmp[Math.min(h-1, y+1)*w+x]) / 3*255 + .5;
    g.clearRect(0, 0, W, H); g.putImageData(img, x1, y1);
  }
}

/* ---------- Keadaan alat ---------- */
Object.assign(T, { edges: true, pTol: 35, wTol: 25, pAuto: false, cursor: null, up: 0, upShow: false });
// nilai uniform overlay merah: 0..3 mask, 10+ titik kontrol
function maskView() {
  if (tab === 'Point') return T.upShow && cur?.edit.upoints?.[T.up] ? 10 + T.up : -1;
  return tab === 'Mask' && T.show ? T.mask : -1;
}
const upoints = () => cur.edit.upoints || [];

/* ---------- Koordinat: titik kontrol menempel pada isi frame ---------- */
function stabMap([x, y]) { // sama dengan blok stabilisasi di shader
  const st = engine.live && engine.stab?.(); if (!st) return [x, y];
  const A = engine.base.width / engine.base.height;
  const al = st.ratio * ((x - .5)*st.dir[0] + (y - .5)*st.dir[1]), other = al < 0 ? st.Prev : st.Next;
  const [tx, ty, ang, ds] = st.Cur.map((v, i) => v + (other[i] - v)*Math.abs(al));
  const z = st.zoom*Math.exp(ds), px = (x - .5)*A/z, py = (y - .5)/z, c = Math.cos(ang), s = Math.sin(ang);
  return [(c*px + s*py)/A + .5 - tx, -s*px + c*py + .5 - ty];
}
const toContent = v => stabMap(toSrc(v));

// warna sumber di bawah titik (5×5 piksel), dalam OKLab
const probe = el('canvas', { width: 5, height: 5 }), probeG = probe.getContext('2d', { willReadFrequently: true });
function sourceColor(u, v) {
  const src = engine.live || (engine.hk && engine.hk !== '[]' ? engine.work : engine.base);
  const W = src.videoWidth || src.width, H = src.videoHeight || src.height;
  probeG.clearRect(0, 0, 5, 5);
  probeG.drawImage(src, Math.min(W-5, Math.max(0, Math.round(u*W) - 2)), Math.min(H-5, Math.max(0, Math.round(v*H) - 2)), 5, 5, 0, 0, 5, 5);
  const d = probeG.getImageData(0, 0, 5, 5).data, c = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) c[k] += d[i+k]/25;
  return oklab(...c.map(Math.round));
}
function placePoint(p, [x, y]) {
  p.x = Math.min(1, Math.max(0, x)); p.y = Math.min(1, Math.max(0, y)); p.col = sourceColor(p.x, p.y);
}
function addPoint(at_) {
  const list = cur.edit.upoints ||= [];
  if (list.length >= 8) return toast('Up to 8 control points');
  const p = { r: .25, sl: .15, sc: .08, b: 0, c: 0, s: 0 };
  placePoint(p, at_); list.push(p); T.up = list.length-1; changed(); panel();
}

/* ---------- Pointer di tab Point ---------- */
let pk = null; // gerakan yang sedang berjalan
const screenDist = (p, q) => { const b = ov.getBoundingClientRect(); return Math.hypot((p[0]-q[0])*b.width, (p[1]-q[1])*b.height); };
function pointDown(e) {
  if (e.button || !e.isPrimary) return;
  const v = at(e); ov.setPointerCapture(e.pointerId);
  const i = upoints().findLastIndex(p => screenDist(toScr([p.x, p.y], toContent), v) < (e.pointerType === 'touch' ? 26 : 16));
  if (i >= 0) { T.up = i; pk = { id: e.pointerId, move: upoints()[i], from: v, was: structuredClone(upoints()[i]), moved: false }; panel(); }
  else pk = { id: e.pointerId, tap: v }; // ditambahkan saat dilepas, supaya cubit tidak menaruh titik
}
function pointMove(e) {
  if (!pk || e.pointerId !== pk.id) return;
  const v = at(e);
  if (pk.move) {
    if (!pk.moved && screenDist(pk.from, v) < 4) return;
    pk.moved = true; placePoint(pk.move, toContent(v)); changed();
  } else if (screenDist(pk.tap, v) > 8) pk = null;
}
function pointUp(e) {
  if (!pk || e.pointerId !== pk.id) return;
  const g = pk; pk = null;
  if (e.type === 'pointercancel') return;
  if (g.tap) return addPoint(toContent(g.tap));
  panel();
}
// jari kedua (cubit zoom): kembalikan titik yang sedang diseret
addEventListener('pointerdown', e => {
  if (e.isPrimary || !pk) return;
  if (pk.move) { Object.assign(pk.move, pk.was); changed(); }
  pk = null;
}, true);
ov.addEventListener('pointerleave', () => { T.cursor = null; if (cur && tab === 'Mask') overlay(); });

/* ---------- Overlay di atas foto ---------- */
function ringPath(pts, dash = []) { vline(pts, dash); }
function brushCursor() {
  if (!T.cursor || !((T.tool === 'brush' && !T.lasso) || (T.tool === 'wand' && T.werase))) return;
  const W = ov.width, H = ov.height, B = engine.base, R = T.size/100 * Math.max(B.width, B.height), s = toSrc(T.cursor);
  const a = toScr(s), b = toScr([s[0] + R/B.width, s[1]]), r = Math.hypot((b[0]-a[0])*W, (b[1]-a[1])*H);
  ringPath(Array.from({ length: 41 }, (_, i) => [T.cursor[0] + Math.cos(i/40*2*Math.PI)*r/W, T.cursor[1] + Math.sin(i/40*2*Math.PI)*r/H]));
}
function pointOverlay() {
  const W = ov.width, H = ov.height, k = W / (ov.offsetWidth || W), A = engine.base.width / engine.base.height;
  upoints().forEach((p, i) => {
    const c = toScr([p.x, p.y], toContent), sel = i === T.up;
    if (sel) ringPath(Array.from({ length: 33 }, (_, j) => toScr([p.x + Math.cos(j/32*2*Math.PI)*p.r/A, p.y + Math.sin(j/32*2*Math.PI)*p.r], toContent)), [6, 5]);
    vdot(c, 11, sel ? '#fff' : '#000c', String(i+1));
  });
}

/* ---------- Panel Point ---------- */
// slider yang menampilkan nilai×100 dari properti pecahan
const pct = (o, k, label, min, max) => mini({ get v() { return Math.round((o[k] || 0)*100); }, set v(x) { o[k] = x/100; } }, 'v', label, min, max);

function upPanel() {
  const list = upoints(); if (T.up >= list.length) T.up = Math.max(0, list.length-1);
  const p = list[T.up];
  return [
    sec('Control points', note(list.length ? 'Tap to add another point. Drag a point to move it.' : 'Tap the photo on the color you want to change.'),
      ...(list.length ? [el('div', { className: 'how points' }, ...list.map((_, i) => btn(String(i+1), () => { T.up = i; panel(); render(); }, i === T.up)),
        ...(list.length < 8 ? [btn('+', () => addPoint(toContent([.5, .5])))] : []))] : [])),
    ...(p ? [sec('Adjust point', pct(p, 'r', 'Area size', 5, 80), pct(p, 'b', 'Brightness', -100, 100), pct(p, 'c', 'Contrast', -100, 100),
        Object.assign(pct(p, 's', 'Saturation', -100, 100), { inert: !!cur.edit.adj.bw }),
        more('Color matching', pct(p, 'sl', 'Luminance tolerance', 2, 50), pct(p, 'sc', 'Color tolerance', 1, 30))),
      el('div', { className: 'acts' }, btn('Show mask', () => { T.upShow = !T.upShow; panel(); render(); }, T.upShow),
        btn('Reset', () => { Object.assign(p, { r: .25, sl: .15, sc: .08, b: 0, c: 0, s: 0 }); changed(); panel(); }),
        btn('Delete point', () => { list.splice(T.up, 1); changed(); panel(); }))] : [])];
}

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
