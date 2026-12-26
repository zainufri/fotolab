/* ---------- Settings: tema + atur workspace ---------- */
const UI_KEY = 'fotolab-ui';
let ui = { off: {}, order: [], auto: false };
try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_KEY)) }; } catch {}
const uiSave = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch {} };
const tabOrder = () => [...new Set([...ui.order.filter(t => Object.keys(TABS).includes(t)), ...Object.keys(TABS)])];
const tabName = t => ICON[t]?.[0] || t;
const barItems = () => [...document.querySelectorAll('header > *, #zoom > button, #moreMenu > button')]
  .filter(b => (b.id || b.title) && !['tLeft', 'export', 'moreBtn', 'zoom', 'adds'].includes(b.id));
const barLabel = b => b.dataset.label || b.title || b.ariaLabel || b.id;
const barKey = b => 'bar:' + barLabel(b); // nama kembar = satu sakelar

function applyUI() {
  barItems().forEach(b => b.classList.toggle('u-off', !!ui.off[barKey(b)]));
  const keys = Object.keys(TABS), order = tabOrder();
  [...$('#tabs').children].forEach((b, i) => { b.style.order = order.indexOf(keys[i]); b.classList.toggle('u-off', !!ui.off['tab:' + keys[i]]); });
  document.querySelectorAll('#left details[data-sec]').forEach(d => d.classList.toggle('u-off', !!ui.off['left:' + d.dataset.sec]));
  document.querySelectorAll('#panel details').forEach(d => d.classList.toggle('u-off', !!ui.off[`sec:${tab === 'Point' ? 'Effects' : tab}:${d.firstChild.textContent}`]));
  const kind = tab === 'Heal' ? 'rt:' : tab === 'Mask' ? 'mk:' : null;
  if (!kind) return;
  const tools = [...document.querySelectorAll('#panel .tools button')];
  tools.forEach(b => b.classList.toggle('u-off', !!ui.off[kind + b.textContent]));
  // alat aktif disembunyikan: pindah ke alat pertama yang masih tampil
  if (tools.some(b => b.matches('.on.u-off'))) tools.find(b => !b.matches('.u-off'))?.click();
}
const uiPanel = panel;
panel = () => {
  const shown = tabOrder().filter(t => !ui.off['tab:' + t]);
  if (ui.off['tab:' + tab] && shown.length) tab = shown[0];
  uiPanel(); applyUI();
  if (tab !== 'Color' && engine?.skinShow) { engine.skinShow = false; render(); }
};

const auto = matchMedia('(prefers-color-scheme: light)');
const followSystem = () => { if (ui.auto) setTheme(auto.matches); };
auto.addEventListener('change', followSystem);
themeBtn.addEventListener('click', () => { ui.auto = false; uiSave(); });

function sectionNames() { // gambar tiap tab sebentar untuk membaca judul bagiannya
  if (!cur) return {};
  const keep = tab, out = {};
  for (const t of Object.keys(TABS)) {
    tab = t; uiPanel();
    out[t] = [...document.querySelectorAll('#panel details')].map(d => d.firstChild.textContent);
  }
  tab = keep; panel();
  return out;
}

const link = (textContent, href) => el('a', { textContent, href, target: '_blank', rel: 'noopener' });
function creditsPage() {
  const para = t => el('p', { textContent: t }), utm = '?utm_source=unsplash&utm_medium=referral&utm_content=creditCopyText';
  return [el('b', { textContent: 'About Torro' }),
    para('Torro is a photo and video editor that runs in your browser. It covers light, color, skin tone, curves, masks, retouching, crop, and presets. It works offline, and your photos stay on your device.'),
    el('b', { textContent: 'Creator' }),
    para('Torro is independently designed and developed by Zainufri Aziz, a Visual Communication Design (DKV) student at UPN “Veteran” Jawa Timur.'),
    para('Driven by an interest in systematic layout, brand identity systems, typography, and digital product design, Zainufri built Torro as a solo project and a practical aid for fellow students, designers, and photographers.'),
    el('b', { textContent: 'Preset cover photo' }),
    el('p', {}, 'Photo by ', link('Alexander Grey', 'https://unsplash.com/id/@sharonmccutcheon' + utm), ' on ',
      link('Unsplash', 'https://unsplash.com/id/foto/berbagai-macam-botol-kaca-Z32N5XVeDlI' + utm))];
}
const dlg = el('dialog', { id: 'settings' });
document.body.append(dlg);
const redo = () => { uiSave(); panel(); applyUI(); drawSettings(); };
function check(key, label) {
  const i = el('input', { type: 'checkbox', checked: !ui.off[key], onchange: () => {
    if (i.checked) delete ui.off[key]; else ui.off[key] = 1;
    // minimal satu tab panel harus tampil
    if (Object.keys(TABS).every(t => ui.off['tab:' + t])) delete ui.off[key];
    redo();
  } });
  return el('label', { className: 'opt' }, el('span', { textContent: label }), i);
}
let secs = {}, page = 'Look', openTab = null;
function move(t, step) {
  const o = tabOrder(), i = o.indexOf(t), j = i + step;
  if (j < 0 || j >= o.length) return;
  [o[i], o[j]] = [o[j], o[i]]; ui.order = o; redo();
}
function width(k, label) {
  return el('label', { className: 'opt' }, el('span', { textContent: label }),
    el('input', { type: 'range', min: SIZES[k].min, max: SIZES[k].max, value: used[k] || SIZES[k].def,
      oninput: e => { setSize(k, +e.target.value); savePref(); if (cur) { fit(); render(); } } }));
}
const seg3 = items => el('div', { className: 'pick' }, ...items.map(([name, on, fn]) => btn(name, fn, on)));
function barRow(b) { // ikon asli tombolnya, supaya tahu yang mana
  const row = check(barKey(b), barLabel(b)), svg = b.querySelector('svg'), pic = el('i');
  pic.append(svg ? svg.cloneNode(true) : b.textContent.trim().slice(0, 3));
  row.prepend(pic); return row;
}
function tabRow(t) {
  const open = openTab === t;
  const head = el('div', { className: 'row' },
    Object.assign(btn((open ? '▾ ' : '▸ ') + tabName(t), () => { openTab = open ? null : t; drawSettings(); }), { className: 'name', ariaExpanded: String(open) }),
    check('tab:' + t, ''));
  head.lastChild.querySelector('input').ariaLabel = 'Show ' + tabName(t);
  if (!open) return head;
  const tools = t === 'Heal' ? ['rt:', RT.map(r => r[1])] : t === 'Mask' ? ['mk:', ['Brush', 'Wand', 'Lasso', 'Linear', 'Radial']] : null;
  const names = secs[t] || [];
  return el('div', {}, head, el('div', { className: 'inside' },
    ...(tools ? [el('b', { textContent: 'Tools' }), ...tools[1].map(n => check(tools[0] + n, n))] : []),
    ...(names.length ? [el('b', { textContent: 'Sections' }), ...names.map(n => check(`sec:${t}:${n}`, n))] : []),
    ...(!cur ? [el('p', { className: 'note', textContent: 'Open a photo to see the sections.' })] : []),
    el('b', { textContent: 'Position' }), seg3([['Move left', false, () => move(t, -1)], ['Move right', false, () => move(t, 1)]])));
}
function drawSettings() {
  const top = dlg.scrollTop, light = document.documentElement.classList.contains('light');
  const theme = (name, on, fn) => [name, on, () => { fn(); uiSave(); drawSettings(); }];
  const hint = t => el('p', { className: 'note', textContent: t });
  const body = {
    Look: () => [el('b', { textContent: 'Theme' }), seg3([
        theme('Dark', !ui.auto && !light, () => { ui.auto = false; setTheme(false); }),
        theme('Light', !ui.auto && light, () => { ui.auto = false; setTheme(true); }),
        theme('System', ui.auto, () => { ui.auto = true; followSystem(); })]),
      ...(phone.matches ? [] : [el('b', { textContent: 'Size' }), width('rw', 'Edit panel'), width('lw', 'Left bar')])],
    'Top bar': () => [hint('Turn off the buttons you don’t use.'),
      ...[...new Map(barItems().map(b => [barKey(b), b])).values()].map(barRow)],
    Sync: () => syncPage(),
    Credits: () => creditsPage(),
    Panels: () => [hint('Switch a tab off, or tap its name to choose what’s inside.'), ...tabOrder().map(tabRow),
      el('b', { textContent: 'Left bar' }), ...['Album', 'Preset', 'Snapshot', 'History'].map(n => check('left:' + n, n))]
  };
  const content = el('section', { className: 'body' }, el('h4', { textContent: page }), ...body[page]());
  if (page !== 'Sync' && page !== 'Credits') content.append(Object.assign(btn('Reset all', () => { ui.off = {}; ui.order = []; setSize('rw', null); setSize('lw', null); savePref(); redo(); }), { className: 'reset' }));
  dlg.replaceChildren(
    el('div', { className: 'head' }, el('h3', { textContent: 'Settings' }), btn('Done', () => dlg.close())),
    el('nav', {}, ...['Look', 'Top bar', 'Panels', 'Sync', 'Credits'].map(n => btn(n, () => { page = n; drawSettings(); dlg.scrollTop = 0; }, n === page))),
    content);
  dlg.scrollTop = top;
}
$('#sidetools').append(el('button', { id: 'setBtn', type: 'button', title: 'Settings', ariaLabel: 'Settings',
  innerHTML: ico('M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM10.5 3h3l.5 2.3 1.6.9 2.2-.7 1.5 2.6-1.7 1.6v1.6l1.7 1.6-1.5 2.6-2.2-.7-1.6.9-.5 2.3h-3l-.5-2.3-1.6-.9-2.2.7-1.5-2.6 1.7-1.6v-1.6L4.7 8.1l1.5-2.6 2.2.7 1.6-.9z') + '<span>Settings</span>',
  onclick: () => { secs = sectionNames(); drawSettings(); dlg.showModal(); } }));
new MutationObserver(() => document.querySelectorAll('#left details[data-sec]').forEach(d => d.classList.toggle('u-off', !!ui.off['left:' + d.dataset.sec])))
  .observe($('#left'), { childList: true, subtree: true });
followSystem(); panel(); applyUI();

/* ---------- Point jadi bagian lipat di tab Effects ---------- */
// Mode 'Point' tetap ada (dipakai untuk ketuk/geser titik di foto), hanya tombol tabnya yang hilang
delete TABS.Point; delete ui.off['tab:Point'];
const fxOnly = TABS.Effects;
const fxWithPoints = () => {
  const [points, ...rest] = upPanel();
  const box = sec('Point adjust', ...[...points.children].slice(1), ...rest);
  box.ontoggle = () => {
    if (!box.isConnected || box.open === (tab === 'Point')) return;
    box.open ? opened.add('Point adjust') : opened.delete('Point adjust');
    panel();
  };
  return [...fxOnly(), box];
};
TABS.Effects = fxWithPoints;
Object.defineProperty(TABS, 'Point', { value: fxWithPoints, writable: true, configurable: true, enumerable: false });
const pointPanel = panel;
panel = () => {
  if (tab === 'Effects' || tab === 'Point') tab = opened.has('Point adjust') ? 'Point' : 'Effects';
  pointPanel();
  if (tab === 'Point') $('#tabs').children[Object.keys(TABS).indexOf('Effects')]?.classList.add('on');
  if (cur) render();
};
panel();
