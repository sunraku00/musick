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
SEARCH_QUERIES = [
    "sheila on 7",
    "dewa 19",
    "tulus",
    "noah",
    "peterpan",
    "raisa",
    "judika",
    "yura yunita",
    "hindia",
    "fiersa besari",
]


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
        raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
        resp = json.loads(raw)
        if resp.get("id") == req_id:
            res = resp.get("result", {})
            if "exceptionDetails" in res:
                raise RuntimeError(f"CDP Exception: {res['exceptionDetails']}")
            return res.get("result", {}).get("value")


def summarize(vals):
    s = sorted(vals)
    n = len(s)
    if n == 0:
        return None
    return {
        "count": n,
        "avg": round(sum(s) / n, 1),
        "median": round(s[n // 2], 1),
        "p95": round(s[min(n - 1, int(n * 0.95))], 1),
        "min": round(s[0], 1),
        "max": round(s[-1], 1),
    }


async def main():
    parser = argparse.ArgumentParser(description="Ukur konkurensi prefetch vs klik & pencarian (10x per kasus)")
    parser.add_argument("--count", type=int, default=10)
    parser.add_argument("--port", type=int, default=9237)
    parser.add_argument("--exe", default=DEFAULT_EXE)
    parser.add_argument("--output", default="scripts/prefetch_concurrency_impact.json")
    parser.add_argument("--label", default="unknown")
    args = parser.parse_args()

    with open(CATALOG_FILE, "r", encoding="utf-8") as f:
        songs = json.load(f)

    n = args.count
    click_base_ids = [s["id"] for s in songs[0:n]]
    click_pref_bg_ids = [s["id"] for s in songs[n : 2 * n]]
    click_pref_fg_ids = [s["id"] for s in songs[2 * n : 3 * n]]
    search_pref_bg_ids = [s["id"] for s in songs[3 * n : 4 * n]]
    queries = [SEARCH_QUERIES[i % len(SEARCH_QUERIES)] for i in range(n)]

    isolated_user_data = tempfile.mkdtemp(prefix="musick_iso_concurrency_")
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
            raise RuntimeError("Gagal konek CDP WebSocket dalam 15s")

        ws = await websockets.connect(ws_url, max_size=20 * 1024 * 1024)
        await asyncio.sleep(1.5)
        req_id = 1

        # Warm-up bridge (1x resolve + 1x search) agar start dingin tidak mencemari iterasi 1
        req_id += 1
        await cdp_eval(
            ws,
            f"(async () => {{ await window.musicApi.resolveStream('{songs[-1]['id']}'); await window.musicApi.search('musik'); await window.musicApi.clearStreamCache(); return true; }})()",
            req_id,
            timeout=35.0,
        )
        print(f"[Concurrency:{args.label}] Bridge hangat. Memulai {n}x per kasus...", flush=True)

        click_baseline = []
        click_during_prefetch = []
        search_baseline = []
        search_during_prefetch = []

        # (a1) Klik lagu baru TANPA prefetch
        for i in range(n):
            req_id += 1
            r = await cdp_eval(
                ws,
                f"""(async () => {{
                    await window.musicApi.clearStreamCache();
                    const t0 = performance.now();
                    const s = await window.musicApi.resolveStream('{click_base_ids[i]}');
                    return {{ elapsedMs: Math.round(performance.now() - t0), queueWaitMs: Math.round(s.bridgeQueueWaitMs || 0), extractMs: Math.round(s.extractMs || 0) }};
                }})()""",
                req_id,
            )
            click_baseline.append(r)
            print(f"  [click-base {i+1:02d}/{n}] total={r['elapsedMs']}ms queueWait={r['queueWaitMs']}ms extract={r['extractMs']}ms", flush=True)

        # (a2) Klik lagu baru SAAT prefetch sedang berjalan
        for i in range(n):
            req_id += 1
            r = await cdp_eval(
                ws,
                f"""(async () => {{
                    await window.musicApi.clearStreamCache();
                    const p = window.musicApi.prefetchStream('{click_pref_bg_ids[i]}').catch(() => null);
                    await new Promise(r => setTimeout(r, 150));
                    const t0 = performance.now();
                    const s = await window.musicApi.resolveStream('{click_pref_fg_ids[i]}');
                    const elapsedMs = Math.round(performance.now() - t0);
                    await p;
                    return {{ elapsedMs, queueWaitMs: Math.round(s.bridgeQueueWaitMs || 0), extractMs: Math.round(s.extractMs || 0) }};
                }})()""",
                req_id,
            )
            click_during_prefetch.append(r)
            print(f"  [click-pref {i+1:02d}/{n}] total={r['elapsedMs']}ms queueWait={r['queueWaitMs']}ms extract={r['extractMs']}ms", flush=True)

        # (b1) Pencarian TANPA prefetch
        for i in range(n):
            req_id += 1
            r = await cdp_eval(
                ws,
                f"""(async () => {{
                    const t0 = performance.now();
                    const res = await window.musicApi.search({json.dumps(queries[i])});
                    return {{ elapsedMs: Math.round(performance.now() - t0), queueWaitMs: Math.round(res.bridgeQueueWaitMs || 0), tracks: res.tracks.length }};
                }})()""",
                req_id,
            )
            search_baseline.append(r)
            print(f"  [search-base {i+1:02d}/{n}] total={r['elapsedMs']}ms queueWait={r['queueWaitMs']}ms tracks={r['tracks']}", flush=True)

        # (b2) Pencarian SAAT prefetch sedang berjalan
        for i in range(n):
            req_id += 1
            r = await cdp_eval(
                ws,
                f"""(async () => {{
                    await window.musicApi.clearStreamCache();
                    const p = window.musicApi.prefetchStream('{search_pref_bg_ids[i]}').catch(() => null);
                    await new Promise(r => setTimeout(r, 150));
                    const t0 = performance.now();
                    const res = await window.musicApi.search({json.dumps(queries[i])});
                    const elapsedMs = Math.round(performance.now() - t0);
                    await p;
                    return {{ elapsedMs, queueWaitMs: Math.round(res.bridgeQueueWaitMs || 0), tracks: res.tracks.length }};
                }})()""",
                req_id,
            )
            search_during_prefetch.append(r)
            print(f"  [search-pref {i+1:02d}/{n}] total={r['elapsedMs']}ms queueWait={r['queueWaitMs']}ms tracks={r['tracks']}", flush=True)

        report = {
            "label": args.label,
            "count_per_case": n,
            "click_baseline": {
                "elapsed_ms": summarize([x["elapsedMs"] for x in click_baseline]),
                "queue_wait_ms": summarize([x["queueWaitMs"] for x in click_baseline]),
                "items": click_baseline,
            },
            "click_during_prefetch": {
                "elapsed_ms": summarize([x["elapsedMs"] for x in click_during_prefetch]),
                "queue_wait_ms": summarize([x["queueWaitMs"] for x in click_during_prefetch]),
                "items": click_during_prefetch,
            },
            "search_baseline": {
                "elapsed_ms": summarize([x["elapsedMs"] for x in search_baseline]),
                "queue_wait_ms": summarize([x["queueWaitMs"] for x in search_baseline]),
                "items": search_baseline,
            },
            "search_during_prefetch": {
                "elapsed_ms": summarize([x["elapsedMs"] for x in search_during_prefetch]),
                "queue_wait_ms": summarize([x["queueWaitMs"] for x in search_during_prefetch]),
                "items": search_during_prefetch,
            },
        }
        with open(args.output, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)
        print(f"\n[OK] Tersimpan di {args.output}", flush=True)
        print(
            f"RINGKASAN [{args.label}]: "
            f"click_base avg={report['click_baseline']['elapsed_ms']['avg']}ms (wait {report['click_baseline']['queue_wait_ms']['avg']}ms) vs "
            f"click_pref avg={report['click_during_prefetch']['elapsed_ms']['avg']}ms (wait {report['click_during_prefetch']['queue_wait_ms']['avg']}ms) | "
            f"search_base avg={report['search_baseline']['elapsed_ms']['avg']}ms (wait {report['search_baseline']['queue_wait_ms']['avg']}ms) vs "
            f"search_pref avg={report['search_during_prefetch']['elapsed_ms']['avg']}ms (wait {report['search_during_prefetch']['queue_wait_ms']['avg']}ms)",
            flush=True,
        )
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
