import os
import sys
import json
import shutil
import sqlite3
from datetime import datetime

print("=== 1. Active Processes ===")
try:
    import psutil
    found = False
    for p in psutil.process_iter(['pid', 'name', 'cmdline', 'create_time']):
        try:
            name = p.info['name'] or ''
            if 'musick' in name.lower() or 'electron' in name.lower():
                found = True
                print(f"PID={p.info['pid']}, Name={name}, Cmdline={p.info['cmdline']}")
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
    if not found:
        print("No active Musick or Electron processes found.")
except ImportError:
    print("psutil not available")

print("\n=== 2. DevToolsActivePort Content ===")
dt_path = r'C:\Users\Asus\AppData\Roaming\Musick\DevToolsActivePort'
if os.path.exists(dt_path):
    mtime = os.path.getmtime(dt_path)
    print(f"Path: {dt_path}")
    print(f"Last Modified: {datetime.fromtimestamp(mtime).strftime('%Y-%m-%d %H:%M:%S')}")
    with open(dt_path, 'r', encoding='utf-8', errors='ignore') as f:
        print("Content:\n" + f.read().strip())
else:
    print("DevToolsActivePort not found")

print("\n=== 3. test_settings.json Content ===")
ts_path = r'C:\Users\Asus\AppData\Roaming\Musick\test_settings.json'
if os.path.exists(ts_path):
    mtime = os.path.getmtime(ts_path)
    print(f"Path: {ts_path}")
    print(f"Last Modified: {datetime.fromtimestamp(mtime).strftime('%Y-%m-%d %H:%M:%S')}")
    with open(ts_path, 'r', encoding='utf-8', errors='ignore') as f:
        print("Content:\n" + f.read().strip())
else:
    print("test_settings.json not found")

print("\n=== 4. Copying musick.db for Audit ===")
real_db = r'C:\Users\Asus\AppData\Roaming\Musick\musick.db'
temp_dir = os.environ.get('TEMP', r'C:\Users\Asus\AppData\Local\Temp')
copy_db = os.path.join(temp_dir, 'musick_audit_stage1.db')

if os.path.exists(real_db):
    shutil.copy2(real_db, copy_db)
    print(f"Copied {real_db} to {copy_db}")
    
    conn = sqlite3.connect(copy_db)
    cur = conn.cursor()
    
    # Integrity check
    cur.execute("PRAGMA integrity_check;")
    integrity = cur.fetchall()
    print("PRAGMA integrity_check:", integrity)
    
    # Foreign key check
    cur.execute("PRAGMA foreign_key_check;")
    fk_check = cur.fetchall()
    print("PRAGMA foreign_key_check:", fk_check)
    
    # Tables check
    cur.execute("SELECT name FROM sqlite_master WHERE type='table';")
    tables = [r[0] for r in cur.fetchall()]
    print("Tables found:", tables)
    
    patterns = ['%Prop Track%', '%Renamed%', '%PI-%', '%Restored-%', '%track-prop-%']
    
    print("\n--- Searching for Test Patterns in Tables ---")
    for tbl in tables:
        cur.execute(f"PRAGMA table_info({tbl});")
        cols = [c[1] for c in cur.fetchall()]
        text_cols = [c[1] for c in cur.fetchall() if 'text' in (c[2] or '').lower() or 'char' in (c[2] or '').lower()]
        
        # Search every column
        for col in cols:
            for pat in patterns:
                try:
                    cur.execute(f"SELECT COUNT(*) FROM {tbl} WHERE CAST({col} AS TEXT) LIKE ?", (pat,))
                    cnt = cur.fetchone()[0]
                    if cnt > 0:
                        print(f"[MATCH] Table '{tbl}', Column '{col}', Pattern '{pat}': {cnt} rows")
                        cur.execute(f"SELECT * FROM {tbl} WHERE CAST({col} AS TEXT) LIKE ? LIMIT 5", (pat,))
                        sample = cur.fetchall()
                        print(f"   Sample rows: {sample}")
                except Exception as e:
                    pass
                    
    # Also inspect playlists and tracks specifically
    print("\n--- All Playlists in musick.db ---")
    try:
        cur.execute("SELECT id, name, description, created_at FROM playlists;")
        playlists = cur.fetchall()
        for p in playlists:
            print(f"Playlist: ID={p[0]}, Name='{p[1]}', Desc='{p[2]}', Created={p[3]}")
    except Exception as e:
        print("Error reading playlists:", e)
        
    print("\n--- Playback State in musick.db ---")
    try:
        cur.execute("SELECT * FROM playback_state;")
        st = cur.fetchall()
        print("Playback State:", st)
    except Exception as e:
        print("Error reading playback_state:", e)

    print("\n--- Queue Items in musick.db ---")
    try:
        cur.execute("SELECT count(*) FROM queue;")
        q_count = cur.fetchone()[0]
        print(f"Total Queue items: {q_count}")
        cur.execute("SELECT * FROM queue LIMIT 10;")
        print("Queue sample:", cur.fetchall())
    except Exception as e:
        print("Error reading queue:", e)
        
    conn.close()
else:
    print(f"Real DB not found at {real_db}")
