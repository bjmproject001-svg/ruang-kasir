# Online Checkout v33 — Demo Flow

## Alur pelanggan
1. Buka `index.html?shop=1`.
2. Pilih produk dan jumlah.
3. Isi penerima, WhatsApp, alamat, provinsi, kota, kecamatan, patokan, dan catatan.
4. Pilih metode pembayaran.
5. Geser tombol bayar.
6. FoodPay demo memotong saldo demo; QRIS/transfer menghasilkan status menunggu konfirmasi.
7. Pelanggan melihat ringkasan dan status pesanan.

## Alur staf
1. Buka Pesanan Online dari dashboard demo.
2. Lihat detail pelanggan dan barang.
3. Untuk QRIS/transfer demo, staf dapat menandai pembayaran diterima. Ini simulasi manual, bukan verifikasi bank.
4. Status pesanan bergerak: baru → diproses → dikirim → selesai.
5. Pembatalan mengembalikan stok yang direservasi.

## Batas demo
Data tetap berada di Local Storage browser. Antarperangkat dan pelanggan publik internet belum tersinkron. Gateway QRIS/e-wallet/bank, webhook, ongkir kurir, notifikasi, dan backend aman belum diaktifkan. Jangan menggunakan tombol konfirmasi demo sebagai bukti pembayaran riil.
