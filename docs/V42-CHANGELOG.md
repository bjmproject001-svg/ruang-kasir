# Postly V42 — UI/UX & Performance

## Perubahan
- Menggabungkan 28 stylesheet yang sebelumnya dimuat terpisah menjadi satu bundle `assets/css/postly-v42.bundle.css`; urutan cascade asli dipertahankan.
- Menambahkan preload untuk bundle CSS utama agar browser dapat mulai mengambilnya lebih awal.
- Menghapus pemuatan CDN yang tidak digunakan (Lenis, Three.js, Vanta, Lottie, Rough Notation). GSAP dipertahankan karena masih dipanggil oleh modul UI.
- Menambahkan aturan fokus keyboard, target sentuh, safe-area Android, gambar responsif, dan pengurangan animasi sesuai preferensi aksesibilitas.
- Memperbarui Service Worker ke `postly-shell-v42` dan menyusun app shell dari aset lokal yang benar-benar ada.
- Mempertahankan seluruh modul JavaScript dan urutan pemuatannya.

## Batasan
- Bundle CSS mengurangi jumlah request, tetapi belum melakukan minifikasi agresif atau tree-shaking.
- GSAP dan Supabase JS masih dimuat dari CDN; pada kunjungan pertama keduanya memerlukan internet.
- Perubahan ini tidak mengubah perilaku bisnis, skema database, autentikasi, maupun status fitur demo yang tercatat pada modul lama.
- Belum ada pengujian visual otomatis lintas perangkat atau pengukuran Lighthouse pada domain produksi.

## Pengujian build
- Pemeriksaan sintaks seluruh file JavaScript dan Service Worker dengan Node.js.
- Validasi JSON manifest.
- Pemeriksaan seluruh referensi CSS/JS lokal pada HTML dan seluruh entri app shell Service Worker.
- Pemeriksaan integritas arsip ZIP.

## Pengujian perangkat yang masih diperlukan
- Uji Chrome Android pada lebar layar 360 px, 390 px, dan tablet.
- Uji navigasi hamburger, modal, tabel lebar, formulir, serta fokus keyboard.
- Uji cold start, reload, dan pembaruan Service Worker dari V41 ke V42.
- Bandingkan Lighthouse Performance/Accessibility sebelum dan sesudah pada hosting HTTPS.
