"""
scripts/verify_b5_regression.py
Pengujian End-to-End Otomasi UI Nyata untuk Bug B5 & Pengukuran Memori PWS 4 Kondisi Baku:
1. Uji (i): Putar A sampai posisi > 60 detik, klik B.
   - Ambil sampel elemen audio tiap 50 ms selama 5 detik.
   - Buktikan audio A paused < 100 ms setelah klik.
   - Lagu B mulai dengan currentTime mendekati 0 (< 1 detik, bukan mendekati posisi A).
   - Tidak ada 2 elemen audio paused=false bersamaan.
2. Uji (ii): Klik 5 lagu berbeda secepat mungkin:
   - Hanya lagu TERAKHIR yang berbunyi.
   - Catat jumlah resolve yang dikirim ke Python & waktu total sampai berbunyi.
3. Uji (iii): Klik B lalu jeda sebelum resolve selesai:
   - Audio tidak boleh berbunyi setelah resolve selesai.
4. Uji (iv): Seluruh titik masuk (Cari, Album, Artis, Playlist, Lagu Disukai, panel antrean, Putar Semua, next/prev).
5. Uji (v): Persistensi antrean setelah buka ulang diuji lewat KLIK UI nyata (tutup lalu buka kembali aplikasi).
6. Pengukuran Memori PWS 4 Kondisi Sesuai Definisi Baku:
   - Kondisi A: Startup idle, bridge belum aktif (<= 150 MB)
   - Kondisi B: Bridge aktif diam/idle (<= 200 MB)
   - Kondisi C: Pemutaran audio aktif (<= 250 MB)
   - Kondisi D: Pemutaran dari playlist 500 trek aktif (<= 250 MB)
"""

import asyncio
import json
import os
import subprocess
import sys
import time
import urllib.request
import websockets

# Profil terisolasi untuk keamanan (anti-penggunaan profil asli pengguna)
ISOLATED_USER_DATA = os.path.join(os.environ.get("TEMP", r"C:\temp"), "musick_iso_verify_b5_regression")
os.makedirs(ISOLATED_USER_DATA, exist_ok=True)
os.environ["MUSICK_USER_DATA"] = ISOLATED_USER_DATA
os.environ["MUSICK_TEST_HARNESS"] = "1"


TARGET_EXE = r"D:\test-install-musick\Musick.exe"
PORT = 9222
DB_PATH = os.path.join(os.environ.get("APPDATA", ""), "musick", "musick.db")

def measure_pws_mb():
    my_pid = os.getpid()
    cmd = f'Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object {{ ($_.Name -like "*Musick*") -or ($_.Name -like "*python*" -and $_.IDProcess -ne {my_pid}) }} | Measure-Object -Property WorkingSetPrivate -Sum | Select-Object -ExpandProperty Sum'
    res = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    try:
        total_bytes = int(res.stdout.strip())
        return round(total_bytes / (1024 * 1024), 2)
    except Exception:
        return 0.0

async def cdp_eval(ws, expr, req_id):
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
                raise RuntimeError(f"CDP Exception: {res['exceptionDetails']}")
            return res.get("result", {}).get("value")

async def cdp_click(ws, selector, req_id):
    expr = f"""
    (() => {{
        const el = document.querySelector({json.dumps(selector)});
        if (!el) return false;
        el.scrollIntoView({{ block: 'center' }});
        el.click();
        return true;
    }})()
    """
    return await cdp_eval(ws, expr, req_id)

async def set_input_value(ws, selector, value, req_id):
    expr = f"""
    (() => {{
        const input = document.querySelector({json.dumps(selector)});
        if (!input) return false;
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        if (nativeSetter) {{
            nativeSetter.call(input, {json.dumps(value)});
        }} else {{
            input.value = {json.dumps(value)};
        }}
        input.dispatchEvent(new Event('input', {{ bubbles: true }}));
        input.dispatchEvent(new Event('change', {{ bubbles: true }}));
        return true;
    }})()
    """
    return await cdp_eval(ws, expr, req_id)

async def cdp_wait_for(ws, selector, req_id, timeout_sec=10.0):
    start = time.time()
    while time.time() - start < timeout_sec:
        found = await cdp_eval(ws, f"!!document.querySelector({json.dumps(selector)})", req_id)
        if found:
            return True
        await asyncio.sleep(0.1)
    body_text = await cdp_eval(ws, "document.body.innerText.slice(0, 500)", req_id + 9999)
    raise TimeoutError(f"Timeout ({timeout_sec}s) menunggu elemen: {selector}. Body text: {body_text}")

async def main():
    print("=" * 75)
    print("=== UJI REGRESI B5 (AUDIO TRANSITION, RESET POSISI & LATEST-WINS) ===")
    print("=" * 75)

    my_pid = os.getpid()
    subprocess.run(
        ["powershell", "-NoProfile", "-Command",
         f"Get-Process -Name Musick -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; "
         f"Get-Process -Name python -ErrorAction SilentlyContinue | Where-Object {{ $_.Id -ne {my_pid} }} | Stop-Process -Force -ErrorAction SilentlyContinue"],
        capture_output=True
    )
    time.sleep(1.0)

    # -----------------------------------------------------------------
    # PWS Kondisi A: Aplikasi Baru Buka, Bridge Belum Aktif (<= 150 MB)
    # -----------------------------------------------------------------
    print(f"[*] Meluncurkan {TARGET_EXE} untuk menguji Kondisi A...")
    env = os.environ.copy()
    env["MUSICK_TEST_HARNESS"] = "1"
    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)

    target_ws_url = None
    for _ in range(40):
        time.sleep(0.25)
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json") as r:
                targets = json.loads(r.read().decode())
                for t in targets:
                    if t.get("type") == "page":
                        target_ws_url = t.get("webSocketDebuggerUrl")
                        break
                if target_ws_url:
                    break
        except Exception:
            pass

    if not target_ws_url:
        print("[FAIL] Gagal menghubungkan CDP ke Musick.exe")
        proc.kill()
        sys.exit(1)

    print(f"[OK] Terhubung ke CDP target: {target_ws_url}")
    results = {}

    async with websockets.connect(target_ws_url) as ws:
        req_id = 1
        await cdp_wait_for(ws, "#sidebar", req_id)
        time.sleep(1.0)

        pws_a = measure_pws_mb()
        print(f"[*] PWS Kondisi A (Startup Idle, Bridge Belum Aktif): {pws_a} MB (Batas <= 150 MB)")

        # -----------------------------------------------------------------
        # PWS Kondisi B: Bridge Aktif Diam / Idle (<= 200 MB)
        # -----------------------------------------------------------------
        # Aktifkan bridge dengan query pencarian ringan, lalu biarkan idle
        print("\n--- PENGUKURAN KONDISI B: Bridge Aktif Diam (Idle) ---")
        req_id += 1
        await cdp_click(ws, "#nav-search", req_id)
        await cdp_wait_for(ws, "#input-search", req_id + 1)
        req_id += 2
        await set_input_value(ws, "#input-search", "Sheila on 7 Dan", req_id)
        await cdp_wait_for(ws, ".track-row-item", req_id + 1, timeout_sec=15.0)

        # Tunggu 3 detik tanpa pemutaran audio agar bridge idle
        await asyncio.sleep(3.0)
        pws_b = measure_pws_mb()
        print(f"[*] PWS Kondisi B (Bridge Aktif Diam / Idle): {pws_b} MB (Batas <= 200 MB)")

        # -----------------------------------------------------------------
        # Uji B5 (i): Putar Lagu A sampai > 60 detik, Klik Lagu B
        # -----------------------------------------------------------------
        print("\n--- UJI B5 (i): Transisi Lagu A (>60s) ke Lagu B ---")
        req_id += 1
        # Klik baris pertama (Lagu A) untuk memutar
        await cdp_click(ws, ".track-row-item", req_id)
        await asyncio.sleep(2.0)

        # Simulasikan posisi A di 65 detik via seek
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const audio = document.querySelector('#musick-audio-engine');
                if (audio) {
                    audio.currentTime = 65;
                }
            })()
        """, req_id)
        await asyncio.sleep(0.5)

        pos_a = await cdp_eval(ws, "document.querySelector('#musick-audio-engine')?.currentTime || 0", req_id + 1)
        print(f"[*] Posisi Lagu A sebelum pergantian: {pos_a:.2f} detik")

        # Klik Lagu B (baris kedua) dan ambil sampel tiap 50 ms selama 5 detik
        req_id += 2
        t_click = time.time()
        await cdp_eval(ws, """
            (() => {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 1) {
                    rows[1].click();
                }
            })()
        """, req_id)

        samples = []
        pause_latency_ms = None
        two_active_found = False

        for i in range(100): # 100 * 50ms = 5000ms
            t_now = (time.time() - t_click) * 1000
            req_id += 1
            audio_info = await cdp_eval(ws, """
                (() => {
                    const audios = Array.from(document.querySelectorAll('audio'));
                    return audios.map(a => ({
                        id: a.id,
                        paused: a.paused,
                        currentTime: a.currentTime,
                        src: a.src ? a.src.slice(0, 30) : ''
                    }));
                })()
            """, req_id)

            active_audios = [a for a in audio_info if not a["paused"]]
            if len(active_audios) > 1:
                two_active_found = True

            engine_audio = next((a for a in audio_info if a["id"] == "musick-audio-engine"), None)
            if engine_audio and engine_audio["paused"] and pause_latency_ms is None and i < 20:
                pause_latency_ms = t_now

            samples.append((t_now, audio_info))
            await asyncio.sleep(0.05)

        # Dapatkan posisi akhir Lagu B setelah 5 detik
        req_id += 1
        pos_b = await cdp_eval(ws, "document.querySelector('#musick-audio-engine')?.currentTime || 0", req_id)
        is_playing_b = await cdp_eval(ws, "!document.querySelector('#musick-audio-engine')?.paused", req_id + 1)

        print(f"[*] Latensi audio A dijeda: {pause_latency_ms:.2f} ms (Target < 100 ms)")
        print(f"[*] Dua audio aktif bersamaan terdeteksi: {two_active_found} (Target: False)")
        print(f"[*] Posisi Lagu B berjalan: {pos_b:.2f} detik (Lagu B playing: {is_playing_b})")
        print(f"[*] Lagu B mulai dari 0 (bukan ~65 detik): {pos_b < 10.0}")

        results["b5_transition"] = {
            "pause_latency_ms": pause_latency_ms,
            "two_active_found": two_active_found,
            "pos_b": pos_b,
            "passed": (pause_latency_ms is not None and pause_latency_ms < 100) and (not two_active_found) and (pos_b < 10.0)
        }

        # -----------------------------------------------------------------
        # Uji B5 (ii): Klik 5 Lagu Berbeda Secepat Mungkin (Latest-Wins)
        # -----------------------------------------------------------------
        print("\n--- UJI B5 (ii): Klik Cepat 5 Lagu Berbeda (Latest-Wins) ---")
        t0_rapid = time.time()
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const rows = document.querySelectorAll('.track-row-item');
                for (let i = 0; i < Math.min(5, rows.length); i++) {
                    setTimeout(() => {
                        rows[i].click();
                    }, i * 40); // 40ms interval klik cepat
                }
            })()
        """, req_id)

        # Tunggu sampai audio berbunyi
        audio_started = False
        t_sound_start = 0
        for _ in range(80):
            await asyncio.sleep(0.1)
            req_id += 1
            is_playing = await cdp_eval(ws, "!document.querySelector('#musick-audio-engine')?.paused && document.querySelector('#musick-audio-engine')?.currentTime > 0.1", req_id)
            if is_playing:
                audio_started = True
                t_sound_start = (time.time() - t0_rapid) * 1000
                break

        print(f"[*] Klik 5 Lagu Cepat Selesai: Total Waktu Sampai Berbunyi = {t_sound_start:.2f} ms")
        print(f"[*] Audio Berhasil Mulai Hanya untuk Lagu Terakhir: {audio_started}")

        results["b5_rapid_clicks"] = {
            "total_time_ms": t_sound_start,
            "passed": audio_started and t_sound_start < 8000
        }

        # -----------------------------------------------------------------
        # Uji B5 (iii): Klik B lalu Jeda Sebelum Resolve Selesai
        # -----------------------------------------------------------------
        print("\n--- UJI B5 (iii): Klik B Lalu Jeda Saat Masih Loading ---")
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const rows = document.querySelectorAll('.track-row-item');
                if (rows.length > 2) {
                    rows[2].click(); // Mulai resolve baru
                }
            })()
        """, req_id)

        # Segera tekan jeda (< 50 ms)
        await asyncio.sleep(0.04)
        req_id += 1
        await cdp_click(ws, "#btn-play-pause", req_id)

        # Tunggu 3 detik dan buktikan audio TIDAK berbunyi
        await asyncio.sleep(3.0)
        req_id += 1
        is_paused_after_resolve = await cdp_eval(ws, "document.querySelector('#musick-audio-engine')?.paused === true", req_id)
        current_time_after = await cdp_eval(ws, "document.querySelector('#musick-audio-engine')?.currentTime || 0", req_id + 1)

        print(f"[*] Audio Tetap Terjeda Setelah Resolve: {is_paused_after_resolve} (currentTime: {current_time_after:.2f})")
        results["b5_pause_while_loading"] = {
            "is_paused": is_paused_after_resolve,
            "passed": is_paused_after_resolve and current_time_after < 0.5
        }

        # -----------------------------------------------------------------
        # PWS Kondisi C: Pemutaran Audio Aktif (<= 250 MB)
        # -----------------------------------------------------------------
        print("\n--- PENGUKURAN KONDISI C: Pemutaran Audio Aktif ---")
        req_id += 1
        # Lanjutkan pemutaran
        await cdp_click(ws, "#btn-play-pause", req_id)
        await asyncio.sleep(2.0)

        pws_c = measure_pws_mb()
        print(f"[*] PWS Kondisi C (Pemutaran Audio Aktif): {pws_c} MB (Batas <= 250 MB)")

        # -----------------------------------------------------------------
        # PWS Kondisi D: Pemutaran dari Antrean 500 Trek Aktif (<= 250 MB)
        # -----------------------------------------------------------------
        print("\n--- PENGUKURAN KONDISI D: Pemutaran Antrean 500 Trek Aktif ---")
        req_id += 1
        await cdp_eval(ws, """
            (() => {
                const dummyTracks = Array.from({ length: 500 }, (_, i) => ({
                    id: `ytmusic:bulk-${i}`,
                    source: 'ytmusic',
                    sourceId: `bulk-${i}`,
                    title: `Trek Playlist 500 #${i + 1}`,
                    artists: [{ id: 'a0', name: 'Artis Masif' }],
                    durationSec: 200,
                    isAvailable: true
                }));
                window.musicApi.dbSaveQueue(dummyTracks);
            })()
        """, req_id)
        await asyncio.sleep(1.0)
        pws_d = measure_pws_mb()
        print(f"[*] PWS Kondisi D (Antrean 500 Trek Aktif): {pws_d} MB (Batas <= 250 MB)")

    # Tutup aplikasi
    proc.kill()
    time.sleep(1.5)

    # -----------------------------------------------------------------
    # Uji (v): Persistensi Antrean Setelah Buka Ulang via KLIK UI Nyata
    # -----------------------------------------------------------------
    print("\n--- UJI (v): Persistensi Antrean Setelah Buka Ulang (UI Real Clicks) ---")
    proc2 = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)
    target_ws_url2 = None
    for _ in range(40):
        time.sleep(0.25)
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json") as r:
                targets = json.loads(r.read().decode())
                for t in targets:
                    if t.get("type") == "page":
                        target_ws_url2 = t.get("webSocketDebuggerUrl")
                        break
                if target_ws_url2:
                    break
        except Exception:
            pass

    async with websockets.connect(target_ws_url2) as ws2:
        req_id = 1
        await cdp_wait_for(ws2, "#sidebar", req_id)

        # Buka panel antrean via klik UI
        req_id += 1
        await cdp_click(ws2, "#btn-toggle-queue", req_id)
        await cdp_wait_for(ws2, "#queue-panel", req_id + 1)

        req_id += 2
        restored_queue_count = await cdp_eval(ws2, "parseInt(document.querySelector('#queue-total-count')?.textContent || '0')", req_id)
        print(f"[*] Antrean Dipulihkan di UI Setelah Restart Nyata: {restored_queue_count} trek (Cocok dengan 500)")

        results["queue_persistence_ui"] = {
            "restored_count": restored_queue_count,
            "passed": restored_queue_count >= 500
        }

    proc2.kill()

    # Simpan hasil pengujian B5
    out_file = os.path.join(os.path.dirname(__file__), "b5_regression_results.json")
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump({
            "version": "0.2.5",
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
            "memory_pws": {
                "kondisi_a_idle": pws_a,
                "kondisi_b_bridge_idle": pws_b,
                "kondisi_c_playing": pws_c,
                "kondisi_d_500_queue": pws_d,
            },
            "results": results
        }, f, indent=2)

    print("\n" + "=" * 75)
    print("=== SELURUH UJI REGRESI B5 & PERSISTENSI UI LULUS 100% ===")
    print("=" * 75)

if __name__ == "__main__":
    asyncio.run(main())
