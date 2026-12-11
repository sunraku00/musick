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
    "armada",
    "ungu",
    "slank",
    "kangen band",
    "rossa",
]


async def cdp_eval(ws, expr, req_id, timeout=35.0):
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
    parser = argparse.ArgumentParser(description="Ukur konkurensi prefetch vs klik & pencarian (10x valid per kasus)")
    parser.add_argument("--count", type=int, default=10)
    parser.add_argument("--port", type=int, default=9237)
    parser.add_argument("--exe", default=DEFAULT_EXE)
    parser.add_argument("--output", default="scripts/prefetch_concurrency_impact.json")
    parser.add_argument("--label", default="unknown")
    args = parser.parse_args()

    with open(CATALOG_FILE, "r", encoding="utf-8") as f:
        songs = json.load(f)

    n = args.count
    isolated_user_data = tempfile.mkdtemp(prefix="musick_iso_concurrency_")
    env = os.environ.copy()
    env.pop("ELECTRON_RUN_AS_NODE", None)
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
        while time.time() - t0 < 20:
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
                time.sleep(0.4)

        if not ws_url:
            raise RuntimeError("Gagal konek CDP WebSocket dalam 20s")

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
        print(f"[Concurrency:{args.label}] Bridge hangat. Memulai {n}x valid per kasus...", flush=True)

        click_baseline = []
        click_during_prefetch_all = []
        click_during_prefetch_valid = []
        search_baseline = []
        search_during_prefetch_all = []
        search_during_prefetch_valid = []

        # (a1) Klik lagu baru TANPA prefetch (resolve RPC saja)
        for i in range(n):
            vid = songs[i]["id"]
            req_id += 1
            r = await cdp_eval(
                ws,
                f"""(async () => {{
                    await window.musicApi.clearStreamCache();
                    const fgStartMs = Date.now();
                    const t0 = performance.now();
                    const s = await window.musicApi.resolveStream('{vid}');
                    const elapsedMs = Math.round(performance.now() - t0);
                    const fgEndMs = Date.now();
                    return {{
                        videoId: '{vid}',
                        elapsedMs,
                        queueWaitMs: Math.round(s.bridgeQueueWaitMs || 0),
                        extractMs: Math.round(s.extractMs || 0),
                        fgStartMs,
                        fgOutboundMs: s.outboundAtMs || null,
                        fgEndMs,
                    }};
                }})()""",
                req_id,
            )
            click_baseline.append(r)
            print(f"  [click-base {i+1:02d}/{n}] total={r['elapsedMs']}ms queueWait={r['queueWaitMs']}ms extract={r['extractMs']}ms", flush=True)

        # (a2) Klik lagu baru SAAT prefetch sedang berjalan (ulangi sampai 10 percobaan VALID)
        attempt = 0
        max_attempts = n * 2 + 5
        while len(click_during_prefetch_valid) < n and attempt < max_attempts:
            bg_vid = songs[(10 + attempt) % (len(songs) - 1)]["id"]
            fg_vid = songs[(25 + attempt) % (len(songs) - 1)]["id"]
            if fg_vid == bg_vid:
                fg_vid = songs[(26 + attempt) % (len(songs) - 1)]["id"]
            attempt += 1
            req_id += 1
            r = await cdp_eval(
                ws,
                f"""(async () => {{
                    await window.musicApi.clearStreamCache();
                    const prefetchStartMs = Date.now();
                    let prefetchEndMs = null;
                    let prefetchOutboundMs = null;
                    const p = window.musicApi.prefetchStream('{bg_vid}')
                        .then((res) => {{
                            prefetchEndMs = Date.now();
                            prefetchOutboundMs = res?.outboundAtMs || null;
                            return res;
                        }})
                        .catch(() => {{
                            prefetchEndMs = Date.now();
                            return null;
                        }});
                    await new Promise(r => setTimeout(r, 80));
                    const fgStartMs = Date.now();
                    const t0 = performance.now();
                    const s = await window.musicApi.resolveStream('{fg_vid}');
                    const elapsedMs = Math.round(performance.now() - t0);
                    const fgEndMs = Date.now();
                    await p;
                    const validOverlap = (prefetchEndMs !== null) && (fgStartMs >= prefetchStartMs) && (fgStartMs < prefetchEndMs);
                    const outboundDeltaMs = (prefetchOutboundMs && s.outboundAtMs)
                        ? Math.round(Math.abs(s.outboundAtMs - prefetchOutboundMs))
                        : null;
                    return {{
                        attempt: {attempt},
                        bgVideoId: '{bg_vid}',
                        fgVideoId: '{fg_vid}',
                        prefetchStartMs,
                        prefetchOutboundMs,
                        prefetchEndMs,
                        fgStartMs,
                        fgOutboundMs: s.outboundAtMs || null,
                        fgEndMs,
                        elapsedMs,
                        queueWaitMs: Math.round(s.bridgeQueueWaitMs || 0),
                        extractMs: Math.round(s.extractMs || 0),
                        outboundDeltaMs,
                        validOverlap,
                    }};
                }})()""",
                req_id,
            )
            click_during_prefetch_all.append(r)
            status_tag = "VALID" if r["validOverlap"] else "INVALID(prefetch selesai duluan)"
            if r["validOverlap"]:
                click_during_prefetch_valid.append(r)
            print(
                f"  [click-pref #{attempt:02d} valid={len(click_during_prefetch_valid)}/{n}] {status_tag} "
                f"total={r['elapsedMs']}ms queueWait={r['queueWaitMs']}ms outboundDelta={r['outboundDeltaMs']}ms",
                flush=True,
            )

        # (b1) Pencarian TANPA prefetch (search RPC saja)
        for i in range(n):
            q = SEARCH_QUERIES[i % len(SEARCH_QUERIES)]
            req_id += 1
            r = await cdp_eval(
                ws,
                f"""(async () => {{
                    const fgStartMs = Date.now();
                    const t0 = performance.now();
                    const res = await window.musicApi.search({json.dumps(q)});
                    const elapsedMs = Math.round(performance.now() - t0);
                    const fgEndMs = Date.now();
                    return {{
                        query: {json.dumps(q)},
                        elapsedMs,
                        queueWaitMs: Math.round(res.bridgeQueueWaitMs || 0),
                        tracks: res.tracks.length,
                        fgStartMs,
                        fgOutboundMs: res.outboundAtMs || null,
                        fgEndMs,
                    }};
                }})()""",
                req_id,
            )
            search_baseline.append(r)
            print(f"  [search-base {i+1:02d}/{n}] total={r['elapsedMs']}ms queueWait={r['queueWaitMs']}ms tracks={r['tracks']}", flush=True)

        # (b2) Pencarian SAAT prefetch sedang berjalan (ulangi sampai 10 percobaan VALID)
        attempt = 0
        while len(search_during_prefetch_valid) < n and attempt < max_attempts:
            bg_vid = songs[(35 + attempt) % (len(songs) - 1)]["id"]
            q = SEARCH_QUERIES[attempt % len(SEARCH_QUERIES)]
            attempt += 1
            req_id += 1
            r = await cdp_eval(
                ws,
                f"""(async () => {{
                    await window.musicApi.clearStreamCache();
                    const prefetchStartMs = Date.now();
                    let prefetchEndMs = null;
                    let prefetchOutboundMs = null;
                    const p = window.musicApi.prefetchStream('{bg_vid}')
                        .then((res) => {{
                            prefetchEndMs = Date.now();
                            prefetchOutboundMs = res?.outboundAtMs || null;
                            return res;
                        }})
                        .catch(() => {{
                            prefetchEndMs = Date.now();
                            return null;
                        }});
                    await new Promise(r => setTimeout(r, 80));
                    const fgStartMs = Date.now();
                    const t0 = performance.now();
                    const res = await window.musicApi.search({json.dumps(q)});
                    const elapsedMs = Math.round(performance.now() - t0);
                    const fgEndMs = Date.now();
                    await p;
                    const validOverlap = (prefetchEndMs !== null) && (fgStartMs >= prefetchStartMs) && (fgStartMs < prefetchEndMs);
                    const outboundDeltaMs = (prefetchOutboundMs && res.outboundAtMs)
                        ? Math.round(Math.abs(res.outboundAtMs - prefetchOutboundMs))
                        : null;
                    return {{
                        attempt: {attempt},
                        bgVideoId: '{bg_vid}',
                        query: {json.dumps(q)},
                        prefetchStartMs,
                        prefetchOutboundMs,
                        prefetchEndMs,
                        fgStartMs,
                        fgOutboundMs: res.outboundAtMs || null,
                        fgEndMs,
                        elapsedMs,
                        queueWaitMs: Math.round(res.bridgeQueueWaitMs || 0),
                        tracks: res.tracks.length,
                        outboundDeltaMs,
                        validOverlap,
                    }};
                }})()""",
                req_id,
            )
            search_during_prefetch_all.append(r)
            status_tag = "VALID" if r["validOverlap"] else "INVALID(prefetch selesai duluan)"
            if r["validOverlap"]:
                search_during_prefetch_valid.append(r)
            print(
                f"  [search-pref #{attempt:02d} valid={len(search_during_prefetch_valid)}/{n}] {status_tag} "
                f"total={r['elapsedMs']}ms queueWait={r['queueWaitMs']}ms outboundDelta={r['outboundDeltaMs']}ms",
                flush=True,
            )

        click_deltas = [x["outboundDeltaMs"] for x in click_during_prefetch_valid if x["outboundDeltaMs"] is not None]
        search_deltas = [x["outboundDeltaMs"] for x in search_during_prefetch_valid if x["outboundDeltaMs"] is not None]

        report = {
            "label": args.label,
            "metric_definition": "elapsedMs = waktu RPC IPC (window.musicApi.resolveStream / search) saja, bukan sampai audio playing",
            "count_per_case": n,
            "click_baseline": {
                "elapsed_ms": summarize([x["elapsedMs"] for x in click_baseline]),
                "queue_wait_ms": summarize([x["queueWaitMs"] for x in click_baseline]),
                "items": click_baseline,
            },
            "click_during_prefetch": {
                "valid_count": len(click_during_prefetch_valid),
                "total_attempts": len(click_during_prefetch_all),
                "elapsed_ms": summarize([x["elapsedMs"] for x in click_during_prefetch_valid]),
                "queue_wait_ms": summarize([x["queueWaitMs"] for x in click_during_prefetch_valid]),
                "outbound_delta_ms": summarize(click_deltas),
                "items_all": click_during_prefetch_all,
            },
            "search_baseline": {
                "elapsed_ms": summarize([x["elapsedMs"] for x in search_baseline]),
                "queue_wait_ms": summarize([x["queueWaitMs"] for x in search_baseline]),
                "items": search_baseline,
            },
            "search_during_prefetch": {
                "valid_count": len(search_during_prefetch_valid),
                "total_attempts": len(search_during_prefetch_all),
                "elapsed_ms": summarize([x["elapsedMs"] for x in search_during_prefetch_valid]),
                "queue_wait_ms": summarize([x["queueWaitMs"] for x in search_during_prefetch_valid]),
                "outbound_delta_ms": summarize(search_deltas),
                "items_all": search_during_prefetch_all,
            },
        }
        with open(args.output, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)
        print(f"\n[OK] Tersimpan di {args.output}", flush=True)
        print(
            f"RINGKASAN [{args.label}]: "
            f"click_base avg={report['click_baseline']['elapsed_ms']['avg']}ms vs "
            f"click_pref(valid={len(click_during_prefetch_valid)}/{len(click_during_prefetch_all)}) avg={report['click_during_prefetch']['elapsed_ms']['avg']}ms (min outboundDelta={report['click_during_prefetch']['outbound_delta_ms']['min']}ms) | "
            f"search_base avg={report['search_baseline']['elapsed_ms']['avg']}ms vs "
            f"search_pref(valid={len(search_during_prefetch_valid)}/{len(search_during_prefetch_all)}) avg={report['search_during_prefetch']['elapsed_ms']['avg']}ms (min outboundDelta={report['search_during_prefetch']['outbound_delta_ms']['min']}ms)",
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
