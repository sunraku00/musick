import React, { useEffect, useState } from 'react';
import type { Playlist, Track } from '../../shared/types';
import { useLibrary } from '../contexts/LibraryContext';
import { PlusIcon } from './Icons';

interface CreatePlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (playlist: Playlist) => void;
}

export const CreatePlaylistModal: React.FC<CreatePlaylistModalProps> = ({ isOpen, onClose, onCreated }) => {
  const { createPlaylist } = useLibrary();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Nama playlist tidak boleh kosong');
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      const newPlaylist = await createPlaylist(cleanName.slice(0, 100), description.trim().slice(0, 300));
      setName('');
      setDescription('');
      onCreated(newPlaylist);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat playlist');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-playlist-title"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderRadius: 'var(--radius-lg)',
          padding: '24px',
          width: '420px',
          maxWidth: '90vw',
          boxShadow: 'var(--shadow-modal)',
          border: '1px solid var(--border-subtle)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="create-playlist-title" style={{ margin: '0 0 16px 0', fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>
          Buat Playlist Baru
        </h3>

        {error && (
          <div
            style={{
              padding: '8px 12px',
              backgroundColor: 'var(--danger-bg)',
              border: '1px solid var(--danger-border)',
              color: 'var(--danger)',
              borderRadius: 'var(--radius-sm)',
              fontSize: '12px',
              marginBottom: '14px',
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label htmlFor="input-playlist-name" style={{ display: 'block', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Nama Playlist (maks 100 karakter)
            </label>
            <input
              id="input-playlist-name"
              type="text"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Lagu Perjalanan Sore"
              autoFocus
              className="musick-input"
            />
            <div className="musick-tabular" style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'right', marginTop: '4px' }}>
              {name.length}/100
            </div>
          </div>

          <div>
            <label htmlFor="input-playlist-desc" style={{ display: 'block', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Deskripsi (opsional, maks 300 karakter)
            </label>
            <textarea
              id="input-playlist-desc"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan ringkas tentang playlist ini..."
              rows={3}
              className="musick-input"
              style={{ minHeight: 'auto', resize: 'none', fontSize: '13px' }}
            />
            <div className="musick-tabular" style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'right', marginTop: '4px' }}>
              {description.length}/300
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
            <button type="button" onClick={onClose} className="musick-btn-secondary">
              Batal
            </button>
            <button
              id="btn-save-playlist"
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="musick-btn-primary"
              style={{ minHeight: '40px' }}
            >
              Simpan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface AddToPlaylistModalProps {
  track: Track | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (playlistName: string, isDuplicate: boolean) => void;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({ track, isOpen, onClose, onSuccess }) => {
  const { playlists, addTrackToPlaylist, createPlaylistAndAddTrack, isLoading } = useLibrary();
  const [isCreating, setIsCreating] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [duplicateTarget, setDuplicateTarget] = useState<Playlist | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !track) return null;

  const handleSelect = async (p: Playlist) => {
    try {
      if (window.musicApi?.dbGetPlaylist) {
        const details = await window.musicApi.dbGetPlaylist(p.id);
        const normId = track.id.replace(/^ytmusic:/, '');
        const isAlreadyIn = details?.tracks?.some((t) => {
          const tNorm = t.id.replace(/^ytmusic:/, '');
          const tSrc = (t.sourceId || '').replace(/^ytmusic:/, '');
          const trackSrc = (track.sourceId || '').replace(/^ytmusic:/, '');
          return tNorm === normId || (trackSrc && tSrc === trackSrc);
        });

        if (isAlreadyIn) {
          setDuplicateTarget(p);
          return;
        }
      }

      const res = await addTrackToPlaylist(p.id, track);
      onSuccess(p.name, res.isDuplicate);
      onClose();
    } catch (err) {
      console.error('Gagal menambahkan lagu ke playlist:', err);
    }
  };

  const handleConfirmDuplicate = async () => {
    if (!duplicateTarget) return;
    const target = duplicateTarget;
    setDuplicateTarget(null);
    try {
      await addTrackToPlaylist(target.id, track);
      onSuccess(target.name, true);
      onClose();
    } catch (err) {
      console.error('Gagal menambahkan lagu duplikat:', err);
    }
  };

  const handleCancelDuplicate = () => {
    setDuplicateTarget(null);
    onClose();
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newPlaylistName.trim();
    if (!cleanName) return;

    try {
      const created = await createPlaylistAndAddTrack(cleanName.slice(0, 100), track);
      setNewPlaylistName('');
      setIsCreating(false);
      onSuccess(created.name, false);
      onClose();
    } catch (err) {
      console.error('Gagal membuat dan menambahkan lagu:', err);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tambahkan ke Playlist"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderRadius: 'var(--radius-lg)',
          padding: '24px',
          width: '380px',
          maxWidth: '90vw',
          boxShadow: 'var(--shadow-modal)',
          border: '1px solid var(--border-subtle)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {duplicateTarget ? (
          <div id="popup-duplicate-confirm">
            <h3 style={{ margin: '0 0 10px 0', fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Lagu Sudah Ada
            </h3>
            <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Lagu ini sudah ada di playlist <strong style={{ color: 'var(--text-primary)' }}>"{duplicateTarget.name}"</strong>. Tambahkan lagi?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button id="btn-cancel-duplicate" type="button" onClick={handleCancelDuplicate} className="musick-btn-secondary">
                Batal
              </button>
              <button
                id="btn-confirm-duplicate"
                type="button"
                onClick={handleConfirmDuplicate}
                className="musick-btn-primary"
                style={{ minHeight: '40px' }}
              >
                Tambahkan lagi
              </button>
            </div>
          </div>
        ) : isCreating ? (
          <form onSubmit={handleCreateAndAdd} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Buat Playlist & Tambahkan Lagu
            </h3>
            <input
              id="input-modal-new-playlist-name"
              type="text"
              maxLength={100}
              placeholder="Nama playlist baru..."
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              autoFocus
              className="musick-input"
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => setIsCreating(false)} className="musick-btn-secondary">
                Batal
              </button>
              <button
                id="btn-modal-submit-create-playlist"
                type="submit"
                disabled={!newPlaylistName.trim()}
                className="musick-btn-primary"
                style={{ minHeight: '40px' }}
              >
                Buat & Tambah
              </button>
            </div>
          </form>
        ) : (
          <div>
            <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Tambahkan ke Playlist
            </h3>
            <p
              style={{
                margin: '0 0 14px 0',
                fontSize: '12px',
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              "{track.title}"
            </p>

            <button
              id="btn-modal-create-playlist"
              type="button"
              onClick={() => setIsCreating(true)}
              style={{
                width: '100%',
                minHeight: '42px',
                padding: '10px 14px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px dashed var(--border-strong)',
                color: 'var(--accent-text)',
                borderRadius: 'var(--radius-sm)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                marginBottom: '12px',
              }}
            >
              <PlusIcon size={15} />
              <span>Buat Playlist Baru</span>
            </button>

            <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {isLoading ? (
                <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                  Memuat daftar...
                </div>
              ) : playlists.length === 0 ? (
                <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                  Belum ada playlist.
                </div>
              ) : (
                playlists.map((p) => (
                  <button
                    key={p.id}
                    id={`modal-playlist-item-${p.id}`}
                    type="button"
                    onClick={() => handleSelect(p)}
                    className="musick-nav-btn"
                    style={{ minHeight: '40px', padding: '8px 10px', justifyContent: 'space-between' }}
                  >
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
                    <span
                      id={`modal-playlist-count-${p.id}`}
                      data-track-count={p.trackCount}
                      className="musick-tabular"
                      style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}
                    >
                      {p.trackCount} lagu
                    </span>
                  </button>
                ))
              )}
            </div>

            <div style={{ marginTop: '14px', textAlign: 'right' }}>
              <button type="button" onClick={onClose} className="musick-btn-secondary" style={{ minHeight: '36px' }}>
                Tutup
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
