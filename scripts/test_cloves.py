import sys
import time
import re
import yt_dlp

def test_resolve(video_id):
    ydl_opts = {
        'format': 'bestaudio/best',
        'quiet': False,
        'no_warnings': False,
        'extract_flat': False,
        'skip_download': True,
        'noplaylist': True,
        'check_formats': False,
        'no_cookies': True,
        'extractor_args': {
            'youtube': {
                'player_client': ['android']
            }
        }
    }
    watch_url = f"https://www.youtube.com/watch?v={video_id}"
    print(f"Testing resolve for {watch_url}...")
    t0 = time.time()
    try:
        ydl = yt_dlp.YoutubeDL(ydl_opts)
        info = ydl.extract_info(watch_url, download=False)
        dur = time.time() - t0
        print(f"Extraction took {dur:.2f}s")
        url = info.get('url')
        print(f"Got URL: {url[:80]}..." if url else "No URL in info!")
        print(f"Format: {info.get('format')}, ext: {info.get('ext')}, abr: {info.get('abr')}")
    except Exception as e:
        dur = time.time() - t0
        print(f"Failed in {dur:.2f}s with error: {type(e).__name__}: {e}", file=sys.stderr)

if __name__ == "__main__":
    vid = "aNvnHaYq0Ag"
    if len(sys.argv) > 1:
        vid = sys.argv[1]
    test_resolve(vid)
