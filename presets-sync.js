/* ---------- Sinkron preset lewat Supabase (hanya preset, bukan foto) ----------
   Local-first: preset selalu tersimpan di IndexedDB, cloud menyusul saat login.
   URL dan key ada di supabase-config.js. */
const PresetCloud = (() => {
  const STATE = 'fotolab-cloud', TABLE = 'presets';

  try { localStorage.removeItem('fotolab-sync'); } catch {} // buang token GitHub dari versi lama

  let state = { users: {}, gone: [] };
  try { state = { ...state, ...JSON.parse(localStorage.getItem(STATE)) }; } catch {}
  const keep = () => { try { localStorage.setItem(STATE, JSON.stringify(state)); } catch {} };

  const ready = !!window.supabase && /^https?:\/\//.test(SUPABASE_URL) && !SUPABASE_ANON_KEY.startsWith('YOUR_');
  const client = ready ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'pkce' } }) : null;

  let user = null, message = '', busy = null, again = false, timer = 0;
  const listeners = new Set();
  const say = t => { message = t; const n = document.querySelector('#syncMsg'); if (n) n.textContent = t; };
  const check = ({ data, error }) => { if (error) throw error; return data; };
  const uuid = () => crypto.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g,
    c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
  // jsonb mengubah urutan key, jadi perbandingan harus pakai urutan yang tetap
  const stable = v => Array.isArray(v) ? v.map(stable) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  const packed = p => p && JSON.stringify(stable({ name: p.name, data: p.data }));

  /* ----- Auth ----- */
  async function loginWithGoogle() {
    if (!client) throw new Error('Cloud sync is not set up.');
    // jendela dibuka langsung saat diklik (sebelum await) supaya tidak diblokir browser.
    // Editor tidak pernah dipindah ke Google, jadi video yang sudah diimpor tetap ada.
    const win = openWindow('', 'fotolab-login', 'popup,width=480,height=640');
    if (!win) throw new Error('Your browser blocked the sign-in window. Allow pop-ups for this site, then try again.');
    try {
      const { url } = check(await client.auth.signInWithOAuth({ provider: 'google',
        options: { redirectTo: new URL('auth.html', location.href).href, skipBrowserRedirect: true } }));
      win.location.href = url;
    } catch (e) { win.close(); throw e; }
  }
  async function logout() {
    if (client) check(await client.auth.signOut({ scope: 'local' }));
    say('');
  }
  async function getUser() { // dari sesi lokal, jadi tetap jalan saat offline
    return client ? check(await client.auth.getSession()).session?.user ?? null : null;
  }
  function onAuthChange(cb) { listeners.add(cb); return () => listeners.delete(cb); }

  /* ----- Data ----- */
  async function fetchPresets() {
    if (!client) return [];
    const all = [];
    for (let from = 0; ; from += 500) {
      const rows = check(await client.from(TABLE).select('id,name,data,created_at,updated_at').order('created_at').order('id').range(from, from + 499));
      all.push(...rows);
      if (rows.length < 500) return all;
    }
  }
  async function savePreset(name, presetData) {
    const p = { name, data: presetData };
    await addPreset(p); // simpan lokal dulu; DB.put memicu sinkron
    return p;
  }
  async function deletePreset(id) { // id lokal atau id cloud
    const map = state.users[user?.id]?.map || {};
    const local = Object.keys(map).find(k => map[k] === id) || id;
    await DB.del('presets', local);
    const i = presets.findIndex(p => p.id === local);
    if (i >= 0) presets.splice(i, 1);
    leftUI();
  }

  /* ----- Gabung 3 arah: perubahan di perangkat ini menang, sisanya ikut cloud ----- */
  const rawPut = DB.put, rawDel = DB.del;

  async function doSync(uidNow) {
    say('Syncing…');
    const remote = new Map((await fetchPresets()).map(r => [r.id, r]));
    const mine = new Map((await DB.all('presets')).map(p => [p.id, p]));
    if (user?.id !== uidNow) return;
    const { map, base } = state.users[uidNow] ||= { map: {}, base: {} }; // map: id lokal -> id cloud
    let changed = false; // gambar ulang panel hanya kalau ada yang berubah
    const gone = new Set(state.gone), taken = new Set(Object.values(map));

    // preset yang belum dikenal: sambungkan ke baris cloud yang isinya sama, kalau tidak ada buat id baru
    for (const [id, p] of mine) {
      if (map[id]) continue;
      const twin = [...remote.values()].find(r => !taken.has(r.id) && packed(r) === packed(p));
      map[id] = twin?.id || (remote.has(id) && !taken.has(id) ? id : uuid());
      if (twin) base[id] = packed(p);
      taken.add(map[id]);
    }
    for (const rid of remote.keys()) if (!taken.has(rid)) map[rid] = rid; // datang dari perangkat lain

    for (const [id, rid] of Object.entries(map)) {
      const local = mine.get(id), row = remote.get(rid), a = packed(local), b = packed(row);
      if (!local && gone.has(id)) { // hanya hapus kalau memang dihapus user, bukan karena data lokal hilang
        if (row) check(await client.from(TABLE).delete().eq('id', rid));
        delete map[id]; delete base[id];
      } else if (local && a !== b && (a !== base[id] || !row && !base[id])) { // kirim
        check(await client.from(TABLE).upsert({ id: rid, user_id: uidNow, name: local.name, data: local.data }));
        base[id] = a;
      } else if (row) {
        if (a !== b) { // ambil, kecuali preset berubah lagi selagi sinkron berjalan
          if (packed(await DB.get('presets', id)) !== a || state.gone.includes(id)) { again = true; continue; }
          const p = { id, name: row.name, data: row.data }, i = presets.findIndex(x => x.id === id);
          await rawPut('presets', p);
          changed = true;
          i < 0 ? presets.push(p) : presets[i] = p;
        }
        base[id] = b;
      } else if (local) { // dihapus di perangkat lain
        if (packed(await DB.get('presets', id)) !== a) { again = true; continue; }
        await rawDel('presets', id);
        changed = true;
        const i = presets.findIndex(x => x.id === id);
        if (i >= 0) presets.splice(i, 1);
        delete map[id]; delete base[id];
      } else { delete map[id]; delete base[id]; }
      keep();
    }
    keep(); if (changed) leftUI();
    say(`Synced ${new Date().toLocaleTimeString()} · ${Object.keys(map).length} presets`);
  }
  function syncNow() {
    if (!user) return Promise.resolve();
    if (busy) { again = true; return busy; }
    return busy = (async () => {
      do { again = false; await doSync(user.id); } while (again && user);
    })().catch(e => { console.warn('Preset sync:', e); say('Could not sync. Your presets are safe on this device.'); })
      .finally(() => busy = null);
  }
  const syncSoon = () => { clearTimeout(timer); timer = setTimeout(syncNow, 1500); };

  DB.put = (s, v, k) => rawPut(s, v, k).then(x => { if (s === 'presets') syncSoon(); return x; });
  DB.del = (s, k) => rawDel(s, k).then(x => {
    if (s === 'presets') { state.gone = [...state.gone, k].slice(-1000); keep(); syncSoon(); }
    return x;
  });

  function adopt(session) {
    const changed = (session?.user?.id ?? null) !== (user?.id ?? null);
    user = session?.user ?? null;
    if (!changed) return;
    // ditunda: memanggil client di dalam callback ini bisa membuatnya macet
    setTimeout(() => { listeners.forEach(cb => cb(user)); syncNow(); });
  }
  client?.auth.onAuthStateChange((event, session) => adopt(session));
  // kabar dari auth.html: baca ulang sesi yang baru disimpan
  if (client) new BroadcastChannel('fotolab-auth').onmessage = async () => adopt((await client.auth.getSession()).data.session);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  addEventListener('online', syncNow);

  return { ready, loginWithGoogle, logout, getUser, onAuthChange, fetchPresets, savePreset, deletePreset,
    syncNow, currentUser: () => user, status: () => message };
})();

/* ---------- Settings > Sync ---------- */
function syncPage() {
  const note = t => el('p', { className: 'note', textContent: t });
  const status = el('p', { id: 'syncMsg', className: 'note', textContent: PresetCloud.status() });
  const fail = e => { console.warn(e); status.textContent = e.message; };
  if (!PresetCloud.ready) return [note('Cloud sync is not set up yet. Your presets are saved on this device.')];
  const user = PresetCloud.currentUser();
  if (user) return [note(`Signed in as ${user.email}`), note('Presets sync to your account. Photos and videos stay on this device.'),
    el('div', { className: 'pick' }, btn('Sync Now', () => PresetCloud.syncNow()), btn('Logout', () => PresetCloud.logout().catch(fail))), status];
  return [note('Sign in to sync presets between your devices. Sign in opens in a separate window, so your work stays open.'),
    el('div', { className: 'pick' }, btn('Login with Google', () => PresetCloud.loginWithGoogle().catch(fail))), status];
}
PresetCloud.onAuthChange(() => { if (document.querySelector('#syncMsg')?.closest('dialog[open]')) drawSettings(); });
