# DESIGN.md: Musick Desktop UI Direction

## 1. Identity & Design Read
- **Product:** Musick, pemutar musik desktop Windows ringan (tanpa iklan, tanpa akun, lokal-first, nyaman di RAM 4 GB).
- **Design Read:** Pemutar musik desktop berkarakter studio pribadi untuk pendengar harian, diturunkan langsung dari logo headphone limau-neon dan gelombang detak jantung merah muda milik Musick, dengan mode Gelap (arang hangat) dan Terang (kertas hangat).
- **Dial:** `ENERGY 2 / RHYTHM 2 / MOTION 1`
  - **ENERGY 2 (Balanced):** Fokus jelas pada musik yang sedang diputar dan aksi inti; hidup tanpa kilau/neon berlebihan di setiap sudut.
  - **RHYTHM 2 (Balanced):** Kontras terukur antara rel navigasi padat di kiri, tajuk halaman editorial di atas, daftar trek yang mudah dipindai, dan bilah pemutar bawah yang kokoh.
  - **MOTION 1 (Calm):** Hanya transisi hover/fokus/tekan singkat (`120ms-160ms`) dan bukaan panel antrean. Nol animasi loop tak berujung (hemat CPU di laptop RAM 4 GB).
- **Identity Motif:** Garis tipis aksen limau (`#C8FF00` / `#3D5500`) sebagai penanda halaman aktif dan bilah progres putar, dipadukan dengan angka durasi tabular (`tabular-nums`) dan ikon geometris goresan seragam `1.75px` yang selaras dengan lengkung logo headphone.

## 2. Color Palette (WCAG AA Verified via `contrast-check.py`, R-25 & R-29)
Maksimal 2 warna inti netral + 1 aksen utama (limau) + warna semantik khusus status (merah muda khusus Suka/Hati, merah khusus Galat).

### Mode Gelap (`data-theme="dark"`, bawaan)
| Token | Hex | Peran | Rasio Kontras Terukur |
|---|---|---|---|
| `--bg-canvas` | `#111110` | Latar utama arang hangat | Basis |
| `--bg-surface` | `#1A1A18` | Sidebar, bar pemutar, kartu | Basis permukaan |
| `--bg-elevated` | `#242421` | Hover baris, input, panel modal | Permukaan naik |
| `--border-subtle` | `#2E2E2A` | Pembatas tipis struktural | Non-teks |
| `--border-strong` | `#474741` | Garis fokus / batas kontrol | $\ge 3.0:1$ |
| `--text-primary` | `#F5F5F0` | Judul & teks utama | **17.28:1** di `#111110` (PASS AA) |
| `--text-secondary` | `#B5B5AC` | Nama artis & subjudul | **9.15:1** di `#111110` (PASS AA) |
| `--text-muted` | `#94948B` | Durasi & metadata pendukung | **5.70:1** di `#1A1A18` (PASS AA) |
| `--accent` | `#C8FF00` | CTA Putar, indikator aktif, fokus | **14.74:1** di `#1A1A18` (PASS AA) |
| `--accent-ink` | `#111110` | Teks/ikon di atas `--accent` | **15.98:1** di `#C8FF00` (PASS AA) |
| `--liked` | `#FF5C9E` | Khusus status lagu disukai (hati) | **6.04:1** di `#1A1A18` (PASS AA) |
| `--danger` | `#FF6B7D` | Khusus pesan galat & hapus | **6.35:1** di `#1A1A18` (PASS AA) |
| `--slider-track` | `#6E6E65` | Jalur slider progres & volume | **3.39:1** di `#1A1A18` (PASS WCAG 1.4.11 >= 3:1) |

### Mode Terang (`data-theme="light"`)
| Token | Hex | Peran | Rasio Kontras Terukur |
|---|---|---|---|
| `--bg-canvas` | `#F6F5F0` | Latar utama kertas hangat | Basis |
| `--bg-surface` | `#FFFFFF` | Sidebar, bar pemutar, kartu | Basis permukaan |
| `--bg-elevated` | `#ECEAE2` | Hover baris, input, panel modal | Permukaan naik |
| `--border-subtle` | `#DDDAD0` | Pembatas tipis struktural | Non-teks |
| `--border-strong` | `#B5B1A4` | Batas kontrol | Non-teks |
| `--text-primary` | `#161614` | Judul & teks utama | **16.60:1** di `#F6F5F0` (PASS AA) |
| `--text-secondary` | `#4D4D46` | Nama artis & subjudul | **7.80:1** di `#F6F5F0` (PASS AA) |
| `--text-muted` | `#5E5E56` | Durasi & metadata pendukung | **6.54:1** di `#FFFFFF` (PASS AA) |
| `--accent` | `#C8FF00` | Isi tombol utama Putar | Dengan `--accent-ink` `#111110` (**15.98:1**, PASS AA) |
| `--accent-text` | `#3D5500` | Teks/ikon aksen di permukaan terang | **8.41:1** di `#FFFFFF`, **7.70:1** di `#F6F5F0` (PASS AA) |
| `--liked` | `#C2185B` | Khusus status lagu disukai (hati) | **5.87:1** di `#FFFFFF` (PASS AA) |
| `--danger` | `#B81D38` | Khusus pesan galat & hapus | **6.42:1** di `#FFFFFF` (PASS AA) |
| `--slider-track` | `#8C887C` | Jalur slider progres & volume | **3.54:1** di `#FFFFFF` (PASS WCAG 1.4.11 >= 3:1) |

## 3. Typography & Radius (R-06, R-11)
- **Font:** `"Plus Jakarta Sans"` (Variable `.woff2` 27 KB, lisensi terbuka SIL OFL 1.1, dibundel lokal di dalam aplikasi — 0 permintaan jaringan saat runtime, sesuai CSP `font-src 'self'`), dengan fallback `"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`. Proporsi geometris-humanis yang hangat dan luwes menghilangkan kesan kaku font utilitas Windows.
- **Angka waktu/indeks:** `font-variant-numeric: tabular-nums` agar kolom durasi dan nomor urut sejajar rapi tanpa huruf monospace dekoratif.
- **Skala Radius (terukur, bukan pil di semua elemen):**
  - `6px`: baris trek, sampul kecil, item daftar.
  - `10px`: kartu album/artis, input pencarian, kotak status.
  - `14px`: dialog modal dan sampul hero.
  - `999px`: khusus tombol Putar utama bundar dan tab filter.

## 4. One-Line Reasons (R-31)
- **Warna:** Menurunkan limau (`#C8FF00`) dan merah muda dari logo resmi Musick di atas arang hangat/kertas hangat agar aplikasi punya karakter sendiri dan tidak meniru hijau Spotify.
- **Tata letak:** Rel kiri untuk pustaka, kanvas utama tunggal untuk fokus mendengarkan, dan bilah pemutar bawah yang selalu siap dijangkau; responsif sampai jendela `800px` dan skala `125%-150%`.
- **Ikon:** SVG inline geometris seragam menggantikan emoji agar konsisten di semua versi Windows dan bebas kesan dekorasi AI generik.
- **Gerak:** Dibatasi ke transisi interaktif singkat (`<= 160ms`) agar responsif saat diklik tanpa memakan CPU pada laptop RAM 4 GB.
- **Aksesibilitas:** Setiap elemen interaktif memakai `:focus-visible` kontras tinggi (`--focus-ring`), modal dapat ditutup dengan `Escape`, dan setiap daftar memiliki status kosong, memuat, serta galat yang jelas.
