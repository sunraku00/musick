import React from 'react';
import { usePlayer } from '../contexts/PlayerContext';

export const DuplicateQueueModal: React.FC = () => {
  const { pendingDuplicateQueue, confirmDuplicateQueue, cancelDuplicateQueue } = usePlayer();

  if (!pendingDuplicateQueue) return null;
  const { track } = pendingDuplicateQueue;

  return (
    <div
      id="modal-duplicate-queue-backdrop"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
        backdropFilter: 'blur(3px)',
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
          backgroundColor: '#1e1e1e',
          borderRadius: '10px',
          padding: '24px',
          border: '1px solid #333333',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.8)',
          textAlign: 'center',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: '36px', marginBottom: '12px' }}>⚠️</div>
        <h3 id="modal-dup-title" style={{ fontSize: '17px', fontWeight: 700, color: '#ffffff', margin: '0 0 10px 0' }}>
          Lagu Sudah Ada di Antrean
        </h3>
        <p style={{ fontSize: '13px', color: '#b3b3b3', margin: '0 0 24px 0', lineHeight: 1.5 }}>
          Lagu <strong style={{ color: '#ffffff' }}>"{track.title}"</strong> sudah ada di dalam antrean pemutar Anda. Tetap tambahkan?
        </p>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
          <button
            id="btn-cancel-duplicate-queue"
            onClick={cancelDuplicateQueue}
            style={{
              padding: '10px 20px',
              borderRadius: '500px',
              border: '1px solid #444444',
              backgroundColor: 'transparent',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'background-color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#2a2a2a')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            Batal
          </button>
          <button
            id="btn-confirm-duplicate-queue"
            onClick={confirmDuplicateQueue}
            style={{
              padding: '10px 20px',
              borderRadius: '500px',
              border: 'none',
              backgroundColor: '#1db954',
              color: '#000000',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'transform 0.1s, background-color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.04)')}
            onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
          >
            Tetap Tambahkan
          </button>
        </div>
      </div>
    </div>
  );
};
