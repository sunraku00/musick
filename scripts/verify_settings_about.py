import asyncio
import websockets
import json
import urllib.request
import subprocess
import os
import time

async def check_about():
    env = os.environ.copy()
    env['MUSICK_TEST_HARNESS'] = '1'
    env['MUSICK_USER_DATA'] = r'C:\Users\Asus\AppData\Local\Temp\musick_iso_about'
    proc = subprocess.Popen([r'D:\test-install-musick\Musick.exe', '--remote-debugging-port=9222'], env=env)
    time.sleep(2.5)
    try:
        with urllib.request.urlopen('http://127.0.0.1:9222/json') as r:
            targets = json.loads(r.read().decode())
            ws_url = [t['webSocketDebuggerUrl'] for t in targets if t.get('type') == 'page'][0]
        async with websockets.connect(ws_url) as ws:
            async def eval_js(expr):
                await ws.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': expr, 'returnByValue': True, 'awaitPromise': True}}))
                return json.loads(await ws.recv())['result']['result'].get('value')
            
            # Navigasi ke settings
            await eval_js("document.getElementById('nav-settings')?.click()")
            await asyncio.sleep(1)
            info = await eval_js("document.getElementById('app-version-info')?.textContent")
            path = await eval_js("document.getElementById('app-userdata-path')?.textContent")
            print('Version Info:', info)
            print('User Data Path:', path)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=2)
        except Exception:
            proc.kill()

if __name__ == '__main__':
    asyncio.run(check_about())
