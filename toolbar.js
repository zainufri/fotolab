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

themeBtn.dataset.label = 'Theme';
foldBtn.before(el('div', { id: 'sidetools' }, $('#snapBtn'), themeBtn));

/* ---------- Preview preset: thumbnail dari foto aktif + tekan lama = coba di foto besar ---------- */
// Sama persis dengan applyTo(): adj ditimpa, sisanya diganti, heals hanya jenis yang dipilih
function presetEdit(p) {
  const e = { ...structuredClone(cur?.edit || newEdit()), history: [], snapshots: [] };
  const { healTypes, ...other } = structuredClone(p.data.other);
  if (healTypes) other.heals = [...(e.heals || []).filter(h => !healTypes.includes(healType(h))), ...other.heals].sort((a, b) => (b.mode === 'auto') - (a.mode === 'auto'));
  Object.assign(e.adj, p.data.adj); return Object.assign(e, other);
}
let pvEngine, pvSrc, pvTimer = 0;
const coverImg = new Image();
coverImg.onload = () => { if (!cur) leftUI(); };
coverImg.src = 'cover.jpg';
const pvCache = new Map(), pvQueue = new Set();
function presetShot(p) {
  const live = cur ? engine.live : null, src = cur ? live || engine.base : coverImg.naturalWidth ? coverImg : null;
  if (!src?.width && !live?.videoWidth) return '';
  const frame = live ? live.currentSrc + Math.round(live.currentTime) : src;
  if (pvEngine?.gl.isContextLost()) pvEngine = pvSrc = null;
  pvEngine ||= new Engine(el('canvas'));
  if (pvSrc !== frame) {
    const w = live ? live.videoWidth : src.width, h = live ? live.videoHeight : src.height, k = Math.min(1, 480 / Math.max(w, h));
    pvEngine.setImage(src, w * k, h * k); pvSrc = frame; pvCache.clear();
  }
  const e = presetEdit(p), key = (cur?.id || 'cover') + JSON.stringify(e);
  if (!pvCache.has(key)) {
    // video tidak menjalankan heal & kuas, jadi thumbnail-nya juga tidak
    const r = live ? { ...e, heals: [], masks: e.masks.map(m => ({ ...m, comps: m.comps.filter(c => !STATIC.includes(c.type)) })) } : e;
    pvEngine.render(r, makeLut(r.curves));
    if (pvCache.size > 100) pvCache.clear();
    pvCache.set(key, pvEngine.cv.toDataURL('image/jpeg', .85));
  }
  return pvCache.get(key);
}
function pvNext() { // satu thumbnail per giliran supaya UI tidak macet
  const img = pvQueue.values().next().value; pvTimer = 0;
  if (!img) return;
  pvQueue.delete(img);
  if (img.isConnected) try { const url = presetShot(img.preset); if (url) img.src = url; } catch (e) { console.warn('Preset preview:', e); }
  if (pvQueue.size) pvTimer = setTimeout(pvNext, 150); // beri jeda supaya sentuhan sempat diproses
}
const pvSeen = new IntersectionObserver(list => {
  list.forEach(x => { if (x.isIntersecting) { pvQueue.add(x.target); pvSeen.unobserve(x.target); } });
  if (pvQueue.size && !pvTimer) pvTimer = setTimeout(pvNext, 800); // tunggu aplikasi selesai dibuka
});

// Video digeser ke adegan lain: buat ulang thumbnail dari frame yang baru (hanya saat jeda)
let pvAt = '';
setInterval(() => {
  const v = engine?.live; if (!v || !v.paused || v.seeking) return;
  const at = v.currentSrc + Math.round(v.currentTime);
  if (at !== pvAt) { pvAt = at; $('#left').querySelectorAll('.pthumb').forEach(i => pvSeen.observe(i)); }
}, 700);

let trial = null, holdT = 0, holdAt, pvHeld = false;
const normalShown = shown;
shown = () => trial && !before ? trial : normalShown();
function endTrial() {
  clearTimeout(holdT);
  if (!trial) return;
  trial = null; $('#orig').textContent = origText; $('#orig').hidden = true;
  if (cur) draw(shown());
}
const origText = $('#orig').textContent;
['pointerup', 'pointercancel', 'blur'].forEach(t => addEventListener(t, endTrial));
function holdToTry(b, p) {
  const apply = b.onclick;
  b.onclick = e => { if (pvHeld) pvHeld = false; else apply(e); }; // lepas setelah tekan lama tidak menerapkan preset
  b.oncontextmenu = e => e.preventDefault();
  b.onpointerdown = e => {
    pvHeld = false; if (!cur || e.button) return;
    holdAt = [e.clientX, e.clientY];
    holdT = setTimeout(() => {
      pvHeld = true; trial = presetEdit(p); draw(shown());
      $('#orig').textContent = 'Preview: ' + p.name; $('#orig').hidden = false;
    }, 350);
  };
  b.onpointermove = e => { if (!trial && holdAt && Math.hypot(e.clientX - holdAt[0], e.clientY - holdAt[1]) > 10) clearTimeout(holdT); };
}

const pvLeft = leftUI;
leftUI = () => {
  const old = [...$('#left').querySelectorAll('.pthumb')].map(i => i.src);
  pvSeen.disconnect(); pvQueue.clear(); pvLeft();
  const d = [...$('#left').querySelectorAll('details')].find(x => x.firstChild.textContent === 'Preset');
  d?.querySelectorAll('.item:not(.two) > button:first-child').forEach((b, i) => {
    const p = presets[i]; if (!p) return;
    holdToTry(b, p); b.classList.add('pbtn');
    const img = el('img', { className: 'pthumb', alt: '', draggable: false });
    if (old[i]) img.src = old[i]; // tahan gambar lama sampai yang baru jadi, tanpa kedip
    img.preset = p; b.prepend(img); pvSeen.observe(img);
  });
  const cards = d ? [...d.querySelectorAll(':scope > .item:not(.two)')] : [];
  if (cards.length) { // preset tampil sebagai grid kartu
    const grid = el('div', { className: 'pgrid' });
    cards[0].before(grid); grid.append(...cards);
    cards.forEach(c => c.firstChild.title = c.firstChild.textContent);
  }
  if (presets.length && cur) d?.querySelector('.item.two')?.before(el('p', { className: 'note', textContent: 'Hold a preset to try it on the photo.' }));
};
leftUI();

/* ---------- Copy / Paste setelan di toolbar ---------- */
const copyBtn = zb('zcopy', 'Copy settings', ico('M9 9h11v11H9zM5 15H4V4h11v1'), copy);
const pasteBtn = zb('zpaste', 'Paste settings', ico('M9 4H6v17h12V4h-3M9 3h6v4H9z'), () => paste());
pasteBtn.disabled = !clip;
const baseCopy = copySettings;
copySettings = async () => { await baseCopy(); pasteBtn.disabled = !clip; };
zoombar.append(copyBtn, pasteBtn);

/* ---------- Zoom: cubit, scroll, atau ketuk dua kali; Fit ada di menu mata ---------- */
const fitBtn = zb('zfitm', 'Fit to screen', ico('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'), fit);
fitBtn.dataset.label = 'Fit to screen';
moreMenu.prepend(fitBtn);

/* ---------- Filmstrip mengikuti foto aktif ---------- */
let stripAt = '';
const followStrip = strip;
strip = () => {
  const s = $('#strip'), x = s.scrollLeft, y = s.scrollTop;
  followStrip(); // isinya dibangun ulang, jadi posisi gulir harus dikembalikan
  s.scrollLeft = x; s.scrollTop = y;
  const on = s.querySelector('.th.on');
  if (inGallery() || !on || !s.clientWidth) { stripAt = ''; return; }
  const at = vid ? vid.item.id : cur?.id;
  if (at === stripAt) return; // foto sama: biarkan posisi yang digeser sendiri
  stripAt = at;
  const a = on.getBoundingClientRect(), b = s.getBoundingClientRect();
  s.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2);
};
stripBtn.addEventListener('click', () => strip());

/* ---------- Import & Video hanya di Galeri; di layar sempit pindah ke bar atas ---------- */
const adds = el('div', { id: 'adds' }, importBtn, ...[...nav.children].filter(c => c.matches('.btn') && c !== importBtn));
function placeAdds() {
  if (!roomy.matches && document.body.classList.contains('gal')) head.append(adds); else seg.after(adds);
}
const placedMode = setMode;
setMode = m => { placedMode(m); placeAdds(); };
[roomy, phone, zoomTop].forEach(m => m.addEventListener('change', placeAdds));

/* ---------- Galeri kosong & judul menu ---------- */
const welcomedStrip = strip;
strip = () => {
  welcomedStrip();
  const none = !photos.length && !videoItem();
  document.body.classList.toggle('nophoto', none);
  if (none) $('#strip').append(el('div', { id: 'welcome' },
    el('b', { textContent: 'No photos yet' }), el('span', { textContent: 'Add a photo or video to start editing.' }),
    btn('Import photos', () => $('#file').click(), true)));
  if (inGallery()) title.replaceChildren(el('b', { textContent: 'Gallery' }), el('span', { textContent: [`${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}`, ...(clips.length ? [`${clips.length} ${clips.length === 1 ? 'video' : 'videos'}`] : [])].join(', ') }));
};

/* ---------- Menu samping: bagian sesuai mode, buka/tutup diingat ---------- */
const secOpen = { History: false };
const tidyLeft = leftUI;
leftUI = () => {
  tidyLeft();
  $('#left').querySelectorAll('details').forEach(d => {
    const name = d.firstChild.textContent;
    d.dataset.sec = name; d.open = secOpen[name] ?? true;
    d.ontoggle = () => secOpen[name] = d.open;
  });
};
railBox.addEventListener('click', e => { const b = e.target.closest('button'); if (b) secOpen[b.title] = true; }, true);

placeAdds(); leftUI(); strip();
