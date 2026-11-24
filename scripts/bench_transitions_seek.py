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
PORT = 9232
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), "musick_iso_bench_trans_seek")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)
OUTPUT_FILE = "scripts/transition_seek_20_results.json"

# Muat katalog lagu terverifikasi
with open("scripts/verified_songs_50.json", "r", encoding="utf-8") as f:
    ALL_SONGS = json.load(f)

# Sortir berdasarkan durasi agar transisi berjalan optimal (1.5 - 3.5 menit)
SORTED_SONGS = sorted(ALL_SONGS, key=lambda x: x["sec"])

# Set A untuk Baseline, Set B untuk Prefetch (22 lagu unik tiap set untuk 20 transisi)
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

async def run_seek_series(ws, tracks_subset, condition_name, is_prefetch, count, req_id_start):
    req_id = req_id_start
    print(f"\n=======================================================")
    print(f"MULAI SERI SEEK 40%: {condition_name} ({count} transisi)")
    print(f"=======================================================")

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
        print(f"\n[{t_idx+1}/{count}] Menunggu transisi: '{current_track['title']}' ({current_track['durationSec']}s) -> '{next_track['title']}'")

        # 1. Tunggu track saat ini berstatus 'playing'
        t_wait_play = time.time()
        while time.time() - t_wait_play < 25:
            req_id += 1
            st = await cdp_eval(ws, "window.__musickPlayerMachine.getState().status", req_id)
            if st == "playing":
                break
            await asyncio.sleep(0.3)

        dur_sec = current_track.get("durationSec", 180)
        # 2. Tunggu 1s, lalu seek ke 40% durasi
        await asyncio.sleep(1.0)
        seek_pos = dur_sec * 0.40
        print(f"  [Seek 40%] Melompat ke detik {seek_pos:.1f} (durasi total: {dur_sec}s)...")
        req_id += 1
        await cdp_eval(ws, f"window.__musickPlayerMachine.seek({seek_pos})", req_id)

        # 3. Biarkan lagu memutar melewati ambang batas 50% agar prefetch terpicu secara alami
        prefetch_triggered_at = None
        prefetch_duration = None
        t_wait_trigger = time.time()
        while time.time() - t_wait_trigger < 12:
            req_id += 1
            p_stats = await cdp_eval(ws, "window.__lastPrefetchStats", req_id)
            if p_stats and not prefetch_triggered_at:
                prefetch_triggered_at = p_stats.get("triggerSec")
                prefetch_duration = p_stats.get("prefetchDurationMs")
                print(f"  [Prefetch Triggered] posisi {prefetch_triggered_at}s, durasi extract: {prefetch_duration}ms")
                break
            await asyncio.sleep(0.5)

        # 4. Lompat ke 4 detik sebelum lagu berakhir untuk menyelesaikan transisi alami via ended event
        near_end = max(seek_pos + 5, dur_sec - 4)
        req_id += 1
        await cdp_eval(ws, f"window.__musickPlayerMachine.seek({near_end})", req_id)

        # 5. Tunggu transisi alami terjadi (audio ended -> audio playing trek berikutnya)
        t_trans_start = time.time()
        max_wait = 20.0
        trans_latency = None
        is_cache_hit = False

        while time.time() - t_trans_start < max_wait:
            req_id += 1
            curr_idx = await cdp_eval(ws, "window.__musickPlayerMachine.getState().currentIndex", req_id)
            last_timing = await cdp_eval(ws, "window.__lastPlaybackTiming", req_id + 1)

            if curr_idx == t_idx + 1 and last_timing and last_timing.get("videoId") == next_track["sourceId"]:
                trans_latency = last_timing.get("transitionLatencyMs") or last_timing.get("totalClickToSoundMs")
                is_cache_hit = last_timing.get("fromCache", False)
                break

            await asyncio.sleep(0.3)

        if trans_latency is None:
            print(f"  [TIMEOUT] Gagal transisi ke '{next_track['title']}' dalam {max_wait:.1f}s")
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
        else:
            print(f"  [SUKSES] Transisi Selesai!")
            print(f"    - Latensi Transisi: {trans_latency} ms")
            print(f"    - Dari Cache (Cache Hit): {is_cache_hit}")
            print(f"    - Pemicu Prefetch: detik ke-{prefetch_triggered_at} (durasi: {prefetch_duration}ms)")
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

    ok_trans = [t for t in transitions if t["status"] == "OK"]
    if ok_trans:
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
    else:
        summary = {
            "condition": condition_name,
            "use_seek": True,
            "total_transitions": len(transitions),
            "ok_transitions": 0,
            "items": transitions
        }

    return summary, req_id + 10

async def main():
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = ISOLATED_USER_DATA
    env["MUSICK_TEST_HARNESS"] = "1"

    print(f"[Benchmark] Memulai Musick v0.2.13 pada port CDP {PORT}...")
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

        # 1. Baseline (20 transisi pakai seek)
        summary_base, req_id = await run_seek_series(
            ws, SET_A_BASELINE, "BASELINE (Tanpa Prefetch - Pakai Seek)", is_prefetch=False, count=20, req_id_start=req_id
        )
        all_results["baseline_seek"] = summary_base

        # 2. Prefetch (20 transisi pakai seek)
        summary_pref, req_id = await run_seek_series(
            ws, SET_B_PREFETCH, "PREFETCH (B3 Aktif - Pakai Seek)", is_prefetch=True, count=20, req_id_start=req_id
        )
        all_results["prefetch_seek"] = summary_pref

        with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
            json.dump(all_results, f, indent=2, ensure_ascii=False)

        print(f"\n[OK] Hasil benchmark 20 transisi pakai seek tersimpan di {OUTPUT_FILE}")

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
