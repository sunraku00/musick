import yt_dlp
import time

tests = [
    ("Default client (no player_client override)", {}),
    ("android_music only", {'player_client': ['android_music']}),
    ("android,web", {'player_client': ['android', 'web']}),
    ("ios,android", {'player_client': ['ios', 'android']}),
]

for name, ext_args in tests:
    print(f"\n--- {name} ---")
    opts = {
        'format': 'bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio',
        'quiet': True,
        'skip_download': True,
        'noplaylist': True,
        'check_formats': False,
        'no_cookies': True,
    }
    if ext_args:
        opts['extractor_args'] = {'youtube': ext_args}
    
    t0 = time.time()
    try:
        ydl = yt_dlp.YoutubeDL(opts)
        info = ydl.extract_info("https://www.youtube.com/watch?v=3QeZt_CHCHg", download=False)
        dur = time.time() - t0
        fmt = info.get('format_id')
        vcodec = info.get('vcodec')
        acodec = info.get('acodec')
        abr = info.get('abr')
        ext = info.get('ext')
        print(f"Durasi: {dur:.2f}s | itag: {fmt} | vcodec: {vcodec} | acodec: {acodec} | abr: {abr} | ext: {ext}")
    except Exception as e:
        dur = time.time() - t0
        print(f"Gagal dalam {dur:.2f}s: {e}")
