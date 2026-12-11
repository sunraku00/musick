import React, { useEffect, useRef, useState } from 'react';
import { MoreVerticalIcon, PlayNextIcon, PlusIcon, QueueIcon } from './Icons';

interface TrackActionMenuProps {
  trackTitle: string;
  onPlayNext?: () => void;
  onAddToQueue?: () => void;
  onAddToPlaylist?: () => void;
  extraItems?: Array<{
    label: string;
    danger?: boolean;
    onClick: () => void;
  }>;
}

export const TrackActionMenu: React.FC<TrackActionMenuProps> = ({
  trackTitle,
  onPlayNext,
  onAddToQueue,
  onAddToPlaylist,
  extraItems,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleAction = (fn?: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(false);
    fn?.();
  };

  return (
    <div
      ref={wrapRef}
      style={{ position: 'relative', display: 'inline-flex' }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="musick-icon-btn btn-track-more"
        aria-label={`Opsi lainnya untuk ${trackTitle}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Opsi lainnya"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        style={{ minWidth: '32px', minHeight: '32px', padding: '4px' }}
      >
        <MoreVerticalIcon size={16} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={`Aksi untuk ${trackTitle}`}
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 4px)',
            minWidth: '188px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-modal)',
            padding: '4px',
            zIndex: 80,
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          {onPlayNext && (
            <button
              type="button"
              role="menuitem"
              className="btn-play-next track-menu-item"
              onClick={handleAction(onPlayNext)}
            >
              <PlayNextIcon size={14} />
              <span>Putar Berikutnya</span>
            </button>
          )}
          {onAddToQueue && (
            <button
              type="button"
              role="menuitem"
              className="btn-add-to-queue track-menu-item"
              onClick={handleAction(onAddToQueue)}
            >
              <QueueIcon size={14} />
              <span>Tambah ke Antrean</span>
            </button>
          )}
          {onAddToPlaylist && (
            <button
              type="button"
              role="menuitem"
              className="btn-add-to-playlist track-menu-item"
              onClick={handleAction(onAddToPlaylist)}
            >
              <PlusIcon size={14} />
              <span>Tambah ke Playlist</span>
            </button>
          )}
          {extraItems?.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`track-menu-item${item.danger ? ' is-danger' : ''}`}
              onClick={handleAction(item.onClick)}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
