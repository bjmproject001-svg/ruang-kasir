# Postly v38 — Production Cleanup

Build ini melanjutkan struktur modular dan menghubungkan autentikasi, katalog, inventaris, checkout POS, transaksi, shift, laporan, pengaturan toko, serta storefront/pesanan online ke Supabase. Detail validasi backend dan batasan integrasi tercatat di `BACKEND-V36-STATUS.md`.

> Catatan: README lama di bawah masih memuat sejarah refactor versi awal. Untuk status fitur terbaru, jadikan dokumen v36 sebagai acuan.

# Postly v25 — Struktur Modular

Versi ini memisahkan dokumen, styling, dan logika JavaScript agar lebih mudah dibaca dan dirawat.

## Struktur

```text
postly-v25/
├── index.html                 # Kerangka halaman dan mount point
├── assets/
│   ├── css/                   # Styling, dipisah per bagian
│   └── js/                    # Logika aplikasi, dipisah per tanggung jawab
└── README.md
```

## File CSS

File CSS diberi nomor dan dimuat berurutan. Urutan ini sengaja dipertahankan agar aturan visual yang sudah ada tetap memiliki prioritas cascade yang sama. Saat melakukan refactor desain lanjutan, aturan lama dapat dipindahkan ke file komponen yang tepat lalu duplikatnya dibersihkan.

## File JavaScript

File JavaScript juga dimuat pada posisi dan urutan yang sama dengan script inline sebelumnya. Script CDN eksternal tetap dipertahankan. Pemisahan ini menjaga dependensi dan perilaku aplikasi tetap kompatibel dengan versi sebelumnya.

## Menjalankan

Buka `index.html` melalui browser. Untuk pengembangan lokal, jalankan server statis dari folder ini, misalnya `python -m http.server 8000`, lalu buka `http://localhost:8000`.

## Catatan

Ini adalah refactor struktur (pemisahan file), bukan migrasi framework. Penyimpanan masih menggunakan Local Storage seperti prototipe asal; autentikasi dan database Supabase belum diaktifkan.

## Menjadikan Postly sebagai Web App (PWA)

Folder ini sekarang menyertakan:

- `manifest.json` — nama aplikasi, warna tema, mode standalone, start URL, dan ikon instalasi.
- `service-worker.js` — cache app shell agar aplikasi dapat dibuka kembali saat koneksi terputus setelah aset inti pernah berhasil dimuat.
- `assets/icons/` — ikon PNG ukuran 192×192, 512×512, ikon maskable, dan Apple touch icon.

### Cara menjalankan dan memasang

1. Upload seluruh isi folder `postly-v19` ke hosting yang mendukung HTTPS.
2. Pastikan `index.html`, `manifest.json`, `service-worker.js`, dan folder `assets/` berada pada direktori yang sama sesuai struktur.
3. Buka alamat HTTPS tersebut melalui Chrome Android.
4. Pilih menu browser **Install app** atau **Tambahkan ke layar utama** jika tersedia.

PWA dan service worker tidak dapat berfungsi penuh jika halaman dibuka langsung melalui `file://`. Untuk pengembangan lokal, jalankan server dari folder proyek, misalnya `python -m http.server 8000`, lalu buka `http://localhost:8000`.

### Batasan saat ini

PWA ini meng-cache kerangka aplikasi dan aset lokal. Library eksternal yang dimuat dari CDN membutuhkan koneksi internet pada kunjungan pertama dan tidak dijamin tersedia saat offline. Data transaksi masih disimpan di Local Storage browser; manifest dan service worker tidak mengubahnya menjadi database cloud atau sinkronisasi antarperangkat.


## Revisi ikon dan kontrol UI
- Ikon hamburger menggunakan SVG inline tiga garis sama panjang, stroke 1.8 px dan ujung rounded.
- Ikon navigasi sidebar menggunakan SVG outline, bukan karakter teks/emoji.
- Touch target header minimum 44–48 px.
- Styling tambahan berada di `assets/css/14-icon-and-ui-fix.css`.
- Font antarmuka menggunakan Inter.
- Service worker memakai cache versi 2 agar aset revisi dimuat ulang.


## Versi 19 — Katalog Produk

- Pengelolaan kategori produk: tambah, edit, dan hapus.
- Kategori yang masih dipakai produk tidak dapat dihapus agar data katalog tetap konsisten.
- Form produk mendukung foto, nama, kategori, harga, dan stok.
- Foto otomatis diperkecil ke JPEG sebelum disimpan ke Local Storage.
- Produk dapat diedit tanpa menghilangkan foto lama jika foto baru tidak dipilih.
- Tabel produk menampilkan thumbnail, status stok, dan aksi edit.
- Cache PWA dinaikkan ke versi 3 untuk memuat aset katalog terbaru.

### Batasan
Data kategori, foto, dan produk tetap tersimpan di browser/perangkat ini. Foto produk belum disinkronkan ke Supabase atau penyimpanan cloud.

## Versi 20 — Fondasi Data & Integrasi Backend

Versi ini menyiapkan jalur integrasi penyimpanan tanpa menghubungkan database online atau meminta kredensial.

### Alur data aplikasi

```text
Halaman / UI
    ↓
Modul fitur
    ↓
RKServices (repository per domain)
    ↓
RKStore (kontrak adapter)
    ↓
Adapter aktif
    ├── LocalStorageAdapter (mode demo saat ini)
    └── SupabaseAdapter (kerangka integrasi, belum diaktifkan)
```

### Berkas fondasi

- `assets/js/07-data-foundation.js` — pusat akses data, kontrak adapter, repository, konteks tenant, dan sesi autentikasi.
- `RKServices` — repository awal untuk produk, transaksi, kategori, supplier, pembelian, karyawan, absensi, pengeluaran, dan audit.
- `RKTenant` — konteks identitas toko dan fungsi `scope()` untuk menyiapkan pembatasan data per toko.
- `RKAuth` — jalur penyimpanan/pemeriksaan sesi; ini belum merupakan autentikasi server yang aman.
- `RKStore.createSupabaseAdapter(config)` — kerangka adapter Supabase. Metode query belum diimplementasikan dan tidak ada koneksi jaringan.

### Mengganti adapter nanti

Adapter baru harus menyediakan empat metode: `get(key, fallback)`, `set(key, value)`, `remove(key)`, dan `list(prefix)`. Setelah adapter diuji, aktifkan melalui `RKStore.use(adapter)` atau ubah konfigurasi adapter pada fondasi data. Semua akses penyimpanan dari modul aplikasi diarahkan melalui `RKStore`, bukan memanggil `localStorage` secara langsung.

### Catatan keamanan dan status

- Mode aktif tetap Local Storage agar demo v19 dan data perangkat yang sudah ada tetap kompatibel.
- Belum ada URL/API key Supabase, koneksi database, autentikasi server, sinkronisasi cloud, atau isolasi tenant yang ditegakkan oleh kebijakan database.
- Sebelum produksi, tenant isolation wajib ditegakkan di backend (misalnya dengan Row Level Security), bukan hanya mengandalkan ID dari browser.
- `RKAuth` saat ini hanya fondasi sesi sisi klien, bukan pengganti Supabase Auth.


## Versi 21 — Alur Supplier, Pembelian, Penerimaan, dan Retur

Versi ini mengembangkan modul operasional yang sebelumnya masih berupa formulir umum menjadi alur pembelian yang dapat dicoba dari awal sampai akhir.

### Supplier
- Tambah, edit, cari, ekspor, dan hapus supplier.
- Supplier yang sudah dipakai dalam transaksi pembelian tidak dapat dihapus agar referensi pembelian tetap utuh.

### Pembelian dan tagihan
- Buat pembelian berdasarkan supplier dan tanggal.
- Tambahkan beberapa produk beserta kuantitas dan harga beli per unit.
- Total pembelian dihitung otomatis.
- Catat pembayaran awal, pembayaran sebagian, dan pelunasan berikutnya.
- Detail pembelian menampilkan item, total, status penerimaan, status pembayaran, dan sisa tagihan.

### Penerimaan stok
- Stok tidak bertambah saat pesanan baru dicatat.
- Tombol penerimaan mengubah status menjadi Diterima dan menambah stok produk satu kali.
- Penerimaan menghasilkan catatan mutasi stok masuk yang merujuk ke nomor pembelian.

### Retur
- Retur pembelian hanya dapat diproses dari pembelian yang sudah diterima.
- Jumlah retur divalidasi agar tidak melebihi jumlah yang dibeli dikurangi retur sebelumnya.
- Stok berkurang saat retur pembelian dicatat dan mutasi stok keluar dibuat.
- Retur penjualan dapat dicatat sebagai catatan referensi/nilai; integrasi otomatis ke transaksi POS belum diaktifkan pada tahap ini.

### Penyimpanan dan batasan
- Seluruh data tetap menggunakan adapter lokal melalui RKStore.
- Tidak ada koneksi Supabase atau layanan pembayaran eksternal yang diaktifkan.
- Modul menggunakan struktur data yang dapat dipindahkan ke repository backend saat integrasi database dilakukan.
- Cache PWA dinaikkan ke versi 5 dan aset workflow baru dimasukkan ke app shell.

### Pemeriksaan
- Seluruh file JavaScript lolos `node --check`.
- Manifest JSON valid.
- Seluruh referensi aset lokal pada HTML ditemukan.
- Belum dilakukan pengujian browser end-to-end atau pengujian printer/perangkat fisik.


## Versi 22 — Akses Gmail Berbasis Peran dan Shift Kasir

### Login dan akses anggota
- Menambahkan halaman masuk Postly dengan tombol Google OAuth dan pratinjau demo.
- Owner mengundang alamat `@gmail.com` dan menetapkan satu peran: Admin atau Kasir.
- Pengguna yang masuk melalui Google harus memiliki email terverifikasi dan email yang cocok dengan undangan.
- Undangan berubah menjadi aktif setelah autentikasi Google terverifikasi.
- Pengguna tidak dapat mengganti perannya sendiri dari profil.
- Navigasi dan perpindahan halaman dibatasi berdasarkan role Owner/Admin/Kasir.
- Setelah autentikasi, pengguna diarahkan ke workspace dengan dashboard sesuai role yang ditetapkan.

### Konfigurasi Google OAuth / Supabase
1. Isi `assets/js/rk-config.js` dengan Supabase Project URL dan anon/public key.
2. Aktifkan Google Provider di Supabase Auth dan konfigurasi OAuth Client Google.
3. Atur Site URL dan Redirect URL sesuai domain deployment (HTTPS).
4. Buat kebijakan database agar profil anggota, role, tenant, dan setiap tabel operasional hanya dapat diakses sesuai keanggotaan dan role.
5. Jangan pernah menaruh `service_role` key di frontend.

`assets/js/10-auth-provider.js` menyediakan bridge Google OAuth. `assets/js/09-access-and-shifts.js` mengelola undangan, pemeriksaan email, role routing, dan sesi UI. `assets/js/rk-config.example.js` adalah contoh konfigurasi.

### Penting tentang status keamanan
- Tombol **Pratinjau demo** membuka workspace lokal dengan role Owner untuk mencoba modul; ini bukan akun produksi dan tidak membuktikan identitas Gmail.
- Daftar undangan saat ini tersimpan lokal agar alur UI dapat diuji. Saat database diaktifkan, undangan dan role wajib dipindahkan ke tabel backend.
- Pembatasan menu di frontend hanya untuk UX. Keamanan sesungguhnya harus ditegakkan oleh Supabase Auth + Row Level Security (RLS) atau backend setara. Tanpa itu, pengguna yang mengubah JavaScript/browser masih dapat mencoba mengakses data.
- Google OAuth dan email verification belum bisa digunakan sampai konfigurasi Supabase/Google milik pemilik aplikasi diisi.

### Shift kasir
- Membuka shift dengan nama kasir dan modal awal.
- Mencatat kas masuk dan kas keluar yang terhubung ke shift aktif.
- Menghitung perkiraan kas.
- Menutup shift dengan input hasil hitung uang fisik.
- Menghitung selisih kas dan menyimpan riwayat penutupan.

### Pemeriksaan v22
- Seluruh JavaScript diperiksa dengan `node --check`.
- Manifest JSON valid.
- Referensi aset lokal di HTML diperiksa.
- Cache PWA dinaikkan ke versi 6.
- Belum dilakukan pengujian OAuth end-to-end karena kredensial Google/Supabase belum tersedia.


## Versi 23 — Pembatasan Peran Terpusat dan Demo Owner/Admin/Kasir

Versi ini memperkuat demonstrasi role-based access control di sisi frontend agar alur hak akses dapat diuji sebelum Supabase/backend diterapkan.

### Pilihan demo setelah halaman login
- Demo Owner — seluruh menu dan pengelolaan anggota.
- Demo Admin — operasional toko, produk, inventaris, pembelian, pengeluaran, laporan, dan anggota; tidak dapat mengubah hak akses Owner.
- Demo Kasir — dashboard, POS, transaksi, shift, kas masuk/keluar, dan absensi.

Ketiga pilihan adalah profil simulasi lokal. Tidak memerlukan Gmail dan tidak membuktikan identitas pengguna.

### Lapisan pembatasan demo
- Matriks izin terpusat untuk Owner, Admin, dan Kasir.
- Menu yang tidak diizinkan disembunyikan.
- Navigasi langsung ke halaman yang tidak diizinkan ditolak.
- Render halaman diperiksa kembali terhadap izin.
- Pintu masuk fungsi fitur utama diperiksa berdasarkan domain akses.
- Tombol undangan dan penghapusan anggota tetap hanya dapat dijalankan Owner.
- Role pengguna berasal dari sesi/undangan, bukan pilihan bebas pada halaman profil.
- Banner MODE DEMO menandai simulasi agar tidak tertukar dengan akun produksi.

### Matriks izin demo
| Modul | Owner | Admin | Kasir |
|---|:---:|:---:|:---:|
| Dashboard | Ya | Ya | Ya |
| POS dan transaksi | Ya | Ya | Ya |
| Produk, kategori, inventaris | Ya | Ya | Tidak |
| Shift dan kas | Ya | Ya | Ya |
| Supplier, pembelian, retur | Ya | Ya | Tidak |
| Pengeluaran | Ya | Ya | Tidak |
| Anggota dan undangan | Ya | Lihat anggota | Tidak |
| Absensi | Ya | Ya | Ya |
| Izin/cuti, laporan, audit | Ya | Ya | Tidak |
| Pengaturan toko dan struk | Ya | Ya | Tidak |
| Pengaturan peran | Owner saja | Tidak | Tidak |

### Batasan keamanan
Ini adalah pembatasan frontend untuk simulasi alur dan UX, bukan batas keamanan produksi. Data Local Storage dapat dimodifikasi oleh pengguna perangkat/browser. Ketika backend diterapkan, role dan membership wajib diverifikasi dari token/session server, setiap endpoint harus memeriksa tenant dan izin, dan tabel Supabase wajib memakai Row Level Security (RLS). Kunci `service_role` tidak boleh berada di frontend.

### Pemeriksaan v23
- Semua berkas JavaScript lolos `node --check`.
- Manifest JSON valid.
- Cache PWA dinaikkan ke versi 7.
- CSS dan JavaScript pembatasan role dimasukkan ke app shell.
- Belum dilakukan pengujian browser end-to-end atau uji penetrasi.


## v24 — Retur Penjualan Terhubung POS
- Retur penjualan memilih transaksi POS asli dan menampilkan item beserta batas jumlah yang masih dapat diretur.
- Pengembalian dana dihitung proporsional terhadap total transaksi (diskon dan pajak ikut diperhitungkan).
- Opsi barang layak jual untuk menambah stok kembali; mutasi stok masuk dan audit log dicatat.
- Metode pengembalian: tunai, transfer bank, QRIS, atau saldo/kredit toko. Pengembalian tunai dicatat sebagai kas keluar dan mengurangi penjualan tunai shift aktif.
- Akses demo retur penjualan dibatasi untuk Owner dan Admin. Ini masih kontrol sisi browser; server/RLS wajib diterapkan saat produksi.
- Data demo tetap disimpan lokal melalui RKStore. Belum ada refund gateway atau integrasi pembayaran otomatis.


## v25 — Modul Keuangan & Rekonsiliasi Kas

### Kas Masuk / Keluar
- Form pencatatan kas masuk dan kas keluar dengan kategori, tanggal, referensi, keterangan, dan opsi menghubungkan catatan ke shift aktif.
- Riwayat kas menampilkan jumlah masuk, keluar, dan arus kas bersih.
- Data disimpan melalui `RKStore` pada koleksi `rk_mod_cashflow`. Pengembalian dana retur tunai juga tercatat pada koleksi yang sama.

### Pengeluaran
- Form biaya operasional dengan kategori, tanggal, metode pembayaran, nomor bukti, dan keterangan.
- Pengeluaran tunai otomatis membuat catatan kas keluar dan menghubungkannya ke shift aktif bila ada. Menghapus biaya demo juga menghapus catatan kas keluar yang terkait.
- Daftar pengeluaran, pencarian, penghapusan, serta ekspor CSV.

### HPP dan laporan
- Katalog produk menyediakan kolom harga pokok/modal per unit yang opsional. Nilai ini disalin ke snapshot item transaksi baru. Transaksi lama tidak diubah otomatis.

### Laporan
- Filter rentang tanggal.
- Penjualan kotor, retur penjualan, penjualan bersih, pengeluaran, ringkasan metode pembayaran, produk terlaris, dan performa kasir.
- Laba kotor dan laba bersih hanya dihitung bila HPP tersedia pada seluruh item transaksi dalam periode. Aplikasi tidak mengarang nilai modal/HPP yang belum dicatat.
- Ekspor CSV dan cetak melalui dialog print browser (dapat disimpan sebagai PDF).

### Rekonsiliasi shift
- Pembacaan kas masuk/keluar diseragamkan ke koleksi `rk_mod_cashflow`.
- Perkiraan uang fisik memasukkan modal awal, penjualan tunai, kas masuk, dan kas keluar. Pengembalian dana tunai retur direkam sebagai kas keluar; penjualan tunai bruto tidak dikurangi lagi agar tidak terjadi penghitungan ganda.

### Hak akses demo
- Kas Masuk/Keluar: Owner, Admin, Kasir.
- Pengeluaran dan Laporan: Owner dan Admin.
- Pemeriksaan dilakukan pada fungsi modul. Ini tetap simulasi frontend; produksi harus menerapkan otorisasi server dan RLS.

### Status penyimpanan
Tetap memakai adapter lokal demo `RKStore`. Jalur Supabase tetap berupa fondasi integrasi, belum menjadi penyimpanan online.


### Pemeriksaan v25
- Seluruh berkas JavaScript lolos `node --check`.
- `manifest.json` valid dan seluruh referensi aset lokal pada HTML serta Service Worker tersedia.
- Uji interaksi Chromium: masuk demo Owner, membuat produk dengan HPP, membuka shift, menyelesaikan transaksi tunai, menyimpan kas masuk dan pengeluaran tunai, memeriksa laporan laba, serta memastikan Kasir tidak melihat menu Pengeluaran/Laporan dan tidak dapat membuka rute Pengeluaran.
- Tidak ditemukan JavaScript runtime error pada skenario uji tersebut.
- Uji dilakukan pada mode demo lokal; OAuth Google, Supabase, RLS, dan pembayaran eksternal belum diuji karena belum dikonfigurasi.

## v26 — Attendance & leave workflows
- Absensi demo now has per-user daily check-in/check-out validation, optional selfie evidence (1.5 MB limit), optional GPS capture, history visibility by role, and CSV export.
- Izin & Cuti supports leave/sick/personal requests, date-range validation, pending status, and Owner/Admin approval or rejection.
- Attendance and leave data use the existing `RKStore` local adapter (`rk_mod_attendance`, `rk_mod_leave`). No remote storage is enabled.
- GPS and camera access require browser permission and a secure context (HTTPS/localhost). Location/photo are optional in demo mode.
- These are frontend demo controls; production authorization, retention, privacy, and data access must be enforced server-side (e.g. Supabase Auth + RLS) before deployment.

## v27 — Attendance recap and working-hours demo
- Adds date-range attendance recap with configurable late threshold (default 09:00).
- Calculates daily check-in/check-out duration and counts late arrivals.
- Exports recap rows to CSV.
- Recap respects the current demo role's attendance visibility.
- Duration is a basic elapsed-time calculation; breaks, shift-specific schedules, corrections and server-side verification are not included yet.

## Versi 28 — Pengaturan Toko dan Struk Thermal

Versi ini melengkapi halaman Pengaturan Toko dan Struk & Printer yang sebelumnya masih berupa placeholder.

### Pengaturan Toko
- Identitas toko: nama, tagline, alamat, telepon, dan email.
- Unggah logo toko; gambar diperkecil menjadi JPEG agar ukuran penyimpanan demo lebih ringan.
- Hapus logo yang tersimpan.
- Pilihan mata uang IDR/USD dan zona waktu WIB/WITA/WIT.
- Konfigurasi pajak dan diskon default dengan validasi rentang 0–100%.
- Catatan footer struk dan pratinjau identitas toko.

### Struk & Printer
- Pilihan lebar kertas 58 mm dan 80 mm.
- Pilihan ukuran teks ringkas, normal, dan besar.
- Opsi tampilkan logo, alamat/kontak, dan nama kasir.
- Opsi membuka dialog cetak otomatis (preferensi disimpan untuk integrasi alur checkout lanjutan).
- Pratinjau struk.
- Cetak struk transaksi menggunakan `window.print()` dengan CSS ukuran kertas thermal dan dialog browser; pengguna dapat memilih printer atau menyimpan sebagai PDF.

### Penyimpanan dan batasan
- Seluruh pengaturan disimpan melalui RKStore pada adapter lokal yang aktif.
- Belum ada koneksi Supabase atau sinkronisasi antarperangkat.
- Printer thermal menggunakan print dialog browser; pemotongan kertas, koneksi Bluetooth/USB, dan pemilihan printer otomatis bergantung pada sistem operasi, browser, serta driver printer.
- Pengaturan mata uang saat ini disimpan sebagai preferensi; format nominal transaksi inti masih mengikuti formatter aplikasi yang sudah ada dan perlu diselaraskan saat tahap internasionalisasi.

### Pemeriksaan v28
- Semua file JavaScript lolos `node --check`.
- Manifest JSON valid.
- Semua referensi aset lokal di HTML ditemukan.
- Cache PWA dinaikkan ke `postly-shell-v11` dan aset pengaturan baru dimasukkan ke app shell.
- Uji browser otomatis tidak dapat dijalankan pada lingkungan ini karena Chromium menolak navigasi lokal/loopback (`ERR_BLOCKED_BY_ADMINISTRATOR`); fitur perlu dicoba pada browser perangkat saat demo.

## v29 — Manajemen Karyawan & Profil Identitas
- Direktori karyawan dengan pencarian, ringkasan status, dan kartu profil.
- Formulir identitas internal: foto, nama, nomor ID, NIK opsional, tempat/tanggal lahir, jenis kelamin, alamat, kontak.
- Data kepegawaian: jabatan, role aplikasi, tanggal bergabung, status, jenis hubungan kerja, kontak darurat, catatan internal.
- Tampilan detail bergaya kartu identitas internal (bukan e-KTP resmi).
- Foto dikompresi sebelum disimpan melalui RKStore; demo menyimpan data di browser lokal.
- Data sensitif opsional; jangan gunakan NIK/foto asli pada demo publik. Implementasi produksi wajib memakai backend, kontrol akses server, enkripsi/retensi yang sesuai, dan kebijakan privasi.


## Versi 30 — Penyelesaian Fondasi Platform Demo

Versi 30 melanjutkan dari v29 tanpa mengulang modul katalog, pembelian, POS, keuangan, absensi, pengaturan struk, dan profil karyawan.

### Fitur tambahan
- Audit log terpusat untuk aktivitas yang melalui hook modul, dengan pencarian dan ekspor CSV.
- Matriks izin demo Owner/Admin/Kasir yang dapat dikonfigurasi dan disimpan sebagai rancangan konfigurasi. Matriks ini belum menggantikan policy role bawaan dan belum menjadi kontrol keamanan aktif.
- Panel paket bisnis demo: pilihan Demo/Starter/Business/Enterprise, status simulasi, batas pengguna, dan tanggal evaluasi. Tidak ada pembayaran atau penagihan aktif.
- Backup seluruh kunci data `rk_` melalui RKStore ke JSON.
- Pemulihan backup JSON dengan validasi format dan konfirmasi sebelum mengganti data lokal.
- Semua data tetap menggunakan adapter aktif RKStore.

### Status penerapan
- Penyimpanan aktif: Local Storage adapter.
- Supabase adapter: kerangka saja; operasi repository Supabase belum diimplementasikan.
- Login Google: memerlukan kredensial dan konfigurasi Supabase/Google.
- Role: pembatasan frontend demo; belum aman terhadap manipulasi browser.
- Audit log: log lokal dapat diubah pengguna perangkat; produksi harus mencatat di server.
- Paket: konfigurasi demonstrasi, bukan sistem billing.
- Backup: file JSON lokal; belum ada backup terjadwal/cloud.

### Pemeriksaan v30
- `node --check` untuk seluruh file JavaScript dan service worker.
- Manifest JSON valid.
- Referensi CSS/JS lokal di HTML lengkap.
- Cache PWA dinaikkan ke v13.
- Pengujian browser end-to-end tidak dapat dijalankan pada lingkungan build ini; uji langsung di Chrome Android tetap diperlukan.

## v31 — Audit & Perapihan

Versi ini merupakan audit dan perapihan atas paket v30, bukan penambahan modul bisnis baru. Perbaikan penting: Service Worker kini melakukan precache terhadap `18-platform-completion.js`, `25-platform-completion.css`, dan ikon Apple Touch; cache dinaikkan ke v14. Laporan pemeriksaan per file dan batasan demo tersedia pada `AUDIT-REPORT.md`, sedangkan peta modul tersedia pada `MODULE-MAP.md`.

## Checkout Online Pelanggan (v32 — Demo)

Postly sekarang memiliki tampilan toko online pelanggan yang terpisah dari dashboard staf.

- Buka `index.html?shop=1` untuk masuk langsung ke toko pelanggan tanpa login staf.
- Dari halaman login atau dashboard staf, gunakan tombol **Lihat Toko Online / Toko Online**.
- Katalog membaca produk aktif yang memiliki stok dari koleksi `rk_products`.
- Pelanggan dapat menambah/mengurangi jumlah barang, mengisi nama, WhatsApp, alamat lengkap, provinsi, kota, kecamatan, patokan, dan catatan pengiriman.
- Checkout menghitung subtotal, ongkos kirim demo, voucher `HEMAT10`, pajak toko bila dikonfigurasi, dan total.
- Metode pembayaran demo: FoodPay, QRIS, dan transfer bank.
- Tombol pembayaran memakai interaksi geser ke kanan dan menampilkan layar sukses serta ringkasan pesanan.
- Pesanan tersimpan pada `rk_online_orders`, transaksi dicatat pada `rk_transactions`, stok dikurangi, dan mutasi stok masuk/keluar dicatat pada `rk_mod_mutations`.
- Staf dapat membuka **Pesanan Online** dari dashboard untuk melihat detail dan memajukan status: Pesanan baru → Diproses → Dikirim → Selesai.

### Batasan demo checkout online

Fitur ini sudah menyediakan rangkaian antarmuka dan alur lokal untuk demonstrasi. Penyimpanan masih Local Storage per browser/perangkat. Karena itu pelanggan dari perangkat lain belum dapat melihat katalog toko atau mengirim pesanan ke perangkat Owner sebelum backend online diaktifkan. FoodPay, QRIS, dan transfer belum memproses pembayaran sungguhan; status `paid_demo` hanya simulasi. Ongkos kirim saat ini nilai demo tetap Rp12.000. Voucher `HEMAT10` adalah voucher contoh dengan diskon 10% maksimal Rp20.000 dan minimum subtotal Rp30.000.

Untuk produksi dibutuhkan API/backend multi-tenant, database dan RLS, autentikasi pelanggan, gateway pembayaran (QRIS/e-wallet/transfer) beserta webhook verifikasi, reservasi stok atomik, serta integrasi kurir/ongkir dan notifikasi pesanan. Jangan menganggap halaman sukses demo sebagai bukti pembayaran sungguhan.


## Online Checkout v33 — penyempurnaan demo
- FoodPay demo memotong saldo demo dan memvalidasi saldo cukup.
- QRIS/transfer berstatus menunggu konfirmasi; tidak lagi ditampilkan seolah pembayaran otomatis sukses.
- Stok direservasi saat pesanan dibuat; pembatalan mengembalikan stok dan mencatat mutasi.
- Status pesanan tidak dapat diproses sebelum status pembayaran demo dikonfirmasi.
- Rincian dan alur staf dijelaskan pada `ONLINE-CHECKOUT-FLOW.md`.
- Tetap Local Storage; belum menjadi checkout lintas perangkat/online produksi.


## v34 — Supabase backend activation

This build is connected to the existing Supabase project using its browser-safe publishable key.
No service-role key is included in the ZIP.

### Backend work applied
- Supabase Auth password sign-in, email confirmation checks, Google OAuth bridge.
- Membership lookup against `business_members`; role is sourced from the database, not from the browser.
- Tenant and active branch are loaded from `businesses` and `branches`.
- Workspace records are hydrated from `rk_workspace_records` after authentication and persisted with upsert.
- RLS policies remain the authorization boundary for cross-tenant access and module writes.
- Owner invitation creation and acceptance RPCs were added, with hashed one-time invitation tokens.
- Public storefront read RPC and public online-order RPC grants are prepared.
- Product image bucket is public for storefront reads; uploads still require the bucket's authenticated write policies.
- Existing database tables and business records were preserved.

### Important configuration still required in Supabase Dashboard
1. Configure Google OAuth provider credentials and allowed redirect URLs for the deployed domain.
2. Set the site's production URL and email confirmation redirect URLs.
3. Enable leaked-password protection in Auth security settings.
4. Test invitation acceptance with a second, verified Gmail account.
5. Set up a real QRIS/payment provider and webhook before accepting prepaid orders. This build does not claim QRIS, bank transfer, or wallet settlement is live.
6. Configure delivery rates/provider and service areas; no courier API is connected yet.

### Notes
- The application keeps a local cache for responsive UI, then hydrates/synchronizes workspace JSON records through Supabase. RLS can reject module writes where the member lacks permission; check browser console for `rk:sync-error`.
- The normalized SQL domain tables (`products`, `sales`, `inventory_movements`, etc.) already exist and have server-side RPCs. The older UI modules are not yet all mapped to those normalized tables. The v34 generic workspace bridge is persistence/sync, not a claim that every screen now calls a dedicated transactional RPC.
- Public storefront `?shop=1` (default slug `kopi`) now reads live products and branch stock through `pos_public_storefront`; online orders are created by `pos_create_online_order` with server-side price/stock checks and stock reservation. Live checkout is COD only. QRIS, bank transfer, wallet settlement, payment webhooks, and courier APIs are not yet connected.

## Versi 35 — Backend operasional terstruktur

Versi 35 menghubungkan alur utama ke tabel dan RPC Supabase:
- Katalog produk, kategori, dan stok cabang dimuat dari database. Referensi lokal dipetakan melalui `local_ref` ke UUID server.
- Perubahan katalog disimpan ke tabel SQL; foto produk diunggah ke Supabase Storage.
- Checkout POS menggunakan `pos_create_sale`, bukan transaksi lokal. Server memvalidasi harga, diskon, pembayaran, stok, dan mencatat ledger.
- Riwayat transaksi dimuat dari `sales` dan `sale_items`.
- Penyesuaian stok, shift, kas masuk/keluar, pengeluaran, pembelian, supplier, absensi, izin, audit, dan laporan memiliki layanan backend. Alur utama produk/POS/shift/laporan sudah dipasang pada antarmuka.
- Perubahan produk, kategori, stok, dan penjualan antarpengguna diperbarui melalui Supabase Realtime.

Lihat `BACKEND-V35-STATUS.md` untuk batasan integrasi dan daftar modul yang masih membutuhkan penyelesaian UI lanjutan.


## Backend verification — v36.1

The backend bridge includes first-login workspace migration hardening and private expense-evidence upload. See `BACKEND-V36-STATUS.md` for verified connections and remaining acceptance tests.

## Postly v38 — Production Cleanup

Lihat `V38-CHANGELOG.md` untuk perubahan dan batasan yang masih terbuka. Mode akun demo lokal sudah dihapus. Pastikan konfigurasi Supabase dan migrasi database telah diverifikasi sebelum deployment.



## Postly v39 — Backend Security & Data Integrity

Lihat `V39-CHANGELOG.md` dan `V39-SECURITY-AUDIT.md`. Migrasi 004 belum dijalankan pada proyek Supabase aktif. Verifikasi signature RPC dan uji di staging sebelum menerapkan ke produksi.


## Postly V40
V40 menambahkan fondasi antrean transaksi offline persisten menggunakan IndexedDB dan indikator konektivitas. Sinkronisasi otomatis sengaja belum diaktifkan sampai idempotensi RPC `pos_create_sale` diverifikasi pada database Supabase. Lihat `V40-CHANGELOG.md`.


## Postly V41 — POS Transaction Integrity

V41 memperkuat outbox lokal dengan request ID stabil dan indeks unik, snapshot item transaksi, serta jalur checkout offline langsung ke IndexedDB. Pengiriman ulang ke server tetap dinonaktifkan sampai definisi RPC `pos_create_sale` pada database aktif diaudit. Lihat `V41-CHANGELOG.md` dan `supabase/POS-CREATE-SALE-IDEMPOTENCY-AUDIT.sql`.


## Postly V42 — UI/UX & Performance
Lihat `README-V42.md` dan `V42-CHANGELOG.md`. V42 menggabungkan stylesheet, menghapus library CDN animasi yang tidak digunakan, dan memperbarui cache app shell. Perubahan ini tidak menyelesaikan status backend/demo yang masih dicatat di dokumen audit sebelumnya.
