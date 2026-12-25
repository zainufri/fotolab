// Tombol centang / batal saat crop. Centang menerapkan, batal mengembalikan crop sebelum tab dibuka.
let cropStart = null;
const cropIcon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
function endCrop(apply) {
  if (!cur) return;
  if (onPts()) return endPts(apply); // ✓ / ✕ saat mengatur titik hanya menutup mode titik
  if (tab !== 'Crop') return;
  if (!apply && cropStart) { cur.edit.crop = structuredClone(cropStart.crop); cur.edit.quad = structuredClone(cropStart.quad); T.ratio = 0; changed(); }
  tab = 'Light'; panel(); render(); fit();
}
const cropBar = el('div', { id: 'cropbar', hidden: true },
  el('button', { innerHTML: cropIcon('M6 6l12 12M18 6L6 18'), title: 'Cancel crop (Esc)', ariaLabel: 'Cancel crop', onclick: () => endCrop(false) }),
  el('button', { className: 'ok', innerHTML: cropIcon('M4 12l5 5L20 6'), title: 'Apply crop (Enter)', ariaLabel: 'Apply crop', onclick: () => endCrop(true) }));
$('main').append(cropBar);

const cropPanel = panel;
panel = () => {
  cropPanel();
  const on = tab === 'Crop' && !!cur;
  if (on && cropStart?.p !== cur) cropStart = { p: cur, crop: structuredClone(cur.edit.crop), quad: structuredClone(cur.edit.quad ?? null) };
  if (!on) cropStart = null;
  const show = on || (!!cur && onPts());
  cropBar.hidden = !show; document.body.classList.toggle('cropping', show);
};
addEventListener('keydown', e => {
  if ((tab !== 'Crop' && !onPts()) || (e.key !== 'Enter' && e.key !== 'Escape') || document.querySelector('dialog[open],.pop')) return;
  if (e.key === 'Enter' && e.target.matches('button,summary')) return;
  e.preventDefault(); endCrop(e.key === 'Enter');
});
