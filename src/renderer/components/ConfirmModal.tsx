import React, { useRef } from 'react';
import { useModalEscapeAndFocus } from '../utils/modalA11y';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  confirmButtonId?: string;
  cancelButtonId?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmText = 'Konfirmasi',
  cancelText = 'Batal',
  isDestructive = false,
  confirmButtonId = 'btn-modal-confirm',
  cancelButtonId = 'btn-modal-cancel',
  onConfirm,
  onCancel,
}) => {
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useModalEscapeAndFocus({
    isOpen,
    onCancel,
    initialFocusRef: isDestructive ? cancelBtnRef : confirmBtnRef,
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-desc"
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
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderRadius: 'var(--radius-lg)',
          padding: '24px',
          width: '400px',
          maxWidth: '90vw',
          boxShadow: 'var(--shadow-modal)',
          border: '1px solid var(--border-subtle)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          id="confirm-modal-title"
          style={{ margin: '0 0 10px 0', fontSize: '17px', fontWeight: 700, color: 'var(--text-primary)' }}
        >
          {title}
        </h3>
        <p
          id="confirm-modal-desc"
          style={{ margin: '0 0 24px 0', fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.55 }}
        >
          {message}
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button
            id={cancelButtonId}
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            className="musick-btn-secondary"
          >
            {cancelText}
          </button>
          <button
            id={confirmButtonId}
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className={isDestructive ? 'musick-btn-danger' : 'musick-btn-primary'}
            style={{ minHeight: '40px' }}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};
