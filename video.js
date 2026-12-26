// Mode video: color grading & film look untuk SATU klip, seluruhnya offline.
// Klip dibaca lewat object URL dan tidak pernah masuk IndexedDB (lihat DB.put).
// Export memakai MediaRecorder + canvas.captureStream(); bagian "Export" berdiri sendiri
// supaya nanti bisa diganti WebCodecs tanpa menyentuh pemutar.

let vid = null;        // { el, url, item, in, out, muted, audio }
let vexp = null;       // export yang sedang berjalan
const FRAME = 1 / 30;  // langkah panah kiri/kanan (browser tidak memberi tahu fps klip)
const PREVIEW_MAX = Math.min(screen.width, screen.height) < 1100 && touch ? 1280 : 1920;
const isVideo = () => !!cur?.video;

const clock = t => {
  t = Math.max(0, t || 0);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
};
const sized = (max) => {
  const w = vid.el.videoWidth, h = vid.el.videoHeight, s = Math.min(1, max / Math.max(w, h), engine.max / Math.max(w, h));
  return [Math.round(w * s), Math.round(h * s)];
};

/* ---------- Render per frame ---------- */
let loopId = 0, lastTime = -1, lastPaint = 0, fresh = false, frames = 0;
function watchFrames(v) { // rVFC memberi tahu frame baru; tanpa itu pakai currentTime
  if (!v.requestVideoFrameCallback) return;
  const tick = (_, m) => { if (vid?.el !== v) return; fresh = true; v.mt = m?.mediaTime; v.requestVideoFrameCallback(tick); };
  v.requestVideoFrameCallback(tick);
}
function paintFrame() {
  engine.seed = Math.random() * 97; // grain bergerak tiap frame
  if (vexp) { engine.ov = -1; const c = engine.clip; engine.clip = false; draw(cur.edit); engine.clip = c; return; }
  engine.ov = maskView();
  if (splitOn()) { // sisi "before" ikut bergerak
    const was = before; before = true; const e = shown(); before = was;
    draw(e);
    if (orig_.width !== view.width || orig_.height !== view.height) { orig_.width = view.width; orig_.height = view.height; }
    og2.drawImage(view, 0, 0);
  }
  draw(shown());
  if (vid.stab && tab === 'Point') overlay();
  if ($('#histoBox').open && ++frames % 8 === 0) histogram();
}
function loop(now) {
  if (!vid) return;
  loopId = requestAnimationFrame(loop);
  const v = vid.el;
  if (!v.paused && !v.seeking && v.readyState >= 2) {
    const moved = v.currentTime !== lastTime;
    if (moved && (fresh || !v.requestVideoFrameCallback || now - lastPaint > 100)) {
      fresh = false; lastTime = v.currentTime; lastPaint = now;
      paintFrame();
    }
    if (vexp) exportTick();
    else if (v.currentTime >= vid.out) v.currentTime = vid.in; // putar ulang di dalam trim
  }
  if (!v.paused) syncBar();
}

/* ---------- Stabilisasi ---------- */
const STAB_DEF = { on: true, mode: 'similarity', smooth: 1, strength: 100, autoZoom: true, maxZoom: 1.2, rs: 0, dir: 'down' };
const stabOpt = { ...STAB_DEF }; // smooth = radius Gaussian dalam detik, sama rasanya di 30 atau 60 fps
const READOUT = { down: [0, 1, 'Top to bottom'], up: [0, -1, 'Bottom to top'], right: [1, 0, 'Left to right'], left: [-1, 0, 'Right to left'] };
let keepStab = () => {}; // diisi autosave.js
const resolveStab = () => {
  const s = vid.stab, o = stabOpt;
  Object.assign(s, Stab.solve(s.C, s.W, s.H, { radius: Math.round(o.smooth * s.fps), strength: o.strength / 100, maxZoom: o.maxZoom, autoZoom: o.autoZoom, lock: o.mode === 'translation' }));
};
Engine.prototype.stab = () => { // di prototype: tetap ada bila engine dibuat ulang
  const s = vid?.stab, v = vid?.el;
  if (!s || !stabOpt.on) return null;
  const i = !v.paused && v.mt !== undefined ? Math.round(v.mt * s.fps) : Math.floor(v.currentTime * s.fps + .01);
  const at = n => s.list[Math.max(0, Math.min(s.list.length - 1, n))];
  return { Cur: at(i), Prev: at(i - 1), Next: at(i + 1), zoom: s.zoom, ratio: stabOpt.rs, dir: READOUT[stabOpt.dir].slice(0, 2) };
};
function measureFps(v) { // browser tidak memberi fps: putar sebentar, hitung dari rVFC
  if (!v.requestVideoFrameCallback) return Promise.resolve(30);
  return new Promise(ok => {
    let first, fps = 30;
    const done = () => { // dibulatkan ke laju standar TERDEKAT (30 jangan terbaca 29.97)
      clearTimeout(timer); v.pause();
      const near = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120].reduce((a, b) => Math.abs(b - fps) < Math.abs(a - fps) ? b : a);
      ok(Math.abs(near - fps) / near < .04 ? near : fps);
    };
    const timer = setTimeout(done, 3000);
    const tick = (_, m) => {
      first ||= m;
      const dt = m.mediaTime - first.mediaTime;
      if (dt > 0) fps = (m.presentedFrames - first.presentedFrames) / dt;
      dt > 1 || v.ended ? done() : v.requestVideoFrameCallback(tick);
    };
    v.requestVideoFrameCallback(tick); v.play().catch(done);
  });
}
async function analyze() {
  const owner = vid; owner.el.pause();
  let stop = false;
  const pct = el('b', { textContent: '0%' }), prog = el('progress', { max: 1, value: 0 });
  const cancel = () => { stop = true; };
  const d = el('dialog', { id: 'vprog', oncancel: e => { e.preventDefault(); cancel(); } }, el('p', {}, 'Analyzing motion ', pct), prog, el('menu', {}, btn('Cancel', cancel)));
  document.body.append(d); d.showModal();
  const v = el('video', { preload: 'auto', muted: true, playsInline: true, className: 'vsrc' }), c = el('canvas');
  const wait = type => Promise.race([once(v, type), new Promise((_, no) => setTimeout(() => no(new Error('the video stopped responding')), 10000))]);
  try {
    document.body.append(v);
    const loaded = wait('loadeddata'); v.src = owner.url; v.load(); await loaded;
    const fps = await measureFps(v), dur = owner.el.duration, N = Math.max(1, Math.floor(dur * fps + .01));
    const k = Math.min(1, 400 / Math.max(v.videoWidth, v.videoHeight));
    const W = c.width = Math.round(v.videoWidth * k), H = c.height = Math.round(v.videoHeight * k);
    const g = c.getContext('2d', { willReadFrequently: true }), moves = [null];
    let prev;
    for (let i = 0; i < N && !stop && vid === owner; i++) {
      const seeked = wait('seeked'); v.currentTime = Math.min(dur - .001, (i + .5) / fps); await seeked;
      g.drawImage(v, 0, 0, W, H);
      const px = g.getImageData(0, 0, W, H).data, gray = new Float32Array(W * H);
      for (let p = 0; p < W * H; p++) gray[p] = (px[p*4] * .2126 + px[p*4+1] * .7152 + px[p*4+2] * .0722) / 255;
      const next = Stab.pyramid(gray, W, H);
      if (prev) moves.push(Stab.motion(prev, next));
      prev = next; prog.value = (i + 1) / N; pct.textContent = Math.floor(prog.value * 100) + '%';
    }
    if (!stop && vid === owner) {
      if (N > 1 && !moves.some(Boolean)) toast('Not enough detail to track this clip');
      else { owner.stab = { C: Stab.trajectory(moves), W, H, fps, total: moves.length - 1, tracked: moves.filter(Boolean).length }; resolveStab(); stabOpt.on = true; opened.add('Stabilize'); keepStab(); }
    }
  } catch (e) { toast('Analysis failed: ' + e.message); }
  finally {
    v.pause(); v.removeAttribute('src'); v.load(); v.remove(); c.width = c.height = 0; d.close(); d.remove();
    if (vid === owner) { panel(); render(); }
  }
}
function stabStatus() { // bukti bahwa analisis benar-benar menghasilkan koreksi
  const s = vid.stab, avg = s.list.reduce((t, [x, y]) => t + Math.hypot(x, y), 0) / s.list.length * 100;
  const hint = !stabOpt.on ? 'Stabilizer is off: you are seeing the original.'
    : s.tracked < s.total * .7 ? 'Many frames had too little detail to track, so some shake may remain.'
    : avg < .15 ? 'Very little shake found, so the change is subtle.'
    : stabOpt.autoZoom && s.zoom >= stabOpt.maxZoom - .001 ? 'Raise Max zoom to correct more shake.' : 'Play the video to see the result.';
  return `${s.total + 1} frames analyzed, ${s.tracked}/${s.total} tracked, ${s.fps} fps. Auto-scale ${s.zoom.toFixed(2)}×, average shift ${avg.toFixed(2)}%. ${hint}`;
}
function stabSection() {
  const title = 'Stabilize';
  if (!vid.stab) {
    const start = btn('Analyze video', analyze); start.className = 'stabgo';
    return sec(title, note('Reduces camera shake. Analyze once, then adjust the result live.'), start);
  }
  const status = note(stabStatus());
  const refresh = () => { resolveStab(); status.textContent = stabStatus(); render(); keepStab(); };
  const range = (key, label, min, max, step, fmt) => {
    const out = el('output', { value: fmt(stabOpt[key]) });
    const input = el('input', { type: 'range', min, max, step, value: stabOpt[key], ariaLabel: label });
    input.oninput = () => { stabOpt[key] = +input.value; out.value = fmt(stabOpt[key]); refresh(); };
    return el('div', { className: 'sl' }, el('span', { textContent: label }), out, input);
  };
  const mode = el('div', { className: 'how' }, ...[['similarity', 'Similarity'], ['translation', 'Translation only']].map(([v, t]) => {
    const b = btn(t, () => { stabOpt.mode = v; resolveStab(); panel(); render(); keepStab(); }, stabOpt.mode === v);
    b.title = v === 'similarity' ? 'Correct position, rotation, and scale' : 'Correct position only';
    return b;
  }));
  const zoomMax = range('maxZoom', 'Max zoom', 1, 1.3, .01, v => Math.round(v * 100) + '%');
  zoomMax.inert = !stabOpt.autoZoom;
  const dir = el('select', { ariaLabel: 'Readout direction' }, ...Object.entries(READOUT).map(([value, d]) => el('option', { value, textContent: d[2], selected: value === stabOpt.dir })));
  dir.onchange = () => { stabOpt.dir = dir.value; render(); keepStab(); };
  return sec(title,
    switch_('Enable stabilizer', stabOpt.on, v => { stabOpt.on = v; status.textContent = stabStatus(); render(); keepStab(); }),
    mode,
    range('smooth', 'Smoothing', .2, 3, .1, v => v.toFixed(1) + ' s'),
    range('strength', 'Strength', 0, 100, 1, v => v + '%'),
    switch_('Auto-zoom to hide edges', stabOpt.autoZoom, v => { stabOpt.autoZoom = v; zoomMax.inert = !v; refresh(); }),
    zoomMax, status,
    more('Rolling shutter', range('rs', 'Correction', 0, 1, .05, v => v ? v.toFixed(2) : 'Off'), el('label', {}, 'Readout direction ', dir)),
    el('div', { className: 'acts' }, btn('Reset settings', () => { Object.assign(stabOpt, STAB_DEF); resolveStab(); panel(); render(); keepStab(); }), btn('Re-analyze', analyze)));
}
opened.add('Stabilize'); // terbuka sejak awal: tanpa ini panel menutupnya tiap digambar ulang
const vCrop = TABS.Crop;
TABS.Crop = () => isVideo() && vid && !onPts() ? [stabSection(), ...vCrop()] : vCrop();

/* ---------- Playback bar ---------- */
const P_PLAY = 'M7 5l12 7-12 7z', P_PAUSE = 'M8 5v14M16 5v14';
const P_SOUND = 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11', P_MUTE = 'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6';
const vbtn = (id, label, html, fn) => el('button', { id, type: 'button', title: label, ariaLabel: label, innerHTML: html, onclick: fn });
const playBtn = vbtn('vplay', 'Play / Pause (Space)', ico(P_PLAY), togglePlay);
const muteBtn = vbtn('vmute', 'Mute / Unmute (M)', ico(P_SOUND), () => setMute(!vid.muted));
const inBtn = vbtn('vin', 'Set trim start (I)', 'In', () => setTrim('in'));
const outBtn = vbtn('vout', 'Set trim end (O)', 'Out', () => setTrim('out'));
const trimReset = vbtn('vtrimx', 'Clear trim', ico('M6 6l12 12M18 6L6 18'), () => { vid.in = 0; vid.out = vid.el.duration; syncTrim(); });
const closeBtn = vbtn('vclose', 'Close video', 'Close', askClose);
// Pegangan awal/akhir di timeline: diseret (atau panah kiri/kanan) untuk memangkas
function trimHandle(side, label) {
  const h = el('div', { id: 'vh-' + side, className: 'vh', tabIndex: 0, role: 'slider', ariaLabel: label });
  let grab = null;
  const move = t => {
    const d = vid.el.duration, gap = Math.min(.1, d);
    vid[side] = side === 'in' ? Math.min(vid.out - gap, Math.max(0, t)) : Math.max(vid.in + gap, Math.min(d, t));
    paintTrim(); seekTo(vid[side]); // pratinjau frame di titik potong
    toast(`Start ${stamp(vid.in)}, end ${stamp(vid.out)}, length ${stamp(vid.out - vid.in)}`);
  };
  const perPx = () => vid.el.duration / $('#vtrack').clientWidth;
  h.onpointerdown = e => { e.preventDefault(); vid.el.pause(); h.setPointerCapture(e.pointerId); grab = { x: e.clientX, t: vid[side] }; };
  h.onpointermove = e => { if (grab) move(grab.t + (e.clientX - grab.x) * perPx()); };
  h.onpointerup = h.onpointercancel = () => { if (grab) { grab = null; syncTrim(); } };
  h.onkeydown = e => {
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (dir) { e.preventDefault(); e.stopPropagation(); vid.el.pause(); move(vid[side] + dir * (e.shiftKey ? 1 : FRAME)); syncTrim(); }
  };
  return h;
}
const stamp = t => `${clock(t)}.${Math.floor(t % 1 * 10)}`;
const seek = el('input', { type: 'range', id: 'vseek', min: 0, max: 1, step: .001, value: 0, ariaLabel: 'Timeline' });
const vtime = el('output', { id: 'vtime' }), trimMark = el('i', { id: 'vrange' });
const vbar = el('div', { id: 'vbar', hidden: true }, playBtn, vtime, el('div', { id: 'vtrack' }, trimMark, seek, trimHandle('in', 'Trim start'), trimHandle('out', 'Trim end')), inBtn, outBtn, trimReset, muteBtn, closeBtn);
stage.append(vbar);
for (const t of ['wheel', 'pointerdown', 'dblclick']) vbar.addEventListener(t, e => e.stopPropagation());

let resume = false;
seek.addEventListener('pointerdown', () => { resume = !vid.el.paused; vid.el.pause(); });
for (const t of ['pointerup', 'pointercancel']) seek.addEventListener(t, () => { if (resume) play(); resume = false; });
seek.oninput = () => seekTo(+seek.value);

function seekTo(t) { vid.el.currentTime = Math.min(vid.el.duration, Math.max(0, t)); syncBar(); }
function play() {
  const v = vid.el;
  if (v.currentTime < vid.in || v.currentTime >= vid.out - .05) v.currentTime = vid.in;
  vid.audio?.ac.resume();
  v.play().catch(() => toast('Couldn’t play this video'));
}
function togglePlay() { if (vid && !vexp) vid.el.paused ? play() : vid.el.pause(); }
function setMute(m) {
  vid.muted = m;
  if (vid.audio) vid.audio.monitor.gain.value = m ? 0 : 1; // export tetap bersuara
  else vid.el.muted = m;
  muteBtn.innerHTML = ico(m ? P_MUTE : P_SOUND);
}
function setTrim(side) {
  const t = vid.el.currentTime;
  if (side === 'in') { vid.in = Math.min(t, vid.el.duration - .1); if (vid.out <= vid.in) vid.out = vid.el.duration; }
  else { vid.out = Math.max(t, .1); if (vid.in >= vid.out) vid.in = 0; }
  syncTrim(); toast(`Trim ${clock(vid.in)} – ${clock(vid.out)}`);
}
function syncTrim() { paintTrim(); }
function paintTrim() {
  for (const side of ['in', 'out']) {
    const h = $('#vh-' + side), p = vid[side] / (vid.el.duration || 1) * 100;
    h.style.left = p + '%'; h.ariaValueMin = 0; h.ariaValueMax = vid.el.duration; h.ariaValueNow = vid[side]; h.ariaValueText = stamp(vid[side]);
  }
  const d = vid.el.duration || 1;
  trimMark.style.left = vid.in / d * 100 + '%'; trimMark.style.right = (1 - vid.out / d) * 100 + '%';
  trimReset.hidden = vid.in === 0 && vid.out === vid.el.duration;
}
function syncBar() {
  const v = vid.el;
  seek.value = v.currentTime; vtime.value = `${clock(v.currentTime)} / ${clock(v.duration)}`;
  playBtn.innerHTML === playBtn.dataset.h && playBtn.dataset.p === String(v.paused) || (playBtn.innerHTML = ico(v.paused ? P_PLAY : P_PAUSE), playBtn.dataset.p = v.paused, playBtn.dataset.h = playBtn.innerHTML);
}

/* ---------- Buka & tutup klip ---------- */
const once = (v, type) => new Promise((ok, no) => {
  const done = fn => () => { v.removeEventListener(type, yes); v.removeEventListener('error', nope); fn(); };
  const yes = done(ok), nope = done(() => no(new Error('this browser can’t decode the file')));
  v.addEventListener(type, yes); v.addEventListener('error', nope);
});

async function openVideo(file) {
  if (vexp) return;
  const v = el('video', { preload: 'auto', playsInline: true, className: 'vsrc' });
  v.setAttribute('playsinline', ''); v.setAttribute('crossorigin', 'anonymous');
  const url = URL.createObjectURL(file);
  toast('Loading video…');
  try {
    document.body.append(v);
    const meta = once(v, 'loadedmetadata'); v.src = url; v.load(); await meta;
    if (!v.videoWidth) throw new Error('no video track found');
    if (!isFinite(v.duration)) { v.currentTime = 1e9; await once(v, 'seeked'); } // WebM hasil rekaman tanpa durasi
    const frame = once(v, 'seeked'); v.currentTime = .001; await frame; // paksa frame pertama (iPad)
    if (v.readyState < 2) await once(v, 'loadeddata');
  } catch (e) {
    v.remove(); URL.revokeObjectURL(url); return toast(`Couldn’t open ${file.name}: ${e.message}`);
  }
  commitNow(); flush(); if (snapT) snap(); if (vid) closeVideo(); token++; // batalkan foto yang masih dimuat
  const edit = newEdit();
  cur = { id: uid(), video: true, name: file.name, type: file.type, w: v.videoWidth, h: v.videoHeight, created: Date.now(), edit, albums: album ? [album] : [], virtual: false };
  vid = { el: v, url, item: cur, in: 0, out: v.duration, muted: false, audio: null };
  Object.assign(stabOpt, STAB_DEF); // setelan klip sebelumnya tidak terbawa
  sel.clear(); vsel.clear(); split = false; selecting = false; T.mask = 0; T.shape = -1; T.ratio = 0; T.flip = false; T.source = T.offset = null; editPts = false;
  if (tab === 'Heal') tab = 'Light';
  setMode('edit'); fit();
  engine.setVideo(v, ...sized(PREVIEW_MAX));
  document.body.classList.add('has', 'video'); vbar.hidden = false;
  seek.max = v.duration; setMute(false); syncTrim(); syncBar(); muteBtn.innerHTML = ico(P_SOUND);
  v.addEventListener('seeked', () => { if (vid?.el !== v || vexp) return; lastTime = v.currentTime; syncBar(); render(); });
  v.addEventListener('pause', () => {
    if (vid?.el !== v) return;
    syncBar();
    // jeda dari luar (telepon, sistem) di tengah export: batalkan, jangan menggantung
    if (v.paused && vexp?.started && !vexp.done && !v.ended && v.currentTime < vid.out) cancelExport('Export stopped: playback was interrupted');
  });
  v.addEventListener('waiting', () => { if (vexp?.rec?.state === 'recording') vexp.rec.pause(); }); // buffering tidak ikut terekam
  v.addEventListener('playing', () => { if (vexp?.rec?.state === 'paused') vexp.rec.resume(); });
  v.addEventListener('ended', () => { if (vid?.el !== v) return; if (vexp) return finishExport(); v.currentTime = vid.in; play(); });
  watchFrames(v); cancelAnimationFrame(loopId); loopId = requestAnimationFrame(loop);
  record(cur, 'Original'); strip(); panel(); render();
  $('#toast').hidden = true;
}

function closeVideo() {
  if (!vid) return;
  cancelAnimationFrame(loopId); commitNow();
  const { el: v, url, audio } = vid; vid = null;
  v.pause(); v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(url); audio?.ac.close();
  engine.live = null; engine.seed = 0;
  document.body.classList.remove('video', 'has'); vbar.hidden = true;
  if (cur?.video) cur = null;
}
async function askClose() { // klip dan editnya tetap tersimpan; hapus lewat ikon tempat sampah
  closeVideo(); const p = visible()[0] || photos[0];
  if (p) await open(p); else { setMode('gal'); panel(); strip(); leftUI(); }
}

/* ---------- Sambungan ke aplikasi ---------- */
const vinput = $('#vfile'), vlabel = vinput.parentElement;
const placeImport = () => importBtn.after(vlabel);
placeImport(); [roomy, phone, zoomTop].forEach(m => m.addEventListener('change', placeImport));
vinput.onchange = () => { const list = [...vinput.files]; vinput.value = ''; addVideos(list); };
/* ---------- Seret & lepas foto / video ---------- */
let inner = false; // gambar dari halaman ini sendiri tidak diimpor lagi
addEventListener('dragstart', () => inner = true); addEventListener('dragend', () => inner = false);
const dropping = on => document.body.classList.toggle('dragging', on);
addEventListener('dragover', e => { e.preventDefault(); if (!inner && e.dataTransfer.types.includes('Files')) dropping(true); });
addEventListener('dragleave', e => { if (!e.relatedTarget) dropping(false); });
addEventListener('drop', async e => {
  e.preventDefault(); dropping(false);
  if (inner || vexp || document.querySelector('#vprog')) return;
  const files = [...e.dataTransfer.files], gallery = document.body.classList.contains('gal');
  const pics = files.filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
  const clips = files.filter(f => f.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(f.name));
  if (!pics.length && !clips.length) return toast('Drop a JPEG, PNG, WebP, MP4, MOV, or WebM file');
  if (pics.length) await $('#file').onchange({ target: { files: pics, value: '' } });
  if (clips.length) await addVideos(clips);
  if (gallery) $('#mGal').onclick();
});

const vOpen = open;
open = p => {
  if (p.video) { if (vid) { engine.setVideo(vid.el, ...sized(PREVIEW_MAX)); render(); } return Promise.resolve(); } // konteks WebGL pulih
  if (vid) closeVideo();
  return vOpen(p);
};
const vGo = go; go = d => { if (!isVideo()) vGo(d); };
const vSnap = snap;
// Thumbnail video = frame yang sedang tampil, lengkap dengan gradingnya
function snapVideo() {
  clearTimeout(snapT); snapT = 0;
  if (!vid || vexp || vid.el.readyState < 2 || !view.width) return;
  const c = engine.clip; engine.clip = false; engine.ov = -1; engine.skinShow = false; draw(cur.edit);
  const k = Math.min(1, 800 / Math.max(view.width, view.height)), t = el('canvas', { width: view.width*k, height: view.height*k });
  t.getContext('2d').drawImage(view, 0, 0, t.width, t.height);
  engine.clip = c; paintRender();
  vid.item.thumb = t.toDataURL('image/jpeg', .8);
  const img = $('#strip .vth.on img'); if (img) img.src = vid.item.thumb;
}
snap = () => { // thumbnail tidak boleh ikut peringatan clipping
  if (isVideo()) return snapVideo();
  const c = engine.clip; engine.clip = false; vSnap(); engine.clip = c; if (c) render();
};
const vThumb = refreshThumb; refreshThumb = async p => { if (!p.video) return vThumb(p); };
const vRemove = remove; remove = () => isVideo() && !sel.size && !vsel.size ? removePhotos([], [vid.item.id]) : vRemove();
const vRender = render; render = () => { if (!vexp) vRender(); };
const vMode = setMode; setMode = m => { if (m === 'gal') vid?.el.pause(); vMode(m); };

// Alat khusus foto disembunyikan: tab Retouch, kuas & lasso mask
const vPanel = panel;
panel = () => {
  const video = isVideo();
  if (video) { if (tab === 'Heal') tab = 'Light'; if (T.tool === 'brush' || T.tool === 'wand') { T.tool = 'radial'; T.lasso = false; } }
  vPanel();
  const i = Object.keys(TABS).indexOf('Heal'), b = $('#tabs').children[i];
  if (b) b.hidden = video;
};
/* ---------- Shortcut ---------- */
addEventListener('keydown', e => {
  if (vexp) { e.stopImmediatePropagation(); if (e.key === 'Escape') cancelExport(); if (e.key !== 'Tab' && e.key !== 'Enter') e.preventDefault(); return; }
  if (e.target.matches('input:not([type=range]):not([type=checkbox]),textarea,select') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey || e.altKey;
  if (k === 'j' && !mod && cur) return setClip(!engine.clip);
  if (!isVideo()) return;
  const run = fn => { e.preventDefault(); e.stopImmediatePropagation(); fn(); };
  if (e.code === 'Space') run(() => e.repeat || togglePlay());
  else if (mod) return;
  else if ((k === 'arrowleft' || k === 'arrowright') && (!e.target.matches('input[type=range],#wipe,.vh') || e.target === seek)) run(() => { vid.el.pause(); seekTo(vid.el.currentTime + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : FRAME)); });
  else if (k === 'm') run(() => setMute(!vid.muted));
  else if (k === 'i') run(() => setTrim('in'));
  else if (k === 'o' && tab !== 'Crop') run(() => setTrim('out')); // di tab Crop, O = ganti grid
}, true);

/* ---------- Peringatan clipping (hanya pratinjau) ---------- */
const clipBtn = zb('zclip', 'Clipping warning (J)', ico('M12 4l9 16H3zM12 10v4M12 17v.010'), () => setClip(!engine.clip));
zoombar.append(clipBtn);
function setClip(on) { engine.clip = on; clipBtn.classList.toggle('on', on); render(); }

/* ---------- Export (MediaRecorder) ---------- */
const MIMES = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const pickMime = () => window.MediaRecorder && view.captureStream ? MIMES.find(m => MediaRecorder.isTypeSupported(m)) : null;

function audioGraph() { // sekali per elemen video: speaker (bisa mute) + jalur rekaman
  if (vid.audio) return vid.audio;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const src = ac.createMediaElementSource(vid.el), monitor = ac.createGain(), rec = ac.createMediaStreamDestination();
    src.connect(monitor); monitor.connect(ac.destination); src.connect(rec);
    monitor.gain.value = vid.muted ? 0 : 1; vid.el.muted = false;
    return vid.audio = { ac, monitor, rec };
  } catch { return null; }
}

let batch = null; // antrean export: { stop, go }

// ids = klip yang diekspor; satu klip = antrean berisi satu
function exportDialog(ids = [vid.item.id]) {
  const mime = pickMime();
  if (!mime) return toast('This browser can’t export video');
  vid?.el.pause(); saveDraft();
  const list = clips.filter(c => ids.includes(c.item.id));
  if (!list.length) return;
  const long = Math.max(...list.map(c => Math.max(c.item.w, c.item.h)));
  const total = list.reduce((t, c) => t + c.out - c.in, 0);
  const o = videoOpt, save = () => writeOpt('torro-save-video', o);
  const sizes = [[4096, 'Source'], [1920, '1080p'], [1280, '720p']].filter(([n]) => n === 4096 || n < long);
  const picked = () => sizes.some(([n]) => n === o.res) ? o.res : 4096;
  const estimate = svNote('');
  const sum = () => { // perkiraan dari bitrate yang dipakai saat merekam
    const bytes = list.reduce((t, c) => { const s = Math.min(1, picked() / Math.max(c.item.w, c.item.h)); return t + (videoBits(c.item.w * s, c.item.h * s, o.rate) + 192000) * (c.out - c.in) / 8; }, 0);
    estimate.textContent = `Up to about ${Math.max(1, Math.round(bytes / 1e6))} MB in total`;
  };
  sum();
  const ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const naming = namePart('video', list.map(c => c.item), videoDate, () => ext);
  const many = list.length > 1, label = many ? `Save ${list.length} videos` : 'Save video';
  const d = el('dialog', { className: 'sv' }, svHead(label, `${ext.toUpperCase()} · ${clock(total)}${many ? ' total, saved one by one' : ''}. Keep this tab in front.`),
    svPart('Resolution', svSeg('Resolution', sizes, picked(), v => { o.res = v; save(); sum(); })),
    svPart('Quality', svSeg('Quality', [[.2, 'High'], [.12, 'Medium'], [.07, 'Small file']], o.rate, v => { o.rate = v; save(); sum(); }), estimate),
    naming.node,
    el('menu', {}, btn('Cancel', () => d.close()), btn(label, () => { d.close(); exportVideos(list.map(c => c.item.id), picked(), o.rate, mime); }, true)));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
const videoBits = (w, h, bpp) => Math.round(Math.min(40e6, Math.max(2e6, w * h * 30 * bpp)));

async function exportVideos(ids, max, bpp, mime) {
  if (batch) return;
  const job = batch = { stop: '', go: null };
  const back = { clip: vid?.item.id, photo: vid ? null : cur, mode, sel: [...sel], vsel: [...vsel] };
  const title = el('p'), pct = el('b'), prog = el('progress', { max: 1, value: 0 });
  const go = btn('Continue', () => job.go?.(), true); go.hidden = true;
  const d = el('dialog', { id: 'vprog', oncancel: e => { e.preventDefault(); cancelExport(); } }, title, prog, el('menu', {}, btn('Cancel', () => cancelExport()), go));
  Object.assign(job, { pct, prog, button: go });
  document.body.append(d); d.showModal();
  const share = touch && !!navigator.canShare; // HP: dibagikan sekaligus di akhir
  const files = [], failed = [], used = new Set();
  const lock = await navigator.wakeLock?.request('screen').catch(() => null); // layar jangan mati di tengah antrean
  for (const [i, id] of ids.entries()) {
    if (job.stop) break;
    const name = clips.find(c => c.item.id === id)?.item.name || 'video';
    title.replaceChildren(ids.length > 1 ? `Exporting video ${i + 1} of ${ids.length} ` : 'Exporting video ', pct, el('br'), el('small', { textContent: name }));
    pct.textContent = '0%'; prog.value = 0;
    try {
      if (!await openClip(id)) throw new Error('the clip couldn’t be opened');
      if (job.stop) break;
      const item = clips.find(c => c.item.id === id).item;
      const file = await recordClip(max, bpp, mime, used, buildName(nameOpt.video, item, await videoDate(item), i, ids.length > 1));
      files.push(file);
      if (!share) await download([file]); // langsung diunduh, jadi tidak hilang kalau antrean berhenti
    } catch (e) { if (!job.stop) failed.push(`${name}: ${e.message}`); }
  }
  lock?.release(); batch = null; d.close(); d.remove();
  try { // kembali ke yang dibuka sebelum export
    if (back.photo) await open(back.photo); else if (back.clip) await openClip(back.clip);
    back.sel.forEach(id => sel.add(id)); back.vsel.forEach(id => vsel.add(id)); // membuka klip mengosongkan pilihan
    setMode(back.mode); strip();
  } catch (e) { toast(e.message); }
  exportDone(files, failed, ids.length, job.stop, share);
}

function exportDone(files, failed, total, stopped, share) {
  if (!files.length && !failed.length) return toast(stopped || 'Export cancelled');
  const canShare = files.length && navigator.canShare?.({ files });
  const count = total > 1 ? `${files.length} of ${total} videos` : files.length ? 'Video' : 'No video';
  const lines = [...files.map(f => `${f.name} · ${(f.size / 1e6).toFixed(1)} MB`), ...failed.map(f => `Failed: ${f}`)];
  const d = el('dialog', {}, el('p', { textContent: `${count} ${share ? 'ready to save' : 'saved'}` }), ...(stopped ? [el('p', { className: 'note', textContent: stopped })] : []),
    ...lines.map(t => el('p', { className: 'note', textContent: t })),
    el('menu', {}, btn('Close', () => d.close()),
      ...(files.length ? [btn(share ? 'Download' : 'Download again', () => download(files))] : []),
      ...(canShare ? [btn('Share', () => navigator.share({ files }).catch(e => e.name !== 'AbortError' && download(files)), true)] : [])));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}

// iPad/iPhone hanya mengizinkan putar bersuara dari ketukan: kalau ditolak, minta satu ketukan
async function allowPlayback(audio) {
  const v = vid.el;
  const attempt = async () => {
    const resumed = audio?.ac.resume(), played = v.play();
    let timer;
    const late = new Promise(ok => timer = setTimeout(ok, 800, false));
    const ok = await Promise.race([Promise.all([resumed, played]).then(() => true, () => false), late]);
    clearTimeout(timer); v.pause();
    return ok;
  };
  if (await attempt() || batch.stop) return;
  const job = batch;
  await new Promise(ok => {
    job.button.hidden = false;
    job.go = () => { job.go = null; job.button.hidden = true; if (job.stop) return ok(); attempt().then(ok); };
  });
}

// rekam klip yang sedang terbuka, hasilnya File
async function recordClip(max, bpp, mime, used, base) {
  const v = vid.el, audio = audioGraph();
  if (!audio) toast('Exporting without sound: audio isn’t available');
  await allowPlayback(audio);
  if (batch.stop) throw new Error(batch.stop);
  return new Promise(async (ok, no) => {
    const job = vexp = { pct: batch.pct, prog: batch.prog, rec: null, chunks: [], cancelled: false, done: false, ok, no, used, base };
    try {
      engine.setVideo(v, ...sized(max));
      v.pause();
      if (v.seeking || Math.abs(v.currentTime - vid.in) > .001) { const s = once(v, 'seeked'); v.currentTime = vid.in; await s; }
      if (vexp !== job) return;
      paintFrame();
      const stream = view.captureStream();
      if (audio) audio.rec.stream.getAudioTracks().forEach(t => stream.addTrack(t));
      job.stream = stream;
      job.rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: videoBits(view.width, view.height, bpp), audioBitsPerSecond: 192000 });
      job.rec.ondataavailable = e => e.data.size && job.chunks.push(e.data);
      job.rec.onerror = e => vexp === job && dropJob(new Error(e.error?.message || 'recorder error'));
      job.rec.onstop = () => saveExport(job, mime);
      job.rec.start(1000);
      await v.play();
      job.started = true;
    } catch (e) { if (vexp === job) dropJob(e); }
  });
}
function exportTick() {
  const p = Math.min(1, Math.max(0, (vid.el.currentTime - vid.in) / (vid.out - vid.in)));
  vexp.prog.value = p; vexp.pct.textContent = Math.floor(p * 100) + '%';
  if (p >= 1) finishExport();
}
function finishExport() {
  if (!vexp || vexp.done) return;
  vexp.done = true; vid.el.pause();
  vexp.rec.stop();
}
function endExport() { // kembalikan pratinjau
  const job = vexp; if (!job) return; vexp = null;
  job.stream?.getVideoTracks().forEach(t => t.stop());
  vid.el.pause(); engine.setVideo(vid.el, ...sized(PREVIEW_MAX)); vid.el.currentTime = vid.in; syncBar(); render();
}
function dropJob(error) { // gagalkan klip yang sedang direkam
  const job = vexp; if (!job) return;
  job.cancelled = true;
  if (job.rec && job.rec.state !== 'inactive') job.rec.stop();
  endExport(); job.no(error);
}
function cancelExport(message = 'Export cancelled') { // menghentikan seluruh antrean
  if (!batch) return;
  batch.stop ||= message; batch.go?.();
  dropJob(new Error(message));
}
function saveExport(job, mime) {
  if (job.cancelled) return;
  const type = mime.split(';')[0], ext = type.split('/')[1];
  let name = job.base, n = 2; while (job.used.has(name)) name = `${job.base}-${n++}`; job.used.add(name);
  const file = new File(job.chunks, `${name}.${ext}`, { type });
  endExport();
  file.size ? job.ok(file) : job.no(new Error('export produced an empty file'));
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (batch) cancelExport('Export stopped: the tab went to the background'); else vid?.el.pause();
});
// Tombol Save / Ctrl+S: pilihan menentukan jenisnya; foto dan video tidak pernah diekspor bersamaan
const photoDialog = () => openPhotoSave();
function mixedDialog() {
  const p = sel.size, v = vsel.size;
  const pick = fn => () => { d.close(); fn(); };
  const d = el('dialog', { onclose: () => d.remove() }, el('p', { textContent: 'Photos and videos are saved separately' }),
    el('p', { className: 'note', textContent: 'Choose which to save first. Your selection stays, so you can save the rest afterwards.' }),
    el('menu', {}, btn('Cancel', () => d.close()), btn(`Save ${p} photo${p > 1 ? 's' : ''}`, pick(photoDialog), true), btn(`Save ${v} video${v > 1 ? 's' : ''}`, pick(() => exportDialog([...vsel])), true)));
  document.body.append(d); d.showModal();
}
addEventListener('click', e => {
  if (!e.target.closest?.('#export')) return;
  const run = sel.size && vsel.size ? mixedDialog : vsel.size ? () => exportDialog([...vsel]) : isVideo() ? (sel.size ? photoDialog : () => exportDialog()) : null;
  if (!run) return; // hanya foto: ditangani app.js
  e.stopImmediatePropagation(); run();
}, true);

/* ---------- Tab nama file di header ---------- */
const docTab = el('div', { id: 'docTab', hidden: true });
$('header').prepend(docTab);
const tabPanel = panel;
panel = () => { tabPanel(); docTab.textContent = cur?.name || ''; docTab.title = cur ? `${cur.name}, ${cur.w} × ${cur.h} px` : ''; docTab.hidden = !cur; };
panel();
