# Torro

Editor foto yang berjalan di browser, bisa dipasang sebagai aplikasi (PWA) dan dipakai offline. Foto diproses dan disimpan di perangkatmu, tidak diunggah ke server.

Dibuat dengan HTML, CSS, dan JavaScript murni, tanpa framework dan tanpa proses build.

## Fitur

**Penyesuaian**
- Light: exposure, contrast, highlights, shadows, whites, blacks, dan tone curve (RGB, R, G, B)
- Color: white balance dengan eyedropper, color mixer / B&W, point color, color grading (3 roda + global, blending, balance), dan LUT 3D (`.cube`)
- Effects: texture, clarity, dehaze, vignette, grain, bloom, halation, dan chromatic aberration
- Detail: sharpening dan noise reduction
- Optics: distorsi, transformasi, defringe, dan kalibrasi warna

**Alat**
- Crop dengan rasio Free, Original, 1:1, 4:5, 2:3, 3:4, 9:16, lainnya (5:7, 21:9, 2.39:1, custom), tombol Swap (`X`), rotasi, grid, serta tombol terapkan (`Enter`) dan batal (`Esc`)
- Putar kiri, kanan, 180°, serta flip horizontal dan vertikal (di tab Crop)
- Mirror dan kaleidoskop (di Effects)
- Heal dan Clone
- Mask: brush, linear, dan radial (maksimal 4), bisa dibatasi berdasarkan luminance atau warna; urutan mask dan shape bisa disusun ulang dengan diseret
- Alat mask: brush (dengan opsi Stop at edges), Magic Wand, lasso, linear, radial. Brush dan Wand hanya untuk foto
- Tab Point: selective control points (maksimal 8) dengan Area size, Brightness, Contrast, dan Saturation (foto dan video)
- Perspektif 4 titik untuk meluruskan bidang, ada di tab Optics bersama transformasi lensa

**Video (Color Grader & Film Look)**
- Impor satu atau banyak klip `.mp4`, `.mov`, atau `.webm` (tombol **Video** atau seret ke jendela). Dukungan codec mengikuti browser
- Semua penyesuaian warna, LUT, efek, crop, perspektif, serta mask linear/radial berjalan per frame
- Retouch dan mask kuas tidak tersedia untuk video
- Ekspor banyak video sekaligus: centang beberapa video lalu **Save**. Direkam satu per satu, tiap klip dengan grading dan trim-nya sendiri. Foto dan video disimpan terpisah, tidak bisa digabung dalam satu ekspor
- Bar pemutaran dengan timeline, trim dengan pegangan awal/akhir yang diseret di timeline (atau tombol In/Out), dan mute. Export MP4 atau WebM (tergantung browser) lewat MediaRecorder, berjalan seukuran durasi klip
- Klip, grading, trim, dan posisi terakhir disimpan otomatis di perangkat untuk tiap video. Tombol Close hanya menutup; hapus lewat ikon tempat sampah
- Pintasan: `Spasi` putar/jeda, `←`/`→` geser satu frame (`Shift` satu detik), `I`/`O` trim, `M` mute, `J` peringatan clipping

**Alur kerja**
- Edit non-destruktif dengan history dan snapshot
- Album, rating, flag, label warna, dan filter
- Preset yang bisa diekspor dan diimpor (`.json`), serta salin-tempel pengaturan antarfoto
- Perbandingan sebelum/sesudah
- Galeri dengan rasio asli foto, ukuran thumbnail bisa diatur (slider, `Ctrl`+scroll, cubit, `+`/`-`), serta hapus satu atau banyak foto sekaligus
- Bar kiri, bar kanan, dan filmstrip bisa ditarik untuk diubah ukurannya (klik dua kali untuk reset)
- Mode layar penuh
- Ekspor JPEG, PNG, atau WebP, satuan maupun banyak sekaligus. Nama file bisa asli atau diganti, dengan tambahan Edit, Date, Album, dan Number

## Menjalankan secara lokal

Jangan buka `index.html` langsung dari file manager, karena service worker butuh server. Dari folder proyek:

```bash
python3 -m http.server 8000
```

Lalu buka `http://localhost:8000`.

## Deploy dan pemasangan

Unggah semua file ke hosting statis apa pun yang memakai HTTPS (GitHub Pages, Netlify, Cloudflare Pages, dan sejenisnya).

- **Desktop (Chrome/Edge):** klik ikon pasang di address bar.
- **Android:** menu browser, lalu *Instal aplikasi* atau *Tambahkan ke layar utama*.
- **iOS (Safari):** tombol Bagikan, lalu *Tambah ke Layar Utama*.

Agar pratinjau tautan muncul, ubah `og:image` di `index.html` menjadi URL lengkap.

## Pintasan keyboard

Di macOS, gunakan `⌘` sebagai pengganti `Ctrl`.

| Tombol | Fungsi |
| --- | --- |
| `Ctrl+Z` / `Ctrl+Shift+Z` atau `Ctrl+Y` | Undo / redo |
| `Ctrl+C` / `Ctrl+V` | Salin / tempel pengaturan |
| `Ctrl+S` | Simpan (ekspor) |
| `Ctrl+A` | Pilih semua foto |
| `Ctrl` `+` / `-` / `0` | Zoom in / zoom out / fit |
| `Spasi` + seret | Geser foto |
| `←` / `→` | Foto sebelumnya / berikutnya |
| `\` | Lihat foto asli |
| `F` | Layar penuh |
| `O` / `Shift+O` | Ganti grid komposisi / putar arahnya (mode Crop) |
| `P` / `X` / `U` | Pick / reject / hapus flag |
| `0`–`5` | Rating |
| `6`–`9` | Label merah / kuning / hijau / biru |
| `Delete` | Hapus foto |
| `Esc` | Batalkan pilihan |

## Penyimpanan data

Foto, edit, album, dan preset disimpan di IndexedDB. Daftar LUT dan sebagian preferensi disimpan di localStorage. Menghapus data situs di browser akan menghapus semuanya, jadi ekspor hasil edit yang penting.

Nama database (`fotolab`) dipertahankan agar data lama tetap terbaca.

## Struktur file

| File | Isi |
| --- | --- |
| `index.html`, `style.css`, `skin.css` | Kerangka dan tampilan |
| `app.js` | Inti aplikasi: kontrol, impor, ekspor |
| `shader.js` | Mesin render WebGL |
| `db.js` | Penyimpanan IndexedDB |
| `tools.js`, `mask.js`, `geometry.js` | Crop, heal, mask, upright |
| `color.js`, `lut.js` | Panel warna dan LUT |
| `workflow.js` | History, album, preset, culling |
| `ui.js`, `skin.js`, `icons.js`, `layout.js`, `panels.js`, `crop.js` | Antarmuka |
| `video.js` | Mode video: pemutar dan export |
| `save.js` | Kartu simpan foto & video, penamaan file |
| `gesture.js`, `view.js` | Zoom, gestur, shortcut, perbandingan |
| `sw.js`, `manifest.json` | PWA dan cache offline |

Urutan `<script>` di `index.html` penting, karena banyak file memperluas fungsi dari file sebelumnya.

## Pengembangan

Setiap kali mengubah file, naikkan versi `CACHE` di `sw.js`. Kalau tidak, browser tetap memakai versi lama. File baru juga perlu ditambahkan ke daftar `FILES`.

## Masalah yang diketahui

- Di layar lebar, tombol Menu tersembunyi sehingga bar culling (termasuk Compare, Sync, dan Virtual copy) tidak bisa dibuka.

## Sinkronisasi preset (Supabase)

1. Buat project di Supabase, lalu jalankan `supabase_presets.sql` di SQL Editor.
2. Google Cloud Console: buat OAuth Client ID (Web). Isi *Authorized redirect URI* dengan `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Supabase > Authentication > Providers > Google: aktifkan, tempel Client ID dan Secret (secret hanya disimpan di dashboard).
4. Authentication > URL Configuration: isi Site URL dan Redirect URLs dengan alamat aplikasi persis (misalnya `https://domain.com/`), dan tambahkan juga alamat `auth.html` (`https://domain.com/auth.html`) ke Redirect URLs.
5. Isi `SUPABASE_URL` dan `SUPABASE_ANON_KEY` di `supabase-config.js`, lalu naikkan versi cache di `sw.js`.

`supabase.js` adalah `@supabase/supabase-js` 2.120.0 (UMD), disertakan agar aplikasi tetap jalan offline.

Kuas (Mask, Retouch, Patch photo): `[` / `]` mengecilkan atau membesarkan ukuran, `Shift` + `[` / `]` mengubah hardness per 25%.
