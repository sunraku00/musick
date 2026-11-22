import yt_dlp

clients = ['android', 'android_music', 'web', 'mweb', 'ios']

for client in clients:
    opts = {
        'quiet': True,
        'extract_flat': False,
        'skip_download': True,
        'noplaylist': True,
        'check_formats': False,
        'no_cookies': True,
        'extractor_args': {
            'youtube': {
                'player_client': [client]
            }
        }
    }
    print(f"\n================ CLIENT: {client} ================")
    try:
        ydl = yt_dlp.YoutubeDL(opts)
        info = ydl.extract_info("https://www.youtube.com/watch?v=3QeZt_CHCHg", download=False)
        formats = info.get('formats', [])
        audio_formats = [f for f in formats if f.get('vcodec') == 'none' and f.get('acodec') != 'none']
        print(f"Total formats: {len(formats)}, Audio-only formats: {len(audio_formats)}")
        for f in audio_formats[:6]:
            print(f"  itag: {f.get('format_id')}, acodec: {f.get('acodec')}, abr: {f.get('abr')}, ext: {f.get('ext')}, has_url: {f.get('url') is not None}")
        
        # Test what format 'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best' picks
        ydl_audio = yt_dlp.YoutubeDL({**opts, 'format': 'ba/b'})
        best_f = ydl_audio.extract_info("https://www.youtube.com/watch?v=3QeZt_CHCHg", download=False)
        print(f"  --> PICKED FORMAT: id={best_f.get('format_id')}, vcodec={best_f.get('vcodec')}, acodec={best_f.get('acodec')}, abr={best_f.get('abr')}, ext={best_f.get('ext')}")
    except Exception as e:
        print(f"  FAILED: {type(e).__name__}: {e}")
