import subprocess
import time
import json
import sys

PYTHON_EXE = r"D:\anti-VibeCode\musiiiicccck\python-3.12.8-embed\python.exe"
SCRIPT_PATH = r"D:\anti-VibeCode\musiiiicccck\bridge\bridge_rpc.py"

def measure_run():
    print("Mengukur Cold Start vs Warm...")
    
    # 1. Cold start: spawn subprocess and send resolve for aNvnHaYq0Ag
    t0 = time.time()
    proc = subprocess.Popen(
        [PYTHON_EXE, SCRIPT_PATH],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True
    )
    t_spawn = time.time() - t0
    print(f"Spawn proses Python: {t_spawn*1000:.1f} ms")

    # Send resolve request
    req1 = {"id": 1, "method": "resolve", "params": {"sourceId": "aNvnHaYq0Ag"}}
    t1 = time.time()
    proc.stdin.write(json.dumps(req1) + "\n")
    proc.stdin.flush()

    line1 = proc.stdout.readline()
    t_cold_resolve = time.time() - t1
    print(f"Cold resolve (termasuk import yt-dlp & network request): {t_cold_resolve:.2f} s")
    resp1 = json.loads(line1)
    print("Resp1 success:", "result" in resp1, "error:", resp1.get("error"))

    # 2. Warm resolve: send another resolve request to the same running process
    req2 = {"id": 2, "method": "resolve", "params": {"sourceId": "4gXzDIPD-hA"}}
    t2 = time.time()
    proc.stdin.write(json.dumps(req2) + "\n")
    proc.stdin.flush()

    line2 = proc.stdout.readline()
    t_warm_resolve = time.time() - t2
    print(f"Warm resolve (yt-dlp sudah ter-import & sesi aktif): {t_warm_resolve:.2f} s")
    resp2 = json.loads(line2)
    print("Resp2 success:", "result" in resp2, "error:", resp2.get("error"))

    proc.stdin.close()
    proc.wait()

if __name__ == "__main__":
    measure_run()
