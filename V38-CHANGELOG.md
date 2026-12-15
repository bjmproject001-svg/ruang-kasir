# Postly v38 — Production Cleanup

## Perubahan
- Rebranding antarmuka dan metadata PWA dari Postly menjadi Postly.
- Menghapus tombol masuk Demo Owner/Admin/Kasir dan registrasi/verifikasi lokal simulasi.
- Memblokir checkout lokal simulasi; pesanan online hanya dapat dibuat melalui backend Supabase.
- Menghapus label demo dari tampilan status checkout backend COD.
- Mengganti layar autentikasi menjadi shell login/registrasi yang menggunakan Supabase Auth melalui backend bridge.
- Menonaktifkan login/registrasi jika konfigurasi Supabase tidak tersedia.
- Mengganti nama modul yang sebelumnya berlabel demo menjadi nama produksi.
- Memperbarui cache Service Worker ke `postly-shell-v38` agar klien memperbarui aset.

## Batasan yang masih terbuka
- Ini belum merupakan persetujuan rilis produksi. Kebijakan RLS dan isolasi tenant harus diaudit pada proyek Supabase aktual.
- Antrean transaksi offline persisten, idempotency transaksi, penghapusan akun, dan pengemasan Android belum dibuat pada tahap ini.
- Hak akses di JavaScript hanya untuk tampilan/navigasi; otorisasi wajib ditegakkan oleh RLS dan RPC di server.
- Akun pertama/Owner harus dibuat melalui alur bootstrap/undangan yang didukung migrasi backend; jangan mengandalkan registrasi bebas.
