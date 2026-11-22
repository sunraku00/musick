"""
scripts/capture_screenshots.py
Menangkap screenshot nyata tombol shuffle, repeat (off, all, one), dialog duplikat antrean,
dan Pengaturan > Tentang via Chrome DevTools Protocol (Page.captureScreenshot).
Disimpan ke direktori artefak.
"""

import asyncio
import base64
import json
import os
import subprocess
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
OUTPUT_DIR = r"C:\Users\Asus\.gemini\antigravity\brain\823a230e-7c23-4c46-9d0f-ca1b91b86dc2\screenshots"
PORT = 9222

os.makedirs(OUTPUT_DIR, exist_ok=True)

msg_id = 0
def next_id():
    global msg_id
    msg_id += 1
    return msg_id

async def cdp_eval(ws, expr):
    req_id = next_id()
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
                raise RuntimeError(res["exceptionDetails"])
            return res.get("result", {}).get("value")

async def cdp_capture_screenshot(ws, filename, clip=None):
    req_id = next_id()
    params = {"format": "png"}
    if clip:
        params["clip"] = clip
    msg = {
        "id": req_id,
        "method": "Page.captureScreenshot",
        "params": params
    }
    await ws.send(json.dumps(msg))
    while True:
        resp = json.loads(await ws.recv())
        if resp.get("id") == req_id:
            data = resp.get("result", {}).get("data")
            filepath = os.path.join(OUTPUT_DIR, filename)
            with open(filepath, "wb") as f:
                f.write(base64.b64decode(data))
            print(f"Saved screenshot: {filepath}")
            return filepath

async def get_element_rect(ws, selector):
    expr = f"""
    (() => {{
        const el = document.querySelector({json.dumps(selector)});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {{ x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 }};
    }})()
    """
    return await cdp_eval(ws, expr)

async def main():
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(0.5)

    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = r"C:\Users\Asus\AppData\Local\Temp\musick_test_screenshots"

    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(2.5)

    try:
        endpoint = f"http://127.0.0.1:{PORT}/json"
        with urllib.request.urlopen(endpoint) as r:
            tabs = json.loads(r.read().decode())
            ws_url = [t["webSocketDebuggerUrl"] for t in tabs if t.get("type") == "page"][0]

        async with websockets.connect(ws_url, max_size=20*1024*1024) as ws:
            # Cari dan putar lagu agar PlayerBar aktif
            await cdp_eval(ws, "document.getElementById('nav-search')?.click()")
            await asyncio.sleep(0.5)

            # Set input kueri
            await cdp_eval(ws, """
                (() => {
                    const el = document.getElementById('input-search');
                    if (el) {
                        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                        if (setter) setter.call(el, 'dan sheila on 7');
                        else el.value = 'dan sheila on 7';
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                })()
            """)
            await asyncio.sleep(2.5)

            # Klik lagu pertama
            await cdp_eval(ws, """
                (() => {
                    const row = document.querySelector('.track-row-item');
                    if (row) row.click();
                })()
            """)
            await asyncio.sleep(2.0)

            # 1. Screenshot tombol Shuffle (Off)
            rect_shuffle = await get_element_rect(ws, "#btn-shuffle")
            # padding clip
            clip_shuffle = {
                "x": max(0, rect_shuffle["x"] - 10),
                "y": max(0, rect_shuffle["y"] - 10),
                "width": rect_shuffle["width"] + 20,
                "height": rect_shuffle["height"] + 20,
                "scale": 1
            } if rect_shuffle else None
            await cdp_capture_screenshot(ws, "btn_shuffle_off.png", clip_shuffle)

            # Klik shuffle -> On
            await cdp_eval(ws, "document.getElementById('btn-shuffle')?.click()")
            await asyncio.sleep(0.5)
            await cdp_capture_screenshot(ws, "btn_shuffle_on.png", clip_shuffle)

            # Kembalikan shuffle ke Off
            await cdp_eval(ws, "document.getElementById('btn-shuffle')?.click()")
            await asyncio.sleep(0.5)

            # 2. Screenshot tombol Repeat (Off, All, One)
            rect_repeat = await get_element_rect(ws, "#btn-repeat")
            clip_repeat = {
                "x": max(0, rect_repeat["x"] - 10),
                "y": max(0, rect_repeat["y"] - 10),
                "width": rect_repeat["width"] + 20,
                "height": rect_repeat["height"] + 20,
                "scale": 1
            } if rect_repeat else None

            # Repeat Off
            await cdp_capture_screenshot(ws, "btn_repeat_off.png", clip_repeat)

            # Klik -> Repeat All
            await cdp_eval(ws, "document.getElementById('btn-repeat')?.click()")
            await asyncio.sleep(0.5)
            await cdp_capture_screenshot(ws, "btn_repeat_all.png", clip_repeat)

            # Klik -> Repeat One
            await cdp_eval(ws, "document.getElementById('btn-repeat')?.click()")
            await asyncio.sleep(0.5)
            await cdp_capture_screenshot(ws, "btn_repeat_one.png", clip_repeat)

            # Klik -> kembali ke Repeat Off
            await cdp_eval(ws, "document.getElementById('btn-repeat')?.click()")
            await asyncio.sleep(0.5)

            # 3. Screenshot PlayerBar penuh
            rect_bar = await get_element_rect(ws, "footer")
            clip_bar = {
                "x": rect_bar["x"],
                "y": rect_bar["y"],
                "width": rect_bar["width"],
                "height": rect_bar["height"],
                "scale": 1
            } if rect_bar else None
            await cdp_capture_screenshot(ws, "player_bar_full.png", clip_bar)

            # 4. Trigger DuplicateQueueModal
            # Klik tombol .btn-add-to-queue pada baris lagu yang sedang dimainkan
            await cdp_eval(ws, """
                (() => {
                    const btn = document.querySelector('.btn-add-to-queue');
                    if (btn) btn.click();
                })()
            """)
            await asyncio.sleep(1.0)
            rect_modal = await get_element_rect(ws, "#modal-duplicate-queue")
            clip_modal = {
                "x": max(0, rect_modal["x"] - 20),
                "y": max(0, rect_modal["y"] - 20),
                "width": rect_modal["width"] + 40,
                "height": rect_modal["height"] + 40,
                "scale": 1
            } if rect_modal else None
            await cdp_capture_screenshot(ws, "modal_duplicate_queue.png", clip_modal)

            # Tutup modal
            await cdp_eval(ws, "document.getElementById('btn-cancel-duplicate-queue')?.click()")
            await asyncio.sleep(0.5)

            # 5. Screenshot Pengaturan > Tentang
            await cdp_eval(ws, "document.getElementById('nav-settings')?.click()")
            await asyncio.sleep(1.0)
            await cdp_capture_screenshot(ws, "settings_about_page.png")

            print("Semua tangkapan layar berhasil disimpan!")
    finally:
        subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)

if __name__ == "__main__":
    asyncio.run(main())
