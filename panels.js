// Lebar bar kiri & kanan dan tinggi filmstrip bisa ditarik. Klik dua kali = kembali ke ukuran awal.
const SIZES = {
  lw: { min: 200, def: 240, max: 400, label: 'Left bar width' },
  rw: { min: 260, def: 316, max: 480, label: 'Right bar width' },
  bh: { min: 80, def: 96, max: 240, label: 'Filmstrip height' }
};
const RAIL = 68; // lebar bar kiri saat tinggal ikon
const pref = {}, used = {};
try { Object.assign(pref, JSON.parse(localStorage.getItem('fotolab-panels'))); } catch {}
const wide = matchMedia('(min-width:1100px)');
// batas atas ikut ukuran layar, supaya area foto tidak habis
function limit(k) {
  const s = SIZES[k];
  const room = k === 'bh' ? Math.round(innerHeight * .35)
    : !wide.matches ? innerWidth - 384
    : innerWidth - 452 - (k === 'lw' ? used.rw ?? SIZES.rw.min : used.lw ?? SIZES.lw.min);
  return Math.max(s.min, Math.min(s.max, room));
}
function applySizes() {
  delete used.lw; delete used.rw;
  for (const k of ['lw', 'rw', 'bh']) {
    used[k] = k === 'lw' && pref.lw === RAIL ? RAIL : Math.round(Math.min(limit(k), Math.max(SIZES[k].min, +pref[k] || SIZES[k].def)));
    document.documentElement.style.setProperty('--' + k, used[k] + 'px');
    if (k === 'lw') document.body.classList.toggle('rail', used.lw === RAIL);
  }
  for (const h of document.querySelectorAll('.rs')) { h.ariaValueNow = used[h.dataset.k]; h.ariaValueMax = limit(h.dataset.k); }
}
function setSize(k, v) {
  pref[k] = v == null ? undefined : k === 'lw' && v < 140 ? RAIL : Math.round(Math.min(limit(k), Math.max(SIZES[k].min, v)));
  applySizes();
}
const savePref = () => { try { localStorage.setItem('fotolab-panels', JSON.stringify(pref)); } catch {} };

// dir: arah tarikan yang memperbesar bar
for (const [k, dir] of [['lw', 1], ['rw', -1], ['bh', -1]]) {
  const axis = k === 'bh' ? 'clientY' : 'clientX';
  const h = el('div', { className: 'rs', id: 'rs-' + k, tabIndex: 0, role: 'separator', ariaLabel: SIZES[k].label, ariaOrientation: k === 'bh' ? 'horizontal' : 'vertical', ariaValueMin: SIZES[k].min });
  h.dataset.k = k;
  let from = null;
  h.onpointerdown = e => { if (e.button) return; from = [e[axis], used[k]]; h.setPointerCapture(e.pointerId); h.classList.add('drag'); e.preventDefault(); };
  h.onpointermove = e => { if (from) setSize(k, from[1] + (e[axis] - from[0]) * dir); };
  h.onpointerup = h.onpointercancel = h.onlostpointercapture = () => { if (from) savePref(); from = null; h.classList.remove('drag'); };
  h.ondblclick = () => { setSize(k, null); savePref(); };
  h.onkeydown = e => {
    const [less, more] = k === 'bh' ? ['ArrowDown', 'ArrowUp'] : dir > 0 ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
    if (e.key !== less && e.key !== more) return;
    e.preventDefault(); e.stopPropagation(); setSize(k, used[k] + (e.key === more ? 10 : -10)); savePref();
  };
  document.body.append(h);
}
addEventListener('resize', applySizes); applySizes();

/* ---------- Layar penuh ---------- */
const root = document.documentElement;
const soloX = el('button', { id: 'soloX', type: 'button', ariaLabel: 'Exit full screen', textContent: '✕', onclick: () => setSolo(false) });
$('main').append(soloX);
const isSolo = () => document.body.classList.contains('solo');
const isFull = () => document.fullscreenElement || document.webkitFullscreenElement;
function setSolo(on) {
  if (on && (!cur || document.body.classList.contains('gal'))) return;
  document.body.classList.toggle('solo', on);
  if (on !== !!isFull()) {
    const f = on ? root.requestFullscreen || root.webkitRequestFullscreen : document.exitFullscreen || document.webkitExitFullscreen;
    f?.call(on ? root : document)?.catch(() => {});
  }
  if (cur) { fit(); render(); }
}
fsBtn.onclick = () => setSolo(true);
fsBtn.title = fsBtn.ariaLabel = 'Full screen (F)';
for (const t of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(t, () => { if (!isFull() && isSolo()) setSolo(false); });
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]),textarea,select') || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.key === 'Escape' && isSolo()) { e.stopImmediatePropagation(); setSolo(false); }
  else if (e.key.toLowerCase() === 'f') setSolo(!isSolo());
}, true);

/* ---------- Ukuran foto di galeri: slider, Ctrl+scroll, cubit, tombol + / - ---------- */
const small = matchMedia('(max-width:700px)');
const range = () => small.matches ? { min: 80, def: 120, max: 240, key: 'fotolab-thumb-hp' } : { min: 100, def: 200, max: 400, key: 'fotolab-thumb' };
const sizeInput = el('input', { type: 'range', ariaLabel: 'Thumbnail size' });
const sizeBox = el('label', { id: 'gsize', title: 'Double-click to reset' }, 'Size', sizeInput);
let thumbH = 0;
function setThumb(v, save = true) {
  const r = range(); thumbH = Math.round(Math.min(r.max, Math.max(r.min, v || r.def)));
  Object.assign(sizeInput, { min: r.min, max: r.max }); sizeInput.value = thumbH;
  $('#strip').style.setProperty('--gh', thumbH + 'px');
  if (save) try { localStorage.setItem(r.key, thumbH); } catch {}
}
function loadThumb() { let v; try { v = +localStorage.getItem(range().key); } catch {} setThumb(v, false); }
sizeInput.oninput = () => setThumb(+sizeInput.value);
sizeBox.ondblclick = () => setThumb(range().def);
small.addEventListener('change', loadThumb); loadThumb();

const sizedStrip = strip;
strip = () => {
  sizedStrip();
  $('#filter')?.append(sizeBox);
  const list = visible();
  document.querySelectorAll('.th').forEach((t, i) => {
    const img = t.querySelector('img'), ratio = v => t.style.setProperty('--r', v);
    ratio(list[i].w / list[i].h);
    img.onload = () => ratio(img.naturalWidth / img.naturalHeight); // ikut hasil crop
  });
};

const inGallery = () => document.body.classList.contains('gal');
const footer = $('#strip');
footer.addEventListener('wheel', e => { if (inGallery() && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setThumb(thumbH * Math.exp(-e.deltaY * (e.deltaMode ? .05 : .005))); } }, { passive: false });
let spread = 0;
const fingers = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
footer.addEventListener('touchstart', e => { spread = inGallery() && e.touches.length === 2 ? fingers(e) : 0; }, { passive: true });
footer.addEventListener('touchmove', e => {
  if (!spread || e.touches.length !== 2) return;
  e.preventDefault(); const d = fingers(e); setThumb(thumbH * d / spread); spread = d;
}, { passive: false });
addEventListener('keydown', e => {
  const d = { '+': 20, '=': 20, '-': -20 }[e.key];
  if (!d || !inGallery() || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || e.target.matches('input:not([type=range])')) return;
  setThumb(thumbH + d);
});

/* ---------- Bar kiri mode ikon (layar lebar) ---------- */
const foldBtn = el('button', { id: 'fold', type: 'button', title: 'Collapse or expand left bar', ariaLabel: 'Collapse or expand left bar', innerHTML: ico('M15 6l-6 6 6 6'),
  onclick: () => { setSize('lw', used.lw === RAIL ? SIZES.lw.def : RAIL); savePref(); } });
const railBox = el('div', { id: 'railx' }, ...[['Album', 'M3 6h6l2 2h10v11H3z'], ['Preset', 'M4 7h16M4 12h16M4 17h16M9 5v4M15 10v4M8 15v4'], ['Snapshot', 'M4 8h3l2-2h6l2 2h3v11H4zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6'], ['History', 'M4 12a8 8 0 1 0 3-6M4 4v5h5M12 8v4l3 2']]
  .map(([n, d]) => el('button', { type: 'button', title: n, ariaLabel: n, innerHTML: ico(d), onclick: () => {
    setSize('lw', SIZES.lw.def); savePref();
    const sec_ = [...$('#left').querySelectorAll('details')].find(x => x.firstChild.textContent === n);
    if (sec_) { sec_.open = true; sec_.scrollIntoView({ block: 'nearest' }); }
  } })));
nav.prepend(el('img', { src: 'mark-putih.svg', alt: 'Con/trast', className: 'railmark' }));
nav.append(railBox, foldBtn);
applySizes();

/* ---------- Putar layar: Safari iPad sering telat memberi tinggi baru ---------- */
function relayout() {
  document.documentElement.style.setProperty('--app-h', innerHeight + 'px');
  scrollTo(0, 0); applySizes();
  if (cur) { fit(); render(); }
}
document.documentElement.style.setProperty('--app-h', innerHeight + 'px');
addEventListener('resize', () => { document.documentElement.style.setProperty('--app-h', innerHeight + 'px'); });
matchMedia('(orientation:portrait)').addEventListener('change', () => [60, 350, 900].forEach(t => setTimeout(relayout, t)));
