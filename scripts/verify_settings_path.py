import asyncio
import json
import os
import subprocess
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9222
ISOLATED_DATA = r"C:\Users\Asus\AppData\Local\Temp\musick_verify_settings"

async def check_path(mode="isolated"):
    # Proteksi: dilarang taskkill /IM Musick.exe demi keamanan proses pengguna
    time.sleep(0.5)

    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    if mode == "isolated":
        os.makedirs(ISOLATED_DATA, exist_ok=True)
        env["MUSICK_USER_DATA"] = ISOLATED_DATA
    else:
        if "MUSICK_USER_DATA" in env:
            env["MUSICK_USER_DATA"] = os.path.join(os.environ.get("TEMP", r"C:\temp"), "musick_verify_settings_default")

    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(2.0)

    req = urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json")
    data = json.loads(req.read().decode())
    ws_url = [p["webSocketDebuggerUrl"] for p in data if p.get("type") == "page"][0]

    async with websockets.connect(ws_url) as ws:
        # Buka Settings
        await ws.send(json.dumps({
            "id": 1,
            "method": "Runtime.evaluate",
            "params": {
                "expression": "document.querySelector('#nav-settings')?.click()",
                "awaitPromise": True,
                "returnByValue": True
            }
        }))
        await ws.recv()
        await asyncio.sleep(1.0)

        # Ambil teks info dan lokasi data
        await ws.send(json.dumps({
            "id": 2,
            "method": "Runtime.evaluate",
            "params": {
                "expression": """
                (() => {
                    const versionInfo = document.querySelector('#app-version-info')?.innerText || '';
                    const dataPath = document.querySelector('#app-userdata-path')?.innerText || '';
                    return { versionInfo, dataPath };
                })()
                """,
                "returnByValue": True
            }
        }))
        while True:
            raw = await ws.recv()
            msg = json.loads(raw)
            if msg.get("id") == 2:
                res = msg.get("result", {}).get("result", {}).get("value", {})
                print(f"[{mode.upper()}] Pengaturan -> Tentang:")
                print("  - Version info:", res.get("versionInfo"))
                print("  - User data path:", res.get("dataPath"))
                break

    try:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
    except Exception:
        proc.kill()

async def main():
    await check_path(mode="isolated")
    await check_path(mode="default")

if __name__ == "__main__":
    asyncio.run(main())
