import React, { useRef, useState } from 'react';
import type { Track } from '../../shared/types';
import { useLibrary } from '../contexts/LibraryContext';
import { usePlayer } from '../contexts/PlayerContext';
import { HeartIcon, MusicNoteIcon, PlayIcon, PlayNextIcon, PlusIcon, QueueIcon } from './Icons';

interface VirtualizedTrackListProps {
  tracks: readonly Track[];
  currentTrackId?: string | null;
  onTrackClick: (track: Track, index: number) => void;
  onAddToPlaylist?: (track: Track) => void;
  itemHeight?: number;
  viewportHeight?: number;
}

export const VirtualizedTrackList: React.FC<VirtualizedTrackListProps> = ({
  tracks,
  currentTrackId,
  onTrackClick,
  onAddToPlaylist,
  itemHeight = 56,
  viewportHeight = 400,
}) => {
  const { isLiked, toggleLike } = useLibrary();
  const { playNext, addToQueue } = usePlayer();
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const totalCount = tracks.length;
  const totalHeight = totalCount * itemHeight;

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  };

  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - 4);
  const endIndex = Math.min(totalCount - 1, Math.floor((scrollTop + viewportHeight) / itemHeight) + 4);

  const visibleTracks = [];
  for (let i = startIndex; i <= endIndex; i++) {
    visibleTracks.push({ track: tracks[i], index: i });
  }

  const formatDuration = (sec: number) => {
    if (!sec) return '--:--';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      id="virtual-track-list"
      ref={containerRef}
      onScroll={handleScroll}
      style={{
        height: `${viewportHeight}px`,
        overflowY: 'auto',
        position: 'relative',
      }}
    >
      <div style={{ height: `${totalHeight}px`, position: 'relative' }}>
        {visibleTracks.map(({ track, index }) => {
          if (!track) return null;
          const isCurrent = currentTrackId === track.id;
          const liked = isLiked(track.id);
          const topPos = index * itemHeight;

          return (
            <div
              key={track.id || index}
              data-track-row={track.id}
              className={`track-row album-track-row musick-track-row${isCurrent ? ' is-current' : ''}`}
              tabIndex={0}
              onClick={() => onTrackClick(track, index)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onTrackClick(track, index);
                }
              }}
              style={{
                position: 'absolute',
                top: `${topPos}px`,
                left: 0,
                right: 0,
                height: `${itemHeight}px`,
                minHeight: `${itemHeight}px`,
                padding: '0 12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: 0 }}>
                <span
                  className="musick-tabular"
                  style={{ fontSize: '13px', color: isCurrent ? 'var(--accent-text)' : 'var(--text-muted)', width: '24px', textAlign: 'center', flexShrink: 0 }}
                >
                  {isCurrent ? <PlayIcon size={14} /> : index + 1}
                </span>

                {track.coverUrl ? (
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    loading="lazy"
                    decoding="async"
                    width={40}
                    height={40}
                    style={{ width: '40px', height: '40px', borderRadius: '4px', objectFit: 'cover', flexShrink: 0 }}
                  />
                ) : (
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '4px',
                      backgroundColor: 'var(--bg-elevated)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-muted)',
                      flexShrink: 0,
                    }}
                  >
                    <MusicNoteIcon size={17} />
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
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
                    {track.artists.map((a) => a.name).join(', ')}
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
                    playNext(track);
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
                    addToQueue(track);
                  }}
                >
                  <QueueIcon size={15} />
                </button>

                {onAddToPlaylist && (
                  <button
                    type="button"
                    className="btn-add-to-playlist musick-icon-btn"
                    title="Tambah ke Playlist"
                    aria-label={`Tambah ${track.title} ke playlist`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToPlaylist(track);
                    }}
                  >
                    <PlusIcon size={15} />
                  </button>
                )}

                <button
                  type="button"
                  className="btn-track-like musick-icon-btn"
                  title={liked ? 'Hapus dari Lagu Disukai' : 'Suka lagu ini'}
                  aria-label={liked ? `Hapus ${track.title} dari Lagu Disukai` : `Suka ${track.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleLike(track);
                  }}
                  style={{ color: liked ? 'var(--liked)' : 'var(--text-secondary)' }}
                >
                  <HeartIcon size={15} filled={liked} />
                </button>

                <span className="musick-tabular" style={{ fontSize: '12px', color: 'var(--text-muted)', width: '40px', textAlign: 'right' }}>
                  {formatDuration(track.durationSec)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
