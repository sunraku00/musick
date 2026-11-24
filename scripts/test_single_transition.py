import asyncio
import json
import os
import subprocess
import tempfile
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9239
ISOLATED_USER_DATA = os.path.join(tempfile.gettempdir(), "musick_iso_test_single_trans")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)

TRACKS = [
    {
        "id": "ytmusic:-e_VUdAXZXY",
        "source": "ytmusic",
        "sourceId": "-e_VUdAXZXY",
        "title": "Melompat Lebih Tinggi",
        "artist": "Sheila On 7",
        "artists": [{"id": "ytmusic:so7", "name": "Sheila On 7"}],
        "durationSec": 199,
    },
    {
        "id": "ytmusic:PC6crye9eCQ",
        "source": "ytmusic",
        "sourceId": "PC6crye9eCQ",
        "title": "Bobrok",
        "artist": "Sheila On 7",
        "artists": [{"id": "ytmusic:so7", "name": "Sheila On 7"}],
        "durationSec": 220,
    }
]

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
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = ISOLATED_USER_DATA
    env["MUSICK_TEST_HARNESS"] = "1"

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

        print("[Test] Mengatur antrean 2 lagu...")
        set_queue_expr = f"""
        (() => {{
            window.__lastTransitionLatencyMs = null;
            window.__lastPrefetchStats = null;
            window.__lastEndedTimestamp = null;
            window.__lastPlaybackTiming = null;
            window.__musickPlayerMachine.setQueue({json.dumps(TRACKS)}, 0, 'user_click');
            return true;
        }})()
        """
        await cdp_eval(ws, set_queue_expr, req_id)

        # Tunggu lagu 1 mulai bermain
        t_wait_play = time.time()
        while time.time() - t_wait_play < 15:
            req_id += 1
            st = await cdp_eval(ws, "window.__musickPlayerMachine.getState().status", req_id)
            if st == "playing":
                print(f"[Test] Lagu 1 mulai memutar!")
                break
            await asyncio.sleep(0.5)

        # Seek ke 190s (sisa 9s dari 199s) agar transisi terjadi cepat untuk verifikasi alur
        req_id += 1
        await cdp_eval(ws, "window.__musickPlayerMachine.seek(190)", req_id)
        print("[Test] Seek ke 190s berhasil. Menunggu audio selesai...")

        # Pantau hingga lagu 2 memutar
        t_wait_trans = time.time()
        while time.time() - t_wait_trans < 25:
            req_id += 1
            idx = await cdp_eval(ws, "window.__musickPlayerMachine.getState().currentIndex", req_id)
            timing = await cdp_eval(ws, "window.__lastPlaybackTiming", req_id + 1)
            prefetch = await cdp_eval(ws, "window.__lastPrefetchStats", req_id + 2)
            req_id += 3

            if prefetch:
                print(f"  [Prefetch Stats]: {prefetch}")
            if idx == 1 and timing and timing.get("videoId") == "PC6crye9eCQ":
                print(f"[Test] Transisi Sukses ke Lagu 2! Timing: {timing}")
                break
            await asyncio.sleep(0.5)

    finally:
        if ws:
            await ws.close()
        if proc:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)

if __name__ == "__main__":
    asyncio.run(main())
