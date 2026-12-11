import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { usePlayer } from '../contexts/PlayerContext';
import { useLibrary } from '../contexts/LibraryContext';
import { BoundedSearchCache, SearchCoordinator } from '../utils/searchManager';
import { ID_STRINGS } from '../../shared/i18n/id';
import { AddToPlaylistModal } from '../components/PlaylistModal';
import {
  AlbumIcon,
  AlertIcon,
  ArtistIcon,
  HeartIcon,
  MusicNoteIcon,
  PlayIcon,
  PlayNextIcon,
  PlusIcon,
  QueueIcon,
  SearchIcon,
} from '../components/Icons';
import { MusicSourceError } from '../../shared/errors';
import type { SearchResult, Track } from '../../shared/types';

const coordinator = new SearchCoordinator(new BoundedSearchCache(50));

interface TrackRowItemProps {
  track: Track;
  idx: number;
  isCurrent: boolean;
  isLoading: boolean;
  isLiked: boolean;
  onPlay: () => void;
  onAddToPlaylist: () => void;
  onToggleLike: () => void;
  onPlayNext?: () => void;
  onAddToQueue?: () => void;
}

const TrackRowItem = React.memo<TrackRowItemProps>(
  ({
    track,
    idx,
    isCurrent,
    isLoading,
    isLiked,
    onPlay,
    onAddToPlaylist,
    onToggleLike,
    onPlayNext,
    onAddToQueue,
  }) => {
    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onPlay();
      }
    };

    return (
      <div
        className="track-row-item"
        data-track-row="true"
        role="button"
        tabIndex={0}
        onClick={onPlay}
        onKeyDown={handleKeyDown}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          borderRadius: 'var(--radius-sm)',
          backgroundColor: isCurrent ? 'var(--bg-active-row)' : 'transparent',
          border: isCurrent ? '1px solid var(--border-subtle)' : '1px solid transparent',
          cursor: 'pointer',
          transition: 'background-color 0.12s',
        }}
        onMouseEnter={(e) => {
          if (!isCurrent) e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
        }}
        onMouseLeave={(e) => {
          if (!isCurrent) e.currentTarget.style.backgroundColor = 'transparent';
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            flex: 1,
            minWidth: 0,
            marginRight: '16px',
          }}
        >
          <span
            className="musick-tabular"
            style={{
              fontSize: '13px',
              color: isCurrent ? 'var(--accent-text)' : 'var(--text-muted)',
              width: '22px',
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: isCurrent ? 700 : 500,
            }}
          >
            {isLoading ? '...' : isCurrent ? <PlayIcon size={13} /> : idx + 1}
          </span>

          {track.coverUrl ? (
            <img
              src={track.coverUrl}
              alt={track.title}
              loading="lazy"
              decoding="async"
              width={40}
              height={40}
              style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-sm)',
                objectFit: 'cover',
                flexShrink: 0,
                backgroundColor: 'var(--bg-elevated)',
              }}
            />
          ) : (
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                flexShrink: 0,
              }}
            >
              <MusicNoteIcon size={16} />
            </div>
          )}

          <div style={{ overflow: 'hidden', minWidth: 0 }}>
            <div
              style={{
                fontSize: '14px',
                fontWeight: isCurrent ? 600 : 500,
                color: isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{track.title}</span>
              {isLoading && (
                <span
                  style={{
                    fontSize: '11px',
                    color: 'var(--accent-text)',
                    fontWeight: 600,
                    flexShrink: 0,
                  }}
                >
                  Memuat...
                </span>
              )}
            </div>
            <div
              style={{
                fontSize: '12px',
                color: 'var(--text-secondary)',
                marginTop: '2px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {track.artists.map((a) => a.name).join(', ')}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          <button
            type="button"
            className="btn-track-like"
            title={isLiked ? 'Hapus dari Lagu Disukai' : 'Suka lagu ini'}
            aria-label={isLiked ? `Hapus ${track.title} dari Lagu Disukai` : `Suka ${track.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleLike();
            }}
            style={{
              background: 'none',
              border: 'none',
              color: isLiked ? 'var(--liked)' : 'var(--text-muted)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: 'var(--radius-sm)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'color 0.15s',
            }}
          >
            <HeartIcon size={15} filled={isLiked} />
          </button>

          {onPlayNext && (
            <button
              type="button"
              className="btn-play-next"
              title="Putar Berikutnya"
              aria-label={`Putar ${track.title} berikutnya`}
              onClick={(e) => {
                e.stopPropagation();
                onPlayNext();
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '6px',
                borderRadius: 'var(--radius-sm)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'color 0.15s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primary)')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
            >
              <PlayNextIcon size={15} />
            </button>
          )}

          {onAddToQueue && (
            <button
              type="button"
              className="btn-add-to-queue"
              title="Tambah ke Antrean"
              aria-label={`Tambah ${track.title} ke antrean`}
              onClick={(e) => {
                e.stopPropagation();
                onAddToQueue();
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '6px',
                borderRadius: 'var(--radius-sm)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'color 0.15s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primary)')}
              onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
            >
              <QueueIcon size={15} />
            </button>
          )}

          <button
            type="button"
            className="btn-add-to-playlist"
            title="Tambah ke Playlist"
            aria-label={`Tambah ${track.title} ke playlist`}
            onClick={(e) => {
              e.stopPropagation();
              onAddToPlaylist();
            }}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: 'var(--radius-sm)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primary)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
          >
            <PlusIcon size={15} />
          </button>

          <span
            className="musick-tabular"
            style={{
              fontSize: '12px',
              color: 'var(--text-secondary)',
              minWidth: '38px',
              textAlign: 'right',
            }}
          >
            {track.durationSec
              ? `${Math.floor(track.durationSec / 60)}:${(track.durationSec % 60).toString().padStart(2, '0')}`
              : '--:--'}
          </span>
        </div>
      </div>
    );
  }
);

type TabType = 'all' | 'tracks' | 'artists' | 'albums';

export const SearchPage: React.FC = () => {
  const { searchQuery, setSearchQuery, navigateToArtist, navigateToAlbum } = useNavigation();
  const { setQueue, state: playerState, showToast, playNext, addToQueue } = usePlayer();
  const { isLiked, toggleLike } = useLibrary();

  const [inputVal, setInputVal] = useState<string>(searchQuery);

  useEffect(() => {
    setInputVal((prev) => (prev !== searchQuery ? searchQuery : prev));
  }, [searchQuery]);
  const [results, setResults] = useState<SearchResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>('all');
  const [modalTrack, setModalTrack] = useState<Track | null>(null);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const executeSearch = useCallback(async (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      setIsLoading(false);
      setErrorMessage(null);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const api = window.musicApi;
      if (!api) throw new Error('API window.musicApi tidak ditemukan');

      const { result, isLatest } = await coordinator.search(trimmed, (q) => api.search(q));

      if (isLatest) {
        if (result) {
          setResults(result);
        }
        setIsLoading(false);
      }
    } catch (err: any) {
      setIsLoading(false);
      const isSuperseded =
        err?.code === 'SUPERSEDED' ||
        err?.name === 'SUPERSEDED' ||
        String(err?.message || '').toLowerCase().includes('superseded') ||
        String(err?.message || '').toLowerCase().includes('dibatalkan') ||
        String(err?.message || '').toLowerCase().includes('digantikan');

      if (isSuperseded) {
        return;
      }

      let userMsg = ID_STRINGS.errors.generic;

      if (err instanceof MusicSourceError) {
        userMsg = err.getUserMessage();
      } else if (err?.code) {
        const mapped = MusicSourceError.fromJSON(err);
        userMsg = mapped.getUserMessage();
      } else if (err?.message) {
        userMsg = err.message;
      }
      setErrorMessage(userMsg);
    }
  }, []);

  // Debounce 400 ms sesuai PRD F1
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (!inputVal.trim()) {
      setResults(null);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    debounceTimerRef.current = setTimeout(() => {
      setSearchQuery(inputVal);
      executeSearch(inputVal);
    }, 400);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [inputVal, executeSearch, setSearchQuery]);

  const handleRetry = () => {
    if (inputVal.trim()) {
      executeSearch(inputVal);
    }
  };

  const handleTabChange = async (tab: TabType) => {
    setActiveTab(tab);
    if (tab === 'all' || !results || !inputVal.trim()) return;

    const filterMap: Record<string, string> = {
      tracks: 'songs',
      artists: 'artists',
      albums: 'albums',
    };
    const targetFilter = filterMap[tab];
    if (targetFilter && window.musicApi) {
      try {
        const fullResults = await window.musicApi.search(inputVal.trim(), targetFilter);
        setResults((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            tracks: tab === 'tracks' ? fullResults.tracks : prev.tracks,
            artists: tab === 'artists' ? fullResults.artists : prev.artists,
            albums: tab === 'albums' ? fullResults.albums : prev.albums,
          };
        });
      } catch {
        // Biarkan hasil campuran sebelumnya jika filter tambahan gagal
      }
    }
  };

  const handleTrackClick = (track: Track, index: number) => {
    if (results && results.tracks.length > 0) {
      setQueue(results.tracks, index, { deduplicate: true });
    } else {
      setQueue([track], 0, { deduplicate: true });
    }
  };

  const tabButtonStyle = (isActive: boolean): React.CSSProperties => ({
    padding: '7px 15px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-elevated)',
    color: isActive ? 'var(--accent-ink)' : 'var(--text-primary)',
    border: isActive ? '1px solid var(--accent)' : '1px solid var(--border-subtle)',
    fontSize: '13px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background-color 0.15s, border-color 0.15s',
  });

  return (
    <div style={{ padding: '28px 32px', maxWidth: '1040px', margin: '0 auto' }}>
      {/* Kolom Pencarian */}
      <div style={{ position: 'relative', maxWidth: '500px', marginBottom: '24px' }}>
        <input
          id="input-search"
          type="text"
          value={inputVal}
          onChange={(e) => setInputVal(e.target.value)}
          placeholder={ID_STRINGS.search.placeholder}
          aria-label="Cari lagu, artis, atau album"
          style={{
            width: '100%',
            padding: '12px 18px 12px 44px',
            borderRadius: 'var(--radius-pill)',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
            fontSize: '14px',
            transition: 'border-color 0.15s, background-color 0.15s',
          }}
        />
        <span
          style={{
            position: 'absolute',
            left: '16px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)',
            pointerEvents: 'none',
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          <SearchIcon size={17} />
        </span>
      </div>

      {/* Pesan Kesalahan dengan Tombol Coba Lagi (PRD F1) */}
      {errorMessage && (
        <div
          role="alert"
          style={{
            backgroundColor: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)',
            color: 'var(--danger)',
            padding: '14px 18px',
            borderRadius: 'var(--radius-md)',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <AlertIcon size={17} />
            <span style={{ fontSize: '13px', lineHeight: 1.4 }}>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              border: '1px solid var(--danger-border)',
              padding: '6px 14px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '12px',
              cursor: 'pointer',
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {ID_STRINGS.search.retryBtn}
          </button>
        </div>
      )}

      {/* Status Memuat (statis, tanpa pulse tanpa henti sesuai R-19 & R-27) */}
      {isLoading && (
        <div role="status" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: 500 }}>
            {ID_STRINGS.search.loading}
          </div>
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              aria-hidden="true"
              style={{
                height: '56px',
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                opacity: 1 - i * 0.12,
              }}
            />
          ))}
        </div>
      )}

      {/* State Awal: Belum Mencari */}
      {!isLoading && !results && !errorMessage && (
        <div
          style={{
            textAlign: 'center',
            padding: '64px 20px',
            color: 'var(--text-muted)',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              margin: '0 auto 14px',
              borderRadius: 'var(--radius-pill)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--accent-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SearchIcon size={24} />
          </div>
          <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
            {ID_STRINGS.search.emptyQueryTitle}
          </h3>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>
            {ID_STRINGS.search.emptyQueryDesc}
          </p>
        </div>
      )}

      {/* State Kosong: Tidak Ada Hasil */}
      {!isLoading &&
        results &&
        results.tracks.length === 0 &&
        results.artists.length === 0 &&
        results.albums.length === 0 &&
        !errorMessage && (
          <div
            id="search-no-results"
            data-query={results.query}
            style={{
              textAlign: 'center',
              padding: '64px 20px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
            }}
          >
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
              {ID_STRINGS.search.noResultsTitle}
            </h3>
            <p
              style={{
                margin: 0,
                fontSize: '13px',
                color: 'var(--text-secondary)',
                maxWidth: '400px',
                marginInline: 'auto',
              }}
            >
              {ID_STRINGS.search.noResultsDesc(inputVal)}
            </p>
          </div>
        )}

      {/* Tab Navigasi Kategori (Semua, Lagu, Artis, Album) */}
      {!isLoading &&
        results &&
        (results.tracks.length > 0 || results.artists.length > 0 || results.albums.length > 0) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '24px' }}>
            <button
              type="button"
              id="tab-all"
              aria-pressed={activeTab === 'all'}
              onClick={() => handleTabChange('all')}
              style={tabButtonStyle(activeTab === 'all')}
            >
              {ID_STRINGS.search.tabAll}
            </button>
            <button
              type="button"
              id="tab-tracks"
              aria-pressed={activeTab === 'tracks'}
              onClick={() => handleTabChange('tracks')}
              style={tabButtonStyle(activeTab === 'tracks')}
            >
              {ID_STRINGS.search.tabTracks} ({results.tracks.length})
            </button>
            <button
              type="button"
              id="tab-artists"
              aria-pressed={activeTab === 'artists'}
              onClick={() => handleTabChange('artists')}
              style={tabButtonStyle(activeTab === 'artists')}
            >
              {ID_STRINGS.search.tabArtists} ({results.artists.length})
            </button>
            <button
              type="button"
              id="tab-albums"
              aria-pressed={activeTab === 'albums'}
              onClick={() => handleTabChange('albums')}
              style={tabButtonStyle(activeTab === 'albums')}
            >
              {ID_STRINGS.search.tabAlbums} ({results.albums.length})
            </button>
          </div>
        )}

      {/* Bagian Hasil Terkelompok (PRD F1) */}
      {!isLoading && results && (
        <div
          id="search-results-container"
          data-query={results.query}
          style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}
        >
          {/* Kelompok Lagu */}
          {(activeTab === 'all' || activeTab === 'tracks') && results.tracks.length > 0 && (
            <section id="section-tracks">
              <h3
                style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  margin: '0 0 14px 0',
                  letterSpacing: '-0.01em',
                }}
              >
                {ID_STRINGS.search.tabTracks} ({results.tracks.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {(activeTab === 'all' ? results.tracks.slice(0, 8) : results.tracks).map((track, idx) => (
                  <TrackRowItem
                    key={track.id}
                    track={track}
                    idx={idx}
                    isCurrent={playerState.currentTrack?.id === track.id}
                    isLoading={playerState.status === 'loading' && playerState.currentTrack?.id === track.id}
                    isLiked={isLiked(track.id)}
                    onPlay={() => handleTrackClick(track, idx)}
                    onAddToPlaylist={() => setModalTrack(track)}
                    onToggleLike={() => toggleLike(track)}
                    onPlayNext={() => playNext(track)}
                    onAddToQueue={() => addToQueue(track)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Kelompok Artis */}
          {(activeTab === 'all' || activeTab === 'artists') && results.artists.length > 0 && (
            <section id="section-artists">
              <h3
                style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  margin: '0 0 14px 0',
                  letterSpacing: '-0.01em',
                }}
              >
                {ID_STRINGS.search.tabArtists} ({results.artists.length})
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                  gap: '16px',
                }}
              >
                {(activeTab === 'all' ? results.artists.slice(0, 6) : results.artists).map((artist) => (
                  <div
                    key={artist.id}
                    className="search-artist-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => navigateToArtist(artist.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigateToArtist(artist.id);
                      }
                    }}
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      padding: '16px',
                      borderRadius: 'var(--radius-md)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                      cursor: 'pointer',
                      border: '1px solid var(--border-subtle)',
                      transition: 'background-color 0.15s, border-color 0.15s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
                      e.currentTarget.style.borderColor = 'var(--border-strong)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--bg-surface)';
                      e.currentTarget.style.borderColor = 'var(--border-subtle)';
                    }}
                  >
                    {artist.imageUrl ? (
                      <img
                        src={artist.imageUrl}
                        alt={artist.name}
                        loading="lazy"
                        decoding="async"
                        width={96}
                        height={96}
                        style={{
                          width: '96px',
                          height: '96px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          marginBottom: '12px',
                          backgroundColor: 'var(--bg-elevated)',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '96px',
                          height: '96px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginBottom: '12px',
                        }}
                      >
                        <ArtistIcon size={30} />
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        width: '100%',
                      }}
                    >
                      {artist.name}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                      {ID_STRINGS.search.tabArtists}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Kelompok Album */}
          {(activeTab === 'all' || activeTab === 'albums') && results.albums.length > 0 && (
            <section id="section-albums">
              <h3
                style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  margin: '0 0 14px 0',
                  letterSpacing: '-0.01em',
                }}
              >
                {ID_STRINGS.search.tabAlbums} ({results.albums.length})
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                  gap: '16px',
                }}
              >
                {(activeTab === 'all' ? results.albums.slice(0, 6) : results.albums).map((album) => (
                  <div
                    key={album.id}
                    className="search-album-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => navigateToAlbum(album.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigateToAlbum(album.id);
                      }
                    }}
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      padding: '16px',
                      borderRadius: 'var(--radius-md)',
                      display: 'flex',
                      flexDirection: 'column',
                      cursor: 'pointer',
                      border: '1px solid var(--border-subtle)',
                      transition: 'background-color 0.15s, border-color 0.15s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
                      e.currentTarget.style.borderColor = 'var(--border-strong)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--bg-surface)';
                      e.currentTarget.style.borderColor = 'var(--border-subtle)';
                    }}
                  >
                    {album.coverUrl ? (
                      <img
                        src={album.coverUrl}
                        alt={album.title}
                        loading="lazy"
                        decoding="async"
                        width={140}
                        height={140}
                        style={{
                          width: '100%',
                          aspectRatio: '1/1',
                          borderRadius: 'var(--radius-sm)',
                          objectFit: 'cover',
                          marginBottom: '12px',
                          backgroundColor: 'var(--bg-elevated)',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          aspectRatio: '1/1',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginBottom: '12px',
                        }}
                      >
                        <AlbumIcon size={32} />
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {album.title}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--text-secondary)',
                        marginTop: '4px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {album.year ? `${album.year} · ` : ''}
                      {album.artists?.map((a) => a.name).join(', ') || 'Album'}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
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
