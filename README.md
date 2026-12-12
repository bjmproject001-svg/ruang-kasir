# Ruang Kasir

Aplikasi kasir multi-usaha dan multi-cabang. Paket ini berisi tahap awal frontend: pendaftaran, login, onboarding usaha, dan dashboard dasar.

## Proyek Supabase

Project ref: `ybqkunrdcgoafknfimtr`  
Project URL: `https://ybqkunrdcgoafknfimtr.supabase.co`

Database foundation dan RPC `create_business` sudah disiapkan pada proyek tersebut.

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
- Akses data usaha tetap dibatasi RLS di database.
- Role owner ditetapkan oleh fungsi database `create_business`, bukan dari input browser.

## Status fitur

- [x] Halaman masuk dan daftar
- [x] Buat usaha pertama dan cabang pertama
- [x] Dashboard awal dan daftar cabang
- [ ] Modul produk dan barcode
- [ ] POS / transaksi
- [ ] Persediaan dan mutasi stok
- [ ] Pembelian, supplier, dan retur
- [ ] Shift kasir, pengeluaran, dan laporan
- [ ] PWA dan mode offline
