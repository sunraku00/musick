import React, { useEffect, useState } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { usePlayer } from '../contexts/PlayerContext';
import { useLibrary } from '../contexts/LibraryContext';
import type { Artist, Track } from '../../shared/types';
import { AddToPlaylistModal } from '../components/PlaylistModal';
import { HeartIcon, MusicNoteIcon, PlayIcon, PlayNextIcon, PlusIcon, QueueIcon } from '../components/Icons';

export const ArtistPage: React.FC = () => {
  const { selectedArtistId, navigateToAlbum, navigateTo } = useNavigation();
  const { setQueue, state: playerState, showToast, playNext, addToQueue } = usePlayer();
  const { isLiked, toggleLike } = useLibrary();

  const [artist, setArtist] = useState<Artist | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [modalTrack, setModalTrack] = useState<Track | null>(null);

  useEffect(() => {
    if (!selectedArtistId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    const fetchArtist = async () => {
      try {
        if (!window.musicApi) throw new Error('musicApi tidak tersedia');
        const data = await window.musicApi.getArtist(selectedArtistId);
        setArtist(data);
      } catch (err: any) {
        setErrorMessage(err?.message || 'Gagal memuat profil artis');
      } finally {
        setIsLoading(false);
      }
    };

    fetchArtist();
  }, [selectedArtistId]);

  const handlePlayAll = () => {
    if (artist && artist.topTracks && artist.topTracks.length > 0) {
      setQueue(artist.topTracks as Track[], 0);
    }
  };

  const handleTrackClick = (track: Track, index: number) => {
    if (artist && artist.topTracks) {
      setQueue(artist.topTracks as Track[], index);
    } else {
      setQueue([track], 0);
    }
  };

  if (isLoading) {
    return (
      <div style={{ padding: '48px 28px', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Memuat profil artis...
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

  if (!artist) {
    return (
      <div style={{ padding: '48px 28px', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Artis tidak ditemukan.
      </div>
    );
  }

  return (
    <div style={{ padding: '32px 28px 64px', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Header Artis */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '24px', marginBottom: '32px', flexWrap: 'wrap' }}>
        {artist.imageUrl ? (
          <img
            src={artist.imageUrl}
            alt={artist.name}
            style={{ width: '140px', height: '140px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
          />
        ) : (
          <div
            style={{
              width: '140px',
              height: '140px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              fontSize: '40px',
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            {artist.name.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div style={{ minWidth: 0, flex: 1 }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>Artis</span>
          <h1
            id="artist-title"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(24px, 3.5vw, 34px)',
              fontWeight: 700,
              margin: '6px 0 14px 0',
              color: 'var(--text-primary)',
              letterSpacing: '-0.02em',
            }}
          >
            {artist.name}
          </h1>

          {artist.topTracks && artist.topTracks.length > 0 && (
            <button id="btn-play-all" type="button" onClick={handlePlayAll} className="musick-btn-primary">
              <PlayIcon size={16} />
              <span>Putar Semua</span>
            </button>
          )}
        </div>
      </div>

      {/* Lagu Terpopuler */}
      {artist.topTracks && artist.topTracks.length > 0 && (
        <section style={{ marginBottom: '36px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 14px 0', color: 'var(--text-primary)' }}>
            Lagu Populer
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {artist.topTracks.map((track, idx) => {
              const isCurrent = playerState.currentTrack?.id === track.id;
              const liked = isLiked(track.id);
              return (
                <div
                  key={track.id || idx}
                  className={`track-row artist-track-row musick-track-row${isCurrent ? ' is-current' : ''}`}
                  tabIndex={0}
                  onClick={() => handleTrackClick(track as Track, idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleTrackClick(track as Track, idx);
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
                    <span
                      className="musick-tabular"
                      style={{ fontSize: '13px', color: isCurrent ? 'var(--accent-text)' : 'var(--text-muted)', width: '22px', textAlign: 'center', flexShrink: 0 }}
                    >
                      {isCurrent ? <PlayIcon size={14} /> : idx + 1}
                    </span>
                    {track.coverUrl && (
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        style={{ width: '40px', height: '40px', borderRadius: '4px', objectFit: 'cover', flexShrink: 0 }}
                      />
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: '14px',
                          fontWeight: 600,
                          color: isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {track.title}
                      </div>
                      <div
                        style={{
                          fontSize: '12px',
                          color: 'var(--text-secondary)',
                          marginTop: '2px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {track.album?.title || artist.name}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn-play-next musick-icon-btn"
                      title="Putar Berikutnya"
                      aria-label={`Putar ${track.title} berikutnya`}
                      onClick={(e) => {
                        e.stopPropagation();
                        playNext(track as Track);
                      }}
                    >
                      <PlayNextIcon size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-add-to-queue musick-icon-btn"
                      title="Tambah ke Antrean"
                      aria-label={`Tambah ${track.title} ke antrean`}
                      onClick={(e) => {
                        e.stopPropagation();
                        addToQueue(track as Track);
                      }}
                    >
                      <QueueIcon size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-add-to-playlist musick-icon-btn"
                      title="Tambah ke Playlist"
                      aria-label={`Tambah ${track.title} ke playlist`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setModalTrack(track as Track);
                      }}
                    >
                      <PlusIcon size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-track-like musick-icon-btn"
                      title={liked ? 'Hapus dari Lagu Disukai' : 'Sukai lagu ini'}
                      aria-label={liked ? 'Hapus dari Lagu Disukai' : 'Sukai lagu ini'}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleLike(track as Track);
                      }}
                      style={{ color: liked ? 'var(--liked)' : 'var(--text-secondary)' }}
                    >
                      <HeartIcon size={15} filled={liked} />
                    </button>
                    <span className="musick-tabular" style={{ fontSize: '12px', color: 'var(--text-muted)', width: '40px', textAlign: 'right' }}>
                      {track.durationSec
                        ? `${Math.floor(track.durationSec / 60)}:${(track.durationSec % 60).toString().padStart(2, '0')}`
                        : '--:--'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Diskografi Album */}
      {artist.albums && artist.albums.length > 0 && (
        <section id="artist-albums">
          <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 14px 0', color: 'var(--text-primary)' }}>
            Album
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(156px, 1fr))', gap: '14px' }}>
            {artist.albums.map((alb) => (
              <button
                key={alb.id}
                type="button"
                data-album-card={alb.id}
                className="musick-card musick-card-interactive"
                onClick={() => navigateToAlbum(alb.id)}
                style={{ padding: '12px', textAlign: 'left', width: '100%' }}
              >
                {alb.coverUrl ? (
                  <img
                    src={alb.coverUrl}
                    alt={alb.title}
                    style={{ width: '100%', aspectRatio: '1', borderRadius: 'var(--radius-sm)', objectFit: 'cover', marginBottom: '10px', display: 'block' }}
                  />
                ) : (
                  <div
                    style={{
                      width: '100%',
                      aspectRatio: '1',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--bg-elevated)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-muted)',
                      marginBottom: '10px',
                    }}
                  >
                    <MusicNoteIcon size={28} />
                  </div>
                )}
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {alb.title}
                </div>
                <div className="musick-tabular" style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                  {alb.year || 'Album'}
                </div>
              </button>
            ))}
          </div>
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
