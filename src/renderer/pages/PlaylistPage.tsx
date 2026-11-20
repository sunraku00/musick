import React, { useEffect, useState } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { usePlayer } from '../contexts/PlayerContext';
import { useLibrary } from '../contexts/LibraryContext';
import { ConfirmModal } from '../components/ConfirmModal';

function formatDuration(sec?: number): string {
  if (!sec || isNaN(sec)) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const PlaylistPage: React.FC = () => {
  const { selectedPlaylistId, navigateTo } = useNavigation();
  const { playTrack, showToast, state: playerState, playNext, addToQueue } = usePlayer();
  const { activePlaylist: playlist, loadActivePlaylist, deletePlaylist, renamePlaylist, removeTrackFromPlaylist, reorderPlaylistTracks } = useLibrary();
  const [isLoading, setIsLoading] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editNameVal, setEditNameVal] = useState('');

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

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

  const handleMoveTrack = async (index: number, direction: 'up' | 'down', e: React.MouseEvent) => {
    e.stopPropagation();
    if (!playlist || playlist.tracks.length < 2) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= playlist.tracks.length) return;

    const newTracks = [...playlist.tracks];
    const [moved] = newTracks.splice(index, 1);
    newTracks.splice(targetIndex, 0, moved);

    const orderedIds = newTracks.map((t) => t.playlistTrackId);
    try {
      await reorderPlaylistTracks(playlist.id, orderedIds);
      showToast('Urutan lagu diperbarui');
    } catch (err) {
      console.error('Gagal mengurutkan lagu:', err);
    }
  };

  if (isLoading) {
    return <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>Memuat playlist...</div>;
  }

  if (!playlist) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>
        <h3>Playlist tidak ditemukan</h3>
        <button
          onClick={() => navigateTo('home')}
          style={{
            marginTop: '16px',
            padding: '8px 16px',
            backgroundColor: '#1db954',
            color: '#000',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
            fontWeight: 600,
          }}
        >
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: '36px 32px', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Header Playlist */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '24px', marginBottom: '28px' }}>
        <div
          style={{
            width: '120px',
            height: '120px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #1db954, #191414)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '48px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
          }}
        >
          📁
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#b3b3b3', textTransform: 'uppercase' }}>
            Playlist Lokal
          </div>
          {isEditingName ? (
            <form onSubmit={handleSaveRename} style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '4px 0 8px 0' }}>
              <input
                id="input-rename-playlist"
                type="text"
                value={editNameVal}
                onChange={(e) => setEditNameVal(e.target.value)}
                maxLength={100}
                autoFocus
                style={{
                  fontSize: '20px',
                  fontWeight: 700,
                  backgroundColor: '#282828',
                  color: '#ffffff',
                  border: '1px solid #1db954',
                  borderRadius: '4px',
                  padding: '4px 8px',
                }}
              />
              <button
                id="btn-save-rename"
                type="submit"
                style={{
                  backgroundColor: '#1db954',
                  color: '#000',
                  border: 'none',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setIsEditingName(false)}
                style={{
                  backgroundColor: 'transparent',
                  color: '#888',
                  border: '1px solid #444',
                  padding: '6px 10px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                }}
              >
                Batal
              </button>
            </form>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '4px 0 8px 0' }}>
              <h1 id="playlist-title" style={{ fontSize: '32px', fontWeight: 800, margin: 0, color: '#ffffff' }}>
                {playlist.name}
              </h1>
              <button
                id="btn-rename-playlist"
                title="Ubah nama playlist"
                onClick={handleStartRename}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#888888',
                  fontSize: '14px',
                  cursor: 'pointer',
                  padding: '4px',
                }}
              >
                ✏️
              </button>
            </div>
          )}
          {playlist.description && (
            <p id="playlist-desc" style={{ fontSize: '13px', color: '#b3b3b3', margin: '0 0 10px 0', lineHeight: '1.4' }}>
              {playlist.description}
            </p>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '13px', color: '#888888' }}>
            <span id="playlist-track-count">{playlist.trackCount} lagu</span>
            <span>•</span>
            <button
              id="btn-delete-playlist"
              onClick={handleDeletePlaylist}
              style={{
                background: 'none',
                border: 'none',
                color: '#ff6b6b',
                fontSize: '12px',
                cursor: 'pointer',
                padding: 0,
                textDecoration: 'underline',
              }}
            >
              Hapus Playlist Ini
            </button>
          </div>
        </div>
      </div>

      {/* Track List */}
      {playlist.tracks.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: '#777' }}>
          <div style={{ fontSize: '32px', marginBottom: '12px' }}>📂</div>
          <div style={{ fontSize: '16px', fontWeight: 600, color: '#fff' }}>Playlist ini masih kosong</div>
          <p style={{ fontSize: '13px', marginTop: '6px' }}>
            Cari lagu dan klik tombol ➕ untuk memasukkannya ke playlist ini.
          </p>
        </div>
      ) : (
        <div id="playlist-track-list" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {playlist.tracks.map((track, idx) => {
            const isCurrent = playerState.currentTrack?.id === track.id;
            const isTrackLoading = isCurrent && playerState.status === 'loading';
            return (
              <div
                key={track.playlistTrackId}
                data-playlist-track-id={track.playlistTrackId}
                className="track-row playlist-track-row"
                onClick={() => playTrack(track, playlist.tracks)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '10px 16px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  backgroundColor: isCurrent ? '#242424' : 'transparent',
                  transition: 'background-color 0.15s',
                }}
                onMouseEnter={(e) => {
                  if (!isCurrent) e.currentTarget.style.backgroundColor = '#1f1f1f';
                }}
                onMouseLeave={(e) => {
                  if (!isCurrent) e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <div style={{ width: '32px', fontSize: '13px', color: isCurrent ? '#1db954' : '#777777' }}>
                  {isTrackLoading ? '⏳' : isCurrent ? '▶' : track.position}
                </div>

                {track.coverUrl && (
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    loading="lazy"
                    decoding="async"
                    width={40}
                    height={40}
                    style={{ width: '40px', height: '40px', borderRadius: '4px', marginRight: '14px', objectFit: 'cover' }}
                  />
                )}

                <div style={{ flex: 1, minWidth: 0, marginRight: '16px' }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: isCurrent ? '#1db954' : '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span className="playlist-track-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{track.title}</span>
                    {isTrackLoading && (
                      <span style={{ fontSize: '11px', color: '#1db954', fontWeight: 600, flexShrink: 0 }}>
                        Memuat...
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '12px', color: '#b3b3b3', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '2px' }}>
                    {track.artists?.map((a) => a.name).join(', ') || 'Artis Tidak Diketahui'}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {/* Reorder Buttons */}
                  <button
                    className="btn-move-track-up"
                    title="Pindahkan ke atas"
                    disabled={idx === 0}
                    onClick={(e) => handleMoveTrack(idx, 'up', e)}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '11px',
                      color: idx === 0 ? '#444' : '#888',
                      cursor: idx === 0 ? 'default' : 'pointer',
                      padding: '2px 4px',
                    }}
                  >
                    ▲
                  </button>
                  <button
                    className="btn-move-track-down"
                    title="Pindahkan ke bawah"
                    disabled={idx === playlist.tracks.length - 1}
                    onClick={(e) => handleMoveTrack(idx, 'down', e)}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '11px',
                      color: idx === playlist.tracks.length - 1 ? '#444' : '#888',
                      cursor: idx === playlist.tracks.length - 1 ? 'default' : 'pointer',
                      padding: '2px 4px',
                    }}
                  >
                    ▼
                  </button>

                  {/* Putar Berikutnya & Tambah ke Antrean */}
                  <button
                    className="btn-play-next"
                    title="Putar Berikutnya"
                    onClick={(e) => {
                      e.stopPropagation();
                      playNext(track);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '13px',
                      color: '#888',
                      cursor: 'pointer',
                      padding: '4px',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = '#ffffff')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = '#888')}
                  >
                    ⏭
                  </button>

                  <button
                    className="btn-add-to-queue"
                    title="Tambah ke Antrean"
                    onClick={(e) => {
                      e.stopPropagation();
                      addToQueue(track);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '13px',
                      color: '#888',
                      cursor: 'pointer',
                      padding: '4px',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = '#ffffff')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = '#888')}
                  >
                    📑
                  </button>

                  {/* Remove Track Button */}
                  <button
                    className="btn-remove-track"
                    title="Hapus dari playlist ini"
                    onClick={(e) => handleRemoveTrack(track.playlistTrackId, e)}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '14px',
                      color: '#888',
                      cursor: 'pointer',
                      padding: '4px',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = '#ff6b6b')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = '#888')}
                  >
                    ✕
                  </button>

                  <div style={{ width: '45px', textAlign: 'right', fontSize: '12px', color: '#777777' }}>
                    {formatDuration(track.durationSec)}
                  </div>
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
