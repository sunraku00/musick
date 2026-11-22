from ytmusicapi import YTMusic
yt = YTMusic()
results = yt.search('The Cloves and The Tobacco', filter=None)
top_artist = None
for r in results:
    if r.get('resultType') == 'artist' and not top_artist:
        top_artist = r.get('artist') or (r.get('artists') and r['artists'][0].get('name'))
print('Top artist in search:', top_artist)

for r in results:
    if r.get('resultType') in ('song', 'video') and r.get('videoId'):
        artists = r.get('artists') or []
        names = [a.get('name') for a in artists if a.get('name')]
        if not names:
            if top_artist:
                names = [top_artist]
            elif ' - ' in r.get('title', ''):
                names = [r.get('title').split(' - ')[0].strip()]
        print(f"{r.get('title')[:35]:35} -> {names}")
