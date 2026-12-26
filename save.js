/* Kartu simpan untuk foto & video: pilihan tombol, rename, dan tambahan nama */
const readOpt = (k, def) => { try { return { ...def, ...JSON.parse(localStorage.getItem(k)) }; } catch { return { ...def }; } };
const writeOpt = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const NAME_DEF = { rename: false, text: '', edit: true, date: false, album: false, num: false };
const oldPattern = (() => { try { return localStorage.getItem('fotolab-pattern'); } catch { return null; } })(); // pola lama dibawa sekali
const fromOld = oldPattern === null ? NAME_DEF : { ...NAME_DEF, edit: /edit/i.test(oldPattern), date: /\{(date|tanggal)/i.test(oldPattern), album: /album/i.test(oldPattern), num: /\{(seq|urutan)/i.test(oldPattern) };
const nameOpt = { photo: readOpt('torro-name-photo', fromOld), video: readOpt('torro-name-video', NAME_DEF) };
const photoOpt = readOpt('torro-save-photo', { type: 'image/jpeg', q: 92, long: 0 });
const videoOpt = readOpt('torro-save-video', { res: touch ? 1920 : 4096, rate: .2 });

const albumName = p => (albums.find(a => a.id === album && p.albums.includes(a.id)) || albums.find(a => p.albums.includes(a.id)))?.name || '';
const dayOf = t => { const d = new Date(t), pad = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function buildName(o, p, date, i, many) {
  const base = p.name.replace(/\.\w+$/, ''), custom = o.rename && o.text.trim();
  const parts = [custom || base, o.edit && 'edit', o.date && date, o.album && albumName(p), (o.num || (custom && many)) && String(i + 1).padStart(2, '0')];
  return parts.filter(Boolean).join('-').replace(/[\\/:*?"<>|]+/g, '-').replace(/^[ .-]+|[ .-]+$/g, '') || base;
}
async function photoDate(p) { // tanggal dari EXIF, cadangan: tanggal file
  const f = await DB.get('blobs', p.blobId);
  const m = f && (await f.slice(0, 131072).text()).match(/((?:19|20)\d\d):([01]\d):([0-3]\d) \d\d:\d\d:\d\d/);
  return m ? m.slice(1, 4).join('-') : dayOf(f?.lastModified || p.created);
}
async function videoDate(p) {
  const f = files.get(p.id) || (await DB.get('blobs', key('file', p.id)))?.file;
  return dayOf(f?.lastModified || p.created);
}
const exportName = async (p, i, many) => buildName(nameOpt.photo, p, await photoDate(p), i, many);

/* ---------- Komponen ---------- */
const svNote = text => el('p', { className: 'sv-note', textContent: text });
const svPart = (title, ...kids) => el('div', { className: 'sv-part' }, el('h4', { textContent: title }), ...kids);
const svTap = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });
function svSeg(label, options, value, pick) {
  const box = el('div', { className: 'seg', role: 'group', ariaLabel: label });
  const paint = v => box.replaceChildren(...options.map(([val, text]) => {
    const b = svTap(text, () => { paint(val); pick(val); box.querySelector('.on')?.focus(); }, val === v ? 'on' : '');
    b.ariaPressed = val === v; return b;
  }));
  paint(value); return box;
}
// items = klip/foto yang disimpan; ext() = akhiran file saat ini
function namePart(kind, items, dateOf, ext) {
  const o = nameOpt[kind], many = items.length > 1;
  const input = el('input', { type: 'text', value: o.text, placeholder: 'New name', ariaLabel: 'New file name', maxLength: 80 });
  const mode = svSeg('File name', [[false, 'Original name'], [true, 'Rename']], o.rename, v => { o.rename = v; update(); if (v) input.focus(); });
  const chips = el('div', { className: 'sv-chips' }), list = el('div', { className: 'sv-preview' });
  let run = 0;
  async function update() {
    writeOpt('torro-name-' + kind, o);
    input.hidden = !o.rename;
    chips.replaceChildren(...[['edit', 'Edit'], ['date', 'Date'], ['album', 'Album'], ['num', 'Number']].map(([k, label]) => {
      const locked = k === 'num' && o.rename && !!o.text.trim() && many, on = locked || o[k]; // nama sama butuh nomor
      const b = svTap((on ? '✓ ' : '+ ') + label, () => { o[k] = !o[k]; update(); }, on ? 'on' : '');
      b.ariaPressed = !!on; b.disabled = locked; return b;
    }));
    const mine = ++run;
    const names = await Promise.all(items.slice(0, 2).map(async (p, i) => buildName(o, p, await dateOf(p), i, many) + '.' + ext()));
    if (mine !== run) return;
    list.replaceChildren(svNote('Preview'), ...names.map(n => el('span', { textContent: n })), ...(items.length > 2 ? [svNote(`and ${items.length - 2} more`)] : []));
  }
  input.oninput = () => { o.text = input.value; update(); };
  input.onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
  update();
  return { node: svPart('File name', mode, input, svNote('Add after the name'), chips, list), update };
}
const svHead = (title, sub) => el('div', {}, el('h3', { textContent: title }), svNote(sub));

/* ---------- Kartu foto ---------- */
const saveDlg = $('#dlg'), saveForm = saveDlg.querySelector('form');
saveDlg.className = 'sv';
function openPhotoSave() {
  const items = sel.size ? chosen() : cur && !cur.video ? [cur] : [];
  if (!items.length || saveDlg.open) return;
  const o = photoOpt, save = () => writeOpt('torro-save-photo', o);
  const ext = () => o.type.split('/')[1].replace('jpeg', 'jpg');
  const naming = namePart('photo', items, photoDate, ext);
  const hint = svNote(''), out = el('output'), slider = el('input', { type: 'range', min: 40, max: 100, value: o.q, ariaLabel: 'Quality' });
  const quality = svPart('Quality', out, slider);
  const format = () => {
    hint.textContent = { 'image/jpeg': 'Opens everywhere. Best for sharing.', 'image/png': 'No quality loss, much larger files.', 'image/webp': 'Smaller files, some old apps can’t open it.' }[o.type];
    quality.hidden = o.type === 'image/png'; out.textContent = o.q;
  };
  slider.oninput = () => { o.q = +slider.value; out.textContent = o.q; save(); };
  format();
  const label = items.length > 1 ? `Save ${items.length} photos` : 'Save photo';
  saveForm.replaceChildren(svHead(label, 'Originals stay untouched.'),
    svPart('Format', svSeg('Format', [['image/jpeg', 'JPEG'], ['image/png', 'PNG'], ['image/webp', 'WebP']], o.type, v => { o.type = v; save(); format(); naming.update(); }), hint),
    svPart('Longest side', svSeg('Longest side', [[0, 'Full'], [2048, '2048 px'], [1080, '1080 px']], o.long, v => { o.long = v; save(); })),
    quality, naming.node,
    el('menu', {}, el('button', { value: 'no', textContent: 'Cancel' }), el('button', { value: 'ok', textContent: label, className: 'on' })));
  saveDlg.returnValue = ''; saveDlg.showModal();
}
