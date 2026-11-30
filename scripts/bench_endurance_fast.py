import asyncio
import json
import os
import shutil
import subprocess
import tempfile
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9236
OUTPUT_FILE = "scripts/endurance_30_results.json"


def measure_pws_mb(my_pid):
    cmd = (
        f'Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | '
        f'Where-Object {{ ($_.Name -like "*Musick*") -or ($_.Name -like "*python*" -and $_.IDProcess -ne {my_pid}) }} | '
        f'Measure-Object -Property WorkingSetPrivate -Sum | Select-Object -ExpandProperty Sum'
    )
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
            "returnByValue": True,
        },
    }
    await ws.send(json.dumps(msg))
    while True:
        resp = json.loads(await ws.recv())
        if resp.get("id") == req_id:
            res = resp.get("result", {})
            if "exceptionDetails" in res:
                raise RuntimeError(f"CDP Exception: {res['exceptionDetails']}")
            return res.get("result", {}).get("value")


async def wait_audio_playing(ws, req_id, timeout_sec=20.0):
    t0 = time.time()
    expr = """
    (() => {
        const st = window.__musickPlayerMachine?.getState();
        const audio = document.getElementById('musick-audio-engine');
        return {
            status: st?.status || 'idle',
            error: st?.error || null,
            currentTime: audio ? audio.currentTime : 0,
            audioDuration: (audio && Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (st?.durationSec || 0),
            playing: Boolean(st?.status === 'playing' && audio && !audio.paused && audio.readyState >= 3 && audio.currentTime > 0.1),
        };
    })()
    """
    last_info = None
    while time.time() - t0 < timeout_sec:
        req_id += 1
        last_info = await cdp_eval(ws, expr, req_id)
        if last_info and last_info.get("playing"):
            return True, last_info, req_id
        if last_info and last_info.get("status") == "error":
            return False, last_info, req_id
        await asyncio.sleep(0.25)
    return False, last_info, req_id


async def main():
    my_pid = os.getpid()
    with open("scripts/verified_songs_50.json", "r", encoding="utf-8") as f:
        test_tracks = json.load(f)[:30]

    isolated_user_data = tempfile.mkdtemp(prefix="musick_iso_bench_endurance_")
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = isolated_user_data
    env["MUSICK_TEST_HARNESS"] = "1"

    print(f"[Endurance] Memulai Musick pada port CDP {PORT}...", flush=True)
    proc = subprocess.Popen(
        [TARGET_EXE, f"--remote-debugging-port={PORT}", f"--user-data-dir={isolated_user_data}"],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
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

        if not ws_url:
            raise RuntimeError("Gagal mendapatkan endpoint CDP WebSocket dalam 15s")

        ws = await websockets.connect(ws_url, max_size=20 * 1024 * 1024)
        await asyncio.sleep(2)
        req_id = 1

        q_tracks = [
            {
                "id": f"ytmusic:{s['id']}",
                "source": "ytmusic",
                "sourceId": s["id"],
                "title": s["title"],
                "artist": s["artist"],
                "artists": [{"id": f"ytmusic:{s['artist']}", "name": s["artist"]}],
                "durationSec": s["sec"],
            }
            for s in test_tracks
        ]

        req_id += 1
        await cdp_eval(
            ws,
            f"(() => {{ window.__musickPlayerMachine.setQueue({json.dumps(q_tracks)}, 0, 'user_click'); return true; }})()",
            req_id,
        )

        # Pastikan lagu pertama benar-benar sudah aktif sebelum ukur memori awal
        _, _, req_id = await wait_audio_playing(ws, req_id, timeout_sec=20.0)
        mem_initial_mb = measure_pws_mb(my_pid)
        print(f"[Endurance] Memori Awal: {mem_initial_mb} MB", flush=True)

        stats = {
            "total_songs": 30,
            "success_count": 0,
            "rate_limited_count": 0,
            "blocked_count": 0,
            "resolve_error_count": 0,
            "mem_initial_mb": mem_initial_mb,
            "mem_final_mb": None,
            "items": [],
        }

        for idx in range(30):
            if idx > 0:
                req_id += 1
                await cdp_eval(ws, f"window.__musickPlayerMachine.playIndex({idx})", req_id)

            started_ok, info_before_seek, req_id = await wait_audio_playing(ws, req_id, timeout_sec=20.0)
            dur_sec = float((info_before_seek or {}).get("audioDuration") or test_tracks[idx].get("sec", 180))
            seek_pos = round(max(5.0, dur_sec - 40.0), 1)
            advanced_after_seek = False
            final_info = info_before_seek

            if started_ok:
                req_id += 1
                await cdp_eval(ws, f"window.__musickPlayerMachine.seek({seek_pos})", req_id)
                t_seek = time.time()
                while time.time() - t_seek < 6.0:
                    req_id += 1
                    final_info = await cdp_eval(
                        ws,
                        """(() => {
                            const st = window.__musickPlayerMachine?.getState();
                            const audio = document.getElementById('musick-audio-engine');
                            return {
                                status: st?.status || 'idle',
                                error: st?.error || null,
                                currentTime: audio ? audio.currentTime : 0,
                                paused: audio ? audio.paused : true,
                            };
                        })()""",
                        req_id,
                    )
                    if (
                        final_info
                        and final_info.get("status") == "playing"
                        and not final_info.get("paused")
                        and final_info.get("currentTime", 0) >= seek_pos + 1.5
                    ):
                        advanced_after_seek = True
                        break
                    if final_info and final_info.get("status") == "error":
                        break
                    await asyncio.sleep(0.3)

            current_status = final_info.get("status") if final_info else "timeout"
            current_error = final_info.get("error") if final_info else {"code": "TIMEOUT", "message": "Audio tidak kunjung berbunyi"}
            err_code = current_error.get("code") if current_error else None
            err_msg = current_error.get("message") if current_error else None

            is_rate_limit = err_code == "RATE_LIMITED" or (err_msg and "rate limit" in err_msg.lower())
            is_blocked = err_code in ("BLOCKED", "BOT_BLOCKED") or (err_msg and "blocked" in err_msg.lower())
            truly_ok = bool(started_ok and advanced_after_seek and current_status == "playing" and not current_error)

            if is_rate_limit:
                stats["rate_limited_count"] += 1
            elif is_blocked:
                stats["blocked_count"] += 1
            elif truly_ok:
                stats["success_count"] += 1
            else:
                stats["resolve_error_count"] += 1

            status_str = "OK" if truly_ok else f"FAIL ({err_code or current_status})"
            print(f"[{idx+1:02d}/30] {test_tracks[idx]['title'][:25]} -> {status_str}", flush=True)

            stats["items"].append({
                "index": idx + 1,
                "title": test_tracks[idx]["title"],
                "status": current_status,
                "verified_audio_advancing": truly_ok,
                "error": current_error,
            })

        mem_final_mb = measure_pws_mb(my_pid)
        stats["mem_final_mb"] = mem_final_mb
        mem_diff_mb = round(mem_final_mb - mem_initial_mb, 2)

        print(f"\n[Endurance] Selesai 30 Lagu! Sukses={stats['success_count']}/30, MemDelta={mem_diff_mb:+} MB")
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
        shutil.rmtree(isolated_user_data, ignore_errors=True)


if __name__ == "__main__":
    asyncio.run(main())
