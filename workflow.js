// Culling, album, copy/paste/sync, preset, history, snapshot
const GROUPS = {
  Light: 'exposure contrast highlights shadows whites blacks', Effects: 'texture clarity dehaze vignette grain',
  Color: 'gblend gbal temp tint vibrance saturation bw phue psat plum prange ' + [0,1,2,3,4,5,6,7].map(i => `h${i} s${i} l${i} bw${i}`).join(' ') + ' ' + [0,1,2,3].map(i => `g${i}h g${i}s g${i}l`).join(' '),
  Detail: 'sharp srad sdetail smask nrl nrc', Optics: 'distortion vertical horizontal rotate aspect scale offx offy defringe cst rh rs gh gs bh bs',
  Curves: 'curves', PointColor: 'point', Masks: 'masks', Heals: 'heals', Crop: 'crop', Perspective: 'quad'
};
const WHOLE = ['Curves','PointColor','Masks','Heals','Crop','Perspective'];
const extract = (e, groups) => groups.reduce((o, g) => {
  if (WHOLE.includes(g)) o.other[GROUPS[g]] = structuredClone(e[GROUPS[g]]);
  else for (const k of GROUPS[g].split(' ')) o.adj[k] = e.adj[k] ?? DEF[k] ?? 0;
  return o;
}, { adj: {}, other: {} });
const core = e => { const { history, snapshots, hi, ...s } = e; return structuredClone(s); };
const MAX_HISTORY = 40;
const NAMES = { temp: 'Temp', tint: 'Tint', exposure: 'Exposure', sharp: 'Sharpening', nrl: 'Noise', nrc: 'Color noise', vmid: 'Vignette', vround: 'Vignette', vfeather: 'Vignette', gsize: 'Grain', grough: 'Grain', ca: 'Aberration', lutamt: 'LUT', gblend: 'Blending', gbal: 'Balance', kal: 'Kaleidoscope' };
const PARTS = { masks: 'Mask', heals: 'Heal', crop: 'Crop', curves: 'Curve', point: 'Point color', quad: 'Perspective', lutId: 'LUT' };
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
const applyTo = async (p, clip, label) => { Object.assign(p.edit.adj, clip.adj); Object.assign(p.edit, structuredClone(clip.other)); record(p, label); await DB.put('photos', p); };
let ht, clip = null, albums = [], presets = [], album = null, sel = new Set(), selecting = false, autoBtn = false, caps = false;
const filter = { flag: '', star: 0, color: '' };
const baseChanged = changed;
let waiting = null, held = false;
function commitNow(label) { clearTimeout(ht); const p = waiting; waiting = null; if (p) record(p, label); }
const later = () => { clearTimeout(ht); ht = setTimeout(() => held ? later() : commitNow(), 700); };
changed = () => { baseChanged(); if (waiting && waiting !== cur) commitNow(); waiting = cur; later(); };
addEventListener('pointerdown', () => held = true, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = false; if (waiting) setTimeout(commitNow); }, true);
const restore = s => { Object.assign(cur.edit, { point: null, crop: null, quad: null, lutId: null }, structuredClone(s)); baseChanged(); panel(); };
function jump(i) {
  if (!cur) return;
  commitNow();
  const h = cur.edit.history; if (!h[i]) return;
  cur.edit.hi = i; restore(h[i].s); flush();
}
const step = d => { commitNow(); if (cur) jump(activeAt(cur.edit) + d); };

// Saat salin/sync, area (crop, mask, upright) ikut tercentang bila foto sumbernya memang punya
const hasArea = k => !!{ Crop: cur?.edit.crop, Masks: cur?.edit.masks.length, Perspective: cur?.edit.quad }[k];
function choose(title, areas) {
  return new Promise(ok => {
    const d = el('dialog', {}, el('b', { textContent: title }), ...Object.keys(GROUPS).map(k => el('label', {}, el('span', {}, el('input', { type: 'checkbox', value: k, checked: ['Masks','Heals','Crop','Perspective'].includes(k) ? !!areas && hasArea(k) : true }), ' '+k))));
    d.append(row(btn('Cancel', () => d.close()), btn('OK', () => d.close('ok'))));
    d.onclose = () => { ok(d.returnValue ? [...d.querySelectorAll(':checked')].map(i => i.value) : null); d.remove(); };
    document.body.append(d); d.showModal();
  });
}
async function copySettings() { const g = cur && await choose('Copy settings', true); if (g) clip = extract(cur.edit, g); }
async function paste() { if (cur && clip) { await applyTo(cur, clip, 'Paste'); render(); panel(); } }
async function sync() {
  const targets = photos.filter(p => sel.has(p.id) && p !== cur);
  if (!cur || !targets.length) return alert('Select target photos first (tick them or Ctrl/⌘+click).');
  const g = await choose(`Sync to ${targets.length} photos`, true); if (!g) return;
  const c = extract(cur.edit, g); for (const p of targets) await applyTo(p, c, 'Sync');
}

/* ---------- Culling & filmstrip ---------- */
const visible = () => photos.filter(p => (!album || p.albums.includes(album)) && (!filter.flag || (p.flag || 'U') === filter.flag) && (p.rating || 0) >= filter.star && (!filter.color || p.color === filter.color));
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
    pickOf('star', [0,1,2,3,4,5].map(n => [n, '★ ≥ '+n])), pickOf('color', [['','All colors'],['6','Red'],['7','Yellow'],['8','Green'],['9','Blue']]));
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
  btn('Compare', compare), btn('Copy', copySettings), btn('Paste', paste), btn('Sync', sync),
  btn('Virtual copy', () => cur && virtualCopy()), btn('Delete', () => cur && remove()));

/* ---------- Panel kiri: album, preset, snapshot, history ---------- */
async function toggleAlbum(a) {
  const list = sel.size ? photos.filter(p => sel.has(p.id)) : cur ? [cur] : [];
  const has = list.every(p => p.albums.includes(a.id));
  for (const p of list) { p.albums = p.albums.filter(i => i !== a.id); if (!has) p.albums.push(a.id); await DB.put('photos', p); }
  strip(); leftUI();
}
async function addPreset(p) { p.id = uid(); await DB.put('presets', p); presets.push(p); leftUI(); }
function leftUI() {
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    try {
      const j = JSON.parse(await file.files[0].text()); if (!j.name || !j.data?.adj || !j.data?.other) throw 0;
      await addPreset({ name: j.name, data: j.data });
    } catch { alert('Invalid preset file.'); }
  } });
  const exportPreset = p => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ name: p.name, data: p.data })], { type: 'application/json' })), download: p.name+'.json' }); a.click(); };
  const act = (path, label, fn) => el('button', { className: 'act', innerHTML: svg(path), title: label, ariaLabel: label, onclick: fn });
  const item = (main, ...acts) => el('div', { className: 'item' }, main, ...acts);
  const TRASH = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', PLUS = 'M12 5v14M5 12h14', MINUS = 'M5 12h14', DOWN = 'M12 4v11M7 10l5 5 5-5M5 20h14';
  const del = (store, list, x) => act(TRASH, `Delete ${x.name}`, async () => { if (!await ask(`Delete ${x.name}?`)) return; await DB.del(store, x.id); list.splice(list.indexOf(x), 1); if (album === x.id) album = null; strip(); leftUI(); });
  const snaps = cur?.edit.snapshots || [];
  $('#left').replaceChildren(
    sec('Album', btn('All photos', () => { album = null; strip(); leftUI(); }, !album),
      ...albums.map(a => item(btn(a.name, () => { album = a.id; strip(); leftUI(); }, album === a.id), act(cur?.albums.includes(a.id) ? MINUS : PLUS, cur?.albums.includes(a.id) ? 'Remove from album' : 'Add to album', () => toggleAlbum(a)), del('albums', albums, a))),
      btn('+ Album', async () => { const name = await ask('Album name', ''); if (!name) return; const a = { id: uid(), name }; await DB.put('albums', a); albums.push(a); leftUI(); })),
    sec('Preset', ...presets.map(p => item(btn(p.name, async () => { if (cur) { await applyTo(cur, p.data, 'Preset '+p.name); render(); panel(); } }), act(DOWN, 'Export preset', () => exportPreset(p)), del('presets', presets, p))),
      el('div', { className: 'item two' }, btn('Save', async () => { const g = cur && await choose('Save preset'), name = g && await ask('Preset name', ''); if (name) addPreset({ name, data: extract(cur.edit, g) }); }), btn('Import', () => file.click())), file),
    sec('Snapshot',
      ...(snaps.length ? [] : [el('p', { className: 'note', textContent: 'Save the current look to return to it later.' })]),
      ...snaps.map(s => item(btn(s.name, () => { commitNow(); restore(s.s); record(cur, 'Snapshot: ' + s.name); toast(`Applied ${s.name}`); }),
        act(TRASH, `Delete ${s.name}`, async () => { if (!await ask(`Delete ${s.name}?`)) return; snaps.splice(snaps.indexOf(s), 1); baseChanged(); leftUI(); }))),
      btn('+ Snapshot', async () => { const name = cur && await ask('Snapshot name', `Snapshot ${snaps.length + 1}`); if (name) { snaps.push({ name, s: core(cur.edit) }); baseChanged(); leftUI(); } })),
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
