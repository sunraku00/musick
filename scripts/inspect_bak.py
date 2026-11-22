import sqlite3

db_path = r'D:\anti-VibeCode\musiiiicccck\backups\profile_backup_20261122_075224\musick.db.bak'
con = sqlite3.connect(db_path)
cur = con.cursor()

print('=== BAK: PLAYLISTS ===')
cur.execute('SELECT * FROM playlists')
for r in cur.fetchall():
    print(r)

print('\n=== BAK: PLAYBACK STATE ===')
cur.execute('SELECT * FROM playback_state')
for r in cur.fetchall():
    print(r)

print('\n=== BAK: QUEUE ===')
cur.execute('SELECT * FROM queue')
for r in cur.fetchall():
    print(r)

print('\n=== BAK: TRACKS with test patterns ===')
cur.execute("SELECT id, source_id, title FROM tracks WHERE title LIKE '%Prop%' OR source_id LIKE '%prop%' OR title LIKE '%Pl-%' OR title LIKE '%Renamed%'")
for r in cur.fetchall():
    print(r)

con.close()
