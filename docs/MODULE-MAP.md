# Peta Modul Postly

| Area | File utama | Status implementasi |
|---|---|---|
| Inti aplikasi & navigasi | `assets/js/01-app-core.js`, `02-header-and-navigation.js` | Demo frontend |
| Dashboard | `03-dashboard-view.js` | Demo frontend |
| Produk & kategori | `06-catalog-enhancements.js` | Demo lokal |
| Data access | `07-data-foundation.js` | RKStore lokal aktif; Supabase scaffold |
| Supplier & pembelian | `08-procurement-workflow.js` | Demo lokal |
| Anggota & shift | `09-access-and-shifts.js` | Demo lokal |
| OAuth provider | `10-auth-provider.js`, `rk-config.js` | Menunggu konfigurasi |
| Role guard | `11-role-guard-demo.js` | Demo frontend |
| Retur penjualan | `12-sales-returns.js` | Demo lokal |
| Keuangan | `13-finance-workflows.js` | Demo lokal |
| Absensi & izin | `14-attendance-workflows.js` | Demo lokal; GPS/kamera perlu izin |
| Rekap absensi | `15-attendance-reports.js` | Demo lokal |
| Pengaturan toko/struk | `16-store-and-receipt-settings.js` | Demo lokal |
| Profil karyawan | `17-employee-profiles.js` | Demo lokal |
| Audit, permission matrix, plan, backup | `18-platform-completion.js` | Demo lokal |

## Checkout Online Pelanggan
- Entry point publik demo: `index.html?shop=1`
- Script: `assets/js/20-online-checkout.js`
- Style: `assets/css/27-online-checkout.css`
- Data order: `rk_online_orders`
- Integrasi transaksi: `rk_transactions`
- Integrasi stok: `rk_products`
- Integrasi mutasi: `rk_mod_mutations`
- Pengelolaan staf: tombol **Pesanan Online** di topbar
- Catatan: mode lokal/demo; pembayaran tidak nyata dan belum sinkron antarperangkat.


## Online checkout v33
- `assets/js/20-online-checkout.js`: katalog, keranjang, checkout, pembayaran demo, pesanan staf, konfirmasi demo, pembatalan dan pengembalian stok.
- `assets/css/27-online-checkout.css`: gaya toko online dan checkout.
- `ONLINE-CHECKOUT-FLOW.md`: alur pelanggan dan staf serta batas demo.
