import sys
sys.path.insert(0, 'bridge')
import bridge_rpc

queries = [
    'You Suffer Napalm Death',
    'shortest song in the world',
    '5 second audio',
    '5 second song',
    'short jingle 5s',
    'ringtone 5 seconds',
    'sound effect 3 seconds',
    'notification sound 5s',
    'intro 5 seconds',
    'jingle 10 seconds',
]

short_tracks = []
seen = set()

for q in queries:
    res = bridge_rpc.handle_search({'query': q})
    for t in res.get('tracks', []):
        sid = t.get('sourceId')
        dur = t.get('durationSec', 0)
        # Ambil trek yang durasinya <= 30 detik jika ada, atau trek terpendek
        if sid and sid not in seen:
            seen.add(sid)
            short_tracks.append(t)

print(f"Total unique tracks: {len(short_tracks)}")
# Urutkan berdasarkan durasi terkecil yang > 0
with_dur = [t for t in short_tracks if t.get('durationSec', 0) > 0]
with_dur.sort(key=lambda x: x.get('durationSec', 0))

print("\nTrek terpendek dengan durasi diketahui:")
for t in with_dur[:15]:
    print(f"  {t.get('title')} ({t.get('sourceId')}) - {t.get('durationSec')}s")
