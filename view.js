// Split before/after, zoom 1:1, dan pola nama saat ekspor
let split = false, at_ = .5, beforeKey = '';
const orig_ = el('canvas', { id: 'orig2', hidden: true }), og2 = orig_.getContext('2d');
const wipe = el('div', { id: 'wipe', hidden: true, role: 'slider', ariaLabel: 'Before and after divider', tabIndex: 0 }, el('i', { textContent: '‹ ›' }));
stage.insertBefore(orig_, ov); stage.append(wipe);
const splitOn = () => split && !!cur && !tooling() && !pick;
function layoutWipe() {
  const on = splitOn(); orig_.hidden = wipe.hidden = !on; if (!on) return;
  Object.assign(orig_.style, { left: view.offsetLeft+'px', top: view.offsetTop+'px', width: view.offsetWidth+'px', height: view.offsetHeight+'px', transform: view.style.transform });
  const s = stage.getBoundingClientRect(), r = view.getBoundingClientRect(), x = s.left + s.width*at_;
  wipe.style.left = s.width*at_ + 'px';
  orig_.style.clipPath = `inset(0 ${(1 - Math.min(1, Math.max(0, (x - r.left)/r.width)))*100}% 0 0)`;
}
function paintBefore() {
  if (!splitOn()) return layoutWipe();
  const was = before; before = true; const e = shown(); before = was;
  const key = cur.id + JSON.stringify([e.crop, e.quad, e.adj]);
  if (key !== beforeKey) {
    beforeKey = key; engine.ov = -1; draw(e);
    orig_.width = view.width; orig_.height = view.height; og2.drawImage(view, 0, 0);
    draw(shown());
  }
  layoutWipe();
}
const splitRender = render;
render = () => { splitRender(); requestAnimationFrame(() => requestAnimationFrame(paintBefore)); };
const splitPlace = place; place = () => { splitPlace(); layoutWipe(); };
const slide = e => { const s = stage.getBoundingClientRect(); at_ = Math.min(.98, Math.max(.02, (e.clientX - s.left)/s.width)); layoutWipe(); };
wipe.onpointerdown = e => { e.stopPropagation(); wipe.setPointerCapture(e.pointerId); slide(e); };
wipe.onpointermove = e => { if (wipe.hasPointerCapture(e.pointerId)) slide(e); };
wipe.onkeydown = e => { const d = { ArrowLeft: -.02, ArrowRight: .02 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); at_ = Math.min(.98, Math.max(.02, at_ + d)); layoutWipe(); } };
new ResizeObserver(layoutWipe).observe(stage);
const splitBtn = zb('zsplit', 'Split before / after', ico('M4 5h16v14H4zM12 2v20'), () => { split = !split; splitBtn.classList.toggle('on', split); beforeKey = ''; render(); });
zoombar.append(zb('z1', 'Actual pixels (100%)', '1:1', () => cur && zoomTo(view.width / (view.offsetWidth * devicePixelRatio))), splitBtn);

/* ---------- Pola nama file ---------- */
const pattern = el('input', { type: 'text', id: 'pattern' }), sample = el('p', { className: 'note' });
try { pattern.value = localStorage.getItem('fotolab-pattern') || '{name}-edit'; } catch { pattern.value = '{name}-edit'; }
$('#dlg menu').before(el('label', {}, 'File name. Tokens: {name} {date} {album} {seq:001}', pattern), sample);
const albumName = p => (albums.find(a => a.id === album && p.albums.includes(a.id)) || albums.find(a => p.albums.includes(a.id)))?.name || '';
function fillName(p, i, date) {
  const base = p.name.replace(/\.\w+$/, '');
  const out = pattern.value.replace(/\{(name|date|tanggal|album|namaalbum|seq|urutan)(?::(\d+))?\}/gi, (_, k, pad) => {
    k = k.toLowerCase();
    if (k === 'name') return base;
    if (k === 'date' || k === 'tanggal') return date;
    if (k === 'album' || k === 'namaalbum') return albumName(p);
    return String(i + 1).padStart(pad ? pad.length : 1, '0');
  });
  return out.replace(/[\\/:*?"<>|]+/g, '-').replace(/([_ -])[_ -]+/g, '$1').replace(/^[_ .-]+|[_ .-]+$/g, '') || base;
}
async function exportName(p, i) { // tanggal dari EXIF, cadangan: tanggal file
  const f = await DB.get('blobs', p.blobId);
  const m = (await f.slice(0, 131072).text()).match(/((?:19|20)\d\d):([01]\d):([0-3]\d) \d\d:\d\d:\d\d/);
  const d = new Date(f.lastModified || p.created), pad = n => String(n).padStart(2, '0');
  return fillName(p, i, m ? m.slice(1, 4).join('-') : `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`);
}
const preview = () => { const p = sel.size ? chosen()[0] : cur; if (p) exportName(p, 0).then(n => sample.textContent = 'Example: ' + n + '.' + $('#fmt').value.split('/')[1].replace('jpeg', 'jpg')); };
pattern.oninput = () => { try { localStorage.setItem('fotolab-pattern', pattern.value); } catch {} preview(); };
$('#export').addEventListener('click', preview); $('#fmt').addEventListener('change', preview);
