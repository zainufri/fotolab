// Split before/after, zoom 1:1, dan pola nama saat ekspor
let split = false, at_ = .5, beforeKey = '';
const orig_ = el('canvas', { id: 'orig2', hidden: true }), og2 = orig_.getContext('2d');
const wipe = el('div', { id: 'wipe', hidden: true, role: 'slider', ariaLabel: 'Before and after divider', tabIndex: 0 }, el('i', { textContent: '‹ ›' }));
stage.insertBefore(orig_, ov); stage.append(wipe);
const splitOn = () => split && !!cur && !tooling() && !pick;
function layoutWipe() {
  const on = splitOn(); orig_.hidden = wipe.hidden = !on; if (!on) return;
  Object.assign(orig_.style, { left: view.offsetLeft+'px', top: view.offsetTop+'px', width: view.offsetWidth+'px', height: view.offsetHeight+'px', transform: view.style.transform });
  const s = stage.getBoundingClientRect(), r = view.getBoundingClientRect(), x = s.left + s.width*at_;
  wipe.style.left = s.width*at_ + 'px';
  orig_.style.clipPath = `inset(0 ${(1 - Math.min(1, Math.max(0, (x - r.left)/r.width)))*100}% 0 0)`;
}
function paintBefore() {
  if (!splitOn()) return layoutWipe();
  const was = before; before = true; const e = shown(); before = was;
  const key = cur.id + JSON.stringify([e.crop, e.quad, e.adj]);
  if (key !== beforeKey) {
    beforeKey = key; engine.ov = -1; draw(e);
    orig_.width = view.width; orig_.height = view.height; og2.drawImage(view, 0, 0);
    draw(shown());
  }
  layoutWipe();
}
const splitRender = render;
render = () => { splitRender(); requestAnimationFrame(() => requestAnimationFrame(paintBefore)); };
const splitPlace = place; place = () => { splitPlace(); layoutWipe(); };
const slide = e => { const s = stage.getBoundingClientRect(); at_ = Math.min(.98, Math.max(.02, (e.clientX - s.left)/s.width)); layoutWipe(); };
wipe.onpointerdown = e => { e.stopPropagation(); wipe.setPointerCapture(e.pointerId); slide(e); };
wipe.onpointermove = e => { if (wipe.hasPointerCapture(e.pointerId)) slide(e); };
wipe.onkeydown = e => { const d = { ArrowLeft: -.02, ArrowRight: .02 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); at_ = Math.min(.98, Math.max(.02, at_ + d)); layoutWipe(); } };
new ResizeObserver(layoutWipe).observe(stage);
zoombar.append(zb('z1', 'Actual pixels (100%)', '1:1', () => cur && zoomTo(view.width / (view.offsetWidth * devicePixelRatio))));
addEventListener('keydown', e => { if (e.key === 'Escape' && split) { split = false; render(); } });
