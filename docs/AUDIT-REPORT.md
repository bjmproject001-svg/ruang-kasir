# Audit Postly v33

## Pemeriksaan statis
- File JavaScript: diperiksa dengan `node --check`.
- Manifest JSON: diparse dengan JSON parser.
- Referensi aset lokal pada HTML dan daftar precache: diperiksa.
- ZIP: diuji integritasnya.

## Perubahan online checkout
- Validasi stok dan saldo demo sebelum order dibuat.
- FoodPay demo mengurangi saldo demo.
- QRIS/transfer tidak lagi diberi status paid otomatis.
- Pesanan menunggu pembayaran tidak bisa diproses sebelum konfirmasi demo.
- Pembatalan pesanan mengembalikan stok reservasi dan menulis mutasi.

## Batas verifikasi
Belum dilakukan uji browser end-to-end atau perangkat Android pada sesi ini. Local Storage hanya berbagi data pada browser/origin yang sama; pelanggan di perangkat lain belum tersambung. Tidak ada gateway pembayaran, webhook, backend publik, atau sinkronisasi lintas perangkat.


## v34 backend implementation audit (2026-12-14)

### Implemented and deployed
- Applied Supabase migration `production_backend_foundation_v2`.
- Added RLS-aware workspace key allowlist and read/write permission mapping.
- Added owner invitation table and RPCs; invitation tokens are stored hashed and expire after seven days.
- Added public storefront RPC backed by normalized products and branch inventory.
- Public online checkout now calls the database order RPC; stock availability and current product prices are validated by the database. Live checkout is COD only.
- Supabase Auth sign-in, email-confirmation check, Google OAuth bridge, tenant membership/branch lookup and local cache hydration are wired in the frontend.
- Workspace records persist to `rk_workspace_records` through upsert and hydrate from the cloud after authentication.
- Product image bucket is configured for public storefront image reads.
- Added service-worker cache entry and version bump for the backend bridge.

### Static verification
- All 23 JavaScript files pass `node --check`.
- Archive structure and asset references checked before packaging.
- No service-role key is present in the frontend archive.

### Not complete / external setup required
- Configure Google OAuth credentials and redirect URLs in Supabase Dashboard.
- Confirm the deployed site URL and email confirmation redirect.
- Test a second verified account and owner invitation acceptance.
- Dedicated normalized-table adapters for every old local UI module are still being migrated. The workspace bridge provides cloud persistence, but some modules still use the JSON workspace record instead of their domain-specific SQL RPC.
- QRIS, bank transfer, digital wallet, payment webhooks and courier/shipping APIs are not integrated. Live public checkout currently uses COD and fixed backend shipping fee.
- Validate employee self-service attendance/leave permissions and uploads with separate role accounts.
- Supabase security advisor still reports existing SECURITY DEFINER function warnings and leaked-password protection disabled; enable leaked-password protection and review public RPC exposure before production launch.
