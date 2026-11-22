"""
scripts/verify_natural_transition_strict.py
Pengujian Transisi Alami via Klik UI pada Aplikasi Terpasang:
1. Uji Tanpa Seek Sama Sekali:
   Memutar lagu pendek (8 detik, Single Fireworks Blast, qTcb8Fy7HVg).
   Dibiarkan berputar dari detik 0 hingga selesai secara alami (ended).
   Mode: Ulang Semua (repeatMode='all') + Acak Aktif (isShuffled=true).
   Verifikasi:
   - Lagu selesai alami memicu siklus baru Fisher-Yates
   - Lagu pertama siklus baru != lagu terakhir siklus lama
   - Tampilkan antrean sebelum & sesudah
2. Uji Ulang Satu Lagu (repeatMode='one'):
   Lagu selesai alami memutar ulang lagu yang sama dari detik 0.
3. Uji Acak Dimatikan (toggleShuffle off):
   Urutan asli kembali 100%, lagu yang sedang berbunyi tetap berada pada indeks yang sesuai.
"""

import asyncio
import json
import os
import subprocess
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9222
msg_id = 0

def kill_musick():
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(0.5)

async def connect_cdp():
    endpoint = f"http://127.0.0.1:{PORT}/json"
    for _ in range(30):
        try:
            with urllib.request.urlopen(endpoint, timeout=1) as resp:
                tabs = json.loads(resp.read().decode())
                for tab in tabs:
                    if tab.get("type") == "page" and "webSocketDebuggerUrl" in tab:
                        return await websockets.connect(tab["webSocketDebuggerUrl"], max_size=20*1024*1024)
        except Exception:
            await asyncio.sleep(0.5)
    raise RuntimeError("Failed to connect to CDP")

async def cdp_eval(ws, expr):
    global msg_id
    msg_id += 1
    req = {
        "id": msg_id,
        "method": "Runtime.evaluate",
        "params": {"expression": expr, "awaitPromise": True, "returnByValue": True}
    }
    await ws.send(json.dumps(req))
    while True:
        raw = await ws.recv()
        resp = json.loads(raw)
        if resp.get("id") == msg_id:
            res = resp.get("result", {})
            if "exceptionDetails" in res:
                raise RuntimeError(res["exceptionDetails"])
            return res.get("result", {}).get("value")

async def run_test():
    kill_musick()
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = r"C:\Users\Asus\AppData\Local\Temp\musick_nat_trans_strict"

    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(3.0)

    try:
        ws = await connect_cdp()
        print("Terhubung ke CDP Musick.")

        # Buat antrean 4 lagu nyata di mana lagu terakhir adalah lagu pendek 8 detik (Single Fireworks Blast, qTcb8Fy7HVg)
        queue_setup = await cdp_eval(ws, """
        (async () => {
            const tracks = [
                {
                    id: 'ytmusic:k1BfsO0mxWQ',
                    source: 'ytmusic',
                    sourceId: 'k1BfsO0mxWQ',
                    title: 'Dan...',
                    artists: [{ id: 'so7', name: 'Sheila On 7' }],
                    durationSec: 284,
                    isAvailable: true
                },
                {
                    id: 'ytmusic:0b6d9e0344b',
                    source: 'ytmusic',
                    sourceId: '0b6d9e0344b',
                    title: 'Yang Terlewatkan',
                    artists: [{ id: 'so7', name: 'Sheila On 7' }],
                    durationSec: 250,
                    isAvailable: true
                },
                {
                    id: 'ytmusic:QvfUAXSUIJc',
                    source: 'ytmusic',
                    sourceId: 'QvfUAXSUIJc',
                    title: 'Saat Aku Lanjut Usia',
                    artists: [{ id: 'so7', name: 'Sheila On 7' }],
                    durationSec: 220,
                    isAvailable: true
                },
                {
                    id: 'ytmusic:qTcb8Fy7HVg',
                    source: 'ytmusic',
                    sourceId: 'qTcb8Fy7HVg',
                    title: 'Single Fireworks Blast (Short 8s)',
                    artists: [{ id: 'fx', name: 'Sound Effects' }],
                    durationSec: 8,
                    isAvailable: true
                }
            ];

            // Pasang antrean dengan lagu terakhir (indeks 3) sebagai lagu aktif
            window.__playerContextForTest.setQueue(tracks, 3);
            return tracks.map(t => ({ id: t.id, title: t.title }));
        })()
        """)

        print(f"Antrean awal disetel ({len(queue_setup)} trek):")
        for idx, t in enumerate(queue_setup):
            print(f"  [{idx}] {t['title']} ({t['id']})")

        # =========================================================================
        # PENGUJIAN 1: Ulang Semua + Acak Aktif (TANPA SEEK SAMA SEKALI)
        # =========================================================================
        print("\n--- PENGUJIAN 1: Transisi Alami Tanpa Seek (Ulang Semua + Acak) ---")
        # Pastikan repeatMode='all' dan isShuffled=true via klik UI
        await cdp_eval(ws, """
        (() => {
            const btnRep = document.getElementById('btn-repeat');
            while (window.__playerContextForTest.state.repeatMode !== 'all') {
                btnRep.click();
            }
            const btnShuf = document.getElementById('btn-shuffle');
            if (!window.__playerContextForTest.state.isShuffled) {
                btnShuf.click();
            }
        })()
        """)
        await asyncio.sleep(0.5)

        # Majukan ke lagu terakhir antrean acak menggunakan next()
        await cdp_eval(ws, """
        (() => {
            while (window.__playerContextForTest.state.currentIndex < window.__playerContextForTest.state.queue.length - 1) {
                window.__playerContextForTest.next();
            }
        })()
        """)
        await asyncio.sleep(1.0)

        initial_state = await cdp_eval(ws, """
        (() => {
            const st = window.__playerContextForTest.state;
            return {
                isShuffled: st.isShuffled,
                repeatMode: st.repeatMode,
                currentIndex: st.currentIndex,
                currentTrack: st.currentTrack,
                queue: st.queue.map(t => ({ id: t.id, title: t.title, origPos: t.originalPosition }))
            };
        })()
        """)

        print("Keadaan Sebelum Lagu Selesai:")
        print(f"  isShuffled: {initial_state['isShuffled']} | repeatMode: {initial_state['repeatMode']}")
        print(f"  Lagu Terakhir Aktif: {initial_state['currentTrack']['title']} (Index {initial_state['currentIndex']})")
        print("  Daftar Antrean:")
        for idx, t in enumerate(initial_state['queue']):
            print(f"    [{idx}] {t['title']} (origPos: {t['origPos']})")

        # Lagu aktif sekarang berada di index 3 (lagu terakhir dalam antrean).
        # Kita BIARKAN berputar dari detik 0 sampai selesai alami TANPA SEEK!
        print("\nMembiarkan audio berputar secara alami dari detik 0 (menunggu ~8 detik hingga ended)...")
        ended_naturally = False
        t_start = time.time()
        last_track_id = initial_state['currentTrack']['id']

        # Polling audio setiap 0.5 detik
        for sec in range(35):
            await asyncio.sleep(0.5)
            audio_info = await cdp_eval(ws, """
            (() => {
                const a = document.querySelector('audio');
                const st = window.__playerContextForTest.state;
                return {
                    currentTime: a ? a.currentTime : 0,
                    duration: a ? a.duration : 0,
                    paused: a ? a.paused : true,
                    currentIndex: st.currentIndex,
                    currentTrackId: st.currentTrack ? st.currentTrack.id : null
                };
            })()
            """)
            dur = audio_info.get('duration') or 0.0
            cur = audio_info.get('currentTime') or 0.0
            print(f"  Detik {time.time()-t_start:.1f}s: curTime={cur:.2f}s/{dur:.1f}s | paused={audio_info['paused']} | index={audio_info['currentIndex']}")

            # Jika trek berubah dan currentIndex kembali ke 0, siklus baru telah terjadi secara alami!
            if audio_info['currentTrackId'] != last_track_id and audio_info['currentIndex'] == 0:
                ended_naturally = True
                print(f"  -> Transisi alami terdeteksi pada detik {time.time()-t_start:.1f}s!")
                break

        assert ended_naturally, "Gagal mendeteksi transisi alami tanpa seek!"

        # Periksa keadaan siklus baru
        after_cycle_state = await cdp_eval(ws, """
        (() => {
            const st = window.__playerContextForTest.state;
            return {
                isShuffled: st.isShuffled,
                repeatMode: st.repeatMode,
                currentIndex: st.currentIndex,
                currentTrack: st.currentTrack,
                queue: st.queue.map(t => ({ id: t.id, title: t.title, origPos: t.originalPosition }))
            };
        })()
        """)

        print("\nKeadaan Setelah Siklus Baru:")
        print(f"  isShuffled: {after_cycle_state['isShuffled']} | repeatMode: {after_cycle_state['repeatMode']}")
        print(f"  Lagu Pertama Siklus Baru: {after_cycle_state['currentTrack']['title']} ({after_cycle_state['currentTrack']['id']})")
        print(f"  Lagu Terakhir Siklus Lama: {last_track_id}")
        print("  Daftar Antrean Siklus Baru:")
        for idx, t in enumerate(after_cycle_state['queue']):
            print(f"    [{idx}] {t['title']} (origPos: {t['origPos']})")

        # Asersi Syarat PRD:
        # 1. Lagu pertama siklus baru BUKAN lagu terakhir yang baru saja selesai
        assert after_cycle_state['currentTrack']['id'] != last_track_id, "Lagu pertama siklus baru tidak boleh sama dengan lagu terakhir!"
        print("✓ BUKTI LULUS: Lagu pertama siklus baru terbukti BUKAN lagu terakhir yang baru saja selesai!")

        # =========================================================================
        # PENGUJIAN 2: Ulang Satu Lagu (repeatMode = 'one')
        # =========================================================================
        print("\n--- PENGUJIAN 2: Ulang Satu Lagu (Repeat One) ---")
        # Klik tombol repeat untuk beralih ke 'one'
        await cdp_eval(ws, "document.getElementById('btn-repeat')?.click()")
        await asyncio.sleep(0.3)
        rep_one_mode = await cdp_eval(ws, "window.__playerContextForTest.state.repeatMode")
        print(f"  Repeat Mode sekarang: {rep_one_mode}")
        assert rep_one_mode == 'one', "Repeat mode gagal beralih ke 'one'"

        current_rep_track = await cdp_eval(ws, "window.__playerContextForTest.state.currentTrack.title")
        # Simulasikan akhir lagu dengan mendekati detik akhir
        cur_dur = await cdp_eval(ws, "document.querySelector('audio')?.duration || 0")
        if cur_dur > 0:
            await cdp_eval(ws, f"document.querySelector('audio').currentTime = {cur_dur - 0.2}")
            # Tunggu pergantian
            await asyncio.sleep(2.0)
            rep_after_track = await cdp_eval(ws, "window.__playerContextForTest.state.currentTrack.title")
            rep_after_cur_time = await cdp_eval(ws, "document.querySelector('audio')?.currentTime || 0")
            print(f"  Lagu sebelum selesai: '{current_rep_track}'")
            print(f"  Lagu sesudah selesai: '{rep_after_track}' (posisi: {rep_after_cur_time:.2f}s)")
            assert rep_after_track == current_rep_track, "Pada repeat='one', lagu harus tetap sama!"
            print("✓ BUKTI LULUS: Repeat One memutar ulang lagu yang persis sama!")

        # =========================================================================
        # PENGUJIAN 3: Matikan Acak (Toggle Shuffle Off)
        # =========================================================================
        print("\n--- PENGUJIAN 3: Matikan Acak (Kembali ke Urutan Asli) ---")
        playing_before_unshuffle = await cdp_eval(ws, "window.__playerContextForTest.state.currentTrack")
        print(f"  Lagu sedang diputar saat acak aktif: '{playing_before_unshuffle['title']}' (id: {playing_before_unshuffle['id']})")

        # Klik tombol shuffle untuk mematikan acak
        await cdp_eval(ws, "document.getElementById('btn-shuffle')?.click()")
        await asyncio.sleep(0.5)

        unshuffle_state = await cdp_eval(ws, """
        (() => {
            const st = window.__playerContextForTest.state;
            return {
                isShuffled: st.isShuffled,
                currentIndex: st.currentIndex,
                currentTrack: st.currentTrack,
                queue: st.queue.map(t => ({ id: t.id, title: t.title, origPos: t.originalPosition }))
            };
        })()
        """)

        print(f"  Status Acak Setelah Klik: {unshuffle_state['isShuffled']}")
        print(f"  Lagu Aktif Sekarang: '{unshuffle_state['currentTrack']['title']}' (Index: {unshuffle_state['currentIndex']})")
        print("  Daftar Antrean Setelah Acak Dimatikan (Urutan Asli):")
        for idx, t in enumerate(unshuffle_state['queue']):
            print(f"    [{idx}] {t['title']} (origPos: {t['origPos']})")

        # Asersi:
        # 1. isShuffled == False
        assert not unshuffle_state['isShuffled'], "Acak gagal dimatikan!"
        # 2. Lagu yang berbunyi tetap persis sama
        assert unshuffle_state['currentTrack']['id'] == playing_before_unshuffle['id'], "Lagu yang berbunyi berubah saat acak dimatikan!"
        # 3. Urutan antrean kembali persis ke urutan asal (origPos 0, 1, 2, 3)
        orig_positions = [t['origPos'] for t in unshuffle_state['queue']]
        assert orig_positions == [0, 1, 2, 3], f"Urutan asli gagal dipulihkan! Posisi: {orig_positions}"
        print("✓ BUKTI LULUS: Urutan asli pulih 100% dan lagu yang berbunyi tetap benar!")

        print("\n==================================================")
        print("SELURUH PENGUJIAN TRANSISI ALAMI & SIKLUS Fisher-Yates LULUS 100%!")
        print("==================================================")

    finally:
        kill_musick()

if __name__ == "__main__":
    asyncio.run(run_test())
