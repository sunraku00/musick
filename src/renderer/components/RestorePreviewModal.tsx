import React, { useEffect, useRef } from 'react';
import { useModalEscapeAndFocus } from '../utils/modalA11y';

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
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useModalEscapeAndFocus({
    isOpen: Boolean(isOpen && summary),
    onCancel,
    initialFocusRef: mode === 'replace' ? cancelBtnRef : confirmBtnRef,
  });

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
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
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen || !summary) return null;

  return (
    <div
      id="modal-restore-preview"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-preview-title"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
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
          backgroundColor: 'var(--bg-surface)',
          borderRadius: 'var(--radius-lg)',
          padding: '24px',
          width: '460px',
          maxWidth: '90vw',
          boxShadow: 'var(--shadow-modal)',
          border: '1px solid var(--border-subtle)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          id="restore-preview-title"
          style={{ margin: '0 0 16px 0', fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}
        >
          Pratinjau Pemulihan Perpustakaan
        </h3>

        <div
          id="restore-summary-box"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderRadius: 'var(--radius-sm)',
            padding: '14px 16px',
            marginBottom: '20px',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
            <span>Jumlah Playlist:</span>
            <span className="musick-tabular" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {summary.playlistCount}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
            <span>Total Lagu dalam Playlist:</span>
            <span className="musick-tabular" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {summary.totalTrackCount}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
            <span>Lagu Disukai:</span>
            <span className="musick-tabular" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {summary.likedTrackCount}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
            <span>Data Riwayat:</span>
            <span style={{ fontWeight: 600, color: summary.hasHistory ? 'var(--accent-text)' : 'var(--text-muted)' }}>
              {summary.hasHistory ? 'Tersedia' : 'Tidak Ada'}
            </span>
          </div>

          {summary.unavailableTrackCount > 0 && (
            <div
              style={{
                marginTop: '6px',
                padding: '8px 10px',
                backgroundColor: 'var(--danger-bg)',
                border: '1px solid var(--danger-border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--danger)',
                fontSize: '12px',
                lineHeight: 1.45,
              }}
            >
              {summary.unavailableTrackCount} lagu berasal dari sumber yang tidak lagi dikenal dan akan ditandai sebagai &quot;tidak tersedia&quot;.
            </div>
          )}
        </div>

        <div style={{ marginBottom: '22px' }}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '10px' }}>
            Pilih Mode Pemulihan:
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: mode === 'merge' ? 'var(--accent-soft)' : 'transparent',
                border: mode === 'merge' ? '1px solid var(--accent-text)' : '1px solid var(--border-subtle)',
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
                style={{ marginTop: '2px', accentColor: 'var(--accent-text)' }}
              />
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Gabungkan (Merge) - Rekomendasi
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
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
                borderRadius: 'var(--radius-sm)',
                backgroundColor: mode === 'replace' ? 'var(--danger-bg)' : 'transparent',
                border: mode === 'replace' ? '1px solid var(--danger-border)' : '1px solid var(--border-subtle)',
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
                style={{ marginTop: '2px', accentColor: 'var(--danger)' }}
              />
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Ganti (Replace)
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Menghapus seluruh playlist dan lagu disukai saat ini, lalu menggantinya dengan data cadangan ini (salinan aman otomatis dibuat di .pre-restore.bak).
                </div>
              </div>
            </label>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button
            id="btn-cancel-restore"
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="musick-btn-secondary"
          >
            Batal
          </button>

          <button
            ref={confirmBtnRef}
            id="btn-confirm-restore"
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className={mode === 'replace' ? 'musick-btn-danger' : 'musick-btn-primary'}
            style={{ minHeight: '40px' }}
          >
            {isSubmitting ? 'Memulihkan...' : mode === 'replace' ? 'Ganti Perpustakaan' : 'Gabungkan Data'}
          </button>
        </div>
      </div>
    </div>
  );
};
