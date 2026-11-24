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
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), "musick_iso_bench_transitions")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)

# Muat katalog lagu nyata
with open("scripts/real_songs_catalog.json", "r", encoding="utf-8") as f:
    ALL_SONGS = json.load(f)

# Pilih trek yang durasinya antara 80s - 150s untuk meminimalkan waktu tunggu tanpa melanggar batasan lagu nyata (1.5 - 4 menit)
SHORTEST_REAL_SONGS = [s for s in sorted(ALL_SONGS, key=lambda x: x["sec"]) if 80 <= x["sec"] <= 180]

# Set A untuk Baseline, Set B untuk Prefetch (memenuhi syarat: set lagu berbeda agar tidak ada cache hit antar kondisi)
SET_A_BASELINE = SHORTEST_REAL_SONGS[0:25]
SET_B_PREFETCH = SHORTEST_REAL_SONGS[25:50]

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

async def run_transition_series(ws, tracks_subset, condition_name, use_seek, count, req_id_start):
    req_id = req_id_start
    print(f"\n=======================================================")
    print(f"MULAI PENGUJIAN: {condition_name} ({count} transisi, use_seek={use_seek})")
    print(f"=======================================================")

    # 1. Bersihkan cache stream
    req_id += 1
    await cdp_eval(ws, "window.musicApi.clearStreamCache()", req_id)

    # 2. Atur flag prefetch
    req_id += 1
    disable_prefetch = (condition_name.startswith("BASELINE"))
    await cdp_eval(ws, f"window.__disablePrefetchForBenchmark = {json.dumps(disable_prefetch)};", req_id)

    # 3. Siapkan antrean lagu
    queue_tracks = []
    for s in tracks_subset[:count + 1]:
        queue_tracks.append({
            "id": f"ytmusic:{s['id']}",
            "source": "ytmusic",
            "sourceId": s["id"],
            "title": s["title"],
            "artist": s["artist"],
            "durationSec": s["sec"],
        })

    req_id += 1
    set_queue_expr = f"""
    (() => {{
        window.__benchmarkTransitions = [];
        window.__lastTransitionLatencyMs = null;
        window.__lastPrefetchStats = null;
        window.__lastEndedTimestamp = null;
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
        print(f"\n[{t_idx+1}/{count}] Menunggu transisi: '{current_track['title']}' -> '{next_track['title']}'")

        # Tunggu lagu saat ini mulai 'playing'
        t_wait_play = time.time()
        while time.time() - t_wait_play < 20:
            req_id += 1
            status = await cdp_eval(ws, "window.__musickPlayerMachine.getState().status", req_id)
            if status == "playing":
                break
            await asyncio.sleep(0.2)

        dur_sec = current_track.get("durationSec", 100)

        if use_seek:
            # Seri "pakai seek": tunggu 1s, lalu seek ke 40% durasi lagu
            # Lagu akan memutar dari 40% ke 50% (di mana pemicu prefetch terjadi), lalu berakhir secara alami
            await asyncio.sleep(1.0)
            seek_pos = dur_sec * 0.4
            print(f"  [Seek] Melompati ke 40% durasi ({seek_pos:.1f}s dari {dur_sec}s)...")
            req_id += 1
            await cdp_eval(ws, f"window.__musickPlayerMachine.seek({seek_pos})", req_id)

        # Pantau pemicu prefetch dan tunggu transisi alami (audio.ended)
        prefetch_triggered_at = None
        prefetch_duration = None
        t_trans_start = time.time()
        max_trans_wait = dur_sec + 25 if not use_seek else (dur_sec * 0.65) + 30

        trans_latency = None
        is_cache_hit = False

        while time.time() - t_trans_start < max_trans_wait:
            req_id += 1
            # Cek status prefetch jika sedang aktif
            p_stats = await cdp_eval(ws, "window.__lastPrefetchStats", req_id)
            if p_stats and not prefetch_triggered_at:
                prefetch_triggered_at = p_stats.get("triggerSec")
                prefetch_duration = p_stats.get("prefetchDurationMs")
                print(f"  [Prefetch Triggered] pada {prefetch_triggered_at}s, durasi: {prefetch_duration}ms")

            # Cek apakah transisi ke lagu berikutnya sudah selesai
            curr_idx = await cdp_eval(ws, "window.__musickPlayerMachine.getState().currentIndex", req_id + 1)
            last_timing = await cdp_eval(ws, "window.__lastPlaybackTiming", req_id + 2)

            if curr_idx == t_idx + 1 and last_timing and last_timing.get("videoId") == next_track["sourceId"]:
                trans_latency = last_timing.get("transitionLatencyMs") or last_timing.get("totalClickToSoundMs")
                is_cache_hit = last_timing.get("fromCache", False)
                break

            await asyncio.sleep(0.3)

        if trans_latency is None:
            print(f"  [TIMEOUT] Transisi ke {next_track['title']} gagal dalam {max_trans_wait:.1f}s")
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
            print(f"    - Cache Hit: {is_cache_hit}")
            print(f"    - Prefetch Trigger: {prefetch_triggered_at}s (durasi: {prefetch_duration}ms)")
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

    # Analisis statistik kondisi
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
            "use_seek": use_seek,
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
            "total_transitions": len(transitions),
            "ok_transitions": 0,
            "items": transitions
        }

    return summary, req_id + 10

async def main():
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = ISOLATED_USER_DATA
    env["MUSICK_TEST_HARNESS"] = "1"

    print(f"[Benchmark] Memulai Musick v0.2.13 untuk Pengukuran Transisi (Port: {PORT})...")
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

        # -------------------------------------------------------------
        # Seri A: 20 Transisi dengan Seek ke 40% Durasi ("pakai seek")
        # -------------------------------------------------------------
        # 1. Baseline tanpa prefetch (20 transisi)
        summary_base_seek, req_id = await run_transition_series(
            ws, SET_A_BASELINE, "BASELINE_SEEK_40PCT", use_seek=True, count=20, req_id_start=req_id
        )
        all_results["baseline_seek_40pct"] = summary_base_seek

        # 2. Prefetch aktif (20 transisi)
        summary_pref_seek, req_id = await run_transition_series(
            ws, SET_B_PREFETCH, "PREFETCH_SEEK_40PCT", use_seek=True, count=20, req_id_start=req_id
        )
        all_results["prefetch_seek_40pct"] = summary_pref_seek

        # -------------------------------------------------------------
        # Seri B: 8 Transisi Alami Penuh TANPA SEEK (Lagu Nyata 1.5 - 4 Menit)
        # -------------------------------------------------------------
        # 3. Baseline tanpa prefetch (8 transisi alami penuh)
        summary_base_natural, req_id = await run_transition_series(
            ws, SET_A_BASELINE[:10], "BASELINE_NATURAL_NO_SEEK", use_seek=False, count=8, req_id_start=req_id
        )
        all_results["baseline_natural_no_seek"] = summary_base_natural

        # 4. Prefetch aktif (8 transisi alami penuh)
        summary_pref_natural, req_id = await run_transition_series(
            ws, SET_B_PREFETCH[:10], "PREFETCH_NATURAL_NO_SEEK", use_seek=False, count=8, req_id_start=req_id
        )
        all_results["prefetch_natural_no_seek"] = summary_pref_natural

        with open("scripts/transition_benchmark_results.json", "w", encoding="utf-8") as f:
            json.dump(all_results, f, indent=2, ensure_ascii=False)

        print("\n=======================================================")
        print("PENGUKURAN TRANSISI SELESAI DAN DISIMPAN!")
        print("=======================================================")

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
