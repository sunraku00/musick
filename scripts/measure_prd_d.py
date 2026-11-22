import subprocess
import time
import os
import json
import urllib.request
import asyncio
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
TEMP_USER_DATA = r"C:\Users\Asus\AppData\Local\Temp\musick_pws_d"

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

async def test_condition_d():
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(1)

    if os.path.exists(TEMP_USER_DATA):
        import shutil
        shutil.rmtree(TEMP_USER_DATA, ignore_errors=True)
    os.makedirs(TEMP_USER_DATA, exist_ok=True)

    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    env["MUSICK_USER_DATA"] = TEMP_USER_DATA

    proc = subprocess.Popen([TARGET_EXE, "--remote-debugging-port=9222"], env=env)
    time.sleep(2.0)

    # Isi antrean dengan 500 trek via API
    req = urllib.request.urlopen("http://127.0.0.1:9222/json")
    data = json.loads(req.read().decode())
    ws_url = [p["webSocketDebuggerUrl"] for p in data if p.get("type") == "page"][0]
    async with websockets.connect(ws_url) as ws:
        await ws.send(json.dumps({
            "id": 1,
            "method": "Runtime.evaluate",
            "params": {
                "expression": """
                (async () => {
                    const tracks = Array.from({ length: 500 }, (_, i) => ({
                        id: `ytmusic:track_500_${String(i).padStart(4, '0')}`,
                        source: 'ytmusic',
                        sourceId: `track_500_${String(i).padStart(4, '0')}`,
                        title: `Trek Skala Uji #${i+1}`,
                        artists: [{ id: 'a1', name: 'Artis Uji 500' }],
                        album: { id: 'alb1', title: 'Album Skala 500' },
                        durationSec: 180,
                        isAvailable: true
                    }));
                    if (window.musicApi?.dbSaveQueue) {
                        await window.musicApi.dbSaveQueue(tracks);
                    }
                    return tracks.length;
                })()
                """,
                "awaitPromise": True,
                "returnByValue": True
            }
        }))
        await asyncio.sleep(2.0)

    # Ukur Kondisi D
    procs = get_musick_processes()
    total = sum(p["PWS_MB"] for p in procs if p.get("PWS_MB"))
    passed = total <= 250
    print(f"\n==========================================")
    print(f"Kondisi D: Antrean 500 Lagu (Target <= 250 MB)")
    print(f"Total PWS: {total:.2f} MB ({len(procs)} proses) -> {'LULUS' if passed else 'DI ATAS ANGGARAN'}")
    for p in procs:
        print(f"  - {p['Name']} (PID {p['Id']}): {p['PWS_MB']} MB")

    proc.kill()
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)

if __name__ == "__main__":
    asyncio.run(test_condition_d())
