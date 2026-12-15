# Postly V41 — POS Transaction Integrity (local safeguards)

## Perubahan
- Outbox IndexedDB baru `postly-offline-v41` dengan versi skema 2.
- Setiap transaksi offline memakai `requestId` stabil yang sama sebagai primary key lokal dan unique index.
- Snapshot item menyimpan backend product ID, SKU, nama, kuantitas, harga, dan biaya saat checkout.
- Checkout yang mengetahui perangkat sedang offline langsung menyimpan antrean tanpa mencoba RPC.
- UI antrean menampilkan ID permintaan, waktu, status, total, dan detail payload.
- Cache Service Worker dinaikkan ke `postly-shell-v41`.

## Batasan penting
V41 belum mengirim antrean ke server. Pemeriksaan arsip V40 menunjukkan browser memanggil `pos_create_sale` dengan `p_request_id`, tetapi migrasi SQL yang disertakan tidak mendefinisikan fungsi tersebut. Dokumen status V36 menyatakan fungsi itu ada di database yang terhubung, tetapi definisi aktual database tidak tersedia di ZIP. Karena itu, idempotensi server, validasi stok/harga, transaksi atomik, dan perlindungan retry belum dapat diverifikasi dari sumber yang tersedia. Pengiriman ulang otomatis/manual tetap dikunci untuk mencegah penjualan ganda.

## Pengujian sebelum produksi
1. Jalankan pada perangkat Android dengan HTTPS.
2. Putuskan internet sebelum checkout; pastikan transaksi muncul pada antrean.
3. Tutup paksa dan buka kembali aplikasi; pastikan antrean tetap ada.
4. Tekan checkout berulang pada skenario uji; pastikan satu `requestId` tidak membuat dua baris lokal.
5. Jangan menghapus data browser/storage sebelum antrean selesai direkonsiliasi.
6. Audit definisi `public.pos_create_sale` di Supabase, termasuk unique constraint pada `(business_id, request_id)`, replay response untuk request ID yang sama, validasi tenant/branch/permission, harga dari database, stok terkunci dan dikurangi atomik.

**Peringatan:** Transaksi antrean lokal bukan transaksi server, belum mengurangi stok pusat, dan belum masuk laporan pusat. Backup perangkat dan proses rekonsiliasi kasir diperlukan sampai sinkronisasi server diselesaikan.
