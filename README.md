# Musick

Pemutar musik desktop Windows yang **ringan, gratis, tanpa iklan, tanpa akun, dan mandiri** — dibangun dengan Electron, React, TypeScript, SQLite (`node:sqlite`), serta jembatan Python terisolasi (`ytmusicapi` & `yt-dlp`).

---

## Kenapa Aplikasi Ini Dibuat

Banyak pendengar musik harian — terutama yang menggunakan laptop Windows dengan spesifikasi terbatas (seperti RAM 4 GB) untuk belajar, bekerja, atau bermain game — menghadapi masalah yang sama:

- **Terganggu iklan mendadak dan paywall** di tengah fokus bekerja atau belajar.
- **Aplikasi terasa berat dan boros memori** karena memuat fitur sosial, promosi, atau pelacak latar belakang yang tidak dibutuhkan.
- **Kehilangan kendali atas data pribadi** karena mengharuskan pembuatan akun dan sinkronisasi ke server pihak ketiga.

**Musick** dibuat secara nirlaba (awalnya untuk dipakai sendiri dan dibagikan ke lingkaran teman) dengan lima prinsip utama:

1. **Tanpa iklan, tanpa langganan, tanpa paywall.**
2. **Tanpa akun dan tanpa server milik pembuat** — seluruh playlist, lagu disukai, riwayat putar, pengaturan tema, dan lirik tersimpan lokal di komputer Anda (`musick.db`).
3. **Tanpa telemetri, analitik, atau pelacak pihak ketiga.**
4. **Nyaman dipakai sambil beraktivitas** — ringan di laptop RAM 4 GB, mendukung tombol media, pemutaran saat layar terkunci, serta overlay lirik ringkas yang tidak mengganggu.
5. **Sumber musik terisolasi** di belakang antarmuka `MusicSource`, sehingga lapisan pemutar, UI, dan database tetap bersih serta mudah dirawat.

---

## Fitur Utama

### Pencarian & Antrean Campuran Pintar (Smart Mix)
- Bilah pencarian terpadu di bagian atas untuk mencari **lagu, artis, dan album**.
- Saat memutar lagu dari hasil pencarian, lagu langsung berbunyi tanpa jeda, lalu antrean berikutnya otomatis diisi campuran acak dari **riwayat yang sering didengar**, **Lagu Disukai**, dan **rekomendasi Radio YouTube Music** (tanpa menumpuk puluhan lagu berjudul sama).
- Mendukung mode **Acak** (Fisher-Yates tanpa pengulangan dalam satu siklus), **Ulang** (`Mati`, `Semua`, `Satu Lagu`), serta konfirmasi jika menambah lagu duplikat secara manual ke antrean.

### Koleksi, Playlist & Drag & Drop
- Panel **Koleksi** di sisi kiri dengan filter cepat (**Semua**, **Playlist**, **Favorit**).
- Buat, ubah nama, dan hapus playlist; urutkan lagu di dalam playlist secara langsung dengan **seret & lepas (drag & drop)** atau pintasan keyboard `Alt + Atas/Bawah`.
- Ekspor dan pulihkan data pustaka melalui cadangan berkas **JSON**.

### Lirik Tersinkronisasi & Penyelarasan Audio
- Mengambil lirik secara berlapis: **YouTube Music**, **LRCLIB** (dengan pencocokan judul, artis, dan durasi), **Subtitle/Deskripsi YouTube**, hingga **Video Lirik YouTube**.
- **Pas-kan 1-Klik**: Jika lirik bertimestamp sedikit kecepetan atau kelambatan dibanding suara penyanyi, tekan **Pas-kan** lalu klik baris yang sedang dinyanyikan — offset waktu langsung tersinkronisasi dan tersimpan permanen per lagu.
- **Ketuk untuk Sinkronkan (*Tap-to-Sync*)**: Ubah lirik teks biasa menjadi lirik karaoke bertimestamp hanya dengan mengetuk per baris saat lagu berjalan.
- **Cari / Edit / Impor `.lrc`**: Cari versi lirik lain secara manual di LRCLIB atau tempel/muat berkas `.lrc` dan `.txt` langsung ke `musick.db`.

### Overlay Lirik Mengambang & Auto-Hide Fullscreen
- Saat jendela utama diminimalkan dan lagu berputar, kapsul lirik transparan muncul di bagian atas tengah layar tanpa mencuri fokus kursor atau keyboard.
- **Otomatis bersembunyi saat aplikasi atau game fullscreen aktif** (deteksi status fullscreen Windows melalui `ctypes` tanpa beban tambahan), dan muncul kembali saat keluar dari fullscreen.

### Tampilan & Aksesibilitas
- Shell desktop modern dengan **Tema Gelap** dan **Tema Terang** yang lolos uji kontras **WCAG AA**.
- Navigasi keyboard penuh (termasuk tombol `Escape` untuk menutup modal/panel dan `Space`/`Panah`/`M` untuk kontrol pemutar).

---

## Arsitektur Singkat

```text
src/
├── main/           # Electron Main Process, IPC handlers, DatabaseService (node:sqlite), BridgeManager
├── preload/        # Bridge IPC aman (window.musicApi) dengan contextIsolation
├── renderer/       # UI React + TypeScript (TopNav, Sidebar Koleksi, PlayerBar, LyricsPanel, Overlay)
└── shared/         # Tipe domain, konstanta IPC, dan PlayerStateMachine
bridge/
└── bridge_rpc.py   # Subprocess Python embedded (ytmusicapi, yt-dlp, LRCLIB, deteksi fullscreen Windows)
```

---

## Prasyarat Lingkungan

- **OS**: Windows 10 / 11 (64-bit)
- **Node.js**: v20+ (menggunakan `node:sqlite` bawaan Node/Electron)
- **Python**: Python 3.12 mandiri di folder `python-3.12.8-embed/`

---

## Perintah Pengembangan & Pengujian

### 1. Mode Pengembangan
```bash
npm run dev
```

### 2. Pemeriksaan Tipe & Lint
```bash
npm run typecheck
npm run lint
```

### 3. Membangun Kode Produksi
```bash
npm run build
```
Menghasilkan bundle renderer, preload, dan main process ke `dist/` dengan commit hash tertanam.

### 4. Menjalankan Uji Unit, Kontrak & Keamanan Profil
```bash
npx vitest run tests/unit tests/contract tests/security_profile_guard.test.ts
```
Menjalankan seluruh 26 file uji Vitest (187 tes) secara *headless* — mencakup kontrak `MusicSource`, state machine pemutar, smart mix, parser `.lrc`, database atomik SQLite, antrean/konkurensi bridge, aksesibilitas UI, serta guard profil data pengguna.

### 5. Membangun Installer Windows (NSIS)
```bash
npm run package
```
Menghasilkan installer mandiri `release/Musick Setup <versi>.exe` beserta runtime Python terintegrasi dan `electronFuses` aktif.

---

## Dokumen Terkait

- [PRD.md](PRD.md) — Dokumen spesifikasi produk, prinsip privasi, dan anggaran performa/memori.
- [DESIGN.md](DESIGN.md) — Token warna, tipografi (*Plus Jakarta Sans*), dan pedoman desain UI.
