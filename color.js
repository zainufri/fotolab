// Tab Color visual, loupe eyedropper, dan efek film/lensa
DEF.gblend = 50;
const MIX = [0, 30, 60, 120, 180, 240, 270, 300];
const hsl = (h, s = 85, l = 55) => `hsl(${h} ${s}% ${l}%)`;
const grad = (...c) => `linear-gradient(90deg,${c.join()})`;
ART.drop = ico('M14 4l6 6M17 7l-10 10-4 4 1-5 10-10M12 6l6 6');
let mixSel = 0;

function tinted(node, track) {
  const i = node.querySelector('input[type=range]'); i.classList.add('grad'); i.style.setProperty('--track', track);
  return node;
}
const tslider = (key, label, track, min, max) => tinted(slider(key, label, min, max), track);

// Slot ke-9 di deret warna = point color yang diambil dari foto
const POINT = 8;
let wantPoint = false;

function mixer() {
  const a = cur.edit.adj, P = cur.edit.point, keys = i => i === POINT ? ['phue', 'psat', 'plum'] : ['h'+i, 's'+i, 'l'+i];
  if (wantPoint && !pick) { if (P) mixSel = POINT; wantPoint = false; }
  if (mixSel === POINT && !P) mixSel = 0;
  const css = ([h, s, v]) => { const f = n => { const k = (n + h*6) % 6; return Math.round(255*v*(1 - s*Math.max(0, Math.min(k, 4-k, 1)))); }; return `rgb(${f(5)},${f(3)},${f(1)})`; };
  const names = P ? [...COLORS, 'Point color'] : COLORS;
  const dots = el('div', { className: 'swatches', role: 'radiogroup' }, ...names.map((n, i) => {
    const b = el('button', { className: 'swatch' + (i === POINT ? ' point' : ''), title: n, ariaLabel: n, role: 'radio', ariaChecked: String(i === mixSel), onclick: () => { mixSel = i; panel(); } });
    b.style.setProperty('--c', i === POINT ? css(P) : hsl(MIX[i]));
    return b;
  }));
  const mark = () => [...dots.children].forEach((b, i) => b.classList.toggle('edited', keys(i).some(k => a[k])));
  let rows, paint = () => {};
  if (mixSel === POINT) {
    const from = el('i'), to = el('i'), h = P[0]*360, c = v => Math.min(1, Math.max(0, v));
    paint = () => {
      from.style.background = css(P);
      to.style.background = css([((P[0] + (a.phue||0)*.0015) % 1 + 1) % 1, c(P[1]*(1 + (a.psat||0)/100)), c(P[2]*(1 + (a.plum||0)/200))]);
    };
    rows = [el('div', { className: 'pair', title: 'Picked color → result' }, from, to),
      tslider('phue', 'Hue', grad(hsl(h-54), hsl(h), hsl(h+54))), tslider('psat', 'Saturation', grad(hsl(h, 0), hsl(h, 100))),
      tslider('plum', 'Luminance', grad('#111', hsl(h), '#fff')), slider('prange', 'Range', 0, 100),
      el('div', { className: 'acts' }, btn('Remove point color', () => { cur.edit.point = null; a.phue = a.psat = a.plum = 0; mixSel = 0; changed(); panel(); }))];
  } else {
    const h = MIX[mixSel];
    rows = [
      tslider('h'+mixSel, 'Hue', grad(hsl(h-30), hsl(h), hsl(h+30))),
      tslider('s'+mixSel, 'Saturation', grad(hsl(h, 0), hsl(h, 100))),
      tslider('l'+mixSel, 'Luminance', grad('#111', hsl(h), '#fff'))];
  }
  const box = el('div', {}, dots, ...rows); box.oninput = () => { mark(); paint(); }; mark(); paint();
  return box;
}

// Eyedropper point color menempel di judul Color mixer
function mixerSec() {
  const s = sec('Color mixer', mixer()); // judul tetap, supaya status buka/tutup tidak hilang
  s.firstChild.append(el('button', { type: 'button', className: 'sumpick' + (pick === 'point' ? ' on' : ''), title: 'Point color: pick from photo', ariaLabel: 'Pick point color', ariaPressed: String(pick === 'point'), innerHTML: ART.picker,
    onclick: e => { e.preventDefault(); e.stopPropagation(); opened.add('Color mixer'); wantPoint = true; setPick('point'); } }));
  return s;
}

function setPick(mode) {
  pick = pick === mode ? null : mode; document.body.classList.toggle('pick', !!pick); hideLoupe(); panel();
  if (pick) toast('Drag on the photo, release to pick');
}

// Color / B&W dipilih paling awal; saat B&W semua pengatur warna mati (nilainya tetap tersimpan)
function setBW(v) {
  if (v && pick) { pick = null; document.body.classList.remove('pick'); hideLoupe(); }
  cur.edit.adj.bw = v; changed(); panel();
}
function profile() {
  const bw = !!cur.edit.adj.bw, opt = (t, v) => el('button', { type: 'button', textContent: t, className: bw === !!v ? 'on' : '', ariaPressed: String(bw === !!v), onclick: () => setBW(v) });
  return el('div', {}, el('div', { className: 'how' }, opt('Color', 0), opt('B&W', 100)), ...(bw ? [note('B&W is on. Color controls are off.')] : []));
}

TABS.Color = () => {
  const a = cur.edit.adj; a.gblend ??= DEF.gblend;
  return [
    profile(),
    sec('White balance', tiles(tile(ART.picker, 'Pick neutral', () => setPick('wb'), pick === 'wb')),
      tslider('temp', 'Temp', grad('#3b82f6', '#ddd', '#f5b301')), tslider('tint', 'Tint', grad('#22c55e', '#ddd', '#d946ef')),
      tslider('vibrance', 'Vibrance', grad('#777', '#5b8fb0', '#e0559b')), tslider('saturation', 'Saturation', grad('#777', '#f44', '#fc0', '#3c6', '#36f'))),
    mixerSec(),
    sec('Skin Tone', ...many([['skL','Brightness'],['skSh','Shadows'],['skMid','Midtones'],['skHi','Highlights'],['skC','Saturation'],['skH','Tint (rosy ↔ tan)'],['skA','Skin line align',0,100]]),
      el('label', { className: 'switch' }, 'Show mask', el('input', { type: 'checkbox', checked: !!engine.skinShow, onchange: e => { engine.skinShow = e.target.checked; render(); } })),
      btn('Reset skin tone', () => { for (const k of 'skL skSh skMid skHi skC skH skA'.split(' ')) delete a[k]; changed(); panel(); })),
    sec('Color grading', el('div', { className: 'grade' }, ...['Shadows', 'Midtones', 'Highlights', 'Global'].map((n, i) => {
      const w = wheel(i, n); w.querySelector('.sl span').textContent = 'Lum'; return w;
    })), slider('gblend', 'Blending', 0, 100), slider('gbal', 'Balance'))
  ];
};

/* ---------- Loupe eyedropper ---------- */
const lc = el('canvas', { width: 132, height: 132 }), lg = lc.getContext('2d', { willReadFrequently: true });
const lhex = el('span'), loupe = el('div', { id: 'loupe', hidden: true }, lc, lhex);
document.body.append(loupe);
let aiming = false;
function hideLoupe() { loupe.hidden = true; aiming = false; }
function showLoupe(e) {
  const r = view.getBoundingClientRect(), clamp = v => Math.min(1, Math.max(0, v));
  const x = clamp((e.clientX - r.left)/r.width), y = clamp((e.clientY - r.top)/r.height);
  lg.imageSmoothingEnabled = false; lg.fillStyle = '#000'; lg.fillRect(0, 0, 132, 132);
  lg.drawImage(view, Math.floor(x*(view.width-1)) - 5, Math.floor(y*(view.height-1)) - 5, 11, 11, 0, 0, 132, 132);
  const d = lg.getImageData(66, 66, 1, 1).data, hex = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  lg.lineWidth = 3; lg.strokeStyle = '#000'; lg.strokeRect(60, 60, 12, 12); lg.lineWidth = 1; lg.strokeStyle = '#fff'; lg.strokeRect(60, 60, 12, 12);
  loupe.hidden = false; loupe.style.setProperty('--c', hex); lhex.textContent = hex;
  // di atas jari/kursor; pindah ke bawah bila mentok tepi atas
  const up = e.pointerType === 'touch' ? 190 : 170, top = e.clientY - up;
  loupe.style.left = Math.min(innerWidth - 144, Math.max(4, e.clientX - 70)) + 'px';
  loupe.style.top = (top < 4 ? e.clientY + 40 : top) + 'px';
}
function dropper(target, active) {
  const down = target.onpointerdown, move = target.onpointermove, up = target.onpointerup, cancel = target.onpointercancel;
  target.onpointerdown = e => {
    if (!active()) return down?.call(target, e);
    if (e.button || !e.isPrimary) return;
    aiming = true; target.setPointerCapture(e.pointerId); showLoupe(e);
  };
  target.onpointermove = e => {
    if (!active()) return move?.call(target, e);
    if (aiming || e.pointerType === 'mouse') showLoupe(e);
  };
  target.onpointerup = e => {
    if (!active()) return up?.call(target, e);
    if (!aiming) return;
    hideLoupe(); down.call(target, e);
  };
  target.onpointercancel = e => { if (!active()) return cancel?.call(target, e); hideLoupe(); };
  target.addEventListener('pointerleave', () => { if (!aiming) loupe.hidden = true; });
}
dropper(view, () => !!pick && !!cur);
dropper(ov, () => tab === 'Mask' && T.colorPick);
addEventListener('pointerdown', e => { if (!e.isPrimary) hideLoupe(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && pick) setPick(pick); });
const colorPanel = panel;
panel = () => { if (pick && tab !== 'Color') { pick = null; document.body.classList.remove('pick'); hideLoupe(); } colorPanel(); };

// Penanda titik sumber Heal/Clone
const healOverlay = overlay;
overlay = screen => {
  healOverlay(screen);
  if (!cur || tab !== 'Heal' || !T.source) return;
  const [x, y] = toScr(T.source), X = x*ov.width, Y = y*ov.height;
  const u = vunit(), d = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx, dy]) => `M${X+dx*7*u} ${Y+dy*7*u}L${X+dx*18*u} ${Y+dy*18*u}`).join('');
  for (const [c, w] of [['#000a', 4], ['#fff', 1.5]]) {
    const a = { fill: 'none', stroke: c, 'stroke-width': w*u };
    vec('circle', { cx: X, cy: Y, r: 12*u, ...a }); vec('path', { d, ...a });
  }
};

/* ---------- Efek: bentuk vignette, glow, lensa ---------- */
Object.assign(DEF, { vmid: 50, vfeather: 60, gthresh: 75, gspread: 30, halhue: 9, halsat: 92 }); // 9° & 92% = merah halation lama
// Halation dengan warna bebas; warna jalur slider mengikuti pilihan
function halationUI() {
  const a = cur.edit.adj, tint = () => `hsl(${a.halhue} 100% 55%)`;
  const amount = tslider('halation', 'Halation', grad('#444', tint()), 0, 100);
  const hue = tslider('halhue', 'Halation color', grad(...[0, 60, 120, 180, 240, 300, 360].map(h => `hsl(${h} 100% 55%)`)), 0, 360);
  const sat = tslider('halsat', 'Color strength', grad('#fff', tint()), 0, 100);
  const paint = () => { for (const [n, from] of [[amount, '#444'], [sat, '#fff']]) n.querySelector('input').style.setProperty('--track', grad(from, tint())); };
  hue.querySelector('input').addEventListener('input', paint);
  hue.querySelector('span').addEventListener('dblclick', paint);
  return [amount, hue, sat];
}
const fxTab = TABS.Effects;
TABS.Effects = () => {
  const a = cur.edit.adj; a.vmid ??= 50; a.vfeather ??= 60; a.gthresh ??= 75; a.gspread ??= 30; a.halhue ??= 9; a.halsat ??= 92;
  const list = fxTab();
  list.splice(1, 0,
    sec('Vignette', slider('vignette', 'Amount'), row(...['Highlight', 'Color', 'Paint'].map((n, i) => btn(n, () => { a.vmode = i*100; changed(); panel(); }, (a.vmode || 0) === i*100))),
      slider('vmid', 'Midpoint', 0, 100), slider('vround', 'Roundness'), slider('vfeather', 'Feather', 0, 100), slider('vhi', 'Protect highlights', 0, 100),
      slider('vx', 'Center X'), slider('vy', 'Center Y')),
    sec('Glow & lens', slider('bloom', 'Bloom', 0, 100), ...halationUI(), slider('gthresh', 'Threshold', 0, 100), slider('gspread', 'Spread', 0, 100), tslider('ca', 'Chromatic aberration', grad('#36f', '#444', '#f33'))));
  return list;
};
