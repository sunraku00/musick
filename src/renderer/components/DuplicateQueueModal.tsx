import React, { useEffect } from 'react';
import { usePlayer } from '../contexts/PlayerContext';

export const DuplicateQueueModal: React.FC = () => {
  const { pendingDuplicateQueue, confirmDuplicateQueue, cancelDuplicateQueue } = usePlayer();

  useEffect(() => {
    if (!pendingDuplicateQueue) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelDuplicateQueue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDuplicateQueue, cancelDuplicateQueue]);

  if (!pendingDuplicateQueue) return null;
  const { track } = pendingDuplicateQueue;

  return (
    <div
      id="modal-duplicate-queue-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
      }}
      onClick={cancelDuplicateQueue}
    >
      <div
        id="modal-duplicate-queue"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-dup-title"
        style={{
          width: '420px',
          maxWidth: '90vw',
          backgroundColor: 'var(--bg-surface)',
          borderRadius: 'var(--radius-lg)',
          padding: '24px',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="modal-dup-title" style={{ fontSize: '17px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 10px 0' }}>
          Lagu Sudah Ada di Antrean
        </h3>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '0 0 24px 0', lineHeight: 1.55 }}>
          Lagu <strong style={{ color: 'var(--text-primary)' }}>"{track.title}"</strong> sudah ada di dalam antrean pemutar Anda. Tetap tambahkan?
        </p>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button
            id="btn-cancel-duplicate-queue"
            type="button"
            onClick={cancelDuplicateQueue}
            className="musick-btn-secondary"
          >
            Batal
          </button>
          <button
            id="btn-confirm-duplicate-queue"
            type="button"
            onClick={confirmDuplicateQueue}
            className="musick-btn-primary"
            style={{ minHeight: '40px' }}
          >
            Tetap Tambahkan
          </button>
        </div>
      </div>
    </div>
  );
};
