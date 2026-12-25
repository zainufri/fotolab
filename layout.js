// Layout ala Lightroom: semua edit dalam satu panel, rail tool di paling kanan
const opened = new Set(['Light', 'Presence', 'Tone', 'Color', 'White balance', 'Color mixer', 'Perspective', 'Grid', 'Transform', 'Fisheye & lens', 'LUT (.cube)', 'Masks', 'Draw', 'Apply with', 'Shapes', 'Ratio', 'Rotate', 'Heal']);
function keepOpen() { // ingat section mana yang terbuka
  document.querySelectorAll('#panel details').forEach(d => {
    const t = d.firstChild.textContent; d.open = opened.has(t);
    d.firstChild.onclick = () => setTimeout(() => d.open ? opened.add(t) : opened.delete(t));
  });
}
// Enam tab: Light, Color, Effects, Crop, Retouch, Mask
const BASE = { ...TABS };
Object.keys(TABS).forEach(k => delete TABS[k]);
const secName = d => d.firstChild.textContent;
const pickSecs = (list, names) => names.map(n => list.find(d => secName(d) === n)).filter(Boolean);
TABS.Light = () => { // tone + kurva jadi satu, tidak bisa dilipat
  const [tone, curve] = BASE.Light();
  return [el('div', {}, ...[...tone.children].slice(1), el('p', { className: 'note', textContent: 'Tone curve' }), ...[...curve.children].slice(1))];
};
// Optics tidak punya tab sendiri: isinya dibagi ke Color dan Crop
TABS.Color = () => {
  const list = [...BASE.Color(), ...pickSecs(BASE.Optics(), ['Calibration'])];
  if (cur.edit.adj.bw) for (const d of list.filter(d => d.tagName === 'DETAILS'))
    for (const n of d.querySelectorAll(':scope > :not(summary), summary button')) n.inert = true;
  return list;
};
TABS.Effects = () => pickSecs([...BASE.Effects(), ...BASE.Detail()], ['Presence', 'Noise reduction', 'Sharpening', 'Vignette', 'Glow & lens', 'Grain', 'Mirror', 'Kaleidoscope']);
TABS.Crop = () => onPts() ? BASE.Optics() : [...BASE.Crop(), ...pickSecs(BASE.Optics(), ['Perspective', 'Transform', 'Fisheye & lens'])];
TABS.Heal = BASE.Heal; TABS.Mask = BASE.Mask;
tab = 'Light';

// Garis terisi dari titik nol ke posisi slider
function fill(i) {
  if (i.classList.contains('grad')) return;
  const min = +i.min, span = i.max - min, pos = v => (v - min)/span*100;
  const z = pos(Math.min(+i.max, Math.max(min, 0))), p = pos(+i.value);
  i.style.setProperty('--a', Math.min(z, p) + '%'); i.style.setProperty('--b', Math.max(z, p) + '%');
}
const fillAll = () => document.querySelectorAll('#panel input[type=range]').forEach(fill);
['input', 'dblclick'].forEach(t => $('#panel').addEventListener(t, fillAll));

const railPanel = panel;
panel = () => {
  railPanel(); keepOpen(); fillAll();
  [...$('#tabs').children].forEach(b => {
    const go = b.onclick, on = b.classList.contains('on');
    b.title = b.textContent;
    b.onclick = () => { // klik ikon aktif = tutup/buka panel
      if (on && innerWidth > 700) return document.body.classList.toggle('noR');
      document.body.classList.remove('noR'); go(); render();
    };
  });
};
