from ytmusicapi import YTMusic
import json
import yt_dlp

yt = YTMusic(location='ID')
artists = ['sheila on 7', 'dewa 19', 'tulus', 'noah band', 'peterpan', 'raisa', 'judika', 'padi band']

candidates = []
for art in artists:
    res = yt.search(f"{art} lagu populer", filter='songs')
    for s in res[:10]:
        vid = s.get('videoId')
        title = s.get('title')
        dur = s.get('duration', '')
        if vid and dur and ':' in dur:
            parts = dur.split(':')
            if len(parts) == 2:
                sec = int(parts[0]) * 60 + int(parts[1])
                candidates.append({
                    'id': vid,
                    'title': title,
                    'artist': art.title(),
                    'sec': sec,
                    'dur': dur,
                })

print(f"Total candidates: {len(candidates)}")
# Deduplicate by id
seen = set()
unique = []
for c in candidates:
    if c['id'] not in seen:
        seen.add(c['id'])
        unique.append(c)

print(f"Unique candidates: {len(unique)}")

with open('scripts/verified_songs_50.json', 'w', encoding='utf-8') as f:
    json.dump(unique, f, indent=2, ensure_ascii=False)
print("Saved to scripts/verified_songs_50.json")
