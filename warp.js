// Kuas warp: dorong (push), langsingkan (slim), besarkan (bloat)
const WARP = { push: 'Drag to push face or body edges.', slim: 'Tap or brush to slim an area.', bloat: 'Tap or brush to enlarge, e.g. eyes.' };

// Medan pergeseran dikumpulkan di grid kasar, foto baru diambil ulang sekali (tidak makin buram)
function warpStroke(c, s) {
  const g = c.getContext('2d'), W = c.width, H = c.height, R = Math.max(2, s.r*Math.max(W, H));
  const pts = s.pts.map(p => [p[0]*W, p[1]*H]), k = (s.amt ?? 60)/100, e = 1 + (s.soft ?? 50)/50;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - R*1.5)), y0 = Math.max(0, Math.floor(Math.min(...ys) - R*1.5));
  const w = Math.min(W, Math.ceil(Math.max(...xs) + R*1.5)) - x0, h = Math.min(H, Math.ceil(Math.max(...ys) + R*1.5)) - y0;
  if (w < 2 || h < 2) return;
  const st = Math.max(1, Math.floor(R/20)), nx = Math.ceil(w/st) + 1, ny = Math.ceil(h/st) + 1;
  const fx = new Float32Array(nx*ny), fy = new Float32Array(nx*ny);
  const sample = (f, x, y) => { // bilinear pada grid
    const u = Math.min(nx-1.001, Math.max(0, x/st)), v = Math.min(ny-1.001, Math.max(0, y/st)), i = u|0, j = v|0, a = u-i, b = v-j, q = j*nx + i;
    return (f[q]*(1-a) + f[q+1]*a)*(1-b) + (f[q+nx]*(1-a) + f[q+nx+1]*a)*b;
  };
  const dab = (cx, cy, mx, my, z) => {
    const ox = fx.slice(), oy = fy.slice();
    const i1 = Math.min(nx-1, Math.ceil((cx+R)/st)), j1 = Math.min(ny-1, Math.ceil((cy+R)/st));
    for (let j = Math.max(0, Math.floor((cy-R)/st)); j <= j1; j++) for (let i = Math.max(0, Math.floor((cx-R)/st)); i <= i1; i++) {
      const px = i*st, py = j*st, d = ((px-cx)**2 + (py-cy)**2) / (R*R); if (d >= 1) continue;
      const t = (1-d)**e, qx = px - mx*t + (px-cx)*z*t, qy = py - my*t + (py-cy)*z*t, n = j*nx + i;
      fx[n] = qx - px + sample(ox, qx, qy); fy[n] = qy - py + sample(oy, qx, qy);
    }
  };
  const push = s.mode === 'push', sign = s.mode === 'slim' ? 1 : -1;
  if (!push) dab(pts[0][0]-x0, pts[0][1]-y0, 0, 0, sign*.4*k); // satu ketukan sudah terasa
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i-1], b = pts[i], dx = b[0]-a[0], dy = b[1]-a[1], n = Math.max(1, Math.ceil(Math.hypot(dx, dy)/(R*.2)));
    for (let m = 1; m <= n; m++) dab(a[0] + dx*m/n - x0, a[1] + dy*m/n - y0, push ? dx/n*k : 0, push ? dy/n*k : 0, push ? 0 : sign*.07*k);
  }
  const src = g.getImageData(x0, y0, w, h), out = g.createImageData(w, h), d = src.data, o = out.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = Math.min(w-1.001, Math.max(0, x + sample(fx, x, y))), v = Math.min(h-1.001, Math.max(0, y + sample(fy, x, y)));
    const i = u|0, j = v|0, a = u-i, b = v-j, q = (j*w + i)*4, p = (y*w + x)*4;
    for (let z = 0; z < 4; z++) o[p+z] = (d[q+z]*(1-a) + d[q+4+z]*a)*(1-b) + (d[q+w*4+z]*(1-a) + d[q+w*4+4+z]*a)*b;
  }
  g.putImageData(out, x0, y0);
}
const preWarp = applyHeals;
applyHeals = (c, list) => { // urutan sapuan dijaga; sapuan non-warp berurutan diteruskan sekaligus
  if (!list.some(s => WARP[s.mode])) return preWarp(c, list);
  list.forEach(s => WARP[s.mode] ? warpStroke(c, s) : preWarp(c, [s]));
};
