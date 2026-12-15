# Postly

Aplikasi kasir dan manajemen usaha berbasis web. Backend database menggunakan Supabase PostgreSQL.

## Database
Migration berada di `supabase/migrations/`. Migration `20261215182515_add_missing_public_foreign_key_indexes.sql` menambahkan indeks pendukung foreign key yang belum terindeks. Perubahan bersifat additive dan tidak menghapus data.

## Status audit 16 Desember 2026
- Supabase aktif.
- 33/33 tabel public mengaktifkan RLS.
- 79 foreign key; 0 tersisa tanpa indeks pendukung setelah migration.
- RPC checkout `pos_create_sale` tersedia; hak eksekusi anon ditolak dan authenticated diizinkan.
- RPC storefront dan online order publik dipertahankan untuk alur pelanggan.
- Source aplikasi dan deployment Cloudflare Pages masih perlu disinkronkan.
