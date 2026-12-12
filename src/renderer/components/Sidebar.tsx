import React, { useState } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { useLibrary } from '../contexts/LibraryContext';
import { CreatePlaylistModal } from './PlaylistModal';
import { HeartIcon, PlaylistIcon, PlusIcon } from './Icons';

type LibraryFilter = 'all' | 'playlists' | 'liked';

export const Sidebar: React.FC = () => {
  const { currentPage, navigateTo, selectedPlaylistId, navigateToPlaylist } = useNavigation();
  const { playlists, likedTracks } = useLibrary();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [filter, setFilter] = useState<LibraryFilter>('all');

  const showLiked = filter === 'all' || filter === 'liked';
  const showPlaylists = filter === 'all' || filter === 'playlists';

  return (
    <aside className="library-sidebar" id="sidebar" aria-label="Koleksi Musik">
      <div className="library-header">
        <div className="library-title-wrap">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
            <path d="M3 22a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1zM15.5 2.134A1 1 0 0 0 14 3v18a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V6.464a1 1 0 0 0-.5-.866l-6-3.464zM9 2a1 1 0 0 0-1 1v18a1 1 0 1 0 2 0V3a1 1 0 0 0-1-1z" />
          </svg>
          <span>Koleksi</span>
        </div>
        <button
          id="btn-create-playlist-sidebar"
          type="button"
          className="icon-ghost-btn"
          onClick={() => setIsCreateModalOpen(true)}
          aria-label="Buat Playlist Baru"
          title="Buat Playlist Baru"
        >
          <PlusIcon size={16} />
        </button>
      </div>

      <div className="library-filters" role="tablist" aria-label="Filter Koleksi">
        {(
          [
            { id: 'all', label: 'Semua' },
            { id: 'playlists', label: 'Playlist' },
            { id: 'liked', label: 'Favorit' },
          ] as const
        ).map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`lib-chip${active ? ' is-active' : ''}`}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="library-list" role="list">
        {showLiked && (
          <button
            id="nav-liked-songs"
            type="button"
            onClick={() => navigateTo('liked-songs')}
            className={`library-item${currentPage === 'liked-songs' ? ' is-active' : ''}`}
            aria-current={currentPage === 'liked-songs' ? 'page' : undefined}
          >
            <div className="lib-thumb lib-thumb-liked" aria-hidden="true">
              <HeartIcon size={18} filled />
            </div>
            <div className="lib-meta">
              <span className="lib-name">Lagu Disukai</span>
              <span className="lib-sub">
                Playlist • <span id="badge-liked-count" className="musick-tabular">{likedTracks.length}</span> lagu
              </span>
            </div>
          </button>
        )}

        {showPlaylists && playlists.length === 0 && (
          <div style={{ padding: '10px 10px', fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Belum ada playlist. Tekan tombol + di atas untuk membuat.
          </div>
        )}

        {showPlaylists &&
          playlists.map((p) => {
            const isSelected = currentPage === 'playlist' && selectedPlaylistId === p.id;
            return (
              <button
                key={p.id}
                id={`playlist-item-${p.id}`}
                type="button"
                onClick={() => navigateToPlaylist(p.id)}
                className={`library-item${isSelected ? ' is-active' : ''}`}
                aria-current={isSelected ? 'page' : undefined}
              >
                <div className="lib-thumb lib-thumb-playlist" aria-hidden="true">
                  <PlaylistIcon size={18} />
                </div>
                <div className="lib-meta">
                  <span className="lib-name">{p.name}</span>
                  <span className="lib-sub">
                    Playlist •{' '}
                    <span
                      id={`playlist-count-${p.id}`}
                      className="playlist-track-count musick-tabular"
                      data-track-count={p.trackCount}
                    >
                      {p.trackCount}
                    </span>{' '}
                    lagu
                  </span>
                </div>
              </button>
            );
          })}
      </div>

      <div className="library-footer">
        <span>Tanpa iklan, tanpa akun, data lokal.</span>
      </div>

      <CreatePlaylistModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreated={(newP) => {
          navigateToPlaylist(newP.id);
        }}
      />
    </aside>
  );
};
