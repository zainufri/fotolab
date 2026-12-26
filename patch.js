/* ---------- Patch photo: foto kedua di atas foto asli, dibuka lewat mask kuas (khusus foto) ----------
   Hasil Apply = satu entri di edit.heals (mode 'patch'), jadi ikut History, undo, auto-save, dan ekspor.
   Gambar & mask disimpan sekali di store 'blobs'; entri hanya menyimpan kuncinya, supaya history tetap ringan.
   t = { x, y: geser pusat relatif ukuran foto, scale: 1 = menutup pas, rotation: derajat } */
const PT_MAX = 4096, PT_MASK = 2048;
const ptCache = new Map(), ptToned = new Map();
let pt = null; // sesi yang belum di-Apply
T.psize = 30; T.pfeather = 60; opened.add('Patch photo');

const ptKeys = edit => new Set(JSON.stringify(edit).match(/patchm?:[a-z0-9]+/g) || []);
const ptCanvas = (w, h) => el('canvas', { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
async function ptDecode(blob) {
  const bmp = await decode(blob), k = Math.min(1, PT_MAX / Math.max(bmp.width, bmp.height)), c = ptCanvas(bmp.width*k, bmp.height*k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return c;
}
async function ptLoad(edit) { // applyHeals sinkron, jadi gambar harus siap sebelum render
  for (const key of ptKeys(edit)) {
    if (ptCache.has(key)) continue;
    const blob = await DB.get('blobs', key);
    if (!blob) throw new Error('a patch image is missing from storage');
    ptCache.set(key, await ptDecode(blob));
  }
}

function ptToneImage(img, tone) { // geser warna/kecerahan foto kedua
  if (!tone || !tone.some(v => v)) return img;
  let per = ptToned.get(img); if (!per) ptToned.set(img, per = new Map());
  const key = tone.join();
  if (!per.has(key)) {
    const c = ptCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), o = d.data;
    for (let i = 0; i < o.length; i += 4) { o[i] += tone[0]; o[i+1] += tone[1]; o[i+2] += tone[2]; }
    g.putImageData(d, 0, 0); per.clear(); per.set(key, c);
  }
  return per.get(key);
}
// foto kedua yang sudah ditransformasi (dan dipotong mask) pada kanvas seukuran W×H
function ptLayer(W, H, img, t, mask) {
  const c = ptCanvas(W, H), g = c.getContext('2d'), k = Math.max(W/img.width, H/img.height) * t.scale;
  g.imageSmoothingQuality = 'high';
  g.translate(W*(.5 + t.x), H*(.5 + t.y)); g.rotate(t.rotation*Math.PI/180);
  g.drawImage(img, -img.width*k/2, -img.height*k/2, img.width*k, img.height*k);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (mask) { g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0, W, H); }
  return c;
}
function ptDraw(target, img, t, mask, opacity, tone) {
  const layer = ptLayer(target.width, target.height, ptToneImage(img, tone), t, mask), g = target.getContext('2d');
  g.save(); g.globalAlpha = opacity; g.drawImage(layer, 0, 0); g.restore();
  layer.width = 0; // lepas memori (penting di iPad)
}

const ptPrevHeals = applyHeals;
applyHeals = (c, list) => {
  if (!list.some(s => s.mode === 'patch')) return ptPrevHeals(c, list);
  let from = 0;
  const flushRun = to => {
    if (to > from) { healSalt = JSON.stringify(list.slice(0, from)); ptPrevHeals(c, list.slice(from, to)); healSalt = ''; }
  };
  list.forEach((s, i) => {
    if (s.mode !== 'patch') return;
    flushRun(i); from = i + 1;
    const img = ptCache.get(s.img), mask = ptCache.get(s.mask);
    if (img && mask) ptDraw(c, img, s.t, mask, s.opacity, s.tone);
  });
  flushRun(list.length);
};

/* ---------- Preview sesi: hasil heal lama dihitung sekali, lalu lapisan patch ditumpuk tiap frame ---------- */
const ptLive = () => !!pt && pt.p === cur && !cur.video;
const ptOn = () => ptLive() && tab === 'Heal';
function ptUnder() {
  const B = engine.base, key = JSON.stringify(cur.edit.heals);
  if (!pt.under || pt.underKey !== key || pt.underBase !== B) {
    const c = pt.under ||= el('canvas'); c.width = B.width; c.height = B.height; c.getContext('2d').drawImage(B, 0, 0);
    applyHeals(c, cur.edit.heals); pt.underKey = key; pt.underBase = B;
  }
  return pt.under;
}
const ptPrepare = Engine.prototype.prepare;
Engine.prototype.prepare = function (edit) {
  if (this === engine && ptLive() && edit.heals === cur.edit.heals) {
    const under = ptUnder(), c = this.work ||= el('canvas');
    c.width = under.width; c.height = under.height; c.getContext('2d').drawImage(under, 0, 0);
    if (ptOn() && pt.mode === 'transform') ptDraw(c, pt.img, pt.t, null, .5, pt.tone); // 50% untuk menyelaraskan
    else ptDraw(c, pt.img, pt.t, pt.mask, pt.opacity, pt.tone);
    this.upload(0, this.gl.RGBA, this.gl.UNSIGNED_BYTE, c);
    this.hk = JSON.stringify(edit.heals); this.patched = true;
  } else if (this.patched) { this.hk = null; this.patched = false; }
  return ptPrepare.call(this, edit);
};

/* ---------- Sesi ---------- */
function ptEnd() {
  if (!pt) return;
  if (pt.under) pt.under.width = 0;
  ptToned.delete(pt.img); pt = null; engine.hk = null;
}
async function ptStart(file) {
  const p = cur;
  try {
    toast('Loading photo…');
    const img = await ptDecode(file);
    if (cur !== p) return;
    ptEnd();
    const B = engine.base, k = Math.min(1, PT_MASK / Math.max(B.width, B.height));
    pt = { p, file, img, mask: ptCanvas(B.width*k, B.height*k), start: 0, mode: 'transform', opacity: 1, tone: null, t: { x: 0, y: 0, scale: 1, rotation: 0 }, undo: [] };
    panel(); toast('Line up the two photos, then choose Reveal');
  } catch (e) { toast('Couldn’t open that photo: ' + e.message); }
}
function ptRemember() { // untuk Undo stroke di dalam sesi
  const c = ptCanvas(pt.mask.width, pt.mask.height); c.getContext('2d').drawImage(pt.mask, 0, 0);
  pt.undo.push(c); if (pt.undo.length > 5) pt.undo.shift().width = 0;
}
function ptFill(v) { // 0 = kosong, 1 = penuh
  const g = pt.mask.getContext('2d'), m = pt.mask;
  g.clearRect(0, 0, m.width, m.height);
  if (v) { g.fillStyle = '#fff'; g.fillRect(0, 0, m.width, m.height); }
}
function ptInvert() {
  const g = pt.mask.getContext('2d');
  g.save(); g.globalCompositeOperation = 'source-out'; g.fillStyle = '#fff'; g.fillRect(0, 0, pt.mask.width, pt.mask.height); g.restore();
}
function ptUndoStroke() {
  const c = pt.undo.pop(); if (!c) return;
  ptFill(0); pt.mask.getContext('2d').drawImage(c, 0, 0); render();
}

// Samakan rona: median selisih di sepanjang sambungan mask; bila belum ada sambungan, di tepi foto kedua
function ptMatchTone() {
  const under = ptUnder(), k = 320 / Math.max(under.width, under.height), w = Math.round(under.width*k), h = Math.round(under.height*k);
  const a = ptCanvas(w, h); a.getContext('2d').drawImage(under, 0, 0, w, h);
  const read = c => c.getContext('2d').getImageData(0, 0, w, h).data;
  const base = read(a), over = read(ptLayer(w, h, pt.img, pt.t, null));
  const m = ptCanvas(w, h); m.getContext('2d').drawImage(pt.mask, 0, 0, w, h);
  const mask = read(m), R = 6, DIR = [[R,0],[-R,0],[0,R],[0,-R]];
  const collect = test => {
    const diff = [[], [], []];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y*w + x)*4;
      if (over[i+3] < 250 || !base[i+3] || !DIR.some(([dx, dy]) => test(x, y, x+dx, y+dy))) continue;
      for (let c = 0; c < 3; c++) diff[c].push(base[i+c] - over[i+c]);
    }
    return diff;
  };
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const lit = (x, y) => mask[(y*w + x)*4+3] > 127;
  let diff = collect((x, y, xx, yy) => inside(xx, yy) && lit(x, y) !== lit(xx, yy));
  if (diff[0].length < 80) diff = collect((x, y, xx, yy) => !inside(xx, yy) || over[(yy*w + xx)*4+3] < 250);
  if (!diff[0].length) return toast('The photos don’t overlap');
  // median: objek yang berbeda di kedua foto (mis. orang yang dihapus) tidak ikut menarik rona
  pt.tone = diff.map(v => { v.sort((p, q) => p - q); return Math.max(-60, Math.min(60, v[v.length >> 1])); });
  render(); panel(); toast('Tone matched');
}

const ptBlob = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('not enough memory')), 'image/png'));
async function ptApply() {
  const s = pt; if (!s || s.busy) return;
  const probe = ptLayer(160, Math.max(1, Math.round(160*s.mask.height/s.mask.width)), s.img, s.t, s.mask);
  const seen = probe.getContext('2d').getImageData(0, 0, probe.width, probe.height).data.some((v, i) => i % 4 === 3 && v > 2);
  if (!seen) return toast('Nothing to apply yet. Paint to reveal the patch first.');
  s.busy = true;
  try {
    const id = uid(), img = 'patch:' + id, mask = 'patchm:' + id;
    await DB.put('blobs', s.file, img); await DB.put('blobs', await ptBlob(s.mask), mask);
    if (pt !== s || cur !== s.p) return;
    ptCache.set(img, s.img); ptCache.set(mask, s.mask);
    commitNow();
    cur.edit.heals.push({ mode: 'patch', img, mask, t: { ...s.t }, opacity: s.opacity, tone: s.tone });
    if (s.under) s.under.width = 0;
    pt = null; engine.hk = null; changed(); commitNow('Patch photo'); flush(); panel(); toast('Patch applied. Undo works as usual.');
  } catch (e) { s.busy = false; toast('Couldn’t save the patch: ' + e.message); }
}

/* ---------- Jari / mouse di atas foto ---------- */
let ptDrag = null;
const ptRaw = e => { const r = ov.getBoundingClientRect(); return [(e.clientX-r.left)/r.width, (e.clientY-r.top)/r.height]; };
function ptCorners() { // sudut foto kedua dalam koordinat sumber
  const W = engine.base.width, H = engine.base.height, t = pt.t, k = Math.max(W/pt.img.width, H/pt.img.height) * t.scale;
  const a = t.rotation*Math.PI/180, C = Math.cos(a), S = Math.sin(a), w = pt.img.width*k/2, h = pt.img.height*k/2;
  return [[-w,-h],[w,-h],[w,h],[-w,h]].map(([x, y]) => [.5 + t.x + (C*x - S*y)/W, .5 + t.y + (S*x + C*y)/H]);
}
const ptRadius = s => Math.hypot((s[0] - .5 - pt.t.x)*engine.base.width, (s[1] - .5 - pt.t.y)*engine.base.height) || 1;
function ptStroke(a, b) {
  const g = pt.mask.getContext('2d');
  g.save(); g.globalCompositeOperation = pt.mode === 'erase' ? 'destination-out' : 'source-over';
  dabs(g, [a, b], T.psize/500, pt.mask.width, pt.mask.height, 0, 0, T.pfeather); g.restore();
}
function ptCancelDrag() {
  if (!ptDrag || !pt) return;
  if (ptDrag.t0) Object.assign(pt.t, ptDrag.t0); else ptUndoStroke();
  ptDrag = null; render();
}
addEventListener('pointerdown', e => { if (ptDrag && e.pointerId !== ptDrag.id) ptCancelDrag(); }, true); // jari kedua = cubit zoom

const ptDown = ov.onpointerdown, ptMove = ov.onpointermove, ptUp = ov.onpointerup;
ov.onpointerdown = e => {
  if (!ptOn()) return ptDown(e);
  if (e.button || !e.isPrimary) return;
  ov.setPointerCapture(e.pointerId);
  const v = ptRaw(e), s = toSrc(v);
  if (pt.mode === 'transform') {
    const box = ov.getBoundingClientRect();
    const corner = ptCorners().some(p => { const q = toScr(p); return Math.hypot((q[0]-v[0])*box.width, (q[1]-v[1])*box.height) < 30; });
    ptDrag = { id: e.pointerId, t0: { ...pt.t }, s0: s, r0: corner ? ptRadius(s) : 0 };
  } else { ptRemember(); ptDrag = { id: e.pointerId, last: s }; T.cursor2 = v; ptStroke(s, s); render(); }
};
ov.onpointermove = e => {
  if (!ptOn()) return ptMove(e);
  const v = ptRaw(e), paint = pt.mode !== 'transform';
  if (paint) T.cursor2 = v;
  if (!ptDrag) return paint && overlay();
  if (e.pointerId !== ptDrag.id) return;
  const s = toSrc(v);
  if (paint) { ptStroke(ptDrag.last, s); ptDrag.last = s; }
  else if (ptDrag.r0) pt.t.scale = Math.max(.1, Math.min(5, ptDrag.t0.scale * ptRadius(s) / ptDrag.r0));
  else { pt.t.x = ptDrag.t0.x + s[0] - ptDrag.s0[0]; pt.t.y = ptDrag.t0.y + s[1] - ptDrag.s0[1]; }
  render();
};
ov.onpointerup = ov.onpointercancel = e => {
  if (!ptOn()) return ptUp(e);
  const moved = ptDrag?.t0; ptDrag = null;
  if (moved) panel();
};

const ptOverlay = overlay;
overlay = screen => {
  if (!ptOn()) return ptOverlay(screen);
  ptOverlay(null);
  const W = ov.width, H = ov.height, k = W / (view.offsetWidth || W);
  const stroke = path => { for (const [c, w] of [['#000a', 3.5], ['#fff', 1.5]]) { og.strokeStyle = c; og.lineWidth = w*k; og.beginPath(); path(); og.stroke(); } };
  if (pt.mode === 'transform') {
    const q = ptCorners().map(p => toScr(p)).map(([x, y]) => [x*W, y*H]);
    stroke(() => { q.forEach(p => og.lineTo(...p)); og.closePath(); });
    og.fillStyle = '#fff'; q.forEach(([x, y]) => { og.beginPath(); og.arc(x, y, 9*k, 0, 7); og.fill(); });
  } else if (T.cursor2) {
    const [u, v] = T.cursor2, s = toSrc([u, v]), R = T.psize/500 * Math.max(engine.base.width, engine.base.height);
    const a = toScr(s), b = toScr([s[0] + R/engine.base.width, s[1]]), r = Math.hypot((b[0]-a[0])*W, (b[1]-a[1])*H);
    stroke(() => og.arc(u*W, v*H, r, 0, 7));
    og.setLineDash([4*k, 4*k]); stroke(() => og.arc(u*W, v*H, r*(1 - T.pfeather/100), 0, 7)); og.setLineDash([]);
  }
};

/* ---------- Panel di tab Retouch ---------- */
function ptSlider(label, value, min, max, step, set) {
  const out = el('output', { value });
  const i = el('input', { type: 'range', min, max, step, value, ariaLabel: label, oninput: () => { out.value = +i.value; set(+i.value); } });
  return el('div', { className: 'sl' }, el('span', { textContent: label }), out, i);
}
function ptSection() {
  if (!ptLive()) {
    const file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => file.files[0] && ptStart(file.files[0]) });
    return sec('Patch photo', btn('Add second photo', () => file.click()), file,
      note('Lay another version of this shot on top, then brush in only the parts you want.'));
  }
  const set = (fn) => v => { fn(v); render(); }, act = fn => () => { fn(); render(); panel(); };
  const mode = (m, label) => btn(label, () => { pt.mode = m; T.cursor2 = m === 'transform' ? null : [.5, .5]; render(); panel(); }, pt.mode === m);
  const fill = (v, label) => btn(label, act(() => { ptRemember(); pt.start = v; ptFill(v); pt.mode = v ? 'erase' : 'reveal'; }));
  const t = pt.t, round = v => Math.round(v*10)/10;
  return sec('Patch photo',
    row(mode('transform', 'Transform'), mode('reveal', 'Paint (Reveal)'), mode('erase', 'Erase (Hide)')),
    ...(pt.mode === 'transform'
      ? [ptSlider('Scale (%)', round(t.scale*100), 10, 500, .1, set(v => t.scale = v/100)),
         ptSlider('Rotate (°)', t.rotation, -180, 180, .1, set(v => t.rotation = v)),
         ptSlider('Move X (%)', round(t.x*100), -100, 100, .1, set(v => t.x = v/100)),
         ptSlider('Move Y (%)', round(t.y*100), -100, 100, .1, set(v => t.y = v/100)),
         note('Drag the photo to move it, or drag a corner dot to resize. It shows at 50% while you line it up.')]
      : [ptSlider('Size', T.psize, 1, 100, 1, v => { T.psize = v; overlay(); }),
         ptSlider('Feather', T.pfeather, 0, 100, 1, v => { T.pfeather = v; overlay(); })]),
    ptSlider('Opacity (%)', Math.round(pt.opacity*100), 0, 100, 1, set(v => pt.opacity = v/100)),
    row(fill(0, 'Start Empty'), fill(1, 'Start Full'), btn('Invert', act(() => { ptRemember(); ptInvert(); pt.start = 1 - pt.start; })),
      btn('Clear', act(() => { ptRemember(); ptFill(pt.start); })), btn('Undo stroke', ptUndoStroke)),
    row(btn('Match Tone', ptMatchTone, !!pt.tone), ...(pt.tone ? [btn('Reset tone', act(() => pt.tone = null))] : [])),
    el('div', { className: 'acts' }, btn('Cancel', () => { ptEnd(); render(); panel(); }), btn('Apply', ptApply, true)));
}
const ptTab = TABS.Heal;
TABS.Heal = () => ptLive() ? [ptSection()] : [...ptTab(), ...(cur.video ? [] : [ptSection()])];

/* ---------- Sambungan ke alur lama ---------- */
const ptOpen = open;
open = async p => {
  if (pt && pt.p !== p) {
    if (pt.p === cur && !await ask('Discard the patch you haven’t applied?')) return;
    ptEnd();
  }
  try { await ptLoad(p.edit); } catch (e) { toast('Couldn’t load a patch: ' + e.message); }
  return ptOpen(p);
};
const ptSnap = snap; // thumbnail tidak boleh memuat patch yang belum di-Apply
snap = () => { if (!ptLive()) ptSnap(); };
const ptRenderFile = renderFile;
renderFile = async (p, ...args) => { await ptLoad(p.edit); return ptRenderFile(p, ...args); };
const ptThumb = thumbOfEdit;
thumbOfEdit = async p => { await ptLoad(p.edit); return ptThumb(p); };
addEventListener('click', e => { // patch yang belum di-Apply tidak ikut tersimpan
  if (ptLive() && e.target.closest?.('#export')) { e.stopImmediatePropagation(); e.preventDefault(); toast('Apply or Cancel the patch first'); }
}, true);
// buang gambar patch yang tidak lagi dipakai foto mana pun (mis. fotonya sudah dihapus)
addEventListener('DOMContentLoaded', async () => {
  try {
    const stored = (await DB.keys('blobs')).filter(k => /^patchm?:/.test(k));
    if (!stored.length) return;
    const used = ptKeys(await DB.all('photos'));
    for (const k of stored) if (!used.has(k)) await DB.del('blobs', k);
  } catch (e) { console.warn('Patch cleanup:', e); }
});
