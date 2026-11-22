import yt_dlp

ydl_opts = {
    'format': 'bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio',
    'quiet': True,
    'no_warnings': True,
    'extract_flat': False,
    'skip_download': True,
    'noplaylist': True,
    'check_formats': False,
    'no_cookies': True,
}
ydl = yt_dlp.YoutubeDL(ydl_opts)
for vid in ['aNvnHaYq0Ag', '3QeZt_CHCHg']:
    info = ydl.extract_info(f'https://www.youtube.com/watch?v={vid}', download=False)
    print(f"{vid} -> itag: {info.get('format_id')}, vcodec: {info.get('vcodec')}, acodec: {info.get('acodec')}, abr: {info.get('abr')}, ext: {info.get('ext')}")
