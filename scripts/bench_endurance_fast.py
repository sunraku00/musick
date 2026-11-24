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
PORT = 9236
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), "musick_iso_bench_endurance_fast")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)
OUTPUT_FILE = "scripts/endurance_30_results.json"

def measure_pws_mb(my_pid):
    cmd = f'Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object {{ ($_.Name -like "*Musick*") -or ($_.Name -like "*python*" -and $_.IDProcess -ne {my_pid}) }} | Measure-Object -Property WorkingSetPrivate -Sum | Select-Object -ExpandProperty Sum'
    res = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    try:
        total_bytes = int(res.stdout.strip())
        return round(total_bytes / (1024 * 1024), 2)
    except Exception:
        return 0.0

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

async def main():
    my_pid = os.getpid()
    with open("scripts/verified_songs_50.json", "r", encoding="utf-8") as f:
        catalog = json.load(f)

    test_tracks = catalog[:30]

    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = ISOLATED_USER_DATA
    env["MUSICK_TEST_HARNESS"] = "1"

    print(f"[Endurance] Memulai Musick v0.2.14 pada port CDP {PORT}...", flush=True)
    proc = subprocess.Popen(
        [TARGET_EXE, f"--remote-debugging-port={PORT}", f"--user-data-dir={ISOLATED_USER_DATA}"],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    ws = None
    try:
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

        ws = await websockets.connect(ws_url, max_size=20*1024*1024)
        await asyncio.sleep(2)
        req_id = 1

        # Siapkan antrean 30 lagu
        q_tracks = []
        for s in test_tracks:
            q_tracks.append({
                "id": f"ytmusic:{s['id']}",
                "source": "ytmusic",
                "sourceId": s["id"],
                "title": s["title"],
                "artist": s["artist"],
                "artists": [{"id": f"ytmusic:{s['artist']}", "name": s["artist"]}],
                "durationSec": s["sec"],
            })

        req_id += 1
        set_queue_expr = f"""
        (() => {{
            window.__musickPlayerMachine.setQueue({json.dumps(q_tracks)}, 0, 'user_click');
            return true;
        }})()
        """
        await cdp_eval(ws, set_queue_expr, req_id)
        await asyncio.sleep(2.0)

        mem_initial_mb = measure_pws_mb(my_pid)
        print(f"[Endurance] Memori Awal (Sebelum sesi 30 lagu): {mem_initial_mb} MB", flush=True)

        stats = {
            "total_songs": 30,
            "success_count": 0,
            "rate_limited_count": 0,
            "blocked_count": 0,
            "resolve_error_count": 0,
            "mem_initial_mb": mem_initial_mb,
            "mem_final_mb": None,
            "items": []
        }

        # Putar 30 lagu dengan seek ke 40 detik terakhir
        for idx in range(30):
            req_id += 1
            await cdp_eval(ws, f"window.__musickPlayerMachine.playIndex({idx})", req_id)

            dur_sec = test_tracks[idx].get("sec", 180)
            seek_pos = max(5, dur_sec - 40)

            # Tunggu 1.5s lalu seek ke 40 detik terakhir
            await asyncio.sleep(1.5)
            req_id += 1
            await cdp_eval(ws, f"window.__musickPlayerMachine.seek({seek_pos})", req_id)

            # Biarkan audio memutar selama 3 detik
            await asyncio.sleep(3.0)

            req_id += 1
            current_status = await cdp_eval(ws, "window.__musickPlayerMachine.getState().status", req_id)
            current_error = await cdp_eval(ws, "window.__musickPlayerMachine.getState().error", req_id + 1)
            req_id += 2

            err_code = current_error.get("code") if current_error else None
            err_msg = current_error.get("message") if current_error else None

            is_rate_limit = (err_code == "RATE_LIMITED" or (err_msg and "rate limit" in err_msg.lower()))
            is_blocked = (err_code == "BOT_BLOCKED" or (err_msg and "blocked" in err_msg.lower()))
            is_resolve_err = (current_status == "error" or err_code in ("TIMEOUT", "NETWORK", "UNAVAILABLE"))

            if is_rate_limit:
                stats["rate_limited_count"] += 1
            if is_blocked:
                stats["blocked_count"] += 1
            if is_resolve_err and not (is_rate_limit or is_blocked):
                stats["resolve_error_count"] += 1
            if not is_rate_limit and not is_blocked and not is_resolve_err:
                stats["success_count"] += 1

            status_str = "OK" if not current_error else f"ERR: {err_code}"
            print(f"[{idx+1:02d}/30] {test_tracks[idx]['title'][:25]} -> Status: {current_status} | {status_str}", flush=True)

            stats["items"].append({
                "index": idx + 1,
                "title": test_tracks[idx]["title"],
                "status": current_status,
                "error": current_error,
            })

        mem_final_mb = measure_pws_mb(my_pid)
        stats["mem_final_mb"] = mem_final_mb
        mem_diff_mb = round(mem_final_mb - mem_initial_mb, 2)

        print(f"\n[Endurance] Selesai 30 Lagu!")
        print(f"  - Sukses: {stats['success_count']} / 30")
        print(f"  - RATE_LIMITED: {stats['rate_limited_count']}")
        print(f"  - BLOCKED: {stats['blocked_count']}")
        print(f"  - Galat Resolve: {stats['resolve_error_count']}")
        print(f"  - Memori Awal: {mem_initial_mb} MB")
        print(f"  - Memori Akhir: {mem_final_mb} MB (Delta: {mem_diff_mb:+} MB)")

        with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
            json.dump(stats, f, indent=2, ensure_ascii=False)

    finally:
        if ws:
            await ws.close()
        if proc:
            try:
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
            except Exception:
                pass

if __name__ == "__main__":
    asyncio.run(main())
