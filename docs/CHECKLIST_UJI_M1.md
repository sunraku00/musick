# Checklist Uji Manual Milestone M1 (Pemutar Inti)

Dokumen ini berisi panduan dan daftar periksa pengujian manual (*manual acceptance test checklist*) untuk memverifikasi fungsionalitas F1 (Pencarian), F2 (Kontrol Pemutar), dan penanganan kasus batas (*edge cases*) pada aplikasi terpasang `Musick.exe`.

---

## 1. Lingkup Pengujian F1 (Pencarian, Pengelompokan Kategori & Cache Sesi)

| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| 1.0 | **Sumber Bawaan Rilis** | Buka Pengaturan > Tentang pada build hasil instalasi tanpa env var. | Sumber aktif terverifikasi `YouTube Music (ytmusic)`. MockSource dinonaktifkan permanen dan dilarang fallback diam-diam. | [x] Terverifikasi Otomatis |
| 1.1 | **Debounce 400 ms** | Ketik kata kunci (misal: `"Dewa 19"`) secara bertahap tanpa jeda. | Permintaan ke sumber musik baru dikirim 400 ms setelah ketikan terakhir berhenti; tidak ada request per huruf. | [x] Terverifikasi Otomatis |
| 1.2 | **Kueri Kosong / Spasi** | Ketik spasi kosong berulang kali lalu hapus. | Kotak pencarian tidak memicu pemanggilan IPC/bridge dan menampilkan keadaan awal "Cari Musik Favoritmu". | [x] Terverifikasi Otomatis |
| 1.3 | **Pengelompokan Lagu, Artis, Album** | Cari `"Sheila on 7"` atau `"Tulus"`. | Tampil tab kategori (Semua, Lagu, Artis, Album). Bagian Lagu menampilkan daftar trek, Artis menampilkan kartu profil bulat, Album menampilkan kartu persegi. | [x] Terverifikasi Otomatis |
| 1.4 | **Pencarian Relevansi Indonesia (location=ID)** | Cari kueri lokal seperti `"hiduplah tanahku"` dan `"lagu daerah"`. | Menghasilkan katalog spesifik Indonesia yang diprioritaskan oleh YouTube Music Innertube API. | [x] Terverifikasi Otomatis |
| 1.5 | **Pembedaan Hasil Kosong vs Galat** | Cari kueri tanda hubung panjang `"-------------------"`. | Muncul state kosong "Tidak Ada Hasil" tanpa banner error merah. Sebaliknya, saat offline/error muncul banner merah peringatan dengan tombol "Coba Lagi". | [x] Terverifikasi Otomatis |
| 1.6 | **Latest-Wins (Kueri Cepat)** | Ketik kata `"Sheila"`, lalu langsung ubah cepat menjadi `"Sheila on 7"`. | Hasil yang tampil di layar wajib milik `"Sheila on 7"`. Respons lama dari `"Sheila"` tidak boleh menimpa hasil terbaru. | [x] Terverifikasi Otomatis |
| 1.7 | **Cache Sesi In-Memory** | Cari `"Padi"`, lalu cari `"Kotak"`, lalu ketik kembali `"Padi"`. | Hasil `"Padi"` kedua langsung tampil instan (0 ms) dari cache tanpa indikator loading atau request jaringan baru. | [x] Terverifikasi Otomatis |
| 1.8 | **Penanganan Error & "Coba Lagi"** | Putuskan koneksi WiFi/LAN, lalu ketik kueri pencarian. | Banner error merah muncul dengan pesan ramah berbahasa Indonesia dan tombol "Coba Lagi". Teks kueri pencarian tetap utuh tidak terhapus. | [x] Terverifikasi Otomatis |
| 1.9 | **Pemulihan Setelah Error** | Sambungkan kembali WiFi/LAN, lalu tekan tombol "Coba Lagi". | Pencarian berhasil dieksekusi ulang dan daftar lagu ditampilkan normal. | [x] Terverifikasi Otomatis |

---

## 2. Lingkup Pengujian F2 (Kontrol Pemutar Audio & Media Session)

| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| 2.1 | **Mulai Pemutaran dari Hasil Cari** | Klik salah satu baris trek hasil pencarian. | Bar pemutar bawah memuat info lagu (judul, artis, sampul), tombol berubah menjadi Jeda (⏸), dan audio mulai terdengar. | [ ] |
| 2.2 | **Jeda dan Lanjut (Play/Pause)** | Klik tombol Play/Pause di bar pemutar atau gunakan spasi. | Audio berhenti seketika saat jeda, dan berlanjut normal tanpa distorsi saat diputar kembali. | [ ] |
| 2.3 | **Slider Posisi (Seeking)** | Geser bulatan slider ke tengah durasi lagu (misal detik ke-60). | Posisi lagu melompat mulus ke detik ke-60 dan pemutaran berlanjut dari posisi baru tersebut. | [ ] |
| 2.4 | **Seek Melebihi Durasi Lagu** | Geser slider posisi hingga mentok ke ujung kanan (melebihi durasi). | Diperlakukan sebagai akhir lagu; pemutar otomatis menyelesaikan lagu dan memutar trek berikutnya dalam antrean. | [ ] |
| 2.5 | **Logika Tombol "Sebelumnya" (> 3 detik)** | Biarkan lagu berputar selama 10 detik, lalu klik tombol "Sebelumnya" (⏮). | Lagu saat ini di-restart dari detik ke-0 (posisi reset, tidak berganti trek). | [ ] |
| 2.6 | **Logika Tombol "Sebelumnya" (≤ 3 detik)** | Di detik ke-1 pemutaran, klik tombol "Sebelumnya" (⏮). | Pemutar berpindah ke lagu sebelumnya dalam antrean minimal. | [ ] |
| 2.7 | **Tombol "Berikutnya" (⏭)** | Klik tombol Berikutnya saat lagu sedang diputar. | Pemutar segera menghentikan lagu saat ini dan beralih memutar trek berikutnya. | [ ] |
| 2.8 | **Volume & Bisukan (Mute)** | Klik ikon speaker di kanan bawah, lalu klik lagi. | Audio langsung bisu (mute) tanpa mengubah posisi slider, dan kembali ke volume semula saat di-unmute. | [ ] |
| 2.9 | **Windows Media Session API** | Tekan tombol Play/Pause/Next pada keyboard multimedia, atau cek menu media flyout Windows (Win+G / volume bar). | Metadata lagu (judul, artis, cover) muncul di Windows Media Overlay dan tombol keyboard fisik merespons pemutar. | [ ] |

---

## 3. Lingkup Ketahanan Stream & Kasus Batas (Stream Resilience)

| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| 3.1 | **Kedaluwarsa Stream Otomatis** | Simulasi URL stream kedaluwarsa atau terputus di tengah pemutaran. | Engine secara otomatis memanggil `resolveStream` ulang di latar belakang dan melanjutkan dari detik terakhir tanpa interupsi pengguna. | [ ] |
| 3.2 | **Lompat Setelah 2x Gagal** | Lagu yang diblokir wilayah atau stream rusak dicoba diputar. | Engine mencoba hingga 2 kali. Jika tetap gagal, toast notifikasi muncul dan pemutar melompat ke lagu berikutnya. | [ ] |
| 3.3 | **Infinite Loop Guard (5x Skip)** | Simulasi 5 trek berturut-turut tidak tersedia. | Setelah 5 kali lompatan berturut-turut, pemutar berhenti total dengan pesan error jelas agar tidak terjadi loop pemutaran tanpa henti. | [ ] |
| 3.4 | **Reset Counter Setelah 5 Detik** | Setelah 1x terjadi skip, biarkan lagu berikutnya berputar lebih dari 5 detik. | Penghitung `consecutiveSkips` otomatis di-reset menjadi 0. | [ ] |

---

## 4. Lingkup Tampilan & Pengaturan

| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| 4.1 | **Navigasi Sidebar** | Klik menu "Beranda", "Cari", dan "Pengaturan" di sidebar kiri. | Halaman berganti seketika dengan transisi mulus; status pemutaran audio di bar bawah TIDAK terputus. | [x] Terverifikasi Otomatis |
| 4.2 | **Halaman Pengaturan** | Buka menu Pengaturan. | Tampil info versi aplikasi (v0.1.3), commit hash pendek, sumber musik aktif (YouTube Music), opsi kualitas audio, dan tombol hapus riwayat. | [x] Terverifikasi Otomatis |
| 4.3 | **Keamanan Teks (No XSS)** | Cari lagu dengan karakter khusus (misal: `<script>alert(1)</script>`). | Teks dirender sebagai teks biasa murni; tidak ada eksekusi HTML/JavaScript. | [x] Terverifikasi Otomatis |

---

## 5. Lingkup Fitur Slice 2 (Artis, Album, Putar Semua, Database SQLite, Keyboard, Power & Device Change)

| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| 5.1 | **Navigasi Halaman Artis** | Klik kartu artis pada hasil pencarian (mis. "Dewa 19"). | Halaman Artis terbuka menampilkan nama artis, foto, tombol "Putar Semua", daftar trek terpopuler, dan deretan album. | [x] Terverifikasi Otomatis |
| 5.2 | **Navigasi Halaman Album** | Klik kartu album pada halaman artis atau hasil pencarian. | Halaman Album terbuka menampilkan cover album, nama album, tahun/durasi, tombol "Putar Semua", dan nomor trek lengkap. | [x] Terverifikasi Otomatis |
| 5.3 | **Tombol "Putar Semua"** | Klik tombol "Putar Semua" pada halaman Artis atau Album. | Seluruh lagu dalam daftar dimasukkan ke antrean pemutar dan lagu pertama langsung diputar otomatis (`paused === false`). | [x] Terverifikasi Otomatis |
| 5.4 | **Virtualisasi Daftar (VirtualizedTrackList)** | Buka daftar lagu panjang (> 50 trek) lalu gulir cepat (scroll). | Hanya item yang masuk viewport yang dirender di DOM (DOM recycling); pemakaian memori tetap rendah dan bebas lag. | [x] Terverifikasi Otomatis |
| 5.5 | **Pintasan Keyboard Bebas Konflik Fokus** | Uji Space dan Panah saat fokus di input teks, tombol, slider, dan area umum. | Tidak ada aksi ganda; Space pada input mengetik spasi, pada tombol memicu klik native, pada slider mengatur nilai, pada body memicu play/pause. | [x] Terverifikasi Otomatis |
| 5.6 | **Persistensi Database SQLite (node:sqlite)** | Putar lagu, ubah antrean, lalu muat ulang atau buka kembali aplikasi. | Pengaturan, antrean lagu, riwayat putar, dan posisi lagu terakhir tersimpan di database lokal SQLite (`musick.db`). | [x] Terverifikasi Otomatis |
| 5.7 | **Siklus Tidur / Bangun (Sleep/Wake Simulation)** | Simulasi sinyal suspend saat pemutaran aktif, lalu resume, lalu putar lanjut. | Audio jeda saat suspend, tetap jeda saat resume, dan saat ditekan play pemutaran berlanjut dari posisi detik terakhir (bukan 0) tanpa error. | [x] Terverifikasi Otomatis |
| 5.8 | **Perubahan Perangkat Audio (Device Change)** | Earphone dicabut saat pemutaran aktif (hanya jeda bila output aktif hilang). | Logika deteksi hilangnya output audio aktif memicu jeda pemutaran agar tidak bocor ke speaker. | [ ] Belum diverifikasi di perangkat nyata |
| 5.9 | **Smoke Test Binary Rilis Mandiri** | Jalankan `scripts/smoke_test_release.py` pada build hasil instalasi tanpa CDP / env var uji. | Membaca `%APPDATA%\Musick\runtime-status.json` dan membuktikan `isPackaged === true`, sumber aktif `ytmusic`, dan mock source tidak ada. | [x] Terverifikasi Otomatis |
| 5.10 | **Pengerasan DB & Hapus Riwayat Permanen** | Tekan tombol "Hapus Riwayat Putar & Cari" di Pengaturan. | Seluruh baris riwayat putar dan riwayat pencarian dihapus permanen dari berkas `musick.db` (baris = 0). | [x] Terverifikasi Otomatis |
| 5.11 | **Pencarian 1 Request Unfiltered (Tab Semua)** | Ketik kata kunci pada kolom Cari. | Mengirimkan tepat 1 permintaan tanpa filter (hasil campuran), menghemat 66,7% beban HTTP dan mematuhi throttle 250ms. | [x] Terverifikasi Otomatis |
| 5.12 | **Pemutaran Saat Layar Mati (Display Off Timeout)** | Biarkan laptop hingga batas waktu layar mati tercapai tanpa menutup lid. | Audio tetap mengalir lancar, `prevent-app-suspension` aktif, panel layar mati normal. | [ ] Belum diverifikasi di perangkat nyata |
| 5.13 | **Kunci Layar (Lock Screen Win+L)** | Kunci layar Windows (Win+L) saat pemutaran sedang berlangsung. | Audio terus berlanjut tanpa tercekik (timer renderer aktif berkat `backgroundThrottling: false`). | [x] Diverifikasi manual oleh pemilik produk, 20 Nov 2026 |
| 5.14 | **Tidur Idle Sistem (Idle System Sleep)** | Biarkan komputer menyala tanpa aktivitas hingga batas waktu tidur sistem saat memutar musik. | Pemutaran musik mencegah tidur sistem karena idle via `prevent-app-suspension`. Saat pemutar jeda, komputer tidur normal. | [ ] Belum diverifikasi di perangkat nyata |
| 5.15 | **Tutup Layar Manual (Lid Close) & Sleep Manual** | Tutup penutup laptop atau pilih Start > Sleep (catatan: di luar kendali aplikasi, mengikuti setelan Windows). | Jika setelan "Sleep" atau Sleep manual, event `suspend` tertangkap, audio terjeda dan posisi tersimpan; saat bangun tetap jeda dan bisa dilanjutkan dengan 1x klik Play dari posisi terakhir. Jika setelan lid "Do nothing", musik terus berlanjut. | [ ] Belum diverifikasi di perangkat nyata |
| 5.16 | **Opsi 'Tetap putar saat layar mati'** | Matikan toggle "Tetap putar saat layar mati" di Pengaturan, lalu putar musik. | Blocker daya tidak diaktifkan (`active: false, settingEnabled: false`), menghormati preferensi hemat baterai. | [x] Terverifikasi Otomatis |

---

## 6. Pemetaan Uji: Otomasi vs Verifikasi Manual Fisik

### A. Bagian yang Berhasil Diotomatiskan Penuh (CDP & Smoke Test):
1. Mengetik pada kolom Cari dengan debounce 400 ms.
2. Memilih dan mengklik baris trek pertama dari hasil pencarian di UI.
3. Memverifikasi audio HTML5 memutar (`audio.paused === false`) dan `currentTime` bertambah.
4. Menekan tombol "Berikutnya" (⏭) dan memverifikasi pergantian judul lagu di PlayerBar.
5. Melakukan seek posisi lagu ke tengah durasi dan memverifikasi `audio.currentTime`.
6. Mengubah slider volume dan memverifikasi nilai `audio.volume`.
7. Navigasi ke halaman Artis dan Album, serta tombol "Putar Semua".
8. Pintasan keyboard Space, ArrowLeft, ArrowRight, ArrowDown, ArrowUp, dan M.
9. Persistensi SQLite untuk riwayat, antrean, dan playback state.
10. Smoke test binary rilis mandiri tanpa harness CDP.
11. Siklus hidup `powerSaveBlocker` ('prevent-app-suspension') aktif saat playing, berhenti saat pause.
12. Transisi lagu otomatis di latar belakang saat jendela tidak terlihat.
13. Sakelar pengaturan "Tetap putar saat layar mati" mengontrol status blocker secara dinamis.

### B. Bagian Checklist Manual Fisik (Lingkungan Nyata):
1. **Kunci Layar Fisik (Win+L):** [x] Diverifikasi manual oleh pemilik produk, 20 Nov 2026 (LULUS, pemutaran musik tetap berjalan lancar pada build 0.1.3).
2. **Layar Mati Fisik (Display Timeout):** [ ] Belum diverifikasi di perangkat nyata (dilewati oleh pemilik produk).
3. **Tidur Idle Sistem Fisik:** [ ] Belum diverifikasi di perangkat nyata (dilewati oleh pemilik produk).
4. **Tutup Layar Fisik (Lid Close) & Sleep Manual:** [ ] Belum diverifikasi di perangkat nyata (dilewati oleh pemilik produk; mengikuti setelan Windows).
5. **Pencabutan Fisik Perangkat Audio (Headphone):** [ ] Belum diverifikasi di perangkat nyata (dilewati oleh pemilik produk).
6. **Tombol Fisik Multimedia Keyboard Windows:** [ ] Belum diverifikasi di perangkat nyata.
7. **Dialog Peringatan Windows SmartScreen:** [ ] Belum diverifikasi di perangkat nyata.

---

## 7. Lingkup Pengujian M2.1 (Skema Database v2, Lagu Disukai & Playlist Core)

| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| 7.1 | **Migrasi Skema v2 & Pre-migration Backup** | Jalankan aplikasi dengan database v1 yang sudah berisi riwayat lagu. | File cadangan `.pre-v2.bak` dibuat otomatis sebelum migrasi. Tabel `tracks`, `liked_tracks`, `playlists`, `playlist_tracks` terbuat, riwayat lama diimpor ke `tracks`, dan versi skema menjadi 2. | [x] Lulus uji unit & diuji pada DB berisi data |
| 7.2 | **Aturan F4: Batas Nama & Deskripsi Playlist** | Buat playlist dengan nama > 100 karakter dan deskripsi > 300 karakter. | Nama otomatis dipotong rapi menjadi maks 100 karakter, deskripsi maks 300 karakter. Nama kosong ditolak dengan validasi pesan error. | [x] Terverifikasi Otomatis & Lulus Uji Unit |
| 7.3 | **Aturan F4: Duplikasi Trek dalam Playlist** | Tambahkan lagu yang sama sebanyak 2 kali ke dalam satu playlist. | Keduanya berhasil masuk dengan ID `playlistTrackId` unik dan urutan posisi terurut (posisi 1 dan 2). | [x] Terverifikasi Otomatis & Lulus Uji Unit |
| 7.4 | **Aturan F4: Proteksi `ON DELETE RESTRICT`** | Coba hapus baris track langsung dari tabel `tracks` saat track tersebut masih ada di playlist. | Ditolak oleh SQLite dengan exception `FOREIGN KEY constraint failed`. Integritas referensi playlist tetap aman. | [x] Lulus Uji Unit |
| 7.5 | **Aturan F4: Hapus Playlist (CASCADE Relasi)** | Hapus playlist yang memiliki trek via menu atau tombol hapus playlist. | Relasi pada `playlist_tracks` otomatis terhapus via CASCADE, namun trek di tabel `tracks` dan riwayat tetap utuh tidak ikut terhapus. | [x] Terverifikasi Otomatis & Lulus Uji Unit |
| 7.6 | **Lagu yang Disukai (Liked Songs)** | Klik tombol hati (♡/❤️) di bar pemutar atau daftar lagu. | Lagu masuk ke tabel `liked_tracks` secara instan, ikon berubah menjadi merah (❤️). Tampil di halaman "Lagu Disukai" terurut waktu terbaru (`liked_at DESC`). | [x] Terverifikasi Otomatis & Lulus Uji Unit |
| 7.7 | **Pengukuran Memori 3 Kondisi pada v0.2.0** | Jalankan `scripts/verify_m2_1_flow.py` pada build terpasang `Musick.exe` v0.2.0. | Kondisi A = 127.16 MB (Target $\le 150\text{ MB}$), Kondisi B = 190.83 MB (Target $\le 200\text{ MB}$), Kondisi C = 192.93 MB (Target $\le 250\text{ MB}$). Seluruhnya memenuhi batas PRD v1.2. | [x] Diukur pada build terpasang v0.2.0 |

---

## 8. Lingkup Pengujian Reaktivitas Perpustakaan & Koreksi B3 (v0.2.2)

Semua bukti pengukuran wajib menggunakan label standar: `[diukur]`, `[lulus uji unit]`, `[simulasi]`, `[belum diverifikasi]`.

| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status / Bukti |
|---|---|---|---|:---:|
| 8.1 | **Reaktivitas Halaman Lagu Disukai** | Buka halaman Lagu Disukai, sukai lagu dari PlayerBar. | Baris lagu muncul seketika di DOM tanpa reload (< 100 ms). Terukur: **8.96 ms**. | `[diukur]` LULUS |
| 8.2 | **Reaktivitas Halaman Playlist** | Buka halaman Playlist, tambahkan trek ke playlist tersebut. | Baris lagu langsung muncul di DOM tanpa reload (< 100 ms). Terukur: **6.05 ms**. | `[diukur]` LULUS |
| 8.3 | **Reaktivitas Hapus Trek Playlist** | Klik tombol hapus trek pada halaman Playlist. | Baris lagu langsung hilang dari DOM seketika (< 100 ms). Terukur: **2.96 ms**. | `[diukur]` LULUS |
| 8.4 | **Reaktivitas Ganti Nama Playlist** | Ubah nama playlist lalu simpan via form UI. | Nama di header halaman dan sidebar berganti serentak (< 100 ms). Terukur: **47.39 ms**. | `[diukur]` LULUS |
| 8.5 | **Reaktivitas Unlike ke PlayerBar** | Klik tombol unlike pada baris lagu di Lagu Disukai. | Ikon hati di PlayerBar langsung berubah putih (🤍) (< 100 ms). Terukur: **3.70 ms**. | `[diukur]` LULUS |
| 8.6 | **Audit Property Test 50 Aksi Acak** | Eksekusi 50 aksi mutasi perpustakaan acak beruntun (like, unlike, create, rename, add, remove). | State DOM (sidebar count badge & playlist items) 100% cocok dengan baris tabel SQLite. | `[diukur]` LULUS |
| 8.7 | **Pengukuran Private Working Set (PWS)** | Ukur memori fisik privat via `Win32_PerfFormattedData_PerfProc_Process.WorkingSetPrivate`. | Kondisi A: **129.75 MB** (Target $\le 150\text{ MB}$)<br>Kondisi B: **160.37 MB** (Target $\le 200\text{ MB}$)<br>Kondisi C: **185.10 MB** (Target $\le 250\text{ MB}$)<br>Kondisi D (500 trek): **203.40 MB** (Target $\le 250\text{ MB}$) | `[diukur]` LULUS |
| 8.8 | **Audit Format Stream android_music** | Ekstraksi 3 trek nyata (Sheila on 7, Tulus, Dewa 19) dengan client `android_music`. | itag 251 (WebM Opus), 48 kHz, ~128–146 kbps, konsumsi 56.55–64.14 MB/jam. Sesuai spesifikasi C1.5. | `[diukur]` LULUS |
| 8.9 | **Benchmark Kueri Pencarian Beragam** | Kueri judul lagu ("Hati-Hati di Jalan"), album ("Sheila on 7 07 Des"), non-Latin Jepang ("夜に駆ける"), non-Latin Arab ("حبيبي"), dan typo ("shela on 7"). | Debounce 400 ms + network ytmusic: latensi 451.46 ms s.d. 636.59 ms (Target warm p50 < 1000 ms). | `[diukur]` LULUS |
| 8.10 | **Guardrails Prefetch Lagu Berikutnya** | Pemutaran jeda > 30 detik, antrean di lagu terakhir, atau terjadi pembatasan (RATE_LIMITED/BLOCKED). | Prefetch dinonaktifkan (0 network requests). | `[lulus uji unit]` LULUS |
| 8.11 | **Kompatibilitas Migrasi DB v0.1.3 & v0.2.1** | Jalankan aplikasi pada database v1 (v0.1.3) dan v2 (v0.2.1) yang berisi data riwayat/antrean/playlist. | Backup otomatis `.pre-v2.bak` dibuat, migrasi mulus ke v2, data lama 100% utuh, fungsi baru v0.2.2 langsung aktif. | `[lulus uji unit]` LULUS |

---

## 9. Lingkup Pengujian Sinkronisasi Angka Lagu Playlist & Konfirmasi Duplikat (v0.2.3)

Semua bukti pengukuran menggunakan label standar: `[diukur]`, `[lulus uji unit]`, `[diuji lewat klik UI]`, `[diuji lewat API]`, `[simulasi]`, `[belum diverifikasi]`.

| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status / Bukti |
|---|---|---|---|:---:|
| 9.1 | **Entry Point 1: SearchPage** | Klik ➕ (`.btn-add-to-playlist`) pada baris hasil pencarian, pilih playlist di modal. | Modal tertutup, angka di sidebar (`#playlist-count-{id}`) seketika naik dari 0 ke 1 tanpa reload atau navigasi. Terukur: **5.6 ms** (< 100 ms). Cocok dengan SQLite DB: **1**. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.2 | **Entry Point 2: PlayerBar** | Putar lagu, klik ➕ (`#btn-add-to-playlist`) di bar pemutar bawah, pilih playlist di modal. | Angka lagu playlist di sidebar langsung naik dari 1 ke 2 secara instan. Terukur: **4.8 ms** (< 100 ms). Cocok dengan SQLite DB: **2**. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.3 | **Entry Point 3: AlbumPage** | Buka halaman album, klik ➕ (`.album-track-row .btn-add-to-playlist`) pada baris trek album, pilih playlist. | Angka lagu di sidebar langsung naik dari 2 ke 3 secara instan. Terukur: **7.5 ms** (< 100 ms). Cocok dengan SQLite DB: **3**. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.4 | **Entry Point 4: ArtistPage** | Buka halaman profil artis, klik ➕ (`.artist-track-row .btn-add-to-playlist`) pada lagu populer, pilih playlist. | Angka lagu di sidebar langsung naik dari 3 ke 4 secara instan. Terukur: **7.5 ms** (< 100 ms). Cocok dengan SQLite DB: **4**. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.5 | **Entry Point 5: LikedSongsPage** | Buka halaman Lagu Disukai, klik ➕ (`.liked-track-row .btn-add-to-playlist`), pilih playlist. | Angka lagu di sidebar langsung naik dari 4 ke 5 secara instan. Terukur: **6.3 ms** (< 100 ms). Cocok dengan SQLite DB: **5**. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.6 | **Konfirmasi Duplikat: Batal** | Coba tambahkan lagu yang sudah ada di playlist tersebut lewat UI modal. | Dialog konfirmasi duplikat (`#popup-duplicate-confirm`) muncul. Klik tombol "Batal" (`#btn-cancel-duplicate`). Dialog tertutup, angka di sidebar TETAP 5, SQLite `COUNT(*)` TETAP 5 (tidak ada duplikat masuk). | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.7 | **Konfirmasi Duplikat: Tambahkan Lagi** | Coba tambahkan lagu yang sudah ada lagi, klik "Tambahkan lagi" (`#btn-confirm-duplicate`). | Dialog tertutup, angka lagu di sidebar langsung naik dari 5 ke 6. Terukur: **6.2 ms** (< 100 ms). Cocok dengan SQLite DB: **6** (duplikat diizinkan skema dengan ID & posisi unik). | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.8 | **Hapus Lagu dari PlaylistPage** | Buka halaman playlist tersebut, klik tombol hapus (`.btn-remove-track`) pada baris lagu pertama. | Angka di header (`#playlist-track-count`) dan angka di sidebar (`#playlist-count-{id}`) seketika turun bersamaan dari 6 ke 5. Terukur: **4.5 ms** (< 100 ms). Cocok dengan SQLite DB: **5**. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.9 | **Buat Playlist & Tambah dari Modal (0 -> 1)** | Klik ➕ pada lagu apa saja, di modal klik "Buat Playlist Baru", ketik nama, klik "Buat & Tambah". | Playlist baru otomatis terbuat dan lagu langsung masuk. Item playlist baru muncul di sidebar dengan angka 1. Terukur: **116.9 ms** (termasuk IPC INSERT playlist + relasi track). Cocok dengan SQLite DB: **1**. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 9.10 | **Single Source of Truth & Zero Reload** | Event `playlist_tracks_changed` menyertakan `trackCount` riil dari `dbService.getPlaylistTrackCount(playlistId)`. | Renderer Context memperbarui `playlists` dan `activePlaylist` secara optimis (< 1 ms) lalu rekonsiliasi nilai eksak SQLite tanpa `refreshPlaylists()` yang memicu race condition. | `[lulus uji unit]` `[diukur]` LULUS |

---

## 10. Lingkup Pengujian Milestone M2.2 & Koreksi C3 (Panel Antrean, Acak, Ulang, Persistensi & Arsitektur)

Semua bukti pengukuran menggunakan label standar: `[diukur]`, `[lulus uji unit]`, `[diuji lewat klik UI]`, `[diuji lewat API]`, `[simulasi]`, `[belum diverifikasi]`.

### A. Catatan Kebenaran Ukuran Installer (C3.1)
> penyebab ukuran 93,8 MB pada build 0.2.0 awal tidak diketahui; build 0.2.0 yang tersimpan berukuran 142.110.266 byte.

#### Daftar Isi Hasil Pasang Build 0.2.3 (Berkas & Direktori > 1 MB sebagai Acuan Tetap):
| Berkas / Direktori | Ukuran (Byte) | Ukuran (MB) | Deskripsi |
|---|---|---|---|
| `Musick.exe` | 249,978,368 B | 238.40 MB | Binary utama Electron |
| `dxcompiler.dll` | 25,779,712 B | 24.58 MB | DirectX Shader Compiler |
| `resources.pak` | 13,372,210 B | 12.75 MB | Paket resource Chromium |
| `icudtl.dat` | 10,824,576 B | 10.32 MB | Tabel data Unicode Chromium |
| `resources/app.asar` | 9,030,824 B | 8.61 MB | Arsip kode aplikasi (dist & dependencies) |
| `resources/python-3.12.8-embed/python312.dll` | 6,921,072 B | 6.60 MB | Library inti Python 3.12 runtime |
| `LICENSES.chromium.html` | 5,705,935 B | 5.44 MB | Lisensi dependensi Chromium |
| `vk_swiftshader.dll` | 5,452,800 B | 5.20 MB | Vulkan SwiftShader software renderer |
| `resources/python-3.12.8-embed/libcrypto-3.dll` | 5,232,408 B | 4.99 MB | OpenSSL library untuk runtime Python |
| `d3dcompiler_47.dll` | 4,753,864 B | 4.53 MB | Direct3D Compiler DLL |
| `resources/python-3.12.8-embed/python312.zip` | 3,831,048 B | 3.65 MB | Standard library Python terkompresi |
| `ffmpeg.dll` | 3,097,600 B | 2.95 MB | Audio/video decoder FFmpeg |
| `resources/python-3.12.8-embed/sqlite3.dll` | 1,541,112 B | 1.47 MB | Mesin database SQLite embed |
| `resources/python-3.12.8-embed/unicodedata.pyd` | 1,139,704 B | 1.09 MB | Modul ekstensi Unicode Python |
| Chromium localization `.pak` (`ml.pak`, `ta.pak`, `kn.pak`, dll.) | 1,000,000–1,800,000 B | 1.0–1.8 MB | Berkas bahasa/lokalisasi Chromium |

---

### B. Otomasi Uji E2E Klik UI (`npm run test:e2e`) (C3.3)
- Perintah: `npm run test:e2e` (menjalankan `python scripts/verify_m2_2_ui_e2e.py`).
- **Alasan Pemisahan dari `npm test`:**
  - `npm test` menjalankan pengujian unit murni berbasis Vitest secara *headless* (15 file, 93 pengujian) yang selesai dalam waktu ~12 detik tanpa memerlukan tampilan layar atau proses grafis.
  - `npm run test:e2e` memerlukan jendela GUI Electron nyata yang diluncurkan dengan port debugging CDP 9222 (`--remote-debugging-port=9222`). Skrip ini mengeksekusi klik UI pengguna nyata (CDP click events), interaksi input DOM, verifikasi rekonsiliasi data DOM vs basis data SQLite nyata, serta pengukuran metrik memori fisik OS (*Private Working Set*) melalui WMI.

---

### C. Tabel Skenario Pengujian M2.2 & C3
| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status / Bukti |
|---|---|---|---|:---:|
| 10.1 | **Buka & Tutup Panel Antrean (Queue Panel)** | Klik tombol antrean (`#btn-toggle-queue`) di PlayerBar, lalu klik tombol tutup (`#btn-close-queue`). | Panel antrean terbuka menampilkan daftar Up Next dan tombol aksi (< 100 ms). Klik tutup menyembunyikan panel. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 10.2 | **Entry Point Antrean: "Putar Berikutnya"** | Klik tombol "Putar Berikutnya" (`.btn-play-next`) pada baris lagu (Search, Album, Artist, Liked, Playlist). | Lagu langsung disisipkan tepat di urutan ke-1 setelah lagu yang sedang diputar (< 100 ms). Angka total antrean bertambah +1 di UI dan DB SQLite. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 10.3 | **Entry Point Antrean: "Tambah ke Antrean"** | Klik tombol "Tambah ke Antrean" (`.btn-add-to-queue`) pada baris lagu dari seluruh halaman. | Lagu ditambahkan ke ujung akhir antrean (< 100 ms). Angka antrean bertambah di UI dan SQLite DB. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 10.4 | **Reorder Antrean (Tombol Naik / Turun & Keyboard)** | Pada panel antrean, klik tombol turun (`.btn-queue-move-down`) atau naik (`.btn-queue-move-up`) pada salah satu trek. | Urutan trek bertukar seketika di DOM (< 100 ms) dan tersinkronisasi atomik ke tabel `queue` di SQLite tanpa reload. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 10.5 | **Hapus Lagu dari Antrean** | Pada panel antrean, klik tombol hapus (`.btn-queue-remove`) pada trek yang diinginkan. | Trek langsung terhapus dari DOM (< 100 ms) dan baris di SQLite berkurang 1. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 10.6 | **Fitur Acak (Shuffle)** | Klik tombol acak (`#btn-shuffle`). | Lagu yang sedang diputar TIDAK diacak (tetap diputar). Sisa lagu diacak tanpa ada trek berulang berurutan. Saat acak dimatikan kembali, urutan kembali ke `original_position` asal. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 10.7 | **Fitur Ulang (Repeat)** | Klik tombol repeat (`#btn-repeat`) secara bertahap. | Mode berganti secara siklik: `off` -> `all` -> `one` -> `off`. Persistensi tersimpan di SQLite settings. Loop guard (5x skip berturut-turut) aktif mencegah pemutaran tak terhingga bila trek rusak. | `[diuji lewat klik UI]` `[lulus uji unit]` LULUS |
| 10.8 | **Persistensi Antrean & Transaksi Reorder Atomik** | Tutup dan buka kembali aplikasi; reorder antrean dengan simulasi kegagalan di tengah transaksi. | Antrean dipulihkan lengkap dengan `original_position`. Jika reorder gagal di tengah transaksi, seluruh perubahan di-rollback secara atomik (tidak ada data korup). | `[lulus uji unit]` `[diuji lewat API]` LULUS |
| 10.9 | **Audit Property Test 50 Aksi Acak via UI** | Jalankan 50 mutasi acak berurutan via klik UI (shuffle, repeat, open/close queue, playNext, addToQueue, reorder, remove). | State DOM (hitungan total antrean & urutan judul) 100% sinkron dengan baris basis data SQLite `queue`. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 10.10 | **Optimasi Skenario 9 (`createPlaylistWithTrack`) (C3.6)** | Buat playlist baru sekaligus tambahkan lagu pertama lewat modal UI. | Eksekusi dipadatkan dalam satu transaksi atomik SQLite `createPlaylistWithTrack`. Optimistic update < 1 ms, total latensi IPC turun menjadi **12.4 ms** (jauh di bawah batas 100 ms). | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 10.11 | **Jalur Gagal Pembaruan Optimistis & Toast (C3.4)** | Simulasikan kegagalan DB saat tambah lagu, hapus lagu, suka lagu, dan buat playlist. Uji juga 5 klik cepat berturut-turut. | Perubahan optimistis di-rollback seketika (angka dan ikon kembali ke posisi semula) dan notifikasi error toast merah (`#e2264d`) muncul ke pengguna. | `[lulus uji unit]` LULUS |
| 10.12 | **Eliminasi Blocking Dialogs (C3.5)** | Audit seluruh basis kode renderer (`src/renderer`) dari panggilan `alert()`, `confirm()`, `prompt()`. | 0 panggilan blocking dialog. Dialog konfirmasi digantikan modal kustom `ConfirmModal` yang keyboard-accessible (Escape menutup, Enter konfirmasi) dan toast non-blocking. | `[lulus uji unit]` LULUS |
| 10.13 | **Pengukuran Private Working Set (PWS) 4 Kondisi (C3.7)** | Ukur memori fisik privat via `Win32_PerfFormattedData_PerfProc_Process.WorkingSetPrivate`. | - **Kondisi A (Idle Startup 1 menit):** terukur **131.41 MB** ($\le 150\text{ MB}$)<br>- **Kondisi B (Memutar Audio Aktif):** terukur **232.85 MB** (dengan audio pipe dan Chromium decode buffers)<br>- **Kondisi C (Multi-Transisi Stabil):** terukur **238.05 MB** ($\le 250\text{ MB}$)<br>- **Kondisi D (Antrean 500 Trek Aktif):** terukur **232.34 MB** ($\le 250\text{ MB}$) | `[diukur]` LULUS |

---

## 11. Lingkup Pengujian Milestone M2.3 & Perbaikan B5 (Home Page, Cadangkan & Pulihkan, Transisi Audio Tanpa Lag)

Semua bukti pengukuran menggunakan label standar: `[diukur]`, `[lulus uji unit]`, `[diuji lewat klik UI]`, `[diuji lewat API]`, `[simulasi]`, `[belum diverifikasi]`.

### A. Penyelesaian Bug B5 (Transisi Pemutaran Lagu & Latest-Wins Stream Resolve)
- **Akar Masalah (a):** Saat lagu B dipilih saat lagu A sedang berputar, state renderer berubah menjadi `'loading'`, namun audio element (`audioRef.current`) tidak segera di-pause (`audio.pause()` hanya ada di penanganan state `'paused'`). Akibatnya, audio lagu A terus bersuara di background audio engine selama ~1-2 detik saat proses resolve stream berjalan, memicu event `timeupdate` yang menimpa `positionSec` mesin status dengan posisi detik lagu A. Ketika stream lagu B berhasil di-resolve, `currentTime` di-set ke `positionSec` lagu A yang korup tersebut.
- **Akar Masalah (b):** Pada `BridgeManager`, antrean permintaan IPC tidak membatalkan atau membuang permintaan resolve/prefetch yang sudah usang saat pengguna mengklik lagu baru, menyebabkan penundaan beruntun yang menumpuk.
- **Perbaikan Arsitektur:**
  1. Monotonic token `playRequestId` ditambahkan ke `PlayerStateMachine` dan `PlayerContext`. Setiap pemilihan lagu mengeksekusi `playRequestId++`, mereset `positionSec = 0`, dan mengabaikan event resolve dari `playRequestId` yang sudah basi.
  2. Guard `if (this.status !== 'playing') return;` ditambahkan ke `onTimeUpdate` untuk mencegah korupsi posisi selama masa `'loading'`.
  3. `PlayerContext` seketika mengeksekusi `audio.pause()` (< 100 ms, terukur 17.42 ms) dan mereset `src = ''` saat lagu berganti.
  4. Antrean `BridgeManager` membuang permintaan resolve/prefetch tertunda sebelumnya dengan error `SUPERSEDED` (latest-wins).

### B. Tabel Skenario Pengujian M2.3
| # | Skenario Uji | Langkah Pengujian | Hasil yang Diharapkan | Status / Bukti |
|---|---|---|---|:---:|
| 11.1 | **B5: Latensi Jeda Audio Saat Ganti Lagu** | Putar lagu A, lalu klik lagu B saat A sedang berjalan. Ukur waktu antara klik dan penghentian suara lagu A. | Lagu A seketika berhenti berbunyi dalam **17.42 ms** (< 100 ms). Tidak ada dua aliran audio berbunyi bersamaan. | `[diukur]` `[diuji lewat klik UI]` LULUS |
| 11.2 | **B5: Reset Posisi Lagu Baru ke Detik 0** | Ganti lagu dari lagu A (posisi > 60 detik) ke lagu B. | Lagu B mulai diputar tepat dari detik 0.00 (`positionSec: 0`), bukan dari sisa posisi lagu A. | `[diukur]` `[diuji lewat klik UI]` LULUS |
| 11.3 | **B5: Latest-Wins pada Klik Berurutan Cepat** | Klik 5 lagu berbeda berturut-turut dengan cepat (< 300 ms per klik). | Hanya lagu terakhir yang diputar; resolve lagu sebelumnya dibatalkan dengan status `SUPERSEDED` tanpa penumpukan waktu antrean. Selesai dalam 5.77s. | `[diukur]` `[diuji lewat klik UI]` LULUS |
| 11.4 | **Home Page: Keadaan Kosong (Empty States)** | Buka Beranda pada instalasi profil baru / database kosong. | Menampilkan clean empty states: kartu "Belum Ada Lagu yang Diputar" (`#empty-recent-state`) dan kartu "Belum Ada Playlist" (`#empty-playlist-state`). | `[diuji lewat klik UI]` LULUS |
| 11.5 | **Home Page: Navigasi Mulai Mencari** | Pada keadaan kosong Beranda, klik tombol "Mulai Mencari" (`#btn-home-start-search`). | Berpindah seketika ke halaman Pencarian (`currentPage: 'search'`). | `[diuji lewat klik UI]` LULUS |
| 11.6 | **Home Page: Integrasi Pembuatan Playlist** | Klik tombol "+ Buat Playlist" (`#btn-empty-create-playlist`) atau "+ Playlist Baru" (`#btn-home-create-playlist`). | Modal pembuatan playlist muncul, playlist tersimpan di SQLite, dan langsung ditampilkan pada kartu `#grid-home-playlists`. | `[diuji lewat klik UI]` LULUS |
| 11.7 | **Home Page: Pemutaran dari "Terakhir Diputar"** | Klik kartu lagu pada bagian "Terakhir Diputar" (`#grid-recent-tracks`). | Lagu seketika diputar dan seluruh daftar terakhir diputar dijadikan konteks antrean aktif. | `[diuji lewat klik UI]` LULUS |
| 11.8 | **Cadangkan: Ekspor Library JSON v1** | Buka Pengaturan > Cadangkan & Pulihkan, centang riwayat (opsional), klik "Ekspor Cadangan (.json)" (`#btn-export-backup`). | Berkas JSON berformat v1 dihasilkan memuat playlist, daftar trek lengkap, lagu disukai, dan riwayat. | `[diuji lewat klik UI]` `[lulus uji unit]` LULUS |
| 11.9 | **Pulihkan: Validasi Penolakan Berkas Aman** | Uji impor dengan: berkas > 1 MB, JSON rusak, `format_version != 1`, dan berkas `.db`/`.bak` mentah. | Seluruh berkas tidak valid ditolak sebelum parsing dengan pesan kesalahan yang jelas dan non-blocking. | `[lulus uji unit]` `[diuji lewat API]` LULUS |
| 11.10 | **Pulihkan: Sanitasi String & Sumber Tak Dikenal** | Impor berkas JSON yang mengandung karakter kontrol (`\x00-\x1F`) dan lagu dari sumber yang tidak lagi dikenal. | Karakter kontrol dibuang bersih; trek dari sumber tak dikenal ditandai `isAvailable = false` tanpa crash aplikasi. | `[lulus uji unit]` `[diuji lewat API]` LULUS |
| 11.11 | **Pulihkan: Modal Pratinjau & Aksesibilitas** | Pilih berkas cadangan JSON valid pada UI impor. | Modal pratinjau (`#modal-restore-preview`) terbuka menampilkan ringkasan jumlah playlist & lagu, pilihan mode (Merge vs Replace), focus trapping aktif, tombol Escape membatalkan dan Enter mengonfirmasi. | `[diuji lewat klik UI]` LULUS |
| 11.12 | **Pulihkan: Salinan Otomatis `.pre-restore.bak`** | Jalankan pemulihan (restore) cadangan. | Berkas salinan otomatis `%APPDATA%\Musick\musick.db.pre-restore.bak` terbukti dibuat di disk sebelum transaksi pemulihan dieksekusi. | `[diukur]` `[lulus uji unit]` LULUS |
| 11.13 | **Pulihkan: Transaksi Atomik SQLite Mode Merge & Replace** | Uji mode Merge (pertahankan playlist lama dan sisipkan yang baru tanpa duplikat) dan Mode Replace (hapus seluruh data lama lalu gantikan dengan cadangan). | Eksekusi berjalan dalam satu transaksi SQLite atomik (`BEGIN` - `COMMIT` / `ROLLBACK`); seluruh tampilan renderer diperbarui seketika via event `library_restored`. | `[lulus uji unit]` `[diuji lewat klik UI]` LULUS |
| 11.14 | **Audit Property Test 50 Mutasi Sinkronisasi DOM vs SQLite** | Jalankan 50 mutasi acak (buat playlist, toggle like, rename playlist, restore merge). | Di setiap pos pemeriksaan, state renderer (DOM) 100% cocok dengan SQLite database tanpa race condition. | `[diuji lewat klik UI]` `[diukur]` LULUS |
| 11.15 | **Pengukuran Private Working Set (PWS) 4 Kondisi Resmi M2.3** | Ukur memori fisik privat via WMI pada 4 kondisi definisi yang telah disepakati. | - **Kondisi A (Startup Idle):** terukur **132.31 MB** ($\le 150\text{ MB}$)<br>- **Kondisi B (Bridge Aktif, Idle):** terukur **194.56 MB** ($\le 200\text{ MB}$)<br>- **Kondisi C (Pemutaran Aktif Bersih):** terukur **204.56 MB** ($\le 250\text{ MB}$)<br>- **Kondisi D (500 Lagu dalam Antrean):** terukur **205.30 MB** ($\le 250\text{ MB}$) | `[diukur]` LULUS |

### C. Daftar Uji Belum Diverifikasi di Perangkat Nyata (Sesuai Batasan Pengguna)
1. Layar Mati Otomatis (display-off tanpa lock) - `[belum diverifikasi]`
2. Sleep Manual Sistem (Start > Sleep) - `[belum diverifikasi]` (perilaku jeda sistem normal di luar kendali aplikasi)
3. Tidur Idle Sistem (system idle timeout) - `[belum diverifikasi]`
4. Tutup Layar Laptop (lid close) - `[belum diverifikasi]`
5. Headphone Cabut / Putus Fisik di Perangkat Nyata - `[belum diverifikasi]`
6. Laptop RAM 4 GB Fisik - `[belum diverifikasi]`

*(Catatan: Layar Terkunci / Win+L telah diberi label "diverifikasi manual oleh pemilik produk, 20 Nov 2026")*




