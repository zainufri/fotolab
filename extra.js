// Grid + live preview perspektif, preview snapshot, sembunyikan filmstrip

/* ---------- Perspektif: grid di overlay + hasil koreksi langsung ---------- */
const pvBox = el('div', { id: 'pv', hidden: true }, el('canvas'), el('span', { textContent: 'Result' }));
stage.append(pvBox);
const pvc = pvBox.firstChild;
function gridLines(g, w, h, n = 8) {
  for (const [c, lw] of [['#0007', 2.5], ['#fff8', 1]]) {
    g.strokeStyle = c; g.lineWidth = lw; g.beginPath();
    for (let i = 1; i < n; i++) { g.moveTo(w*i/n, 0); g.lineTo(w*i/n, h); g.moveTo(0, h*i/n); g.lineTo(w, h*i/n); }
    g.stroke();
  }
}
const xOverlay = overlay;
overlay = screen => {
  xOverlay(screen);
  if (!cur || !onPts()) return;
  og.save(); og.globalCompositeOperation = 'destination-over'; gridLines(og, ov.width, ov.height); og.restore(); // di bawah titik
};
function paintPreview() {
  pvBox.hidden = !cur || !onPts();
  if (pvBox.hidden) return;
  engine.ov = -1; draw({ ...shown(), quad: cur.edit.quad || startQuad() });
  const k = Math.min(stage.clientWidth*.4 / view.width, stage.clientHeight*.45 / view.height), w = view.width*k, h = view.height*k, d = devicePixelRatio;
  pvc.width = w*d; pvc.height = h*d; pvc.style.width = w+'px'; pvc.style.height = h+'px';
  const g = pvc.getContext('2d'); g.drawImage(view, 0, 0, pvc.width, pvc.height); g.scale(d, d); gridLines(g, w, h);
  draw(shown()); // kembalikan tampilan asli untuk mengatur titik
}
const xRender = render;
let pvRaf = 0;
render = () => { xRender(); cancelAnimationFrame(pvRaf); pvRaf = requestAnimationFrame(paintPreview); };
// preview pindah ke sisi berlawanan dari titik yang sedang disentuh
ov.addEventListener('pointerdown', e => { if (onPts()) pvBox.classList.toggle('right', at(e)[0] < .5); });

/* ---------- Preview snapshot ---------- */
const thumbs = new WeakMap();
function snapThumb(s) {
  if (!thumbs.has(s)) {
    engine.ov = -1; draw(s.s);
    const k = 160 / Math.max(view.width, view.height), c = el('canvas', { width: view.width*k, height: view.height*k });
    c.getContext('2d').drawImage(view, 0, 0, c.width, c.height);
    draw(shown());
    thumbs.set(s, c.toDataURL('image/jpeg', .85));
  }
  return el('img', { className: 'snapimg', src: thumbs.get(s), alt: '' });
}
const xLeft = leftUI;
leftUI = () => { // tab / panel kiri
  xLeft();
  const d = [...$('#left').querySelectorAll('details')].find(x => x.firstChild.textContent === 'Snapshot');
  if (d && cur) d.querySelectorAll('.item > button:first-child').forEach((b, i) => { const s = cur.edit.snapshots[i]; if (s) b.prepend(snapThumb(s)); });
};
const xSnap = $('#snapBtn').onclick;
$('#snapBtn').onclick = e => { // shortcut di toolbar
  xSnap(e);
  if (!pop || !cur) return;
  [...pop.children].slice(1).forEach((b, i) => b.prepend(snapThumb(cur.edit.snapshots[i])));
  const r = $('#snapBtn').getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
};

/* ---------- Sembunyikan / tampilkan filmstrip ---------- */
const stripBtn = zb('zstrip', 'Show / hide filmstrip', ico('M4 5h16v14H4zM4 15h16'), () => setStrip(!document.body.classList.contains('nostrip')));
function setStrip(hide) {
  document.body.classList.toggle('nostrip', hide); stripBtn.classList.toggle('on', !hide);
  try { localStorage.setItem('fotolab-nostrip', hide ? '1' : ''); } catch {}
}
zoombar.append(stripBtn);
let hideStrip = false; try { hideStrip = !!localStorage.getItem('fotolab-nostrip'); } catch {}
setStrip(hideStrip);

/* ---------- Tema light / dark ---------- */
const themeBtn = el('button', { id: 'themeBtn', type: 'button', onclick: () => setTheme(!document.documentElement.classList.contains('light')) });
function setTheme(light) {
  document.documentElement.classList.toggle('light', light);
  document.querySelector('meta[name=theme-color]').content = light ? '#e9eaea' : '#0d0e0e';
  document.querySelector('meta[name=color-scheme]').content = light ? 'light' : 'dark';
  document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]').content = light ? 'default' : 'black-translucent';
  themeBtn.title = themeBtn.ariaLabel = light ? 'Switch to dark mode' : 'Switch to light mode';
  themeBtn.innerHTML = ico(light ? 'M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z' : 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.500 17.500L5 19');
  if (cur) { panel(); render(); } // gambar ulang kurva & histogram
  try { localStorage.setItem('fotolab-theme', light ? 'light' : 'dark'); } catch {}
}
$('header').append(themeBtn);
let lightSaved = false; try { lightSaved = localStorage.getItem('fotolab-theme') === 'light'; } catch {}
setTheme(lightSaved);

/* ---------- Grid saat mengatur Transform ---------- */
let tGrid = true;
const tOverlay = overlay;
overlay = screen => {
  tOverlay(screen);
  const on = !!cur && tab === 'Optics' && !onPts();
  ov.style.pointerEvents = on ? 'none' : ''; // grid tidak boleh menangkap sentuhan
  if (!on || !tGrid) return;
  ov.hidden = false;
  Object.assign(ov.style, { left: view.offsetLeft+'px', top: view.offsetTop+'px', width: view.offsetWidth+'px', height: view.offsetHeight+'px' });
  ov.width = view.offsetWidth; ov.height = view.offsetHeight; gridLines(og, ov.width, ov.height);
};
const tOptics = TABS.Optics;
TABS.Optics = () => {
  const list = tOptics(), t = list.find(d => d.firstChild.textContent === 'Transform');
  if (t) t.firstChild.after(el('nav', {}, btn('Grid', () => { tGrid = !tGrid; panel(); render(); }, tGrid)));
  return list;
};

// galat ditampilkan supaya bisa difoto dan dilaporkan
addEventListener('error', e => toast(`Error: ${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
