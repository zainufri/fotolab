/* ---------- Galeri: album sebagai folder ---------- */
const saveAlbumUI = () => { strip(); leftUI(); };
const inAlbum = a => [...photos, ...clips.map(c => c.item)].filter(p => p.albums?.includes(a.id));
async function setAlbum(id, albumId, on) { // untuk foto maupun video
  const p = photos.find(q => q.id === id), clip = clips.find(c => c.item.id === id), item = p || clip?.item;
  if (!item || !!item.albums?.includes(albumId) === on) return false;
  item.albums = on ? [...(item.albums || []), albumId] : item.albums.filter(i => i !== albumId);
  if (p) await DB.put('photos', p);
  else {
    if (vid?.item.id === id) vid.item.albums = item.albums;
    await enqueue(() => dbPut('blobs', clip, key('state', id)));
  }
  return true;
}
async function newAlbum() {
  const name = await ask('Album name', ''); if (!name) return;
  const a = { id: uid(), name }; await DB.put('albums', a); albums.push(a); album = a.id; saveAlbumUI();
}
async function renameAlbum(a) {
  const name = await ask('Album name', a.name); if (!name) return;
  a.name = name; await DB.put('albums', a); saveAlbumUI();
}
async function deleteAlbum(a) {
  if (!await ask(`Delete album “${a.name}”? The photos stay in All photos.`)) return;
  for (const p of inAlbum(a)) await setAlbum(p.id, a.id, false);
  await DB.del('albums', a.id); albums.splice(albums.indexOf(a), 1); if (album === a.id) album = null; saveAlbumUI();
}
function addPhotos(a) { // pilih foto lewat thumbnail: tercentang = ada di album
  const all = [...photos, ...clips.map(c => c.item)], picks = new Set(inAlbum(a).map(p => p.id));
  const d = el('dialog', { id: 'albumPick', onclose: () => d.remove() });
  const grid = el('div', { className: 'grid' }, ...all.map(p => {
    const b = el('button', { type: 'button', ariaLabel: p.name, className: picks.has(p.id) ? 'on' : '', onclick: () => {
      picks.has(p.id) ? picks.delete(p.id) : picks.add(p.id); b.classList.toggle('on');
    } }, el('img', { src: p.thumb, alt: '' }));
    return b;
  }));
  d.append(el('p', { textContent: `Photos and videos in “${a.name}”` }), grid, el('menu', {}, btn('Cancel', () => d.close()), btn('Save', async () => {
    for (const p of all) await setAlbum(p.id, a.id, picks.has(p.id));
    d.close(); saveAlbumUI();
  }, true)));
  document.body.append(d); d.showModal();
}
const SHOWN_ALBUMS = 4; // sisanya dilipat
let albumsOpen = false;
function albumView() {
  $('#albums')?.remove();
  if (!document.body.classList.contains('gal')) return;
  const a = albums.find(x => x.id === album), count = n => `${n} item${n === 1 ? '' : 's'}`;
  const box = el('div', { id: 'albums' });
  if (a) {
    const n = inAlbum(a).length;
    box.append(el('div', { className: 'bar' }, btn('‹ All photos', () => { album = null; saveAlbumUI(); }),
      el('h2', { textContent: a.name }), el('span', { textContent: count(n) }),
      btn('Add photos', () => addPhotos(a)), btn('Rename', () => renameAlbum(a)), btn('Delete album', () => deleteAlbum(a))),
      ...(n ? [] : [el('p', { className: 'note', textContent: 'This album is empty. Tap “Add photos”.' })]));
  } else {
    box.append(el('div', { className: 'bar' }, el('h2', { textContent: 'Albums' })),
      el('div', { className: 'folders' + (albumsOpen ? ' open' : '') }, ...albums.map((x, i) => {
        const list = inAlbum(x);
        const f = el('button', { type: 'button', className: i < SHOWN_ALBUMS ? '' : 'extra', onclick: () => { album = x.id; sel.clear(); saveAlbumUI(); } },
          list[0] ? el('img', { src: list[0].thumb, alt: '' }) : el('i'), el('b', { textContent: x.name }), el('span', { textContent: count(list.length) }));
        f.dataset.album = x.id;
        return f;
      }), el('button', { type: 'button', className: 'new', textContent: '+ New album', onclick: newAlbum })),
      ...(albums.length > SHOWN_ALBUMS ? [el('button', { type: 'button', className: 'fold', ariaExpanded: String(albumsOpen),
        textContent: albumsOpen ? 'Show fewer albums' : `Show ${albums.length - SHOWN_ALBUMS} more albums`,
        onclick: () => { albumsOpen = !albumsOpen; saveAlbumUI(); } })] : []),
      el('div', { className: 'bar' }, el('h2', { textContent: 'All photos' }), el('span', { textContent: count(photos.length + clips.length) })));
  }
  $('#strip').prepend(box);
}
const albumStrip = strip;
strip = () => { albumStrip(); albumView(); };
const albumLeft = leftUI;
leftUI = () => { albumLeft(); albumView(); };

/* ---------- Seret foto/video ke folder album ----------
   Mouse: langsung seret. Sentuh: tahan sebentar, supaya geser biasa tetap menggulir.
   Kelasnya 'albumdrag': 'dragging' sudah dipakai overlay "Drop to import". */
let drag_ = null;
const stripEl = $('#strip');
const dropAt = (x, y) => document.elementFromPoint(x, y)?.closest('#albums .folders button');
function startDrag() {
  const d = drag_;
  d.on = true; clearTimeout(d.hold);
  d.ids = sel.has(d.id) || vsel.has(d.id) ? [...sel, ...vsel] : [d.id];
  d.ghost = el('div', { id: 'dragGhost' }, el('img', { src: d.tile.querySelector('img').src, alt: '' }), ...(d.ids.length > 1 ? [el('b', { textContent: d.ids.length })] : []));
  document.body.append(d.ghost); document.body.classList.add('albumdrag');
  d.scroll = setInterval(() => { // gulir otomatis di tepi atas / bawah
    const r = stripEl.getBoundingClientRect(), step = d.y < r.top + 70 ? -14 : d.y > r.bottom - 70 ? 14 : 0;
    if (step) { stripEl.scrollTop += step; moveDrag(); }
  }, 30);
  moveDrag();
}
function moveDrag() {
  const d = drag_;
  d.ghost.style.transform = `translate(${d.x}px, ${d.y}px)`;
  const over = dropAt(d.x, d.y);
  if (over !== d.over) { d.over?.classList.remove('drop'); over?.classList.add('drop'); d.over = over; }
}
async function endDrag(drop) {
  const d = drag_; drag_ = null;
  if (!d) return;
  clearTimeout(d.hold);
  if (!d.on) return;
  clearInterval(d.scroll); d.ghost.remove(); d.over?.classList.remove('drop'); document.body.classList.remove('albumdrag');
  // klik yang menyusul setelah melepas tidak boleh membuka foto
  const eat = e => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 50);
  const target = drop && d.over;
  if (!target) return;
  let a = albums.find(x => x.id === target.dataset.album);
  if (!a) { // dijatuhkan ke "+ New album"
    const name = await ask('Album name', ''); if (!name) return;
    a = { id: uid(), name }; await DB.put('albums', a); albums.push(a);
  }
  let n = 0;
  for (const id of d.ids) n += await setAlbum(id, a.id, true);
  sel.clear(); vsel.clear(); saveAlbumUI();
  toast(n ? `${n} added to “${a.name}”` : `Already in “${a.name}”`);
}
stripEl.addEventListener('pointerdown', e => {
  const tile = e.target.closest('.th');
  if (!tile || !document.body.classList.contains('gal') || e.button || !e.isPrimary || album || e.target.closest('.del,.tick')) return;
  drag_ = { tile, id: tile.dataset.id, x: e.clientX, y: e.clientY, from: [e.clientX, e.clientY], touch: e.pointerType !== 'mouse' };
  if (drag_.touch) drag_.hold = setTimeout(startDrag, 350);
});
addEventListener('pointermove', e => {
  if (!drag_ || !e.isPrimary) return;
  drag_.x = e.clientX; drag_.y = e.clientY;
  if (drag_.on) return moveDrag();
  if (Math.hypot(e.clientX - drag_.from[0], e.clientY - drag_.from[1]) > 8) drag_.touch ? endDrag(false) : startDrag();
});
addEventListener('pointerup', e => { if (e.isPrimary) endDrag(true); });
addEventListener('pointercancel', () => endDrag(false));
addEventListener('keydown', e => { if (e.key === 'Escape' && drag_?.on) { e.stopImmediatePropagation(); endDrag(false); } }, true);
stripEl.addEventListener('touchmove', e => { if (drag_?.on) e.preventDefault(); }, { passive: false });
stripEl.addEventListener('contextmenu', e => { if (e.target.closest('.th')) e.preventDefault(); });
stripEl.addEventListener('dragstart', e => e.preventDefault());
