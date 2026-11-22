import os
import sys
import time
import json
import asyncio
import urllib.request
import subprocess
import websockets

# Konfigurasi isolasi
TEMP_USER_DATA = r"C:\Users\Asus\AppData\Local\Temp\musick_iso_diag_029"
EXE_PATH = r"D:\test-install-musick\Musick.exe"
CDP_PORT = 9222

async def main():
    if not os.path.exists(TEMP_USER_DATA):
        os.makedirs(TEMP_USER_DATA, exist_ok=True)

    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = TEMP_USER_DATA

    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(1)

    print(f"[REPRO] Meluncurkan {EXE_PATH} dengan profil terisolasi: {TEMP_USER_DATA}")
    proc = subprocess.Popen([EXE_PATH, f"--remote-debugging-port={CDP_PORT}"], env=env)
    
    ws = None
    try:
        # Hubungkan ke CDP
        ws_url = None
        for attempt in range(25):
            await asyncio.sleep(1)
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json") as r:
                    targets = json.loads(r.read().decode())
                    print(f"[REPRO] Target list attempt {attempt+1}: {targets}")
                    for t in targets:
                        if t.get("type") == "page" and "webSocketDebuggerUrl" in t:
                            ws_url = t["webSocketDebuggerUrl"]
                            break
                    if ws_url:
                        break
            except Exception as e:
                # print(f"[REPRO] waiting... {e}")
                continue

        if not ws_url:
            print("[REPRO] GAGAL menemukan WebSocket debugger URL")
            return

        ws = await websockets.connect(ws_url, max_size=10_000_000)
        print("[REPRO] Terhubung ke CDP Electron")
        msg_id = 1

        async def cdp_eval(expr):
            nonlocal msg_id
            msg_id += 1
            payload = {
                "id": msg_id,
                "method": "Runtime.evaluate",
                "params": {"expression": expr, "returnByValue": True, "awaitPromise": True}
            }
            await ws.send(json.dumps(payload))
            while True:
                resp = json.loads(await ws.recv())
                if resp.get("id") == msg_id:
                    result = resp.get("result", {}).get("result", {})
                    if "value" in result:
                        return result["value"]
                    return resp.get("result", {})

        # Tunggu UI siap
        await asyncio.sleep(2)
        app_title = await cdp_eval("document.title")
        print(f"[REPRO] App title: {app_title}")

        # Pastikan berada di halaman pencarian
        await cdp_eval("""
            (function() {
                const navSearch = document.getElementById('nav-search');
                if (navSearch) navSearch.click();
            })()
        """)
        await asyncio.sleep(1)

        # Helper untuk melakukan pencarian
        async def do_search(query):
            print(f"\n==========================================")
            print(f"--- Menguji Kueri: '{query}' ---")
            print(f"==========================================")
            await cdp_eval(f"""
                (function() {{
                    const input = document.getElementById('input-search');
                    if (input) {{
                        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                        nativeSetter.call(input, '{query}');
                        input.dispatchEvent(new Event('input', {{ bubbles: true }}));
                    }}
                }})()
            """)
            # Tunggu debounce 400ms + network search
            for _ in range(15):
                await asyncio.sleep(0.5)
                rowCount = await cdp_eval("document.querySelectorAll('.track-row-item').length")
                if rowCount and rowCount > 0:
                    print(f"[REPRO] Hasil pencarian muncul: {rowCount} trek di DOM")
                    break

        # Helper untuk membaca antrean
        async def inspect_queue(action_name):
            # Buka panel antrean jika belum terbuka
            await cdp_eval("""
                (function() {
                    const ctx = window.__playerContextForTest;
                    if (ctx && !ctx.isQueueOpen) {
                        const btn = document.getElementById('btn-toggle-queue');
                        if (btn) btn.click();
                    }
                })()
            """)
            await asyncio.sleep(0.5)

            queue_data = await cdp_eval("""
                (function() {
                    const ctx = window.__playerContextForTest;
                    const st = ctx ? ctx.state : null;
                    if (!st) return { error: 'No playerContext' };

                    const nowPlayingEl = document.getElementById('queue-now-playing-title');
                    const nowPlayingText = nowPlayingEl ? nowPlayingEl.textContent : '';

                    const rowEls = Array.from(document.querySelectorAll('.queue-track-row .queue-item-title'));
                    const domTitles = rowEls.map(el => el.textContent);

                    return {
                        status: st.status,
                        isShuffled: st.isShuffled,
                        repeatMode: st.repeatMode,
                        currentIndex: st.currentIndex,
                        currentTrack: st.currentTrack ? { id: st.currentTrack.id, sourceId: st.currentTrack.sourceId, title: st.currentTrack.title } : null,
                        queueLength: st.queue.length,
                        queue: st.queue.map(t => ({ id: t.id, sourceId: t.sourceId, title: t.title, origPos: t.originalPosition })),
                        domNowPlaying: nowPlayingText,
                        domUpcoming: domTitles
                    };
                })()
            """)

            print(f"\n[{action_name}]")
            print(f"  Status: {queue_data.get('status')} | isShuffled: {queue_data.get('isShuffled')} | repeat: {queue_data.get('repeatMode')}")
            curr = queue_data.get('currentTrack')
            print(f"  CurrentTrack (Index {queue_data.get('currentIndex')}): {curr.get('title') if curr else 'None'} ({curr.get('sourceId') if curr else ''})")
            print(f"  Queue length: {queue_data.get('queueLength')}")
            
            # Cek duplikat di queue state
            vids = [t['sourceId'] or t['id'] for t in queue_data.get('queue', [])]
            titles = [t['title'] for t in queue_data.get('queue', [])]
            dup_vids = {v for v in vids if vids.count(v) > 1}
            if dup_vids:
                print(f"  ⚠️ DUPLIKAT DITEMUKAN PADA STATE QUEUE: {len(dup_vids)} videoId!")
                for dv in dup_vids:
                    matches = [t['title'] for t in queue_data.get('queue', []) if (t['sourceId'] or t['id']) == dv]
                    print(f"     -> videoId {dv}: {matches}")
            else:
                print("  ✓ State queue unik (tidak ada duplicate videoId)")

            # Cek duplikat lagu yang sedang diputar di daftar antrean berikutnya
            dom_now = queue_data.get('domNowPlaying')
            dom_up = queue_data.get('domUpcoming', [])
            print(f"  DOM Now Playing: '{dom_now}'")
            print(f"  DOM Upcoming ({len(dom_up)} tracks): {dom_up[:5]}...")
            if dom_now and dom_now in dom_up:
                print(f"  ⚠️ LAGU SEDANG DIPUTAR '{dom_now}' MUNCUL DI DAFTAR BERIKUTNYA DALAM DOM!")
            
            return queue_data

        # Helper untuk periksa tombol acak dan ulang
        async def inspect_buttons(context_msg):
            btn_data = await cdp_eval("""
                (function() {
                    const btnShuffle = document.getElementById('btn-shuffle');
                    const btnRepeat = document.getElementById('btn-repeat');
                    const ctx = window.__playerContextForTest;
                    const st = ctx ? ctx.state : {};

                    return {
                        shuffle: {
                            isShuffled: st.isShuffled,
                            title: btnShuffle ? btnShuffle.getAttribute('title') : null,
                            ariaLabel: btnShuffle ? btnShuffle.getAttribute('aria-label') : null,
                            color: btnShuffle ? window.getComputedStyle(btnShuffle).color : null,
                            text: btnShuffle ? btnShuffle.textContent.trim() : null,
                        },
                        repeat: {
                            repeatMode: st.repeatMode,
                            title: btnRepeat ? btnRepeat.getAttribute('title') : null,
                            ariaLabel: btnRepeat ? btnRepeat.getAttribute('aria-label') : null,
                            color: btnRepeat ? window.getComputedStyle(btnRepeat).color : null,
                            text: btnRepeat ? btnRepeat.textContent.trim() : null,
                        }
                    };
                })()
            """)
            print(f"\n[BUTTONS - {context_msg}]")
            print(f"  Shuffle: text={btn_data['shuffle']['text']}, color={btn_data['shuffle']['color']}, title='{btn_data['shuffle']['title']}', aria='{btn_data['shuffle']['ariaLabel']}', isShuffled={btn_data['shuffle']['isShuffled']}")
            print(f"  Repeat:  text={btn_data['repeat']['text']}, color={btn_data['repeat']['color']}, title='{btn_data['repeat']['title']}', aria='{btn_data['repeat']['ariaLabel']}', repeatMode={btn_data['repeat']['repeatMode']}")
            return btn_data

        await inspect_buttons("Initial State")

        # =========================================================================
        # UJI 1: Kueri 1 kata ("dan")
        # =========================================================================
        await do_search("dan")
        # Klik trek pertama di Tab Semua
        await cdp_eval("""
            (function() {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 0) rows[0].click();
            })()
        """)
        await asyncio.sleep(2)
        await inspect_queue("Uji 1.1: Search 'dan' -> Klik Baris 0 (Tab Semua)")

        # Uji 1.2: Klik trek yang sama dua kali (double click)
        await cdp_eval("""
            (function() {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 0) {
                    rows[0].click();
                    setTimeout(() => rows[0].click(), 100);
                }
            })()
        """)
        await asyncio.sleep(2)
        await inspect_queue("Uji 1.2: Klik Trek Sama 2x Cepat")

        # Uji 1.3: Pindah ke Tab Lagu (#tab-tracks), cari lagu, klik baris ke-2
        await cdp_eval("""
            (function() {
                const tabTracks = document.getElementById('tab-tracks');
                if (tabTracks) tabTracks.click();
            })()
        """)
        await asyncio.sleep(2.5) # Lazy load filter songs
        await cdp_eval("""
            (function() {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 1) rows[1].click();
            })()
        """)
        await asyncio.sleep(2)
        await inspect_queue("Uji 1.3: Tab Lagu (#tab-tracks) -> Klik Baris 1")

        # =========================================================================
        # UJI 2: Siklus Tombol Acak & Ulang
        # =========================================================================
        print("\n--- Menguji Klik Tombol Acak & Ulang ---")
        await cdp_eval("document.getElementById('btn-shuffle').click()")
        await asyncio.sleep(0.5)
        await inspect_buttons("After Click Shuffle (Harusnya Aktif)")
        await inspect_queue("Queue After Shuffle On")

        await cdp_eval("document.getElementById('btn-repeat').click()")
        await asyncio.sleep(0.5)
        await inspect_buttons("After 1st Click Repeat (Harusnya Repeat All)")

        await cdp_eval("document.getElementById('btn-repeat').click()")
        await asyncio.sleep(0.5)
        await inspect_buttons("After 2nd Click Repeat (Harusnya Repeat One)")

        await cdp_eval("document.getElementById('btn-repeat').click()")
        await asyncio.sleep(0.5)
        await inspect_buttons("After 3rd Click Repeat (Harusnya Repeat Off)")

        # =========================================================================
        # UJI 3: Kueri Artis ("sheila on 7") dengan Acak ON
        # =========================================================================
        await do_search("sheila on 7")
        await cdp_eval("document.getElementById('btn-shuffle').click()") # nyalakan shuffle lagi jika mati
        await asyncio.sleep(0.5)
        await inspect_buttons("Shuffle Status Sebelum Klik Trek")

        # Klik baris ke-1 di hasil pencarian saat shuffle ON
        await cdp_eval("""
            (function() {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 0) rows[0].click();
            })()
        """)
        await asyncio.sleep(2)
        await inspect_queue("Uji 3.1: Search 'sheila on 7' -> Klik Baris 0 saat Shuffle ON")
        await inspect_buttons("Buttons after clicking track in search with shuffle on")

        # Klik lagu lain (baris 2) lalu kembali ke lagu pertama (baris 0)
        await cdp_eval("""
            (function() {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 2) rows[2].click();
            })()
        """)
        await asyncio.sleep(2)
        await inspect_queue("Uji 3.2: Klik Baris 2")

        await cdp_eval("""
            (function() {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 0) rows[0].click();
            })()
        """)
        await asyncio.sleep(2)
        await inspect_queue("Uji 3.3: Kembali Klik Baris 0")

        # =========================================================================
        # UJI 4: Kueri Judul Lagu Lengkap ("sajak usang kelas pekerja")
        # =========================================================================
        await do_search("sajak usang kelas pekerja")
        await cdp_eval("""
            (function() {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 0) rows[0].click();
            })()
        """)
        await asyncio.sleep(2)
        await inspect_queue("Uji 4.1: Search 'sajak usang kelas pekerja' -> Klik Baris 0")

        # =========================================================================
        # UJI 5: Tambah ke Antrean Manual (onAddToQueue) dengan Dialog Konfirmasi Duplikat
        # =========================================================================
        print("\n--- Menguji Tambah ke Antrean Manual (onAddToQueue) & Dialog Duplikat ---")
        # 5.1: Coba tambah lagu yang sedang diputar (sudah ada di antrean) -> harus muncul dialog konfirmasi
        await cdp_eval("""
            (function() {
                const addBtns = document.querySelectorAll('.btn-add-to-queue');
                if (addBtns.length > 0) addBtns[0].click();
            })()
        """)
        await asyncio.sleep(0.8)
        modal_visible = await cdp_eval("!!document.getElementById('modal-duplicate-queue')")
        print(f"[REPRO] Modal konfirmasi duplikat antrean muncul: {modal_visible}")

        # Batalkan penambahan duplikat
        await cdp_eval("""
            (function() {
                const btnCancel = document.getElementById('btn-cancel-duplicate-queue');
                if (btnCancel) btnCancel.click();
            })()
        """)
        await asyncio.sleep(0.5)
        await inspect_queue("Uji 5.1: Batal Tambah Duplikat (Panjang Antrean Harusnya Tetap)")

        # 5.2: Coba tambah lagi dan pilih "Tetap Tambahkan"
        await cdp_eval("""
            (function() {
                const addBtns = document.querySelectorAll('.btn-add-to-queue');
                if (addBtns.length > 0) addBtns[0].click();
            })()
        """)
        await asyncio.sleep(0.8)
        await cdp_eval("""
            (function() {
                const btnConfirm = document.getElementById('btn-confirm-duplicate-queue');
                if (btnConfirm) btnConfirm.click();
            })()
        """)
        await asyncio.sleep(0.8)
        await inspect_queue("Uji 5.2: Konfirmasi Tetap Tambah Duplikat (Panjang Antrean Naik +1)")

    finally:
        if ws:
            await ws.close()
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()

if __name__ == "__main__":
    asyncio.run(main())
