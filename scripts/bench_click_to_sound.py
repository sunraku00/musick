import asyncio
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9231
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), "musick_iso_bench_click_sound")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)

# 20 Kueri Lagu Musik Nyata dari Musisi Populer Indonesia
QUERIES = [
    {"query": "Sheila On 7 Melompat Lebih Tinggi", "expected": "Melompat Lebih Tinggi"},
    {"query": "Sheila On 7 Bobrok", "expected": "Bobrok"},
    {"query": "Sheila On 7 Pemuja Rahasia", "expected": "Pemuja Rahasia"},
    {"query": "Sheila On 7 My Lovely", "expected": "My Lovely"},
    {"query": "Sheila On 7 Selamat Datang", "expected": "Selamat Datang"},
    {"query": "Sheila On 7 Selamat Tidur", "expected": "Selamat Tidur"},
    {"query": "Sheila On 7 Ambilkan Bulan", "expected": "Ambilkan Bulan"},
    {"query": "Dewa 19 Separuh Nafas", "expected": "Separuh Nafas"},
    {"query": "Dewa 19 Kosong", "expected": "Kosong"},
    {"query": "Dewa 19 Masihkah Ada", "expected": "Masihkah Ada"},
    {"query": "Dewa 19 Aku Milikmu", "expected": "Aku Milikmu"},
    {"query": "Tulus Hati Hati di Jalan", "expected": "Hati-Hati di Jalan"},
    {"query": "Tulus Teh Hijau", "expected": "Teh Hijau"},
    {"query": "Tulus Jatuh Suka", "expected": "Jatuh Suka"},
    {"query": "Noah Separuh Aku", "expected": "Separuh Aku"},
    {"query": "Noah Yang Terdalam", "expected": "Yang Terdalam"},
    {"query": "Hindia Evaluasi", "expected": "Evaluasi"},
    {"query": "Pamungkas Outro I", "expected": "Outro I"},
    {"query": "Maliq Essentials Ombak Utara", "expected": "Ombak Utara"},
    {"query": "Fiersa Besari Daftar Orang Hilang", "expected": "Daftar Orang Hilang"},
]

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
    raise TimeoutError(f"Timeout ({timeout_sec}s) menunggu elemen: {selector}. Body: {body_text}")

async def main():
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = ISOLATED_USER_DATA
    env["MUSICK_TEST_HARNESS"] = "1"

    print(f"[Benchmark] Memulai Musick v0.2.13 pada port CDP {PORT} (Profil terisolasi: {ISOLATED_USER_DATA})...")
    proc = subprocess.Popen(
        [TARGET_EXE, f"--remote-debugging-port={PORT}", f"--user-data-dir={ISOLATED_USER_DATA}"],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    ws = None
    try:
        # Tunggu WebSocket CDP siap
        t0 = time.time()
        ws_url = None
        while time.time() - t0 < 15:
            try:
                req = urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json", timeout=2)
                tabs = json.loads(req.read().decode())
                for tab in tabs:
                    if tab.get("type") == "page" and "webSocketDebuggerUrl" in tab:
                        ws_url = tab["webSocketDebuggerUrl"]
                        break
                if ws_url:
                    break
            except Exception:
                time.sleep(0.5)

        if not ws_url:
            raise RuntimeError("Gagal mendapatkan endpoint CDP WebSocket dalam 15s")

        print(f"[Benchmark] Terhubung ke CDP: {ws_url}")
        ws = await websockets.connect(ws_url, max_size=20*1024*1024)

        # Tunggu UI render
        await asyncio.sleep(2)
        req_id = 1

        # Arahkan ke halaman Pencarian
        await cdp_click(ws, "#nav-search", req_id)
        await cdp_wait_for(ws, "#input-search", req_id + 1)
        req_id += 2

        results = []
        print(f"[Benchmark] Mengukur 20 lagu musik nyata dengan jeda >= 20 detik antar pengukuran...")

        for idx, item in enumerate(QUERIES, 1):
            query = item["query"]
            expected = item["expected"]
            print(f"\n--- [{idx}/20] Kueri: '{query}' ---")

            # 1. Bersihkan cache stream
            req_id += 1
            await cdp_eval(ws, "window.musicApi.clearStreamCache()", req_id)

            # 2. Reset timing recorder
            req_id += 1
            await cdp_eval(ws, "window.__lastPlaybackTiming = null; window.__clickTimestamp = null;", req_id)

            # 3. Ketikkan kueri ke kolom pencarian
            req_id += 1
            await set_input_value(ws, "#input-search", query, req_id)

            # 4. Tunggu hasil pencarian muncul
            req_id += 1
            try:
                await cdp_wait_for(ws, ".track-row-item", req_id, timeout_sec=15.0)
            except TimeoutError:
                print(f"  [TIMEOUT] Hasil pencarian '{query}' tidak muncul dalam 15s")
                results.append({
                    "index": idx,
                    "query": query,
                    "status": "SEARCH_TIMEOUT",
                })
                continue

            # 5. Rekam timestamp tepat sebelum klik dan klik baris lagu pertama
            req_id += 1
            click_expr = """
            (() => {
                const row = document.querySelector('.track-row-item');
                if (!row) return false;
                window.__clickTimestamp = performance.now();
                row.click();
                return true;
            })()
            """
            t_click_start = time.time()
            await cdp_eval(ws, click_expr, req_id)

            # 6. Tunggu hingga timing playback berbunyi (audio playing event)
            timing_data = None
            while time.time() - t_click_start < 25:
                req_id += 1
                poll_res = await cdp_eval(ws, "window.__lastPlaybackTiming", req_id)
                if poll_res and poll_res.get("totalClickToSoundMs"):
                    timing_data = poll_res
                    break
                await asyncio.sleep(0.1)

            if not timing_data:
                print(f"  [TIMEOUT] Lagu '{query}' gagal berbunyi dalam 25 detik!")
                results.append({
                    "index": idx,
                    "query": query,
                    "status": "TIMEOUT",
                    "totalClickToSoundMs": None,
                })
            else:
                total_ms = timing_data.get("totalClickToSoundMs", 0)
                queue_wait_ms = timing_data.get("bridgeQueueWaitMs", 0)
                extract_ms = timing_data.get("extractMs", 0)
                attach_ms = timing_data.get("attachMs", 0)
                sound_start_ms = timing_data.get("soundStartMs", 0)
                from_cache = timing_data.get("fromCache", False)
                video_id = timing_data.get("videoId", "")

                print(f"  [SUKSES] Total Klik->Bunyi: {total_ms} ms (videoId: {video_id})")
                print(f"    - Antre Bridge: {queue_wait_ms} ms")
                print(f"    - Ekstraksi yt-dlp: {extract_ms} ms")
                print(f"    - Pemasangan Audio: {attach_ms} ms")
                print(f"    - Mulai Berbunyi: {sound_start_ms} ms")
                print(f"    - Dari Cache: {from_cache}")

                results.append({
                    "index": idx,
                    "query": query,
                    "videoId": video_id,
                    "status": "OK",
                    "totalClickToSoundMs": total_ms,
                    "bridgeQueueWaitMs": queue_wait_ms,
                    "extractMs": extract_ms,
                    "attachMs": attach_ms,
                    "soundStartMs": sound_start_ms,
                    "fromCache": from_cache,
                })

            # 7. Jeda pemutaran
            req_id += 1
            await cdp_eval(ws, "document.querySelector('#musick-audio-engine')?.pause()", req_id)

            # 8. Jeda >= 20 detik antar pengukuran
            if idx < len(QUERIES):
                print(f"  [Jeda Dingin] Menunggu 20 detik sebelum pengujian berikutnya...")
                await asyncio.sleep(20)

        # Hitung ringkasan statistik
        ok_results = [r for r in results if r.get("status") == "OK"]
        if ok_results:
            totals = [r["totalClickToSoundMs"] for r in ok_results]
            totals.sort()
            avg = sum(totals) / len(totals)
            med = totals[len(totals) // 2]
            p95_idx = int(len(totals) * 0.95)
            p95 = totals[p95_idx] if p95_idx < len(totals) else totals[-1]
            min_val = totals[0]
            max_val = totals[-1]

            summary = {
                "total_count": len(results),
                "ok_count": len(ok_results),
                "timeout_count": len(results) - len(ok_results),
                "distribution_ms": {
                    "avg": round(avg, 1),
                    "median": med,
                    "p95": p95,
                    "min": min_val,
                    "max": max_val,
                },
                "breakdown_avg_ms": {
                    "bridgeQueueWaitMs": round(sum(r["bridgeQueueWaitMs"] for r in ok_results) / len(ok_results), 1),
                    "extractMs": round(sum(r["extractMs"] for r in ok_results) / len(ok_results), 1),
                    "attachMs": round(sum(r["attachMs"] for r in ok_results) / len(ok_results), 1),
                    "soundStartMs": round(sum(r["soundStartMs"] for r in ok_results) / len(ok_results), 1),
                },
                "items": results
            }
            with open("scripts/click_to_sound_20_results.json", "w", encoding="utf-8") as f:
                json.dump(summary, f, indent=2, ensure_ascii=False)
            print("\n=== RINGKASAN KLIK -> BUNYI 20 LAGU NYATA ===")
            print(json.dumps(summary["distribution_ms"], indent=2))
            print("Breakdown Rata-rata:", json.dumps(summary["breakdown_avg_ms"], indent=2))

    finally:
        if ws:
            await ws.close()
        if proc:
            print(f"[Cleanup] Mematikan proses Musick PID {proc.pid}...")
            try:
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
            except Exception:
                pass

if __name__ == "__main__":
    asyncio.run(main())
