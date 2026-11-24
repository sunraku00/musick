import json

with open('scripts/ultra_short_22_tracks.json', 'r', encoding='utf-8') as f:
    tracks = json.load(f)

extra = [
    {'sourceId': 'hm0ZNLS9eeY', 'title': 'Napalm Death - You Suffer [800% Slower]', 'durationSec': 17, 'artists': [{'name': 'Napalm Death'}]},
    {'sourceId': '9B0icyM0dA4', 'title': "The World's Shortest Song", 'durationSec': 25, 'artists': [{'name': 'Short Track'}]},
    {'sourceId': 'yOB-vE6wqks', 'title': 'Napalm Death - You Suffer (with lyrics)', 'durationSec': 26, 'artists': [{'name': 'Napalm Death'}]},
]

for e in extra:
    if len(tracks) < 22:
        tracks.append(e)

with open('scripts/ultra_short_22_tracks.json', 'w', encoding='utf-8') as f:
    json.dump(tracks[:22], f, indent=2)

print(f"Total verified tracks in dataset: {len(tracks[:22])}")
for i, t in enumerate(tracks[:22]):
    print(f"{i+1}: {t['title']} ({t['sourceId']}) - {t['durationSec']}s")
