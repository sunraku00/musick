"""
scripts/reproduce_cold_start.py
Diagnosis & Reproduksi Start Dingin dan Pemutaran Lagu Nyata:
"Di Sela Waktu Tersisa - The Cloves and The Tobacco" (videoId: aNvnHaYq0Ag)
pada installer terpasang di D:\\test-install-musick\\Musick.exe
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
ISOLATED_DATA = r"C:\Users\Asus\AppData\Local\Temp\musick_cold_repro"

async def main():
    print("=" * 60)
    print("REPRODUKSI START DINGIN & LAGU NYATA: aNvnHaYq0Ag")
    print("=" * 60)

    # 1. Pastikan Musick & Python bridge tidak berjalan sama sekali
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(1)

    # Bersihkan direktori profil uji terisolasi
    if os.path.exists(ISOLATED_DATA):
        shutil.rmtree(ISOLATED_DATA, ignore_errors=True)
    os.makedirs(ISOLATED_DATA, exist_ok=True)

    # 2. Jalankan Musick.exe terpasang dengan CDP
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = ISOLATED_DATA
    
    t_app_start = time.time()
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)

    # Tunggu CDP
    ws_url = None
    for _ in range(30):
        time.sleep(0.5)
        try:
            req = urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json")
            data = json.loads(req.read().decode())
            for p in data:
                if p.get("type") == "page" and "webSocketDebuggerUrl" in p:
                    ws_url = p["webSocketDebuggerUrl"]
                    break
            if ws_url:
                break
        except Exception:
            pass

    if not ws_url:
        print("GAGAL: CDP tidak merespons.")
        proc.kill()
        sys.exit(1)

    print(f"✓ Terhubung ke CDP ({time.time()-t_app_start:.2f}s sejak start)")

    req_id = 1
    pending_futures = {}

    async with websockets.connect(ws_url, max_size=10_000_000) as ws:
        # Background reader tunggal
        async def reader_loop():
            try:
                async for raw in ws:
                    parsed = json.loads(raw)
                    msg_id = parsed.get("id")
                    if msg_id and msg_id in pending_futures:
                        fut = pending_futures.pop(msg_id)
                        if not fut.done():
                            fut.set_result(parsed)
                    elif parsed.get("method") == "Runtime.consoleAPICalled":
                        args = parsed.get("params", {}).get("args", [])
                        texts = [a.get("value") or a.get("description") or "" for a in args]
                        print(f"  [RENDERER CONSOLE]: {' '.join(str(t) for t in texts)}")
            except Exception as e:
                pass

        reader_task = asyncio.create_task(reader_loop())

        async def send_cmd(method, params=None):
            nonlocal req_id
            curr_id = req_id
            req_id += 1
            loop = asyncio.get_running_loop()
            fut = loop.create_future()
            pending_futures[curr_id] = fut
            await ws.send(json.dumps({"id": curr_id, "method": method, "params": params or {}}))
            return await asyncio.wait_for(fut, timeout=15.0)

        async def eval_js(expr):
            res = await send_cmd("Runtime.evaluate", {
                "expression": expr,
                "awaitPromise": True,
                "returnByValue": True
            })
            if "exceptionDetails" in res.get("result", {}):
                raise RuntimeError(f"CDP Exception: {res['result']['exceptionDetails']}")
            return res.get("result", {}).get("result", {}).get("value")

        # Aktifkan runtime
        await send_cmd("Runtime.enable")

        await asyncio.sleep(1.0)

        # Navigasi ke Search
        print("\n[Langkah 1] Navigasi ke Search dan cari 'Di Sela Waktu Tersisa The Cloves and The Tobacco'...")
        await eval_js("document.querySelector('#nav-search')?.click()")
        await asyncio.sleep(0.5)

        # Ketik kueri pencarian
        query = "Di Sela Waktu Tersisa The Cloves and The Tobacco"
        await eval_js(f"""
        (() => {{
            const el = document.querySelector('#input-search');
            if (el) {{
                const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                setter.call(el, {json.dumps(query)});
                el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                el.dispatchEvent(new Event('change', {{ bubbles: true }}));
            }}
        }})()
        """)

        # Tunggu hasil pencarian muncul
        results_count = 0
        for _ in range(25):
            await asyncio.sleep(0.4)
            results_count = await eval_js("document.querySelectorAll('.track-row-item').length") or 0
            if results_count > 0:
                break
        print(f"Hasil pencarian: {results_count} trek")

        # Ambil daftar judul dan videoId yang tampil
        tracks_dom = await eval_js("""
        (() => {
            const rows = document.querySelectorAll('.track-row-item');
            return Array.from(rows).map((r, i) => {
                const title = r.querySelector('span[style*="ellipsis"]')?.innerText || r.innerText.split('\\n')[0];
                return { index: i, title: title.trim() };
            });
        })()
        """)
        print(f"Daftar trek DOM: {json.dumps(tracks_dom[:4], indent=2)}")

        # Klik lagu pertama: "Di Sela Waktu Tersisa"
        print("\n[Langkah 2] Mengklik trek 0: 'Di Sela Waktu Tersisa'...")
        t_click = time.time()
        await eval_js("document.querySelectorAll('.track-row-item')[0]?.click()")

        # Monitor status selama 25 detik
        print("\n[Langkah 3] Memantau status pemutaran...")
        for sec in range(25):
            await asyncio.sleep(1.0)
            status_info = await eval_js("""
            (() => {
                const a = document.querySelector('audio');
                const footer = document.querySelector('footer');
                const errEl = document.querySelector('[class*="error"], [style*="color: rgb(248, 113, 113)"], [style*="color: #f87171"]');
                return {
                    audioPaused: a ? a.paused : true,
                    audioCurrentTime: a ? a.currentTime : 0,
                    audioSrc: a ? a.src : '',
                    footerText: footer ? footer.innerText.split('\\n').slice(0, 3).join(' | ') : '',
                    errorText: errEl ? errEl.innerText : null
                };
            })()""")
            print(f"t={sec+1}s: paused={status_info['audioPaused']}, curTime={status_info['audioCurrentTime']:.2f}s, footer='{status_info['footerText']}', error='{status_info['errorText']}'")
            if status_info["errorText"] and ("5 trek berturut-turut" in status_info["errorText"] or "dihentikan" in status_info["errorText"]):
                print(f"\n>>> TERDETEKSI GALAT LOOP GUARD: {status_info['errorText']} <<<")
                break
            if not status_info["audioPaused"] and status_info["audioCurrentTime"] > 2.0:
                print(f"\n>>> BERHASIL TERPUTAR: {status_info['footerText']} pada t={sec+1}s! <<<")
                break

        reader_task.cancel()
        proc.kill()

if __name__ == "__main__":
    asyncio.run(main())
