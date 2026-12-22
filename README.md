# BIG MAHJONG Operasional v4 — Offline PWA & Cloudflare Pages Kit

Aplikasi operasional harian kasir & outlet **offline-first (PWA)** yang bisa dijalankan 100% lokal di browser (installable di Android & iPhone) sekaligus siap di-deploy ke **Cloudflare Pages** dengan sinkronisasi sementara (D1/KV + R2) dan notifikasi kapasitas penyimpanan.

## Mode Penyimpanan
- **Default (100% Offline Lokal)**: Seluruh data harian, arsip, katalog F&B, paket permainan, branding outlet, dan PIN Owner tersimpan di perangkat (`localStorage`). Aplikasi tidak memanggil `/api/*` saat mode Cloud Sync dimatikan.
- **Opsional (Cloudflare Pages Temporary Sync)**: Aktifkan toggle **Cloud Sync** di menu **Pengaturan Outlet** setelah Anda men-deploy binding D1/KV dan R2 di Cloudflare Pages.

## Fitur Utama v4
- **Tanggal Operasional Terkunci + Grace Period (00:00–03:00 WIB)**: Staf hanya bisa mengisi tanggal hari ini. Saat dini hari (00:00–02:59), tersedia pilihan shift kemarin atau hari ini.
- **Arsip Read-Only & Grafik Tren**: Browse laporan hari sebelumnya dalam mode baca-saja, buka kunci koreksi dengan **PIN Owner** (mencatat `auditLog`), dan pantau grafik tren harian & distribusi metode pembayaran.
- **Ekspor Rekap Mingguan & Bulanan**: Satu klik ke **PDF Ringkasan Eksekutif** dan **Excel 5 Sheet** (`Ringkasan_Periode`, `Rekap_Harian`, `Semua_Transaksi`, `Rekap_FnB`, `Rekap_Absensi`).
- **Split Bill & Pembayaran Sebagian**: Satu pelanggan bisa membayar dengan beberapa metode sekaligus (mis. Cash + QRIS) atau DP sebagian, dengan status `LUNAS` / `KURANG BAYAR`.
- **Lembar Kerja Excel Interaktif**: Navigasi keyboard (`Arrow`, `Enter`, `Escape`, `Ctrl+Z/Y`), drag-and-drop baris, kolom Meja & Catatan, serta tampilan **Kartu** responsif di ponsel.
- **Notifikasi Storage Penuh**: Banner peringatan kuning saat `>=80%` dan merah saat `>=95%`, disertai tombol **Ekspor & Hapus Data Lama** (30/60/90 hari).

## Panduan Deploy ke Cloudflare Pages

1. Build aplikasi:
   ```bash
   npm install
   npm run build
   ```
2. Buat resource Cloudflare (opsional sesuai kebutuhan):
   ```bash
   npx wrangler d1 create big_mahjong_db
   npx wrangler d1 execute big_mahjong_db --file=./schema.sql
   npx wrangler r2 bucket create big-mahjong-photos
   ```
3. Buka `wrangler.toml`, uncomment blok `[[d1_databases]]` (atau `[[kv_namespaces]]`) dan `[[r2_buckets]]`, lalu isi ID resource Anda.
4. Atur batas kapasitas sementara (`STORAGE_LIMIT_MB`, default `500`) dan masa simpan (`RETENTION_DAYS`, default `90`).
5. Untuk R2, aktifkan **Object Lifecycle Rule** di Dashboard Cloudflare R2 agar objek di prefix `photos/` otomatis terhapus setelah 90 hari.
6. Deploy ke Cloudflare Pages:
   ```bash
   npx wrangler pages deploy dist
   ```
7. *(Opsional)* Lindungi endpoint API dengan secret token:
   ```bash
   npx wrangler pages secret put API_ACCESS_TOKEN
   ```

## Endpoint Functions
- `GET/POST/DELETE /api/reports` — Baca, simpan, atau bersihkan laporan harian (D1 / KV).
- `GET/POST/DELETE /api/photos` — Upload, lihat, atau hapus foto ber-watermark (R2).
- `GET /api/storage-status` — Status pemakaian penyimpanan terhadap `STORAGE_LIMIT_MB`.
