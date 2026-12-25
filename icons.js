// Histogram bisa dilipat, tombol teks jadi ikon (nama tetap muncul sebagai tooltip)
const histo = $('#histo'), histoBox = el('details', { id: 'histoBox' }, el('summary', { textContent: 'Histogram' }));
histo.before(histoBox); histoBox.append(histo);
try { histoBox.open = localStorage.getItem('fotolab-histo') === '1'; } catch {}
histoBox.ontoggle = () => { try { localStorage.setItem('fotolab-histo', histoBox.open ? '1' : '0'); } catch {} };

const P = {
  drop: 'M12 3s7 7 7 11a7 7 0 0 1-14 0c0-4 7-11 7-11z',
  bw: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M12 8h7.5M12 12h9M12 16h7.5',
  palette: 'M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500S14 16 16 16h2a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM7.500 11h.010M10 7.500h.010M15 7.500h.010',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  brush: 'M4 20c4 0 6-1 6-4a3 3 0 0 0-6 1c0 1.500-.500 2.500 0 3zM10 14L20 4',
  none: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M6 6l12 12',
  points: 'M7 5h10M19 7v10M17 19H7M5 17V7M3 3h4v4H3zM17 3h4v4h-4zM17 17h4v4h-4zM3 17h4v4H3z',
  check: 'M4 12l5 5L20 6', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  fill: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  unshape: 'M4 4h16v16H4zM9 9l6 6M15 9l-6 6'
};
const BY_SECTION = {
  'Color mixer': { 'Color': P.palette, 'B&W': P.bw },
  'Vignette': { 'Highlight': P.sun, 'Color': P.drop, 'Paint': P.brush },
  'Limit by': { 'None': P.none, 'Luminance': P.sun, 'Color': P.drop },
  '4-point upright': { 'Edit points': P.points, 'Apply': P.check, 'Remove': P.trash },
  'Fisheye & lens': { 'Fill frame': P.fill },
  'LUT (.cube)': { 'Import .cube': P.upload, 'None': P.none, 'Delete LUT': P.trash }
};
function iconify() {
  document.querySelectorAll('#panel button').forEach(b => {
    const label = b.textContent.trim(), sec_ = b.closest('details')?.firstChild.textContent;
    if (b.classList.contains('tile')) {
      if (/\d/.test(label)) return; // rasio, nomor mask/shape, 90°: angkanya perlu
      if (label === 'Shape') b.querySelector('svg').innerHTML = `<path d="${P.unshape}"/>`;
      b.classList.add('icononly'); b.title = label === 'Shape' ? 'Delete shape' : label === 'Mask' ? 'Delete mask' : label === 'All' ? 'Delete all' : label;
    } else if (BY_SECTION[sec_]?.[label]) {
      b.innerHTML = svg(BY_SECTION[sec_][label]); b.title = b.ariaLabel = label; b.classList.add('ib');
    } else if (/^(RGB|R|G|B)$/.test(label)) {
      b.innerHTML = ''; b.className += ' chan chan-' + label.toLowerCase(); b.title = b.ariaLabel = label + ' curve';
    }
  });
}
const iconified = panel;
panel = () => { iconified(); iconify(); };
if (cur) panel();
