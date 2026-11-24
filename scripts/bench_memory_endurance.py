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
PORT = 9233
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), "musick_iso_bench_mem_endurance")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)

def measure_pws_mb(target_pid):
    my_pid = os.getpid()
    cmd = f'Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object {{ ($_.Name -like "*Musick*") -or ($_.Name -like "*python*" -and $_.IDProcess -ne {my_pid}) }} | Measure-Object -Property WorkingSetPrivate -Sum | Select-Object -ExpandProperty Sum'
    res = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    try:
        total_bytes = int(res.stdout.strip())
        return round(total_bytes / (1024 * 1024), 2)
    except Exception:
        return 0.0

def count_processes():
    my_pid = os.getpid()
    cmd = f'Get-Process | Where-Object {{ ($_.Name -like "*Musick*") -or ($_.Name -like "*python*" -and $_.Id -ne {my_pid}) }} | Measure-Object | Select-Object -ExpandProperty Count'
    res = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    try:
        return int(res.stdout.strip())
    except Exception:
        return 0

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
    raise TimeoutError(f"Timeout ({timeout_sec}s) menunggu: {selector}")

async def run_memory_measurements():
    print("\n=== PENGUKURAN ANGGARAN MEMORI A / B / C / D (3 PENGULANGAN) ===")
    runs = []

    for run_idx in range(1, 4):
        print(f"\n--- Pengulangan #{run_idx} ---")
        run_data = {}

        env = os.environ.copy()
        env["MUSICK_USER_DATA"] = os.path.join(ISOLATED_USER_DATA, f"run_{run_idx}")
        os.makedirs(env["MUSICK_USER_DATA"], exist_ok=True)
        env["MUSICK_TEST_HARNESS"] = "1"

        proc = subprocess.Popen(
            [TARGET_EXE, f"--remote-debugging-port={PORT}", f"--user-data-dir={env['MUSICK_USER_DATA']}"],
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

            # Kondisi A: Startup idle, bridge belum aktif
            pws_a = measure_pws_mb(proc.pid)
            proc_a = count_processes()
            print(f"  Kondisi A (Startup Idle, Bridge Belum Aktif): {pws_a} MB ({proc_a} proses) [Batas <= 150 MB]")
            run_data["cond_a"] = {"pws_mb": pws_a, "proc_count": proc_a}

            # Kondisi B: Bridge aktif diam (setelah pencarian, tunggu 60 detik)
            await cdp_click(ws, "#nav-search", req_id)
            await cdp_wait_for(ws, "#input-search", req_id + 1)
            req_id += 2
            await set_input_value(ws, "#input-search", "Sheila on 7 Dan", req_id)
            await cdp_wait_for(ws, ".track-row-item", req_id + 1, timeout_sec=15.0)
            req_id += 2

            print("  Menunggu 60 detik diam (Kondisi B)...")
            await asyncio.sleep(60)
            pws_b = measure_pws_mb(proc.pid)
            proc_b = count_processes()
            print(f"  Kondisi B (Bridge Aktif Diam 60s): {pws_b} MB ({proc_b} proses) [Batas <= 200 MB]")
            run_data["cond_b"] = {"pws_mb": pws_b, "proc_count": proc_b}

            # Kondisi C: Pemutaran aktif
            req_id += 1
            await cdp_click(ws, ".track-row-item", req_id)
            # Tunggu 5 detik pemutaran berjalan
            await asyncio.sleep(5)
            pws_c = measure_pws_mb(proc.pid)
            proc_c = count_processes()
            print(f"  Kondisi C (Pemutaran Aktif): {pws_c} MB ({proc_c} proses) [Batas <= 250 MB]")
            run_data["cond_c"] = {"pws_mb": pws_c, "proc_count": proc_c}

            # Kondisi D: Antrean 500 lagu dirender
            req_id += 1
            make_500_tracks_expr = """
            (() => {
                const tracks = [];
                for (let i = 1; i <= 500; i++) {
                    tracks.push({
                        id: 'mock:track_' + i,
                        source: 'mock',
                        sourceId: 'track_' + i,
                        title: 'Trek Uji Antrean #' + i,
                        artist: 'Artis ' + i,
                        durationSec: 180,
                    });
                }
                window.__musickPlayerMachine.setQueue(tracks, 0, 'user_click');
                return true;
            })()
            """
            await cdp_eval(ws, make_500_tracks_expr, req_id)
            # Buka panel antrean
            req_id += 1
            await cdp_click(ws, "#btn-queue-toggle", req_id)
            await asyncio.sleep(3)
            pws_d = measure_pws_mb(proc.pid)
            proc_d = count_processes()
            print(f"  Kondisi D (Antrean 500 Lagu Dirender): {pws_d} MB ({proc_d} proses) [Batas <= 250 MB]")
            run_data["cond_d"] = {"pws_mb": pws_d, "proc_count": proc_d}

            runs.append(run_data)

        finally:
            if ws:
                await ws.close()
            if proc:
                try:
                    subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
                except Exception:
                    pass

    return runs

async def run_endurance_test():
    print("\n=== UJI KETAHANAN 30 LAGU BERTURUT-TURUT DENGAN PREFETCH AKTIF ===")
    with open("scripts/verified_songs_50.json", "r", encoding="utf-8") as f:
        catalog = json.load(f)

    # Ambil 30 lagu nyata
    test_tracks = catalog[:30]

    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = os.path.join(ISOLATED_USER_DATA, "endurance")
    os.makedirs(env["MUSICK_USER_DATA"], exist_ok=True)
    env["MUSICK_TEST_HARNESS"] = "1"

    proc = subprocess.Popen(
        [TARGET_EXE, f"--remote-debugging-port={PORT}", f"--user-data-dir={env['MUSICK_USER_DATA']}"],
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

        stats = {
            "total_songs": 30,
            "success_count": 0,
            "rate_limited_count": 0,
            "blocked_count": 0,
            "resolve_error_count": 0,
            "items": []
        }

        # Putar tiap lagu selama 4 detik, amati error/warning, lalu loncat ke lagu berikutnya
        for idx in range(30):
            req_id += 1
            await cdp_eval(ws, f"window.__musickPlayerMachine.playIndex({idx})", req_id)
            await asyncio.sleep(4.0)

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
            print(f"  [{idx+1}/30] {test_tracks[idx]['title']} -> Status: {current_status}, Hasil: {status_str}")
            stats["items"].append({
                "index": idx + 1,
                "title": test_tracks[idx]["title"],
                "status": current_status,
                "error": current_error,
            })

        print(f"\nHasil Sesi Ketahanan 30 Lagu:")
        print(f"  - Sukses: {stats['success_count']} / 30")
        print(f"  - RATE_LIMITED: {stats['rate_limited_count']}")
        print(f"  - BLOCKED: {stats['blocked_count']}")
        print(f"  - Galat Resolve: {stats['resolve_error_count']}")
        return stats

    finally:
        if ws:
            await ws.close()
        if proc:
            try:
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
            except Exception:
                pass

async def main():
    mem_runs = await run_memory_measurements()
    endurance_stats = await run_endurance_test()

    final_report = {
        "memory_prd_3_runs": mem_runs,
        "endurance_30_songs": endurance_stats
    }

    with open("scripts/memory_endurance_results.json", "w", encoding="utf-8") as f:
        json.dump(final_report, f, indent=2, ensure_ascii=False)

    print("\n[OK] Seluruh data memori & ketahanan tersimpan di scripts/memory_endurance_results.json")

if __name__ == "__main__":
    asyncio.run(main())
