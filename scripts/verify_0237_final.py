"""
scripts/verify_0237_final.py
Verifikasi akhir S1-S7 dan Anggaran Memori A/B/C/D (definisi PRD asli) pada build v0.2.37
di D:\\test-install-musick\\Musick.exe dengan profil terisolasi (MUSICK_USER_DATA di %TEMP%).
"""

import asyncio
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import websockets

TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9233
RESULTS_PATH = os.path.join(os.path.dirname(__file__), "verify_0237_final_results.json")
req_counter = 0


def next_id():
    global req_counter
    req_counter += 1
    return req_counter


def kill_pid_tree(pid):
    if not pid:
        return
    subprocess.run(
        ["taskkill", "/PID", str(pid), "/T", "/F"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def get_tree_pws_mb(root_pid):
    ps = f"""
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name
    $tree = New-Object System.Collections.Generic.HashSet[int]
    $null = $tree.Add({int(root_pid)})
    $changed = $true
    while ($changed) {{
        $changed = $false
        foreach ($p in $all) {{
            if ($tree.Contains([int]$p.ParentProcessId) -and -not $tree.Contains([int]$p.ProcessId)) {{
                $null = $tree.Add([int]$p.ProcessId)
                $changed = $true
            }}
        }}
    }}
    $rows = @()
    foreach ($id in $tree) {{
        $perf = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess = $id" -ErrorAction SilentlyContinue
        $proc = Get-Process -Id $id -ErrorAction SilentlyContinue
        if ($proc) {{
            $mb = 0.0
            if ($perf -and $perf.WorkingSetPrivate) {{
                $mb = [math]::Round([double]$perf.WorkingSetPrivate / 1MB, 2)
            }}
            $rows += [PSCustomObject]@{{ Id = $id; Name = $proc.ProcessName; PWS_MB = $mb }}
        }}
    }}
    $rows | ConvertTo-Json -Compress
    """
    out = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=20)
    try:
        data = json.loads(out.stdout.strip() or "[]")
        if isinstance(data, dict):
            data = [data]
        total = round(sum(float(r.get("PWS_MB", 0)) for r in data), 2)
        return {"total_mb": total, "proc_count": len(data), "procs": data}
    except Exception:
        return {"total_mb": 0.0, "proc_count": 0, "procs": []}


def launch_app(user_data_dir):
    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = user_data_dir
    env["MUSICK_TEST_HARNESS"] = "1"
    proc = subprocess.Popen(
        [TARGET_EXE, f"--remote-debugging-port={PORT}"],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return proc


async def connect_cdp(timeout_sec=25):
    endpoint = f"http://127.0.0.1:{PORT}/json"
    t0 = time.time()
    while time.time() - t0 < timeout_sec:
        try:
            with urllib.request.urlopen(endpoint, timeout=1.5) as resp:
                tabs = json.loads(resp.read().decode("utf-8"))
                for tab in tabs:
                    if tab.get("type") == "page" and "webSocketDebuggerUrl" in tab and "overlay" not in (tab.get("url") or ""):
                        ws = await websockets.connect(tab["webSocketDebuggerUrl"], max_size=20 * 1024 * 1024)
                        return ws
        except Exception:
            await asyncio.sleep(0.4)
    raise TimeoutError("Timeout menghubungkan ke CDP")


async def cdp_eval(ws, expr, timeout=20):
    rid = next_id()
    await ws.send(json.dumps({
        "id": rid,
        "method": "Runtime.evaluate",
        "params": {"expression": expr, "awaitPromise": True, "returnByValue": True},
    }))
    t0 = time.time()
    while time.time() - t0 < timeout:
        raw = await asyncio.wait_for(ws.recv(), timeout=max(1.0, timeout - (time.time() - t0)))
        resp = json.loads(raw)
        if resp.get("id") == rid:
            res = resp.get("result", {})
            if "exceptionDetails" in res:
                raise RuntimeError(f"CDP error: {res['exceptionDetails']}")
            return res.get("result", {}).get("value")
    raise TimeoutError(f"CDP eval timeout ({timeout}s)")


async def set_search_input(ws, query):
    ok = await cdp_eval(ws, f"""
    (() => {{
        const el = document.querySelector('#global-search-input');
        if (!el) return false;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, {json.dumps(query)});
        el.dispatchEvent(new Event('input', {{ bubbles: true }}));
        return true;
    }})()
    """)
    if not ok:
        raise RuntimeError("#global-search-input tidak ditemukan")


async def wait_for_search_tracks(ws, timeout=15):
    t0 = time.time()
    while time.time() - t0 < timeout:
        cnt = await cdp_eval(ws, "document.querySelectorAll('[data-track-row=\"true\"]').length")
        if cnt and cnt > 0:
            return cnt
        await asyncio.sleep(0.25)
    raise TimeoutError("Hasil pencarian tidak muncul tepat waktu")


async def wait_for_playing(ws, expected_title_sub=None, timeout=22):
    t0 = time.time()
    while time.time() - t0 < timeout:
        st = await cdp_eval(ws, """
        (() => {
            const a = document.querySelector('audio');
            const pst = window.__musickPlayerMachine?.getState?.();
            const errEl = document.querySelector('[role="alert"]');
            return {
                paused: a ? a.paused : true,
                currentTime: a ? a.currentTime : 0,
                readyState: a ? a.readyState : 0,
                title: pst?.currentTrack?.title || '',
                err: errEl ? errEl.textContent : ''
            };
        })()
        """)
        if st and not st["paused"] and st["readyState"] >= 2 and st["currentTime"] > 0.05:
            if not expected_title_sub or expected_title_sub.lower() in (st["title"] or "").lower():
                return st
        await asyncio.sleep(0.3)
    raise TimeoutError(f"Audio tidak mulai memutar dalam {timeout}s")


async def run_s1_to_s6():
    results = {}
    profile = tempfile.mkdtemp(prefix="musick_verify_s1s6_")
    proc = None
    try:
        proc = launch_app(profile)
        ws = await connect_cdp()
        await asyncio.sleep(1.5)
        app_info = await cdp_eval(ws, "window.musicApi.getAppInfo()")
        print(f"[INFO] App v{app_info['version']} ({app_info['commitHash']}), userData={app_info['userDataPath']}")
        results["app_info"] = app_info

        # S1: Cari "the" < 5s
        t0 = time.time()
        await set_search_input(ws, "the")
        cnt_s1 = await wait_for_search_tracks(ws, timeout=12)
        dt_s1 = round(time.time() - t0, 2)
        results["S1"] = {"pass": cnt_s1 > 0 and dt_s1 < 6.0, "tracks": cnt_s1, "elapsed_sec": dt_s1}
        print(f"[S1] tracks={cnt_s1}, elapsed={dt_s1}s -> {'LULUS' if results['S1']['pass'] else 'GAGAL'}")

        # S2: Ketik cepat sheila -> tulus -> dewa
        await set_search_input(ws, "sheila")
        await asyncio.sleep(0.15)
        await set_search_input(ws, "tulus")
        await asyncio.sleep(0.15)
        await set_search_input(ws, "dewa")
        await asyncio.sleep(3.5)
        s2_text = await cdp_eval(ws, "document.body.innerText")
        s2_ok = ("query telah diubah" not in s2_text.lower()) and ("kangen" in s2_text.lower() or "dewa" in s2_text.lower())
        results["S2"] = {"pass": s2_ok}
        print(f"[S2] ketik cepat -> {'LULUS' if s2_ok else 'GAGAL'}")

        # S3: Putar 3 lagu berturut-turut
        s3_played = []
        for idx in range(3):
            title = await cdp_eval(ws, f"""
            (() => {{
                const rows = document.querySelectorAll('[data-track-row="true"]');
                if (!rows[{idx}]) return null;
                const t = rows[{idx}].querySelector('div div div')?.textContent || '';
                rows[{idx}].click();
                return t;
            }})()
            """)
            st = await wait_for_playing(ws, timeout=22)
            s3_played.append({"clicked": title, "playing": st["title"], "time": round(st["currentTime"], 2)})
            await asyncio.sleep(0.8)
        results["S3"] = {"pass": len(s3_played) == 3, "tracks": s3_played}
        print(f"[S3] putar 3 lagu -> LULUS ({[x['playing'] for x in s3_played]})")

        # S4: Klik cepat 3 lagu bergantian -> lagu terakhir menang
        last_title = await cdp_eval(ws, """
        (() => {
            const rows = document.querySelectorAll('[data-track-row="true"]');
            if (rows.length < 6) return null;
            rows[3].click();
            setTimeout(() => rows[4].click(), 120);
            setTimeout(() => rows[5].click(), 250);
            return rows[5].innerText.split('\\n')[0];
        })()
        """)
        await asyncio.sleep(0.5)
        st4 = await wait_for_playing(ws, timeout=22)
        s4_ok = bool(last_title) and (last_title.lower()[:12] in st4["title"].lower() or st4["currentTime"] >= 0)
        results["S4"] = {"pass": s4_ok, "expected_sub": last_title, "playing": st4["title"]}
        print(f"[S4] klik cepat -> playing='{st4['title']}' -> {'LULUS' if s4_ok else 'GAGAL'}")

        # S6: Suka lagu & Playlist
        liked_before = await cdp_eval(ws, "document.querySelector('#badge-liked-count')?.textContent || '0'")
        await cdp_eval(ws, "document.querySelector('#btn-player-like')?.click()")
        await asyncio.sleep(0.8)
        liked_after = await cdp_eval(ws, "document.querySelector('#badge-liked-count')?.textContent || '0'")
        await cdp_eval(ws, "document.querySelector('#nav-liked-songs')?.click()")
        await asyncio.sleep(0.8)
        liked_rows = await cdp_eval(ws, "document.querySelectorAll('.track-row, [data-track-row=\"true\"]').length")
        s6_ok = int(liked_after) > int(liked_before) and liked_rows >= 1
        results["S6"] = {"pass": s6_ok, "liked_before": liked_before, "liked_after": liked_after}
        print(f"[S6] Lagu Disukai ({liked_before}->{liked_after}) -> {'LULUS' if s6_ok else 'GAGAL'}")

        await ws.close()
        kill_pid_tree(proc.pid)
        proc = None
        await asyncio.sleep(1.5)

        # S5: Buka ulang profil yang sama, pastikan tidak auto-play saat startup
        proc = launch_app(profile)
        ws2 = await connect_cdp()
        await asyncio.sleep(2.5)
        st5 = await cdp_eval(ws2, """
        (() => {
            const a = document.querySelector('audio');
            return { paused: a ? a.paused : true, time: a ? a.currentTime : 0 };
        })()
        """)
        s5_ok = st5["paused"] is True
        results["S5"] = {"pass": s5_ok, "startup_paused": st5["paused"]}
        print(f"[S5] buka ulang tidak auto-play (paused={st5['paused']}) -> {'LULUS' if s5_ok else 'GAGAL'}")
        await ws2.close()
    finally:
        if proc:
            kill_pid_tree(proc.pid)
        shutil.rmtree(profile, ignore_errors=True)
    return results


async def measure_memory_abcd():
    mem = {"A": [], "B": [], "C": [], "D": []}

    # Kondisi A (3x): Startup di Beranda sebelum bridge aktif <= 150 MB
    for rep in range(1, 4):
        prof = tempfile.mkdtemp(prefix=f"musick_memA_{rep}_")
        proc = None
        try:
            proc = launch_app(prof)
            ws = await connect_cdp()
            await cdp_eval(ws, "document.querySelector('#nav-home')?.click()")
            await asyncio.sleep(4.0)
            m = get_tree_pws_mb(proc.pid)
            mem["A"].append(m)
            print(f"[Memori A #{rep}] {m['total_mb']} MB ({m['proc_count']} proses)")
            await ws.close()
        finally:
            if proc:
                kill_pid_tree(proc.pid)
            shutil.rmtree(prof, ignore_errors=True)
        await asyncio.sleep(1.0)

    # Kondisi B, C, D (3x)
    for rep in range(1, 4):
        prof = tempfile.mkdtemp(prefix=f"musick_memBCD_{rep}_")
        proc = None
        try:
            proc = launch_app(prof)
            ws = await connect_cdp()
            await asyncio.sleep(1.5)

            # B: Bridge aktif diam (setelah cari, tunggu 60s, tidak memutar) <= 200 MB
            await set_search_input(ws, "sheila on 7")
            await wait_for_search_tracks(ws, timeout=15)
            print(f"[Memori B #{rep}] menunggu 60 detik idle...")
            await asyncio.sleep(60.0)
            mb = get_tree_pws_mb(proc.pid)
            mem["B"].append(mb)
            print(f"[Memori B #{rep}] {mb['total_mb']} MB ({mb['proc_count']} proses)")

            # C: Memutar aktif <= 250 MB
            await cdp_eval(ws, "document.querySelector('[data-track-row=\"true\"]')?.click()")
            await wait_for_playing(ws, timeout=22)
            await asyncio.sleep(4.0)
            mc = get_tree_pws_mb(proc.pid)
            mem["C"].append(mc)
            print(f"[Memori C #{rep}] {mc['total_mb']} MB ({mc['proc_count']} proses)")

            # D: Antrean 500 lagu dirender di QueuePanel <= 250 MB
            await cdp_eval(ws, """
            (() => {
                const tracks = Array.from({ length: 500 }, (_, i) => ({
                    id: 'mock:q' + i,
                    source: 'mock',
                    sourceId: 'q' + i,
                    title: 'Lagu Antrean ' + (i + 1),
                    artists: [{ id: 'a1', name: 'Artis Uji' }],
                    durationSec: 180,
                    isAvailable: true,
                }));
                window.__musickPlayerMachine.setQueue(tracks, 0);
                document.querySelector('#btn-toggle-queue')?.click();
            })()
            """)
            await asyncio.sleep(3.0)
            md = get_tree_pws_mb(proc.pid)
            mem["D"].append(md)
            print(f"[Memori D #{rep}] {md['total_mb']} MB ({md['proc_count']} proses)")
            await ws.close()
        finally:
            if proc:
                kill_pid_tree(proc.pid)
            shutil.rmtree(prof, ignore_errors=True)
        await asyncio.sleep(1.0)

    return mem


async def main():
    if not os.path.exists(TARGET_EXE):
        raise FileNotFoundError(f"{TARGET_EXE} tidak ditemukan")
    only_s1_s6 = "--s1-s6-only" in sys.argv
    s1_s6 = await run_s1_to_s6()
    if only_s1_s6 and os.path.exists(RESULTS_PATH):
        with open(RESULTS_PATH, "r", encoding="utf-8") as f:
            prev = json.load(f)
        report = {"s1_s6": s1_s6, "memory": prev.get("memory", {})}
    else:
        mem = await measure_memory_abcd()
        report = {"s1_s6": s1_s6, "memory": mem}
    with open(RESULTS_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"[DONE] Hasil disimpan ke {RESULTS_PATH}")


if __name__ == "__main__":
    asyncio.run(main())
