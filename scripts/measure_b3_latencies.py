"""
scripts/measure_b3_latencies.py
Pengukuran latensi nyata pada aplikasi terpasang D:\test-install-musick\Musick.exe:
1. Waktu Klik Lagu -> Bunyi (10 pengukuran)
2. Waktu Lagu Selesai -> Lagu Berikutnya Bunyi (Transisi Alami, 10 pengukuran)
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

async def run_measurements():
    kill_musick()
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = r"C:\Users\Asus\AppData\Local\Temp\musick_b3_measure"

    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(3.0)

    try:
        ws = await connect_cdp()
        print("Terhubung ke aplikasi Musick via CDP.")

        # =========================================================================
        # BAGIAN 1: Waktu Klik Lagu -> Bunyi (10 Pengukuran)
        # =========================================================================
        print("\n=== PENGUKURAN 1: Klik Lagu -> Bunyi (10 Kali) ===")
        await cdp_eval(ws, "document.getElementById('nav-search')?.click()")
        await asyncio.sleep(0.5)

        # Cari kueri yang memiliki banyak lagu populer
        await cdp_eval(ws, """
            (() => {
                const el = document.getElementById('input-search');
                if (el) {
                    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                    if (setter) setter.call(el, 'sheila on 7');
                    else el.value = 'sheila on 7';
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                }
            })()
        """)
        await asyncio.sleep(3.0)

        click_to_play_times = []
        for i in range(10):
            # Klik baris ke-(i % jumlah_baris)
            row_idx = i % 8
            t0 = time.time()
            track_title = await cdp_eval(ws, f"""
                (() => {{
                    const rows = document.querySelectorAll('.track-row-item');
                    if (rows.length > {row_idx}) {{
                        const title = rows[{row_idx}].querySelector('span[style*="ellipsis"]')?.innerText || 'Track {row_idx}';
                        rows[{row_idx}].click();
                        return title;
                    }}
                    return null;
                }})()
            """)

            # Polling sampai audio berbunyi (currentTime > 0.05 dan paused == false)
            sound_started = False
            elapsed = 0.0
            for _ in range(60):
                await asyncio.sleep(0.05)
                st = await cdp_eval(ws, """
                    (() => {
                        const a = document.querySelector('audio');
                        return { paused: a ? a.paused : true, currentTime: a ? a.currentTime : 0 };
                    })()
                """)
                if not st["paused"] and st["currentTime"] > 0.05:
                    elapsed = time.time() - t0
                    sound_started = True
                    break

            if sound_started:
                click_to_play_times.append(elapsed)
                print(f"  #{i+1}: Klik '{track_title}' -> Bunyi: {elapsed:.3f} s ({elapsed*1000:.1f} ms)")
            else:
                print(f"  #{i+1}: Timeout menunggu audio berbunyi!")

            # Tunggu 1 detik sebelum klik berikutnya
            await asyncio.sleep(1.0)

        # =========================================================================
        # BAGIAN 2: Waktu Lagu Selesai -> Lagu Berikutnya Bunyi (10 Pengukuran)
        # =========================================================================
        print("\n=== PENGUKURAN 2: Lagu Selesai -> Lagu Berikutnya Bunyi (10 Kali) ===")
        # Untuk mengukur transisi selesai -> lagu berikutnya berbunyi secara deterministik:
        # Kita set duration lagu dan majukan ke 0.3s sebelum durasi (agar natural ended terpanggil)
        transition_times = []
        for i in range(10):
            # Pastikan lagu sedang playing
            await asyncio.sleep(0.5)

            # Cek status audio sekarang
            cur_info = await cdp_eval(ws, """
                (() => {
                    const a = document.querySelector('audio');
                    return {
                        duration: a ? a.duration : 0,
                        currentTime: a ? a.currentTime : 0,
                        paused: a ? a.paused : true
                    };
                })()
            """)

            if cur_info["duration"] > 0:
                # Majukan audio tepat ke 0.2 detik sebelum durasi berakhir agar event 'ended' terpicu secara alami oleh browser
                near_end = max(0, cur_info["duration"] - 0.2)
                await cdp_eval(ws, f"document.querySelector('audio').currentTime = {near_end}")

                # Catat waktu saat event 'ended' terpicu
                t_ended = await cdp_eval(ws, """
                    new Promise((resolve) => {
                        const a = document.querySelector('audio');
                        if (!a) { resolve(Date.now()); return; }
                        const onEnd = () => {
                            a.removeEventListener('ended', onEnd);
                            resolve(Date.now());
                        };
                        a.addEventListener('ended', onEnd);
                    })
                """)

                # Sekarang ukur waktu sampai lagu berikutnya mulai berbunyi
                t0_wait = time.time()
                next_sound_started = False
                trans_elapsed = 0.0
                for _ in range(80):
                    await asyncio.sleep(0.05)
                    next_st = await cdp_eval(ws, """
                        (() => {
                            const a = document.querySelector('audio');
                            return { paused: a ? a.paused : true, currentTime: a ? a.currentTime : 0 };
                        })()
                    """)
                    # Lagu berikutnya berbunyi saat currentTime di lagu baru > 0.05
                    if not next_st["paused"] and next_st["currentTime"] > 0.05:
                        trans_elapsed = time.time() - t0_wait
                        next_sound_started = True
                        break

                if next_sound_started:
                    transition_times.append(trans_elapsed)
                    print(f"  #{i+1}: Lagu Selesai (ended) -> Lagu Berikutnya Bunyi: {trans_elapsed:.3f} s ({trans_elapsed*1000:.1f} ms)")
                else:
                    print(f"  #{i+1}: Timeout menunggu lagu berikutnya berbunyi!")

                await asyncio.sleep(1.0)

        print("\n==================================================")
        print("RINGKASAN HASIL PENGUKURAN B3 (10 PENGUKURAN):")
        if click_to_play_times:
            min_c = min(click_to_play_times)
            max_c = max(click_to_play_times)
            avg_c = sum(click_to_play_times) / len(click_to_play_times)
            print(f"1. Waktu Klik Lagu -> Bunyi (10x):")
            print(f"   Rentang: {min_c:.3f}s s.d. {max_c:.3f}s (Rata-rata: {avg_c:.3f}s / {avg_c*1000:.1f} ms)")
        if transition_times:
            min_t = min(transition_times)
            max_t = max(transition_times)
            avg_t = sum(transition_times) / len(transition_times)
            print(f"2. Waktu Lagu Selesai -> Lagu Berikutnya Bunyi (10x):")
            print(f"   Rentang: {min_t:.3f}s s.d. {max_t:.3f}s (Rata-rata: {avg_t:.3f}s / {avg_t*1000:.1f} ms)")
        print("==================================================")

    finally:
        kill_musick()

if __name__ == "__main__":
    asyncio.run(run_measurements())
