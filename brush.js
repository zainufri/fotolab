/* ---------- Lingkaran ukuran kuas (semua alat kuas) + shortcut [ ] ----------
   Lingkaran luar = area yang kena, putus-putus = bagian penuh (hardness). */
const brushRing = el('div', { id: 'brushRing', hidden: true }, el('i'));
document.body.append(brushRing);
let ringAt = null, ringTimer = 0, ringKind = '';

// kuas yang sedang aktif; r relatif sisi panjang foto, soft 0..100
function activeBrush() {
  if (!cur || inGallery() || document.querySelector('dialog[open]')) return null;
  if (ptOn()) return pt.mode === 'transform' ? null : { kind: 'patch', r: T.psize/500, soft: T.pfeather, size: ['psize', 'Size', 1, 100], softness: ['pfeather', 'Feather'] };
  if (tab === 'Heal') return needsSource() || (T.hlasso && !WARP[T.mode]) ? null : { kind: 'retouch', r: T.hsize/500, soft: T.hsoft, size: ['hsize', 'Brush size', 1, 60], softness: ['hsoft', 'Softness'] };
  if (tab !== 'Mask' || T.colorPick) return null;
  if (T.tool === 'brush' && !T.lasso) return { kind: 'mask', r: T.size/100, soft: T.soft, size: ['size', 'Size', 1, 30], softness: ['soft', 'Softness'] };
  if (T.tool === 'wand' && T.werase) return { kind: 'erase', r: T.size/100, soft: 30, size: ['size', 'Eraser size', 1, 30] };
  return null;
}
// at = posisi layar; kosong = tengah foto yang kelihatan
function drawRing(at) {
  const b = activeBrush();
  if (!b) return void (brushRing.hidden = true);
  const box = ov.getBoundingClientRect();
  let x, y;
  if (at) [x, y] = at;
  else {
    const m = $('main').getBoundingClientRect();
    x = (Math.max(box.left, m.left) + Math.min(box.right, m.right)) / 2;
    y = (Math.max(box.top, m.top) + Math.min(box.bottom, m.bottom)) / 2;
  }
  const s = toSrc([(x - box.left)/box.width, (y - box.top)/box.height]), B = engine.base;
  const p = toScr(s), q = toScr([s[0] + b.r * Math.max(B.width, B.height) / B.width, s[1]]);
  const d = 2 * Math.hypot((q[0] - p[0])*box.width, (q[1] - p[1])*box.height);
  Object.assign(brushRing.style, { width: d + 'px', height: d + 'px', left: x + 'px', top: y + 'px' });
  brushRing.firstChild.style.inset = b.soft/2 + '%';
  brushRing.hidden = false;
}
// tampilkan sebentar (ganti alat, geser slider, shortcut)
function flashRing() {
  clearTimeout(ringTimer); drawRing(ringAt);
  if (!ringAt) ringTimer = setTimeout(() => brushRing.hidden = true, 1200);
}

const track = e => {
  if (!e.isPrimary) return;
  clearTimeout(ringTimer); ringAt = [e.clientX, e.clientY]; drawRing(ringAt);
};
const untrack = () => { ringAt = null; brushRing.hidden = true; };
ov.addEventListener('pointerdown', track);
ov.addEventListener('pointermove', track);
ov.addEventListener('pointerleave', untrack);
['pointerup', 'pointercancel'].forEach(t => ov.addEventListener(t, e => e.pointerType !== 'mouse' && untrack()));
ov.addEventListener('wheel', () => requestAnimationFrame(() => ringAt && drawRing(ringAt)), { passive: true });

brushCursor = () => {};   // cincin lama di overlay Mask digantikan yang ini
showBrush = () => flashRing();
$('#panel').addEventListener('input', () => requestAnimationFrame(flashRing));
const ringPanel = panel;
panel = () => {
  ringPanel();
  const kind = activeBrush()?.kind || '';
  if (kind !== ringKind) { ringKind = kind; requestAnimationFrame(flashRing); }
};

// ubah lewat slider di panel, supaya logikanya sama persis dengan digeser manual
function setBrush(key, label, value) {
  T[key] = value;
  const i = [...document.querySelectorAll('#panel input[type=range]')].find(n =>
    (n.ariaLabel || n.parentElement.querySelector('span')?.textContent) === label);
  if (i) { i.value = value; i.dispatchEvent(new Event('input', { bubbles: true })); }
  flashRing();
}
addEventListener('keydown', e => {
  const dir = e.code === 'BracketRight' ? 1 : e.code === 'BracketLeft' ? -1 : 0;
  if (!dir || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input:not([type=range]):not([type=checkbox]),textarea,select')) return;
  const b = activeBrush(); if (!b) return;
  e.preventDefault();
  if (e.shiftKey) { // hardness = 100 - softness, langkah 25%
    if (!b.softness) return;
    const hard = 100 - b.soft, next = dir > 0 ? Math.floor(hard/25)*25 + 25 : Math.ceil(hard/25)*25 - 25;
    const soft = 100 - Math.max(0, Math.min(100, next));
    setBrush(...b.softness, soft); toast(`Hardness ${100 - soft}%`);
  } else {
    const [key, label, min, max] = b.size, v = T[key];
    const next = Math.max(min, Math.min(max, v + dir * Math.max(1, Math.round(v * .1))));
    setBrush(key, label, next); toast(`Brush size ${next}`);
  }
});
