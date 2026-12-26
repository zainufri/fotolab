// Auto-save video: tiap klip menyimpan file, grading + trim + posisi, dan hasil stabilizer di IndexedDB.
// Foto sudah disimpan sendiri lewat DB.put; di sini hanya ditambah ingatan foto terakhir.
const key = (kind, id) => `clip:${kind}:${id}`;
const dbPut = DB.put, files = new Map(); // File per klip; tetap ada di sesi ini walau penyimpanan penuh
let stabT = 0, restoring = false, lastSaved = '', switching = false, queue = Promise.resolve();

// tulis berurutan, supaya file lama tidak menimpa yang baru
const enqueue = fn => queue = queue.then(fn).catch(e => toast(`Auto-save failed: ${e?.message || 'storage is full'}`));
const clipOf = id => clips.find(c => c.item.id === id);

function saveDraft(active = true) {
  const old = vid && !restoring && clipOf(vid.item.id);
  if (!old) return queue;
  const state = { item: structuredClone(vid.item), size: old.size, in: vid.in, out: vid.out, duration: vid.el.duration, time: vexp ? vid.in : vid.el.currentTime, muted: vid.muted, active };
  const json = JSON.stringify(state);
  if (json === lastSaved) return queue;
  lastSaved = json; clips[clips.indexOf(old)] = state;
  return enqueue(() => dbPut('blobs', state, key('state', state.item.id)));
}
function dropClip(id) {
  clips = clips.filter(c => c.item.id !== id); files.delete(id); lastSaved = '';
  enqueue(async () => { for (const kind of ['state', 'file', 'stab']) await DB.del('blobs', key(kind, id)); });
}
function saveStab() { // hanya ditulis saat berubah, bukan tiap 3 detik
  clearTimeout(stabT);
  if (!vid?.stab || restoring) return;
  const { C, W, H, fps, total, tracked } = vid.stab, id = vid.item.id, rec = { id, C, W, H, fps, total, tracked, opt: { ...stabOpt } };
  enqueue(() => dbPut('blobs', rec, key('stab', id)));
}
keepStab = () => { clearTimeout(stabT); stabT = setTimeout(saveStab, 300); };
// changed() dan record() memanggil DB.put; untuk video simpan ke klipnya
DB.put = (s, v, k) => v?.video ? (vid?.item === v ? saveDraft() : Promise.resolve()) : dbPut(s, v, k);

const rawOpenVideo = openVideo;

// saved = state yang mau dipulihkan ke klip ini
async function loadClip(file, saved) {
  restoring = true;
  try {
    await rawOpenVideo(file);
    if (!vid) return false; // gagal dibuka
    const { id, created, edit, albums: a, thumb } = saved.item;
    Object.assign(cur, { id, created, albums: a, thumb, edit: structuredClone(edit) });
    if (!cur.edit.history.length) record(cur, 'Original');
    vid.in = saved.in; vid.out = Math.min(saved.out, vid.el.duration);
    vid.el.currentTime = Math.min(saved.time, vid.el.duration);
    const rec = await DB.get('blobs', key('stab', id));
    if (rec) { // tidak perlu Analyze ulang
      const { C, W, H, fps, total, tracked, opt } = rec;
      vid.stab = { C, W, H, fps, total, tracked }; Object.assign(stabOpt, opt); resolveStab();
    }
    setMute(saved.muted); syncTrim(); panel(); render();
    return true;
  } finally { restoring = false; }
}

async function openClip(id) {
  if (vexp || switching) return false;
  if (vid?.item.id === id) return true;
  const saved = clipOf(id);
  if (!saved) return false;
  switching = true;
  try {
    const file = files.get(id) || (await DB.get('blobs', key('file', id)))?.file;
    if (!file) { toast(`${saved.item.name} is no longer available. Import it again.`); return false; }
    if (vid) closeVideo(); // simpan klip sebelumnya sebelum diganti
    if (!await loadClip(file, clipOf(id))) return false;
    lastSaved = ''; saveDraft(); strip();
    return true;
  } finally { switching = false; }
}

// baca ukuran, durasi, dan thumbnail tanpa membuka klip di pemutar
async function videoInfo(file) {
  const v = el('video', { preload: 'auto', muted: true, playsInline: true, className: 'vsrc' }), url = URL.createObjectURL(file);
  v.setAttribute('playsinline', '');
  const wait = type => Promise.race([once(v, type), new Promise((_, no) => setTimeout(() => no(new Error('it took too long to load')), 15000))]);
  try {
    document.body.append(v);
    const meta = wait('loadedmetadata'); v.src = url; v.load(); await meta;
    if (!v.videoWidth) throw new Error('no video track found');
    if (!isFinite(v.duration)) { const s = wait('seeked'); v.currentTime = 1e9; await s; }
    const s = wait('seeked'); v.currentTime = Math.min(.1, v.duration / 2); await s;
    if (v.readyState < 2) await wait('loadeddata');
    const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight)), c = el('canvas', { width: v.videoWidth*k, height: v.videoHeight*k });
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return { w: v.videoWidth, h: v.videoHeight, duration: v.duration, thumb: c.toDataURL('image/jpeg', .8) };
  } finally { v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(url); }
}

// impor satu atau banyak video sekaligus, lalu buka yang pertama
let adding = Promise.resolve();
const addVideos = list => adding = adding.then(() => importVideos(list)).catch(e => toast('Couldn’t import: ' + e.message));
async function importVideos(list) {
  if (vexp || !list.length) return;
  let first, added = 0;
  const failed = [], unsaved = [];
  for (const [i, file] of list.entries()) {
    toast(list.length > 1 ? `Adding video ${i+1} of ${list.length}` : 'Loading video…');
    const same = clips.find(c => c.item.name === file.name && c.size === file.size);
    if (same) { files.set(same.item.id, file); first ||= same.item.id; continue; }
    let info;
    try { info = await videoInfo(file); } catch (e) { failed.push(`${file.name} (${e.message})`); continue; }
    const id = uid(), { w, h, duration, thumb } = info;
    const item = { id, video: true, name: file.name, type: file.type, w, h, thumb, created: Date.now(), edit: newEdit(), albums: album ? [album] : [], virtual: false };
    const state = { item, size: file.size, in: 0, out: duration, duration, time: 0, muted: false, active: false };
    clips.push(state); files.set(id, file); first ||= id; added++; strip();
    await enqueue(async () => {
      try { await dbPut('blobs', { id, file }, key('file', id)); await dbPut('blobs', state, key('state', id)); }
      catch { unsaved.push(file.name); await DB.del('blobs', key('file', id)); }
    });
  }
  if (first) { if (vid?.item.id === first) setMode('edit'); else await openClip(first); setMode('edit'); }
  strip();
  if (failed.length) ask(`Couldn’t open: ${failed.join(', ')}`);
  if (unsaved.length) toast(`Storage is full. Not auto-saved: ${unsaved.join(', ')}. Keep this tab open.`);
  else if (added) toast(added > 1 ? `${added} videos imported` : 'Video auto-saved');
}
openVideo = file => addVideos([file]);

// pindah ke foto = video tetap tersimpan, bisa dilanjutkan dari filmstrip
const rawClose = closeVideo;
closeVideo = () => { commitNow(); snapVideo(); saveStab(); saveDraft(false); rawClose(); };

const rawStrip = strip;
strip = () => {
  rawStrip();
  const vids = visibleClips();
  $('#strip').append(...vids.map(c => videoTile(vid?.item.id === c.item.id ? vid.item : c.item)));
  // urutan campuran foto + video diatur lewat CSS order, urutan DOM foto tetap (dipakai kode lain)
  const tiles = [...$('#strip').querySelectorAll(':scope > .th')], photoList = visible();
  const list = tiles.map((t, i) => ({ t, item: i < photoList.length ? photoList[i] : vids[i - photoList.length].item }));
  list.forEach(x => x.t.dataset.id = x.item.id);
  list.sort((a, b) => bySort(a.item, b.item)).forEach((x, i) => x.t.style.order = i + 1);
};

// Kartu video di filmstrip & galeri. Ditambahkan paling akhir supaya urutan .th foto tidak bergeser.
function videoTile(item) {
  const img = el('img', { alt: item.name }), r = item.w / item.h;
  const t = el('div', { className: 'th vth' + (vid?.item.id === item.id ? ' on' : ''), title: item.name, tabIndex: 0, role: 'button', ariaLabel: 'Resume video ' + item.name }, img, el('span', { textContent: '▶ Video' }));
  const ratio = v => { t.style.setProperty('--r', v); img.style.aspectRatio = v; };
  ratio(r); img.onload = () => ratio(img.naturalWidth / img.naturalHeight);
  if (item.thumb) img.src = item.thumb;
  if (vsel.has(item.id)) t.classList.add('sel');
  const pickIt = () => { vsel.delete(item.id) || vsel.add(item.id); strip(); };
  t.append(el('button', { className: 'del', innerHTML: svg('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'), title: 'Delete video', ariaLabel: 'Delete ' + item.name, onclick: e => { e.stopPropagation(); removePhotos([], [item.id]); } }),
    el('button', { className: 'tick', textContent: vsel.has(item.id) ? '✓' : '', title: 'Select video', ariaLabel: 'Select ' + item.name, onclick: e => { e.stopPropagation(); pickIt(); } }));
  t.onclick = async e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || selecting || (inGallery() && (sel.size || vsel.size))) return pickIt();
    setMode('edit');
    if (vid?.item.id === item.id) render(); else await openClip(item.id);
    strip();
  };
  t.onkeydown = e => { if (e.key === 'Enter' && e.target === t) t.click(); };
  return t;
}

const rawOpen = open;
open = p => {
  if (!p.video) try { localStorage.setItem('lastPhoto', p.id); } catch {}
  return rawOpen(p);
};

// draft satu video dari versi lama dipindahkan ke daftar klip
async function migrate() {
  const state = await DB.get('blobs', 'draft:state');
  if (!state) return;
  const file = await DB.get('blobs', 'draft:file'), stab = await DB.get('blobs', 'draft:stab'), id = state.item.id;
  if (file?.id === id) {
    await dbPut('blobs', file, key('file', id));
    await dbPut('blobs', { ...state, size: file.file.size }, key('state', id));
    if (stab?.id === id) await dbPut('blobs', stab, key('stab', id));
  }
  for (const k of ['draft:state', 'draft:file', 'draft:stab']) await DB.del('blobs', k);
}
// dipanggil app.js setelah daftar foto dimuat
window.startSession = async () => {
  try {
    await migrate();
    const keys = (await DB.keys('blobs')).filter(k => String(k).startsWith('clip:state:'));
    clips = (await Promise.all(keys.map(k => DB.get('blobs', k)))).sort((a, b) => a.item.created - b.item.created);
    const last = clips.find(c => c.active) || (!photos.length && clips[0]);
    if (last && await openClip(last.item.id)) { setMode('gal'); strip(); return toast('Video restored. Tap Edit to continue.'); }
  } catch (e) { toast('Couldn’t restore the videos: ' + e.message); }
  strip();
  let last; try { last = localStorage.getItem('lastPhoto'); } catch {}
  const p = photos.find(q => q.id === last) || photos.at(-1);
  if (p) open(p);
};

// simpan posisi & trim secara berkala dan saat aplikasi ditinggalkan
const rawTrim = syncTrim;
syncTrim = () => { rawTrim(); saveDraft(); };
setInterval(() => saveDraft(), 3000);
const saveNow = () => { commitNow(); saveStab(); saveDraft(); };
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => document.hidden && saveNow());
