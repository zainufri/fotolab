// Ikon tab, mode galeri, pilih banyak + tempel preset, tekan lama = foto asli
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  Light: ['Light', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'],
  Color: ['Color', 'M12 3s7 7 7 11a7 7 0 0 1-14 0c0-4 7-11 7-11z'],
  Effects: ['Effects', 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z'],
  Detail: ['Detail', 'M12 4l9 16H3z'],
  Optics: ['Optics', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'],
  Mask: ['Mask', 'M4 4h16v16H4zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'],
  Point: ['Point', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4'],
  Heal: ['Heal', 'M4 15L15 4l5 5L9 20zM10 10l4 4'],
  Crop: ['Crop', 'M7 2v15h15M2 7h15v15']
};
const iconPanel = panel;
panel = () => { iconPanel(); [...$('#tabs').children].forEach(b => { const [name, d] = ICON[b.textContent] || []; if (d) b.innerHTML = svg(d) + name; }); };

let toastT;
const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 2500); };
const chosen = () => photos.filter(p => sel.has(p.id));
async function refreshThumb(p) {
  const img = new Image(); img.src = await thumbOfEdit(p); await img.decode();
  const s = 800 / Math.max(img.width, img.height), c = el('canvas', { width: img.width*s, height: img.height*s });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); p.thumb = c.toDataURL('image/jpeg', .8); await DB.put('photos', p);
}
let busy = false;
async function applyMany(data, label) { // ke semua foto tercentang, kalau tidak ada: foto aktif
  const list = sel.size ? chosen() : cur ? [cur] : [];
  if (busy || !list.length) return;
  busy = true;
  const failed = []; // satu foto bermasalah tidak menghentikan yang lain
  try {
    for (const [i, p] of list.entries()) {
      toast(`Applying ${i+1} of ${list.length}`);
      try {
        if (!p.video && !(await DB.get('blobs', p.blobId))) throw new Error('original file is missing, import it again');
        await applyTo(p, data, label); await refreshThumb(p);
      } catch (e) { failed.push(`${p.name} (${e.message})`); }
    }
    sel.clear(); selecting = false; panel(); strip();
    const done = list.length - failed.length;
    if (failed.length) ask(`Applied to ${done} of ${list.length} photos. Failed: ${failed.join(', ')}`);
    else toast(`${label} applied to ${list.length} ${list.length > 1 ? 'photos' : 'photo'}`);
  } finally { busy = false; }
}
paste = async () => {
  if (!clip) return toast('Copy settings from a photo first');
  await applyMany(clip, 'Paste');
};
const copy = async () => { if (!cur && !sel.size) return; await copySettings(); bar(); if (clip) toast('Copied. Select the target photos, then tap Paste.'); };

let anchor = null;
function toggle(p, range) {
  const list = visible(), a = list.indexOf(anchor), b = list.indexOf(p);
  if (range && a >= 0) list.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(q => sel.add(q.id));
  else sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id);
  anchor = p; strip();
}
let vsel = new Set(), clips = []; // video tercentang; daftar klip (diisi autosave.js)
const videoItem = () => vid?.item || clips[0]?.item;
function bar() {
  const p = chosen().length, n = p + vsel.size; $('#bar').hidden = !n;
  $('#bar').replaceChildren(el('b', { textContent: `${n} selected` }),
    ...(p === 1 ? [btn('Copy', copy)] : []), ...(p && clip ? [btn('Paste', () => paste())] : []),
    ...(n ? [btn('Save', () => $('#export').click())] : []), btn('Delete', () => removePhotos(chosen(), [...vsel])),
    btn('All', () => { visible().forEach(q => sel.add(q.id)); visibleClips().forEach(c => vsel.add(c.item.id)); strip(); }),
    btn('Cancel', () => { sel.clear(); vsel.clear(); selecting = false; strip(); cullUI(); }));
}
/* ---------- Hapus satu atau banyak foto ---------- */
async function removePhotos(list, ids = []) {
  const videos = clips.filter(c => ids.includes(c.item.id)).map(c => c.item), all = [...list, ...videos];
  if (!all.length || !await ask(all.length > 1 ? `Delete ${all.length} items?` : `Delete ${all[0].name}?`)) return;
  // selesaikan simpan yang tertunda dulu, supaya foto terhapus tidak tertulis lagi
  commitNow(); flush(); clearTimeout(snapT); snapT = 0;
  const lost = list.includes(cur) || !!(cur?.video && ids.includes(cur.id));
  for (const { id } of videos) { if (vid?.item.id === id) closeVideo(); dropClip(id); vsel.delete(id); }
  for (const p of list) {
    await DB.del('photos', p.id); photos = photos.filter(q => q !== p); sel.delete(p.id);
    if (!photos.some(q => q.blobId === p.blobId)) await DB.del('blobs', p.blobId);
  }
  if (!sel.size) selecting = false;
  if (lost) {
    cur = null; document.body.classList.remove('has'); panel();
    const next = visible()[0] || photos[0]; if (next) await open(next); else if (clips[0]) await openClip(clips[0].item.id);
  }
  strip(); cullUI();
}
remove = () => removePhotos(sel.size || vsel.size ? chosen() : cur ? [cur] : [], [...vsel]);

const baseStrip = strip;
strip = () => {
  baseStrip();
  const list = visible();
  document.querySelectorAll('.th').forEach((t, i) => {
    const p = list[i];
    t.onclick = e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || selecting || (mode === 'gal' && (sel.size || vsel.size))) return toggle(p, e.shiftKey);
      setMode('edit'); open(p);
    };
    t.append(el('button', { className: 'del', innerHTML: svg('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'), title: 'Delete photo', ariaLabel: 'Delete ' + p.name, onclick: e => { e.stopPropagation(); removePhotos([p]); } }));
    t.append(el('button', { className: 'tick', textContent: sel.has(p.id) ? '✓' : '', title: 'Select photo', ariaLabel: 'Select ' + p.name, onclick: e => { e.stopPropagation(); toggle(p, e.shiftKey); } }));
  });
  bar();
};

let mode = 'edit';
function setMode(m) {
  mode = m; document.body.classList.toggle('gal', m === 'gal');
  $('#mGal').classList.toggle('on', m === 'gal'); $('#mEdit').classList.toggle('on', m === 'edit');
  if (m === 'edit') render();
}
const shutMenu = () => { if (!roomy.matches) document.body.classList.add('noL'); };
$('#mEdit').onclick = () => { setMode('edit'); strip(); shutMenu(); };
$('#mGal').onclick = () => { snap(); setMode('gal'); strip(); shutMenu(); };

// Tekan lama pada foto = lihat asli, lepas = kembali
let hold, holding = false, from, splitDrag = false, wasSplit = false, downAt = 0;
const release = () => { clearTimeout(hold); splitDrag = false; if (holding) { holding = false; $('#orig').hidden = true; setBefore(false); } };
const far = e => from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10;
view.addEventListener('pointerdown', e => {
  release(); if (!cur || pick || e.button) return;
  from = [e.clientX, e.clientY]; wasSplit = split; downAt = e.timeStamp; view.setPointerCapture(e.pointerId);
  hold = setTimeout(() => { holding = true; $('#orig').hidden = false; setBefore(true); }, 300);
});
view.addEventListener('pointermove', e => {
  if (!holding && far(e)) clearTimeout(hold);
  if (holding && far(e) && !tooling()) { // tekan lama lalu geser = split before / after
    holding = false; splitDrag = true; split = true; beforeKey = ''; $('#orig').hidden = true; setBefore(false);
  }
  if (splitDrag) slide(e);
});
view.addEventListener('pointerup', e => { if (wasSplit && !splitDrag && !far(e) && e.timeStamp - downAt < 300) { split = false; render(); } });
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => view.addEventListener(t, release));
view.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', release);
addEventListener('keydown', e => { if (e.key === 'Escape' && (sel.size || vsel.size) && !document.querySelector('dialog[open]')) { sel.clear(); vsel.clear(); strip(); } });

document.body.classList.add('noL'); setMode('gal'); // aplikasi dibuka di galeri
/* ---------- Pengganti UI bawaan perangkat ---------- */
window.alert = m => toast(m);
// ask(pesan) -> true/false; ask(pesan, nilaiAwal) -> teks/null
function ask(message, value) {
  return new Promise(ok => {
    const text = value !== undefined, input = el('input', { type: 'text', value: value || '', ariaLabel: message });
    const done = yes => { d.close(); d.remove(); ok(text ? (yes ? input.value.trim() : null) : yes); };
    const d = el('dialog', { oncancel: e => { e.preventDefault(); done(false); } }, el('p', { textContent: message }), ...(text ? [input] : []),
      el('menu', {}, btn('Cancel', () => done(false)), btn('OK', () => done(true), true)));
    input.onkeydown = e => { if (e.key === 'Enter') done(true); };
    document.body.append(d); d.showModal();
  });
}

let pop = null;
const closePop = () => { pop?.remove(); pop = null; };
function dropdown(sel_) {
  sel_.hidden = true;
  const b = el('button', { type: 'button', className: 'dd', ariaHasPopup: 'listbox' });
  const label = () => b.textContent = sel_.selectedOptions[0]?.textContent || '';
  label(); sel_.after(b); sel_.addEventListener('change', label);
  b.onclick = () => {
    if (pop) return closePop();
    pop = el('div', { className: 'pop', role: 'listbox' }, ...[...sel_.options].map(o => el('button', { type: 'button', role: 'option', textContent: o.textContent, className: o.selected ? 'on' : '',
      onclick: () => { closePop(); sel_.value = o.value; sel_.dispatchEvent(new Event('change')); } })));
    (b.closest('dialog') || document.body).append(pop);
    const r = b.getBoundingClientRect(), h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
    pop.querySelector('.on')?.focus();
  };
}
const enhance = () => document.querySelectorAll('select:not([hidden])').forEach(dropdown);
new MutationObserver(enhance).observe(document.body, { childList: true, subtree: true }); enhance();
addEventListener('pointerdown', e => { if (pop && !e.target.closest('.pop,.dd,#snapBtn')) closePop(); }, true);
addEventListener('keydown', e => { if (pop && e.key === 'Escape') { e.preventDefault(); closePop(); } }, true);
addEventListener('resize', closePop);

/* ---------- Shortcut snapshot di toolbar ---------- */
$('#snapBtn').onclick = () => {
  if (pop) return closePop();
  if (!cur) return;
  const snaps = cur.edit.snapshots ||= [];
  const item = (textContent, fn) => el('button', { type: 'button', textContent, onclick: () => { closePop(); fn(); } });
  pop = el('div', { className: 'pop' },
    item('+ Save snapshot', () => {
      commitNow();
      let n = snaps.length + 1; while (snaps.some(s => s.name === `Snapshot ${n}`)) n++;
      snaps.push({ name: `Snapshot ${n}`, s: core(cur.edit) }); baseChanged(); leftUI(); toast(`Saved Snapshot ${n}`);
    }),
    ...snaps.map(s => item(s.name, () => { commitNow(); restore(s.s); record(cur, 'Snapshot: ' + s.name); toast(`Applied ${s.name}`); })));
  document.body.append(pop);
  const r = $('#snapBtn').getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = (r.bottom + pop.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - pop.offsetHeight - 6) : r.bottom + 6) + 'px';
};

const tip = el('div', { id: 'tip', hidden: true }); document.body.append(tip);
addEventListener('pointerover', e => {
  const t = e.target.closest?.('[title],[data-tip]'); tip.hidden = true;
  if (!t) return;
  if (t.title) { t.dataset.tip = t.title; if (!t.ariaLabel && !t.textContent.trim()) t.ariaLabel = t.title; t.removeAttribute('title'); }
  if (e.pointerType !== 'mouse') return;
  tip.textContent = t.dataset.tip; tip.hidden = false;
  const r = t.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(r.left, innerWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = (r.bottom + tip.offsetHeight + 8 > innerHeight ? r.top - tip.offsetHeight - 6 : r.bottom + 6) + 'px';
});
addEventListener('pointerdown', () => tip.hidden = true, true);

/* ---------- Thumbnail mengikuti editan ---------- */
let snapT = 0;
const paintRender = render;
function snap() {
  clearTimeout(snapT); snapT = 0;
  const p = cur; if (!p || !view.width) return;
  engine.ov = -1; draw(p.edit);
  const k = Math.min(1, 800 / Math.max(view.width, view.height)), c = el('canvas', { width: view.width*k, height: view.height*k });
  c.getContext('2d').drawImage(view, 0, 0, c.width, c.height);
  paintRender();
  const url = c.toDataURL('image/jpeg', .8); if (url === p.thumb) return;
  p.thumb = url; DB.put('photos', p);
  const img = document.querySelectorAll('.th img')[visible().indexOf(p)]; if (img) img.src = url;
}
render = () => { paintRender(); clearTimeout(snapT); snapT = setTimeout(snap, 500); };
const thumbOpen = open;
open = p => { if (snapT) snap(); if (p !== cur) split = false; return thumbOpen(p); };
