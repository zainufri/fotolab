// Lensa/fisheye dan pelurus 4 titik (homography)

// matriks 3×3 yang memetakan bounding box -> segi empat sumber (row-major)
function homography(q) {
  if (!q) return [1,0,0, 0,1,0, 0,0,1];
  const xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const M = [[x0,y0],[x1,y0],[x1,y1],[x0,y1]].flatMap(([x, y], i) => { const [u, v] = q[i]; return [[x,y,1,0,0,0,-u*x,-u*y,u], [0,0,0,x,y,1,-v*x,-v*y,v]]; });
  for (let c = 0; c < 8; c++) { // Gauss-Jordan
    let r = c; for (let k = c+1; k < 8; k++) if (Math.abs(M[k][c]) > Math.abs(M[r][c])) r = k;
    [M[c], M[r]] = [M[r], M[c]];
    if (Math.abs(M[c][c]) < 1e-9) return homography(null);
    for (let k = 0; k < 8; k++) if (k !== c) { const f = M[k][c]/M[c][c]; for (let j = c; j < 9; j++) M[k][j] -= f*M[c][j]; }
  }
  return [...M.map((row, i) => row[8]/row[i]), 1];
}
const convex = q => q.every((a, i) => { const b = q[(i+1)%4], c = q[(i+2)%4]; return (b[0]-a[0])*(c[1]-b[1]) - (b[1]-a[1])*(c[0]-b[0]) > 0; });

// Perspektif 4 titik ada di tab Optics. editPts = sedang mengatur titik (bukan kotak crop)
let editPts = false, ptsStart = null, corner = -1;
const onPts = () => tab === 'Crop' && editPts;
const startQuad = () => [[.2,.2],[.8,.2],[.8,.8],[.2,.8]];
const geoShown = shown; // saat menaruh titik, koreksi dimatikan agar sudut asli terlihat
shown = () => { const e = geoShown(); return onPts() ? { ...e, quad: null } : before ? { ...e, quad: cur.edit.quad } : e; };

function endPts(apply) {
  if (apply) cur.edit.quad ||= startQuad(); else cur.edit.quad = ptsStart;
  editPts = false; changed(); panel();
}
function perspective() {
  const start = () => { ptsStart = structuredClone(cur.edit.quad); editPts = true; render(); panel(); };
  return sec('Perspective', note(editPts ? 'Drag the 4 points onto the corners of something that should be a rectangle, then tap ✓.' : 'Straighten a tilted surface with 4 points.'),
    row(btn(cur.edit.quad || editPts ? 'Edit points' : 'Set 4 points', start, editPts),
      ...(cur.edit.quad ? [btn('Remove', () => { cur.edit.quad = null; editPts = false; changed(); panel(); })] : [])));
}

const geoOverlay = overlay;
overlay = screen => {
  geoOverlay(screen);
  if (!cur || !onPts()) return;
  ov.hidden = false;
  Object.assign(ov.style, { left: view.offsetLeft+'px', top: view.offsetTop+'px', width: view.offsetWidth+'px', height: view.offsetHeight+'px' });
  const W = ov.width = view.offsetWidth, H = ov.height = view.offsetHeight;
  const p = (cur.edit.quad || startQuad()).map(s => { const [x, y] = toScr(s); return [x*W, y*H]; });
  for (const [c, w] of [['#000a', 4], ['#fff', 1.5]]) { og.strokeStyle = c; og.lineWidth = w; og.beginPath(); p.forEach(q => og.lineTo(...q)); og.closePath(); og.stroke(); }
  p.forEach(([x, y]) => { og.beginPath(); og.arc(x, y, 10, 0, 7); og.fillStyle = '#fff'; og.fill(); og.strokeStyle = '#000'; og.lineWidth = 2; og.stroke(); });
};
const geoDown = ov.onpointerdown, geoMove = ov.onpointermove, geoUp = ov.onpointerup;
ov.onpointerdown = e => {
  if (!onPts()) return geoDown(e);
  const v = at(e), b = ov.getBoundingClientRect();
  cur.edit.quad ||= startQuad();
  corner = cur.edit.quad.findIndex(s => { const q = toScr(s); return Math.hypot((q[0]-v[0])*b.width, (q[1]-v[1])*b.height) < 30; });
  ov.setPointerCapture(e.pointerId);
};
ov.onpointermove = e => {
  if (!onPts()) return geoMove(e);
  if (corner < 0) return;
  const q = cur.edit.quad.map(p => [...p]); q[corner] = toSrc(at(e));
  if (convex(q)) { cur.edit.quad = q; changed(); }
};
ov.onpointerup = ov.onpointercancel = e => { if (!onPts()) return geoUp(e); corner = -1; };

const geoOptics = TABS.Optics;
TABS.Optics = () => {
  const a = cur.edit.adj;
  if (editPts) return [perspective()];
  // slider Transform digabung ke Perspective: titik untuk cara cepat, slider untuk penyetelan halus
  const main = perspective(), rest = geoOptics().filter(d => {
    if (d.firstChild.textContent !== 'Transform') return true;
    main.append(...[...d.children].slice(1));
  });
  return [main, ...rest, sec('Fisheye & lens', slider('fisheye', 'Fisheye', 0, 100), slider('distortion', 'Distortion'), note('Distortion: + bulge, − defish.'), slider('dist2', 'Edge curve'), slider('defringe', 'Defringe', 0, 100),
    row(btn('Fill frame', () => { a.dfill = a.dfill ? 0 : 100; changed(); panel(); }, !!a.dfill)))];
};
const geoPanel = panel;
panel = () => { if (cur) cur.edit.quad ??= null; if (tab !== 'Crop') editPts = false; geoPanel(); };
