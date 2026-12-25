// Naikkan versi CACHE setiap kali file berubah
const CACHE = 'fotolab-v9';
const FILES = ['./','index.html','style.css','db.js','shader.js','app.js','tools.js','workflow.js','ui.js','mask.js','gesture.js','manifest.json','icon-180.png','icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fotolab-') && n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
