/* ---------- Sinkron preset lewat GitHub Gist (hanya preset, bukan foto) ---------- */
const SYNC_KEY = 'fotolab-sync', SYNC_FILE = 'fotolab-presets.json';
let cloud = {}, syncMsg = '', syncBusy = null, syncTimer = 0;
try { cloud = JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch {}
const syncSave = () => { try { localStorage.setItem(SYNC_KEY, JSON.stringify(cloud)); } catch {} };
const rawPut = DB.put, rawDel = DB.del;
const packed = p => p && JSON.stringify({ name: p.name, data: p.data });
function say(t) { syncMsg = t; const n = document.querySelector('#syncMsg'); if (n) n.textContent = t; }

async function gh(path, method = 'GET', body) {
  const r = await fetch('https://api.github.com' + path, { method, cache: 'no-store', body: body && JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + cloud.token, Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw Object.assign(new Error(r.status === 401 ? 'GitHub rejected the token.' : `GitHub error ${r.status}.`), { status: r.status });
  return r.json();
}
async function findGist() {
  if (cloud.gist) try { return await gh('/gists/' + cloud.gist); } catch (e) { if (e.status !== 404) throw e; }
  cloud.base = {}; // gist baru atau hilang: jangan anggap preset lokal "sudah dihapus"
  for (let page = 1; ; page++) {
    const list = await gh(`/gists?per_page=100&page=${page}`), hit = list.find(g => g.files[SYNC_FILE]);
    if (hit) return gh('/gists/' + hit.id);
    if (list.length < 100) break;
  }
  return gh('/gists', 'POST', { description: 'Fotolab presets', public: false, files: { [SYNC_FILE]: { content: '{}' } } });
}
// Gabung 3 arah: yang berubah di perangkat ini menang, sisanya ikut GitHub
async function doSync() {
  say('Syncing…');
  const g = await findGist(), f = g.files[SYNC_FILE];
  const remote = JSON.parse(f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content);
  cloud.gist = g.id; const base = cloud.base ||= {}, out = {}; let push = false;
  const ids = new Set([...presets.map(p => p.id), ...Object.keys(remote), ...Object.keys(base)]);
  for (const id of ids) {
    const i = presets.findIndex(p => p.id === id), mine = packed(presets[i]), theirs = packed(remote[id]);
    if (mine !== base[id] && mine !== theirs) { // kirim perubahan lokal
      push = true; if (mine) out[id] = { id, ...JSON.parse(mine) };
    } else if (mine === theirs) { if (theirs) out[id] = remote[id]; }
    else if (theirs) { // ambil dari GitHub
      const p = { id, ...JSON.parse(theirs) }; await rawPut('presets', p);
      i < 0 ? presets.push(p) : presets[i] = p; base[id] = theirs; out[id] = p;
    } else { await rawDel('presets', id); presets.splice(i, 1); delete base[id]; }
  }
  if (push) await gh('/gists/' + g.id, 'PATCH', { files: { [SYNC_FILE]: { content: JSON.stringify(out) } } });
  cloud.base = Object.fromEntries(Object.values(out).map(p => [p.id, packed(p)]));
  syncSave(); leftUI();
  say(`Synced ${new Date().toLocaleTimeString()} · ${Object.keys(out).length} presets`);
}
function syncNow() {
  if (!cloud.token) return Promise.resolve();
  return syncBusy ||= doSync().catch(e => say(e.status ? e.message : 'Could not cloud. Check your connection.')).finally(() => syncBusy = null);
}
const syncSoon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(async () => { await syncBusy; syncNow(); }, 1500); };
DB.put = (s, v, k) => rawPut(s, v, k).then(x => { if (s === 'presets') syncSoon(); return x; });
DB.del = (s, k) => rawDel(s, k).then(x => { if (s === 'presets') syncSoon(); return x; });
addEventListener('DOMContentLoaded', async () => { presets = await DB.all('presets'); leftUI(); syncNow(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
addEventListener('online', () => syncNow());

function syncPage() {
  const note = t => el('p', { className: 'note', textContent: t }), status = el('p', { id: 'syncMsg', className: 'note', textContent: syncMsg });
  if (cloud.token) return [note('Presets sync through a secret Gist on your GitHub account. Photos stay on each device.'), status,
    el('div', { className: 'pick' }, btn('Sync now', () => syncNow()),
      btn('Disconnect', () => { cloud = {}; syncSave(); syncMsg = ''; drawSettings(); }))];
  const input = el('input', { type: 'password', placeholder: 'Paste your GitHub token', ariaLabel: 'GitHub token', autocomplete: 'off' });
  return [note('Sync presets between your devices. Make a token with only the “gist” permission, then paste it on every device.'),
    el('a', { href: 'https://github.com/settings/tokens/new?scopes=gist&description=Fotolab+sync', target: '_blank', rel: 'noopener', textContent: 'Create a token on GitHub' }),
    input, el('div', { className: 'pick' }, btn('Connect', async () => {
      if (!input.value.trim()) return;
      cloud = { token: input.value.trim() }; await syncNow();
      if (cloud.gist) { syncSave(); drawSettings(); } else { cloud = {}; say(syncMsg); }
    })), status];
}
