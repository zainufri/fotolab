/* Isi dua nilai ini. Anon / publishable key boleh publik (dijaga RLS);
   JANGAN pernah menaruh service_role / secret key di sini. */
// app.js punya fungsi open() sendiri yang menimpa window.open: simpan yang asli lebih dulu
const openWindow = window.open.bind(window);
const SUPABASE_URL = 'YOUR_SUPABASE_URL';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
