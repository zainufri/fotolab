// Culling, album, copy/paste/sync, preset, history, snapshot
// Salin/sync per item: [nama, kunci slider, field utuh, jenis retouch]
const COPY = [
  ['Light', 'Light', [['Tone', 'exposure contrast highlights shadows whites blacks'], ['Tone curve', '', 'curves']]],
  ['Color', 'Color', [['White balance', 'temp tint vibrance saturation'],
    ['Color mixer / B&W', 'bw ' + [0,1,2,3,4,5,6,7].map(i => `h${i} s${i} l${i} bw${i}`).join(' ')],
    ['Skin tone', 'skL skSh skMid skHi skC skH skA'],
    ['Point color', 'phue psat plum prange', 'point'],
    ['Color grading', 'gblend gbal ' + [0,1,2,3].map(i => `g${i}h g${i}s g${i}l`).join(' ')],
    ['Calibration', 'cst rh rs gh gs bh bs'], ['LUT', 'lutamt', 'lutId']]],
  ['Effects', 'Effects', [['Presence', 'texture clarity dehaze'], ['Sharpening', 'sharp srad sdetail smask'], ['Noise reduction', 'nrl nrc'],
    ['Vignette', 'vignette vmid vround vfeather vhi vx vy vmode'], ['Grain', 'grain gsize grough gcolor gunif'],
    ['Glow & lens', 'bloom halation halhue halsat gthresh gspread ca'], ['Mirror & kaleidoscope', 'mirror kal']]],
  ['Crop', 'Crop', [['Crop & straighten', '', 'crop'], ['Perspective', '', 'quad'],
    ['Transform', 'distortion vertical horizontal rotate aspect scale offx offy defringe'], ['Fisheye & lens', 'fisheye dist2 dfill']]],
  ['Retouch', 'Heal', [['Healing', '', '', 'healing'], ['Skin', '', '', 'skin'], ['Teeth', '', '', 'teeth'], ['Reshape', '', '', 'reshape']]],
  ['Mask', 'Mask', [['All masks', '', 'masks'], ['Control points', '', 'upoints']]]
];
const COPY_ITEMS = COPY.flatMap(c => c[2]);
const healType = h => h.mode === 'patch' ? 'patch' // khusus fotonya sendiri: tidak ikut copy/sync/preset
  : h.mode === 'teeth' ? 'teeth' : /^(push|slim|bloat)$/.test(h.mode) ? 'reshape' : !h.mode || h.mode === 'fill' || h.mode === 'heal2' ? 'healing' : 'skin';
const extract = (e, names) => COPY_ITEMS.filter(i => names.includes(i[0])).reduce((o, [, keys, field, type]) => {
  for (const k of (keys || '').split(' ').filter(Boolean)) o.adj[k] = e.adj[k] ?? DEF[k] ?? 0;
  if (field) o.other[field] = structuredClone(e[field] ?? null);
  if (type) {
    (o.other.healTypes ||= []).push(type);
    (o.other.heals ||= []).push(...structuredClone((e.heals || []).filter(h => healType(h) === type)));
  }
  return o;
}, { adj: {}, other: {} });
const core = e => { const { history, snapshots, hi, ...s } = e; return structuredClone(s); };
const MAX_HISTORY = 40;
const NAMES = { halhue: 'Halation color', halsat: 'Halation color', temp: 'Temp', tint: 'Tint', exposure: 'Exposure', sharp: 'Sharpening', nrl: 'Noise', nrc: 'Color noise', vmid: 'Vignette', vround: 'Vignette', vfeather: 'Vignette', gsize: 'Grain', grough: 'Grain', ca: 'Aberration', lutamt: 'LUT', gblend: 'Blending', gbal: 'Balance', kal: 'Kaleidoscope' };
const PARTS = { upoints: 'Control point', masks: 'Mask', heals: 'Heal', crop: 'Crop', curves: 'Curve', point: 'Point color', quad: 'Perspective', lutId: 'LUT' };
function labelOf(a, b) {
  const n = Object.keys(PARTS).filter(k => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)).map(k => PARTS[k]);
  for (const k in b.adj) if (b.adj[k] !== (a.adj[k] ?? DEF[k] ?? 0)) n.push(NAMES[k] || k[0].toUpperCase() + k.slice(1));
  return [...new Set(n)].slice(0, 2).join(', ') || 'Edit';
}
const activeAt = e => Math.min(e.hi ?? e.history.length - 1, e.history.length - 1);
function record(p, label) {
  const e = p.edit, h = e.history, i = activeAt(e), last = h[i]?.s, s = core(e);
  if (JSON.stringify(last) === JSON.stringify(s)) return;
  h.splice(i + 1); // edit dari checkpoint lama membuang "masa depan"
  h.push({ t: Date.now(), label: label || (last ? labelOf(last, s) : 'Original'), s });
  if (h.length > MAX_HISTORY) h.splice(1, 1); // index 0 (Original) dipertahankan
  e.hi = h.length - 1;
  DB.put('photos', p); if (p === cur) leftUI();
}
const applyTo = async (p, clip, label) => {
  const { healTypes, ...other } = structuredClone(clip.other);
  if (healTypes) { // hanya ganti jenis retouch yang dipilih; sisanya milik foto tujuan tetap
    other.heals = [...(p.edit.heals || []).filter(h => !healTypes.includes(healType(h))), ...other.heals].sort((a, b) => (b.mode === 'auto') - (a.mode === 'auto'));
  }
  Object.assign(p.edit.adj, clip.adj); Object.assign(p.edit, other); record(p, label); await DB.put('photos', p);
};
let ht, clip = null, albums = [], presets = [], album = null, sel = new Set(), selecting = false, autoBtn = false, caps = false;
const filter = { flag: '', star: 0, color: '' };
const baseChanged = changed;
let waiting = null, held = false;
function commitNow(label) { clearTimeout(ht); const p = waiting; waiting = null; if (p) record(p, label); }
const later = () => { clearTimeout(ht); ht = setTimeout(() => held ? later() : commitNow(), 700); };
changed = () => { baseChanged(); if (waiting && waiting !== cur) commitNow(); waiting = cur; later(); };
addEventListener('pointerdown', () => held = true, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = false; if (waiting) setTimeout(commitNow); }, true);
const restore = s => { Object.assign(cur.edit, { point: null, crop: null, quad: null, lutId: null, upoints: null }, structuredClone(s)); baseChanged(); panel(); };
function jump(i) {
  if (!cur) return;
  commitNow();
  const h = cur.edit.history; if (!h[i]) return;
  cur.edit.hi = i; restore(h[i].s); flush();
}
const step = d => { commitNow(); if (cur) jump(activeAt(cur.edit) + d); };

function choose(title) {
  return new Promise(ok => {
    const box = (checked, label) => el('input', { type: 'checkbox', checked, ariaLabel: label });
    const cats = COPY.map(([name, icon, items]) => {
      const on = !['Crop', 'Retouch', 'Mask'].includes(name);
      const all = box(on, 'All ' + name), count = el('small'), mark = el('b', { textContent: '+' });
      const boxes = items.map(([n]) => Object.assign(box(on, n), { value: n }));
      const list = el('div', { hidden: true }, ...items.map(([n], i) => el('label', { className: 'ci' }, el('span', { textContent: n }), boxes[i])));
      const head = el('button', { type: 'button', className: 'cx', ariaExpanded: 'false' });
      head.innerHTML = svg(ICON[icon][1]);
      head.append(el('span', { textContent: name }), count, mark);
      head.onclick = () => { list.hidden = !list.hidden; head.ariaExpanded = String(!list.hidden); mark.textContent = list.hidden ? '+' : '−'; };
      const sync = () => {
        const n = boxes.filter(x => x.checked).length;
        all.checked = n === boxes.length; all.indeterminate = n > 0 && n < boxes.length; count.textContent = `${n}/${boxes.length}`;
      };
      all.onchange = () => { boxes.forEach(x => x.checked = all.checked); update(); };
      boxes.forEach(x => x.onchange = () => update());
      return { boxes, sync, node: el('div', { className: 'cc' }, el('div', { className: 'ch' }, head, all), list) };
    });
    const picked = () => cats.flatMap(c => c.boxes).filter(x => x.checked).map(x => x.value);
    const done = el('button', { type: 'button', className: 'go', onclick: () => d.close('ok') });
    const update = () => {
      cats.forEach(c => c.sync());
      const n = picked().length;
      done.disabled = !n; done.textContent = n ? `${title.startsWith('Sync') ? 'Sync' : title.startsWith('Save') ? 'Save' : 'Copy'} ${n} items` : 'Nothing selected';
    };
    const d = el('dialog', { id: 'copydlg' }, el('h3', { textContent: title }), el('div', { className: 'cl' }, ...cats.map(c => c.node)),
      el('div', { className: 'cf' }, el('button', { type: 'button', textContent: 'Cancel', onclick: () => d.close() }), done));
    d.onclose = () => { ok(d.returnValue ? picked() : null); d.remove(); };
    update(); document.body.append(d); d.showModal();
  });
}
async function copySettings() { // satu foto dicentang = itu sumbernya
  const src = sel.size === 1 ? chosen()[0] : cur, g = src && await choose('Copy settings'); if (g) clip = extract(src.edit, g);
}
async function paste() { if (cur && clip) { await applyTo(cur, clip, 'Paste'); render(); panel(); } }
async function sync() {
  const targets = photos.filter(p => sel.has(p.id) && p !== cur);
  if (!cur || !targets.length) return alert('Select target photos first (tick them or Ctrl/⌘+click).');
  const g = await choose(`Sync to ${targets.length} photos`); if (!g) return;
  const c = extract(cur.edit, g); for (const p of targets) await applyTo(p, c, 'Sync');
}

/* ---------- Culling & filmstrip ---------- */
// Urutan galeri & filmstrip; berlaku untuk foto dan video
const SORTS = [['old', 'Oldest'], ['new', 'Newest'], ['name', 'Name'], ['type', 'Type']];
let sortBy = 'old';
try { const s = localStorage.getItem('fotolab-sort'); if (SORTS.some(x => x[0] === s)) sortBy = s; } catch {}
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const ext = i => i.name.includes('.') ? i.name.split('.').pop().toLowerCase() : i.type || '';
const bySort = (a, b) => sortBy === 'name' ? byName(a, b) || a.created - b.created
  : sortBy === 'type' ? (!!a.video - !!b.video) || ext(a).localeCompare(ext(b)) || byName(a, b)
  : sortBy === 'new' ? b.created - a.created : a.created - b.created;
function setSort(v) { sortBy = v; try { localStorage.setItem('fotolab-sort', v); } catch {} strip(); }
// video ikut filter album (clips diisi autosave.js)
const visibleClips = () => clips.filter(c => !album || c.item.albums?.includes(album));
const visible = () => photos.filter(p => (!album || p.albums.includes(album)) && (!filter.flag || (p.flag || 'U') === filter.flag) && (p.rating || 0) >= filter.star && (!filter.color || p.color === filter.color)).sort(bySort);
const HEX = { 6: '#e55', 7: '#ec4', 8: '#5c5', 9: '#58e' };
function mark(k, v) {
  if (!cur) return;
  const list = visible(), i = list.indexOf(cur);
  cur[k] = v; DB.put('photos', cur);
  const next = (autoBtn || caps) && list[i+1];
  if (next) open(next); else strip();
}
strip = () => {
  const pickOf = (key, opts) => el('select', { onchange: e => { filter[key] = key === 'star' ? +e.target.value : e.target.value; strip(); } }, ...opts.map(([v, t]) => el('option', { value: v, textContent: t, selected: String(filter[key]) === String(v) })));
  const bar = el('div', { id: 'filter' }, pickOf('flag', [['','All flags'],['P','Pick'],['X','Reject'],['U','Unflagged']]),
    pickOf('star', [0,1,2,3,4,5].map(n => [n, '★ ≥ '+n])), pickOf('color', [['','All colors'],['6','Red'],['7','Yellow'],['8','Green'],['9','Blue']]),
    el('select', { ariaLabel: 'Sort by', title: 'Sort by', onchange: e => setSort(e.target.value) }, ...SORTS.map(([v, t]) => el('option', { value: v, textContent: t, selected: v === sortBy }))));
  $('#strip').replaceChildren(bar, ...visible().map(p => {
    const t = el('div', { className: 'th' + (p === cur ? ' on' : '') + (sel.has(p.id) ? ' sel' : ''), title: p.name, onclick: e => {
      if (selecting || e.ctrlKey || e.metaKey) { sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); strip(); } else open(p);
    } }, el('img', { src: p.thumb, alt: p.name }), el('span', { textContent: (p.flag === 'P' ? '⚑' : p.flag === 'X' ? '✕' : '') + '★'.repeat(p.rating || 0) + (p.virtual ? ' VC' : '') }));
    if (p.color) t.style.borderBottomColor = HEX[p.color];
    return t;
  }));
};
async function thumbOfEdit(p) {
  const bmp = await decode(await DB.get('blobs', p.blobId)), c = el('canvas'), ex = new Engine(c), s = Math.min(1, 1200/Math.max(bmp.width, bmp.height));
  ex.setImage(bmp, bmp.width*s, bmp.height*s); bmp.close(); ex.render(p.edit, makeLut(p.edit.curves));
  const url = c.toDataURL('image/jpeg', .9); ex.destroy(); return url;
}
async function compare() {
  const other = photos.find(p => sel.has(p.id) && p !== cur) || visible()[visible().indexOf(cur)+1];
  if (!cur || !other) return alert('Select another photo to compare.');
  const d = el('dialog', { className: 'cmp' }, el('div', {}, ...await Promise.all([cur, other].map(async p => el('img', { src: await thumbOfEdit(p) })))), btn('Close', () => d.close()));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
const cullUI = () => $('#cull').replaceChildren(
  btn('⚑ Pick', () => mark('flag', 'P')), btn('✕', () => mark('flag', 'X')), btn('Unflag', () => mark('flag', 'U')),
  ...[0,1,2,3,4,5].map(n => btn(n ? n+'★' : '0★', () => mark('rating', n))),
  ...Object.entries(HEX).map(([k, c]) => { const b = btn('●', () => mark('color', cur?.color === k ? '' : k)); b.style.color = c; return b; }),
  btn('Auto-advance', () => { autoBtn = !autoBtn; cullUI(); }, autoBtn || caps),
  btn('Select', () => { selecting = !selecting; if (!selecting) sel.clear(); cullUI(); strip(); }, selecting),
  btn('Compare', compare), btn('Sync', sync),
  btn('Virtual copy', () => cur && virtualCopy()), btn('Delete', () => cur && remove()));

/* ---------- Panel kiri: album, preset, snapshot, history ---------- */
async function toggleAlbum(a) {
  const list = sel.size ? photos.filter(p => sel.has(p.id)) : cur ? [cur] : [];
  const has = list.every(p => p.albums.includes(a.id));
  for (const p of list) { p.albums = p.albums.filter(i => i !== a.id); if (!has) p.albums.push(a.id); await DB.put('photos', p); }
  strip(); leftUI();
}
const addRow = (label, fn) => { const b = btn(label, fn); b.dataset.add = '1'; return b; };
async function addPreset(p) { p.id = uid(); await DB.put('presets', p); presets.push(p); leftUI(); }

/* ---------- Menu preset: timpa, ganti nama, ekspor, hapus ---------- */
// item apa saja yang tersimpan di preset, supaya "timpa" menyimpan bagian yang sama
const partsOf = ({ adj, other }) => COPY_ITEMS.filter(([, keys, field, type]) =>
  type ? other.healTypes?.includes(type) : field ? field in other : keys.split(' ').some(k => k in adj)).map(i => i[0]);
async function savePreset(p) { await DB.put('presets', p); leftUI(); }
async function overwritePreset(p) {
  const src = sel.size === 1 ? chosen()[0] : cur;
  if (!src) return toast('Open a photo first');
  if (!await ask(`Overwrite “${p.name}” with the settings of ${src.name}?`)) return;
  p.data = extract(src.edit, partsOf(p.data)); await savePreset(p); toast(`${p.name} updated`);
}
async function renamePreset(p) {
  const name = await ask('Preset name', p.name);
  if (name) { p.name = name; await savePreset(p); }
}
async function deletePreset(p) {
  if (!await ask(`Delete ${p.name}?`)) return;
  await DB.del('presets', p.id); presets.splice(presets.indexOf(p), 1); leftUI();
}
function exportPreset(p) {
  el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ name: p.name, data: p.data })], { type: 'application/json' })), download: p.name + '.json' }).click();
}
function presetMenu(p, anchor) {
  closePop();
  const item = (textContent, fn) => el('button', { type: 'button', role: 'menuitem', textContent, onclick: () => { closePop(); fn(p); } });
  pop = el('div', { className: 'pop', role: 'menu' },
    item('Overwrite', overwritePreset), item('Rename', renamePreset), item('Export', exportPreset), item('Delete', deletePreset));
  document.body.append(pop);
  const r = anchor.getBoundingClientRect(), h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
}
function leftUI() {
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    try {
      const j = JSON.parse(await file.files[0].text()); if (!j.name || !j.data?.adj || !j.data?.other) throw 0;
      await addPreset({ name: j.name, data: j.data });
    } catch { alert('Invalid preset file.'); }
  } });
  const act = (path, label, fn) => el('button', { className: 'act', innerHTML: svg(path), title: label, ariaLabel: label, onclick: fn });
  const item = (main, ...acts) => el('div', { className: 'item' }, main, ...acts);
  const TRASH = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', PLUS = 'M12 5v14M5 12h14', MINUS = 'M5 12h14';
  const more = p => el('button', { type: 'button', className: 'act more', textContent: '⋯', title: `Edit ${p.name}`, ariaLabel: `Edit ${p.name}`, ariaHasPopup: 'menu', onclick: e => presetMenu(p, e.currentTarget) });
  const del = (store, list, x) => act(TRASH, `Delete ${x.name}`, async () => { if (!await ask(`Delete ${x.name}?`)) return; await DB.del(store, x.id); list.splice(list.indexOf(x), 1); if (album === x.id) album = null; strip(); leftUI(); });
  const snaps = cur?.edit.snapshots || [];
  $('#left').replaceChildren(
    sec('Album', btn('All photos', () => { album = null; strip(); leftUI(); }, !album),
      ...albums.map(a => item(btn(a.name, () => { album = a.id; strip(); leftUI(); }, album === a.id), act(cur?.albums.includes(a.id) ? MINUS : PLUS, cur?.albums.includes(a.id) ? 'Remove from album' : 'Add to album', () => toggleAlbum(a)), act('M4 20h4L19 9l-4-4L4 16z', 'Rename album', () => renameAlbum(a)), act(TRASH, `Delete ${a.name}`, () => deleteAlbum(a)))),
      addRow('+ Album', async () => { const name = await ask('Album name', ''); if (!name) return; const a = { id: uid(), name }; await DB.put('albums', a); albums.push(a); leftUI(); })),
    sec('Preset', ...presets.map(p => item(btn(p.name, async () => {
      if (sel.size) await applyMany(p.data, 'Preset '+p.name);
      else if (cur) { await applyTo(cur, p.data, 'Preset '+p.name); render(); panel(); }
    }), more(p))),
      el('div', { className: 'item two' }, btn('+ Preset', async () => { const g = cur && await choose('Save preset'), name = g && await ask('Preset name', ''); if (name) addPreset({ name, data: extract(cur.edit, g) }); }), btn('Load preset', () => file.click())), file),
    sec('Snapshot',
      ...(snaps.length ? [] : [el('p', { className: 'note', textContent: 'Save the current look to return to it later.' })]),
      ...snaps.map(s => item(btn(s.name, () => { commitNow(); restore(s.s); record(cur, 'Snapshot: ' + s.name); toast(`Applied ${s.name}`); }),
        act(TRASH, `Delete ${s.name}`, async () => { if (!await ask(`Delete ${s.name}?`)) return; snaps.splice(snaps.indexOf(s), 1); baseChanged(); leftUI(); }))),
      addRow('+ Snapshot', async () => { const name = cur && await ask('Snapshot name', `Snapshot ${snaps.length + 1}`); if (name) { snaps.push({ name, s: core(cur.edit) }); baseChanged(); leftUI(); } })),
    sec('History', ...(cur?.edit.history || []).map((h, i) => {
      const now = activeAt(cur.edit), b = btn(`${h.label} · ${new Date(h.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, () => jump(i), i === now);
      if (i > now) b.classList.add('future');
      return b;
    }).reverse()));
  const u = $('#undo'), r = $('#redo');
  if (u && cur) { u.disabled = activeAt(cur.edit) <= 0; r.disabled = activeAt(cur.edit) >= cur.edit.history.length - 1; }
}
const basePanel = panel;
panel = () => { basePanel(); leftUI(); render(); };
const baseOpen = open;
open = async p => { if (p !== cur) { T.ratio = 0; T.flip = false; editPts = false; } T.source = T.offset = null; T.mask = 0; await baseOpen(p); if (cur === p && !p.edit.history.length) record(p, 'Original'); };
addEventListener('keydown', e => {
  const c = e.getModifierState?.('CapsLock'); if (c !== caps) { caps = c; cullUI(); }
  if (e.target.matches('input:not([type=range]),select') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && 'cv'.includes(k)) { e.preventDefault(); return k === 'c' ? copySettings() : paste(); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ('pxu'.includes(k) && k.length === 1) mark('flag', k.toUpperCase());
  else if (/^[0-5]$/.test(k)) mark('rating', +k);
  else if (/^[6-9]$/.test(k)) mark('color', k);
});
addEventListener('DOMContentLoaded', async () => { albums = await DB.all('albums'); presets = await DB.all('presets'); cullUI(); leftUI(); });
