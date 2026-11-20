import React, { useEffect, useRef } from 'react';

export interface RestoreSummary {
  playlistCount: number;
  likedTrackCount: number;
  totalTrackCount: number;
  hasHistory: boolean;
  unavailableTrackCount: number;
}

interface RestorePreviewModalProps {
  isOpen: boolean;
  summary: RestoreSummary | null;
  mode: 'merge' | 'replace';
  onModeChange: (mode: 'merge' | 'replace') => void;
  onConfirm: () => void;
  onCancel: () => void;
  isSubmitting?: boolean;
}

export const RestorePreviewModal: React.FC<RestorePreviewModalProps> = ({
  isOpen,
  summary,
  mode,
  onModeChange,
  onConfirm,
  onCancel,
  isSubmitting = false,
}) => {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const timer = setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      } else if (e.key === 'Tab') {
        // Jebakan fokus aksesibilitas
        if (!modalRef.current) return;
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onCancel]);

  if (!isOpen || !summary) return null;

  return (
    <div
      id="modal-restore-preview"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-preview-title"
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
        zIndex: 3000,
      }}
      onClick={onCancel}
    >
      <div
        ref={modalRef}
        style={{
          backgroundColor: '#242424',
          borderRadius: '10px',
          padding: '28px',
          width: '460px',
          maxWidth: '90vw',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.8)',
          border: '1px solid #383838',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          id="restore-preview-title"
          style={{ margin: '0 0 16px 0', fontSize: '18px', fontWeight: 700, color: '#ffffff' }}
        >
          Pratinjau Pemulihan Perpustakaan
        </h3>

        {/* Ringkasan Konten Cadangan */}
        <div
          id="restore-summary-box"
          style={{
            backgroundColor: '#1a1a1a',
            borderRadius: '6px',
            padding: '16px',
            marginBottom: '20px',
            border: '1px solid #2e2e2e',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dddddd' }}>
            <span>Jumlah Playlist:</span>
            <span style={{ fontWeight: 600, color: '#ffffff' }}>{summary.playlistCount}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dddddd' }}>
            <span>Total Lagu dalam Playlist:</span>
            <span style={{ fontWeight: 600, color: '#ffffff' }}>{summary.totalTrackCount}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dddddd' }}>
            <span>Lagu Disukai:</span>
            <span style={{ fontWeight: 600, color: '#ffffff' }}>{summary.likedTrackCount}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dddddd' }}>
            <span>Data Riwayat:</span>
            <span style={{ fontWeight: 600, color: summary.hasHistory ? '#1db954' : '#888888' }}>
              {summary.hasHistory ? 'Tersedia' : 'Tidak Ada'}
            </span>
          </div>

          {summary.unavailableTrackCount > 0 && (
            <div
              style={{
                marginTop: '6px',
                padding: '8px 10px',
                backgroundColor: '#3d2812',
                borderRadius: '4px',
                color: '#ffc107',
                fontSize: '12px',
                lineHeight: '1.4',
              }}
            >
              ⚠️ {summary.unavailableTrackCount} lagu berasal dari sumber yang tidak lagi dikenal dan akan ditandai sebagai &quot;tidak tersedia&quot;.
            </div>
          )}
        </div>

        {/* Pilihan Mode Pemulihan */}
        <div style={{ marginBottom: '24px' }}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#ffffff', marginBottom: '10px' }}>
            Pilih Mode Pemulihan:
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: '6px',
                backgroundColor: mode === 'merge' ? '#2a2a2a' : 'transparent',
                border: mode === 'merge' ? '1px solid #1db954' : '1px solid #333333',
                cursor: 'pointer',
              }}
            >
              <input
                id="radio-mode-merge"
                type="radio"
                name="restoreMode"
                value="merge"
                checked={mode === 'merge'}
                onChange={() => onModeChange('merge')}
                style={{ marginTop: '2px', accentColor: '#1db954' }}
              />
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#ffffff' }}>
                  Gabungkan (Merge) - Rekomendasi
                </div>
                <div style={{ fontSize: '12px', color: '#999999', marginTop: '2px' }}>
                  Menambahkan lagu dan playlist dari cadangan tanpa menghapus data perpustakaan yang sudah ada.
                </div>
              </div>
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: '6px',
                backgroundColor: mode === 'replace' ? '#331d1d' : 'transparent',
                border: mode === 'replace' ? '1px solid #e22134' : '1px solid #333333',
                cursor: 'pointer',
              }}
            >
              <input
                id="radio-mode-replace"
                type="radio"
                name="restoreMode"
                value="replace"
                checked={mode === 'replace'}
                onChange={() => onModeChange('replace')}
                style={{ marginTop: '2px', accentColor: '#e22134' }}
              />
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#ffffff' }}>
                  Ganti (Replace)
                </div>
                <div style={{ fontSize: '12px', color: '#aaaaaa', marginTop: '2px' }}>
                  Menghapus seluruh playlist dan lagu disukai saat ini, lalu menggantinya dengan data cadangan ini (salinan aman otomatis dibuat di .pre-restore.bak).
                </div>
              </div>
            </label>
          </div>
        </div>

        {/* Tombol Aksi */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button
            id="btn-cancel-restore"
            onClick={onCancel}
            disabled={isSubmitting}
            style={{
              padding: '8px 18px',
              backgroundColor: '#333333',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              transition: 'background-color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#444444')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#333333')}
          >
            Batal
          </button>

          <button
            ref={confirmBtnRef}
            id="btn-confirm-restore"
            onClick={onConfirm}
            disabled={isSubmitting}
            style={{
              padding: '8px 20px',
              backgroundColor: mode === 'replace' ? '#e22134' : '#1db954',
              color: mode === 'replace' ? '#ffffff' : '#000000',
              border: 'none',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              transition: 'background-color 0.15s',
            }}
            onMouseEnter={(e) =>
              (e.currentTarget.style.backgroundColor = mode === 'replace' ? '#f03a4c' : '#1ed760')
            }
            onMouseLeave={(e) =>
              (e.currentTarget.style.backgroundColor = mode === 'replace' ? '#e22134' : '#1db954')
            }
          >
            {isSubmitting ? 'Memulihkan...' : mode === 'replace' ? 'Ganti Perpustakaan' : 'Gabungkan Data'}
          </button>
        </div>
      </div>
    </div>
  );
};
