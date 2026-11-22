import subprocess
import time
import os

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PYTHON_EXE = r"D:\anti-VibeCode\musiiiicccck\python-3.12.8-embed\python.exe"
SCRIPT_PATH = r"D:\anti-VibeCode\musiiiicccck\bridge\bridge_rpc.py"

def get_pws_of_pid(pid):
    cmd = f'(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess = {pid}").WorkingSetPrivate'
    res = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    try:
        return round(int(res.stdout.strip()) / (1024 * 1024), 2)
    except:
        return 0.0

def main():
    print("=== PENGUKURAN TRADE-OFF MEMORI BRIDGE WARMING ===")
    
    # Ukur proses Python idle sendirian
    proc_py = subprocess.Popen([PYTHON_EXE, SCRIPT_PATH], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    time.sleep(1.0)
    py_idle_pws = get_pws_of_pid(proc_py.pid)
    print(f"PWS Proses Python Bridge Idle: {py_idle_pws} MB")
    proc_py.kill()

    # Ukur proses Musick.exe tanpa bridge (Kondisi A)
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(1.0)
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = r"C:\Users\Asus\AppData\Local\Temp\musick_mem_test"
    proc_app = subprocess.Popen([TARGET_EXE], env=env)
    time.sleep(2.5)

    # Dapatkan semua PID Musick
    cmd_pids = '(Get-Process -Name Musick).Id'
    res = subprocess.run(["powershell", "-NoProfile", "-Command", cmd_pids], capture_output=True, text=True)
    musick_pids = [int(p.strip()) for p in res.stdout.strip().split() if p.strip()]
    
    app_pws_total = sum(get_pws_of_pid(pid) for pid in musick_pids)
    print(f"PWS Musick.exe (Kondisi A - bridge belum aktif, {len(musick_pids)} proses): {app_pws_total:.2f} MB")
    for pid in musick_pids:
        print(f"  - PID {pid}: {get_pws_of_pid(pid)} MB")

    print(f"\nJika Bridge dinyalakan sejak startup (Warming):")
    print(f"Total PWS Startup = {app_pws_total:.2f} MB + {py_idle_pws:.2f} MB = {app_pws_total + py_idle_pws:.2f} MB")
    print(f"Batas PRD Kondisi A adalah <= 150 MB.")
    if app_pws_total + py_idle_pws <= 150.0:
        print(f"Hasil: {app_pws_total + py_idle_pws:.2f} MB MASIH DI BAWAH 150 MB (AMAN)")
    else:
        print(f"Hasil: {app_pws_total + py_idle_pws:.2f} MB MELEBIHI 150 MB (TIDAK AMAN)")

    proc_app.kill()
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)

if __name__ == "__main__":
    main()
