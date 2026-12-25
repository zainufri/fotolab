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
  engine.ov = tab === 'Mask' && T.show ? T.mask : -1;
  if (splitOn()) { // sisi "before" ikut bergerak
    const was = before; before = true; const e = shown(); before = was;
    draw(e);
    if (orig_.width !== view.width || orig_.height !== view.height) { orig_.width = view.width; orig_.height = view.height; }
    og2.drawImage(view, 0, 0);
  }
  draw(shown());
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
const stabOpt = { smooth: 30, maxZoom: 1.25, lock: false, bypass: false, rs: 0, dir: 'down' };
const READOUT = { down: [0, 1, 'Top to bottom'], up: [0, -1, 'Bottom to top'], right: [1, 0, 'Left to right'], left: [-1, 0, 'Right to left'] };
const resolveStab = () => { const s = vid.stab; Object.assign(s, Stab.solve(s.C, s.W, s.H, stabOpt)); };
Engine.prototype.stab = () => { // di prototype: tetap ada bila engine dibuat ulang
  const s = vid?.stab, v = vid?.el;
  if (!s || stabOpt.bypass) return null;
  const i = !v.paused && v.mt !== undefined ? Math.round(v.mt * s.fps) : Math.floor(v.currentTime * s.fps + .01);
  const at = n => s.list[Math.max(0, Math.min(s.list.length - 1, n))];
  return { Cur: at(i), Prev: at(i - 1), Next: at(i + 1), zoom: s.zoom, ratio: stabOpt.rs, dir: READOUT[stabOpt.dir].slice(0, 2) };
};
function measureFps(v) { // browser tidak memberi fps: putar sebentar, hitung dari rVFC
  if (!v.requestVideoFrameCallback) return Promise.resolve(30);
  return new Promise(ok => {
    let first, fps = 30;
    const done = () => { clearTimeout(timer); v.pause(); ok([23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120].find(r => Math.abs(r - fps) / r < .0006) || [24, 25, 30, 50, 60, 120].find(r => Math.abs(r - fps) / r < .04) || fps); };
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
    const k = Math.min(1, 360 / Math.max(v.videoWidth, v.videoHeight));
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
      else { owner.stab = { C: Stab.trajectory(moves), W, H, fps }; resolveStab(); }
    }
  } catch (e) { toast('Analysis failed: ' + e.message); }
  finally {
    v.pause(); v.removeAttribute('src'); v.load(); v.remove(); c.width = c.height = 0; d.close(); d.remove();
    if (vid === owner) { panel(); render(); }
  }
}
function stabSection() {
  const range = (key, label, min, max, step, fmt) => {
    const out = el('output', { value: fmt(stabOpt[key]) });
    const input = el('input', { type: 'range', min, max, step, value: stabOpt[key], ariaLabel: label });
    input.oninput = () => { stabOpt[key] = +input.value; out.value = fmt(stabOpt[key]); resolveStab(); render(); };
    return el('label', { className: 'sl' }, label, out, input);
  };
  const check = (key, label) => {
    const input = el('input', { type: 'checkbox', checked: stabOpt[key] });
    input.onchange = () => { stabOpt[key] = input.checked; resolveStab(); render(); };
    return el('label', { className: 'check' }, input, label);
  };
  const dir = el('select', { ariaLabel: 'Readout direction' }, ...Object.entries(READOUT).map(([value, d]) => el('option', { value, textContent: d[2], selected: value === stabOpt.dir })));
  dir.onchange = () => { stabOpt.dir = dir.value; render(); };
  return sec('Stabilize', row(btn(vid.stab ? 'Analyze again' : 'Analyze Video', analyze)),
    ...(vid.stab ? [range('smooth', 'Smoothness', 10, 60, 1, String), range('maxZoom', 'Max Zoom', 1, 1.5, .01, v => v.toFixed(2) + '×'),
      range('rs', 'Rolling Shutter', 0, 1, .05, v => v ? v.toFixed(2) : 'Off'), el('label', {}, 'Readout direction ', dir),
      check('lock', 'Lock Rotation'), check('bypass', 'Bypass')] : [note('Reduces camera shake. The frame is zoomed slightly to hide the edges.')]));
}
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
  cur = { id: uid(), video: true, name: file.name, type: file.type, w: v.videoWidth, h: v.videoHeight, created: Date.now(), edit, albums: [], virtual: false };
  vid = { el: v, url, item: cur, in: 0, out: v.duration, muted: false, audio: null };
  sel.clear(); vsel = false; split = false; selecting = false; T.mask = 0; T.shape = -1; T.ratio = 0; T.flip = false; T.source = T.offset = null; editPts = false;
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
async function askClose() {
  vid.el.pause();
  if (!await ask('Close this video? Its auto-saved edit will be deleted.')) return;
  closeVideo(); dropDraft(); const p = visible()[0] || photos[0];
  if (p) await open(p); else { panel(); strip(); leftUI(); }
}

/* ---------- Sambungan ke aplikasi ---------- */
const vinput = $('#vfile'), vlabel = vinput.parentElement;
const placeImport = () => importBtn.after(vlabel);
placeImport(); [roomy, phone, zoomTop].forEach(m => m.addEventListener('change', placeImport));
vinput.onchange = () => { const f = vinput.files[0]; vinput.value = ''; if (f) openVideo(f); };
/* ---------- Seret & lepas foto / video ---------- */
let inner = false; // gambar dari halaman ini sendiri tidak diimpor lagi
addEventListener('dragstart', () => inner = true); addEventListener('dragend', () => inner = false);
const dropping = on => document.body.classList.toggle('dragging', on);
addEventListener('dragover', e => { e.preventDefault(); if (!inner && e.dataTransfer.types.includes('Files')) dropping(true); });
addEventListener('dragleave', e => { if (!e.relatedTarget) dropping(false); });
addEventListener('drop', async e => {
  e.preventDefault(); dropping(false);
  if (inner || vexp) return;
  const files = [...e.dataTransfer.files], gallery = document.body.classList.contains('gal');
  const pics = files.filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
  const clips = files.filter(f => f.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(f.name));
  if (!pics.length && !clips.length) return toast('Drop a JPEG, PNG, WebP, MP4, MOV, or WebM file');
  if (pics.length) await $('#file').onchange({ target: { files: pics, value: '' } });
  if (clips.length) await openVideo(clips[0]);
  if (gallery) $('#mGal').onclick();
  if (clips.length > 1) toast('Only one video is kept, so the first one was imported');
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
  const c = engine.clip; engine.clip = false; engine.ov = -1; draw(cur.edit);
  const k = Math.min(1, 800 / Math.max(view.width, view.height)), t = el('canvas', { width: view.width*k, height: view.height*k });
  t.getContext('2d').drawImage(view, 0, 0, t.width, t.height);
  engine.clip = c; paintRender();
  vid.item.thumb = t.toDataURL('image/jpeg', .8);
  const img = $('#strip .vth img'); if (img) img.src = vid.item.thumb;
}
snap = () => { // thumbnail tidak boleh ikut peringatan clipping
  if (isVideo()) return snapVideo();
  const c = engine.clip; engine.clip = false; vSnap(); engine.clip = c; if (c) render();
};
const vThumb = refreshThumb; refreshThumb = async p => { if (!p.video) return vThumb(p); };
const vRemove = remove; remove = () => isVideo() && !sel.size && !vsel ? askClose() : vRemove();
const vRender = render; render = () => { if (!vexp) vRender(); };
const vMode = setMode; setMode = m => { if (m === 'gal') vid?.el.pause(); vMode(m); };

// Alat khusus foto disembunyikan: tab Retouch, kuas & lasso mask
const vPanel = panel;
panel = () => {
  const video = isVideo();
  if (video) { if (tab === 'Heal') tab = 'Light'; if (T.tool === 'brush') { T.tool = 'radial'; T.lasso = false; } }
  vPanel();
  const i = Object.keys(TABS).indexOf('Heal'), b = $('#tabs').children[i];
  if (b) b.hidden = video;
};
const vMask = TABS.Mask;
TABS.Mask = () => {
  const list = vMask();
  if (!isVideo()) return list;
  const s = list.find(d => d.tagName === 'DETAILS' && d.firstChild.textContent === 'Apply with');
  if (s) {
    [...s.querySelector('.how').children].filter(b => /Brush|Lasso/.test(b.textContent)).forEach(b => b.remove());
    s.firstChild.after(note('Brush masks are for photos only. On video, use Linear or Radial.'));
  }
  return list;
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

function exportDialog() {
  const mime = pickMime();
  if (!mime) return toast('This browser can’t export video');
  vid.el.pause();
  const long = Math.max(vid.el.videoWidth, vid.el.videoHeight);
  const res = el('select', { ariaLabel: 'Resolution' }, ...[[4096, 'Source'], [1920, '1080p'], [1280, '720p']].filter(([n]) => n === 4096 || n < long).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === (touch && long > 1920 ? 1920 : 4096) })));
  const rate = el('select', { ariaLabel: 'Quality' }, ...[[.2, 'High'], [.12, 'Medium'], [.07, 'Small file']].map(([v, t]) => el('option', { value: v, textContent: t })));
  const d = el('dialog', {}, el('label', {}, 'Resolution', res), el('label', {}, 'Quality', rate),
    el('p', { className: 'note', textContent: `${mime.includes('mp4') ? 'MP4' : 'WebM'} · ${clock(vid.out - vid.in)} · takes as long as the clip. Keep this tab in front.` }),
    el('menu', {}, btn('Cancel', () => d.close()), btn('Export', () => { d.close(); startExport(+res.value, +rate.value, mime); }, true)));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}

async function startExport(max, bpp, mime) {
  const v = vid.el, audio = audioGraph();
  // dipanggil langsung dari ketukan: buka izin putar untuk iPad
  audio?.ac.resume(); v.play().catch(() => {}); v.pause(); // jeda langsung, jangan sampai menyusul play() di bawah
  if (!audio) toast('Exporting without sound: audio isn’t available');
  const pct = el('b', { textContent: '0%' }), prog = el('progress', { max: 1, value: 0 });
  const d = el('dialog', { id: 'vprog', oncancel: e => { e.preventDefault(); cancelExport(); } }, el('p', {}, 'Exporting video ', pct), prog, el('menu', {}, btn('Cancel', () => cancelExport())));
  document.body.append(d); d.showModal();
  const job = vexp = { d, pct, prog, rec: null, chunks: [], cancelled: false, done: false };
  try {
    engine.setVideo(v, ...sized(max));
    v.pause();
    if (Math.abs(v.currentTime - vid.in) > .001) { const s = once(v, 'seeked'); v.currentTime = vid.in; await s; }
    if (vexp !== job) return;
    paintFrame();
    const stream = view.captureStream();
    if (audio) audio.rec.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    job.stream = stream;
    job.rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(Math.min(40e6, Math.max(2e6, view.width * view.height * 30 * bpp))), audioBitsPerSecond: 192000 });
    job.rec.ondataavailable = e => e.data.size && job.chunks.push(e.data);
    job.rec.onerror = e => cancelExport('Export failed: ' + (e.error?.message || 'recorder error'));
    job.rec.onstop = () => saveExport(job, mime);
    job.rec.start(1000);
    await v.play();
    job.started = true;
  } catch (e) { cancelExport('Export failed: ' + e.message); }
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
  job.d.close(); job.d.remove(); job.stream?.getVideoTracks().forEach(t => t.stop());
  vid.el.pause(); engine.setVideo(vid.el, ...sized(PREVIEW_MAX)); vid.el.currentTime = vid.in; syncBar(); render();
}
function cancelExport(message = 'Export cancelled') {
  if (!vexp) return;
  vexp.cancelled = true;
  if (vexp.rec && vexp.rec.state !== 'inactive') vexp.rec.stop();
  endExport(); toast(message);
}
function saveExport(job, mime) {
  if (job.cancelled) return;
  const type = mime.split(';')[0], ext = type.split('/')[1];
  const file = new File(job.chunks, `${cur.name.replace(/\.\w+$/, '')}-grade.${ext}`, { type });
  endExport();
  if (!file.size) return toast('Export produced an empty file');
  const url = URL.createObjectURL(file);
  const save = () => { const a = el('a', { href: url, download: file.name }); document.body.append(a); a.click(); a.remove(); };
  save();
  const d = el('dialog', {}, el('p', { textContent: `${file.name} · ${(file.size / 1e6).toFixed(1)} MB` }), el('menu', {},
    btn('Close', () => d.close()), btn('Download again', save),
    ...(navigator.canShare?.({ files: [file] }) ? [btn('Share', () => navigator.share({ files: [file] }).catch(() => {}), true)] : [])));
  d.onclose = () => { d.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  document.body.append(d); d.showModal();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (vexp) cancelExport('Export stopped: the tab went to the background'); else vid?.el.pause();
});
// Tombol Save / Ctrl+S membuka export video, bukan export foto
addEventListener('click', e => {
  if (!isVideo() || !e.target.closest?.('#export')) return;
  e.stopImmediatePropagation(); exportDialog();
}, true);
