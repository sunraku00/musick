# Daftar Periksa Rilis Musick (Pre-Release Checklist)

Setiap rilis baru Musick wajib lulus seluruh pemeriksaan berikut sebelum installer dibagikan:

## 1. Kualitas Kode & Uji Otomatis
- [ ] `npm run typecheck` — 0 galat TypeScript (`tsconfig.app.json` dan `tsconfig.node.json`).
- [ ] `npm run lint` — 0 galat lint (`oxlint`).
- [ ] `npm test` — seluruh uji unit, uji kontrak, dan `tests/security_profile_guard.test.ts` lulus (termasuk audit statis isolasi `MUSICK_USER_DATA` dan larangan mematikan proses berdasarkan nama).
- [ ] `npm run build` — build renderer, preload, dan main process selesai bersih dari working tree bersih.

## 2. Build & Pemasangan Bersih
- [ ] Nomor versi pada `package.json` dinaikkan (tidak pernah memakai ulang nomor versi rilis sebelumnya).
- [ ] `npm run package` — installer NSIS dibuat dari commit bersih dan dicatat ukuran byte + SHA-256 (64 karakter).
- [ ] Pasang bersih installer ke folder uji terisolasi (mis. `D:\test-install-musick`).

## 3. Uji Integrasi & Regresi pada Biner Final (Profil Terisolasi `MUSICK_USER_DATA`)
- [ ] `npm run test:integration` — menjalankan `scripts/test_prefetch_trigger_integration.py` untuk memverifikasi pemicu prefetch di `PlayerContext` (0 RPC sebelum ambang 50%/<=60 dtk, tepat 1 RPC sesudah ambang, dan melewati prefetch pada kasus `repeatMode='all'` + `isShuffled=true` di lagu terakhir).
- [ ] Regresi B5 (jeda seketika, tidak ada dua audio serentak, latest-wins).
- [ ] Uji S1–S7 dan anggaran memori A (<=150 MB), B (<=200 MB), C (<=250 MB), D (<=250 MB).
- [ ] Semua uji dijalankan pada `MUSICK_USER_DATA` terisolasi di `%TEMP%` dan mematikan proses hanya lewat PID.

## 4. Pengamanan & Tagging
- [ ] `git status -s` kosong (working tree bersih).
- [ ] Commit penuh dan tag versi (`vX.Y.Z`) tercatat dan cocok dengan biner installer yang diuji.
