import argparse
import asyncio
import json
import os
import shutil
import subprocess
import tempfile
import time
import urllib.request
import websockets

DEFAULT_EXE = r"D:\test-install-musick\Musick.exe"
CATALOG_FILE = "scripts/verified_songs_50.json"


async def cdp_eval(ws, expr, req_id, timeout=30.0):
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
        resp = json.loads(await asyncio.wait_for(ws.recv(), timeout=timeout))
        if resp.get("id") == req_id:
            res = resp.get("result", {})
            if "exceptionDetails" in res:
                raise RuntimeError(f"CDP Exception: {res['exceptionDetails']}")
            return res.get("result", {}).get("value")


async def wait_until_truly_playing(ws, req_id, timeout_sec=22.0):
    t0 = time.time()
    check_expr = """
    (() => {
        const st = window.__musickPlayerMachine?.getState();
        const audio = document.getElementById('musick-audio-engine');
        return {
            status: st?.status || 'idle',
            error: st?.error || null,
            audioDuration: (audio && Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (st?.durationSec || 0),
            trulyPlaying: Boolean(
                st?.status === 'playing' &&
                audio &&
                !audio.paused &&
                audio.readyState >= 3 &&
                audio.currentTime > 0.1
            ),
        };
    })()
    """
    while time.time() - t0 < timeout_sec:
        req_id += 1
        info = await cdp_eval(ws, check_expr, req_id)
        if info and info.get("trulyPlaying"):
            return True, info, req_id
        if info and info.get("status") == "error":
            return False, info, req_id
        await asyncio.sleep(0.25)
    return False, None, req_id


async def run_series(ws, tracks_subset, condition_name, is_prefetch, use_seek, count, req_id):
    print(f"\n>>> MULAI: {condition_name} ({count} transisi, seek={use_seek}) <<<", flush=True)

    req_id += 1
    await cdp_eval(ws, "window.musicApi.clearStreamCache()", req_id)

    req_id += 1
    await cdp_eval(ws, f"window.__disablePrefetchForBenchmark = {json.dumps(not is_prefetch)};", req_id)

    queue_tracks = [
        {
            "id": f"ytmusic:{s['id']}",
            "source": "ytmusic",
            "sourceId": s["id"],
            "title": s["title"],
            "artist": s["artist"],
            "artists": [{"id": f"ytmusic:{s['artist']}", "name": s["artist"]}],
            "durationSec": s["sec"],
        }
        for s in tracks_subset[: count + 1]
    ]

    req_id += 1
    set_queue_expr = f"""
    (() => {{
        window.__lastTransitionLatencyMs = null;
        window.__lastPrefetchStats = null;
        window.__lastEndedTimestamp = null;
        window.__lastPlaybackTiming = null;
        window.__musickPlayerMachine.setQueue({json.dumps(queue_tracks)}, 0, 'user_click');
        return true;
    }})()
    """
    await cdp_eval(ws, set_queue_expr, req_id)

    transitions = []

    for t_idx in range(count):
        current_track = queue_tracks[t_idx]
        next_track = queue_tracks[t_idx + 1]
        dur_sec = current_track.get("durationSec", 180)

        req_id += 1
        await cdp_eval(ws, "window.__lastPrefetchStats = null; true;", req_id)

        ok_play, play_info, req_id = await wait_until_truly_playing(ws, req_id, timeout_sec=22.0)
        if not ok_play:
            err_detail = play_info.get("error") if play_info else "START_TIMEOUT"
            transitions.append({
                "trans_index": t_idx + 1,
                "from_track": current_track["title"],
                "to_track": next_track["title"],
                "status": "START_FAILED",
                "error": err_detail,
                "cache_hit": False,
                "prefetch_trigger_sec": None,
                "prefetch_duration_ms": None,
                "transition_latency_ms": None,
            })
            print(f"[{t_idx+1:02d}/{count}] START_FAILED pada '{current_track['title']}': {err_detail}", flush=True)
            req_id += 1
            await cdp_eval(ws, f"window.__musickPlayerMachine.playIndex({t_idx + 1})", req_id)
            continue

        real_dur = float(play_info.get("audioDuration") or dur_sec)
        prefetch_triggered_at = None
        prefetch_duration = None

        if use_seek:
            seek_50s = round(max(5.0, real_dur - 50.0), 1)
            req_id += 1
            await cdp_eval(ws, f"window.__musickPlayerMachine.seek({seek_50s})", req_id)

            t_wait_trig = time.time()
            wait_window = 6.0 if is_prefetch else 1.5
            while time.time() - t_wait_trig < wait_window:
                req_id += 1
                p_stats = await cdp_eval(ws, "window.__lastPrefetchStats", req_id)
                if p_stats and p_stats.get("videoId") == next_track["sourceId"]:
                    prefetch_triggered_at = p_stats.get("triggerSec")
                    prefetch_duration = p_stats.get("prefetchDurationMs")
                    break
                await asyncio.sleep(0.3)

            near_end = round(max(seek_50s + 2.0, real_dur - 3.5), 1)
            req_id += 1
            await cdp_eval(ws, f"window.__musickPlayerMachine.seek({near_end})", req_id)
            max_wait_trans = 22.0
        else:
            max_wait_trans = real_dur + 35.0

        t_wait_trans = time.time()
        trans_latency = None
        is_cache_hit = False

        while time.time() - t_wait_trans < max_wait_trans:
            if not use_seek and not prefetch_triggered_at:
                req_id += 1
                p_stats = await cdp_eval(ws, "window.__lastPrefetchStats", req_id)
                if p_stats and p_stats.get("videoId") == next_track["sourceId"]:
                    prefetch_triggered_at = p_stats.get("triggerSec")
                    prefetch_duration = p_stats.get("prefetchDurationMs")

            req_id += 1
            curr_idx = await cdp_eval(ws, "window.__musickPlayerMachine.getState().currentIndex", req_id)
            req_id += 1
            last_timing = await cdp_eval(ws, "window.__lastPlaybackTiming", req_id)

            if (
                curr_idx == t_idx + 1
                and last_timing
                and last_timing.get("videoId") == next_track["sourceId"]
            ):
                trans_latency = last_timing.get("transitionLatencyMs")
                is_cache_hit = bool(last_timing.get("fromCache", False))
                break
            await asyncio.sleep(0.3 if use_seek else 0.5)

        if trans_latency is None:
            transitions.append({
                "trans_index": t_idx + 1,
                "from_track": current_track["title"],
                "to_track": next_track["title"],
                "status": "TIMEOUT",
                "cache_hit": False,
                "prefetch_trigger_sec": prefetch_triggered_at,
                "prefetch_duration_ms": prefetch_duration,
                "transition_latency_ms": None,
            })
            print(f"[{t_idx+1:02d}/{count}] TIMEOUT pindah ke '{next_track['title']}'", flush=True)
        else:
            transitions.append({
                "trans_index": t_idx + 1,
                "from_track": current_track["title"],
                "to_track": next_track["title"],
                "status": "OK",
                "cache_hit": is_cache_hit,
                "prefetch_trigger_sec": prefetch_triggered_at,
                "prefetch_duration_ms": prefetch_duration,
                "transition_latency_ms": trans_latency,
            })
            print(
                f"[{t_idx+1:02d}/{count}] {current_track['title'][:20]} -> {next_track['title'][:20]} "
                f"| Latensi: {trans_latency} ms | CacheHit: {is_cache_hit} | Prefetch: {prefetch_duration} ms",
                flush=True,
            )

    ok_trans = [t for t in transitions if t["status"] == "OK" and t["transition_latency_ms"] is not None]
    summary = {
        "condition": condition_name,
        "use_seek": use_seek,
        "total_transitions": len(transitions),
        "ok_transitions": len(ok_trans),
        "timeout_or_failed_transitions": len(transitions) - len(ok_trans),
        "cache_hit_ratio": (sum(1 for t in ok_trans if t["cache_hit"]) / len(ok_trans)) if ok_trans else 0.0,
        "latency_ms": None,
        "items": transitions,
    }
    if ok_trans:
        lats = sorted(t["transition_latency_ms"] for t in ok_trans)
        p95_idx = min(len(lats) - 1, int(len(lats) * 0.95))
        summary["latency_ms"] = {
            "avg": round(sum(lats) / len(lats), 1),
            "median": lats[len(lats) // 2],
            "p95": lats[p95_idx],
            "min": lats[0],
            "max": lats[-1],
        }
    return summary, req_id


async def main():
    parser = argparse.ArgumentParser(description="Benchmark transisi lagu Musick (tanpa angka fallback)")
    parser.add_argument("--mode", choices=["seek", "natural"], default="seek")
    parser.add_argument("--count", type=int, default=20)
    parser.add_argument("--port", type=int, default=9235)
    parser.add_argument("--exe", default=DEFAULT_EXE)
    parser.add_argument("--output", default=None)
    args = parser.parse_args()

    use_seek = args.mode == "seek"
    output_file = args.output or (
        f"scripts/transition_seek_{args.count}_results.json"
        if use_seek
        else f"scripts/transition_natural_{args.count}_results.json"
    )

    with open(CATALOG_FILE, "r", encoding="utf-8") as f:
        all_songs = sorted(json.load(f), key=lambda x: x["sec"])

    needed = args.count + 1
    set_a = all_songs[0:needed]
    set_b = all_songs[needed : needed * 2]

    isolated_user_data = tempfile.mkdtemp(prefix=f"musick_iso_bench_{args.mode}_")
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = isolated_user_data
    env["MUSICK_TEST_HARNESS"] = "1"

    proc = subprocess.Popen(
        [args.exe, f"--remote-debugging-port={args.port}", f"--user-data-dir={isolated_user_data}"],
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
                req = urllib.request.urlopen(f"http://127.0.0.1:{args.port}/json", timeout=2)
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

        label = "Pakai Seek sisa <=60s" if use_seek else "Alami Penuh Tanpa Seek"
        summary_base, req_id = await run_series(
            ws, set_a, f"BASELINE (Tanpa Prefetch - {label})", False, use_seek, args.count, req_id
        )
        summary_pref, req_id = await run_series(
            ws, set_b, f"PREFETCH (B3 Aktif - {label})", True, use_seek, args.count, req_id
        )

        key_suffix = "seek" if use_seek else "natural_no_seek"
        all_results = {
            f"baseline_{key_suffix}": summary_base,
            f"prefetch_{key_suffix}": summary_pref,
        }
        with open(output_file, "w", encoding="utf-8") as f:
            json.dump(all_results, f, indent=2, ensure_ascii=False)
        print(f"\n[OK] Hasil benchmark tersimpan di {output_file}", flush=True)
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
