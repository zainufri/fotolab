// Auto-save video: klip + grading + trim + posisi disimpan di IndexedDB (satu draft).
// Foto sudah disimpan sendiri lewat DB.put; di sini hanya ditambah ingatan foto terakhir.
const FILE_KEY = 'draft:file', STATE_KEY = 'draft:state';
const dbPut = DB.put;
let draft = null;      // state terakhir yang tersimpan (tanpa file)
let restoring = false, lastSaved = '', queue = Promise.resolve();

// tulis berurutan, supaya file lama tidak menimpa yang baru
const enqueue = fn => queue = queue.then(fn).catch(e => toast(`Auto-save failed: ${e?.message || 'storage is full'}`));

function saveDraft(active = true) {
  if (!vid || restoring) return queue;
  const state = { item: structuredClone(vid.item), in: vid.in, out: vid.out, duration: vid.el.duration, time: vexp ? vid.in : vid.el.currentTime, muted: vid.muted, active };
  const json = JSON.stringify(state);
  if (json === lastSaved) return queue;
  lastSaved = json; draft = state;
  return enqueue(() => dbPut('blobs', state, STATE_KEY));
}
function dropDraft() {
  draft = null; lastSaved = '';
  enqueue(async () => { await DB.del('blobs', STATE_KEY); await DB.del('blobs', FILE_KEY); });
}
// changed() dan record() memanggil DB.put; untuk video arahkan ke draft
DB.put = (s, v, k) => v?.video ? (vid?.item === v ? saveDraft() : Promise.resolve()) : dbPut(s, v, k);

const hasWork = d => d && (d.item.edit.history.length > 1 || d.in > 0 || d.out < d.duration);
const rawOpenVideo = openVideo;

// saved = state yang mau dipulihkan ke klip ini
async function loadClip(file, saved) {
  const before_ = vid?.url;
  restoring = true;
  try {
    await rawOpenVideo(file);
    if (!vid || vid.url === before_) return false; // gagal dibuka
    if (saved) {
      const { id, created, edit, albums: a, thumb } = saved.item;
      Object.assign(cur, { id, created, albums: a, thumb, edit: structuredClone(edit) });
      vid.in = saved.in; vid.out = Math.min(saved.out, vid.el.duration);
      vid.el.currentTime = Math.min(saved.time, vid.el.duration);
      setMute(saved.muted); syncTrim(); panel(); render();
    }
    return true;
  } finally { restoring = false; }
}

openVideo = async file => {
  if (vexp) return;
  saveDraft(); await queue;
  const stored = draft && await DB.get('blobs', FILE_KEY);
  const sameFile = stored && stored.file.name === file.name && stored.file.size === file.size;
  if (!sameFile && hasWork(draft) && !await ask(`Replace the auto-saved edit of ${draft.item.name}? Only one video is kept.`)) return;
  const saved = sameFile ? draft : null; // klip yang sama dipilih lagi: lanjutkan gradingnya
  if (!await loadClip(file, saved)) return;
  const id = cur.id;
  lastSaved = ''; saveDraft();
  if (!sameFile) enqueue(async () => {
    try { await dbPut('blobs', { id, file }, FILE_KEY); toast('Video auto-saved'); }
    catch { await DB.del('blobs', FILE_KEY); toast('Video too large to auto-save. Keep this tab open.'); }
  });
};

async function resumeDraft() {
  await queue;
  const rec = await DB.get('blobs', FILE_KEY);
  if (!draft || rec?.id !== draft.item.id) return false;
  const ok = await loadClip(rec.file, draft);
  if (ok) { lastSaved = ''; saveDraft(); }
  return ok;
}

// pindah ke foto = video tetap tersimpan, bisa dilanjutkan dari filmstrip
const rawClose = closeVideo;
closeVideo = () => { commitNow(); snapVideo(); saveDraft(false); rawClose(); };

const rawStrip = strip;
strip = () => {
  rawStrip();
  const item = vid?.item || draft?.item;
  if (item) $('#strip').append(videoTile(item));
};

// Kartu video di filmstrip & galeri. Ditambahkan paling akhir supaya urutan .th foto tidak bergeser.
function videoTile(item) {
  const img = el('img', { alt: item.name }), r = item.w / item.h;
  const t = el('div', { className: 'th vth' + (vid ? ' on' : ''), title: item.name, tabIndex: 0, role: 'button', ariaLabel: 'Resume video ' + item.name }, img, el('span', { textContent: '▶ Video' }));
  const ratio = v => { t.style.setProperty('--r', v); img.style.aspectRatio = v; };
  ratio(r); img.onload = () => ratio(img.naturalWidth / img.naturalHeight);
  if (item.thumb) img.src = item.thumb;
  if (vsel) t.classList.add('sel');
  const pickIt = () => { vsel = !vsel; strip(); };
  t.append(el('button', { className: 'del', innerHTML: svg('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'), title: 'Delete video', ariaLabel: 'Delete ' + item.name, onclick: e => { e.stopPropagation(); removePhotos([], true); } }),
    el('button', { className: 'tick', textContent: vsel ? '✓' : '', title: 'Select video', ariaLabel: 'Select ' + item.name, onclick: e => { e.stopPropagation(); pickIt(); } }));
  t.onclick = async e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || selecting || (inGallery() && (sel.size || vsel))) return pickIt();
    setMode('edit');
    if (vid) render(); else if (!await resumeDraft()) return toast('The saved video is no longer available');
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

// dipanggil app.js setelah daftar foto dimuat
window.startSession = async () => {
  try {
    draft = await DB.get('blobs', STATE_KEY) || null;
    if (draft && (draft.active || !photos.length) && await resumeDraft()) { setMode('gal'); strip(); return toast('Video restored. Tap Edit to continue.'); }
  } catch (e) { toast('Couldn’t restore the video: ' + e.message); }
  strip();
  let last; try { last = localStorage.getItem('lastPhoto'); } catch {}
  const p = photos.find(q => q.id === last) || photos.at(-1);
  if (p) open(p);
};

// simpan posisi & trim secara berkala dan saat aplikasi ditinggalkan
const rawTrim = syncTrim;
syncTrim = () => { rawTrim(); saveDraft(); };
setInterval(() => saveDraft(), 3000);
const saveNow = () => { commitNow(); saveDraft(); };
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => document.hidden && saveNow());
