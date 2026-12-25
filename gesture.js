// Zoom/geser ala native, undo/redo, shortcut, swipe, drag & drop
const stage = $('main');
let zx = 0, zy = 0, space = false; window.ZOOM = 1;
const tooling = () => ['Mask', 'Heal', 'Crop'].includes(tab);
function place() {
  const mx = Math.max(0, (view.offsetWidth*ZOOM - stage.clientWidth)/2), my = Math.max(0, (view.offsetHeight*ZOOM - stage.clientHeight)/2);
  zx = Math.min(mx, Math.max(-mx, zx)); zy = Math.min(my, Math.max(-my, zy));
  view.style.transform = ov.style.transform = `translate(${zx}px,${zy}px) scale(${ZOOM})`;
  $('#zfit').textContent = ZOOM === 1 ? 'Fit' : Math.round(ZOOM*100) + '%';
}
function zoomTo(z, cx, cy) { // titik di bawah kursor tetap di tempat
  z = Math.min(8, Math.max(1, z));
  const r = view.getBoundingClientRect(), mid = [r.left + r.width/2 - zx, r.top + r.height/2 - zy], k = z/ZOOM;
  const px = (cx ?? mid[0] + zx) - mid[0], py = (cy ?? mid[1] + zy) - mid[1];
  zx = px - (px - zx)*k; zy = py - (py - zy)*k; ZOOM = z; place(); overlay();
}
const fit = () => { zx = zy = 0; zoomTo(1); };

const zb = (id, label, html, fn) => el('button', { id, title: label, ariaLabel: label, innerHTML: html, onclick: fn });
const zoombar = el('div', { id: 'zoom' },
  zb('undo', 'Undo', ico('M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6'), () => step(-1)), zb('redo', 'Redo', ico('M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6'), () => step(1)),
  zb('zout', 'Zoom out', ico('M5 12h14'), () => zoomTo(ZOOM/1.4)), zb('zfit', 'Fit to screen', 'Fit', fit), zb('zin', 'Zoom in', ico('M12 5v14M5 12h14'), () => zoomTo(ZOOM*1.4)));
stage.append(zoombar);

stage.addEventListener('wheel', e => { if (!cur) return; e.preventDefault(); zoomTo(ZOOM * Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0015)), e.clientX, e.clientY); }, { passive: false });

const pts = new Map(); let pinch = null, pan = null, tap = null, lastTap = 0, multi = false;
const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a[0]-b[0], a[1]-b[1]), x: (a[0]+b[0])/2, y: (a[1]+b[1])/2 }; };
const stop = e => { e.stopImmediatePropagation(); e.preventDefault(); };
function cancelTool() { // jari kedua: batalkan sapuan/tekan lama yang terlanjur mulai
  release();
  if (drag?.paint) shapes().pop();
  drag = null; path = null; overlay(); if (cur) render();
}
stage.addEventListener('pointerdown', e => {
  if (!cur || e.target.closest('#zoom,#cull')) return;
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 2) { multi = true; pan = null; cancelTool(); pinch = two(); return stop(e); }
  multi = false; tap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  if (e.button === 1 || space || (ZOOM > 1 && !tooling() && !pick)) {
    pan = { x: e.clientX - zx, y: e.clientY - zy }; stage.setPointerCapture(e.pointerId);
    if (e.button === 1 || space) stop(e);
  }
}, true);
stage.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && pts.size === 2) {
    const n = two(); zx += n.x - pinch.x; zy += n.y - pinch.y; zoomTo(ZOOM * n.d/(pinch.d || 1), n.x, n.y); pinch = n; return stop(e);
  }
  if (multi) return stop(e);
  if (pan && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 4) { clearTimeout(hold); zx = e.clientX - pan.x; zy = e.clientY - pan.y; place(); }
}, true);
const end = e => {
  if (!pts.delete(e.pointerId)) return;
  if (pts.size < 2) pinch = null;
  if (multi) return stop(e);
  pan = null;
  if (e.type !== 'pointerup' || !tap || tooling() || pick) return;
  const dx = e.clientX - tap.x, dy = e.clientY - tap.y, quick = e.timeStamp - tap.t < 280;
  if (quick && Math.hypot(dx, dy) < 8) {
    if (e.timeStamp - lastTap < 320) { ZOOM > 1 ? fit() : zoomTo(2.5, e.clientX, e.clientY); lastTap = 0; } else lastTap = e.timeStamp;
  } else if (e.pointerType === 'touch' && ZOOM === 1 && e.timeStamp - tap.t < 500 && Math.abs(dx) > 70 && Math.abs(dy) < 50) go(dx < 0 ? 1 : -1);
};
stage.addEventListener('pointerup', end, true); stage.addEventListener('pointercancel', end, true);

function go(d) { const list = visible(), p = list[list.indexOf(cur) + d]; if (p) open(p); }
const zoomOpen = open;
open = p => { if (p !== cur) { zx = zy = 0; ZOOM = 1; } return zoomOpen(p).then(place); };
new ResizeObserver(() => { if (cur) place(); }).observe(stage);

/* ---------- Undo / redo ---------- */
const stacks = new Map(); let undoT = 0;
function commit() {
  clearTimeout(undoT); undoT = 0; if (!cur) return;
  const s = JSON.stringify(core(cur.edit)), h = stacks.get(cur.id) || stacks.set(cur.id, { list: [], i: -1 }).get(cur.id);
  if (h.list[h.i] !== s) { h.list.splice(h.i + 1, Infinity, s); if (h.list.length > 60) h.list.shift(); h.i = h.list.length - 1; }
  $('#undo').disabled = h.i <= 0; $('#redo').disabled = h.i >= h.list.length - 1;
}
function step(d) {
  if (undoT) commit();
  const h = cur && stacks.get(cur.id); if (!h?.list[h.i + d]) return;
  h.i += d; restore(JSON.parse(h.list[h.i])); commit();
}
const undoRender = render;
render = () => { undoRender(); clearTimeout(undoT); undoT = setTimeout(commit, 400); };

/* ---------- Keyboard ---------- */
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]):not([type=checkbox]),textarea') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, range = e.target.matches('input[type=range]');
  const run = fn => { e.preventDefault(); fn(); };
  if (mod && k === 'z') run(() => step(e.shiftKey ? 1 : -1));
  else if (mod && k === 'y') run(() => step(1));
  else if (mod && !e.shiftKey && k === 'c') run(copy);
  else if (mod && !e.shiftKey && k === 'v') run(() => paste());
  else if (mod && k === 'a') run(() => { visible().forEach(p => sel.add(p.id)); strip(); });
  else if (mod && k === 's') run(() => $('#export').click());
  else if (mod && (k === '=' || k === '+')) run(() => zoomTo(ZOOM*1.4));
  else if (mod && k === '-') run(() => zoomTo(ZOOM/1.4));
  else if (mod && k === '0') run(fit);
  else if (!range && (k === 'arrowleft' || k === 'arrowright')) run(() => go(k === 'arrowleft' ? -1 : 1));
  else if (k === 'delete' && cur) run(remove);
  else if (e.code === 'Space' && !e.target.matches('button')) run(() => space = true);
});
addEventListener('keyup', e => { if (e.code === 'Space') space = false; });
addEventListener('blur', () => { space = false; pts.clear(); pinch = pan = null; });

/* ---------- Drag & drop ---------- */
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  const files = [...e.dataTransfer.files].filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
  if (files.length) $('#file').onchange({ target: { files, value: '' } }); else toast('Drop a JPEG, PNG, or WebP photo');
});
