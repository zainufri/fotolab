// Naikkan versi CACHE setiap kali file berubah
const CACHE = 'fotolab-v75';
const FILES = ['./','index.html','style.css','db.js','shader.js','app.js','tools.js','workflow.js','ui.js','mask.js','color.js','geometry.js','layout.js','gesture.js','lut.js','view.js','skin.js','icons.js','panels.js','crop.js','extra.js','retouch.js','fill.js','warp.js','stabilizer.js','video.js','autosave.js','colormatch.js','toolbar.js','skin.css','mark-putih.svg','horizontal-putih.svg','manifest.json','icon-180.png','icon-512.png','icon-192.png','icon-maskable-192.png','icon-maskable-512.png','icon-monochrome-512.png','favicon.svg','favicon.ico'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fotolab-') && n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
