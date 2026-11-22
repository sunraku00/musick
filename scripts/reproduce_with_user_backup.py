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
BACKUP_DIR = r"D:\anti-VibeCode\musiiiicccck\backups\profile_backup_20261122_075224"
ISOLATED_DATA = r"C:\Users\Asus\AppData\Local\Temp\musick_user_copy_test"

async def main():
    print("=== PENGUJIAN SALINAN PROFIL PENGGUNA ===")
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(1)

    if os.path.exists(ISOLATED_DATA):
        shutil.rmtree(ISOLATED_DATA, ignore_errors=True)
    shutil.copytree(BACKUP_DIR, ISOLATED_DATA)

    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = ISOLATED_DATA
    
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)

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
        print("GAGAL connect CDP")
        proc.kill()
        sys.exit(1)

    req_id = 1
    pending_futures = {}

    async with websockets.connect(ws_url, max_size=10_000_000) as ws:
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
                        print(f"  [RENDERER]: {' '.join(str(t) for t in texts)}")
            except Exception:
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

        await send_cmd("Runtime.enable")
        await asyncio.sleep(2.0)

        # Status awal pemutar setelah memuat profil pengguna
        initial_status = await eval_js("""
        (() => {
            const footer = document.querySelector('footer');
            const a = document.querySelector('audio');
            return {
                paused: a ? a.paused : true,
                footer: footer ? footer.innerText.split('\\n').slice(0, 3).join(' | ') : ''
            };
        })()
        """)
        print(f"Status awal dengan profil pengguna: paused={initial_status['paused']}, footer='{initial_status['footer']}'")

        # Cari "Di Sela Waktu Tersisa The Cloves and The Tobacco"
        print("Mencari lagu...")
        await eval_js("document.querySelector('#nav-search')?.click()")
        await asyncio.sleep(0.5)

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

        for _ in range(25):
            await asyncio.sleep(0.3)
            cnt = await eval_js("document.querySelectorAll('.track-row-item').length") or 0
            if cnt > 0:
                break

        print(f"Tampil {cnt} hasil. Mengklik lagu index 0...")
        await eval_js("document.querySelectorAll('.track-row-item')[0]?.click()")

        played = False
        for sec in range(12):
            await asyncio.sleep(1.0)
            st = await eval_js("""
            (() => {
                const a = document.querySelector('audio');
                const footer = document.querySelector('footer');
                return {
                    paused: a ? a.paused : true,
                    currentTime: a ? a.currentTime : 0,
                    footer: footer ? footer.innerText.split('\\n').slice(0, 3).join(' | ') : ''
                };
            })()
            """)
            print(f"  t={sec+1}s: paused={st['paused']}, curTime={st['currentTime']:.2f}s, footer='{st['footer']}'")
            if not st['paused'] and st['currentTime'] >= 1.0:
                played = True
                print(f"SUKSES TERPUTAR: {st['footer']} pada t={sec+1}s!")
                break

        assert played, "Gagal memutar lagu pada salinan profil pengguna!"
        reader_task.cancel()
        proc.kill()

if __name__ == "__main__":
    asyncio.run(main())
