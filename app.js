const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const touch = matchMedia('(pointer:coarse)').matches;
const DEF = { srad: 25, sdetail: 25, prange: 30 };
// Slot masks/heals/crop/history/snapshots/rating dipakai Tahap 2
const newEdit = () => ({ v: 1, adj: { ...DEF }, curves: { rgb: [[0,0],[1,1]], r: [[0,0],[1,1]], g: [[0,0],[1,1]], b: [[0,0],[1,1]] }, point: null, masks: [], heals: [], crop: null, history: [], snapshots: [], rating: 0 });

let photos = [], cur = null, engine, before = false, pick = null, tab = 'Light', chan = 'rgb', raf = 0, saveT, dirty = null, token = 0;
const view = $('#view');

/* ---------- Tone curve (monotone cubic) ---------- */
function spline(p) {
  const n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  const m = p.map((_, i) => !i ? d[0] : i === n-1 ? d[n-2] : d[i-1]*d[i] <= 0 ? 0 : 2 / (1/d[i-1] + 1/d[i]));
  return x => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n-1][0]) return p[n-1][1];
    let i = 0; while (x > p[i+1][0]) i++;
    const h = p[i+1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t*t, t3 = t2*t;
    const y = (2*t3-3*t2+1)*p[i][1] + (t3-2*t2+t)*h*m[i] + (-2*t3+3*t2)*p[i+1][1] + (t3-t2)*h*m[i+1];
    return Math.min(1, Math.max(0, y));
  };
}
function makeLut(c) {
  const all = spline(c.rgb), ch = [c.r, c.g, c.b].map(spline), out = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) { ch.forEach((f, k) => out[i*4+k] = Math.round(f(all(i/255))*255)); out[i*4+3] = 255; }
  return out;
}

/* ---------- Render, histogram, simpan ---------- */
let shown = () => before ? { ...newEdit(), crop: cur.edit.crop, adj: { ...DEF, ...Object.fromEntries('distortion vertical horizontal rotate aspect scale offx offy dist2 dfill fisheye'.split(' ').map(k => [k, cur.edit.adj[k]])) } } : cur.edit;
const draw = e => engine.render(e, makeLut(e.curves));
function render() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!cur) return; draw(shown()); histogram(); }); }
const hc = el('canvas', { width: 160, height: 100 }), hx = hc.getContext('2d', { willReadFrequently: true });
function histogram() {
  // membaca piksel dari GPU itu mahal: lewati kalau panel Histogram tertutup
  const box = $('#histoBox');
  if (box && !box.open) return;
  hx.drawImage(view, 0, 0, 160, 100);
  const d = hx.getImageData(0, 0, 160, 100).data, bins = [0,1,2].map(() => new Array(256).fill(0));
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) bins[k][d[i+k]]++;
  const g = $('#histo').getContext('2d'), max = Math.max(...bins.flatMap(b => b.slice(2, 254))) || 1;
  g.clearRect(0, 0, 256, 70); const lt = document.documentElement.classList.contains('light'); g.globalCompositeOperation = lt ? 'multiply' : 'lighter';
  bins.forEach((b, k) => { g.fillStyle = (lt ? ['#f3a6a6','#a6dca6','#a6bdf0'] : ['#a33','#3a3','#36c'])[k]; b.forEach((n, x) => { const h = Math.min(70, n/max*70); g.fillRect(x, 70-h, 1, h); }); });
}
function flush() { clearTimeout(saveT); if (dirty) { DB.put('photos', dirty).catch(e => alert('Couldn’t save: ' + e?.message)); dirty = null; } }
function changed() { dirty = cur; clearTimeout(saveT); saveT = setTimeout(flush, 400); render(); }

/* ---------- Kontrol UI ---------- */
function slider(key, label, min = -100, max = 100) {
  const a = cur.edit.adj, fmt = () => key === 'exposure' ? ((a[key]||0)/100).toFixed(2) : Math.round(a[key]||0);
  const out = el('output', { value: fmt() });
  const inp = el('input', { type: 'range', min, max, value: a[key] || 0 });
  const set = v => { a[key] = v; inp.value = v; out.value = fmt(); changed(); };
  inp.oninput = () => set(+inp.value);
  const name = el('span', { textContent: label, title: 'Double-click to reset', ondblclick: () => set(DEF[key] || 0) });
  return el('div', { className: 'sl' }, name, out, inp);
}
const sec = (title, ...kids) => el('details', { open: true }, el('summary', { textContent: title }), ...kids);
const many = list => list.map(s => slider(...s));
const COLORS = ['Red','Orange','Yellow','Green','Aqua','Blue','Purple','Magenta'];

function curveUI() { // SVG: garis vektor, tetap tajam di layar apa pun dan ukuran berapa pun
  const NS = 'http://www.w3.org/2000/svg', PAD = 14, S = 256, BOX = S + 2*PAD; // PAD: titik di sudut tidak terpotong
  const node = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const c = node('svg', { id: 'curve', viewBox: `${-PAD} ${-PAD} ${BOX} ${BOX}`, role: 'img', 'aria-label': 'Tone curve' });
  const grid = node('path', { class: 'grid', d: `M0 0H${S}V${S}H0zM64 0V${S}M128 0V${S}M192 0V${S}M0 64H${S}M0 128H${S}M0 192H${S}` });
  const base = node('path', { class: 'base', d: `M0 ${S}L${S} 0` });
  const line = node('path', { class: 'line' }), dots = node('g', {});
  c.append(grid, base, line, dots);
  let drag = -1, off = [0, 0], tapped = null, last = 0;
  const pts = () => cur.edit.curves[chan];
  const paint = () => {
    c.dataset.chan = chan;
    const f = spline(pts()), xs = [...Array(513).keys()].map(i => i / 512).concat(pts().map(p => p[0])).sort((a, b) => a - b);
    line.setAttribute('d', 'M' + xs.map(x => `${(x*S).toFixed(2)} ${(S - f(x)*S).toFixed(2)}`).join('L'));
    dots.replaceChildren(...pts().map((p, i) => node('circle', { cx: p[0]*S, cy: S - p[1]*S, r: i === drag ? 9 : 7, class: i === drag ? 'on' : '' })));
  };
  const clamp = v => Math.min(1, Math.max(0, v));
  const pos = e => { const r = c.getBoundingClientRect(), k = BOX / r.width; return [((e.clientX-r.left)*k - PAD) / S, 1 - ((e.clientY-r.top)*k - PAD) / S]; };
  c.onpointerdown = e => {
    const p = pos(e), a = pts(), reach = 22 * BOX / c.getBoundingClientRect().width / S; // radius sentuh 22 px
    c.setPointerCapture(e.pointerId);
    const far = a.map(q => Math.hypot(q[0]-p[0], q[1]-p[1])), near = far.indexOf(Math.min(...far)); // titik TERDEKAT
    drag = far[near] < reach ? near : -1;
    if (drag > 0 && drag < a.length-1 && a[drag] === tapped && e.timeStamp - last < 350) { a.splice(drag, 1); drag = -1; changed(); }
    else if (drag < 0 && p[0] > a[0][0] && p[0] < a[a.length-1][0]) { drag = a.findIndex(q => q[0] > p[0]); a.splice(drag, 0, [p[0], clamp(p[1])]); changed(); }
    off = drag < 0 ? [0, 0] : [a[drag][0] - p[0], a[drag][1] - p[1]]; // titik tidak meloncat ke jari
    tapped = a[drag] ?? null; last = e.timeStamp; paint();
  };
  c.onpointermove = e => {
    if (drag < 0) return;
    const a = pts(), p = pos(e).map((v, i) => clamp(v + off[i]));
    p[0] = Math.min(a[drag+1] ? a[drag+1][0]-.01 : 1, Math.max(a[drag-1] ? a[drag-1][0]+.01 : 0, p[0]));
    if (p[0] === a[drag][0] && p[1] === a[drag][1]) return;
    a[drag] = p; tapped = p; paint(); changed();
  };
  c.onpointerup = c.onpointercancel = () => { drag = -1; paint(); };
  const btns = ['rgb','r','g','b'].map(k => el('button', { textContent: k.toUpperCase(), className: k === chan ? 'on' : '', onclick: () => { chan = k; panel(); } }));
  const reset = el('button', { type: 'button', className: 'curvereset', textContent: 'Reset', onclick: () => { cur.edit.curves[chan] = [[0, 0], [1, 1]]; changed(); paint(); } });
  paint();
  return sec('Tone curve', el('nav', {}, ...btns, reset), c, el('p', { className: 'note', textContent: 'Tap to add a point, double-tap a point to remove it.' }));
}
function wheel(i, label) {
  const a = cur.edit.adj, dot = el('i'), w = el('div', { className: 'wheel' }, dot);
  const paint = () => { const t = (a[`g${i}h`]||0)*Math.PI/180, r = (a[`g${i}s`]||0)/2; dot.style.left = 50 + Math.cos(t)*r + '%'; dot.style.top = 50 + Math.sin(t)*r + '%'; };
  const move = e => {
    const b = w.getBoundingClientRect(), x = (e.clientX-b.left)/b.width - .5, y = (e.clientY-b.top)/b.height - .5;
    a[`g${i}h`] = (Math.atan2(y, x)*180/Math.PI + 360) % 360; a[`g${i}s`] = Math.min(100, Math.hypot(x, y)*200); paint(); changed();
  };
  w.onpointerdown = e => { w.setPointerCapture(e.pointerId); move(e); };
  w.onpointermove = e => { if (w.hasPointerCapture(e.pointerId)) move(e); };
  w.ondblclick = () => { a[`g${i}s`] = 0; paint(); changed(); };
  paint();
  return el('div', {}, el('b', { textContent: label }), w, slider(`g${i}l`, 'Luminance'));
}
const picker = (mode, label) => el('button', { innerHTML: ART.picker + label, className: pick === mode ? 'on' : '', onclick: () => { pick = pick === mode ? null : mode; document.body.classList.toggle('pick', !!pick); panel(); } });

const TABS = {
  Light: () => [sec('Tone', slider('exposure','Exposure',-500,500), ...many([['contrast','Contrast'],['highlights','Highlights'],['shadows','Shadows'],['whites','Whites'],['blacks','Blacks']])), curveUI()],
  Color: () => {
    const a = cur.edit.adj;
    const bw = el('button', { textContent: 'B&W', className: a.bw ? 'on' : '', onclick: () => { a.bw = a.bw ? 0 : 100; changed(); panel(); } });
    return [
      sec('White balance', picker('wb','Eyedropper WB'), ...many([['temp','Temp'],['tint','Tint'],['vibrance','Vibrance'],['saturation','Saturation']])),
      sec(a.bw ? 'B&W mix' : 'Color mixer (HSL)', bw, ...COLORS.map((n, i) => a.bw ? slider('bw'+i, n) : el('div', {}, el('b', { textContent: n }), slider('h'+i,'Hue'), slider('s'+i,'Saturation'), slider('l'+i,'Luminance')))),
      sec('Point color', picker('point','Pick color'), ...many([['phue','Hue'],['psat','Saturation'],['plum','Luminance'],['prange','Range',0,100]])),
      sec('Color grading', ...['Shadows','Midtones','Highlights','Global'].map((n, i) => wheel(i, n)))
    ];
  },
  Effects: () => [sec('Presence', ...many([['texture','Texture'],['clarity','Clarity'],['dehaze','Dehaze'],['vignette','Vignette'],['grain','Grain',0,100]]))],
  Detail: () => [
    sec('Sharpening', ...many([['sharp','Amount',0,100],['srad','Radius',0,100],['sdetail','Detail',0,100],['smask','Masking',0,100]])),
    sec('Noise reduction', ...many([['nrl','Luminance',0,100],['nrc','Color',0,100]]))],
  Optics: () => [
    sec('Transform', ...many([['vertical','Vertical'],['horizontal','Horizontal'],['rotate','Rotate'],['aspect','Aspect'],['scale','Scale'],['offx','Offset X'],['offy','Offset Y']])),
    sec('Calibration', ...many([['cst','Shadows tint'],['rh','Red hue'],['rs','Red saturation'],['gh','Green hue'],['gs','Green saturation'],['bh','Blue hue'],['bs','Blue saturation']]))],
  'Tahap 2': () => ['Masking','Heal / Clone','Crop','Culling','Copy-Paste / Sync','Preset JSON','History'].map(t => el('button', { textContent: t, disabled: true }))
};
function panel() {
  $('#tabs').replaceChildren(...Object.keys(TABS).map(t => el('button', { textContent: t, className: t === tab ? 'on' : '', onclick: () => { tab = t; panel(); } })));
  const y = $('#right').scrollTop;
  $('#panel').replaceChildren(...(cur ? TABS[tab]() : []));
  $('#right').scrollTop = y;
}

/* ---------- Eyedropper ---------- */
view.onpointerdown = e => {
  if (!pick || !cur) return;
  const r = view.getBoundingClientRect(), x = (e.clientX-r.left)/r.width, y = (e.clientY-r.top)/r.height, a = cur.edit.adj;
  if (pick === 'wb') {
    // sampel dari foto asli: hanya geometri & kalibrasi (urutannya sebelum WB) yang dipertahankan
    const keep = 'distortion vertical horizontal rotate aspect scale offx offy dist2 dfill fisheye cst rh rs gh gs bh bs mirror kal'.split(' ');
    draw({ ...newEdit(), crop: cur.edit.crop, heals: cur.edit.heals, quad: cur.edit.quad, adj: { ...DEF, ...Object.fromEntries(keep.map(k => [k, a[k]])) } });
    const [R, G, B] = engine.pixel(x, y, 5);
    if (Math.max(R, G, B) < .05 || Math.min(R, G, B) > .97) toast('Too dark or clipped. Pick a mid-gray area.');
    else {
      [a.temp, a.tint] = wbNeutral([R, G, B]).map(v => Math.round(v*100));
    }
  } else {
    a.phue = a.psat = a.plum = 0; draw({ ...cur.edit, point: null, adj: { ...a, bw: 0, vignette: 0, grain: 0 } });
    const [R, G, B] = engine.pixel(x, y), M = Math.max(R,G,B), d = M - Math.min(R,G,B);
    const h = !d ? 0 : M === R ? (G-B)/d : M === G ? 2+(B-R)/d : 4+(R-G)/d;
    cur.edit.point = [((h/6)+1)%1, d/(M || 1), M];
  }
  pick = null; document.body.classList.remove('pick'); changed(); panel();
};

/* ---------- Foto & filmstrip ---------- */
const decode = blob => createImageBitmap(blob, { imageOrientation: 'from-image' });
function strip() {
  $('#strip').replaceChildren(...photos.map(p => el('div', { className: 'th' + (p === cur ? ' on' : ''), title: p.name, onclick: () => open(p) },
    el('img', { src: p.thumb, alt: p.name }), el('span', { textContent: p.virtual ? 'VC' : '' }))),
    ...(cur ? [el('button', { textContent: '+ Virtual copy', onclick: virtualCopy }), el('button', { textContent: 'Delete', onclick: remove })] : []));
}
async function open(p) {
  flush(); const t = ++token;
  try {
    const bmp = await decode(await DB.get('blobs', p.blobId));
    if (t !== token) return bmp.close();
    const s = Math.min(1, (touch && Math.min(screen.width, screen.height) < 700 ? 2560 : 4096) / Math.max(bmp.width, bmp.height));
    cur = p; engine.setImage(bmp, bmp.width*s, bmp.height*s); bmp.close();
    document.body.classList.add('has'); strip(); panel(); render();
  } catch (e) { alert('Couldn’t open photo: ' + e.message); }
}
$('#file').onchange = async e => {
  let first;
  for (const f of [...e.target.files]) {
    try {
      const bmp = await decode(f), s = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
      const c = el('canvas', { width: bmp.width*s, height: bmp.height*s }); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const p = { id: uid(), blobId: uid(), name: f.name, type: f.type, w: bmp.width, h: bmp.height, created: Date.now(), thumb: c.toDataURL('image/jpeg', .7), edit: newEdit(), albums: album ? [album] : [], virtual: false };
      bmp.close(); await DB.put('blobs', f, p.blobId); await DB.put('photos', p); photos.push(p); first ||= p;
    } catch (err) { alert(`Couldn’t import ${f.name}: ${err?.message}`); }
  }
  e.target.value = ''; if (first) open(first);
};
async function virtualCopy() {
  flush();
  const p = { ...structuredClone(cur), id: uid(), virtual: true, created: Date.now() };
  await DB.put('photos', p); photos.push(p); open(p);
}
async function remove() {
  if (!await ask(`Delete ${cur.name}?`)) return;
  const p = cur; clearTimeout(saveT); dirty = null;
  await DB.del('photos', p.id); photos = photos.filter(q => q !== p);
  if (!photos.some(q => q.blobId === p.blobId)) await DB.del('blobs', p.blobId);
  cur = null; document.body.classList.remove('has'); strip(); panel();
  if (photos[0]) open(photos[0]);
}

/* ---------- Ekspor resolusi penuh ---------- */
$('#export').onclick = () => openPhotoSave();
async function renderFile(p, type, q, long, name) {
  let ex;
  try {
    const bmp = await decode(await DB.get('blobs', p.blobId)), c = el('canvas');
    ex = new Engine(c); ex.setImage(bmp, bmp.width, bmp.height); bmp.close();
    ex.render(p.edit, makeLut(p.edit.curves));
    const s = long ? Math.min(1, long / Math.max(c.width, c.height)) : 1;
    const out = el('canvas', { width: Math.round(c.width*s), height: Math.round(c.height*s) });
    out.getContext('2d').drawImage(c, 0, 0, out.width, out.height);
    const blob = await new Promise(ok => out.toBlob(ok, type, q));
    if (!blob) throw new Error('not enough memory, choose a smaller size');
    const ext = blob.type.split('/')[1].replace('jpeg', 'jpg'); // Safari lama: WebP jatuh ke PNG
    return new File([blob], `${name}.${ext}`, { type: blob.type });
  } finally { ex?.destroy(); }
}
async function download(files) {
  for (const f of files) {
    const a = el('a', { href: URL.createObjectURL(f), download: f.name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    await new Promise(ok => setTimeout(ok, 500));
  }
}
// HP: share sheet butuh ketukan baru, jadi tampilkan tombol setelah semua foto siap
function shareDialog(files) {
  const d = el('dialog', {}, el('p', { textContent: `${files.length} photos ready to save` }), el('menu', {},
    el('button', { textContent: 'Cancel', onclick: () => d.close() }),
    el('button', { textContent: 'Save all', className: 'on', onclick: async () => {
      try { await navigator.share({ files }); } catch (e) { if (e.name === 'AbortError') return; await download(files); }
      d.close();
    } })));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
let exporting = false;
$('#dlg').onclose = async () => {
  if ($('#dlg').returnValue !== 'ok') return;
  $('#dlg').returnValue = '';
  if (exporting) return;
  exporting = true; flush();
  const list = sel.size ? photos.filter(p => sel.has(p.id)) : [cur];
  const { type, long } = photoOpt, q = photoOpt.q / 100;
  const files = [], failed = [], used = new Set();
  for (const [i, p] of list.entries()) {
    toast(`Preparing ${i+1} of ${list.length}`);
    try {
      if (!(await DB.get('blobs', p.blobId))) throw new Error('original file is missing, import it again');
      const base = await exportName(p, i, list.length > 1);
      let name = base, n = 2; while (used.has(name)) name = `${base}-${n++}`; used.add(name);
      files.push(await renderFile(p, type, q, long, name));
    } catch (e) { failed.push(`${p.name}: ${e.message}`); }
  }
  if (files.length > 1 && touch && navigator.canShare?.({ files })) shareDialog(files); else await download(files);
  exporting = false;
  if (failed.length) alert('Couldn’t save:\n' + failed.join('\n'));
};

/* ---------- Tombol, shortcut, init ---------- */
const setBefore = v => { before = v; render(); };
addEventListener('keydown', e => { if (e.key === '\\') setBefore(!before); });
$('#tLeft').onclick = () => document.body.classList.toggle('noL');
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => document.hidden && flush());
view.addEventListener('webglcontextlost', e => e.preventDefault());
view.addEventListener('webglcontextrestored', () => { engine = new Engine(view); if (cur) open(cur); });
addEventListener('DOMContentLoaded', async () => {
  if (innerWidth < 1100) document.body.classList.add('noL');
  try {
    engine = new Engine(view);
    photos = (await DB.all('photos')).sort((a, b) => a.created - b.created);
  } catch (e) { return alert(e.message); }
  strip(); panel(); startSession();
  navigator.storage?.persist?.();
  const sw = navigator.serviceWorker;
  if (sw?.controller) sw.addEventListener('controllerchange', () => { flush(); location.reload(); }, { once: true }); // versi baru langsung dipakai
  sw?.register('sw.js', { updateViaCache: 'none' }).then(r => document.addEventListener('visibilitychange', () => document.hidden || r.update().catch(() => {})));
});
