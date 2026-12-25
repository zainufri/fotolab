# Con/trast

Editor foto yang berjalan di browser, bisa dipasang sebagai aplikasi (PWA) dan dipakai offline. Foto diproses dan disimpan di perangkatmu, tidak diunggah ke server.

Dibuat dengan HTML, CSS, dan JavaScript murni, tanpa framework dan tanpa proses build.

## Fitur

**Penyesuaian**
- Light: exposure, contrast, highlights, shadows, whites, blacks, dan tone curve (RGB, R, G, B)
<<<<<<< HEAD
- Color: white balance dengan eyedropper, color mixer / B&W, point color, color grading (3 roda + global, blending, balance), dan LUT 3D (`.cube`)
=======
- Color: white balance dengan eyedropper, color mixer / B&W, point color, color grading, dan LUT 3D (`.cube`)
>>>>>>> 836314454b9206dc46762ce22790755bcf704905
- Effects: texture, clarity, dehaze, vignette, grain, bloom, halation, dan chromatic aberration
- Detail: sharpening dan noise reduction
- Optics: distorsi, transformasi, defringe, dan kalibrasi warna

**Alat**
- Crop dengan pilihan rasio, rotasi, dan grid
- Heal dan Clone
- Mask: brush, linear, dan radial (maksimal 4), bisa dibatasi berdasarkan luminance atau warna
- Upright 4 titik untuk meluruskan perspektif

**Alur kerja**
- Edit non-destruktif dengan history dan snapshot
- Album, rating, flag, label warna, dan filter
- Preset yang bisa diekspor dan diimpor (`.json`), serta salin-tempel pengaturan antarfoto
- Perbandingan sebelum/sesudah
<<<<<<< HEAD
- Galeri dengan rasio asli foto, ukuran thumbnail bisa diatur (slider, `Ctrl`+scroll, cubit, `+`/`-`), serta hapus satu atau banyak foto sekaligus
- Bar kiri, bar kanan, dan filmstrip bisa ditarik untuk diubah ukurannya (klik dua kali untuk reset)
- Mode layar penuh
=======
>>>>>>> 836314454b9206dc46762ce22790755bcf704905
- Ekspor JPEG, PNG, atau WebP, satuan maupun banyak sekaligus, dengan pola nama file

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
<<<<<<< HEAD
| `F` | Layar penuh |
=======
>>>>>>> 836314454b9206dc46762ce22790755bcf704905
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
<<<<<<< HEAD
| `ui.js`, `skin.js`, `icons.js`, `layout.js`, `panels.js` | Antarmuka |
=======
| `ui.js`, `skin.js`, `icons.js`, `layout.js` | Antarmuka |
>>>>>>> 836314454b9206dc46762ce22790755bcf704905
| `gesture.js`, `view.js` | Zoom, gestur, shortcut, perbandingan |
| `sw.js`, `manifest.json` | PWA dan cache offline |

Urutan `<script>` di `index.html` penting, karena banyak file memperluas fungsi dari file sebelumnya.

## Pengembangan

Setiap kali mengubah file, naikkan versi `CACHE` di `sw.js`. Kalau tidak, browser tetap memakai versi lama. File baru juga perlu ditambahkan ke daftar `FILES`.

## Masalah yang diketahui

<<<<<<< HEAD
=======
- Tata letak galeri rusak di layar lebar (1100 px ke atas).
- Di layar lebar, dropdown filter warna terpotong di filmstrip.
>>>>>>> 836314454b9206dc46762ce22790755bcf704905
- Di layar lebar, tombol Menu tersembunyi sehingga bar culling (termasuk Compare, Sync, dan Virtual copy) tidak bisa dibuka.
