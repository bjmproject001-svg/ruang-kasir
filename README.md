# Postly

Aplikasi kasir dan operasional bisnis berbasis web (PWA), dengan Supabase sebagai backend.

## Struktur repository

```text
.
├── index.html                 # Entry point aplikasi
├── manifest.json              # Metadata PWA
├── service-worker.js          # Cache dan dukungan offline
├── _headers                   # Header Cloudflare Pages
├── _redirects                 # Routing Cloudflare Pages
├── assets/
│   ├── css/                   # Stylesheet aplikasi
│   └── js/                    # Modul JavaScript aplikasi
├── docs/                      # Dokumentasi, changelog, dan audit
└── supabase/
    └── migrations/            # Migrasi database
```

## Teknologi
- HTML, CSS, JavaScript
- Supabase (Auth, Database, dan backend)
- Progressive Web App (PWA)
- Cloudflare Pages untuk hosting

## Menjalankan secara lokal
Jalankan server statis dari root repository, lalu buka alamat lokal yang diberikan server. Jangan membuka `index.html` langsung melalui skema `file://`, karena service worker dan beberapa fitur browser memerlukan HTTP/HTTPS.

## Konfigurasi Supabase
Konfigurasi runtime berada di `assets/js/rk-config.js`. Gunakan `assets/js/rk-config.example.js` sebagai contoh. Jangan pernah memasukkan `service_role` key atau rahasia server ke source frontend. Supabase anon/publishable key memang digunakan di sisi browser dengan RLS yang benar.

## Deploy Cloudflare Pages
- Framework preset: **None**
- Build command: kosong
- Build output directory: **/** (root repository)
- Pastikan `index.html`, `_headers`, dan `_redirects` tetap berada di root.

Lihat panduan lengkap di [docs/DEPLOY-CLOUDFLARE-PAGES.md](docs/DEPLOY-CLOUDFLARE-PAGES.md).

## Dokumentasi
Lihat folder [docs](docs/) untuk peta modul, alur online checkout, changelog, laporan audit, dan status backend.
