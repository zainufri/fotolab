// Color Match: pindahkan mood warna gambar referensi ke 3D LUT (.cube), offline.
// Reinhard color transfer di OKLab, opsional per zona (shadow/mid/highlight) dan histogram matching untuk L.
const CM = (() => {
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const gam = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
  const clamp = v => Math.min(1, Math.max(0, v));
  const toLab = (r, g, b) => { // matriks Björn Ottosson
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b), m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b), s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
    return [.2104542553*l + .793617785*m - .0040720468*s, 1.9779984951*l - 2.428592205*m + .4505937099*s, .0259040371*l + .7827717662*m - .808675766*s];
  };
  const toRgb = (L, a, b) => {
    const l = (L + .3963377774*a + .2158037573*b) ** 3, m = (L - .1055613458*a - .0638541728*b) ** 3, s = (L - .0894841775*a - 1.291485548*b) ** 3;
    return [4.0767416621*l - 3.3077115913*m + .2309699292*s, -1.2684380046*l + 2.6097574011*m - .3413193965*s, -.0041960863*l - .7034186147*m + 1.707614701*s].map(v => clamp(gam(clamp(v))));
  };
  const smooth = (x, y, v) => { const t = clamp((v - x) / (y - x)); return t * t * (3 - 2 * t); };
  // bobot lembut supaya batas zona tidak menimbulkan banding
  const zones = L => { const s = 1 - smooth(.25, .45, L), h = smooth(.55, .75, L); return [s, 1 - s - h, h]; };

  function moments(px, weight) {
    let n = 0; const sum = [0,0,0], sq = [0,0,0];
    for (const p of px) {
      const w = weight(p); n += w;
      for (let c = 0; c < 3; c++) { sum[c] += w * p[c]; sq[c] += w * p[c] * p[c]; }
    }
    const mean = sum.map(v => v / (n || 1));
    return { n, mean, sd: mean.map((m, c) => Math.sqrt(Math.max(0, sq[c] / (n || 1) - m * m))) };
  }
  // rgba: piksel 8-bit dari canvas
  function stats(rgba) {
    const px = [];
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i+3] > 127) px.push(toLab(rgba[i] / 255, rgba[i+1] / 255, rgba[i+2] / 255));
    if (!px.length) throw new Error('the image is empty');
    const all = moments(px, () => 1);
    const zone = [0,1,2].map(z => { const m = moments(px, p => zones(p[0])[z]); return m.n > px.length * .02 ? m : null; });
    // CDF kecerahan 256 bin, dengan 2% sebaran rata supaya kurvanya selalu naik dan hitam/putih tetap di ujung
    const hist = new Float64Array(256).fill(.02 / 256), cdf = new Float64Array(257);
    for (const p of px) hist[Math.min(255, Math.floor(clamp(p[0]) * 256))] += .98 / px.length;
    for (let i = 0; i < 256; i++) cdf[i+1] = cdf[i] + hist[i];
    return { all, zone, cdf };
  }
  function matchL(L, src, ref) {
    const x = clamp(L) * 256, i = Math.min(255, Math.floor(x)), q = src[i] + (src[i+1] - src[i]) * (x - i);
    let lo = 0, hi = 256;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; ref[mid] <= q ? lo = mid : hi = mid; }
    return (lo + clamp((q - ref[lo]) / (ref[hi] - ref[lo] || 1))) / 256;
  }
  // rasio σ dibatasi: sumber yang nyaris polos tidak boleh meledak jadi warna neon
  const move = (v, s, r, c) => r.mean[c] + Math.min(3, r.sd[c] / Math.max(s.sd[c], 1e-4)) * (v - s.mean[c]);
  function transfer(rgb, src, ref, opt) {
    const lab = toLab(...rgb);
    const L = opt.histogram ? matchL(lab[0], src.cdf, ref.cdf) : move(lab[0], src.all, ref.all, 0);
    const w = opt.split ? zones(lab[0]) : null;
    const ab = [1, 2].map(c => !w ? move(lab[c], src.all, ref.all, c)
      : w.reduce((sum, k, z) => { const both = src.zone[z] && ref.zone[z]; return sum + k * move(lab[c], both ? src.zone[z] : src.all, both ? ref.zone[z] : ref.all, c); }, 0));
    return toRgb(clamp(L), ...ab);
  }
  function cube(title, N, f) { // R berubah paling cepat, lalu G, lalu B
    const out = [`TITLE "${title.replace(/["\r\n]/g, '')}"`, `LUT_3D_SIZE ${N}`];
    for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++)
      out.push(f([r / (N-1), g / (N-1), b / (N-1)]).map(v => v.toFixed(6)).join(' '));
    return out.join('\n') + '\n';
  }
  return { stats, transfer, cube, toLab, toRgb };
})();

/* ---------- Sambungan ke aplikasi ---------- */
const cmOpt = { split: true, histogram: true };
let cmLast = null; // { id, src, ref, title } untuk membangun ulang saat opsi diubah

function cmSample(source, w, h) { // lebar 180 px sudah cukup untuk statistik
  const k = Math.min(1, 180 / Math.max(w, h)), c = el('canvas', { width: Math.max(1, Math.round(w*k)), height: Math.max(1, Math.round(h*k)) });
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}
function cmTrimBars({ data, width, height }) { // buang bilah hitam letterbox pada screenshot film
  const dark = (x, y) => { const o = (y*width + x)*4; return Math.max(data[o], data[o+1], data[o+2]) < 12; };
  const row_ = y => [...Array(width).keys()].every(x => dark(x, y)), col = x => [...Array(height).keys()].every(y => dark(x, y));
  let t = 0, b = height, l = 0, r = width;
  while (t < b && row_(t)) t++;
  while (b > t && row_(b-1)) b--;
  while (l < r && col(l)) l++;
  while (r > l && col(r-1)) r--;
  if (b - t < 4 || r - l < 4) return data;
  const out = [];
  for (let y = t; y < b; y++) out.push(...data.subarray((y*width + l)*4, (y*width + r)*4));
  return out;
}
function cmSource() { // tampilan saat ini SEBELUM LUT (LUT diterapkan setelah penyesuaian)
  const clip = engine.clip; engine.clip = false; engine.ov = -1;
  draw({ ...cur.edit, lutId: null, adj: { ...cur.edit.adj, vignette: 0, grain: 0, bloom: 0, halation: 0 } });
  const s = cmSample(view, view.width, view.height).data;
  engine.clip = clip; draw(shown()); render();
  return s;
}
async function cmStore(id, title, src, ref) {
  const text = CM.cube(title, 33, rgb => CM.transfer(rgb, src, ref, cmOpt));
  await DB.put('blobs', text, 'lut:' + id); LUTS.set(id, { ...parseCube(text), id });
  engine.lk = null; // tekstur LUT harus diunggah ulang
}
async function cmApply(file) {
  if (!cur || !file) return;
  if (cur.edit.adj.bw) return toast('Turn off Black & White first');
  const target = cur;
  try {
    const bmp = await decode(file), img = cmSample(bmp, bmp.width, bmp.height); bmp.close();
    if (cur !== target) return;
    const ref = CM.stats(cmTrimBars(img)), src = CM.stats(cmSource());
    const id = uid(), name = 'Match · ' + file.name.replace(/\.\w+$/, '').slice(0, 24);
    await cmStore(id, name, src, ref);
    localStorage.setItem('fotolab-luts', JSON.stringify([...lutList(), { id, name, match: true }]));
    cmLast = { id, src, ref, title: name };
    cur.edit.lutId = id; cur.edit.adj.lutamt = 80; changed(); panel(); render();
    toast('Look applied. Adjust Intensity for strength.');
  } catch (e) { toast('Color match failed: ' + e.message); }
}
async function cmRebuild() {
  const m = cmLast; if (!m || cur?.edit.lutId !== m.id) return;
  try { await cmStore(m.id, m.title, m.src, m.ref); render(); }
  catch (e) { toast('Color match failed: ' + e.message); }
}
async function cmDownload() { // intensitas saat ini ikut dipanggang ke file
  const entry = lutList().find(l => l.id === cur?.edit.lutId); if (!entry) return;
  try {
    const stored = await DB.get('blobs', 'lut:' + entry.id), lut = parseCube(stored), k = (cur.edit.adj.lutamt ?? 100) / 100, N = lut.n;
    const raw = stored.split('\n').filter(l => /^[\d.-]/.test(l)).map(l => l.trim().split(/\s+/).map(Number));
    const text = CM.cube(entry.name, N, rgb => {
      const [r, g, b] = rgb.map(v => Math.round(v * (N-1))), out = raw[b*N*N + g*N + r];
      return rgb.map((v, c) => v + (out[c] - v) * k);
    });
    const file = new File([text], entry.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '_') + '.cube', { type: 'text/plain' });
    if (touch && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] }).catch(() => {});
    const url = URL.createObjectURL(file), a = el('a', { href: url, download: file.name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { toast('Couldn’t save the LUT: ' + e.message); }
}

const cmInput = el('input', { type: 'file', accept: 'image/*', hidden: true });
cmInput.onchange = () => { const f = cmInput.files[0]; cmInput.value = ''; cmApply(f); };
document.body.append(cmInput);
opened.add('Color Match');
const cmTab = TABS.Color;
TABS.Color = () => {
  const list = cmTab(), active = lutList().find(l => l.id === cur.edit.lutId);
  const check = (key, label) => {
    const input = el('input', { type: 'checkbox', checked: cmOpt[key] });
    input.onchange = () => { cmOpt[key] = input.checked; cmRebuild(); };
    return el('label', { className: 'check' }, input, label);
  };
  const section = sec('Color Match',
    row(btn('Choose reference image', () => cmInput.click()), ...(active?.match ? [btn('Download .cube', cmDownload)] : [])),
    check('split', 'Split shadows / highlights'), check('histogram', 'Match contrast curve'),
    note('Copies the color mood of a film still or photo. It is saved as a LUT below; Intensity sets the strength.'));
  const i = list.findIndex(d => d.firstChild?.textContent === 'LUT (.cube)');
  list.splice(i < 0 ? list.length : i, 0, section);
  return list;
};
