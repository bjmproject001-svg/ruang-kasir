# Ruang Kasir

Aplikasi kasir multi-usaha dan multi-cabang berbasis Next.js App Router dan Supabase. Pengguna dapat mendaftar, masuk, mengonfirmasi email, membuat usaha/cabang, lalu menggunakan dashboard, katalog, persediaan, kasir, dan riwayat transaksi.

## Proyek Supabase

Project ref: `ybqkunrdcgoafknfimtr`  
Project URL: `https://ybqkunrdcgoafknfimtr.supabase.co`

Database foundation dan RPC `create_business` sudah disiapkan pada proyek tersebut. Modul POS menambahkan schema dan RPC lewat migration lokal di `supabase/migrations/`; migration ini belum diterapkan ke database live.

## Menjalankan aplikasi

1. Install Node.js versi LTS.
2. Ekstrak ZIP ini.
3. Buka terminal di folder `ruang-kasir`.
4. Jalankan `npm install`.
5. Salin `.env.example` menjadi `.env.local`.
6. Buka Supabase Dashboard > Project Settings > API Keys, salin **publishable key** (bukan secret/service-role key).
7. Isi `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` pada `.env.local`.
8. Jalankan `npm run dev`, lalu buka `http://localhost:3000`.

## Catatan Auth

Jika konfirmasi email diaktifkan pada Supabase Auth, pengguna harus mengonfirmasi email sebelum bisa masuk. Untuk pengujian, atur Site URL dan Redirect URLs di Authentication > URL Configuration sesuai alamat aplikasi.

## Keamanan

- Jangan commit `.env.local`.
- Jangan pernah menaruh `service_role` atau `sb_secret_...` di frontend.
- Akses data usaha POS dibatasi RLS per anggota bisnis.
- Role owner ditetapkan oleh fungsi database `create_business`, bukan dari input browser.
- Pembayaran dan perubahan stok dijalankan melalui RPC database atomik; transaksi dan mutasi stok menyimpan kasir serta snapshot harga/HPP.
- Sebelum menerapkan migration POS, pastikan tabel bisnis yang sudah ada memenuhi prasyarat yang diperiksa migration. Jangan menjalankannya pada project Supabase lain.

## Status fitur

- [x] Halaman masuk dan daftar
- [x] Buat usaha pertama dan cabang pertama
- [x] Dashboard dengan metrik, grafik, transaksi terbaru, dan produk terlaris
- [x] Produk dan kategori
- [x] POS dan transaksi atomik
- [x] Persediaan dan riwayat mutasi stok
- [x] Riwayat dan detail transaksi
- [ ] Pembelian, supplier, dan retur
- [ ] Shift kasir, pengeluaran, dan laporan
- [ ] PWA dan mode offline

Fitur POS memerlukan penerapan migration dan validasi pada schema project Supabase Ruang Kasir sebelum bisa dinyatakan aktif pada database live.
