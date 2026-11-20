# Musick

Aplikasi Pemutar Musik Windows Ringan, Cepat, dan Mandiri berbasis Electron, React, TypeScript, dan SQLite (`node:sqlite`).

---

## Prasyarat Lingkungan
- Windows 10 / 11
- Node.js v20+
- Python 3.12 (Tertanam secara mandiri di `python-3.12.8-embed`)

---

## Perintah Pengembangan & Pengujian

### 1. Mode Pengembangan
```bash
npm run dev
```

### 2. Membangun Kode Produksi
```bash
npm run build
```
Menghasilkan bundle renderer, preload, dan main process ke folder `dist/` dengan commit hash yang tertanam.

### 3. Menjalankan Seluruh Rangkaian Uji Unit & Integrasi
```bash
npm test
```
Menjalankan seluruh 15 test suite Vitest (93 tests) yang mencakup contract test, unit test state machine, ketahanan bridge, atomic database, dan rollback pembaruan optimistis secara cepat dan *headless*.

### 4. Menjalankan Uji End-to-End Otomasi UI Nyata (CDP Real Clicks)
```bash
npm run test:e2e
```
**Mengapa dipisahkan dari `npm test`?**
- `npm test` berjalan secara *headless* dalam lingkungan Node.js murni tanpa GUI untuk verifikasi logika cepat dalam hitungan detik.
- `npm run test:e2e` memerlukan jendela aplikasi Electron nyata yang diluncurkan dengan `--remote-debugging-port=9222`, mengemulasikan klik mouse pengguna nyata melalui Chrome DevTools Protocol (CDP), memverifikasi mutasi DOM langsung ke baris tabel SQLite, dan mengukur konsumsi memori fisik *Private Working Set* (PWS) sistem operasi Windows melalui WMI.

### 5. Membangun Paket Rilis Installer Windows (NSIS)
```bash
npm run package
```
Menghasilkan installer mandiri `release/Musick Setup <versi>.exe` yang menyertakan runtime Python embed, yt-dlp bridge, dan basis data SQLite terisolasi.

