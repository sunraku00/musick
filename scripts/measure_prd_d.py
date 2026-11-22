"""
scripts/measure_prd_d.py
Pengukuran Private Working Set (PWS) Kondisi D PRD:
"Antrean / Playlist 500 lagu dimuat dan dirender aktif di DOM (Target <= 250 MB)"
"""

import subprocess
import time
import os
import json
import urllib.request
import asyncio
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
TEMP_USER_DATA = r"C:\Users\Asus\AppData\Local\Temp\musick_pws_d_real"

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
    time.sleep(2.5)

    req = urllib.request.urlopen("http://127.0.0.1:9222/json")
    data = json.loads(req.read().decode())
    ws_url = [p["webSocketDebuggerUrl"] for p in data if p.get("type") == "page"][0]
    
    async with websockets.connect(ws_url, max_size=10_000_000) as ws:
        # 1. Muat 500 lagu ke DB & ke PlayerContext state
        eval_resp = await ws.send(json.dumps({
            "id": 1,
            "method": "Runtime.evaluate",
            "params": {
                "expression": """
                (async () => {
                    const tracks = Array.from({ length: 500 }, (_, i) => ({
                        id: `ytmusic:track_scale_${String(i).padStart(4, '0')}`,
                        source: 'mock',
                        sourceId: `track_scale_${String(i).padStart(4, '0')}`,
                        title: `Trek Skala Uji #${i+1} - Judul Panjang Pengujian Render Memori DOM`,
                        artists: [{ id: 'a1', name: 'Artis Pengujian Skala 500' }],
                        album: { id: 'alb1', title: 'Album Skala 500 Lagu' },
                        durationSec: 180 + (i % 60),
                        isAvailable: true
                    }));
                    
                    // Simpan ke SQLite
                    if (window.musicApi?.dbSaveQueue) {
                        await window.musicApi.dbSaveQueue(tracks);
                    }
                    
                    // Muat langsung ke state React PlayerContext
                    if (window.__playerContextForTest?.setQueue) {
                        window.__playerContextForTest.setQueue(tracks, 0);
                    }

                    // Buka Panel Antrean agar 500 item aktif dirender di DOM
                    const btnQueue = document.querySelector('#btn-toggle-queue');
                    if (btnQueue) {
                        btnQueue.click();
                    }

                    return tracks.length;
                })()
                """,
                "awaitPromise": True,
                "returnByValue": True
            }
        }))
        
        # 2. Tunggu render stabil di DOM
        await asyncio.sleep(4.0)

        # Hitung jumlah elemen antrean yang berhasil dirender di DOM
        dom_check_id = 2
        await ws.send(json.dumps({
            "id": dom_check_id,
            "method": "Runtime.evaluate",
            "params": {
                "expression": """
                (() => {
                    const items = document.querySelectorAll('div[data-index], div[role="listitem"], .queue-track-item, button[title*="Hapus"]');
                    return {
                        renderedElements: items.length,
                        queueLengthInContext: window.__playerContextForTest?.state?.queue?.length || 0,
                        isQueueOpen: window.__playerContextForTest?.isQueueOpen || false
                    };
                })()
                """,
                "returnByValue": True
            }
        }))
        
        raw_info = await ws.recv()
        info_json = json.loads(raw_info)
        render_stats = info_json.get("result", {}).get("result", {}).get("value", {})
        print("Status Render DOM & State:")
        print(f"  - Panjang Antrean di State: {render_stats.get('queueLengthInContext')} trek")
        print(f"  - Panel Antrean Terbuka: {render_stats.get('isQueueOpen')}")
        print(f"  - Elemen Item yang Dirender: {render_stats.get('renderedElements')} elemen")

    # 3. Ukur PWS stabil Kondisi D
    time.sleep(1.0)
    procs = get_musick_processes()
    total = sum(p["PWS_MB"] for p in procs if p.get("PWS_MB"))
    passed = total <= 250
    print(f"\n==========================================")
    print(f"Kondisi D: Antrean 500 Lagu Dirender Aktif (Target <= 250 MB)")
    print(f"Total PWS: {total:.2f} MB ({len(procs)} proses) -> {'LULUS' if passed else 'DI ATAS ANGGARAN'}")
    for p in procs:
        print(f"  - {p['Name']} (PID {p['Id']}): {p['PWS_MB']} MB")
    print("==========================================")

    proc.kill()
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)

if __name__ == "__main__":
    asyncio.run(test_condition_d())
