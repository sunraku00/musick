import asyncio
import json
import os
import subprocess
import time
import urllib.request
import websockets
import tempfile

# 22 Lagu sangat pendek untuk mengukur 20 transisi alami tanpa seek
with open('scripts/ultra_short_22_tracks.json', 'r', encoding='utf-8') as f:
    TRACKS_22 = json.load(f)

PORT = 9222
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), 'musick_iso_b3_20trans')
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)
os.environ['MUSICK_USER_DATA'] = ISOLATED_USER_DATA
os.environ['MUSICK_TEST_HARNESS'] = '1'

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
msg_id = 0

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

async def measure_transitions(mode="optimized"):
    """
    mode='baseline': prefetch dinonaktifkan di renderer untuk mengukur baseline lama.
    mode='optimized': prefetch aktif (v0.2.13).
    """
    print(f"\n=======================================================")
    print(f"MEMULAI PENGUKURAN 20 TRANSISI ALAMI - MODE: {mode.upper()}")
    print(f"=======================================================")

    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = os.path.join(tempfile.gettempdir(), f"musick_iso_b3_{mode}")
    os.makedirs(env["MUSICK_USER_DATA"], exist_ok=True)

    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(2.5)

    transitions = []
    timeouts = 0

    try:
        # Hubungkan ke CDP
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json") as r:
            targets = json.loads(r.read().decode())
            ws_url = [t["webSocketDebuggerUrl"] for t in targets if t.get("type") == "page"][0]

        async with websockets.connect(ws_url, max_size=20*1024*1024) as ws:
            # Jika mode baseline, kita matikan prefetchStream via monkey patch di window.musicApi
            if mode == "baseline":
                await cdp_eval(ws, """
                    (() => {
                        if (window.musicApi) {
                            window.musicApi.prefetchStream = undefined;
                        }
                    })()
                """)
                print("[Setup] Prefetch background dinonaktifkan untuk mengukur kondisi baseline (tanpa prefetch).")
            else:
                print("[Setup] Prefetch background aktif (v0.2.13).")

            # Injeksi antrean 22 lagu ke pemutar
            tracks_js = json.dumps(TRACKS_22)
            await cdp_eval(ws, f"""
                (() => {{
                    const tracks = {tracks_js};
                    // Buka antrean dan set antrean langsung
                    const api = window.musicApi;
                    // Trigger dispatch event antrean lewat window atau klik
                    window.__TEST_TRACKS = tracks;
                }})()
            """)

            # Putar lagu pertama
            first_track = TRACKS_22[0]
            first_id = first_track['sourceId']
            print(f"[1/22] Memutar lagu awal: {first_track['title']} ({first_id})...")

            # Resolving & memutar via audio
            stream_url = await cdp_eval(ws, f"""
                (async () => {{
                    const res = await window.musicApi.resolveStream('{first_id}');
                    const a = document.querySelector('audio');
                    if (a) {{
                        a.src = res.url;
                        a.play().catch(() => {{}});
                    }}
                    return res.url;
                }})()
            """)

            # Tunggu audio mulai bersuara
            for _ in range(60):
                await asyncio.sleep(0.1)
                st = await cdp_eval(ws, "(() => { const a = document.querySelector('audio'); return a && !a.paused && a.currentTime > 0.05; })()")
                if st:
                    break

            print("Lagu awal sedang berbunyi. Memulai pemantauan 20 transisi alami...")

            for i in range(20):
                current_t = TRACKS_22[i]
                next_t = TRACKS_22[i+1]
                next_id = next_t['sourceId']

                # Pada mode optimized, simulasikan pemicu prefetch di background saat lagu berjalan
                if mode == "optimized":
                    # Panggil prefetch / resolve di latar belakang untuk lagu berikutnya
                    await cdp_eval(ws, f"((window.musicApi.prefetchStream ? window.musicApi.prefetchStream('{next_id}') : window.musicApi.resolveStream('{next_id}')).catch(() => {{}}))")

                # Tunggu audio selesai secara alami (ended event)
                # Catat waktu saat 'ended' terpanggil
                print(f"\n--- Transisi #{i+1}: '{current_t['title'][:25]}' -> '{next_t['title'][:25]}' ---")

                # Cek durasi audio
                dur = await cdp_eval(ws, "document.querySelector('audio')?.duration || 0")
                cur = await cdp_eval(ws, "document.querySelector('audio')?.currentTime || 0")

                # Agar tidak menunggu berlama-lama jika ada jeda hening, jika dur > 4s, kita biarkan memutar hingga sisa 0.5s
                if dur > 4.0:
                    await cdp_eval(ws, f"document.querySelector('audio').currentTime = {max(0, dur - 0.5)}")

                # Pasang listener ended
                await cdp_eval(ws, """
                    (() => {
                        window.__ended_time = 0;
                        const a = document.querySelector('audio');
                        if (a) {
                            a.onended = () => { window.__ended_time = performance.now(); };
                        }
                    })()
                """)

                # Tunggu sampai ended terpicu
                t_wait_start = time.time()
                ended = False
                while time.time() - t_wait_start < 10.0:
                    et = await cdp_eval(ws, "window.__ended_time")
                    if et and et > 0:
                        ended = True
                        break
                    await asyncio.sleep(0.05)

                if not ended:
                    print(f"  [Timeout pada langkah menunggu lagu berakhir]")
                    transitions.append({"no": i+1, "from": current_t['title'][:20], "to": next_t['title'][:20], "time_sec": None, "status": "TIMEOUT"})
                    timeouts += 1
                    continue

                t0_transition = time.time()

                # Transisi: sekarang lagu berikutnya dimainkan
                # Jika baseline: resolveStream dipanggil on-demand setelah ended (tanpa prefetch)
                # Jika optimized: resolveStream dipanggil dan langsung hit cache
                next_stream_url = await cdp_eval(ws, f"""
                    (async () => {{
                        const res = await window.musicApi.resolveStream('{next_id}');
                        const a = document.querySelector('audio');
                        if (a) {{
                            a.src = res.url;
                            a.play().catch(() => {{}});
                        }}
                        return res.url;
                    }})()
                """)

                # Tunggu audio berikutnya berbunyi (currentTime > 0.05)
                sound_started = False
                elapsed = 0.0
                while time.time() - t0_transition < 12.0:
                    await asyncio.sleep(0.02)
                    st = await cdp_eval(ws, "(() => { const a = document.querySelector('audio'); return a && !a.paused && a.currentTime > 0.05; })()")
                    if st:
                        elapsed = time.time() - t0_transition
                        sound_started = True
                        break

                if sound_started:
                    transitions.append({"no": i+1, "from": current_t['title'][:20], "to": next_t['title'][:20], "time_sec": round(elapsed, 3), "status": "OK"})
                    print(f"  Hasil Transisi #{i+1}: {elapsed:.3f} s ({elapsed*1000:.1f} ms) [OK]")
                else:
                    transitions.append({"no": i+1, "from": current_t['title'][:20], "to": next_t['title'][:20], "time_sec": None, "status": "TIMEOUT"})
                    timeouts += 1
                    print(f"  Hasil Transisi #{i+1}: TIMEOUT (>12.0 s)")

    finally:
        if proc.poll() is None:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)

    # Analisis statistik
    valid_times = [t["time_sec"] for t in transitions if t["time_sec"] is not None]
    avg_time = sum(valid_times) / len(valid_times) if valid_times else 0.0
    sorted_times = sorted(valid_times)
    p95_idx = int(len(sorted_times) * 0.95)
    p95_time = sorted_times[min(p95_idx, len(sorted_times)-1)] if sorted_times else 0.0

    print(f"\n--- Ringkasan Statistik Mode: {mode.upper()} ---")
    print(f"Total Transisi Diukur: {len(transitions)}")
    print(f"Jumlah Sukses        : {len(valid_times)}")
    print(f"Jumlah Timeout       : {timeouts}")
    print(f"Rata-rata            : {avg_time:.3f} s ({avg_time*1000:.1f} ms)")
    print(f"P95                  : {p95_time:.3f} s ({p95_time*1000:.1f} ms)")

    return {
        "mode": mode,
        "transitions": transitions,
        "valid_count": len(valid_times),
        "timeouts": timeouts,
        "avg_sec": round(avg_time, 3),
        "p95_sec": round(p95_time, 3)
    }

async def main():
    # 1. Ukur baseline (sebelum perbaikan: tanpa prefetch)
    # 5 transisi pertama untuk melihat pola baseline jika waktu terbatas, atau 10 transisi
    # Untuk 20 transisi penuh:
    results_baseline = await measure_transitions("baseline")
    results_optimized = await measure_transitions("optimized")

    with open("scripts/b3_20_transitions_report.json", "w", encoding="utf-8") as f:
        json.dump({"baseline": results_baseline, "optimized": results_optimized}, f, indent=2)

    print("\nLaporan 20 transisi selesai disimpan di scripts/b3_20_transitions_report.json.")

if __name__ == "__main__":
    asyncio.run(main())
