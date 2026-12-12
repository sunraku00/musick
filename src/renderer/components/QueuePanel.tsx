import React, { useEffect, useRef } from 'react';
import { usePlayer } from '../contexts/PlayerContext';
import { ChevronDownIcon, ChevronUpIcon, CloseIcon, MusicNoteIcon } from './Icons';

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
        maxWidth: '88vw',
        height: 'calc(100vh - 86px)',
        backgroundColor: 'var(--bg-surface)',
        borderLeft: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-panel)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 90,
      }}
    >
      {/* Header Panel */}
      <div
        style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <h2 id="queue-panel-title" style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
            Antrean
          </h2>
          <span
            id="queue-total-count"
            className="musick-tabular"
            style={{
              fontSize: '12px',
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--bg-elevated)',
              padding: '2px 8px',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            {queue.length}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {upcomingTracks.length > 0 && (
            <button
              id="btn-clear-queue"
              type="button"
              onClick={handleClearUpcoming}
              className="musick-btn-secondary"
              style={{ minHeight: '32px', padding: '0 10px', fontSize: '12px' }}
            >
              Bersihkan
            </button>
          )}
          <button
            id="btn-close-queue"
            type="button"
            onClick={onClose}
            aria-label="Tutup panel antrean"
            className="musick-icon-btn"
          >
            <CloseIcon size={16} />
          </button>
        </div>
      </div>

      {/* Body Antrean */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px' }}>
        {/* Lagu Sedang Diputar */}
        <div style={{ marginBottom: '22px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px' }}>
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
                backgroundColor: 'var(--bg-active-row)',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {nowPlaying.coverUrl ? (
                <img
                  src={nowPlaying.coverUrl}
                  alt={nowPlaying.title}
                  style={{ width: '42px', height: '42px', borderRadius: '4px', objectFit: 'cover', flexShrink: 0 }}
                />
              ) : (
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '4px',
                    backgroundColor: 'var(--bg-elevated)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-muted)',
                    flexShrink: 0,
                  }}
                >
                  <MusicNoteIcon size={18} />
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  id="queue-now-playing-title"
                  style={{
                    fontSize: '13px',
                    fontWeight: 600,
                    color: 'var(--accent-text)',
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
                    color: 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {nowPlaying.artists.map((a) => a.name).join(', ') || 'Artis Tidak Diketahui'}
                </div>
              </div>
              <span className="musick-tabular" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {formatDuration(nowPlaying.durationSec)}
              </span>
            </div>
          ) : (
            <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              Tidak ada lagu yang sedang diputar.
            </div>
          )}
        </div>

        {/* Daftar Lagu Berikutnya */}
        <div>
          <div
            id="queue-next-up"
            style={{
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text-muted)',
              marginBottom: '8px',
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span>Berikutnya</span>
            <span className="musick-tabular">{upcomingTracks.length} lagu</span>
          </div>

          {upcomingTracks.length === 0 ? (
            <div
              id="queue-empty-msg"
              style={{
                padding: '24px 8px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '13px',
                lineHeight: 1.5,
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
                  className="queue-track-row musick-track-row"
                  tabIndex={0}
                  onClick={() => playTrack(track, queue)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      playTrack(track, queue);
                    }
                  }}
                  style={{ minHeight: '48px', padding: '6px 8px', gap: '10px' }}
                >
                  <span
                    className="musick-tabular"
                    style={{ fontSize: '12px', color: 'var(--text-muted)', width: '20px', textAlign: 'center', flexShrink: 0 }}
                  >
                    {listPos + 1}
                  </span>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      className="queue-item-title"
                      style={{
                        fontSize: '13px',
                        fontWeight: 500,
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {track.title}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--text-secondary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {track.artists.map((a) => a.name).join(', ') || 'Artis'}
                    </div>
                  </div>

                  {/* Tombol Reorder & Hapus */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }}>
                    <button
                      id={`btn-queue-up-${idx}`}
                      type="button"
                      className="btn-queue-move-up musick-icon-btn"
                      title="Geser Naik"
                      aria-label={`Geser naik ${track.title}`}
                      disabled={idx <= currentIndex + 1}
                      onClick={(e) => handleMoveUp(idx, e)}
                      style={{ minWidth: '28px', minHeight: '28px', padding: '4px' }}
                    >
                      <ChevronUpIcon size={14} />
                    </button>

                    <button
                      id={`btn-queue-down-${idx}`}
                      type="button"
                      className="btn-queue-move-down musick-icon-btn"
                      title="Geser Turun"
                      aria-label={`Geser turun ${track.title}`}
                      disabled={idx >= queue.length - 1}
                      onClick={(e) => handleMoveDown(idx, e)}
                      style={{ minWidth: '28px', minHeight: '28px', padding: '4px' }}
                    >
                      <ChevronDownIcon size={14} />
                    </button>

                    <button
                      id={`btn-queue-remove-${idx}`}
                      type="button"
                      className="btn-queue-remove musick-icon-btn"
                      title="Hapus dari Antrean"
                      aria-label={`Hapus ${track.title} dari antrean`}
                      onClick={(e) => handleRemove(idx, e)}
                      style={{ minWidth: '28px', minHeight: '28px', padding: '4px', color: 'var(--danger)' }}
                    >
                      <CloseIcon size={14} />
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
