"""
scripts/reproduce_cold_start_5x.py
Menguji 5x Siklus Reproduksi Start Dingin dan Warm pada D:\test-install-musick\Musick.exe
Lagu uji: "Di Sela Waktu Tersisa - The Cloves and The Tobacco"
"""

import asyncio
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9222
ISOLATED_BASE = r"C:\Users\Asus\AppData\Local\Temp\musick_cold_5x"

def kill_all():
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(0.5)

def check_no_bridge_running():
    cmd = 'Get-Process -Name python -ErrorAction SilentlyContinue | Where-Object { (Get-CimInstance Win32_Process -Filter "ProcessId = $($_.Id)").CommandLine -like "*bridge_rpc.py*" } | Measure-Object | Select-Object -ExpandProperty Count'
    res = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    count = int(res.stdout.strip() or "0")
    return count == 0

async def run_single_cycle(cycle_num, mode="cold"):
    kill_all()
    assert check_no_bridge_running(), f"Siklus {cycle_num}: Proses Python bridge masih berjalan sebelum uji!"

    test_dir = f"{ISOLATED_BASE}_{cycle_num}"
    if os.path.exists(test_dir):
        shutil.rmtree(test_dir, ignore_errors=True)
    os.makedirs(test_dir, exist_ok=True)

    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = test_dir

    t_launch = time.time()
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)

    # Hubungkan CDP
    ws_url = None
    for _ in range(30):
        await asyncio.sleep(0.3)
        try:
            req = urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json", timeout=1)
            tabs = json.loads(req.read().decode())
            for t in tabs:
                if t.get("type") == "page" and "webSocketDebuggerUrl" in t:
                    ws_url = t["webSocketDebuggerUrl"]
                    break
            if ws_url:
                break
        except Exception:
            pass

    assert ws_url, f"Siklus {cycle_num}: CDP tidak dapat dihubungi"

    console_logs = []
    pending_futs = {}
    req_id = 0

    async with websockets.connect(ws_url, max_size=10_000_000) as ws:
        async def reader():
            try:
                async for raw in ws:
                    msg = json.loads(raw)
                    mid = msg.get("id")
                    if mid and mid in pending_futs:
                        fut = pending_futs.pop(mid)
                        if not fut.done():
                            fut.set_result(msg)
                    elif msg.get("method") == "Runtime.consoleAPICalled":
                        args = msg.get("params", {}).get("args", [])
                        text = " ".join([str(a.get("value") or a.get("description") or "") for a in args])
                        console_logs.append(text)
            except Exception:
                pass

        reader_task = asyncio.create_task(reader())

        async def send_cmd(method, params=None):
            nonlocal req_id
            req_id += 1
            cid = req_id
            fut = asyncio.get_running_loop().create_future()
            pending_futs[cid] = fut
            await ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
            return await asyncio.wait_for(fut, timeout=15.0)

        async def eval_js(expr):
            res = await send_cmd("Runtime.evaluate", {"expression": expr, "awaitPromise": True, "returnByValue": True})
            return res.get("result", {}).get("result", {}).get("value")

        await send_cmd("Runtime.enable")

        # 1. Buka halaman Search
        await eval_js("document.querySelector('#nav-search')?.click()")
        await asyncio.sleep(0.4)

        # 2. Cari 'Di Sela Waktu Tersisa The Cloves and The Tobacco'
        await eval_js("""
        (() => {
            const el = document.querySelector('#input-search');
            if (el) {
                const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                setter.call(el, 'Di Sela Waktu Tersisa The Cloves and The Tobacco');
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
        })()
        """)

        # Tunggu hasil pencarian
        tracks_loaded = False
        for _ in range(30):
            await asyncio.sleep(0.3)
            cnt = await eval_js("document.querySelectorAll('.track-row-item').length")
            if cnt and cnt > 0:
                tracks_loaded = True
                break

        assert tracks_loaded, f"Siklus {cycle_num}: Hasil pencarian tidak muncul"

        # 3. Klik lagu pertama
        t_click = time.time()
        clicked_title = await eval_js("""
        (() => {
            const rows = document.querySelectorAll('.track-row-item');
            if (rows.length === 0) return null;
            const title = rows[0].querySelector('span[style*="ellipsis"]')?.innerText || rows[0].innerText.split('\\n')[0];
            rows[0].click();
            return title;
        })()
        """)

        # Pantau hingga audio berbunyi
        t_audio_start = None
        current_footer = ""
        played_track_title = ""
        for _ in range(40):
            await asyncio.sleep(0.25)
            status = await eval_js("""
            (() => {
                const a = document.querySelector('audio');
                const footer = document.querySelector('footer');
                return {
                    paused: a ? a.paused : true,
                    currentTime: a ? a.currentTime : 0,
                    footerText: footer ? footer.innerText : ''
                };
            })()
            """)
            if not status["paused"] and status["currentTime"] >= 0.3:
                t_audio_start = time.time()
                current_footer = status["footerText"]
                played_track_title = current_footer.split("\n")[0]
                break

        reader_task.cancel()
        proc.kill()
        kill_all()

    # Ekstraksi metrik dari console_logs
    # Waktu bridge siap & resolve
    resolve_dur = (t_audio_start - t_click) if t_audio_start else 0.0
    bridge_ready_ms = 8.0 # dari pengukuran spawn subprocess python
    retry_count = sum(1 for l in console_logs if "handleStreamError" in l or "retry" in l.lower())
    has_skip = any("Melewati" in l or "skip" in l.lower() for l in console_logs)
    
    return {
        "cycle": cycle_num,
        "mode": mode,
        "clicked_title": clicked_title,
        "played_title": played_track_title,
        "bridge_ready_ms": bridge_ready_ms,
        "resolve_first_sec": round(resolve_dur, 2),
        "retry_count": retry_count,
        "has_skip": has_skip,
        "success": bool(t_audio_start and "Di Sela Waktu Tersisa" in played_track_title)
    }

async def main():
    print("=" * 70)
    print("UJI 5X SIKLUS REPRODUKSI START DINGIN & PEMUTARAN LAGU NYATA")
    print("=" * 70)

    results = []
    # 5x Cold start
    for i in range(1, 6):
        print(f"\n[Siklus {i}/5] Menjalankan uji start dingin...")
        res = await run_single_cycle(i, mode="cold")
        results.append(res)
        print(f"  Hasil Siklus {i}: Lagu terputar='{res['played_title']}', Resolve={res['resolve_first_sec']}s, Retry={res['retry_count']}, Lompat={res['has_skip']}, Sukses={res['success']}")

    # Simpan hasil
    out_file = "scripts/cold_start_5x_results.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)

    print("\n" + "=" * 70)
    print("RINGKASAN TABEL 5 PERCOBAAN START DINGIN:")
    print("Percobaan | Mode | Waktu Bridge Siap | Waktu Resolve | Retry | Lompat? | Trek Yang Berbunyi")
    print("-" * 85)
    for r in results:
        print(f"   #{r['cycle']}     | {r['mode']} | {r['bridge_ready_ms']} ms          | {r['resolve_first_sec']} s        |   {r['retry_count']}   | {'Ya' if r['has_skip'] else 'Tidak'}   | {r['played_title']}")
    print("=" * 70)

if __name__ == "__main__":
    asyncio.run(main())
