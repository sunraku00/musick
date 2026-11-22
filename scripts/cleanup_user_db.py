"""
scripts/cleanup_user_db.py
ALAT PEMERIKSAAN / PEMBERSIHAN BASIS DATA (AMAN & TERLINDUNGI)
Aturan Keras:
1. Menolak menghapus otomatis berdasarkan pola nama pada profil asli pengguna.
2. Secara default hanya menampilkan daftar kandidat (Dry Run).
3. Selalu membuat salinan cadangan bertimestamp sebelum melakukan modifikasi.
4. Meminta konfirmasi eksplisit per item jika tindakan penghapusan diminta.
"""

import argparse
import datetime
import os
import shutil
import sqlite3
import sys

def main():
    parser = argparse.ArgumentParser(description="Pemeriksaan dan Pembersihan Data Uji Database Musick")
    parser.add_argument("--db", type=str, default="", help="Jalur file musick.db yang akan diperiksa")
    parser.add_argument("--delete", action="store_true", help="Minta konfirmasi untuk menghapus item kandidat")
    parser.add_argument("--allow-user-profile", action="store_true", help="Izin eksplisit untuk memeriksa profil asli pengguna")
    args = parser.parse_args()

    default_user_db = os.path.join(os.environ.get("APPDATA", ""), "Musick", "musick.db")
    target_db = args.db if args.db else default_user_db

    # GUARD: Tolak berjalan pada profil asli pengguna tanpa flag eksplisit
    is_original_profile = os.path.abspath(target_db).lower() == os.path.abspath(default_user_db).lower()
    if is_original_profile and not args.allow_user_profile:
        print("=" * 70)
        print("PERINGATAN KEAMANAN: TARGET ADALAH PROFIL ASLI PENGGUNA!")
        print(f"Jalur: {target_db}")
        print("Script ini menolak memodifikasi profil asli tanpa argumen --allow-user-profile.")
        print("Operasi dibatalkan demi keamanan data pengguna.")
        print("=" * 70)
        sys.exit(1)

    if not os.path.exists(target_db):
        print(f"Berkas database tidak ditemukan: {target_db}")
        sys.exit(0)

    print("=" * 70)
    print(f"MEMERIKSA BASIS DATA: {target_db}")
    print("=" * 70)

    con = sqlite3.connect(target_db)
    cur = con.cursor()

    # Cari kandidat playlist uji
    cur.execute("SELECT id, name, description FROM playlists WHERE name LIKE 'Renamed-%' OR name LIKE 'Pl-%' OR name LIKE 'Restored-%' OR name LIKE 'Eksklusif%'")
    dummy_playlists = cur.fetchall()

    # Cari kandidat track uji
    cur.execute("SELECT id, source_id, title FROM tracks WHERE source_id LIKE 'track-prop-%' OR title LIKE 'Prop Track%'")
    dummy_tracks = cur.fetchall()

    # Cari antrean dummy
    cur.execute("SELECT queue_index, track_json FROM queue WHERE track_json LIKE '%track-prop-%'")
    dummy_queue = cur.fetchall()

    print(f"\n[HASIL PEMERIKSAAN KANDIDAT DATA UJI]")
    print(f"- Playlist kandidat ({len(dummy_playlists)} item):")
    for pl in dummy_playlists:
        print(f"    [ID: {pl[0]}] {pl[1]} ({pl[2]})")

    print(f"- Trek kandidat ({len(dummy_tracks)} item):")
    for tr in dummy_tracks:
        print(f"    [ID: {tr[0]}] {tr[1]} - {tr[2]}")

    print(f"- Antrean kandidat ({len(dummy_queue)} item):")
    for q in dummy_queue:
        print(f"    [Index: {q[0]}] {q[1][:80]}...")

    if not args.delete:
        print("\nMode saat ini: DRY RUN (Hanya Menampilkan).")
        print("Tidak ada perubahan atau penghapusan yang dilakukan pada database.")
        con.close()
        return

    # Jika --delete aktif, wajib buat cadangan terlebih dahulu
    ts = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = f"{target_db}.backup_{ts}"
    shutil.copy2(target_db, backup_path)
    print(f"\n[CADANGAN DIBUAT]: {backup_path}")

    # Konfirmasi per item
    deleted_playlists = 0
    for pl in dummy_playlists:
        confirm = input(f"Hapus playlist '{pl[1]}' (ID: {pl[0]})? [y/N]: ").strip().lower()
        if confirm == 'y':
            cur.execute("DELETE FROM playlist_tracks WHERE playlist_id = ?", (pl[0],))
            cur.execute("DELETE FROM playlists WHERE id = ?", (pl[0],))
            con.commit()
            deleted_playlists += 1

    deleted_tracks = 0
    for tr in dummy_tracks:
        confirm = input(f"Hapus trek '{tr[2]}' (ID: {tr[0]})? [y/N]: ").strip().lower()
        if confirm == 'y':
            cur.execute("DELETE FROM liked_tracks WHERE track_id = ?", (tr[0],))
            cur.execute("DELETE FROM playlist_tracks WHERE track_id = ?", (tr[0],))
            cur.execute("DELETE FROM history WHERE track_id = ?", (tr[1],))
            cur.execute("DELETE FROM queue WHERE track_json LIKE ?", (f"%{tr[1]}%",))
            cur.execute("DELETE FROM tracks WHERE id = ?", (tr[0],))
            con.commit()
            deleted_tracks += 1

    print(f"\nSelesai: {deleted_playlists} playlist dan {deleted_tracks} trek dihapus.")
    con.close()

if __name__ == "__main__":
    main()
