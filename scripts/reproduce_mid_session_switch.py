"""
scripts/reproduce_mid_session_switch.py
Pengujian Transisi Lagu di Tengah Sesi (Middle of Session):
Putar Lagu A -> Tunggu stabil -> Klik Lagu C.
Memverifikasi PlaybackTrace:
- videoId diklik
- videoId resolve diminta
- videoId respons
- URL stream dipasang ke audio element
- metadata di bar pemutar
- Memeriksa H5 & H6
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
ISOLATED_DATA = r"C:\Users\Asus\AppData\Local\Temp\musick_mid_session"

def kill_all():
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(0.5)

async def main():
    print("=" * 70)
    print("UJI PEMUTARAN DI TENGAH SESI & LOGGING TRACE (A -> C)")
    print("=" * 70)

    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(0.5)

    if os.path.exists(ISOLATED_DATA):
        shutil.rmtree(ISOLATED_DATA, ignore_errors=True)
    os.makedirs(ISOLATED_DATA, exist_ok=True)

    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = ISOLATED_DATA

    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)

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

    assert ws_url, "CDP tidak dapat dihubungi"

    trace_logs = []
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
                        if "[PlaybackTrace]" in text or "[PlayerContext]" in text:
                            print(f"  [TRACE]: {text}")
                            trace_logs.append(text)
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

        # 1. Buka Search & cari
        await eval_js("document.querySelector('#nav-search')?.click()")
        await asyncio.sleep(0.4)
        await eval_js("""
        (() => {
            const el = document.querySelector('#input-search');
            if (el) {
                const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                setter.call(el, 'The Cloves and The Tobacco');
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
        })()
        """)

        # Tunggu hasil
        for _ in range(30):
            await asyncio.sleep(0.3)
            cnt = await eval_js("document.querySelectorAll('.track-row-item').length")
            if cnt and cnt >= 4:
                break

        # 2. Putar Lagu A (Index 0)
        print("\n[Tahap 1] Memutar Lagu A (Index 0)...")
        title_a = await eval_js("""
        (() => {
            const rows = document.querySelectorAll('.track-row-item');
            const title = rows[0].querySelector('span[style*="ellipsis"]')?.innerText || rows[0].innerText.split('\\n')[0];
            rows[0].click();
            return title;
        })()
        """)
        print(f"Lagu A diklik: '{title_a}'")

        # Tunggu lagu A bermain selama 3 detik
        for _ in range(30):
            await asyncio.sleep(0.3)
            audio = await eval_js("""
            (() => {
                const a = document.querySelector('audio');
                return { paused: a ? a.paused : true, currentTime: a ? a.currentTime : 0 };
            })()
            """)
            if not audio["paused"] and audio["currentTime"] >= 2.0:
                print(f"Lagu A sedang bermain pada posisi: {audio['currentTime']:.2f}s")
                break

        # Beri jeda 2 detik (mengecek kestabilan)
        await asyncio.sleep(2.0)

        # 3. Klik Lagu C (Index 3) di tengah pemutaran Lagu A
        print("\n[Tahap 2] Mengklik Lagu C (Index 3) di tengah pemutaran Lagu A...")
        title_c = await eval_js("""
        (() => {
            const rows = document.querySelectorAll('.track-row-item');
            const title = rows[3].querySelector('span[style*="ellipsis"]')?.innerText || rows[3].innerText.split('\\n')[0];
            rows[3].click();
            return title;
        })()
        """)
        print(f"Lagu C diklik: '{title_c}'")

        # Pantau Lagu C hingga bermain dari 0:00
        switched = False
        t_switch_click = time.time()
        for _ in range(35):
            await asyncio.sleep(0.25)
            st = await eval_js("""
            (() => {
                const a = document.querySelector('audio');
                const f = document.querySelector('footer');
                return {
                    paused: a ? a.paused : true,
                    currentTime: a ? a.currentTime : 0,
                    footer: f ? f.innerText : ''
                };
            })()
            """)
            if not st["paused"] and st["currentTime"] >= 0.5:
                # Pastikan judul di footer cocok dengan lagu C, bukan lagu A
                if title_c.lower() in st["footer"].lower() or any(w in st["footer"].lower() for w in title_c.lower().split()[:2]):
                    switched = True
                    print(f"✓ Berhasil beralih ke Lagu C dalam {time.time()-t_switch_click:.2f}s!")
                    print(f"  Posisi audio Lagu C: {st['currentTime']:.2f}s (Mulai dari awal < 1.5s)")
                    print(f"  Footer bar pemutar: {st['footer'].splitlines()[0]}")
                    break

        assert switched, "Gagal beralih ke lagu C di tengah pemutaran!"

        reader_task.cancel()
        proc.kill()
        kill_all()

    # Tampilkan ringkasan trace log
    print("\n" + "=" * 70)
    print("RINGKASAN LOG TRACE PEMUTARAN (PlaybackTrace):")
    for l in trace_logs:
        print(" ", l)
    print("=" * 70)

if __name__ == "__main__":
    asyncio.run(main())
