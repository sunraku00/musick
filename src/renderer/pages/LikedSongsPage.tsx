import React, { useState } from 'react';
import type { Track } from '../../shared/types';
import { usePlayer } from '../contexts/PlayerContext';
import { useLibrary } from '../contexts/LibraryContext';
import { AddToPlaylistModal } from '../components/PlaylistModal';
import { HeartIcon, MusicNoteIcon, PlayIcon, PlusIcon } from '../components/Icons';

function formatDuration(sec?: number): string {
  if (!sec || isNaN(sec)) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const LikedSongsPage: React.FC = () => {
  const { likedTracks: tracks, toggleLike, isLoading } = useLibrary();
  const [modalTrack, setModalTrack] = useState<Track | null>(null);
  const { playTrack, showToast, state: playerState } = usePlayer();

  const handleUnlike = async (track: Track, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await toggleLike(track);
      showToast('Dihapus dari Lagu yang Disukai');
    } catch (err) {
      console.error('Gagal mengubah status like:', err);
    }
  };

  return (
    <div style={{ padding: '32px 28px 64px', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '24px', marginBottom: '28px', flexWrap: 'wrap' }}>
        <div
          style={{
            width: '112px',
            height: '112px',
            borderRadius: 'var(--radius-lg)',
            backgroundColor: 'var(--liked-soft)',
            border: '1px solid var(--liked)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--liked)',
            flexShrink: 0,
          }}
        >
          <HeartIcon size={44} filled={true} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
            Koleksi Lokal
          </div>
          <h1
            id="liked-songs-title"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(24px, 3.5vw, 34px)',
              fontWeight: 700,
              margin: '4px 0 8px 0',
              color: 'var(--text-primary)',
              letterSpacing: '-0.02em',
            }}
          >
            Lagu yang Disukai
          </h1>
          <div className="musick-tabular" style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {tracks.length} lagu tersimpan di database lokal
          </div>
        </div>
        {tracks.length > 0 && (
          <button
            type="button"
            className="musick-btn-primary"
            onClick={() => playTrack(tracks[0], tracks)}
          >
            <PlayIcon size={16} />
            <span>Putar Semua</span>
          </button>
        )}
      </div>

      {/* Track List */}
      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
          Memuat daftar lagu disukai...
        </div>
      ) : tracks.length === 0 ? (
        <div className="musick-card" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <div style={{ color: 'var(--text-muted)', marginBottom: '12px', display: 'flex', justifyContent: 'center' }}>
            <MusicNoteIcon size={28} />
          </div>
          <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
            Belum ada lagu yang disukai
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '6px' }}>
            Tekan ikon hati pada lagu mana pun untuk menyimpannya di sini.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {tracks.map((track, idx) => {
            const isCurrent = playerState.currentTrack?.id === track.id;
            const isTrackLoading = isCurrent && playerState.status === 'loading';
            return (
              <div
                key={track.id}
                className={`track-row liked-track-row musick-track-row${isCurrent ? ' is-current' : ''}`}
                tabIndex={0}
                onClick={() => playTrack(track, tracks)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    playTrack(track, tracks);
                  }
                }}
              >
                <div
                  className="musick-tabular"
                  style={{
                    width: '28px',
                    fontSize: '13px',
                    color: isCurrent ? 'var(--accent-text)' : 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {isTrackLoading ? '...' : isCurrent ? <PlayIcon size={14} /> : idx + 1}
                </div>

                {track.coverUrl && (
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    loading="lazy"
                    decoding="async"
                    width={40}
                    height={40}
                    style={{ width: '40px', height: '40px', borderRadius: '4px', objectFit: 'cover', flexShrink: 0 }}
                  />
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 600,
                      color: isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span className="liked-track-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {track.title}
                    </span>
                    {isTrackLoading && (
                      <span style={{ fontSize: '11px', color: 'var(--accent-text)', fontWeight: 600, flexShrink: 0 }}>
                        Memuat...
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      color: 'var(--text-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      marginTop: '2px',
                    }}
                  >
                    {track.artists?.map((a) => a.name).join(', ') || 'Artis Tidak Diketahui'}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn-add-to-playlist musick-icon-btn"
                    title="Tambah ke Playlist"
                    aria-label={`Tambah ${track.title} ke playlist`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setModalTrack(track);
                    }}
                  >
                    <PlusIcon size={16} />
                  </button>

                  <button
                    type="button"
                    className="btn-track-like musick-icon-btn"
                    title="Hapus dari Lagu yang Disukai"
                    aria-label={`Hapus ${track.title} dari lagu disukai`}
                    onClick={(e) => handleUnlike(track, e)}
                    style={{ color: 'var(--liked)' }}
                  >
                    <HeartIcon size={16} filled={true} />
                  </button>

                  <div className="musick-tabular" style={{ width: '44px', textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>
                    {formatDuration(track.durationSec)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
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
