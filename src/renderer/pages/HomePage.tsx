import React, { useEffect, useState, useCallback } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { useLibrary } from '../contexts/LibraryContext';
import { usePlayer } from '../contexts/PlayerContext';
import { CreatePlaylistModal } from '../components/PlaylistModal';
import { ID_STRINGS } from '../../shared/i18n/id';
import type { Track, Playlist } from '../../shared/types';

export const HomePage: React.FC = () => {
  const { navigateTo, navigateToPlaylist } = useNavigation();
  const { playlists } = useLibrary();
  const { playTrack } = usePlayer();

  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false);

  const fetchHistory = useCallback(async () => {
    if (!window.musicApi) {
      setIsLoadingHistory(false);
      return;
    }
    try {
      const history = await window.musicApi.dbGetHistory(12);
      setRecentTracks(history || []);
    } catch (err) {
      console.warn('Gagal memuat riwayat putar di beranda:', err);
    } finally {
      setIsLoadingHistory(false);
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
    <div
      style={{
        padding: '36px 32px 64px',
        maxWidth: '1100px',
        margin: '0 auto',
      }}
    >
      <header style={{ marginBottom: '36px' }}>
        <h2 style={{ fontSize: '28px', fontWeight: 800, margin: '0 0 8px 0', color: '#ffffff' }}>
          {ID_STRINGS.home.welcome}
        </h2>
        <p style={{ margin: 0, color: '#b3b3b3', fontSize: '14px' }}>
          {ID_STRINGS.home.subtitle}
        </p>
      </header>

      {/* ===================================================================== */}
      {/* Bagian 1: Terakhir Diputar */}
      {/* ===================================================================== */}
      <section style={{ marginBottom: '48px' }} id="section-recent-tracks">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#ffffff' }}>
            Terakhir Diputar
          </h3>
        </div>

        {recentTracks.length === 0 ? (
          <div
            id="empty-recent-state"
            style={{
              backgroundColor: '#181818',
              borderRadius: '8px',
              padding: '40px 24px',
              textAlign: 'center',
              border: '1px solid #282828',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                backgroundColor: '#242424',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '28px',
              }}
            >
              🎵
            </div>

            <div>
              <h4 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 6px 0', color: '#ffffff' }}>
                {ID_STRINGS.home.emptyRecentTitle}
              </h4>
              <p style={{ margin: 0, color: '#888888', fontSize: '13px', maxWidth: '420px', lineHeight: '1.5' }}>
                {ID_STRINGS.home.emptyRecentDesc}
              </p>
            </div>

            <button
              id="btn-home-start-search"
              onClick={() => navigateTo('search')}
              style={{
                marginTop: '6px',
                padding: '10px 24px',
                backgroundColor: '#1db954',
                color: '#000000',
                fontWeight: 700,
                fontSize: '13px',
                borderRadius: '500px',
                border: 'none',
                cursor: 'pointer',
                transition: 'background-color 0.15s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#1ed760')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#1db954')}
            >
              {ID_STRINGS.home.startSearchBtn}
            </button>
          </div>
        ) : (
          <div
            id="grid-recent-tracks"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
              gap: '16px',
            }}
          >
            {recentTracks.map((track, idx) => {
              const artistNames = (track.artists || []).map((a) => a.name).join(', ') || 'Artis';
              return (
                <div
                  key={`${track.id}-${idx}`}
                  id={`recent-track-card-${idx}`}
                  onClick={() => playTrack(track, recentTracks)}
                  style={{
                    backgroundColor: '#181818',
                    borderRadius: '8px',
                    padding: '14px',
                    cursor: 'pointer',
                    transition: 'background-color 0.2s, transform 0.15s',
                    position: 'relative',
                    border: '1px solid #242424',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#282828';
                    e.currentTarget.style.transform = 'translateY(-2px)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = '#181818';
                    e.currentTarget.style.transform = 'translateY(0)';
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      paddingTop: '100%',
                      position: 'relative',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      backgroundColor: '#282828',
                    }}
                  >
                    {track.coverUrl ? (
                      <img
                        src={track.coverUrl}
                        alt=""
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '36px',
                          color: '#555555',
                        }}
                      >
                        🎵
                      </div>
                    )}
                    <button
                      className="card-play-btn"
                      aria-label="Putar lagu"
                      style={{
                        position: 'absolute',
                        right: '8px',
                        bottom: '8px',
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        backgroundColor: '#1db954',
                        color: '#000000',
                        border: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 4px 8px rgba(0,0,0,0.4)',
                        cursor: 'pointer',
                        fontSize: '18px',
                      }}
                    >
                      ▶
                    </button>
                  </div>

                  <div>
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 700,
                        color: '#ffffff',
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
                        color: '#b3b3b3',
                        marginTop: '4px',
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

      {/* ===================================================================== */}
      {/* Bagian 2: Playlist Saya */}
      {/* ===================================================================== */}
      <section style={{ marginBottom: '48px' }} id="section-home-playlists">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#ffffff' }}>
            Playlist Saya
          </h3>
          <button
            id="btn-home-create-playlist"
            onClick={() => setIsCreatePlaylistOpen(true)}
            style={{
              padding: '8px 16px',
              backgroundColor: '#282828',
              color: '#ffffff',
              border: '1px solid #3e3e3e',
              borderRadius: '500px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'background-color 0.15s, border-color 0.15s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#333333';
              e.currentTarget.style.borderColor = '#666666';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#282828';
              e.currentTarget.style.borderColor = '#3e3e3e';
            }}
          >
            <span>+</span> Playlist Baru
          </button>
        </div>

        {playlists.length === 0 ? (
          <div
            id="empty-playlist-state"
            style={{
              backgroundColor: '#181818',
              borderRadius: '8px',
              padding: '40px 24px',
              textAlign: 'center',
              border: '1px solid #282828',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
            }}
          >
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                backgroundColor: '#242424',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '28px',
              }}
            >
              📁
            </div>

            <div>
              <h4 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 6px 0', color: '#ffffff' }}>
                Belum Ada Playlist
              </h4>
              <p style={{ margin: 0, color: '#888888', fontSize: '13px', maxWidth: '420px', lineHeight: '1.5' }}>
                Buat playlist pertamamu untuk mengumpulkan dan mengatur lagu-lagu favorit.
              </p>
            </div>

            <button
              id="btn-empty-create-playlist"
              onClick={() => setIsCreatePlaylistOpen(true)}
              style={{
                marginTop: '6px',
                padding: '10px 24px',
                backgroundColor: '#1db954',
                color: '#000000',
                fontWeight: 700,
                fontSize: '13px',
                borderRadius: '500px',
                border: 'none',
                cursor: 'pointer',
                transition: 'background-color 0.15s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#1ed760')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#1db954')}
            >
              + Buat Playlist
            </button>
          </div>
        ) : (
          <div
            id="grid-home-playlists"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
              gap: '16px',
            }}
          >
            {playlists.map((playlist) => (
              <div
                key={playlist.id}
                id={`home-playlist-card-${playlist.id}`}
                onClick={() => navigateToPlaylist(playlist.id)}
                style={{
                  backgroundColor: '#181818',
                  borderRadius: '8px',
                  padding: '14px',
                  cursor: 'pointer',
                  transition: 'background-color 0.2s, transform 0.15s',
                  border: '1px solid #242424',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#282828';
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#181818';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div
                  style={{
                    width: '100%',
                    paddingTop: '100%',
                    position: 'relative',
                    borderRadius: '6px',
                    overflow: 'hidden',
                    backgroundColor: '#242424',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '42px',
                      color: '#444444',
                    }}
                  >
                    🎶
                  </div>
                </div>

                <div>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 700,
                      color: '#ffffff',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={playlist.name}
                  >
                    {playlist.name}
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      color: '#888888',
                      marginTop: '4px',
                    }}
                  >
                    {playlist.trackCount || 0} lagu
                  </div>
                </div>
              </div>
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
