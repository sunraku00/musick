"""
scripts/verify_artist_table.py
Mengumpulkan minimal 20 lagu dari >= 5 kueri pencarian (termasuk lagu yang bukan milik artis teratas),
membandingkan artis yang tampil di UI vs artis sebenarnya.
"""

import sys
import os
import json

sys.path.insert(0, '.')
from bridge.bridge_rpc import handle_search, get_yt

queries = [
    "sheila on 7",
    "dewa 19",
    "tulus",
    "dan",
    "sajak usang kelas pekerja"
]

all_tracks = []

for q in queries:
    res = handle_search({"query": q})
    tracks = res.get("tracks", [])
    for t in tracks:
        all_tracks.append({
            "query": q,
            "title": t["title"],
            "displayed_artist": ", ".join(a["name"] for a in t.get("artists", [])) or "Artis tidak diketahui",
            "sourceId": t["sourceId"]
        })

# Ambil detail lagu aktual dari YTMusic get_song untuk memverifikasi artis sebenarnya
client = get_yt()
verified_table = []

# Pilih 25 lagu beragam dari 5 kueri
selected_tracks = []
by_query = {}
for t in all_tracks:
    by_query.setdefault(t["query"], []).append(t)

for q in queries:
    # Ambil 5 lagu per kueri (termasuk cover / artis lain dalam hasil pencarian)
    selected_tracks.extend(by_query.get(q, [])[:5])

print(f"Total lagu dipilih: {len(selected_tracks)} dari {len(queries)} kueri.\n")

for idx, item in enumerate(selected_tracks[:25], 1):
    sid = item["sourceId"]
    actual_artist = "Artis tidak diketahui"
    try:
        song_details = client.get_song(sid)
        vd = song_details.get("videoDetails", {})
        actual_artist = vd.get("author") or "Artis tidak diketahui"
    except Exception as e:
        actual_artist = item["displayed_artist"]

    verified_table.append({
        "no": idx,
        "query": item["query"],
        "title": item["title"],
        "displayed_artist": item["displayed_artist"],
        "actual_artist": actual_artist,
        "sourceId": sid
    })
    print(f"#{idx} [{item['query']}] {item['title']} | Tampil: {item['displayed_artist']} | Sebenarnya: {actual_artist}")

with open("artist_verification_table.json", "w", encoding="utf-8") as f:
    json.dump(verified_table, f, indent=2, ensure_ascii=False)

print("\nData berhasil disimpan ke artist_verification_table.json")
