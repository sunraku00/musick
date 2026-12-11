import argparse
import asyncio
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import websockets

DEFAULT_EXE = r"D:\test-install-musick\Musick.exe"
CATALOG_FILE = "scripts/verified_songs_50.json"


async def main():
    parser = argparse.ArgumentParser(description="Uji integrasi pemicu prefetch di PlayerContext via CDP")
    parser.add_argument("--exe", default=DEFAULT_EXE)
    parser.add_argument("--app-dir", default="")
    parser.add_argument("--port", type=int, default=9238)
    args = parser.parse_args()

    with open(CATALOG_FILE, "r", encoding="utf-8") as f:
        songs = json.load(f)

    # Pilih lagu >= 180s agar ambang 50% (mis. 90s+) terpisah jelas dari <50% (mis. 20s)
    track1 = next(s for s in songs if s["sec"] >= 180)
    track2 = next(s for s in songs if s["id"] != track1["id"])
    track3 = next(s for s in songs if s["id"] not in (track1["id"], track2["id"]))

    isolated_user_data = tempfile.mkdtemp(prefix="musick_iso_prefetch_integ_")
    env = os.environ.copy()
    env.pop("ELECTRON_RUN_AS_NODE", None)
    env["MUSICK_USER_DATA"] = isolated_user_data
    env["MUSICK_TEST_HARNESS"] = "1"

    cmd = [args.exe]
    if args.app_dir:
        cmd.append(args.app_dir)
    cmd.extend([f"--remote-debugging-port={args.port}", f"--user-data-dir={isolated_user_data}"])

    proc = subprocess.Popen(
        cmd,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    ws = None
    prefetch_events = []
    req_id = 0

    async def cdp_send(method, params=None, timeout=25.0):
        nonlocal req_id
        req_id += 1
        my_id = req_id
        await ws.send(json.dumps({"id": my_id, "method": method, "params": params or {}}))
        while True:
            raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
            msg = json.loads(raw)
            if msg.get("method") == "Runtime.consoleAPICalled":
                parts = [str(a.get("value", "")) for a in msg.get("params", {}).get("args", [])]
                text = " ".join(parts)
                if "[B3 Prefetch] Menyiapkan stream lagu berikutnya:" in text:
                    prefetch_events.append(text)
            elif msg.get("id") == my_id:
                res = msg.get("result", {})
                if "exceptionDetails" in res:
                    raise RuntimeError(f"CDP Exception: {res['exceptionDetails']}")
                return res.get("result", {}).get("value")

    async def cdp_eval(expr, timeout=25.0):
        return await cdp_send(
            "Runtime.evaluate",
            {"expression": expr, "awaitPromise": True, "returnByValue": True},
            timeout=timeout,
        )

    async def drain_events(duration_sec):
        t_end = time.time() + duration_sec
        while time.time() < t_end:
            rem = max(0.05, t_end - time.time())
            try:
                raw = await asyncio.wait_for(ws.recv(), timeout=rem)
                msg = json.loads(raw)
                if msg.get("method") == "Runtime.consoleAPICalled":
                    parts = [str(a.get("value", "")) for a in msg.get("params", {}).get("args", [])]
                    text = " ".join(parts)
                    if "[B3 Prefetch] Menyiapkan stream lagu berikutnya:" in text:
                        prefetch_events.append(text)
            except asyncio.TimeoutError:
                break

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
        await cdp_send("Runtime.enable")
        await asyncio.sleep(1.5)

        await cdp_eval("window.musicApi.clearStreamCache()")
        await cdp_eval("window.__disablePrefetchForBenchmark = false; window.__lastPrefetchStats = null; true;")

        # --- KASUS 1: Ambang >= 50% (tidak boleh terpicu sebelum ambang, tepat 1x sesudah ambang) ---
        q1 = [
            {
                "id": f"ytmusic:{track1['id']}",
                "source": "ytmusic",
                "sourceId": track1["id"],
                "title": track1["title"],
                "artists": [{"id": "ytmusic:a1", "name": track1["artist"]}],
                "durationSec": track1["sec"],
            },
            {
                "id": f"ytmusic:{track2['id']}",
                "source": "ytmusic",
                "sourceId": track2["id"],
                "title": track2["title"],
                "artists": [{"id": "ytmusic:a2", "name": track2["artist"]}],
                "durationSec": track2["sec"],
            },
        ]
        await cdp_eval(f"window.__musickPlayerMachine.setQueue({json.dumps(q1)}, 0, 'user_click'); true;")

        # Tunggu lagu 1 benar-benar playing
        t_wait = time.time()
        real_dur = track1["sec"]
        while time.time() - t_wait < 20:
            st = await cdp_eval(
                "(() => { const s = window.__musickPlayerMachine.getState(); const a = document.getElementById('musick-audio-engine'); return { status: s.status, dur: (a && Number.isFinite(a.duration) && a.duration > 0) ? a.duration : s.durationSec, ct: a ? a.currentTime : 0 }; })()"
            )
            if st and st["status"] == "playing" and st["ct"] > 0.1:
                real_dur = st["dur"]
                break
            await asyncio.sleep(0.25)

        # 1a. Sebelum ambang (detik ke-20, <50% dan sisa >60s)
        await cdp_eval("window.__musickPlayerMachine.seek(20); true;")
        await drain_events(1.5)
        assert len(prefetch_events) == 0, f"Gagal: prefetch terpicu sebelum ambang! events={prefetch_events}"
        print(f"[Integ 1a] Sebelum ambang (20s/{real_dur:.0f}s): 0 RPC prefetch -> LULUS", flush=True)

        # 1b. Lewati ambang >= 50%
        pos_half = round(real_dur * 0.55, 1)
        await cdp_eval(f"window.__musickPlayerMachine.seek({pos_half}); true;")
        t_p = time.time()
        while time.time() - t_p < 6.0 and len(prefetch_events) == 0:
            await drain_events(0.3)
        assert len(prefetch_events) == 1, f"Gagal: diharapkan tepat 1 RPC prefetch pada >=50%, dapat {len(prefetch_events)}"
        assert track2["id"] in prefetch_events[0], f"Gagal: target prefetch bukan track2 ({track2['id']}): {prefetch_events[0]}"
        print(f"[Integ 1b] Saat >= 50% ({pos_half}s/{real_dur:.0f}s): tepat 1 RPC prefetch ({track2['id']}) -> LULUS", flush=True)

        # 1c. Seek lanjutan & tick tidak boleh mengirim prefetch ganda
        await cdp_eval(f"window.__musickPlayerMachine.seek({round(real_dur - 30, 1)}); true;")
        await drain_events(1.5)
        assert len(prefetch_events) == 1, f"Gagal: prefetch terpicu lebih dari 1 kali! count={len(prefetch_events)}"
        print(f"[Integ 1c] Setelah seek lanjutan (sisa 30s): tetap tepat 1 RPC prefetch -> LULUS", flush=True)

        # --- KASUS 2: Ambang sisa <= 60s sebelum 50% (durasi 100s: 20s=0, 45s=sisa 55s -> tepat 1x) ---
        prefetch_events.clear()
        await cdp_eval("window.musicApi.clearStreamCache()")
        q2 = [
            {
                "id": f"ytmusic:{track2['id']}",
                "source": "ytmusic",
                "sourceId": track2["id"],
                "title": track2["title"],
                "artists": [{"id": "ytmusic:a2", "name": track2["artist"]}],
                "durationSec": 100,
            },
            {
                "id": f"ytmusic:{track3['id']}",
                "source": "ytmusic",
                "sourceId": track3["id"],
                "title": track3["title"],
                "artists": [{"id": "ytmusic:a3", "name": track3["artist"]}],
                "durationSec": track3["sec"],
            },
        ]
        await cdp_eval(f"window.__musickPlayerMachine.setQueue({json.dumps(q2)}, 0, 'user_click'); true;")
        t_wait = time.time()
        while time.time() - t_wait < 20:
            st = await cdp_eval("window.__musickPlayerMachine.getState().status")
            if st == "playing":
                break
            await asyncio.sleep(0.25)

        await cdp_eval("window.__musickPlayerMachine.seek(20); true;")
        await drain_events(1.2)
        assert len(prefetch_events) == 0, f"Gagal Kasus 2a: prefetch terpicu di 20s/100s! events={prefetch_events}"
        print("[Integ 2a] Kasus sisa <= 60s sebelum ambang (20s/100s): 0 RPC prefetch -> LULUS", flush=True)

        await cdp_eval("window.__musickPlayerMachine.seek(45); true;")
        t_p = time.time()
        while time.time() - t_p < 6.0 and len(prefetch_events) == 0:
            await drain_events(0.3)
        assert len(prefetch_events) == 1, f"Gagal Kasus 2b: diharapkan 1 RPC prefetch di 45s/100s (sisa 55s), dapat {len(prefetch_events)}"
        assert track3["id"] in prefetch_events[0], f"Gagal: target prefetch bukan track3 ({track3['id']})"
        print(f"[Integ 2b] Kasus sisa <= 60s (45s/100s, <50%): tepat 1 RPC prefetch ({track3['id']}) -> LULUS", flush=True)

        print("\n[OK] SELURUH UJI INTEGRASI PEMICU PREFETCH PLAYERCONTEXT LULUS (5/5).", flush=True)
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
    try:
        asyncio.run(main())
    except AssertionError as e:
        print(f"[FAIL] {e}", file=sys.stderr)
        sys.exit(1)
