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
  pop.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8)) + 'px';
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

/* ---------- Sembunyikan / tampilkan baris rating & warna ---------- */
const cullBtn = zb('zcull', 'Show / hide rating bar', ico('M12 4l2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z'), () => setCull(!document.body.classList.contains('nocull')));
function setCull(hide) {
  document.body.classList.toggle('nocull', hide); document.body.classList.toggle('more', !hide); cullBtn.classList.toggle('on', !hide);
  try { localStorage.setItem('fotolab-nocull', hide ? '1' : ''); } catch {}
  dispatchEvent(new Event('resize'));
}
zoombar.append(cullBtn);
let hideCull = true; try { hideCull = localStorage.getItem('fotolab-nocull') !== ''; } catch {}
setCull(hideCull);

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

/* ---------- Grid Transform: otomatis saat slider dipakai, atau dikunci menyala ---------- */
let tGrid = false, tBusy = false, tHide;
const tCanvas = el('canvas', { id: 'tgrid', hidden: true });
tCanvas.style.cssText = 'position:absolute;pointer-events:none'; // tidak boleh menghalangi geser kotak crop
stage.insertBefore(tCanvas, ov.nextSibling);
function drawTGrid() {
  tCanvas.hidden = !cur || tab !== 'Crop' || onPts() || !(tGrid || tBusy);
  if (tCanvas.hidden) return;
  Object.assign(tCanvas.style, { left: view.offsetLeft+'px', top: view.offsetTop+'px', width: view.offsetWidth+'px', height: view.offsetHeight+'px', transform: view.style.transform });
  tCanvas.width = view.offsetWidth; tCanvas.height = view.offsetHeight;
  gridLines(tCanvas.getContext('2d'), tCanvas.width, tCanvas.height);
}
const inTransform = e => e.target.type === 'range' && ['Perspective', 'Fisheye & lens'].includes(e.target.closest('details')?.firstChild.textContent);
for (const type of ['pointerdown', 'input']) $('#panel').addEventListener(type, e => {
  if (!inTransform(e)) return;
  clearTimeout(tHide); tBusy = true; drawTGrid();
  if (type === 'input') tHide = setTimeout(tDone, 1200); // untuk keyboard
});
function tDone() { clearTimeout(tHide); tHide = setTimeout(() => { tBusy = false; drawTGrid(); }, 800); }
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { if (tBusy) tDone(); });
const tRender = render;
render = () => { tRender(); requestAnimationFrame(drawTGrid); };
const tPanel = panel;
panel = () => { tPanel(); drawTGrid(); };
new ResizeObserver(drawTGrid).observe(stage);
const tCrop = TABS.Crop;
TABS.Crop = () => {
  const list = tCrop(), t = list.find(d => d.firstChild.textContent === 'Perspective');
  if (t && !onPts()) t.querySelector(':scope > nav').after(el('nav', {}, btn('Keep grid on', () => { tGrid = !tGrid; panel(); }, tGrid)));
  return list;
};

// galat ditampilkan supaya bisa difoto dan dilaporkan
addEventListener('error', e => toast(`Error: ${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
