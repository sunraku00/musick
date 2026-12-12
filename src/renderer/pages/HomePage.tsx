import React, { useEffect, useState, useCallback } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { useLibrary } from '../contexts/LibraryContext';
import { usePlayer } from '../contexts/PlayerContext';
import { CreatePlaylistModal } from '../components/PlaylistModal';
import { MusicNoteIcon, PlayIcon, PlaylistIcon, PlusIcon } from '../components/Icons';
import { ID_STRINGS } from '../../shared/i18n/id';
import type { Track, Playlist } from '../../shared/types';

export const HomePage: React.FC = () => {
  const { navigateTo, navigateToPlaylist } = useNavigation();
  const { playlists } = useLibrary();
  const { playTrack } = usePlayer();

  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false);

  const fetchHistory = useCallback(async () => {
    if (!window.musicApi) return;
    try {
      const history = await window.musicApi.dbGetHistory(12);
      setRecentTracks(history || []);
    } catch (err) {
      console.warn('Gagal memuat riwayat putar di beranda:', err);
    }
  }, []);

  useEffect(() => {
    fetchHistory();

    if (window.musicApi?.onLibraryChanged) {
      const unsubscribe = window.musicApi.onLibraryChanged((event) => {
        if (event.type === 'library_restored') {
          fetchHistory();
        }
      });
      return () => unsubscribe();
    }
  }, [fetchHistory]);

  const handlePlaylistCreated = (newPlaylist: Playlist) => {
    setIsCreatePlaylistOpen(false);
    navigateToPlaylist(newPlaylist.id);
  };

  return (
    <div style={{ padding: '32px 28px 64px', maxWidth: '1080px', margin: '0 auto' }}>
      <header style={{ marginBottom: '32px' }}>
        <h2
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(22px, 3vw, 30px)',
            fontWeight: 700,
            margin: '0 0 6px 0',
            color: 'var(--text-primary)',
            letterSpacing: '-0.02em',
          }}
        >
          {ID_STRINGS.home.welcome}
        </h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '14px' }}>
          {ID_STRINGS.home.subtitle}
        </p>
      </header>

      {/* Bagian 1: Terakhir Diputar */}
      <section style={{ marginBottom: '44px' }} id="section-recent-tracks">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
            Terakhir Diputar
          </h3>
        </div>

        {recentTracks.length === 0 ? (
          <div
            id="empty-recent-state"
            className="musick-card"
            style={{
              padding: '36px 24px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
            }}
          >
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
              }}
            >
              <MusicNoteIcon size={24} />
            </div>

            <div>
              <h4 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-primary)' }}>
                {ID_STRINGS.home.emptyRecentTitle}
              </h4>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '13px', maxWidth: '420px', lineHeight: 1.5 }}>
                {ID_STRINGS.home.emptyRecentDesc}
              </p>
            </div>

            <button
              id="btn-home-start-search"
              type="button"
              onClick={() => navigateTo('search')}
              className="musick-btn-primary"
              style={{ marginTop: '4px' }}
            >
              {ID_STRINGS.home.startSearchBtn}
            </button>
          </div>
        ) : (
          <div
            id="grid-recent-tracks"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(168px, 1fr))',
              gap: '14px',
            }}
          >
            {recentTracks.map((track, idx) => {
              const artistNames = (track.artists || []).map((a) => a.name).join(', ') || 'Artis';
              return (
                <div
                  key={`${track.id}-${idx}`}
                  id={`recent-track-card-${idx}`}
                  className="musick-card musick-card-interactive"
                  tabIndex={0}
                  onClick={() => playTrack(track, recentTracks)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      playTrack(track, recentTracks);
                    }
                  }}
                  style={{
                    padding: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      aspectRatio: '1',
                      position: 'relative',
                      borderRadius: 'var(--radius-sm)',
                      overflow: 'hidden',
                      backgroundColor: 'var(--bg-elevated)',
                    }}
                  >
                    {track.coverUrl ? (
                      <img
                        src={track.coverUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <MusicNoteIcon size={30} />
                      </div>
                    )}
                    <button
                      type="button"
                      className="card-play-btn"
                      aria-label={`Putar ${track.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        playTrack(track, recentTracks);
                      }}
                      style={{
                        position: 'absolute',
                        right: '8px',
                        bottom: '8px',
                        width: '38px',
                        height: '38px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-ink)',
                        border: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <PlayIcon size={16} />
                    </button>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={track.title}
                    >
                      {track.title}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--text-secondary)',
                        marginTop: '3px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={artistNames}
                    >
                      {artistNames}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bagian 2: Playlist Saya */}
      <section style={{ marginBottom: '36px' }} id="section-home-playlists">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', gap: '12px' }}>
          <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
            Playlist Saya
          </h3>
          <button
            id="btn-home-create-playlist"
            type="button"
            onClick={() => setIsCreatePlaylistOpen(true)}
            className="musick-btn-secondary"
          >
            <PlusIcon size={15} />
            <span>Playlist Baru</span>
          </button>
        </div>

        {playlists.length === 0 ? (
          <div
            id="empty-playlist-state"
            className="musick-card"
            style={{
              padding: '36px 24px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
            }}
          >
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
              }}
            >
              <PlaylistIcon size={24} />
            </div>

            <div>
              <h4 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-primary)' }}>
                Belum Ada Playlist
              </h4>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '13px', maxWidth: '420px', lineHeight: 1.5 }}>
                Buat playlist pertama Anda untuk mengumpulkan dan mengatur lagu favorit.
              </p>
            </div>

            <button
              id="btn-empty-create-playlist"
              type="button"
              onClick={() => setIsCreatePlaylistOpen(true)}
              className="musick-btn-primary"
              style={{ marginTop: '4px' }}
            >
              <PlusIcon size={15} />
              <span>Buat Playlist</span>
            </button>
          </div>
        ) : (
          <div
            id="grid-home-playlists"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '12px',
            }}
          >
            {playlists.map((playlist) => (
              <button
                key={playlist.id}
                id={`home-playlist-card-${playlist.id}`}
                type="button"
                className="musick-card musick-card-interactive"
                onClick={() => navigateToPlaylist(playlist.id)}
                style={{
                  padding: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  textAlign: 'left',
                  width: '100%',
                }}
              >
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-elevated)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--accent-text)',
                    flexShrink: 0,
                  }}
                >
                  <PlaylistIcon size={22} />
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={playlist.name}
                  >
                    {playlist.name}
                  </div>
                  <div className="musick-tabular" style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                    {playlist.trackCount || 0} lagu
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <CreatePlaylistModal
        isOpen={isCreatePlaylistOpen}
        onClose={() => setIsCreatePlaylistOpen(false)}
        onCreated={handlePlaylistCreated}
      />
    </div>
  );
};
