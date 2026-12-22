# BIG MAHJONG Operasional v5 — All-in-One Offline PWA & Cloudflare Pages Kit

Aplikasi operasional harian kasir & outlet **offline-first (PWA)** yang berjalan 100% lokal di browser (`IndexedDB` + `localStorage`, installable di Android & iPhone) sekaligus siap di-deploy ke **Cloudflare Pages** dengan sinkronisasi sementara (D1/KV + R2) dan notifikasi kapasitas penyimpanan.

## Mode Penyimpanan
- **Default (100% Offline Lokal)**: Seluruh laporan harian (`reports_txt`), foto terpisah (`photos_blob`), katalog F&B beserta stok harian, paket permainan, branding outlet, dan PIN Owner tersimpan di perangkat (`IndexedDB` + `localStorage` fallback). Aplikasi tidak memanggil `/api/*` saat mode Cloud Sync dimatikan.
- **Opsional (Cloudflare Pages Temporary Sync)**: Aktifkan toggle **Cloud Sync** di menu **Pengaturan Outlet** setelah Anda men-deploy binding D1/KV dan R2 di Cloudflare Pages.

## Fitur Utama v5
- **Data Laporan Uang Kas (Buku Kas Harian Terintegrasi)**: Saldo awal otomatis dari saldo akhir hari sebelumnya, tabel mutasi debit/kredit CRUD dengan baris **Omzet Tunai Otomatis** tersinkronisasi, saldo berjalan, setoran owner, dan rekonsiliasi fisik laci (`KLOP`/`LEBIH`/`KURANG`).
- **Auto-Save Arsip `.txt` Ringan & Rekap Multi-Periode**: Menyimpan file hibrida `BIG-MAHJONG-DATA-YYYY-MM-DD.txt` (ringkasan rapi + blok JSON tanpa Base64 foto). Mendukung import/gabung banyak file `.txt` sekaligus dengan filter **Harian, Mingguan (7H), Bulanan, Tahunan, dan Kustom**.
- **Alur PDF 2-Tahap (`pdf-lib` offline)**: Tahap 1 cetak **PDF Absen Pagi & Bukti Hadir** bertoken (`BIG-MAHJONG-MORNING-PROOF:YYYY-MM-DD`); Tahap 2 verifikasi & gabung dengan Laporan Penutupan (+ Override PIN Admin darurat) dengan footer `Halaman X / Y` bebas tumpang tindih.
- **Excel Formula Dinamis (`SUM`, `SUMIF`, `COUNTA`, `IF`)**: Ekspor harian 5 sheet (termasuk `Buku_Kas`) dan ekspor rekap 6 sheet (termasuk `Rekap_Kas`).
- **Master Menu & Stok F&B + Perbaikan Inti**: Pengaturan stok harian dengan penanda stok menipis, perbaikan penggabungan nama `petugasList` saat absen beruntun, serta sinkronisasi dropdown paket permainan saat edit transaksi.
- **Tanggal Operasional Terkunci + Grace Period (00:00–03:00 WIB)** & **Arsip Read-Only** dengan PIN Owner & log audit.
- **Notifikasi Storage Penuh**: Banner peringatan kuning `>=80%` dan merah `>=95%` disertai fitur **Ekspor & Hapus Data Lama**.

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
   > **Penting (Dashboard Cloudflare Git Integration):** Pastikan kolom **Deploy command** diisi `npx wrangler pages deploy dist` (bukan `npx wrangler deploy`). Jika Anda sengaja memakai **Cloudflare Workers Static Assets** tanpa folder `/functions/api/*`, gunakan `npx wrangler deploy --assets=./dist`.
7. *(Opsional)* Lindungi endpoint API dengan secret token:
   ```bash
   npx wrangler pages secret put API_ACCESS_TOKEN
   ```

## Endpoint Functions
- `GET/POST/DELETE /api/reports` — Baca, simpan, atau bersihkan laporan harian (D1 / KV).
- `GET/POST/DELETE /api/photos` — Upload, lihat, atau hapus foto ber-watermark (R2).
- `GET /api/storage-status` — Status pemakaian penyimpanan terhadap `STORAGE_LIMIT_MB`.
