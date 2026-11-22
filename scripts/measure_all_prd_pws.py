import subprocess
import time
import os
import json

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
TEMP_USER_DATA = r"C:\Users\Asus\AppData\Local\Temp\musick_pws_measure"

def get_musick_processes():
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
        $pws = (Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess = $pid_val").WorkingSetPrivate
        $proc = Get-Process -Id $pid_val -ErrorAction SilentlyContinue
        if ($proc) {
            $res += [PSCustomObject]@{
                Id = $pid_val
                Name = $proc.ProcessName
                PWS_MB = [math]::Round($pws / 1MB, 2)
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

def print_condition(name, budget_mb):
    procs = get_musick_processes()
    total = sum(p["PWS_MB"] for p in procs if p.get("PWS_MB"))
    passed = total <= budget_mb
    print(f"\n==========================================")
    print(f"{name} (Target <= {budget_mb} MB)")
    print(f"Total PWS: {total:.2f} MB ({len(procs)} proses) -> {'LULUS' if passed else 'DI ATAS ANGGARAN'}")
    for p in procs:
        print(f"  - {p['Name']} (PID {p['Id']}): {p['PWS_MB']} MB")
    return total, procs

def main():
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(1)

    if os.path.exists(TEMP_USER_DATA):
        shutil.rmtree(TEMP_USER_DATA, ignore_errors=True)
    os.makedirs(TEMP_USER_DATA, exist_ok=True)

    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = TEMP_USER_DATA
    
    # 1. Kondisi A: Startup idle, bridge belum aktif
    proc = subprocess.Popen([TARGET_EXE], env=env)
    time.sleep(3.0)
    total_a, procs_a = print_condition("Kondisi A: Startup Idle (Bridge Belum Aktif)", 150)
    proc.kill()
    time.sleep(1)

    # 2. Kondisi B: Bridge aktif diam (setelah pencarian)
    # Jalankan app dengan CDP untuk memicu search & play
    env["MUSICK_TEST_HARNESS"] = "1"
    proc = subprocess.Popen([TARGET_EXE, "--remote-debugging-port=9222"], env=env)
    time.sleep(2.0)

    # Hubungkan CDP dan jalankan search
    import asyncio, websockets
    async def do_actions():
        req = urllib.request.urlopen("http://127.0.0.1:9222/json")
        data = json.loads(req.read().decode())
        ws_url = [p["webSocketDebuggerUrl"] for p in data if p.get("type") == "page"][0]
        async with websockets.connect(ws_url) as ws:
            # Buka Search dan ketik kueri agar bridge menyala
            await ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"expression": "document.querySelector('#nav-search')?.click()"}}))
            await asyncio.sleep(0.5)
            await ws.send(json.dumps({"id": 2, "method": "Runtime.evaluate", "params": {"expression": """
            (() => {
                const el = document.querySelector('#input-search');
                if (el) {
                    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                    setter.call(el, 'sheila on 7');
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                }
            })()
            """}}))
            await asyncio.sleep(2.5)

    import urllib.request
    asyncio.run(do_actions())

    # Ukur Kondisi B: Bridge aktif diam
    time.sleep(1.0)
    total_b, procs_b = print_condition("Kondisi B: Bridge Aktif Diam", 200)

    # Kondisi C: Memutar lagu
    async def do_play():
        req = urllib.request.urlopen("http://127.0.0.1:9222/json")
        data = json.loads(req.read().decode())
        ws_url = [p["webSocketDebuggerUrl"] for p in data if p.get("type") == "page"][0]
        async with websockets.connect(ws_url) as ws:
            await ws.send(json.dumps({"id": 3, "method": "Runtime.evaluate", "params": {"expression": "document.querySelectorAll('.track-row-item')[0]?.click()"}}))
            await asyncio.sleep(4.0)

    asyncio.run(do_play())
    total_c, procs_c = print_condition("Kondisi C: Memutar Musik Aktif", 250)

    proc.kill()
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)

if __name__ == "__main__":
    import shutil
    main()
