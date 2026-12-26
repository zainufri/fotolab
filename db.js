// Wrapper IndexedDB. VC = record foto baru yang berbagi blobId.
const DB = (() => {
  let p;
  const open = () => p ||= new Promise((ok, no) => {
    const r = indexedDB.open('fotolab', 2);
    r.onupgradeneeded = () => {
      const d = r.result, make = (n, o) => d.objectStoreNames.contains(n) || d.createObjectStore(n, o);
      make('photos', { keyPath: 'id' }); make('blobs'); make('albums', { keyPath: 'id' }); make('presets', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const run = async (store, mode, fn) => {
    const db = await open();
    return new Promise((ok, no) => {
      const t = db.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error);
    });
  };
  return {
    all: s => run(s, 'readonly', o => o.getAll()),
    keys: s => run(s, 'readonly', o => o.getAllKeys()),
    get: (s, k) => run(s, 'readonly', o => o.get(k)),
    put: (s, v, k) => v?.video ? Promise.resolve() : run(s, 'readwrite', o => o.put(v, k)),
    del: (s, k) => run(s, 'readwrite', o => o.delete(k))
  };
})();
