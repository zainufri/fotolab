// Toolbar ringkas: yang sering dipakai tetap di luar, sisanya masuk menu "⋯"
const TB_ITEMS = { z1: 'Actual size (100%)', zsplit: 'Split before / after', zclip: 'Clipping warning', snapBtn: 'Snapshot', copy: 'Copy edit', pasteBtn: 'Paste edit', zstrip: 'Filmstrip', zcull: 'Rating bar', fs: 'Full screen', themeBtn: 'Light / dark mode' };
const TB_KEEP = ['zsplit', 'zclip', 'zstrip', 'zcull', 'themeBtn']; // tombol on/off: menu tidak ditutup
// sengaja bukan class .pop: pintasan crop menganggap .pop = dialog terbuka
const moreMenu = el('div', { id: 'moreMenu', hidden: true });
const moreBtn = el('button', { id: 'moreBtn', type: 'button', title: 'More', ariaLabel: 'More', ariaExpanded: 'false', innerHTML: ico('M5 12h.01M12 12h.01M19 12h.01') });
document.body.append(moreMenu);
function showMore(on) {
  moreMenu.hidden = !on; moreBtn.ariaExpanded = String(on); moreBtn.classList.toggle('on', on);
  if (!on) return;
  const r = moreBtn.getBoundingClientRect();
  moreMenu.style.top = r.bottom + 8 + 'px';
  moreMenu.style.left = Math.max(8, Math.min(r.right - moreMenu.offsetWidth, innerWidth - moreMenu.offsetWidth - 8)) + 'px';
}
function tbGather() { // dipanggil ulang tiap skin.js menata ulang header
  for (const [id, label] of Object.entries(TB_ITEMS)) { const b = document.getElementById(id); if (b) { b.dataset.label = label; moreMenu.append(b); } }
  head.insertBefore(moreBtn, $('#tRight'));
}
tbGather();
[roomy, phone, zoomTop].forEach(m => m.addEventListener('change', () => { showMore(false); tbGather(); }));
moreBtn.onclick = () => showMore(moreMenu.hidden);
moreMenu.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !TB_KEEP.includes(b.id)) setTimeout(() => showMore(false)); });
addEventListener('pointerdown', e => { if (!moreMenu.hidden && !e.target.closest('#moreMenu,#moreBtn')) showMore(false); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !moreMenu.hidden) { e.stopImmediatePropagation(); showMore(false); } }, true);
