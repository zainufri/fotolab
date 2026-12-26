/* ---------- Galeri: album sebagai folder ---------- */
const saveAlbumUI = () => { strip(); leftUI(); };
const inAlbum = a => photos.filter(p => p.albums.includes(a.id));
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
  for (const p of inAlbum(a)) { p.albums = p.albums.filter(i => i !== a.id); await DB.put('photos', p); }
  await DB.del('albums', a.id); albums.splice(albums.indexOf(a), 1); if (album === a.id) album = null; saveAlbumUI();
}
function addPhotos(a) { // pilih foto lewat thumbnail: tercentang = ada di album
  const picks = new Set(inAlbum(a).map(p => p.id));
  const d = el('dialog', { id: 'albumPick', onclose: () => d.remove() });
  const grid = el('div', { className: 'grid' }, ...photos.map(p => {
    const b = el('button', { type: 'button', ariaLabel: p.name, className: picks.has(p.id) ? 'on' : '', onclick: () => {
      picks.has(p.id) ? picks.delete(p.id) : picks.add(p.id); b.classList.toggle('on');
    } }, el('img', { src: p.thumb, alt: '' }));
    return b;
  }));
  d.append(el('p', { textContent: `Photos in “${a.name}”` }), grid, el('menu', {}, btn('Cancel', () => d.close()), btn('Save', async () => {
    for (const p of photos) {
      if (picks.has(p.id) === p.albums.includes(a.id)) continue;
      p.albums = picks.has(p.id) ? [...p.albums, a.id] : p.albums.filter(i => i !== a.id); await DB.put('photos', p);
    }
    d.close(); saveAlbumUI();
  }, true)));
  document.body.append(d); d.showModal();
}
function albumView() {
  $('#albums')?.remove();
  if (!document.body.classList.contains('gal')) return;
  const a = albums.find(x => x.id === album), count = n => `${n} photo${n === 1 ? '' : 's'}`;
  const box = el('div', { id: 'albums' });
  if (a) {
    const n = inAlbum(a).length;
    box.append(el('div', { className: 'bar' }, btn('‹ All photos', () => { album = null; saveAlbumUI(); }),
      el('h2', { textContent: a.name }), el('span', { textContent: count(n) }),
      btn('Add photos', () => addPhotos(a)), btn('Rename', () => renameAlbum(a)), btn('Delete album', () => deleteAlbum(a))),
      ...(n ? [] : [el('p', { className: 'note', textContent: 'This album is empty. Tap “Add photos”.' })]));
  } else {
    box.append(el('div', { className: 'bar' }, el('h2', { textContent: 'Albums' })),
      el('div', { className: 'folders' }, ...albums.map(x => {
        const list = inAlbum(x);
        return el('button', { type: 'button', onclick: () => { album = x.id; sel.clear(); saveAlbumUI(); } },
          list[0] ? el('img', { src: list[0].thumb, alt: '' }) : el('i'), el('b', { textContent: x.name }), el('span', { textContent: count(list.length) }));
      }), el('button', { type: 'button', className: 'new', textContent: '+ New album', onclick: newAlbum })),
      el('div', { className: 'bar' }, el('h2', { textContent: 'All photos' }), el('span', { textContent: count(photos.length) })));
  }
  $('#strip').prepend(box);
}
const albumStrip = strip;
strip = () => { albumStrip(); albumView(); };
const albumLeft = leftUI;
leftUI = () => { albumLeft(); albumView(); };
