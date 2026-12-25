// Toolbar ringkas: yang sering dipakai tetap di luar, sisanya masuk menu "⋯"
const TB_ITEMS = { zclip: 'Clipping warning', zstrip: 'Filmstrip', zcull: 'Rating bar' };
const TB_KEEP = Object.keys(TB_ITEMS); // tombol on/off: menu tidak ditutup
// sengaja bukan class .pop: pintasan crop menganggap .pop = dialog terbuka
const moreMenu = el('div', { id: 'moreMenu', hidden: true });
const moreBtn = el('button', { id: 'moreBtn', type: 'button', title: 'View options', ariaLabel: 'View options', ariaExpanded: 'false', innerHTML: ico('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6') });
document.body.append(moreMenu);
function showMore(on) {
  moreMenu.hidden = !on; moreBtn.ariaExpanded = String(on); moreBtn.classList.toggle('on', on);
  if (!on) return;
  const r = moreBtn.getBoundingClientRect();
  moreMenu.style.top = r.bottom + 8 + 'px';
  moreMenu.style.left = Math.max(8, Math.min(r.right - moreMenu.offsetWidth, innerWidth - moreMenu.offsetWidth - 8)) + 'px';
}
function tbGather() { // dipanggil ulang tiap skin.js menata ulang header
  for (const [id, label] of Object.entries(TB_ITEMS)) { const b = document.getElementById(id); if (b) { b.dataset.label = label; moreMenu.append(b); } }
  head.insertBefore(moreBtn, fsBtn);
}
tbGather();
[roomy, phone, zoomTop].forEach(m => m.addEventListener('change', () => { showMore(false); tbGather(); }));
moreBtn.onclick = () => showMore(moreMenu.hidden);
moreMenu.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !TB_KEEP.includes(b.id)) setTimeout(() => showMore(false)); });
addEventListener('pointerdown', e => { if (!moreMenu.hidden && !e.target.closest('#moreMenu,#moreBtn')) showMore(false); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !moreMenu.hidden) { e.stopImmediatePropagation(); showMore(false); } }, true);

themeBtn.dataset.label = 'Light / dark mode';
foldBtn.before(el('div', { id: 'sidetools' }, $('#snapBtn'), themeBtn));

/* ---------- Spektrum preset: atas = asli, bawah = setelah preset ---------- */
const specSrc = el('canvas', { width: 180, height: 16 });
{ const g = specSrc.getContext('2d'), line = (y, h, stops) => {
    const f = g.createLinearGradient(0, 0, 180, 0); stops.forEach((c, i) => f.addColorStop(i / (stops.length - 1), c)); g.fillStyle = f; g.fillRect(0, y, 180, h);
  };
  line(0, 11, ['#e33', '#ee3', '#3c3', '#3cc', '#36e', '#c3c', '#e33']); line(11, 5, ['#000', '#fff']); }
let specEngine;
const specs = new WeakMap();
function spectrum(p) {
  let url = specs.get(p);
  if (!url) {
    const { adj, other } = p.data, base = newEdit(), a = { ...base.adj, ...adj };
    'vignette grain mirror kal distortion vertical horizontal rotate aspect scale offx offy dist2 fisheye'.split(' ').forEach(k => delete a[k]);
    const edit = { ...base, adj: a, curves: other.curves || base.curves, point: other.point || null, lutId: other.lutId || null };
    try {
      const cv = specEngine?.cv || el('canvas'); specEngine ||= new Engine(cv);
      specEngine.setImage(specSrc, 180, 16); specEngine.render(edit, makeLut(edit.curves));
      const out = el('canvas', { width: 180, height: 34 }), g = out.getContext('2d');
      g.drawImage(specSrc, 0, 0); g.drawImage(specEngine.cv, 0, 18);
      url = out.toDataURL();
      if (!edit.lutId || LUTS.has(edit.lutId)) specs.set(p, url);
    } catch { return ''; }
  }
  return el('img', { className: 'spec', src: url, alt: 'Color spectrum before and after ' + p.name });
}
const specLeft = leftUI;
leftUI = () => {
  specLeft();
  const d = [...$('#left').querySelectorAll('details')].find(x => x.firstChild.textContent === 'Preset');
  d?.querySelectorAll('.item:not(.two) > button:first-child').forEach((b, i) => { if (presets[i]) b.append(spectrum(presets[i])); });
};
leftUI();

/* ---------- Copy / Paste setelan di toolbar ---------- */
const copyBtn = zb('zcopy', 'Copy settings', ico('M9 9h11v11H9zM5 15H4V4h11v1'), copy);
const pasteBtn = zb('zpaste', 'Paste settings', ico('M9 4H6v17h12V4h-3M9 3h6v4H9z'), () => paste());
pasteBtn.disabled = !clip;
const baseCopy = copySettings;
copySettings = async () => { await baseCopy(); pasteBtn.disabled = !clip; };
zoombar.append(copyBtn, pasteBtn);

/* ---------- Zoom: slider di bawah foto, Fit masuk menu mata ---------- */
const zRange = el('input', { type: 'range', min: 0, max: 100, value: 0, ariaLabel: 'Zoom' });
const zVal = el('output', { textContent: '100%' });
const zBar = el('div', { id: 'zbar' }, el('span', { textContent: 'Zoom' }), zRange, zVal);
stage.append(zBar);
for (const t of ['wheel', 'pointerdown', 'dblclick']) zBar.addEventListener(t, e => e.stopPropagation());
const Z_MAX = 8; // skala log, 100% .. 800%
zRange.oninput = () => zoomTo(Z_MAX ** (zRange.value / 100));
const basePlace = place;
place = () => { basePlace(); zRange.value = Math.log(Math.max(1, ZOOM)) / Math.log(Z_MAX) * 100; zVal.textContent = Math.round(ZOOM * 100) + '%'; };
const fitBtn = zb('zfitm', 'Fit to screen', ico('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'), fit);
fitBtn.dataset.label = 'Fit to screen';
moreMenu.prepend(fitBtn);
