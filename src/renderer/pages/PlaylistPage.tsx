import React, { useEffect, useState } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { usePlayer } from '../contexts/PlayerContext';
import { useLibrary } from '../contexts/LibraryContext';
import { ConfirmModal } from '../components/ConfirmModal';
import { TrackActionMenu } from '../components/TrackActionMenu';
import {
  GripVerticalIcon,
  PlayIcon,
  PlaylistIcon,
} from '../components/Icons';

function formatDuration(sec?: number): string {
  if (!sec || isNaN(sec)) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const PlaylistPage: React.FC = () => {
  const { selectedPlaylistId, navigateTo } = useNavigation();
  const { playTrack, showToast, state: playerState, playNext, addToQueue } = usePlayer();
  const {
    activePlaylist: playlist,
    loadActivePlaylist,
    deletePlaylist,
    renamePlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
  } = useLibrary();
  const [isLoading, setIsLoading] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editNameVal, setEditNameVal] = useState('');
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  useEffect(() => {
    if (selectedPlaylistId) {
      setIsLoading(true);
      loadActivePlaylist(selectedPlaylistId).finally(() => setIsLoading(false));
    }
  }, [selectedPlaylistId, loadActivePlaylist]);

  const handleDeletePlaylist = () => {
    if (!playlist) return;
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDeletePlaylist = async () => {
    if (!playlist) return;
    setIsDeleteModalOpen(false);
    try {
      await deletePlaylist(playlist.id);
      showToast(`Playlist "${playlist.name}" dihapus`);
      navigateTo('home');
    } catch (err) {
      console.error('Gagal menghapus playlist:', err);
    }
  };

  const handleStartRename = () => {
    if (!playlist) return;
    setEditNameVal(playlist.name);
    setIsEditingName(true);
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlist) return;
    const clean = editNameVal.trim().slice(0, 100);
    if (!clean) return;
    try {
      await renamePlaylist(playlist.id, clean);
      setIsEditingName(false);
      showToast('Nama playlist diperbarui');
    } catch (err) {
      console.error('Gagal mengubah nama playlist:', err);
    }
  };

  const handleRemoveTrack = async (playlistTrackId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!playlist) return;
    try {
      await removeTrackFromPlaylist(playlist.id, playlistTrackId);
      showToast('Lagu dihapus dari playlist');
    } catch (err) {
      console.error('Gagal menghapus trek:', err);
    }
  };

  const moveTrackByIndex = async (fromIndex: number, toIndex: number) => {
    if (!playlist || playlist.tracks.length < 2) return;
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || toIndex >= playlist.tracks.length) return;

    const newTracks = [...playlist.tracks];
    const [moved] = newTracks.splice(fromIndex, 1);
    newTracks.splice(toIndex, 0, moved);

    const orderedIds = newTracks.map((t) => t.playlistTrackId);
    try {
      await reorderPlaylistTracks(playlist.id, orderedIds);
      showToast('Urutan lagu diperbarui');
    } catch (err) {
      console.error('Gagal mengurutkan lagu:', err);
    }
  };

  if (isLoading) {
    return (
      <div style={{ padding: '48px 28px', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Memuat playlist...
      </div>
    );
  }

  if (!playlist) {
    return (
      <div style={{ padding: '48px 28px', textAlign: 'center', color: 'var(--text-secondary)' }}>
        <h3 style={{ color: 'var(--text-primary)', marginBottom: '12px' }}>Playlist tidak ditemukan</h3>
        <button type="button" onClick={() => navigateTo('home')} className="musick-btn-primary">
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '32px 28px 64px', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Header Playlist */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '24px', marginBottom: '28px', flexWrap: 'wrap' }}>
        <div
          style={{
            width: '112px',
            height: '112px',
            borderRadius: 'var(--radius-lg)',
            backgroundColor: 'var(--accent-soft)',
            border: '1px solid var(--accent-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--accent-text)',
            flexShrink: 0,
          }}
        >
          <PlaylistIcon size={44} />
        </div>
        <div style={{ flex: 1, minWidth: '220px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
            Playlist Lokal
          </div>
          {isEditingName ? (
            <form onSubmit={handleSaveRename} style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '6px 0 10px 0', flexWrap: 'wrap' }}>
              <input
                id="input-rename-playlist"
                type="text"
                value={editNameVal}
                onChange={(e) => setEditNameVal(e.target.value)}
                maxLength={100}
                autoFocus
                className="musick-input"
                style={{ width: 'auto', minWidth: '220px', fontSize: '16px', fontWeight: 700 }}
              />
              <button id="btn-save-rename" type="submit" className="musick-btn-primary" style={{ minHeight: '40px' }}>
                Simpan
              </button>
              <button type="button" onClick={() => setIsEditingName(false)} className="musick-btn-secondary">
                Batal
              </button>
            </form>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '4px 0 8px 0', flexWrap: 'wrap' }}>
              <h1
                id="playlist-title"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(24px, 3.5vw, 32px)',
                  fontWeight: 700,
                  margin: 0,
                  color: 'var(--text-primary)',
                  letterSpacing: '-0.02em',
                }}
              >
                {playlist.name}
              </h1>
              <button
                id="btn-rename-playlist"
                type="button"
                title="Ubah nama playlist"
                onClick={handleStartRename}
                className="musick-btn-secondary"
                style={{ minHeight: '32px', padding: '0 10px', fontSize: '12px' }}
              >
                Ubah Nama
              </button>
            </div>
          )}
          {playlist.description && (
            <p id="playlist-desc" style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '0 0 10px 0', lineHeight: 1.5 }}>
              {playlist.description}
            </p>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '13px', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
            <span id="playlist-track-count" className="musick-tabular">
              {playlist.trackCount} lagu
            </span>
            <button
              id="btn-delete-playlist"
              type="button"
              onClick={handleDeletePlaylist}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--danger)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                padding: '4px 0',
                textDecoration: 'underline',
              }}
            >
              Hapus Playlist Ini
            </button>
          </div>
        </div>
        {playlist.tracks.length > 0 && (
          <button
            type="button"
            className="musick-btn-primary"
            onClick={() => playTrack(playlist.tracks[0], playlist.tracks)}
          >
            <PlayIcon size={16} />
            <span>Putar Semua</span>
          </button>
        )}
      </div>

      {/* Track List */}
      {playlist.tracks.length === 0 ? (
        <div className="musick-card" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <div style={{ color: 'var(--text-muted)', marginBottom: '12px', display: 'flex', justifyContent: 'center' }}>
            <PlaylistIcon size={28} />
          </div>
          <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
            Playlist ini masih kosong
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '6px' }}>
            Cari lagu dan tekan tombol tambah (+) untuk memasukkannya ke playlist ini.
          </p>
        </div>
      ) : (
        <div id="playlist-track-list" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {playlist.tracks.map((track, idx) => {
            const isCurrent = playerState.currentTrack?.id === track.id;
            const isTrackLoading = isCurrent && playerState.status === 'loading';
            const isDragging = dragIndex === idx;
            const isDropTarget = dropIndex === idx && dragIndex !== null && dragIndex !== idx;
            const dropAbove = isDropTarget && dragIndex > idx;
            const dropBelow = isDropTarget && dragIndex < idx;
            return (
              <div
                key={track.playlistTrackId}
                data-playlist-track-id={track.playlistTrackId}
                className={`track-row playlist-track-row musick-track-row${isCurrent ? ' is-current' : ''}`}
                tabIndex={0}
                draggable={playlist.tracks.length > 1}
                onDragStart={(e) => {
                  setDragIndex(idx);
                  setDropIndex(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropIndex !== idx) setDropIndex(idx);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragIndex;
                  setDragIndex(null);
                  setDropIndex(null);
                  if (from !== null && from !== idx) {
                    void moveTrackByIndex(from, idx);
                  }
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDropIndex(null);
                }}
                style={{
                  opacity: isDragging ? 0.45 : 1,
                  borderTop: dropAbove ? '2px solid var(--accent-text)' : '2px solid transparent',
                  borderBottom: dropBelow ? '2px solid var(--accent-text)' : '2px solid transparent',
                }}
                onClick={() => playTrack(track, playlist.tracks)}
                onKeyDown={(e) => {
                  if (e.altKey && e.key === 'ArrowUp' && idx > 0) {
                    e.preventDefault();
                    void moveTrackByIndex(idx, idx - 1);
                  } else if (e.altKey && e.key === 'ArrowDown' && idx < playlist.tracks.length - 1) {
                    e.preventDefault();
                    void moveTrackByIndex(idx, idx + 1);
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    playTrack(track, playlist.tracks);
                  }
                }}
              >
                {playlist.tracks.length > 1 && (
                  <span
                    className="playlist-drag-handle"
                    title="Seret untuk mengurutkan (atau Alt+Atas/Bawah)"
                    aria-hidden="true"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      color: 'var(--text-muted)',
                      cursor: isDragging ? 'grabbing' : 'grab',
                      padding: '4px 2px',
                      flexShrink: 0,
                    }}
                  >
                    <GripVerticalIcon size={15} />
                  </span>
                )}
                <div
                  className="musick-tabular"
                  style={{
                    width: '28px',
                    fontSize: '13px',
                    color: isCurrent ? 'var(--accent-text)' : 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {isTrackLoading ? '...' : isCurrent ? <PlayIcon size={14} /> : track.position}
                </div>

                {track.coverUrl && (
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    loading="lazy"
                    decoding="async"
                    width={40}
                    height={40}
                    style={{ width: '40px', height: '40px', borderRadius: '4px', objectFit: 'cover', flexShrink: 0 }}
                  />
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 600,
                      color: isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span className="playlist-track-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {track.title}
                    </span>
                    {isTrackLoading && (
                      <span style={{ fontSize: '11px', color: 'var(--accent-text)', fontWeight: 600, flexShrink: 0 }}>
                        Memuat...
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      color: 'var(--text-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      marginTop: '2px',
                    }}
                  >
                    {track.artists?.map((a) => a.name).join(', ') || 'Artis Tidak Diketahui'}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  <div className="musick-tabular" style={{ width: '44px', textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>
                    {formatDuration(track.durationSec)}
                  </div>

                  <TrackActionMenu
                    trackTitle={track.title}
                    onPlayNext={() => playNext(track)}
                    onAddToQueue={() => addToQueue(track)}
                    extraItems={[
                      {
                        label: 'Hapus dari playlist ini',
                        danger: true,
                        onClick: () => void handleRemoveTrack(track.playlistTrackId, { stopPropagation: () => {} } as React.MouseEvent),
                      },
                    ]}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {playlist && (
        <ConfirmModal
          isOpen={isDeleteModalOpen}
          title="Hapus Playlist"
          message={`Yakin ingin menghapus playlist "${playlist.name}"? Lagu di database tidak akan terhapus.`}
          confirmText="Hapus"
          cancelText="Batal"
          isDestructive={true}
          confirmButtonId="btn-confirm-delete-playlist"
          cancelButtonId="btn-cancel-delete-playlist"
          onConfirm={handleConfirmDeletePlaylist}
          onCancel={() => setIsDeleteModalOpen(false)}
        />
      )}
    </div>
  );
};
