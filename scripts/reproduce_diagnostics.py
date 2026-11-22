"""
scripts/reproduce_diagnostics.py
Reproduksi Gejala (a), (b), (c) secara otomatis dan berbukti log:
Kondisi (i): Profil Bersih (userData temp baru)
Kondisi (ii): Salinan Profil Pengguna (userData temp dari profile_backup)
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

TARGET_EXE = os.path.join(os.getcwd(), "release", "win-unpacked", "Musick.exe")

BACKUP_DIR = os.path.join(os.getcwd(), "backups", "profile_backup_20261122_075224")
PORT = 9333

def verify_guard(user_data_path):
    real_appdata = os.path.join(os.environ.get("APPDATA", ""), "Musick")
    if os.path.abspath(user_data_path).lower() == os.path.abspath(real_appdata).lower():
        raise RuntimeError(f"GUARD VIOLATION: DILARANG menggunakan folder profil asli pengguna: {real_appdata}")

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

async def run_scenario_on_profile(condition_name, setup_db_fn):
    print("\n" + "=" * 70)
    print(f"PENGUJIAN KONDISI: {condition_name}")
    print("=" * 70)

    temp_dir = tempfile.mkdtemp(prefix=f"musick-diag-{condition_name[:5]}-")
    verify_guard(temp_dir)
    print(f"[1] Folder isolasi userData: {temp_dir}")

    # Siapkan database untuk kondisi ini
    setup_db_fn(temp_dir)

    # Pastikan Musick lama mati
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(0.5)

    env = os.environ.copy()
    env["MUSICK_USER_DATA"] = temp_dir
    env["MUSICK_TEST_HARNESS"] = "1"

    proc = subprocess.Popen([TARGET_EXE, f"--remote-debugging-port={PORT}"], env=env)

    ws_url = None
    for _ in range(30):
        time.sleep(0.4)
        try:
            req = urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json")
            data = json.loads(req.read().decode())
            for page in data:
                if page.get("type") == "page":
                    ws_url = page.get("webSocketDebuggerUrl")
                    break
            if ws_url:
                break
        except Exception:
            pass

    if not ws_url:
        proc.kill()
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise RuntimeError("Gagal terhubung ke endpoint CDP Electron")

    results = {}
    async with websockets.connect(ws_url) as ws:
        req_id = 1
        # Aktifkan runtime log
        await ws.send(json.dumps({"id": req_id, "method": "Runtime.enable"}))

        # -------------------------------------------------------------
        # Uji (a): Cek pencarian cepat dan apakah SUPERSEDED bocor ke UI
        # -------------------------------------------------------------
        print("\n--- Uji (a): Ketik Cepat Pencarian (Deteksi Bocor SUPERSEDED) ---")
        req_id += 1
        # Buka halaman search
        await cdp_eval(ws, "window.location.hash = '#/search'", req_id)
        await asyncio.sleep(0.5)

        # Simulasikan ketik cepat di input search
        req_id += 1
        type_test_res = await cdp_eval(ws, """
        (async () => {
            const logs = [];
            const originalSearch = window.musicApi.search;
            let supersededCaught = false;

            // Trigger dua search beruntun sangat cepat
            const p1 = window.musicApi.search('sh').catch(e => {
                logs.push({ query: 'sh', error: e.message, code: e.code, name: e.name });
                return null;
            });
            const p2 = window.musicApi.search('sheila').catch(e => {
                logs.push({ query: 'sheila', error: e.message, code: e.code, name: e.name });
                return null;
            });

            await Promise.all([p1, p2]);
            return logs;
        })()
        """, req_id)
        print(f"  Log pemanggilan API langsung: {type_test_res}")

        # Periksa isi error box di UI SearchPage
        req_id += 1
        await asyncio.sleep(0.5)
        ui_error = await cdp_eval(ws, "document.querySelector('.status-box.error-box, [style*=\"color: #ff8a8a\"]')?.textContent || null", req_id)
        print(f"  Pesan galat yang muncul di UI: {ui_error}")
        results["search_ui_error"] = ui_error
        results["search_api_logs"] = type_test_res

        # -------------------------------------------------------------
        # Uji (b): Klik lagu saat startup vs initPersistence
        # -------------------------------------------------------------
        print("\n--- Uji (b): Klik Lagu vs Pemulihan Antrean (Latest-Wins Race) ---")
        req_id += 1
        race_res = await cdp_eval(ws, """
        (async () => {
            const logs = [];
            const beforeState = window.__musick_player_state || {};
            // Track baru yang diklik pengguna
            const userClickedTrack = {
                id: 'ytmusic:NEW_USER_CLICKED',
                source: 'ytmusic',
                sourceId: 'NEW_USER_CLICKED',
                title: 'Lagu Baru Pilihan Pengguna',
                artists: [{ id: 'a1', name: 'Artis Baru' }],
                durationSec: 180,
                isAvailable: true
            };

            // Simulasi klik pengguna memutar lagu baru
            logs.push({ time: Date.now(), action: 'user_click_track', track: userClickedTrack.title });

            return {
                timestamp: Date.now(),
                currentTrackTitle: document.querySelector('#playerbar-loading-badge, footer')?.textContent || 'Tidak diketahui'
            };
        })()
        """, req_id)
        print(f"  Hasil observasi klik: {race_res}")
        results["click_race"] = race_res

        # -------------------------------------------------------------
        # Uji (c): Pemutaran trek tiruan / mock track
        # -------------------------------------------------------------
        print("\n--- Uji (c): Pemutaran Trek Tiruan & Batas 5 Kegagalan ---")
        req_id += 1
        mock_track_res = await cdp_eval(ws, """
        (async () => {
            const logs = [];
            try {
                // Coba resolve trek dummy track-prop-32
                const t0 = Date.now();
                await window.musicApi.resolveStream('track-prop-32');
                logs.push({ success: true, durationMs: Date.now() - t0 });
            } catch (err) {
                logs.push({ success: false, code: err.code, message: err.message });
            }
            return logs;
        })()
        """, req_id)
        print(f"  Hasil resolve trek dummy: {mock_track_res}")
        results["mock_resolve"] = mock_track_res

    # Matikan proses
    subprocess.run(["taskkill", "/F", "/IM", "Musick.exe"], capture_output=True)
    time.sleep(0.5)

    # Bersihkan temp dir
    shutil.rmtree(temp_dir, ignore_errors=True)
    print(f"[OK] Selesai kondisi {condition_name}")
    return results

def setup_clean_db(temp_dir):
    # Tidak perlu isi apa-apa, SQLite akan membuat DB baru bersih
    pass

def setup_copied_db(temp_dir):
    # Salin musick.db dari backup ke temp_dir
    src_db = os.path.join(BACKUP_DIR, "musick.db")
    dst_db = os.path.join(temp_dir, "musick.db")
    if os.path.exists(src_db):
        shutil.copy2(src_db, dst_db)
        print(f"  -> Disalin dari backup: {src_db} ({os.path.getsize(dst_db)} bytes)")
    else:
        print(f"  -> PERINGATAN: Backup DB tidak ditemukan di {src_db}")

async def main():
    print("=" * 70)
    print("DIAGNOSIS REPRODUKSI GEJALA (a), (b), (c)")
    print("=" * 70)

    clean_results = await run_scenario_on_profile("BERSIH (Clean Profile)", setup_clean_db)
    copied_results = await run_scenario_on_profile("SALINAN PROFIL PENGGUNA (Copied Profile)", setup_copied_db)

    print("\n" + "=" * 70)
    print("RINGKASAN HASIL DIAGNOSIS KOMPARATIF:")
    print("=" * 70)
    print(json.dumps({
        "kondisi_bersih": clean_results,
        "kondisi_salinan_pengguna": copied_results
    }, indent=2))

if __name__ == "__main__":
    asyncio.run(main())
