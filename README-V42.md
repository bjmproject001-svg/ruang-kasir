# Postly V42 — UI/UX & Performance

Build ini melanjutkan Postly V41. Fokus V42 adalah mengurangi request stylesheet, menghapus library animasi yang tidak digunakan, dan memperbaiki aksesibilitas/responsivitas dasar tanpa mengubah alur bisnis.

## Struktur penting
- `index.html` — memuat satu stylesheet bundle dan modul JavaScript dengan urutan yang dipertahankan.
- `assets/css/postly-v42.bundle.css` — gabungan stylesheet bernomor dengan urutan cascade asli, ditambah aturan V42.
- `service-worker.js` — cache shell V42 berdasarkan file lokal yang tersedia.
- `V42-CHANGELOG.md` — perubahan dan batasan pengujian.

## Deploy
Unggah seluruh isi folder `postly-v41` (folder proyek dalam ZIP) ke hosting HTTPS dengan struktur tetap. Jangan unggah hanya `index.html`.

## Catatan
V42 bukan sertifikasi siap produksi. Pengujian di Chrome Android dan domain HTTPS tetap wajib. Backend, RLS, transaksi offline, serta sinkronisasi tetap mengikuti batasan yang didokumentasikan pada versi sebelumnya.
