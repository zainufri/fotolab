// Layout ala Lightroom: semua edit dalam satu panel, rail tool di paling kanan
const opened = new Set(['Light', 'Presence', 'Tone', 'Color', 'White balance', 'Color mixer', 'Perspective', 'Grid', 'Transform', 'Fisheye & lens', 'LUT (.cube)', 'Masks', 'Draw', 'Apply with', 'Shapes', 'Ratio', 'Rotate', 'Heal']);
function keepOpen() { // ingat section mana yang terbuka
  document.querySelectorAll('#panel details').forEach(d => {
    const t = d.firstChild.textContent; d.open = opened.has(t);
    d.firstChild.onclick = () => setTimeout(() => d.open ? opened.add(t) : opened.delete(t));
  });
}
const GROUPED = ['Light', 'Color', 'Effects', 'Detail'].map(n => [n, TABS[n]]);
const TOOLS = ['Crop', 'Optics', 'Heal', 'Mask'].map(n => [n, TABS[n]]);
Object.keys(TABS).forEach(k => delete TABS[k]);
TABS.Edit = () => GROUPED.map(([n, f]) => { const d = sec(n, ...f()); d.className = 'group'; return d; });
TOOLS.forEach(([n, f]) => TABS[n] = f);
ICON.Edit = ['Edit', 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4'];
tab = 'Edit';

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
