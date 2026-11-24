import asyncio
import json
import os
import subprocess
import time
import urllib.request
import websockets
import tempfile

PORT = 9222
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), 'musick_iso_concurrency_test')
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

async def main():
    print("=== PENGUJIAN PREFETCH vs KLIK & PENCARIAN (B3-R Butir 4) ===")
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = ISOLATED_USER_DATA

    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(2.5)

    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json") as r:
            targets = json.loads(r.read().decode())
            ws_url = [t["webSocketDebuggerUrl"] for t in targets if t.get("type") == "page"][0]

        async with websockets.connect(ws_url, max_size=20*1024*1024) as ws:
            # 1. Baseline: Pencarian TANPA prefetch
            t0 = time.time()
            res_search_base = await cdp_eval(ws, """
                (async () => {
                    const t0 = performance.now();
                    const res = await window.musicApi.search('Sheila on 7');
                    return { elapsed: performance.now() - t0, count: res.tracks.length };
                })()
            """)
            print(f"1. Baseline Pencarian (Tanpa Prefetch): {res_search_base['elapsed']:.1f} ms (Hasil: {res_search_base['count']} lagu)")

            # 2. Baseline: Klik resolve TANPA prefetch
            track_id = "k1BfsO0mxWQ"
            res_click_base = await cdp_eval(ws, f"""
                (async () => {{
                    const t0 = performance.now();
                    const res = await window.musicApi.resolveStream('{track_id}');
                    return {{ elapsed: performance.now() - t0, url: res.url.slice(0, 40) }};
                }})()
            """)
            print(f"2. Baseline Klik Resolve (Tanpa Prefetch): {res_click_base['elapsed']:.1f} ms")

            # 3. Pengujian: Pencarian SAAT prefetch sedang berjalan di background
            # Jalankan prefetch pada lagu baru yang belum ada di cache
            new_prefetch_id = "5a0EkeqWNBs" # Dewa 19 - Aku Milikmu
            t0_test = time.time()
            res_search_during_prefetch = await cdp_eval(ws, f"""
                (async () => {{
                    // Panggil prefetch di background (jangan diawait)
                    const prefetchPromise = (window.musicApi.prefetchStream ? window.musicApi.prefetchStream('{new_prefetch_id}') : window.musicApi.resolveStream('{new_prefetch_id}')).catch(() => {{}});
                    
                    // Tunggu 300ms agar yt-dlp sudah in-flight
                    await new Promise(r => setTimeout(r, 300));
                    
                    // Sekarang tembakkan pencarian pengguna!
                    const t0_search = performance.now();
                    const s = await window.musicApi.search('dewa 19');
                    const search_elapsed = performance.now() - t0_search;
                    
                    await prefetchPromise;
                    return {{ search_elapsed, count: s.tracks.length }};
                }})()
            """)
            print(f"3. Pencarian SAAT Prefetch Berjalan: {res_search_during_prefetch['search_elapsed']:.1f} ms (Hasil: {res_search_during_prefetch['count']} lagu)")

            # 4. Pengujian: Klik Lagu Baru SAAT prefetch sedang berjalan di background
            prefetch_id_2 = "qrnJL6P-QqQ" # Tulus - Jatuh Suka
            click_id_2 = "JBVaZm6Iot8" # Dewa 19 - Roman Picisan
            res_click_during_prefetch = await cdp_eval(ws, f"""
                (async () => {{
                    // Panggil prefetch di background (jangan diawait)
                    const prefetchPromise = (window.musicApi.prefetchStream ? window.musicApi.prefetchStream('{prefetch_id_2}') : window.musicApi.resolveStream('{prefetch_id_2}')).catch(() => {{}});
                    
                    // Tunggu 300ms agar yt-dlp sudah in-flight di bridge
                    await new Promise(r => setTimeout(r, 300));
                    
                    // Sekarang pengguna mengklik lagu baru!
                    const t0_click = performance.now();
                    const res = await window.musicApi.resolveStream('{click_id_2}');
                    const click_elapsed = performance.now() - t0_click;
                    
                    await prefetchPromise;
                    return {{ click_elapsed, url: res.url.slice(0, 40) }};
                }})()
            """)
            print(f"4. Klik Lagu Baru SAAT Prefetch Berjalan: {res_click_during_prefetch['click_elapsed']:.1f} ms")

            # Simpan hasil ke file json
            report = {
                "search_baseline_ms": res_search_base['elapsed'],
                "click_baseline_ms": res_click_base['elapsed'],
                "search_during_prefetch_ms": res_search_during_prefetch['search_elapsed'],
                "click_during_prefetch_ms": res_click_during_prefetch['click_elapsed'],
                "search_delay_ms": res_search_during_prefetch['search_elapsed'] - res_search_base['elapsed'],
                "click_delay_ms": res_click_during_prefetch['click_elapsed'] - res_click_base['elapsed']
            }
            with open("scripts/prefetch_concurrency_impact.json", "w", encoding="utf-8") as f:
                json.dump(report, f, indent=2)

    finally:
        if proc.poll() is None:
            try:
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
            except Exception:
                proc.kill()

if __name__ == "__main__":
    asyncio.run(main())
