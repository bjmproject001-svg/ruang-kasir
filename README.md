# Ruang Kasir

Ruang Kasir adalah aplikasi POS multi-usaha dan multi-cabang untuk operasional toko/konter. Aplikasi dibangun dengan Next.js App Router, React, TypeScript, Supabase Auth, PostgreSQL, Storage, dan Supabase Realtime.

## Fitur yang sudah tersedia di aplikasi

- Autentikasi email: daftar, masuk, konfirmasi email, pemulihan kata sandi.
- Onboarding Owner untuk membuat usaha dan cabang pertama.
- Dashboard usaha dengan ringkasan penjualan, transaksi, stok, grafik, dan aktivitas.
- Produk, kategori, foto produk, harga jual, HPP, dan persediaan per cabang.
- POS: keranjang, diskon, pajak, metode pembayaran, simpan transaksi, dan detail struk.
- Cetak struk thermal 58 mm / 80 mm.
- Manajemen pegawai, role, dan permission.
- Absensi dengan selfie/lokasi serta pengajuan izin.
- Shift kasir, kas masuk/keluar, dan penutupan shift.
- Pengeluaran dan kategori pengeluaran.
- Supplier, pembelian, pembayaran pembelian, serta retur penjualan/pembelian.
- Laporan keuangan, ringkasan laba, ekspor CSV, dan cetak laporan.
- Pengaturan toko dan struk.
- Audit log.
- Antarmuka responsif dengan navigasi drawer untuk HP, animasi GSAP, dan Lenis.
- Penyegaran data Supabase Realtime untuk penjualan, produk, persediaan, dan mutasi stok.

## Teknologi

- Next.js 15, React 19, TypeScript
- Supabase Auth, PostgreSQL, Row Level Security, Storage, Realtime
- GSAP + ScrollTrigger dan Lenis
- Cloudflare Workers melalui OpenNext

## Menjalankan secara lokal

1. Install Node.js versi LTS.
2. Clone repository ini, lalu masuk ke folder proyek.
3. Jalankan `npm install`.
4. Salin `.env.example` menjadi `.env.local`.
5. Isi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dari proyek Supabase Ruang Kasir.
6. Jalankan `npm run dev`, lalu buka `http://localhost:3000`.

Jangan pernah menaruh `service_role` atau Supabase secret key di variabel `NEXT_PUBLIC_*`. Jangan commit file `.env.local`.

## Infrastruktur yang terhubung

- Supabase project: `ybqkunrdcgoafknfimtr`
- Cloudflare Worker: `https://ruang-kasir.bjmrpoject-001.workers.dev`
- Branch pengembangan: `fix/email-auth-callback`

Schema POS dan RPC utama sudah tersedia pada database Supabase yang terhubung. Tabel `sales`, `products`, `product_inventory`, dan `stock_movements` juga telah dimasukkan ke publication `supabase_realtime`. Akses data usaha tetap harus mengikuti RLS dan permission anggota bisnis.

## Status pengembangan

Fitur inti operasional POS di atas sudah tersedia di source aplikasi. Sebelum dipakai untuk transaksi usaha sungguhan, lakukan uji penerimaan menggunakan akun Owner dan Kasir terpisah: buat produk, catat stok, lakukan transaksi, cetak struk, uji absensi/izin, tutup shift, dan cocokkan laporan.

Belum termasuk / masih perlu tahap lanjutan:
- PWA dan mode offline-first dengan antrean sinkronisasi.
- Online storefront publik dan alur pesanan online.
- Pengiriman email notifikasi absensi/izin melalui Resend; konfigurasi sender dan API key belum diselesaikan.
- Uji end-to-end menyeluruh pada perangkat printer thermal fisik dan perangkat Android/iOS.

## Keamanan

- Data usaha dibatasi dengan Row Level Security dan pemeriksaan permission di database.
- Role Owner ditetapkan oleh fungsi database, bukan input browser.
- Operasi penting seperti checkout, perubahan stok, pembelian, retur, dan shift dijalankan melalui RPC database.
- Gunakan publishable key di browser; jangan pernah mengekspos service-role/secret key.
- Simpan credential lokal hanya di `.env.local` dan secrets server-side.
