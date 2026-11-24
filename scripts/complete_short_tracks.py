import sys
import json
sys.path.insert(0, 'bridge')
import bridge_rpc

extra_queries = [
    'jingle 10s',
    'sound logo 5s',
    'game over sound 5s',
    'victory sound 5s',
    'level complete sound 5s',
    'stinger audio 5s',
    'intro audio 10s',
    'outro audio 10s',
    'whoosh sound effect 5s',
    'laser sound effect 5s',
    'phone ring 10s',
    'elevator chime 5s',
    'school bell 10s',
]

with open('scripts/ultra_short_25_tracks.json', 'r', encoding='utf-8') as f:
    tracks = json.load(f)

seen_ids = {t['sourceId'] for t in tracks}
known_short = [
    {'sourceId': '_-ywSPWu3K8', 'title': 'You Suffer', 'durationSec': 5, 'artists': [{'name': 'Napalm Death'}]},
    {'sourceId': 'o8ud-ltQ0Xo', 'title': 'Simple Professional Soft Alert Tone', 'durationSec': 5, 'artists': [{'name': 'Sound Effect'}]},
    {'sourceId': 'N1kvvsYTnjc', 'title': 'Three Beeps', 'durationSec': 5, 'artists': [{'name': 'Sound Effect'}]},
    {'sourceId': 'zBjr2PPrCqE', 'title': '5 Second Song', 'durationSec': 6, 'artists': [{'name': 'Short Audio'}]},
    {'sourceId': 'cpr8Q23RRyg', 'title': 'Country TV (10 Second Edit)', 'durationSec': 11, 'artists': [{'name': 'TV Audio'}]},
]

for kt in known_short:
    if kt['sourceId'] not in seen_ids:
        seen_ids.add(kt['sourceId'])
        tracks.append(kt)

for q in extra_queries:
    if len(tracks) >= 22:
        break
    try:
        res = bridge_rpc.handle_search({'query': q})
        for t in res.get('tracks', []):
            sid = t.get('sourceId')
            dur = t.get('durationSec', 0)
            if sid and sid not in seen_ids and 0 < dur <= 20:
                seen_ids.add(sid)
                tracks.append(t)
                if len(tracks) >= 22:
                    break
    except Exception as e:
        print(f"Error querying {q}: {e}")

print(f"Total collected tracks: {len(tracks)}")
for i, t in enumerate(tracks[:22]):
    print(f"{i+1}: '{t.get('title')}' ({t.get('sourceId')}) - {t.get('durationSec')}s")

with open('scripts/ultra_short_22_tracks.json', 'w', encoding='utf-8') as f:
    json.dump(tracks[:22], f, indent=2)
