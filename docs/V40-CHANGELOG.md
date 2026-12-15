# Postly V40 — Offline Foundation & Durable Outbox

## Perubahan
- Menambahkan antrean offline persisten berbasis IndexedDB untuk data transaksi penjualan yang dibuat saat perangkat benar-benar offline.
- Menambahkan indikator Online/Offline dan jumlah item antrean.
- Menyimpan snapshot item, jumlah, metode pembayaran, total, business ID, branch ID, dan waktu transaksi ke perangkat.
- Menambahkan tampilan antrean dan detail transaksi yang menunggu sinkronisasi.
- Mempertahankan antrean setelah aplikasi ditutup atau halaman dimuat ulang karena data disimpan di IndexedDB.
- Memperbarui cache Service Worker ke `postly-shell-v40`.

## Batasan keamanan yang disengaja
V40 TIDAK mengirim ulang antrean secara otomatis. Fungsi RPC `pos_create_sale` harus dibuktikan idempoten terhadap `p_request_id` di database sebelum replay otomatis diaktifkan. Migrasi yang tersedia di paket sebelumnya tidak mendefinisikan fungsi tersebut, sehingga pengiriman ulang tanpa verifikasi berisiko menggandakan transaksi. Transaksi antrean berstatus `pending_sync_review` dan belum dianggap sebagai penjualan server, belum mengurangi stok server, serta tidak boleh dianggap sudah masuk laporan.

## Pengujian yang dilakukan
- Pemeriksaan sintaks JavaScript dengan Node.js.
- Pemeriksaan referensi file lokal pada HTML dan Service Worker.
- Pemeriksaan integritas ZIP.

## Pengujian yang masih diperlukan
- Uji IndexedDB pada Chrome Android dan WebView target.
- Uji offline/online di perangkat fisik.
- Uji crash/restart saat transaksi sedang disimpan.
- Verifikasi idempotensi RPC di Supabase sebelum sinkronisasi otomatis.
