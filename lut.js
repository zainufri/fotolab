// Import 3D LUT .cube
const LUTS = new Map();
const lutList = () => { try { return JSON.parse(localStorage.getItem('fotolab-luts')) || []; } catch { return []; } };
function parseCube(text) {
  let n = 0, min = [0,0,0], max = [1,1,1]; const d = [];
  for (const line of text.split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'LUT_3D_SIZE') n = +p[1];
    else if (p[0] === 'DOMAIN_MIN') min = p.slice(1, 4).map(Number);
    else if (p[0] === 'DOMAIN_MAX') max = p.slice(1, 4).map(Number);
    else if (p.length === 3 && p.every(v => v !== '' && isFinite(v))) d.push(p.map(Number));
  }
  if (!(n >= 2 && n <= 129) || d.length !== n**3) throw new Error('not a valid 3D .cube file');
  const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n/cols), W = cols*n, data = new Uint8Array(W*rows*n*4);
  d.forEach((c, i) => { // merah berubah paling cepat
    const r = i % n, g = Math.floor(i/n) % n, b = Math.floor(i/(n*n)), o = ((Math.floor(b/cols)*n + g)*W + (b % cols)*n + r)*4;
    data.set([...c.map(v => Math.round((Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)*255)), 255], o);
  });
  return { n, cols, rows, data, min, max };
}
const lutFile = el('input', { type: 'file', accept: '.cube', multiple: true, hidden: true });
document.body.append(lutFile);
lutFile.onchange = async () => {
  for (const f of [...lutFile.files]) {
    try {
      const text = await f.text(), lut = parseCube(text), id = uid();
      await DB.put('blobs', text, 'lut:' + id); LUTS.set(id, { ...lut, id });
      localStorage.setItem('fotolab-luts', JSON.stringify([...lutList(), { id, name: f.name.replace(/\.cube$/i, '') }]));
      if (cur) { cur.edit.lutId = id; changed(); }
    } catch (e) { toast(`Couldn’t load ${f.name}: ${e.message}`); }
  }
  lutFile.value = ''; panel();
};
async function removeLut(id) {
  if (!await ask('Delete this LUT? Photos using it will lose the look.')) return;
  await DB.del('blobs', 'lut:' + id); LUTS.delete(id);
  localStorage.setItem('fotolab-luts', JSON.stringify(lutList().filter(l => l.id !== id)));
  if (cur?.edit.lutId === id) { cur.edit.lutId = null; changed(); }
  panel();
}
DEF.lutamt = 100;
const lutTab = TABS.Color;
TABS.Color = () => {
  const e = cur.edit; e.lutId ??= null; e.adj.lutamt ??= 100;
  const pickLut = id => () => { e.lutId = id; changed(); panel(); };
  return [...lutTab(), sec('LUT (.cube)',
    row(btn('Import .cube', () => lutFile.click()), btn('None', pickLut(null), !e.lutId), ...lutList().filter(l => !l.match).map(l => btn(l.name, pickLut(l.id), e.lutId === l.id))),
    ...(LUTS.has(e.lutId) && !lutList().find(l => l.id === e.lutId)?.match ? [slider('lutamt', 'Intensity', 0, 100), row(btn('Delete LUT', () => removeLut(e.lutId)))] : []))];
};
addEventListener('DOMContentLoaded', async () => {
  for (const { id } of lutList()) try { LUTS.set(id, { ...parseCube(await DB.get('blobs', 'lut:' + id)), id }); } catch {}
  if (cur) { panel(); render(); }
});
