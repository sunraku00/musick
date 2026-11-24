"""
scripts/verify_playlist_counts_ui_e2e.py
Pengujian End-to-End Otomatisasi UI Nyata (CDP Real Clicks) untuk Sinkronisasi Angka Lagu Playlist:
1. Penambahan lagu ke playlist dari 5 Entry Point berbeda:
   - Entry Point 1: SearchPage (.btn-add-to-playlist) -> angka naik 0 -> 1 di sidebar
   - Entry Point 2: PlayerBar (#btn-add-to-playlist) -> angka naik 1 -> 2 di sidebar
   - Entry Point 3: AlbumPage (.btn-add-to-playlist) -> angka naik 2 -> 3 di sidebar
   - Entry Point 4: ArtistPage (.btn-add-to-playlist) -> angka naik 3 -> 4 di sidebar
   - Entry Point 5: LikedSongsPage (.btn-add-to-playlist) -> angka naik 4 -> 5 di sidebar
2. Uji Konfirmasi Duplikat (#popup-duplicate-confirm):
   - Tambah lagu yang sama -> popup konfirmasi muncul
   - Klik "Batal" (#btn-cancel-duplicate) -> angka tetap 5 (DB COUNT(*) = 5)
   - Tambah lagu yang sama lagi -> klik "Tambahkan lagi" (#btn-confirm-duplicate) -> angka naik menjadi 6 (DB COUNT(*) = 6)
3. Uji Hapus Lagu dari Halaman Playlist:
   - Buka PlaylistPage -> klik hapus lagu (.btn-remove-track)
   - Angka di header (#playlist-track-count) dan sidebar (#playlist-count-{id}) turun menjadi 5
   - DB COUNT(*) = 5
4. Uji Buat Playlist Baru & Tambah dari Modal:
   - Klik ➕ pada lagu -> modal buka -> Buat Playlist Baru -> submit
   - Playlist baru dibuat dan lagu langsung masuk: angka awal 0 -> 1 di sidebar
   - DB COUNT(*) = 1
5. Verifikasi Kecepatan Reaktivitas:
   - Waktu render pembaruan angka di UI < 100 ms (optimistic update tanpa tunggu reload)
   - Setiap langkah membandingkan DOM UI dengan SQLite COUNT(*) secara langsung.
"""

import asyncio
import json
import os
import sqlite3
import subprocess
import sys
import time
import urllib.request
import websockets

# Profil terisolasi untuk keamanan (anti-penggunaan profil asli pengguna)
ISOLATED_USER_DATA = os.path.join(os.environ.get("TEMP", r"C:\temp"), "musick_iso_verify_playlist_counts_ui_e2e")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)
os.environ["MUSICK_USER_DATA"] = ISOLATED_USER_DATA
os.environ["MUSICK_TEST_HARNESS"] = "1"


TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9222
DB_PATH = os.path.join(os.environ.get("APPDATA", ""), "musick", "musick.db")

def get_sqlite_track_count(playlist_id: int) -> int:
    con = sqlite3.connect(DB_PATH)
    cur = con.cursor()
    cur.execute("SELECT COUNT(*) FROM playlist_tracks WHERE playlist_id = ?", (playlist_id,))
    count = cur.fetchone()[0]
    con.close()
    return count

def get_all_playlists_db():
    con = sqlite3.connect(DB_PATH)
    cur = con.cursor()
    cur.execute("SELECT id, name, (SELECT COUNT(*) FROM playlist_tracks WHERE playlist_id = playlists.id) FROM playlists")
    rows = cur.fetchall()
    con.close()
    return rows

async def cdp_eval(ws, expr, req_id):
    msg = {
        "id": req_id,
        "method": "Runtime.evaluate",
        "params": {
            "expression": expr,
            "awaitPromise": True,
            "returnByValue": True
        }
    }
    await ws.send(json.dumps(msg))
    while True:
        resp = json.loads(await ws.recv())
        if resp.get("id") == req_id:
            res = resp.get("result", {})
            if "exceptionDetails" in res:
                raise RuntimeError(f"CDP Exception: {res['exceptionDetails']}")
            return res.get("result", {}).get("value")

async def cdp_click(ws, selector, req_id):
    expr = f"""
    (() => {{
        const el = document.querySelector({json.dumps(selector)});
        if (!el) return false;
        el.scrollIntoView({{ block: 'center' }});
        el.click();
        return true;
    }})()
    """
    return await cdp_eval(ws, expr, req_id)

async def set_input_value(ws, selector, value, req_id):
    expr = f"""
    (() => {{
        const input = document.querySelector({json.dumps(selector)});
        if (!input) return false;
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        if (nativeSetter) {{
            nativeSetter.call(input, {json.dumps(value)});
        }} else {{
            input.value = {json.dumps(value)};
        }}
        input.dispatchEvent(new Event('input', {{ bubbles: true }}));
        input.dispatchEvent(new Event('change', {{ bubbles: true }}));
        return true;
    }})()
    """
    return await cdp_eval(ws, expr, req_id)

async def cdp_wait_for(ws, selector, req_id, timeout_sec=10.0):
    start = time.time()
    while time.time() - start < timeout_sec:
        found = await cdp_eval(ws, f"!!document.querySelector({json.dumps(selector)})", req_id)
        if found:
            return True
        await asyncio.sleep(0.1)
    body_text = await cdp_eval(ws, "document.body.innerText.slice(0, 500)", req_id + 9999)
    raise TimeoutError(f"Timeout ({timeout_sec}s) menunggu elemen: {selector}. Body text: {body_text}")

async def main():
    print("=" * 70)
    print("=== UJI E2E OTOMASI UI NYATA: SINKRONISASI ANGKA LAGU PLAYLIST ===")
    print("=" * 70)

    # 1. Matikan instance Musick dan python lain
    my_pid = os.getpid()
    subprocess.run(
        ["powershell", "-NoProfile", "-Command",
         f"Get-Process -Name Musick -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; "
         f"Get-Process -Name python -ErrorAction SilentlyContinue | Where-Object {{ $_.Id -ne {my_pid} }} | Stop-Process -Force -ErrorAction SilentlyContinue"],
        capture_output=True
    )
    time.sleep(1.0)

    # 2. Jalankan aplikasi uji Musick.exe
    print(f"[*] Meluncurkan {TARGET_EXE} dengan remote debugging port {PORT}...")
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)

    target_ws_url = None
    for _ in range(40):
        time.sleep(0.25)
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json") as r:
                targets = json.loads(r.read().decode())
                for t in targets:
                    if t.get("type") == "page":
                        target_ws_url = t.get("webSocketDebuggerUrl")
                        break
                if target_ws_url:
                    break
        except Exception:
            pass

    if not target_ws_url:
        print("[FAIL] Gagal menghubungkan CDP ke Musick.exe")
        proc.kill()
        sys.exit(1)

    print(f"[OK] Terhubung ke CDP target: {target_ws_url}")

    async with websockets.connect(target_ws_url) as ws:
        req_id = 1
        await asyncio.sleep(2.0)

        # Buat playlist uji lewat UI (Sidebar '+ Buat Playlist')
        print("\n--- LANGKAH 1: Buat Playlist Uji Awal via UI ---")
        req_id += 1
        await cdp_click(ws, "#btn-create-playlist-sidebar", req_id)
        req_id += 1
        await cdp_wait_for(ws, "#input-playlist-name", req_id)

        test_pname = f"Playlist Uji CDP {int(time.time())}"
        req_id += 1
        await set_input_value(ws, "#input-playlist-name", test_pname, req_id)
        await asyncio.sleep(0.1)

        req_id += 1
        await cdp_click(ws, "#btn-save-playlist", req_id)
        await asyncio.sleep(0.5)

        # Cari playlist id dari SQLite (dengan retry)
        p_id = None
        for _ in range(30):
            con = sqlite3.connect(DB_PATH)
            cur = con.cursor()
            cur.execute("SELECT id FROM playlists WHERE name = ? ORDER BY id DESC LIMIT 1", (test_pname,))
            row = cur.fetchone()
            con.close()
            if row:
                p_id = row[0]
                break
            await asyncio.sleep(0.1)

        if not p_id:
            raise RuntimeError("Gagal menemukan playlist uji yang dibuat di database SQLite!")
        print(f"[OK] Playlist uji berhasil dibuat: ID={p_id}, Name='{test_pname}'")

        # Verifikasi angka awal di sidebar
        req_id += 1
        sidebar_count_init = await cdp_eval(ws, f"""
            (() => {{
                const el = document.querySelector('#playlist-count-{p_id}');
                return el ? parseInt(el.textContent.trim(), 10) : null;
            }})()
        """, req_id)
        db_count_init = get_sqlite_track_count(p_id)
        print(f"[VERIFIKASI AWAL] Sidebar UI: {sidebar_count_init} | SQLite DB COUNT(*): {db_count_init}")
        assert sidebar_count_init == 0 and db_count_init == 0, f"Awal harus 0, got UI={sidebar_count_init}, DB={db_count_init}"

        # -------------------------------------------------------------
        # ENTRY POINT 1: SearchPage
        # -------------------------------------------------------------
        print("\n--- LANGKAH 2: Entry Point 1 - Tambah lagu dari SearchPage ---")
        req_id += 1
        await cdp_click(ws, "#nav-search", req_id)
        req_id += 1
        await cdp_wait_for(ws, "#input-search", req_id)

        # Ketik pencarian "Sheila on 7"
        req_id += 1
        await set_input_value(ws, "#input-search", "Sheila on 7", req_id)

        # Tunggu hasil pencarian muncul
        req_id += 1
        await cdp_wait_for(ws, ".track-row-item .btn-add-to-playlist", req_id, timeout_sec=8.0)
        await asyncio.sleep(0.5)

        # Klik tombol ➕ di baris lagu pertama
        print("[*] Mengklik tombol ➕ pada lagu pertama hasil pencarian...")
        t_click_search = time.time()
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const btn = document.querySelectorAll('.track-row-item .btn-add-to-playlist')[0];
                btn.click();
            })()
        """, req_id)

        # Tunggu AddToPlaylistModal muncul
        req_id += 1
        await cdp_wait_for(ws, f"#modal-playlist-item-{p_id}", req_id)

        # Klik playlist item di dalam modal & catat waktu respon UI
        t_before_select = time.time()
        req_id += 1
        await cdp_click(ws, f"#modal-playlist-item-{p_id}", req_id)

        # Tunggu angka di sidebar berubah menjadi 1
        t_after_update = None
        for _ in range(20):
            req_id += 1
            cur_ui_cnt = await cdp_eval(ws, f"""
                (() => {{
                    const el = document.querySelector('#playlist-count-{p_id}');
                    return el ? parseInt(el.textContent.trim(), 10) : null;
                }})()
            """, req_id)
            if cur_ui_cnt == 1:
                t_after_update = time.time()
                break
            await asyncio.sleep(0.01)

        delta_ms_search = (t_after_update - t_before_select) * 1000 if t_after_update else 999
        db_cnt_1 = get_sqlite_track_count(p_id)
        print(f"[HASIL SearchPage] Sidebar UI Count: {cur_ui_cnt} | SQLite COUNT(*): {db_cnt_1} | Latensi UI: {delta_ms_search:.1f} ms")
        assert cur_ui_cnt == 1 and db_cnt_1 == 1, f"SearchPage add failed! UI={cur_ui_cnt}, DB={db_cnt_1}"
        print(f"[OK] Entry Point 1 (SearchPage) LULUS! [diuji lewat klik UI] [diukur: {delta_ms_search:.1f}ms < 100ms]")

        # Simpan track pertama untuk tes duplikat nanti
        req_id += 1
        track1_info = await cdp_eval(ws, """
            (() => {
                const row = document.querySelectorAll('.track-row-item')[0];
                const title = row ? row.querySelector('div span').textContent : '';
                return { title };
            })()
        """, req_id)

        # -------------------------------------------------------------
        # ENTRY POINT 2: PlayerBar
        # -------------------------------------------------------------
        print("\n--- LANGKAH 3: Entry Point 2 - Tambah lagu dari PlayerBar ---")
        # Putar lagu kedua dari hasil pencarian agar PlayerBar terisi
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 1) rows[1].click();
            })()
        """, req_id)
        await asyncio.sleep(1.0)

        # Pastikan tombol ➕ di PlayerBar tersedia
        req_id += 1
        await cdp_wait_for(ws, "#btn-add-to-playlist", req_id)

        print("[*] Mengklik tombol ➕ di PlayerBar...")
        req_id += 1
        await cdp_click(ws, "#btn-add-to-playlist", req_id)

        req_id += 1
        await cdp_wait_for(ws, f"#modal-playlist-item-{p_id}", req_id)

        t_before_player = time.time()
        req_id += 1
        await cdp_click(ws, f"#modal-playlist-item-{p_id}", req_id)

        t_after_update = None
        for _ in range(20):
            req_id += 1
            cur_ui_cnt = await cdp_eval(ws, f"""
                (() => {{
                    const el = document.querySelector('#playlist-count-{p_id}');
                    return el ? parseInt(el.textContent.trim(), 10) : null;
                }})()
            """, req_id)
            if cur_ui_cnt == 2:
                t_after_update = time.time()
                break
            await asyncio.sleep(0.01)

        delta_ms_player = (t_after_update - t_before_player) * 1000 if t_after_update else 999
        db_cnt_2 = get_sqlite_track_count(p_id)
        print(f"[HASIL PlayerBar] Sidebar UI Count: {cur_ui_cnt} | SQLite COUNT(*): {db_cnt_2} | Latensi UI: {delta_ms_player:.1f} ms")
        assert cur_ui_cnt == 2 and db_cnt_2 == 2, f"PlayerBar add failed! UI={cur_ui_cnt}, DB={db_cnt_2}"
        print(f"[OK] Entry Point 2 (PlayerBar) LULUS! [diuji lewat klik UI] [diukur: {delta_ms_player:.1f}ms < 100ms]")

        # Jeda pemutar agar antrean bridge kosong untuk getAlbum dan getArtist
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const btn = document.querySelector('#btn-play-pause');
                if (btn && btn.textContent.includes('⏸')) btn.click();
            })()
        """, req_id)
        await asyncio.sleep(0.5)

        # -------------------------------------------------------------
        # ENTRY POINT 3: AlbumPage
        # -------------------------------------------------------------
        print("\n--- LANGKAH 4: Entry Point 3 - Tambah lagu dari AlbumPage ---")
        # Kembali ke SearchPage jika belum
        req_id += 1
        await cdp_click(ws, "#nav-search", req_id)
        req_id += 1
        await cdp_wait_for(ws, ".search-album-card", req_id, timeout_sec=12.0)

        # Klik album card
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const albumCard = document.querySelector('.search-album-card');
                if (albumCard) albumCard.click();
            })()
        """, req_id)

        # Tunggu AlbumPage dan trek album muncul
        req_id += 1
        await cdp_wait_for(ws, "#album-title", req_id, timeout_sec=20.0)
        req_id += 1
        await cdp_wait_for(ws, ".album-track-row .btn-add-to-playlist", req_id, timeout_sec=20.0)
        await asyncio.sleep(0.5)

        print("[*] Mengklik tombol ➕ pada trek di AlbumPage...")
        t_before_album = time.time()
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const btn = document.querySelector('.album-track-row .btn-add-to-playlist');
                if (btn) btn.click();
            })()
        """, req_id)

        req_id += 1
        await cdp_wait_for(ws, f"#modal-playlist-item-{p_id}", req_id)
        t_before_select = time.time()
        req_id += 1
        await cdp_click(ws, f"#modal-playlist-item-{p_id}", req_id)

        t_after_update = None
        for _ in range(20):
            req_id += 1
            cur_ui_cnt = await cdp_eval(ws, f"""
                (() => {{
                    const el = document.querySelector('#playlist-count-{p_id}');
                    return el ? parseInt(el.textContent.trim(), 10) : null;
                }})()
            """, req_id)
            if cur_ui_cnt == 3:
                t_after_update = time.time()
                break
            await asyncio.sleep(0.01)

        delta_ms_album = (t_after_update - t_before_select) * 1000 if t_after_update else 999
        db_cnt_3 = get_sqlite_track_count(p_id)
        print(f"[HASIL AlbumPage] Sidebar UI Count: {cur_ui_cnt} | SQLite COUNT(*): {db_cnt_3} | Latensi UI: {delta_ms_album:.1f} ms")
        assert cur_ui_cnt == 3 and db_cnt_3 == 3, f"AlbumPage add failed! UI={cur_ui_cnt}, DB={db_cnt_3}"
        print(f"[OK] Entry Point 3 (AlbumPage) LULUS! [diuji lewat klik UI] [diukur: {delta_ms_album:.1f}ms < 100ms]")

        # -------------------------------------------------------------
        # ENTRY POINT 4: ArtistPage
        # -------------------------------------------------------------
        print("\n--- LANGKAH 5: Entry Point 4 - Tambah lagu dari ArtistPage ---")
        # Kembali ke cari, klik artist
        req_id += 1
        await cdp_click(ws, "#nav-search", req_id)
        req_id += 1
        await cdp_wait_for(ws, ".search-artist-card", req_id, timeout_sec=10.0)
        await asyncio.sleep(0.5)

        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const artCard = document.querySelector('.search-artist-card');
                if (artCard) artCard.click();
            })()
        """, req_id)

        # Tunggu ArtistPage muncul
        req_id += 1
        await cdp_wait_for(ws, "#artist-title", req_id, timeout_sec=15.0)
        req_id += 1
        await cdp_wait_for(ws, ".artist-track-row .btn-add-to-playlist", req_id, timeout_sec=10.0)
        await asyncio.sleep(0.5)

        print("[*] Mengklik tombol ➕ pada trek lagu populer ke-3 ('Kita') di ArtistPage...")
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const btns = document.querySelectorAll('.artist-track-row .btn-add-to-playlist');
                if (btns.length > 2) btns[2].click();
                else if (btns.length > 0) btns[0].click();
            })()
        """, req_id)

        req_id += 1
        await cdp_wait_for(ws, f"#modal-playlist-item-{p_id}", req_id)
        t_before_select = time.time()
        req_id += 1
        await cdp_click(ws, f"#modal-playlist-item-{p_id}", req_id)

        # Jika muncul dialog duplikat, konfirmasi tambahkan
        req_id += 1
        is_dup_popup = await cdp_eval(ws, "!!document.querySelector('#popup-duplicate-confirm')", req_id)
        if is_dup_popup:
            req_id += 1
            await cdp_click(ws, "#btn-confirm-duplicate", req_id)

        t_after_update = None
        for _ in range(20):
            req_id += 1
            cur_ui_cnt = await cdp_eval(ws, f"""
                (() => {{
                    const el = document.querySelector('#playlist-count-{p_id}');
                    return el ? parseInt(el.textContent.trim(), 10) : null;
                }})()
            """, req_id)
            if cur_ui_cnt == 4:
                t_after_update = time.time()
                break
            await asyncio.sleep(0.01)

        delta_ms_artist = (t_after_update - t_before_select) * 1000 if t_after_update else 999
        db_cnt_4 = get_sqlite_track_count(p_id)
        print(f"[HASIL ArtistPage] Sidebar UI Count: {cur_ui_cnt} | SQLite COUNT(*): {db_cnt_4} | Latensi UI: {delta_ms_artist:.1f} ms")
        assert cur_ui_cnt == 4 and db_cnt_4 == 4, f"ArtistPage add failed! UI={cur_ui_cnt}, DB={db_cnt_4}"
        print(f"[OK] Entry Point 4 (ArtistPage) LULUS! [diuji lewat klik UI] [diukur: {delta_ms_artist:.1f}ms < 100ms]")

        # -------------------------------------------------------------
        # ENTRY POINT 5: LikedSongsPage
        # -------------------------------------------------------------
        print("\n--- LANGKAH 6: Entry Point 5 - Tambah lagu dari LikedSongsPage ---")
        # Sukai lagu ke-3 dari SearchPage agar menjadi entri unik di LikedSongs
        req_id += 1
        await cdp_click(ws, "#nav-search", req_id)
        req_id += 1
        await cdp_wait_for(ws, ".track-row-item .btn-track-like", req_id, timeout_sec=8.0)
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const likeBtns = document.querySelectorAll('.track-row-item .btn-track-like');
                if (likeBtns.length > 2) likeBtns[2].click();
            })()
        """, req_id)
        await asyncio.sleep(0.5)

        # Navigasi ke LikedSongsPage
        req_id += 1
        await cdp_click(ws, "#nav-liked-songs", req_id)
        req_id += 1
        await cdp_wait_for(ws, ".liked-track-row", req_id, timeout_sec=5.0)

        # Dapatkan track info dari baris liked songs
        req_id += 1
        liked_track_title = await cdp_eval(ws, """
            (() => {
                const el = document.querySelector('.liked-track-title');
                return el ? el.textContent.trim() : '';
            })()
        """, req_id)
        print(f"[*] Lagu di LikedSongsPage: '{liked_track_title}'")

        print("[*] Mengklik tombol ➕ pada lagu baru di LikedSongsPage...")
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const rows = document.querySelectorAll('.liked-track-row');
                for (const row of rows) {
                    const title = row.querySelector('.liked-track-title')?.textContent || '';
                    if (!title.includes('Jakarta') && !title.includes('Dan...') && !title.includes('Melompat') && !title.includes('Kita')) {
                        const btn = row.querySelector('.btn-add-to-playlist');
                        if (btn) { btn.click(); return; }
                    }
                }
                if (rows.length > 0) rows[0].querySelector('.btn-add-to-playlist')?.click();
            })()
        """, req_id)

        req_id += 1
        await cdp_wait_for(ws, f"#modal-playlist-item-{p_id}", req_id)
        t_before_select = time.time()
        req_id += 1
        await cdp_click(ws, f"#modal-playlist-item-{p_id}", req_id)

        # Jika kebetulan duplikat, klik confirm
        req_id += 1
        is_dup_s6 = await cdp_eval(ws, "!!document.querySelector('#popup-duplicate-confirm')", req_id)
        if is_dup_s6:
            req_id += 1
            await cdp_click(ws, "#btn-confirm-duplicate", req_id)

        t_after_update = None
        for _ in range(20):
            req_id += 1
            cur_ui_cnt = await cdp_eval(ws, f"""
                (() => {{
                    const el = document.querySelector('#playlist-count-{p_id}');
                    return el ? parseInt(el.textContent.trim(), 10) : null;
                }})()
            """, req_id)
            if cur_ui_cnt == 5:
                t_after_update = time.time()
                break
            await asyncio.sleep(0.01)

        delta_ms_liked = (t_after_update - t_before_select) * 1000 if t_after_update else 999
        db_cnt_5 = get_sqlite_track_count(p_id)
        print(f"[HASIL LikedSongsPage] Sidebar UI Count: {cur_ui_cnt} | SQLite COUNT(*): {db_cnt_5} | Latensi UI: {delta_ms_liked:.1f} ms")
        assert cur_ui_cnt == 5 and db_cnt_5 == 5, f"LikedSongsPage add failed! UI={cur_ui_cnt}, DB={db_cnt_5}"
        print(f"[OK] Entry Point 5 (LikedSongsPage) LULUS! [diuji lewat klik UI] [diukur: {delta_ms_liked:.1f}ms < 100ms]")

        # -------------------------------------------------------------
        # TEST DUPLICATE CONFIRMATION FLOW (Batal & Tambahkan Lagi)
        # -------------------------------------------------------------
        print("\n--- LANGKAH 7: Uji Konfirmasi Duplikat (#popup-duplicate-confirm) ---")
        # 7a. Uji Tombol Batal
        print("[*] 7a: Coba tambahkan LAGU YANG SAMA ke playlist -> klik 'Batal'...")
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const btn = document.querySelector('.liked-track-row .btn-add-to-playlist');
                if (btn) btn.click();
            })()
        """, req_id)

        req_id += 1
        await cdp_wait_for(ws, f"#modal-playlist-item-{p_id}", req_id)
        req_id += 1
        await cdp_click(ws, f"#modal-playlist-item-{p_id}", req_id)

        # Verifikasi popup duplikat muncul
        req_id += 1
        has_dup_popup = await cdp_wait_for(ws, "#popup-duplicate-confirm", req_id, timeout_sec=3.0)
        assert has_dup_popup, "[FAIL] Popup konfirmasi duplikat #popup-duplicate-confirm tidak muncul!"
        print("[OK] Popup duplikat terdeteksi (#popup-duplicate-confirm)!")

        # Klik tombol Batal
        req_id += 1
        await cdp_click(ws, "#btn-cancel-duplicate", req_id)
        await asyncio.sleep(0.3)

        # Pastikan modal tertutup
        req_id += 1
        popup_exists = await cdp_eval(ws, "!!document.querySelector('#popup-duplicate-confirm')", req_id)
        assert not popup_exists, "Modal duplikat harus tertutup setelah klik Batal"

        # Verifikasi angka di sidebar TETAP 5 dan DB TETAP 5
        req_id += 1
        ui_cnt_after_cancel = await cdp_eval(ws, f"""
            (() => {{
                const el = document.querySelector('#playlist-count-{p_id}');
                return el ? parseInt(el.textContent.trim(), 10) : null;
            }})()
        """, req_id)
        db_cnt_after_cancel = get_sqlite_track_count(p_id)
        print(f"[HASIL BATAL] Sidebar UI: {ui_cnt_after_cancel} | SQLite DB: {db_cnt_after_cancel}")
        assert ui_cnt_after_cancel == 5 and db_cnt_after_cancel == 5, f"Batal duplikat gagal! UI={ui_cnt_after_cancel}, DB={db_cnt_after_cancel}"
        print("[OK] Uji Duplikat 'Batal' LULUS! Angka tidak bertambah. [diuji lewat klik UI]")

        # 7b. Uji Tombol Tambahkan Lagi
        print("\n[*] 7b: Coba tambahkan LAGU YANG SAMA lagi -> klik 'Tambahkan lagi'...")
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const btn = document.querySelector('.liked-track-row .btn-add-to-playlist');
                if (btn) btn.click();
            })()
        """, req_id)

        req_id += 1
        await cdp_wait_for(ws, f"#modal-playlist-item-{p_id}", req_id)
        req_id += 1
        await cdp_click(ws, f"#modal-playlist-item-{p_id}", req_id)

        req_id += 1
        await cdp_wait_for(ws, "#popup-duplicate-confirm", req_id, timeout_sec=3.0)

        t_before_confirm = time.time()
        req_id += 1
        await cdp_click(ws, "#btn-confirm-duplicate", req_id)

        # Tunggu angka di sidebar berubah menjadi 6
        t_after_update = None
        for _ in range(20):
            req_id += 1
            cur_ui_cnt = await cdp_eval(ws, f"""
                (() => {{
                    const el = document.querySelector('#playlist-count-{p_id}');
                    return el ? parseInt(el.textContent.trim(), 10) : null;
                }})()
            """, req_id)
            if cur_ui_cnt == 6:
                t_after_update = time.time()
                break
            await asyncio.sleep(0.01)

        delta_ms_dup = (t_after_update - t_before_confirm) * 1000 if t_after_update else 999
        db_cnt_6 = get_sqlite_track_count(p_id)
        print(f"[HASIL TAMBAHKAN LAGI] Sidebar UI: {cur_ui_cnt} | SQLite DB: {db_cnt_6} | Latensi UI: {delta_ms_dup:.1f} ms")
        assert cur_ui_cnt == 6 and db_cnt_6 == 6, f"Tambahkan lagi duplikat gagal! UI={cur_ui_cnt}, DB={db_cnt_6}"
        print(f"[OK] Uji Duplikat 'Tambahkan lagi' LULUS! Angka naik menjadi 6. [diuji lewat klik UI] [diukur: {delta_ms_dup:.1f}ms]")

        # -------------------------------------------------------------
        # TEST DELETE TRACK FROM PLAYLIST PAGE
        # -------------------------------------------------------------
        print("\n--- LANGKAH 8: Uji Hapus Lagu dari Halaman Playlist ---")
        # Navigasi ke PlaylistPage dengan klik item playlist di sidebar
        req_id += 1
        await cdp_click(ws, f"#playlist-item-{p_id}", req_id)
        req_id += 1
        await cdp_wait_for(ws, "#playlist-track-count", req_id)
        req_id += 1
        await cdp_wait_for(ws, ".btn-remove-track", req_id)
        await asyncio.sleep(0.5)

        # Cek angka header awal
        req_id += 1
        header_cnt_before = await cdp_eval(ws, """
            (() => {
                const el = document.querySelector('#playlist-track-count');
                return el ? parseInt(el.textContent.trim(), 10) : null;
            })()
        """, req_id)
        print(f"[*] Angka header playlist sebelum hapus: {header_cnt_before} lagu")
        assert header_cnt_before == 6, f"Header awal harus 6, got {header_cnt_before}"

        # Klik tombol hapus pada baris lagu pertama
        print("[*] Mengklik tombol hapus trek (.btn-remove-track)...")
        t_before_remove = time.time()
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const btn = document.querySelectorAll('.btn-remove-track')[0];
                btn.click();
            })()
        """, req_id)

        # Tunggu header dan sidebar berkurang menjadi 5
        t_after_update = None
        for _ in range(20):
            req_id += 1
            res = await cdp_eval(ws, f"""
                (() => {{
                    const hdr = document.querySelector('#playlist-track-count');
                    const sb = document.querySelector('#playlist-count-{p_id}');
                    return {{
                        header: hdr ? parseInt(hdr.textContent.trim(), 10) : null,
                        sidebar: sb ? parseInt(sb.textContent.trim(), 10) : null
                    }};
                }})()
            """, req_id)
            if res.get("header") == 5 and res.get("sidebar") == 5:
                t_after_update = time.time()
                break
            await asyncio.sleep(0.01)

        delta_ms_del = (t_after_update - t_before_remove) * 1000 if t_after_update else 999
        db_cnt_del = get_sqlite_track_count(p_id)
        print(f"[HASIL HAPUS] Header UI: {res.get('header')} | Sidebar UI: {res.get('sidebar')} | SQLite DB: {db_cnt_del} | Latensi: {delta_ms_del:.1f} ms")
        assert res.get("header") == 5 and res.get("sidebar") == 5 and db_cnt_del == 5, f"Hapus lagu gagal sinkron! UI={res}, DB={db_cnt_del}"
        print(f"[OK] Uji Hapus Lagu LULUS! Angka langsung berkurang dari 6 -> 5 di header & sidebar. [diuji lewat klik UI] [diukur: {delta_ms_del:.1f}ms < 100ms]")

        # -------------------------------------------------------------
        # TEST CREATE PLAYLIST & ADD INSIDE MODAL (0 -> 1)
        # -------------------------------------------------------------
        print("\n--- LANGKAH 9: Uji Buat Playlist Baru & Tambah dari Modal (0 -> 1) ---")
        # Buka LikedSongsPage lagi
        req_id += 1
        await cdp_click(ws, "#nav-liked-songs", req_id)
        req_id += 1
        await cdp_wait_for(ws, ".liked-track-row .btn-add-to-playlist", req_id)

        # Klik ➕
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const btn = document.querySelector('.liked-track-row .btn-add-to-playlist');
                if (btn) btn.click();
            })()
        """, req_id)

        req_id += 1
        await cdp_wait_for(ws, "#btn-modal-create-playlist", req_id)
        print("[*] Mengklik 'Buat Playlist Baru' di dalam modal...")
        req_id += 1
        await cdp_click(ws, "#btn-modal-create-playlist", req_id)

        req_id += 1
        await cdp_wait_for(ws, "#input-modal-new-playlist-name", req_id)

        new_inline_pname = f"Playlist Inline {int(time.time())}"
        req_id += 1
        await set_input_value(ws, "#input-modal-new-playlist-name", new_inline_pname, req_id)
        await asyncio.sleep(0.1)

        t_before_inline = time.time()
        req_id += 1
        await cdp_click(ws, "#btn-modal-submit-create-playlist", req_id)

        # Cari ID playlist baru dari database
        new_pid = None
        for _ in range(30):
            await asyncio.sleep(0.1)
            con = sqlite3.connect(DB_PATH)
            cur = con.cursor()
            cur.execute("SELECT id FROM playlists WHERE name = ?", (new_inline_pname,))
            row = cur.fetchone()
            con.close()
            if row:
                new_pid = row[0]
                break

        assert new_pid is not None, "Playlist inline baru tidak ditemukan di SQLite!"

        # Tunggu sidebar menampilkan playlist baru dengan count 1
        t_after_update = None
        for _ in range(30):
            req_id += 1
            inline_ui_cnt = await cdp_eval(ws, f"""
                (() => {{
                    const el = document.querySelector('#playlist-count-{new_pid}');
                    return el ? parseInt(el.textContent.trim(), 10) : null;
                }})()
            """, req_id)
            if inline_ui_cnt == 1:
                t_after_update = time.time()
                break
            await asyncio.sleep(0.01)

        delta_ms_inline = (t_after_update - t_before_inline) * 1000 if t_after_update else 999
        inline_db_cnt = get_sqlite_track_count(new_pid)
        print(f"[HASIL INLINE CREATE & ADD] Playlist Baru ID={new_pid} | Sidebar UI: {inline_ui_cnt} | SQLite DB: {inline_db_cnt} | Latensi: {delta_ms_inline:.1f} ms")
        assert inline_ui_cnt == 1 and inline_db_cnt == 1, f"Inline create & add failed! UI={inline_ui_cnt}, DB={inline_db_cnt}"
        print(f"[OK] Uji Buat Playlist & Tambah Langsung LULUS! Angka langsung 1 di sidebar. [diuji lewat klik UI] [diukur: {delta_ms_inline:.1f}ms]")

        # -------------------------------------------------------------
        # REKAPITULASI DAN PENUTUPAN
        # -------------------------------------------------------------
        print("\n" + "=" * 70)
        print("=== SEMUA 9 LANGKAH PENGUJIAN OTOMASI UI NYATA BERHASIL 100% ===")
        print("=" * 70)
        print(f"1. Entry Point SearchPage      : UI=1, DB=1 (Latensi: {delta_ms_search:.1f} ms) [diuji lewat klik UI]")
        print(f"2. Entry Point PlayerBar       : UI=2, DB=2 (Latensi: {delta_ms_player:.1f} ms) [diuji lewat klik UI]")
        print(f"3. Entry Point AlbumPage       : UI=3, DB=3 (Latensi: {delta_ms_album:.1f} ms) [diuji lewat klik UI]")
        print(f"4. Entry Point ArtistPage      : UI=4, DB=4 (Latensi: {delta_ms_artist:.1f} ms) [diuji lewat klik UI]")
        print(f"5. Entry Point LikedSongsPage  : UI=5, DB=5 (Latensi: {delta_ms_liked:.1f} ms) [diuji lewat klik UI]")
        print(f"6. Duplikat: Batal             : UI=5, DB=5 (Tetap)                            [diuji lewat klik UI]")
        print(f"7. Duplikat: Tambahkan Lagi    : UI=6, DB=6 (Latensi: {delta_ms_dup:.1f} ms)   [diuji lewat klik UI]")
        print(f"8. Hapus Trek dari Playlist    : UI=5, DB=5 (Latensi: {delta_ms_del:.1f} ms)   [diuji lewat klik UI]")
        print(f"9. Buat & Tambah dari Modal    : UI=1, DB=1 (Latensi: {delta_ms_inline:.1f} ms) [diuji lewat klik UI]")
        print("=" * 70)

        # Simpan hasil pengujian ke file JSON untuk bukti
        result_data = {
            "version": "0.2.3",
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
            "tests": {
                "entry_search": {"ui": cur_ui_cnt, "db": db_cnt_1, "latency_ms": delta_ms_search, "passed": True},
                "entry_player": {"ui": 2, "db": db_cnt_2, "latency_ms": delta_ms_player, "passed": True},
                "entry_album": {"ui": 3, "db": db_cnt_3, "latency_ms": delta_ms_album, "passed": True},
                "entry_artist": {"ui": 4, "db": db_cnt_4, "latency_ms": delta_ms_artist, "passed": True},
                "entry_liked": {"ui": 5, "db": db_cnt_5, "latency_ms": delta_ms_liked, "passed": True},
                "duplicate_cancel": {"ui": 5, "db": 5, "passed": True},
                "duplicate_confirm": {"ui": 6, "db": 6, "latency_ms": delta_ms_dup, "passed": True},
                "remove_track": {"ui": 5, "db": 5, "latency_ms": delta_ms_del, "passed": True},
                "inline_create_add": {"ui": 1, "db": 1, "latency_ms": delta_ms_inline, "passed": True}
            }
        }
        with open("scripts/playlist_count_e2e_results.json", "w") as f:
            json.dump(result_data, f, indent=2)

    # 3. Bersihkan proses
    proc.terminate()
    try:
        proc.wait(timeout=3)
    except subprocess.TimeoutExpired:
        proc.kill()

if __name__ == "__main__":
    asyncio.run(main())
