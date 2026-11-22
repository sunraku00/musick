"""
scripts/measure_memory_prd_strict.py
Pengukuran ketat PWS (Private Working Set) sesuai definisi PRD asli:
- Kondisi A: Startup idle di Beranda (bridge belum aktif) <= 150 MB
- Kondisi B: Bridge aktif diam (setelah pencarian, tunggu 60s, tidak memutar) <= 200 MB
- Kondisi C: Memutar aktif (audio streaming Opus 160 kbps) <= 250 MB
- Kondisi D: Antrean 500 lagu dirender aktif di DOM <= 250 MB

Masing-masing diukur 3 kali pada installer final D:\test-install-musick\Musick.exe.
"""

import asyncio
import json
import os
import subprocess
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9222

def kill_musick():
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(0.5)

def get_musick_processes_pws():
    cmd = """
    $musick = Get-Process -Name Musick -ErrorAction SilentlyContinue
    $pids = $musick.Id
    $py = Get-Process -Name python -ErrorAction SilentlyContinue | Where-Object {
        $p = $_
        $parent = (Get-CimInstance Win32_Process -Filter "ProcessId = $($p.Id)").ParentProcessId
        $pids -contains $parent
    }
    $allPids = @($pids) + @($py.Id)
    $res = @()
    foreach ($pid_val in $allPids) {
        if (-not $pid_val) { continue }
        $pws = (Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess = $pid_val" -ErrorAction SilentlyContinue).WorkingSetPrivate
        $proc = Get-Process -Id $pid_val -ErrorAction SilentlyContinue
        if ($proc) {
            $mb = 0.0
            if ($pws) {
                $mb = [double][math]::Round($pws / 1MB, 2)
            }
            $res += [PSCustomObject]@{
                Id = $pid_val
                Name = $proc.ProcessName
                PWS_MB = $mb
            }
        }
    }
    $res | ConvertTo-Json
    """
    out = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    try:
        data = json.loads(out.stdout)
        if isinstance(data, dict):
            data = [data]
        return data
    except Exception:
        return []

async def connect_cdp():
    endpoint = f"http://127.0.0.1:{PORT}/json"
    for _ in range(30):
        try:
            with urllib.request.urlopen(endpoint, timeout=1) as resp:
                tabs = json.loads(resp.read().decode())
                for tab in tabs:
                    if tab.get("type") == "page" and "webSocketDebuggerUrl" in tab:
                        return await websockets.connect(tab["webSocketDebuggerUrl"], max_size=20*1024*1024)
        except Exception:
            await asyncio.sleep(0.5)
    raise RuntimeError("Failed to connect to CDP")

msg_id = 0
async def cdp_eval(ws, expr):
    global msg_id
    msg_id += 1
    req = {
        "id": msg_id,
        "method": "Runtime.evaluate",
        "params": {"expression": expr, "awaitPromise": True, "returnByValue": True}
    }
    await ws.send(json.dumps(req))
    while True:
        raw = await ws.recv()
        resp = json.loads(raw)
        if resp.get("id") == msg_id:
            res = resp.get("result", {})
            if "exceptionDetails" in res:
                raise RuntimeError(res["exceptionDetails"])
            return res.get("result", {}).get("value")

async def measure_condition_a():
    # Cold start, tunggu 3 detik di Beranda tanpa menyentuh pencarian
    user_data = f"C:\\Users\\Asus\\AppData\\Local\\Temp\\musick_pws_strict_a_{int(time.time())}"
    kill_musick()
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = user_data
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(3.0)
    try:
        ws = await connect_cdp()
        await asyncio.sleep(1.0)
        procs = get_musick_processes_pws()
        total = sum(p["PWS_MB"] for p in procs)
        await ws.close()
        return total, procs
    finally:
        kill_musick()

async def measure_condition_b():
    # Bridge aktif diam: lakukan pencarian, lalu tunggu 60 detik tanpa memutar lagu
    user_data = f"C:\\Users\\Asus\\AppData\\Local\\Temp\\musick_pws_strict_b_{int(time.time())}"
    kill_musick()
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = user_data
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(3.0)
    try:
        ws = await connect_cdp()
        await cdp_eval(ws, "document.getElementById('nav-search')?.click()")
        await asyncio.sleep(0.5)
        # Search query
        await cdp_eval(ws, """
            (() => {
                const el = document.getElementById('input-search');
                if (el) {
                    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                    if (setter) setter.call(el, 'sheila on 7');
                    else el.value = 'sheila on 7';
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                }
            })()
        """)
        # Tunggu hasil pencarian selesai
        await asyncio.sleep(3.0)
        print("  Pencarian selesai, sekarang menunggu 60 detik diam sesuai definisi PRD Kondisi B...")
        for s in range(6):
            await asyncio.sleep(10.0)
            print(f"  ...tunggu {(s+1)*10}s/60s")
        procs = get_musick_processes_pws()
        total = sum(p["PWS_MB"] for p in procs)
        await ws.close()
        return total, procs
    finally:
        kill_musick()

async def measure_condition_c():
    # Memutar aktif (audio streaming)
    user_data = f"C:\\Users\\Asus\\AppData\\Local\\Temp\\musick_pws_strict_c_{int(time.time())}"
    kill_musick()
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = user_data
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(3.0)
    try:
        ws = await connect_cdp()
        await cdp_eval(ws, "document.getElementById('nav-search')?.click()")
        await asyncio.sleep(0.5)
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
        await asyncio.sleep(3.0)
        # Klik baris pertama untuk memutar
        await cdp_eval(ws, """
            (() => {
                const row = document.querySelector('.track-row-item');
                if (row) row.click();
            })()
        """)
        # Tunggu sampai audio benar-benar playing
        for _ in range(20):
            await asyncio.sleep(0.5)
            st = await cdp_eval(ws, "document.querySelector('audio')?.currentTime || 0")
            if st > 1.0:
                break
        print(f"  Audio sedang memutar: curTime={st:.2f}s")
        await asyncio.sleep(5.0)
        procs = get_musick_processes_pws()
        total = sum(p["PWS_MB"] for p in procs)
        await ws.close()
        return total, procs
    finally:
        kill_musick()

async def measure_condition_d():
    # Antrean 500 lagu dirender aktif di DOM
    user_data = f"C:\\Users\\Asus\\AppData\\Local\\Temp\\musick_pws_strict_d_{int(time.time())}"
    kill_musick()
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = user_data
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    time.sleep(3.0)
    try:
        ws = await connect_cdp()
        await cdp_eval(ws, """
        (async () => {
            const tracks = Array.from({ length: 500 }, (_, i) => ({
                id: `ytmusic:track_scale_${String(i).padStart(4, '0')}`,
                source: 'mock',
                sourceId: `track_scale_${String(i).padStart(4, '0')}`,
                title: `Trek Skala Uji #${i+1} - Pengujian Render DOM 500`,
                artists: [{ id: 'a1', name: 'Artis Skala 500' }],
                album: { id: 'alb1', title: 'Album 500' },
                durationSec: 180,
                isAvailable: true
            }));
            if (window.musicApi?.dbSaveQueue) await window.musicApi.dbSaveQueue(tracks);
            if (window.__playerContextForTest?.setQueue) window.__playerContextForTest.setQueue(tracks, 0);
            const btnQueue = document.querySelector('#btn-toggle-queue');
            if (btnQueue) btnQueue.click();
            return true;
        })()
        """)
        await asyncio.sleep(4.0)
        procs = get_musick_processes_pws()
        total = sum(p["PWS_MB"] for p in procs)
        await ws.close()
        return total, procs
    finally:
        kill_musick()

async def run_all():
    print("==================================================")
    print("PENGUKURAN KETAT MEMORI SESUAI DEFINISI ASLI PRD (3x PENGULANGAN)")
    print("==================================================")

    results = {}
    for cond_name, fn, budget in [
        ("Kondisi A (Cold Start, Bridge Belum Aktif, <=150 MB)", measure_condition_a, 150),
        ("Kondisi B (Bridge Aktif Diam, Tunggu 60s, <=200 MB)", measure_condition_b, 200),
        ("Kondisi C (Memutar Aktif, <=250 MB)", measure_condition_c, 250),
        ("Kondisi D (Antrean 500 Lagu Dirender Aktif, <=250 MB)", measure_condition_d, 250),
    ]:
        print(f"\n--- Mengukur {cond_name} ---")
        cond_data = []
        for i in range(3):
            print(f"Pengulangan #{i+1}...")
            tot, procs = await fn()
            print(f"  Hasil #{i+1}: {tot:.2f} MB ({len(procs)} proses)")
            cond_data.append((tot, procs))
        results[cond_name] = {
            "budget": budget,
            "data": cond_data,
            "min": min(d[0] for d in cond_data),
            "max": max(d[0] for d in cond_data),
            "avg": sum(d[0] for d in cond_data) / 3.0
        }

    print("\n==================================================")
    print("RINGKASAN HASIL PENGUKURAN 3x:")
    for name, r in results.items():
        status = "LULUS" if r["max"] <= r["budget"] else "DI ATAS TARGET"
        print(f"{name}:")
        print(f"  Rentang: {r['min']:.2f} MB - {r['max']:.2f} MB (Rata-rata: {r['avg']:.2f} MB) | Target: <={r['budget']} MB -> {status}")
        last_procs = r["data"][-1][1]
        print(f"  Rincian Proses (Contoh run #3, {len(last_procs)} proses):")
        for p in last_procs:
            print(f"    - {p['Name']} (PID {p['Id']}): {p['PWS_MB']} MB")
    print("==================================================")

if __name__ == "__main__":
    asyncio.run(run_all())
