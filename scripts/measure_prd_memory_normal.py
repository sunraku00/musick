import subprocess
import time
import os
import json

TARGET_EXE = r"D:\test-install-musick\Musick.exe"

def get_musick_processes():
    # Mengambil proses Musick dan Python milik Musick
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
        $res += [PSCustomObject]@{
            Id = $pid_val
            Name = $proc.ProcessName
            PWS_MB = [math]::Round($pws / 1MB, 2)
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
    except Exception as e:
        return []

def print_pws(label):
    procs = get_musick_processes()
    total = sum(p["PWS_MB"] for p in procs if p.get("PWS_MB"))
    print(f"\n--- {label} ---")
    print(f"Total PWS: {total:.2f} MB ({len(procs)} proses):")
    for p in procs:
        print(f"  [{p['Name']} PID {p['Id']}]: {p['PWS_MB']} MB")
    return total

def main():
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(1)

    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = r"C:\Users\Asus\AppData\Local\Temp\musick_prd_mem"
    
    # Buka normal tanpa remote debugging port
    proc = subprocess.Popen([TARGET_EXE], env=env)
    time.sleep(3.0)

    # 1. Kondisi A: Startup idle (bridge belum aktif)
    pws_a = print_pws("Kondisi A: Startup Idle (Bridge Belum Aktif) [Target <= 150 MB]")

    proc.kill()
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)

if __name__ == "__main__":
    main()
