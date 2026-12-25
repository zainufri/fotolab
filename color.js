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

function mixer() {
  const a = cur.edit.adj, keys = i => a.bw ? ['bw'+i] : ['h'+i, 's'+i, 'l'+i];
  const dots = el('div', { className: 'swatches', role: 'radiogroup' }, ...COLORS.map((n, i) => {
    const b = el('button', { className: 'swatch', title: n, ariaLabel: n, role: 'radio', ariaChecked: String(i === mixSel), onclick: () => { mixSel = i; panel(); } });
    b.style.setProperty('--c', hsl(MIX[i]));
    return b;
  }));
  const mark = () => [...dots.children].forEach((b, i) => b.classList.toggle('edited', keys(i).some(k => a[k])));
  const i = mixSel, h = MIX[i];
  const rows = a.bw ? [tslider('bw'+i, COLORS[i] + ' brightness', grad('#000', hsl(h), '#fff'))] : [
    tslider('h'+i, 'Hue', grad(hsl(h-30), hsl(h), hsl(h+30))),
    tslider('s'+i, 'Saturation', grad(hsl(h, 0), hsl(h, 100))),
    tslider('l'+i, 'Luminance', grad('#111', hsl(h), '#fff'))];
  const box = el('div', {}, dots, ...rows); box.oninput = mark; mark();
  return box;
}

function pointUI() {
  const a = cur.edit.adj, P = cur.edit.point;
  const css = ([h, s, v]) => { const f = n => { const k = (n + h*6) % 6; return Math.round(255*v*(1 - s*Math.max(0, Math.min(k, 4-k, 1)))); }; return `rgb(${f(5)},${f(3)},${f(1)})`; };
  const from = el('i'), to = el('i');
  const paint = () => {
    if (!P) return;
    from.style.background = css(P);
    const c = v => Math.min(1, Math.max(0, v));
    to.style.background = css([((P[0] + (a.phue||0)*.0015) % 1 + 1) % 1, c(P[1]*(1 + (a.psat||0)/100)), c(P[2]*(1 + (a.plum||0)/200))]);
  };
  const h = P ? P[0]*360 : 0;
  const box = el('div', {}, tiles(tile(ART.picker, 'Pick color', () => setPick('point'), pick === 'point')),
    ...(P ? [el('div', { className: 'pair', title: 'Picked color → result' }, from, to),
      tslider('phue', 'Hue', grad(hsl(h-54), hsl(h), hsl(h+54))), tslider('psat', 'Saturation', grad(hsl(h, 0), hsl(h, 100))),
      tslider('plum', 'Luminance', grad('#111', hsl(h), '#fff')), slider('prange', 'Range', 0, 100)] : [note('Pick a color from the photo to adjust only that color.')]));
  box.oninput = paint; paint();
  return box;
}

function setPick(mode) {
  pick = pick === mode ? null : mode; document.body.classList.toggle('pick', !!pick); hideLoupe(); panel();
  if (pick) toast('Drag on the photo, release to pick');
}

TABS.Color = () => {
  const a = cur.edit.adj; a.gblend ??= DEF.gblend;
  return [
    sec('White balance', tiles(tile(ART.picker, 'Pick neutral', () => setPick('wb'), pick === 'wb')),
      tslider('temp', 'Temp', grad('#3b82f6', '#ddd', '#f5b301')), tslider('tint', 'Tint', grad('#22c55e', '#ddd', '#d946ef')),
      tslider('vibrance', 'Vibrance', grad('#777', '#5b8fb0', '#e0559b')), tslider('saturation', 'Saturation', grad('#777', '#f44', '#fc0', '#3c6', '#36f'))),
    sec('Color mixer', el('nav', {}, btn('Color', () => { a.bw = 0; changed(); panel(); }, !a.bw), btn('B&W', () => { a.bw = 100; changed(); panel(); }, !!a.bw)), mixer()),
    sec('Point color', pointUI()),
    sec('Color grading', ...['Shadows', 'Midtones', 'Highlights', 'Global'].map((n, i) => wheel(i, n)), slider('gblend', 'Blending', 0, 100), slider('gbal', 'Balance'))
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
  for (const [c, w] of [['#000a', 4], ['#fff', 1.5]]) {
    og.strokeStyle = c; og.lineWidth = w; og.beginPath(); og.arc(X, Y, 12, 0, 7);
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { og.moveTo(X+dx*7, Y+dy*7); og.lineTo(X+dx*18, Y+dy*18); }
    og.stroke();
  }
};

/* ---------- Efek: bentuk vignette, glow, lensa ---------- */
Object.assign(DEF, { vmid: 50, vfeather: 60, gthresh: 75, gspread: 30 });
GROUPS.Effects += ' vmid vround vfeather vhi vx vy vmode bloom halation gthresh gspread ca';
const fxTab = TABS.Effects;
TABS.Effects = () => {
  const a = cur.edit.adj; a.vmid ??= 50; a.vfeather ??= 60; a.gthresh ??= 75; a.gspread ??= 30;
  const list = fxTab();
  list.splice(1, 0,
    sec('Vignette', slider('vignette', 'Amount'), row(...['Highlight', 'Color', 'Paint'].map((n, i) => btn(n, () => { a.vmode = i*100; changed(); panel(); }, (a.vmode || 0) === i*100))),
      slider('vmid', 'Midpoint', 0, 100), slider('vround', 'Roundness'), slider('vfeather', 'Feather', 0, 100), slider('vhi', 'Protect highlights', 0, 100),
      slider('vx', 'Center X'), slider('vy', 'Center Y')),
    sec('Glow & lens', slider('bloom', 'Bloom', 0, 100), tslider('halation', 'Halation', grad('#444', '#ff3a14'), 0, 100), slider('gthresh', 'Threshold', 0, 100), slider('gspread', 'Spread', 0, 100), tslider('ca', 'Chromatic aberration', grad('#36f', '#444', '#f33'))));
  return list;
};
