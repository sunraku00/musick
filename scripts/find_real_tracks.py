from ytmusicapi import YTMusic

yt = YTMusic(location='ID')
queries = ['sheila on 7', 'dewa 19', 'tulus', 'noah', 'the adams', 'maliq d essentials', 'hindia', 'fiersa besari', 'pamungkas', 'judika']

found = []
for q in queries:
    res = yt.search(q, filter='songs')
    for s in res:
        dur = s.get('duration', '')
        if dur and ':' in dur:
            parts = dur.split(':')
            if len(parts) == 2:
                sec = int(parts[0]) * 60 + int(parts[1])
                vid = s.get('videoId')
                title = s.get('title', '')
                artists = s.get('artists', [])
                art = artists[0].get('name') if artists else 'Unknown'
                if 80 <= sec <= 240 and vid: # 1.3 min to 4.0 min (real normal songs)
                    found.append({'id': vid, 'sec': sec, 'dur': dur, 'title': title, 'artist': art})

print(f"Total songs found: {len(found)}")
import json
with open('scripts/real_songs_catalog.json', 'w', encoding='utf-8') as f:
    json.dump(found, f, indent=2, ensure_ascii=False)
print("Saved to scripts/real_songs_catalog.json")
