"""
Bridge proses anak Python Musick berbasis stdio JSON-RPC.
Berkomunikasi langsung lewat standard input/output (stdin/stdout) proses induk Node.js.
Tidak membuka port, socket jaringan lokal, atau listener HTTP sama sekali.
Mati seketika saat stdin ditutup oleh proses induk (EOF).
"""

import ctypes
import json
import re
import sys
import threading
import time
import urllib.parse
import urllib.request
from ytmusicapi import YTMusic
import yt_dlp

yt = None
_ydl_local = threading.local()
_stdout_lock = threading.Lock()
_throttle_lock = threading.Lock()
LAST_REQUEST_MONOTONIC = 0.0
THROTTLE_INTERVAL_SEC = 0.250  # 250 ms throttle bersama (foreground + prefetch) ke YouTube


def throttle_request():
    """Pembatas laju bersama 250 ms untuk SEMUA permintaan keluar ke YouTube (foreground & prefetch)."""
    global LAST_REQUEST_MONOTONIC
    with _throttle_lock:
        now = time.monotonic()
        elapsed = now - LAST_REQUEST_MONOTONIC
        if LAST_REQUEST_MONOTONIC > 0.0 and elapsed < THROTTLE_INTERVAL_SEC:
            time.sleep(THROTTLE_INTERVAL_SEC - elapsed)
        LAST_REQUEST_MONOTONIC = time.monotonic()
        return round(time.time() * 1000.0, 2)


def get_yt():
    global yt
    if yt is None:
        # Menggunakan lokasi 'ID' untuk mengutamakan katalog dan relevansi Indonesia
        yt = YTMusic(location='ID')
    outbound_at_ms = throttle_request()
    return yt, outbound_at_ms


def get_ydl():
    resolver = getattr(_ydl_local, 'resolver', None)
    if resolver is None:
        # Opsi yt-dlp yang dioptimasi untuk audio murni (Opus ~128 kbps itag 251 / AAC ~128 kbps itag 140)
        # Menolak fallback video format 18 (mp4 360p) dengan mengutamakan bestaudio murni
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
        resolver = yt_dlp.YoutubeDL(ydl_opts)
        _ydl_local.resolver = resolver
    return resolver


def parse_duration_to_sec(dur_str):
    if not dur_str:
        return 0
    parts = str(dur_str).split(':')
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
        elif len(parts) == 2:
            return int(parts[0]) * 60 + int(parts[1])
        elif len(parts) == 1:
            return int(parts[0])
    except (ValueError, TypeError):
        return 0
    return 0


def handle_search(params):
    query = params.get('query', '').strip()
    if not query:
        return {'query': '', 'tracks': [], 'artists': [], 'albums': []}

    search_filter = params.get('filter')
    client, outbound_at_ms = get_yt()

    raw_songs = []
    raw_artists = []
    raw_albums = []

    # Permintaan tunggal tanpa filter untuk tab "Semua", atau permintaan spesifik untuk tab tertentu
    if search_filter == 'songs':
        try:
            raw_songs = client.search(query, filter='songs') or []
        except Exception:
            raw_songs = []
    elif search_filter == 'artists':
        try:
            raw_artists = client.search(query, filter='artists') or []
        except Exception:
            raw_artists = []
    elif search_filter == 'albums':
        try:
            raw_albums = client.search(query, filter='albums') or []
        except Exception:
            raw_albums = []
    else:
        # Tab "Semua": Tembakkan TEPAT SATU permintaan tanpa filter (hasil campuran)
        try:
            raw_mixed = client.search(query, filter=None) or []
            for item in raw_mixed:
                rtype = item.get('resultType')
                if rtype in ('song', 'video') and item.get('videoId'):
                    raw_songs.append(item)
                elif rtype == 'artist':
                    raw_artists.append(item)
                elif rtype == 'album':
                    raw_albums.append(item)
        except Exception:
            raw_songs = []
            raw_artists = []
            raw_albums = []

    top_artist_name = None
    if raw_artists:
        top_artist_name = raw_artists[0].get('artist') or (raw_artists[0].get('artists') and raw_artists[0]['artists'][0].get('name')) or raw_artists[0].get('title')

    VERSION_MARKER_REGEX = re.compile(
        r'\b(live|remix|acoustic|akustik|cover|konser|unplugged|karaoke|instrumental|orchestra|orchestral|version|versi|mix)\b',
        re.IGNORECASE
    )
    VIDEO_FLUFF_REGEX = re.compile(
        r'[\(\[](?:official\s+(?:music\s+)?video|official\s+audio|audio|video|visualizer|lyric\s+video|lyrics|video\s+clip|clip\s+officiel)[\)\]]',
        re.IGNORECASE
    )

    tracks = []
    seen_vids = set()
    track_key_to_idx = {}
    track_rtypes = {}

    for s in raw_songs:
        video_id = s.get('videoId')
        if not video_id or video_id in seen_vids:
            continue
        current_rtype = s.get('resultType', 'song')

        artists = []
        for a in (s.get('artists') or []):
            a_name = a.get('name')
            if a_name and a_name != 'Unknown Artist':
                artists.append({
                    'id': f"ytmusic:{a.get('id', '')}",
                    'name': a_name.strip()
                })

        # Resolusi cerdas jika artists kosong dari ytmusicapi (misal lagu grouping artist di tab "Semua")
        if not artists:
            author = s.get('author') or s.get('uploader') or s.get('channel')
            if author:
                artists.append({'id': 'ytmusic:unknown', 'name': str(author).strip()})
            elif ' - ' in s.get('title', ''):
                inferred_artist = s.get('title', '').split(' - ')[0].strip()
                if inferred_artist:
                    artists.append({'id': 'ytmusic:unknown', 'name': inferred_artist})
            elif top_artist_name:
                artists.append({'id': 'ytmusic:unknown', 'name': top_artist_name})
            else:
                artists.append({'id': 'ytmusic:unknown', 'name': 'Unknown Artist'})

        title_str = s.get('title', 'Unknown Title').strip()
        first_artist = artists[0]['name'] if artists else ''

        norm_title = re.sub(r'[\s\.\-_]+', '', title_str.lower())
        norm_artist = re.sub(r'[\s\.\-_]+', '', first_artist.lower())

        # Cek apakah judul mengandung penanda versi khusus (Live, Remix, Acoustic, dll.)
        has_version_marker = bool(VERSION_MARKER_REGEX.search(title_str))
        if has_version_marker:
            # Versi khusus jangan digabungkan dengan versi studio standar
            track_key = f"{norm_title}::{norm_artist}::{video_id}"
        else:
            # Bersihkan imbuhan video fluff seperti (Official Music Video), (Official Audio)
            clean_title = VIDEO_FLUFF_REGEX.sub('', title_str).strip()
            norm_clean = re.sub(r'[\s\.\-_]+', '', clean_title.lower()) or norm_title
            track_key = f"{norm_clean}::{norm_artist}" if (norm_clean and norm_artist) else video_id

        album_obj = None
        if s.get('album'):
            album_obj = {
                'id': f"ytmusic:{s['album'].get('id', '')}",
                'title': s['album'].get('name', ''),
            }

        thumbs = s.get('thumbnails', [])
        cover_url = thumbs[-1].get('url') if thumbs else ''

        track_obj = {
            'id': f"ytmusic:{video_id}",
            'source': 'ytmusic',
            'sourceId': video_id,
            'title': title_str,
            'artists': artists,
            'album': album_obj,
            'durationSec': parse_duration_to_sec(s.get('duration') or s.get('duration_seconds', 0)),
            'coverUrl': cover_url,
            'isAvailable': True,
        }

        if track_key in track_key_to_idx:
            # Jika trek sudah ada: prioritaskan lagu pure audio ('song') di atas 'video'
            existing_idx = track_key_to_idx[track_key]
            existing_rtype = track_rtypes.get(existing_idx, 'song')
            if existing_rtype == 'video' and current_rtype == 'song':
                old_vid = tracks[existing_idx]['sourceId']
                seen_vids.discard(old_vid)
                if not track_obj['durationSec'] and tracks[existing_idx]['durationSec']:
                    track_obj['durationSec'] = tracks[existing_idx]['durationSec']
                if not track_obj['coverUrl'] and tracks[existing_idx]['coverUrl']:
                    track_obj['coverUrl'] = tracks[existing_idx]['coverUrl']
                tracks[existing_idx] = track_obj
                track_rtypes[existing_idx] = 'song'
                seen_vids.add(video_id)
            continue

        idx = len(tracks)
        tracks.append(track_obj)
        seen_vids.add(video_id)
        track_key_to_idx[track_key] = idx
        track_rtypes[idx] = current_rtype

    artists_list = []
    for a in raw_artists:
        artist_name = a.get('artist') or (a.get('artists') and a['artists'][0].get('name'))
        if not artist_name:
            artist_name = a.get('title', 'Unknown Artist')
        browse_id = a.get('browseId', '')
        if not browse_id and a.get('artists') and len(a['artists']) > 0:
            browse_id = a['artists'][0].get('id', '')
        thumbs = a.get('thumbnails', [])
        image_url = thumbs[-1].get('url') if thumbs else ''
        artists_list.append({
            'id': f"ytmusic:{browse_id}" if browse_id else f"ytmusic:{artist_name}",
            'source': 'ytmusic',
            'sourceId': browse_id,
            'name': artist_name,
            'imageUrl': image_url,
        })

    albums_list = []
    for alb in raw_albums:
        alb_title = alb.get('title', 'Unknown Album')
        browse_id = alb.get('browseId', '')
        thumbs = alb.get('thumbnails', [])
        cover_url = thumbs[-1].get('url') if thumbs else ''
        alb_artists = []
        for ar in alb.get('artists', []):
            alb_artists.append({
                'id': f"ytmusic:{ar.get('id', '')}",
                'name': ar.get('name', 'Unknown Artist'),
            })
        year_val = None
        if alb.get('year'):
            try:
                year_val = int(alb['year'])
            except (ValueError, TypeError):
                year_val = None
        albums_list.append({
            'id': f"ytmusic:{browse_id}" if browse_id else f"ytmusic:{alb_title}",
            'source': 'ytmusic',
            'sourceId': browse_id,
            'title': alb_title,
            'artists': alb_artists,
            'year': year_val,
            'coverUrl': cover_url,
        })

    return {
        'query': query,
        'tracks': tracks,
        'artists': artists_list,
        'albums': albums_list,
        'outboundAtMs': outbound_at_ms,
    }


def handle_track(params):
    source_id = params.get('sourceId', '').strip()
    if not source_id:
        raise ValueError('Parameter sourceId diperlukan')
    if ':' in source_id:
        source_id = source_id.split(':', 1)[1]

    client, _ = get_yt()
    song = client.get_song(source_id)
    details = song.get('videoDetails', {})
    if not details:
        raise LookupError(f"Track {source_id} tidak ditemukan")

    artist_name = details.get('author', 'Unknown Artist')
    cover_url = ''
    thumbs = details.get('thumbnail', {}).get('thumbnails', [])
    if thumbs:
        cover_url = thumbs[-1].get('url', '')

    return {
        'id': f"ytmusic:{source_id}",
        'source': 'ytmusic',
        'sourceId': source_id,
        'title': details.get('title', 'Unknown Title'),
        'artists': [{'id': f"ytmusic:{details.get('channelId', '')}", 'name': artist_name}],
        'durationSec': int(details.get('lengthSeconds', 0)),
        'coverUrl': cover_url,
        'isAvailable': True,
    }


def handle_resolve(params):
    source_id = params.get('sourceId', '').strip()
    if not source_id:
        raise ValueError('Parameter sourceId diperlukan')
    if ':' in source_id:
        source_id = source_id.split(':', 1)[1]

    # Validasi cepat: ID video YouTube selalu terdiri dari tepat 11 karakter [a-zA-Z0-9_-]
    if not re.match(r'^[a-zA-Z0-9_-]{11}$', source_id):
        raise LookupError(f"ID trek '{source_id}' bukan format video YouTube yang valid")

    ydl = get_ydl()
    watch_url = f"https://www.youtube.com/watch?v={source_id}"
    started_at_ms = round(time.time() * 1000.0, 2)
    outbound_at_ms = throttle_request()
    t_start_extract = time.time()
    try:
        info = ydl.extract_info(watch_url, download=False)
    except Exception:
        outbound_at_ms = throttle_request()
        fallback_opts = {
            'format': 'bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio',
            'quiet': True,
            'no_warnings': True,
            'skip_download': True,
            'noplaylist': True,
            'no_cookies': True,
        }
        fallback_ydl = yt_dlp.YoutubeDL(fallback_opts)
        info = fallback_ydl.extract_info(watch_url, download=False)
    extract_ms = (time.time() - t_start_extract) * 1000.0
    finished_at_ms = round(time.time() * 1000.0, 2)

    stream_url = info.get('url')
    if not stream_url:
        raise LookupError('Alamat stream audio tidak ditemukan')

    expires_at = None
    expire_match = re.search(r'[?&]expire=(\d+)', stream_url)
    if expire_match:
        expires_at = int(expire_match.group(1)) * 1000

    ext = info.get('ext', 'webm')
    mime_type = f"audio/{ext}" if ext != 'm4a' else 'audio/mp4'

    return {
        'url': stream_url,
        'mimeType': mime_type,
        'bitrateKbps': info.get('tbr') or info.get('abr') or 128,
        'formatId': str(info.get('format_id', '')),
        'vcodec': str(info.get('vcodec', 'none')),
        'acodec': str(info.get('acodec', '')),
        'abr': float(info.get('abr') or 0.0),
        'expiresAt': expires_at or (int(time.time() + 18000) * 1000),
        'extractMs': round(extract_ms, 1),
        'startedAtMs': started_at_ms,
        'outboundAtMs': outbound_at_ms,
        'finishedAtMs': finished_at_ms,
    }


def handle_artist(params):
    source_id = params.get('sourceId', '').strip()
    if not source_id:
        raise ValueError('Parameter sourceId diperlukan')
    if ':' in source_id:
        source_id = source_id.split(':', 1)[1]

    client, _ = get_yt()
    if not source_id.startswith('UC') and not source_id.startswith('FLa'):
        try:
            found_artists = client.search(source_id, filter='artists')
            if found_artists and len(found_artists) > 0 and found_artists[0].get('browseId'):
                source_id = found_artists[0]['browseId']
        except Exception:
            pass
    artist_data = client.get_artist(source_id)
    if not artist_data:
        raise LookupError(f"Artis {source_id} tidak ditemukan")

    name = artist_data.get('name', 'Unknown Artist')
    thumbs = artist_data.get('thumbnails', [])
    image_url = thumbs[-1].get('url') if thumbs else ''

    # Parse top tracks
    top_tracks = []
    raw_songs = artist_data.get('songs', {}).get('results', [])
    for s in raw_songs:
        video_id = s.get('videoId')
        if not video_id:
            continue
        s_artists = []
        for a in s.get('artists', []):
            s_artists.append({
                'id': f"ytmusic:{a.get('id', '')}",
                'name': a.get('name', name)
            })
        if not s_artists:
            s_artists.append({'id': f"ytmusic:{source_id}", 'name': name})

        s_album = None
        if s.get('album'):
            s_album = {
                'id': f"ytmusic:{s['album'].get('id', '')}",
                'title': s['album'].get('name', ''),
            }

        s_thumbs = s.get('thumbnails', [])
        cover_url = s_thumbs[-1].get('url') if s_thumbs else ''

        top_tracks.append({
            'id': f"ytmusic:{video_id}",
            'source': 'ytmusic',
            'sourceId': video_id,
            'title': s.get('title', 'Unknown Title'),
            'artists': s_artists,
            'album': s_album,
            'durationSec': parse_duration_to_sec(s.get('duration') or s.get('duration_seconds', 0)),
            'coverUrl': cover_url,
            'isAvailable': True,
        })

    # Parse albums
    albums_list = []
    raw_albums = artist_data.get('albums', {}).get('results', [])
    for alb in raw_albums:
        alb_id = alb.get('browseId', '')
        alb_thumbs = alb.get('thumbnails', [])
        alb_cover = alb_thumbs[-1].get('url') if alb_thumbs else ''
        year_val = None
        if alb.get('year'):
            try:
                year_val = int(alb['year'])
            except (ValueError, TypeError):
                year_val = None
        albums_list.append({
            'id': f"ytmusic:{alb_id}",
            'title': alb.get('title', 'Unknown Album'),
            'coverUrl': alb_cover,
            'year': year_val,
        })

    return {
        'id': f"ytmusic:{source_id}",
        'source': 'ytmusic',
        'sourceId': source_id,
        'name': name,
        'imageUrl': image_url,
        'topTracks': top_tracks,
        'albums': albums_list,
    }


def handle_album(params):
    source_id = params.get('sourceId', '').strip()
    if not source_id:
        raise ValueError('Parameter sourceId diperlukan')
    if ':' in source_id:
        source_id = source_id.split(':', 1)[1]

    client, _ = get_yt()
    alb_data = client.get_album(source_id)
    if not alb_data:
        raise LookupError(f"Album {source_id} tidak ditemukan")

    title = alb_data.get('title', 'Unknown Album')
    artists = []
    for a in alb_data.get('artists', []):
        artists.append({
            'id': f"ytmusic:{a.get('id', '')}",
            'name': a.get('name', 'Unknown Artist')
        })

    thumbs = alb_data.get('thumbnails', [])
    cover_url = thumbs[-1].get('url') if thumbs else ''

    year_val = None
    if alb_data.get('year'):
        try:
            year_val = int(alb_data['year'])
        except (ValueError, TypeError):
            year_val = None

    tracks = []
    raw_tracks = alb_data.get('tracks', [])
    for idx, t in enumerate(raw_tracks):
        video_id = t.get('videoId')
        if not video_id:
            continue
        t_artists = []
        for a in t.get('artists', []):
            t_artists.append({
                'id': f"ytmusic:{a.get('id', '')}",
                'name': a.get('name', 'Unknown Artist')
            })
        if not t_artists:
            t_artists = artists

        tracks.append({
            'id': f"ytmusic:{video_id}",
            'source': 'ytmusic',
            'sourceId': video_id,
            'title': t.get('title', 'Unknown Title'),
            'artists': t_artists,
            'album': {'id': f"ytmusic:{source_id}", 'title': title},
            'durationSec': parse_duration_to_sec(t.get('duration') or t.get('duration_seconds', 0)),
            'coverUrl': cover_url,
            'isAvailable': True,
        })

    return {
        'id': f"ytmusic:{source_id}",
        'source': 'ytmusic',
        'sourceId': source_id,
        'title': title,
        'artists': artists,
        'year': year_val,
        'coverUrl': cover_url,
        'tracks': tracks,
    }


def _extract_ytmusic_lyrics(client, browse_id):
    throttle_request()
    try:
        lyrics_data = client.get_lyrics(browse_id, timestamps=True)
    except Exception:
        throttle_request()
        try:
            lyrics_data = client.get_lyrics(browse_id)
        except Exception:
            return None

    if not lyrics_data or not lyrics_data.get('lyrics'):
        return None

    raw_lyrics = lyrics_data.get('lyrics')
    source_name = lyrics_data.get('source') or 'YouTube Music'
    has_timestamps = bool(lyrics_data.get('hasTimestamps')) and isinstance(raw_lyrics, list)

    if has_timestamps:
        lines = []
        for item in raw_lyrics:
            if isinstance(item, dict):
                text_line = str(item.get('text', '')).strip()
                start_ms = int(item.get('start_time') or 0)
                end_ms = int(item.get('end_time') or start_ms)
            else:
                text_line = str(getattr(item, 'text', '')).strip()
                start_ms = int(getattr(item, 'start_time', 0) or 0)
                end_ms = int(getattr(item, 'end_time', start_ms) or start_ms)
            lines.append({'text': text_line, 'startMs': start_ms, 'endMs': end_ms})
        if lines:
            full_text = '\n'.join(l['text'] for l in lines if l['text'])
            return {
                'available': True,
                'hasTimestamps': True,
                'lines': lines,
                'text': full_text,
                'source': source_name,
            }

    text_str = str(raw_lyrics).strip()
    if text_str:
        return {
            'available': True,
            'hasTimestamps': False,
            'lines': [],
            'text': text_str,
            'source': source_name,
        }
    return None


def _clean_title_for_lyrics(title):
    if not title:
        return ''
    cleaned = re.sub(r'[\(\[][^\)\]]*(?:official|video|audio|lyric|lirik|live|remaster|visualizer|clip|hd|4k|feat\.?|ft\.?)[^\)\]]*[\)\]]', '', title, flags=re.IGNORECASE)
    cleaned = re.sub(r'\s+', ' ', cleaned).strip(' -–—')
    return cleaned or title.strip()


def parse_lrc_lines(lrc_text):
    lines = []
    rx = re.compile(r'\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)')
    for raw in str(lrc_text or '').splitlines():
        m = rx.match(raw.strip())
        if not m:
            continue
        mins = int(m.group(1))
        secs = int(m.group(2))
        frac = m.group(3) or '0'
        ms_part = int(frac.ljust(3, '0')[:3])
        start_ms = (mins * 60 + secs) * 1000 + ms_part
        text = m.group(4).strip()
        lines.append({'text': text, 'startMs': start_ms, 'endMs': start_ms + 4000})
    for i in range(len(lines) - 1):
        lines[i]['endMs'] = max(lines[i]['startMs'], lines[i + 1]['startMs'])
    return lines


def _norm_tokens(s):
    clean = re.sub(r'[^a-z0-9\s]', ' ', str(s or '').lower())
    return {t for t in clean.split() if len(t) >= 2}


def _is_lyrics_metadata_match(cand_title, cand_artist, target_title, target_artist, cand_dur=0, target_dur=0):
    t_tokens = _norm_tokens(target_title)
    ct_tokens = _norm_tokens(cand_title)
    if not t_tokens or not ct_tokens:
        return False
    # Minimal separuh token judul target harus muncul di kandidat (atau salah satu substring)
    overlap = len(t_tokens & ct_tokens)
    t_norm = ''.join(sorted(t_tokens))
    ct_norm = ''.join(sorted(ct_tokens))
    title_ok = overlap >= max(1, (len(t_tokens) + 1) // 2) or (t_norm and (t_norm in ct_norm or ct_norm in t_norm))
    if not title_ok:
        return False

    ta = str(target_artist or '').strip()
    if ta and ta.lower() not in ('artis tidak diketahui', 'unknown artist'):
        a_tokens = _norm_tokens(ta)
        ca_tokens = _norm_tokens(cand_artist)
        artist_ok = bool(a_tokens & ca_tokens) if (a_tokens and ca_tokens) else False
        if not artist_ok:
            return False

    if target_dur and target_dur > 0 and cand_dur and cand_dur > 0:
        if abs(float(cand_dur) - float(target_dur)) > 35:
            return False

    return True


def _fetch_lrclib_lyrics(title, artist, duration_sec=0):
    if not title:
        return None
    clean_t = _clean_title_for_lyrics(title)
    clean_a = (artist or '').split(',')[0].strip()

    urls = [
        'https://lrclib.net/api/search?' + urllib.parse.urlencode({'q': f'{clean_t} {clean_a}'.strip()}),
    ]
    if clean_a:
        get_params = {'track_name': clean_t, 'artist_name': clean_a}
        if duration_sec and duration_sec > 0:
            get_params['duration'] = int(duration_sec)
        urls.insert(0, 'https://lrclib.net/api/get?' + urllib.parse.urlencode(get_params))

    candidates = []
    for url in urls:
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Musick/0.2.32'})
            with urllib.request.urlopen(req, timeout=4.5) as resp:
                payload = json.loads(resp.read().decode('utf-8'))
            items = payload if isinstance(payload, list) else ([payload] if isinstance(payload, dict) else [])
            for it in items:
                if not (isinstance(it, dict) and (it.get('syncedLyrics') or it.get('plainLyrics'))):
                    continue
                if _is_lyrics_metadata_match(
                    it.get('trackName') or it.get('name') or '',
                    it.get('artistName') or '',
                    clean_t,
                    clean_a,
                    it.get('duration') or 0,
                    duration_sec,
                ):
                    candidates.append(it)
            if candidates and any(c.get('syncedLyrics') for c in candidates):
                break
        except Exception:
            continue

    if not candidates:
        return None

    # Urutkan kandidat: utamakan yang punya syncedLyrics, lalu yang durasinya paling dekat dengan lagu yang sedang diputar
    def score_cand(it):
        has_sync = 0 if it.get('syncedLyrics') else 1
        it_dur = float(it.get('duration') or 0)
        dur_diff = abs(it_dur - float(duration_sec)) if (duration_sec and duration_sec > 0 and it_dur > 0) else 0.0
        return (has_sync, dur_diff)

    candidates.sort(key=score_cand)
    best = candidates[0]
    synced = best.get('syncedLyrics')
    plain = best.get('plainLyrics')
    if synced:
        lines = parse_lrc_lines(synced)
        if lines:
            return {
                'available': True,
                'hasTimestamps': True,
                'lines': lines,
                'text': '\n'.join(l['text'] for l in lines if l['text']),
                'source': 'LRCLIB',
            }
    if plain and str(plain).strip():
        return {
            'available': True,
            'hasTimestamps': False,
            'lines': [],
            'text': str(plain).strip(),
            'source': 'LRCLIB',
        }
    return None


def _parse_vtt_subtitles(vtt_text):
    lines = []
    # Cocokkan blok waktu VTT/SRT: 00:01:23.450 --> 00:01:27.800
    ts_rx = re.compile(r'(?:(\d{1,2}):)?(\d{2}):(\d{2})[\.,](\d{3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[\.,](\d{3})')
    blocks = re.split(r'\r?\n\r?\n', str(vtt_text or '').strip())
    for blk in blocks:
        blk_lines = [l.strip() for l in blk.splitlines() if l.strip()]
        m = None
        text_parts = []
        for l in blk_lines:
            if m is None:
                mm = ts_rx.search(l)
                if mm:
                    m = mm
                    continue
            if m is not None:
                clean_l = re.sub(r'<[^>]+>', '', l).strip()
                if clean_l and not clean_l.isdigit():
                    text_parts.append(clean_l)
        if m and text_parts:
            h1, m1, s1, ms1 = int(m.group(1) or 0), int(m.group(2)), int(m.group(3)), int(m.group(4))
            h2, m2, s2, ms2 = int(m.group(5) or 0), int(m.group(6)), int(m.group(7)), int(m.group(8))
            start_ms = ((h1 * 3600) + (m1 * 60) + s1) * 1000 + ms1
            end_ms = ((h2 * 3600) + (m2 * 60) + s2) * 1000 + ms2
            joined = ' '.join(text_parts).strip()
            if joined and (not lines or lines[-1]['text'] != joined):
                lines.append({'text': joined, 'startMs': start_ms, 'endMs': max(start_ms + 400, end_ms)})
    return lines


def _extract_lyrics_from_description(desc):
    if not desc or 'Auto-generated by YouTube.' in desc:
        return None
    m = re.search(r'(?:^|\n)\s*(?:lyrics?|lirik(?:\s+lagu)?)\s*[:\-]?\s*\n+([\s\S]{60,})', desc, flags=re.IGNORECASE)
    if not m:
        return None
    block = m.group(1).strip()
    # Potong jika bertemu bagian kredit/link sosial media di bawah lirik
    block = re.split(r'\n\s*(?:follow|subscribe|instagram|tiktok|spotify|credit|copyright|©|℗|http)', block, maxsplit=1, flags=re.IGNORECASE)[0].strip()
    non_empty = [l.strip() for l in block.splitlines() if l.strip()]
    if len(non_empty) >= 4:
        return '\n'.join(non_empty)
    return None


def _fetch_youtube_caption_or_desc_lyrics(source_id):
    if not re.match(r'^[a-zA-Z0-9_-]{11}$', source_id):
        return None
    try:
        ydl = yt_dlp.YoutubeDL({'quiet': True, 'no_warnings': True, 'skip_download': True, 'no_cookies': True})
        throttle_request()
        info = ydl.extract_info(f'https://www.youtube.com/watch?v={source_id}', download=False)
        if not info:
            return None

        # Prioritaskan manual subtitles (bukan auto-captions yang sering salah dengar)
        subs = info.get('subtitles') or {}
        for lang in ['id', 'en', 'en-US', 'ms', 'jv'] + list(subs.keys()):
            tracks = subs.get(lang)
            if not tracks:
                continue
            vtt_entry = next((t for t in tracks if t.get('ext') == 'vtt' and t.get('url')), None)
            if vtt_entry:
                try:
                    req = urllib.request.Request(vtt_entry['url'], headers={'User-Agent': 'Musick/0.2.25'})
                    with urllib.request.urlopen(req, timeout=4.5) as resp:
                        vtt_text = resp.read().decode('utf-8', errors='ignore')
                    parsed = _parse_vtt_subtitles(vtt_text)
                    if len(parsed) >= 3:
                        return {
                            'available': True,
                            'hasTimestamps': True,
                            'lines': parsed,
                            'text': '\n'.join(l['text'] for l in parsed),
                            'source': 'YouTube Subtitles',
                        }
                except Exception:
                    pass

        desc_lyrics = _extract_lyrics_from_description(info.get('description') or '')
        if desc_lyrics:
            return {
                'available': True,
                'hasTimestamps': False,
                'lines': [],
                'text': desc_lyrics,
                'source': 'Deskripsi Video YouTube',
            }
    except Exception:
        pass
    return None


def handle_lyrics(params):
    source_id = params.get('sourceId', '').strip()
    title = str(params.get('title') or '').strip()
    artist = str(params.get('artist') or '').strip()
    duration_sec = int(params.get('durationSec') or 0)
    if not source_id:
        raise ValueError('Parameter sourceId diperlukan')
    if ':' in source_id:
        source_id = source_id.split(':', 1)[1]

    client, _ = get_yt()
    static_fallback = None

    # Lapis 1: Cek langsung watch playlist dari videoId lagu saat ini
    if re.match(r'^[a-zA-Z0-9_-]{11}$', source_id):
        try:
            watch = client.get_watch_playlist(videoId=source_id) or {}
            lyrics_browse_id = watch.get('lyrics')
            if lyrics_browse_id:
                res = _extract_ytmusic_lyrics(client, lyrics_browse_id)
                if res:
                    if res.get('hasTimestamps'):
                        return res
                    static_fallback = res
        except Exception:
            pass

    # Lapis 2: Jika videoId adalah video non-resmi/konser atau belum bertimestamp, cari versi song resmi di YTMusic
    if title:
        try:
            clean_t = _clean_title_for_lyrics(title)
            clean_a = artist.split(',')[0].strip() if artist else ''
            q = f"{clean_t} {clean_a}".strip()
            throttle_request()
            songs = client.search(q, filter='songs') or []
            for cand in songs[:3]:
                cand_id = cand.get('videoId')
                if not cand_id or cand_id == source_id:
                    continue
                cand_title = _clean_title_for_lyrics(cand.get('title') or '')
                cand_artist = ', '.join(a.get('name', '') for a in (cand.get('artists') or []) if a.get('name'))
                if not _is_lyrics_metadata_match(cand_title, cand_artist, clean_t, clean_a):
                    continue
                throttle_request()
                watch = client.get_watch_playlist(videoId=cand_id) or {}
                lyrics_browse_id = watch.get('lyrics')
                if lyrics_browse_id:
                    res = _extract_ytmusic_lyrics(client, lyrics_browse_id)
                    if res:
                        if res.get('hasTimestamps'):
                            return res
                        if static_fallback is None:
                            static_fallback = res
        except Exception:
            pass

    # Lapis 3: Fallback ke API publik LRCLIB — utamakan jika punya lirik bertimestamp yang cocok durasinya
    if title:
        lr_res = _fetch_lrclib_lyrics(title, artist, duration_sec)
        if lr_res:
            if lr_res.get('hasTimestamps'):
                return lr_res
            if static_fallback is None:
                static_fallback = lr_res

    # Lapis 4: Subtitle/CC manual YouTube (bertimestamp) atau lirik pada deskripsi video
    yt_cap_res = _fetch_youtube_caption_or_desc_lyrics(source_id)
    if yt_cap_res:
        if yt_cap_res.get('hasTimestamps'):
            return yt_cap_res
        if static_fallback is None:
            static_fallback = yt_cap_res

    # Lapis 5: Jika masih belum ada lirik, cari video lirik YouTube yang cocok judul & artisnya
    if static_fallback is None and title:
        try:
            clean_t = _clean_title_for_lyrics(title)
            clean_a = artist.split(',')[0].strip() if artist else ''
            q_lirik = f"{clean_t} {clean_a} lirik".strip()
            throttle_request()
            vids = client.search(q_lirik, filter='videos') or []
            for v in vids[:2]:
                vid = v.get('videoId')
                if not vid or vid == source_id:
                    continue
                v_title = _clean_title_for_lyrics(v.get('title') or '')
                v_artist = ', '.join(a.get('name', '') for a in (v.get('artists') or []) if a.get('name'))
                if not _is_lyrics_metadata_match(v_title, v_artist, clean_t, clean_a):
                    continue
                lv_res = _fetch_youtube_caption_or_desc_lyrics(vid)
                if lv_res:
                    if lv_res.get('hasTimestamps'):
                        return lv_res
                    static_fallback = lv_res
                    break
        except Exception:
            pass

    if static_fallback is not None:
        return static_fallback

    return {'available': False, 'hasTimestamps': False, 'lines': [], 'text': '', 'source': None}


def handle_search_lyrics(params):
    query = str(params.get('query') or '').strip()
    if not query:
        return {'candidates': []}
    url = 'https://lrclib.net/api/search?' + urllib.parse.urlencode({'q': query})
    req = urllib.request.Request(url, headers={'User-Agent': 'Musick/0.2.32'})
    with urllib.request.urlopen(req, timeout=6.0) as resp:
        payload = json.loads(resp.read().decode('utf-8'))
    items = payload if isinstance(payload, list) else []
    results = []
    for it in items:
        if not isinstance(it, dict):
            continue
        synced = it.get('syncedLyrics')
        plain = it.get('plainLyrics')
        if not synced and not plain:
            continue
        lines = parse_lrc_lines(synced) if synced else []
        has_ts = bool(lines)
        text = '\n'.join(l['text'] for l in lines if l['text']) if has_ts else str(plain or '').strip()
        if not text:
            continue
        results.append({
            'id': it.get('id'),
            'trackName': str(it.get('trackName') or it.get('name') or ''),
            'artistName': str(it.get('artistName') or ''),
            'albumName': str(it.get('albumName') or ''),
            'durationSec': int(round(float(it.get('duration') or 0))),
            'hasTimestamps': has_ts,
            'lines': lines,
            'text': text,
            'source': 'LRCLIB',
        })
        if len(results) >= 12:
            break
    return {'candidates': results}


def handle_related_tracks(params):
    source_id = str(params.get('sourceId') or '').strip()
    if ':' in source_id:
        source_id = source_id.split(':', 1)[1]
    if not re.match(r'^[a-zA-Z0-9_-]{11}$', source_id):
        return {'tracks': []}

    client, _ = get_yt()
    throttle_request()
    watch = client.get_watch_playlist(videoId=source_id, radio=True, limit=25) or {}
    raw_tracks = watch.get('tracks') or []

    tracks = []
    seen = {source_id}
    for item in raw_tracks:
        vid = item.get('videoId')
        if not vid or vid in seen:
            continue
        seen.add(vid)

        artists = []
        for a in (item.get('artists') or []):
            name = (a.get('name') or '').strip()
            if name:
                artists.append({
                    'id': f"ytmusic:{a.get('id', '')}" if a.get('id') else f"ytmusic:{name}",
                    'name': name,
                })
        if not artists:
            artists = [{'id': '', 'name': 'Artis Tidak Diketahui'}]

        thumbs = item.get('thumbnail') or item.get('thumbnails') or []
        cover_url = thumbs[-1].get('url', '') if isinstance(thumbs, list) and thumbs else ''
        album_obj = None
        if isinstance(item.get('album'), dict) and item['album'].get('name'):
            album_obj = {
                'id': f"ytmusic:{item['album'].get('id', '')}",
                'title': item['album'].get('name', ''),
            }

        tracks.append({
            'id': f"ytmusic:{vid}",
            'source': 'ytmusic',
            'sourceId': vid,
            'title': (item.get('title') or 'Unknown Title').strip(),
            'artists': artists,
            'album': album_obj,
            'durationSec': parse_duration_to_sec(item.get('length') or item.get('duration_seconds', 0)),
            'coverUrl': cover_url,
            'isAvailable': True,
        })
        if len(tracks) >= 20:
            break

    return {'tracks': tracks}


def handle_is_fullscreen():
    """Deteksi aplikasi fullscreen/game Windows via SHQueryUserNotificationState & GetWindowRect (<0.2 ms)."""
    try:
        state = ctypes.c_int(0)
        res = ctypes.windll.shell32.SHQueryUserNotificationState(ctypes.byref(state))
        # 2 = QUNS_BUSY, 3 = QUNS_RUNNING_D3D_FULL_SCREEN, 4 = QUNS_PRESENTATION_MODE
        if res == 0 and state.value in (2, 3, 4):
            return {'isFullscreen': True, 'reason': f'quns:{state.value}'}

        hwnd = ctypes.windll.user32.GetForegroundWindow()
        if hwnd:
            class RECT(ctypes.Structure):
                _fields_ = [('left', ctypes.c_long), ('top', ctypes.c_long), ('right', ctypes.c_long), ('bottom', ctypes.c_long)]

            class MONITORINFO(ctypes.Structure):
                _fields_ = [('cbSize', ctypes.c_ulong), ('rcMonitor', RECT), ('rcWork', RECT), ('dwFlags', ctypes.c_ulong)]

            w_rect = RECT()
            if ctypes.windll.user32.GetWindowRect(hwnd, ctypes.byref(w_rect)):
                mon = ctypes.windll.user32.MonitorFromWindow(hwnd, 2)
                mi = MONITORINFO()
                mi.cbSize = ctypes.sizeof(MONITORINFO)
                if mon and ctypes.windll.user32.GetMonitorInfoW(mon, ctypes.byref(mi)):
                    m = mi.rcMonitor
                    # Abaikan Desktop Windows (Progman / WorkerW) yang memang berukuran penuh
                    cls_buf = ctypes.create_unicode_buffer(64)
                    ctypes.windll.user32.GetClassNameW(hwnd, cls_buf, 64)
                    if cls_buf.value not in ('Progman', 'WorkerW', 'Shell_TrayWnd'):
                        covers_screen = (
                            w_rect.left <= m.left
                            and w_rect.top <= m.top
                            and w_rect.right >= m.right
                            and w_rect.bottom >= m.bottom
                        )
                        if covers_screen:
                            return {'isFullscreen': True, 'reason': f'rect:{cls_buf.value}'}
    except Exception:
        pass
    return {'isFullscreen': False, 'reason': 'none'}


def write_response(data):
    with _stdout_lock:
        sys.stdout.write(json.dumps(data) + '\n')
        sys.stdout.flush()


def process_rpc_request(req):
    req_id = req.get('id')
    method = req.get('method')
    params = req.get('params', {})

    try:
        if method == 'health':
            res = {'status': 'ok', 'service': 'ytmusic-rpc'}
        elif method == 'search':
            res = handle_search(params)
        elif method == 'track':
            res = handle_track(params)
        elif method == 'artist':
            res = handle_artist(params)
        elif method == 'album':
            res = handle_album(params)
        elif method == 'lyrics':
            res = handle_lyrics(params)
        elif method == 'search_lyrics':
            res = handle_search_lyrics(params)
        elif method == 'related_tracks':
            res = handle_related_tracks(params)
        elif method == 'is_fullscreen':
            res = handle_is_fullscreen()
        elif method == 'resolve' or method == 'prefetch':
            res = handle_resolve(params)
        else:
            raise NotImplementedError(f"Metode {method} tidak didukung")

        write_response({'id': req_id, 'result': res})

    except LookupError as e:
        write_response({'id': req_id, 'error': {'code': 'UNAVAILABLE', 'message': str(e)}})
    except Exception as e:
        err_msg = str(e)
        if any(k in err_msg.lower() for k in ["sign in to confirm", "bot", "captcha", "blocked", "blokir"]):
            code = 'BLOCKED'
            clean_msg = "Akses dibatasi oleh sumber musik (deteksi bot/jaringan). Silakan coba beberapa saat lagi."
            write_response({'id': req_id, 'error': {'code': code, 'message': clean_msg}})
        elif '429' in err_msg or 'too many requests' in err_msg.lower():
            write_response({'id': req_id, 'error': {'code': 'RATE_LIMITED', 'message': err_msg}})
        else:
            write_response({'id': req_id, 'error': {'code': 'NETWORK', 'message': err_msg}})


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue

        try:
            req = json.loads(line)
        except Exception as e:
            write_response({'id': None, 'error': {'code': 'NETWORK', 'message': f"Invalid JSON: {str(e)}"}})
            continue

        if req.get('method') == 'prefetch':
            # Jalankan prefetch di thread daemon terpisah agar resolve/search pengguna tidak pernah tertahan
            t = threading.Thread(target=process_rpc_request, args=(req,), daemon=True)
            t.start()
        else:
            process_rpc_request(req)


if __name__ == '__main__':
    try:
        main()
    except (KeyboardInterrupt, BrokenPipeError):
        pass
    sys.exit(0)
