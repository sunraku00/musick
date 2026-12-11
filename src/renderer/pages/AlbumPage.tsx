import React, { useEffect, useState } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { usePlayer } from '../contexts/PlayerContext';
import type { Album, Track } from '../../shared/types';
import { VirtualizedTrackList } from '../components/VirtualizedTrackList';
import { AddToPlaylistModal } from '../components/PlaylistModal';
import { MusicNoteIcon, PlayIcon } from '../components/Icons';

export const AlbumPage: React.FC = () => {
  const { selectedAlbumId, navigateToArtist, navigateTo } = useNavigation();
  const { setQueue, state: playerState, showToast } = usePlayer();

  const [album, setAlbum] = useState<Album | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [modalTrack, setModalTrack] = useState<Track | null>(null);

  useEffect(() => {
    if (!selectedAlbumId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    const fetchAlbum = async () => {
      try {
        if (!window.musicApi) throw new Error('musicApi tidak tersedia');
        const data = await window.musicApi.getAlbum(selectedAlbumId);
        setAlbum(data);
      } catch (err: any) {
        setErrorMessage(err?.message || 'Gagal memuat detail album');
      } finally {
        setIsLoading(false);
      }
    };

    fetchAlbum();
  }, [selectedAlbumId]);

  const handlePlayAll = () => {
    if (album && album.tracks && album.tracks.length > 0) {
      setQueue(album.tracks as Track[], 0);
    }
  };

  const handleTrackClick = (track: Track, index: number) => {
    if (album && album.tracks) {
      setQueue(album.tracks as Track[], index);
    } else {
      setQueue([track], 0);
    }
  };

  if (isLoading) {
    return (
      <div style={{ padding: '48px 28px', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Memuat detail album...
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div style={{ padding: '32px 28px', maxWidth: '800px', margin: '0 auto' }}>
        <div
          style={{
            backgroundColor: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)',
            color: 'var(--danger)',
            padding: '16px',
            borderRadius: 'var(--radius-sm)',
            marginBottom: '16px',
            fontSize: '13px',
          }}
        >
          {errorMessage}
        </div>
        <button type="button" onClick={() => navigateTo('search')} className="musick-btn-secondary">
          Kembali ke Pencarian
        </button>
      </div>
    );
  }

  if (!album) {
    return (
      <div style={{ padding: '48px 28px', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Album tidak ditemukan.
      </div>
    );
  }

  const artistName = album.artists.map((a) => a.name).join(', ') || 'Artis Tidak Diketahui';
  const primaryArtistId = album.artists[0]?.id;

  return (
    <div style={{ padding: '32px 28px 64px', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Header Album */}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '24px', marginBottom: '28px', flexWrap: 'wrap' }}>
        {album.coverUrl ? (
          <img
            src={album.coverUrl}
            alt={album.title}
            style={{ width: '160px', height: '160px', borderRadius: 'var(--radius-md)', objectFit: 'cover', flexShrink: 0 }}
          />
        ) : (
          <div
            style={{
              width: '160px',
              height: '160px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              flexShrink: 0,
            }}
          >
            <MusicNoteIcon size={44} />
          </div>
        )}

        <div style={{ minWidth: 0, flex: 1 }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Album</span>
          <h1
            id="album-title"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(24px, 3.5vw, 32px)',
              fontWeight: 700,
              margin: '6px 0 10px 0',
              color: 'var(--text-primary)',
              letterSpacing: '-0.02em',
            }}
          >
            {album.title}
          </h1>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px', flexWrap: 'wrap' }}>
            {primaryArtistId ? (
              <button
                type="button"
                onClick={() => navigateToArtist(primaryArtistId)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: '13px',
                }}
              >
                {artistName}
              </button>
            ) : (
              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{artistName}</span>
            )}
            {album.year && <span className="musick-tabular">({album.year})</span>}
            {album.tracks && <span className="musick-tabular">{album.tracks.length} lagu</span>}
          </div>

          {album.tracks && album.tracks.length > 0 && (
            <button id="btn-play-all" type="button" onClick={handlePlayAll} className="musick-btn-primary">
              <PlayIcon size={16} />
              <span>Putar Semua</span>
            </button>
          )}
        </div>
      </div>

      {/* Daftar Trek Album dengan Virtualisasi */}
      {album.tracks && album.tracks.length > 0 && (
        <section>
          <VirtualizedTrackList
            tracks={album.tracks}
            currentTrackId={playerState.currentTrack?.id}
            onTrackClick={handleTrackClick}
            onAddToPlaylist={(t) => setModalTrack(t)}
            itemHeight={56}
            viewportHeight={Math.min(520, album.tracks.length * 56 + 10)}
          />
        </section>
      )}

      {modalTrack && (
        <AddToPlaylistModal
          track={modalTrack}
          isOpen={true}
          onClose={() => setModalTrack(null)}
          onSuccess={(pName, isDup) => {
            showToast(isDup ? `Lagu ditambahkan ke ${pName} (duplikat)` : `Lagu ditambahkan ke ${pName}`);
          }}
        />
      )}
    </div>
  );
};
