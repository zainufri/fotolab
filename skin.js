// Kerangka panel melayang: navigasi kiri, toolbar tengah, inspector kanan
// hanya untuk iPad yang membuka aplikasi dari Layar Utama
if (navigator.standalone && Math.min(screen.width, screen.height) >= 700) document.documentElement.classList.add('ipad-app');
const logo = (src, cls) => el('img', { src, alt: 'Torro', className: cls });
const title = el('div', { className: 'doc' }), seg = el('div', { className: 'seg' });
const nav = el('div', { id: 'nav' }, el('div', { className: 'brand', textContent: 'Torro' }), title, seg);
const side = el('div', { id: 'side' });
const head = $('header'), importBtn = $('#file').parentElement;
document.body.append(nav, side);
nav.append($('#left'));
$('header b').replaceWith(logo('mark-putih.svg', 'mini'));
side.append($('#tabs'), $('#right'));
const roomy = matchMedia('(min-width:1100px)'), phone = matchMedia('(max-width:700px)'), zoomTop = matchMedia('(min-width:1400px)');
const fsBtn = el('button', { id: 'fs', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>' });
head.append(fsBtn);
function arrange() {
  seg.append($('#mGal'), $('#mEdit')); seg.after(importBtn); // galeri & impor hanya di menu samping
  head.append($('#export'), fsBtn);
  if (zoomTop.matches) head.prepend($('#zoom')); else if (phone.matches) $('#tLeft').after($('#zoom')); else $('main').append($('#zoom'));
  document.body.classList.toggle('noL', !roomy.matches);
}
roomy.onchange = phone.onchange = zoomTop.onchange = arrange; arrange();
const skinStrip = strip;
strip = () => {
  skinStrip();
  title.replaceChildren(el('b', { textContent: cur?.name || 'No photo yet' }), el('span', { textContent: cur ? `${cur.w} × ${cur.h} px` : 'Import to start editing' }));
};
strip();
addEventListener('pointerdown', e => { if (!roomy.matches && !e.target.closest('#nav,#tLeft,dialog,.pop')) document.body.classList.add('noL'); });
