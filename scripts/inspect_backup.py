import sqlite3

db_path = r'D:\anti-VibeCode\musiiiicccck\backups\profile_backup_20261122_075224\musick.db'
con = sqlite3.connect(db_path)
cur = con.cursor()

print('=== TABLE SCHEMAS ===')
cur.execute("SELECT sql FROM sqlite_master WHERE type='table'")
for r in cur.fetchall():
    print(r[0])
    print('-' * 40)

print('\n=== PLAYBACK STATE ===')
cur.execute('SELECT * FROM playback_state')
for r in cur.fetchall():
    print(r)

print('\n=== QUEUE ALL ===')
cur.execute('SELECT * FROM queue')
for r in cur.fetchall():
    print(r)

print('\n=== TRACKS ALL ===')
cur.execute('SELECT * FROM tracks')
for r in cur.fetchall():
    print(r)

print('\n=== HISTORY ALL ===')
cur.execute('SELECT * FROM history')
for r in cur.fetchall():
    print(r)

con.close()
