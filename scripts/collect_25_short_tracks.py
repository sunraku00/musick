import sys
import json
sys.path.insert(0, 'bridge')
import bridge_rpc

short_queries = [
    'alert tone 5s',
    'notification sound 5s',
    'beep sound effect 5s',
    '5s ringtone',
    'short sound effect 5s',
    '5 seconds timer audio',
    '5 second intro',
    'countdown 5 seconds audio',
    'ding sound 5s',
    'chime 5s',
    'short buzzer 5s',
    'snare roll 5s',
    'guitar lick 5s',
    'drum roll 5s'
]

tracks_found = []
seen_ids = set()

for q in short_queries:
    try:
        res = bridge_rpc.handle_search({'query': q})
        for t in res.get('tracks', []):
            sid = t.get('sourceId')
            dur = t.get('durationSec', 0)
            if sid and sid not in seen_ids and 0 < dur <= 15:
                seen_ids.add(sid)
                tracks_found.append(t)
                if len(tracks_found) >= 25:
                    break
    except Exception as e:
        print(f"Error querying {q}: {e}")
    if len(tracks_found) >= 25:
        break

print(f"Found {len(tracks_found)} ultra-short tracks (<=15s):")
for i, t in enumerate(tracks_found):
    print(f"{i+1}: '{t.get('title')}' ({t.get('sourceId')}) - {t.get('durationSec')}s")

with open('scripts/ultra_short_25_tracks.json', 'w', encoding='utf-8') as f:
    json.dump(tracks_found, f, indent=2)
