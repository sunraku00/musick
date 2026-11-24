import sys
sys.path.insert(0, 'bridge')
import bridge_rpc

queries = ['lagu pendek', 'jingle indonesia', 'soundtrack pendek']
all_tracks = []
seen = set()

for q in queries:
    res = bridge_rpc.handle_search({'query': q})
    for t in res.get('tracks', []):
        sid = t.get('sourceId')
        if sid and sid not in seen:
            seen.add(sid)
            all_tracks.append(t)

print(f"Total tracks fetched: {len(all_tracks)}")
with open('scripts/b3_20_tracks.json', 'w', encoding='utf-8') as f:
    import json
    json.dump(all_tracks[:25], f, indent=2)

for i, t in enumerate(all_tracks[:25]):
    print(f"{i+1}: {t.get('title')} ({t.get('sourceId')}) - {t.get('durationSec')}s")
