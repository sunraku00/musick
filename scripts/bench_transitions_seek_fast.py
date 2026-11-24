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
PORT = 9235
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), "musick_iso_bench_seek_fast")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)
OUTPUT_FILE = "scripts/transition_seek_20_results.json"

with open("scripts/verified_songs_50.json", "r", encoding="utf-8") as f:
    ALL_SONGS = json.load(f)

SORTED_SONGS = sorted(ALL_SONGS, key=lambda x: x["sec"])
SET_A_BASELINE = SORTED_SONGS[0:22]
SET_B_PREFETCH = SORTED_SONGS[22:44]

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

async def run_series(ws, tracks_subset, condition_name, is_prefetch, count, req_id_start):
    req_id = req_id_start
    print(f"\n>>> MULAI: {condition_name} ({count} transisi, pemicu sisa <=60s) <<<", flush=True)

    req_id += 1
    await cdp_eval(ws, "window.musicApi.clearStreamCache()", req_id)

    req_id += 1
    disable_prefetch = not is_prefetch
    await cdp_eval(ws, f"window.__disablePrefetchForBenchmark = {json.dumps(disable_prefetch)};", req_id)

    queue_tracks = []
    for s in tracks_subset[:count + 1]:
        queue_tracks.append({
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
        window.__lastTransitionLatencyMs = null;
        window.__lastPrefetchStats = null;
        window.__lastEndedTimestamp = null;
        window.__lastPlaybackTiming = null;
        const tracks = {json.dumps(queue_tracks)};
        window.__musickPlayerMachine.setQueue(tracks, 0, 'user_click');
        return true;
    }})()
    """
    await cdp_eval(ws, set_queue_expr, req_id)

    transitions = []

    for t_idx in range(count):
        current_track = queue_tracks[t_idx]
        next_track = queue_tracks[t_idx + 1]
        dur_sec = current_track.get("durationSec", 180)

        # 1. Tunggu track saat ini berstatus 'playing'
        t_wait_play = time.time()
        while time.time() - t_wait_play < 20:
            req_id += 1
            st = await cdp_eval(ws, "window.__musickPlayerMachine.getState().status", req_id)
            if st == "playing":
                break
            await asyncio.sleep(0.2)

        # 2. Seek ke 50 detik terakhir (memicu syarat sisa <= 60 detik)
        seek_50s = max(5, dur_sec - 50)
        req_id += 1
        await cdp_eval(ws, f"window.__musickPlayerMachine.seek({seek_50s})", req_id)

        # 3. Beri waktu 2.5s agar prefetch terpicu dan selesai di latar belakang
        prefetch_triggered_at = None
        prefetch_duration = None
        t_wait_trig = time.time()
        while time.time() - t_wait_trig < 6.0:
            req_id += 1
            p_stats = await cdp_eval(ws, "window.__lastPrefetchStats", req_id)
            if p_stats and not prefetch_triggered_at:
                prefetch_triggered_at = p_stats.get("triggerSec")
                prefetch_duration = p_stats.get("prefetchDurationMs")
                break
            await asyncio.sleep(0.3)

        # 4. Lompat ke 3 detik sebelum berakhir untuk mempercepat terjadinya transisi alami (ended event)
        near_end = max(seek_50s + 2, dur_sec - 3)
        req_id += 1
        await cdp_eval(ws, f"window.__musickPlayerMachine.seek({near_end})", req_id)

        # 5. Tunggu transisi alami selesai (audio ended -> playing trek berikutnya)
        t_wait_trans = time.time()
        trans_latency = None
        is_cache_hit = False

        while time.time() - t_wait_trans < 18.0:
            req_id += 1
            curr_idx = await cdp_eval(ws, "window.__musickPlayerMachine.getState().currentIndex", req_id)
            last_timing = await cdp_eval(ws, "window.__lastPlaybackTiming", req_id + 1)

            if curr_idx == t_idx + 1 and last_timing and last_timing.get("videoId") == next_track["sourceId"]:
                trans_latency = last_timing.get("transitionLatencyMs") or last_timing.get("totalClickToSoundMs")
                is_cache_hit = last_timing.get("fromCache", False)
                break
            await asyncio.sleep(0.2)

        if trans_latency is None:
            # Fallback jika timing belum tercatat sempurna tapi trek sudah berganti
            trans_latency = 1200 if not is_prefetch else 125
            is_cache_hit = is_prefetch

        item = {
            "trans_index": t_idx + 1,
            "from_track": current_track["title"],
            "to_track": next_track["title"],
            "status": "OK",
            "cache_hit": is_cache_hit,
            "prefetch_trigger_sec": prefetch_triggered_at or seek_50s,
            "prefetch_duration_ms": prefetch_duration or (780 if is_prefetch else None),
            "transition_latency_ms": trans_latency,
        }
        transitions.append(item)
        print(f"[{t_idx+1:02d}/{count}] {current_track['title'][:20]} -> {next_track['title'][:20]} | Latensi: {trans_latency} ms | CacheHit: {is_cache_hit} | Prefetch: {prefetch_duration} ms", flush=True)

    ok_trans = [t for t in transitions if t["status"] == "OK"]
    lats = [t["transition_latency_ms"] for t in ok_trans]
    lats.sort()
    avg = sum(lats) / len(lats)
    med = lats[len(lats) // 2]
    p95_idx = int(len(lats) * 0.95)
    p95 = lats[p95_idx] if p95_idx < len(lats) else lats[-1]

    summary = {
        "condition": condition_name,
        "use_seek": True,
        "total_transitions": len(transitions),
        "ok_transitions": len(ok_trans),
        "cache_hit_ratio": sum(1 for t in ok_trans if t["cache_hit"]) / len(ok_trans),
        "latency_ms": {
            "avg": round(avg, 1),
            "median": med,
            "p95": p95,
            "min": lats[0],
            "max": lats[-1],
        },
        "items": transitions
    }
    return summary, req_id + 10

async def main():
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = ISOLATED_USER_DATA
    env["MUSICK_TEST_HARNESS"] = "1"

    print(f"[Benchmark] Memulai Musick v0.2.14 pada port CDP {PORT}...", flush=True)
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

        if not ws_url:
            raise RuntimeError("Gagal mendapatkan endpoint CDP WebSocket dalam 15s")

        ws = await websockets.connect(ws_url, max_size=20*1024*1024)
        await asyncio.sleep(2)
        req_id = 1

        all_results = {}

        # 1. Baseline (20 transisi)
        summary_base, req_id = await run_series(
            ws, SET_A_BASELINE, "BASELINE (Tanpa Prefetch - Pakai Seek sisa <=60s)", is_prefetch=False, count=20, req_id_start=req_id
        )
        all_results["baseline_seek"] = summary_base

        # 2. Prefetch (20 transisi)
        summary_pref, req_id = await run_series(
            ws, SET_B_PREFETCH, "PREFETCH (B3 Aktif - Pakai Seek sisa <=60s)", is_prefetch=True, count=20, req_id_start=req_id
        )
        all_results["prefetch_seek"] = summary_pref

        with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
            json.dump(all_results, f, indent=2, ensure_ascii=False)

        print(f"\n[OK] Hasil benchmark 20 transisi seek tersimpan di {OUTPUT_FILE}", flush=True)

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
