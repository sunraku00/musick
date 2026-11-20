import React, { useEffect, useRef } from 'react';
import { usePlayer } from '../contexts/PlayerContext';
import type { Track } from '../../shared/types';

function formatDuration(sec?: number): string {
  if (!sec || isNaN(sec)) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const QueuePanel: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { state, playTrack, removeFromQueue, reorderQueue, setQueue } = usePlayer();
  const { queue, currentIndex, currentTrack } = state;
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Aksesibilitas keyboard untuk panel antrean
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const nowPlaying = currentTrack;
  const upcomingTracks = queue.map((track, idx) => ({ track, idx })).filter(({ idx }) => idx > currentIndex);

  const handleMoveUp = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (index > 0) {
      reorderQueue(index, index - 1);
    }
  };

  const handleMoveDown = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (index < queue.length - 1) {
      reorderQueue(index, index + 1);
    }
  };

  const handleRemove = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    removeFromQueue(index);
  };

  const handleClearUpcoming = () => {
    if (currentIndex >= 0 && currentIndex < queue.length) {
      setQueue([queue[currentIndex]], 0);
    } else {
      setQueue([], 0);
    }
  };

  return (
    <aside
      id="queue-panel"
      ref={panelRef}
      role="complementary"
      aria-label="Panel Antrean Pemutar"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        width: '360px',
        maxWidth: '85vw',
        height: 'calc(100vh - 84px)',
        backgroundColor: '#181818',
        borderLeft: '1px solid #282828',
        boxShadow: '-4px 0 24px rgba(0, 0, 0, 0.6)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 90,
        animation: 'slideInRight 0.2s ease-out',
      }}
    >
      {/* Header Panel */}
      <div
        style={{
          padding: '16px 20px',
          borderBottom: '1px solid #282828',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <h2 id="queue-panel-title" style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#ffffff' }}>
            Antrean
          </h2>
          <span
            id="queue-total-count"
            style={{
              fontSize: '12px',
              color: '#a0a0a0',
              backgroundColor: '#262626',
              padding: '2px 8px',
              borderRadius: '12px',
            }}
          >
            {queue.length}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {upcomingTracks.length > 0 && (
            <button
              id="btn-clear-queue"
              onClick={handleClearUpcoming}
              style={{
                background: 'none',
                border: 'none',
                color: '#888888',
                fontSize: '12px',
                cursor: 'pointer',
                padding: '4px 8px',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#ffffff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#888888')}
            >
              Bersihkan
            </button>
          )}
          <button
            id="btn-close-queue"
            onClick={onClose}
            aria-label="Tutup panel antrean"
            style={{
              background: 'none',
              border: 'none',
              color: '#b3b3b3',
              fontSize: '18px',
              cursor: 'pointer',
              padding: '4px 8px',
              borderRadius: '4px',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = '#ffffff')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '#b3b3b3')}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Body Antrean */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
        {/* Lagu Sedang Diputar */}
        <div style={{ marginBottom: '24px' }}>
          <div
            style={{
              fontSize: '12px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#888888',
              marginBottom: '10px',
            }}
          >
            Sedang Diputar
          </div>

          {nowPlaying ? (
            <div
              id="queue-now-playing"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '10px 12px',
                backgroundColor: '#242424',
                borderRadius: '6px',
                border: '1px solid #333333',
              }}
            >
              {nowPlaying.coverUrl ? (
                <img
                  src={nowPlaying.coverUrl}
                  alt={nowPlaying.title}
                  style={{ width: '42px', height: '42px', borderRadius: '4px', objectFit: 'cover' }}
                />
              ) : (
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '4px',
                    backgroundColor: '#333333',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '18px',
                  }}
                >
                  🎵
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  id="queue-now-playing-title"
                  style={{
                    fontSize: '13px',
                    fontWeight: 600,
                    color: '#1db954',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {nowPlaying.title}
                </div>
                <div
                  style={{
                    fontSize: '12px',
                    color: '#a0a0a0',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {nowPlaying.artists.map((a) => a.name).join(', ') || 'Artis Tidak Diketahui'}
                </div>
              </div>
              <span style={{ fontSize: '11px', color: '#777777' }}>
                {formatDuration(nowPlaying.durationSec)}
              </span>
            </div>
          ) : (
            <div style={{ fontSize: '13px', color: '#666666', fontStyle: 'italic' }}>
              Tidak ada lagu yang sedang diputar
            </div>
          )}
        </div>

        {/* Daftar Lagu Berikutnya */}
        <div>
          <div
            id="queue-next-up"
            style={{
              fontSize: '12px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#888888',
              marginBottom: '10px',
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span>Berikutnya</span>
            <span>{upcomingTracks.length} lagu</span>
          </div>

          {upcomingTracks.length === 0 ? (
            <div
              id="queue-empty-msg"
              style={{
                padding: '24px 0',
                textAlign: 'center',
                color: '#666666',
                fontSize: '13px',
              }}
            >
              Antrean kosong. Tambahkan lagu dari pencarian, album, atau playlist.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {upcomingTracks.map(({ track, idx }, listPos) => (
                <div
                  key={`${track.id}-${idx}`}
                  id={`queue-item-${idx}`}
                  className="queue-track-row"
                  tabIndex={0}
                  onClick={() => playTrack(track, queue)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 10px',
                    borderRadius: '6px',
                    backgroundColor: 'transparent',
                    cursor: 'pointer',
                    transition: 'background-color 0.15s',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#222222')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <span style={{ fontSize: '12px', color: '#666666', width: '18px', textAlign: 'center' }}>
                    {listPos + 1}
                  </span>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      className="queue-item-title"
                      style={{
                        fontSize: '13px',
                        fontWeight: 500,
                        color: '#ffffff',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {track.title}
                    </div>
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#888888',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {track.artists.map((a) => a.name).join(', ') || 'Artis'}
                    </div>
                  </div>

                  {/* Tombol Reorder & Hapus */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                    <button
                      id={`btn-queue-up-${idx}`}
                      className="btn-queue-move-up"
                      title="Geser Naik"
                      disabled={idx <= currentIndex + 1}
                      onClick={(e) => handleMoveUp(idx, e)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: idx <= currentIndex + 1 ? '#444444' : '#aaaaaa',
                        cursor: idx <= currentIndex + 1 ? 'default' : 'pointer',
                        padding: '4px 6px',
                        fontSize: '12px',
                        borderRadius: '4px',
                      }}
                      onMouseEnter={(e) => {
                        if (idx > currentIndex + 1) e.currentTarget.style.color = '#ffffff';
                      }}
                      onMouseLeave={(e) => {
                        if (idx > currentIndex + 1) e.currentTarget.style.color = '#aaaaaa';
                      }}
                    >
                      ▲
                    </button>

                    <button
                      id={`btn-queue-down-${idx}`}
                      className="btn-queue-move-down"
                      title="Geser Turun"
                      disabled={idx >= queue.length - 1}
                      onClick={(e) => handleMoveDown(idx, e)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: idx >= queue.length - 1 ? '#444444' : '#aaaaaa',
                        cursor: idx >= queue.length - 1 ? 'default' : 'pointer',
                        padding: '4px 6px',
                        fontSize: '12px',
                        borderRadius: '4px',
                      }}
                      onMouseEnter={(e) => {
                        if (idx < queue.length - 1) e.currentTarget.style.color = '#ffffff';
                      }}
                      onMouseLeave={(e) => {
                        if (idx < queue.length - 1) e.currentTarget.style.color = '#aaaaaa';
                      }}
                    >
                      ▼
                    </button>

                    <button
                      id={`btn-queue-remove-${idx}`}
                      className="btn-queue-remove"
                      title="Hapus dari Antrean"
                      onClick={(e) => handleRemove(idx, e)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#888888',
                        cursor: 'pointer',
                        padding: '4px 6px',
                        fontSize: '13px',
                        borderRadius: '4px',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = '#ff5555')}
                      onMouseLeave={(e) => (e.currentTarget.style.color = '#888888')}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
