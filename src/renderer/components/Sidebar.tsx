import React, { useState, useEffect } from 'react';
import { useNavigation, type PageId } from '../contexts/NavigationContext';
import { useLibrary } from '../contexts/LibraryContext';
import { useTheme } from '../contexts/ThemeContext';
import { ID_STRINGS } from '../../shared/i18n/id';
import { CreatePlaylistModal } from './PlaylistModal';
import {
  HomeIcon,
  SearchIcon,
  HeartIcon,
  SettingsIcon,
  PlaylistIcon,
  PlusIcon,
  SunIcon,
  MoonIcon,
} from './Icons';
import logoImg from '../assets/logo.png';

export const Sidebar: React.FC = () => {
  const { currentPage, navigateTo, selectedPlaylistId, navigateToPlaylist } = useNavigation();
  const { playlists, likedTracks } = useLibrary();
  const { theme, toggleTheme } = useTheme();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [appVersion, setAppVersion] = useState('0.2.16');

  useEffect(() => {
    if (window.musicApi?.getAppInfo) {
      window.musicApi
        .getAppInfo()
        .then((info) => {
          if (info?.version) setAppVersion(info.version);
        })
        .catch(() => {});
    }
  }, []);

  const navItems: { id: PageId; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'home', label: ID_STRINGS.nav.home, icon: <HomeIcon size={18} /> },
    { id: 'search', label: ID_STRINGS.nav.search, icon: <SearchIcon size={18} /> },
    {
      id: 'liked-songs',
      label: 'Lagu Disukai',
      icon: (
        <span style={{ color: 'var(--liked)', display: 'inline-flex' }}>
          <HeartIcon size={17} filled={currentPage === 'liked-songs'} />
        </span>
      ),
      count: likedTracks.length,
    },
    { id: 'settings', label: ID_STRINGS.nav.settings, icon: <SettingsIcon size={18} /> },
  ];

  return (
    <aside className="sidebar musick-sidebar" id="sidebar" aria-label="Navigasi Utama">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '20px',
          padding: '2px 8px',
        }}
      >
        <img
          src={logoImg}
          alt="Logo Musick"
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '8px',
            objectFit: 'cover',
            flexShrink: 0,
          }}
        />
        <div style={{ minWidth: 0 }}>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '18px',
              fontWeight: 700,
              margin: 0,
              color: 'var(--text-primary)',
              letterSpacing: '-0.02em',
            }}
          >
            {ID_STRINGS.app.title}
          </h1>
          <span className="musick-tabular" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            v{appVersion}
          </span>
        </div>
      </div>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {navItems.map((item) => {
          const isActive = currentPage === item.id;
          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`musick-nav-btn${isActive ? ' is-active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
            >
              <span style={{ display: 'inline-flex', flexShrink: 0 }}>{item.icon}</span>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.label}
              </span>
              {item.count !== undefined && item.count > 0 && (
                <span
                  id={item.id === 'liked-songs' ? 'badge-liked-count' : `nav-${item.id}-count`}
                  className="musick-tabular"
                  style={{ fontSize: '12px', color: 'var(--text-muted)' }}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bagian Playlist */}
      <div
        style={{
          marginTop: '20px',
          paddingTop: '14px',
          borderTop: '1px solid var(--border-subtle)',
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 8px',
            marginBottom: '8px',
          }}
        >
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text-muted)',
            }}
          >
            Playlist
          </span>
          <button
            id="btn-create-playlist-sidebar"
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              background: 'none',
              border: 'none',
              color: 'var(--accent-text)',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 600,
              minHeight: '32px',
              padding: '4px 8px',
              borderRadius: 'var(--radius-sm)',
            }}
            title="Buat Playlist Baru"
          >
            <PlusIcon size={14} />
            <span>Buat</span>
          </button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {playlists.length === 0 ? (
            <div style={{ padding: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
              Belum ada playlist. Tekan Buat untuk memulai.
            </div>
          ) : (
            playlists.map((p) => {
              const isSelected = currentPage === 'playlist' && selectedPlaylistId === p.id;
              return (
                <button
                  key={p.id}
                  id={`playlist-item-${p.id}`}
                  type="button"
                  onClick={() => navigateToPlaylist(p.id)}
                  className={`musick-nav-btn${isSelected ? ' is-active' : ''}`}
                  style={{ minHeight: '38px', padding: '7px 10px', fontSize: '13px', gap: '10px' }}
                >
                  <PlaylistIcon size={15} />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.name}
                  </span>
                  <span
                    id={`playlist-count-${p.id}`}
                    className="playlist-track-count musick-tabular"
                    data-track-count={p.trackCount}
                    style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}
                  >
                    {p.trackCount}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Footer Sidebar: Toggle Tema Terang/Gelap + Privasi */}
      <div
        style={{
          marginTop: '10px',
          paddingTop: '12px',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <button
          id="btn-theme-toggle"
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Beralih ke tema terang' : 'Beralih ke tema gelap'}
          className="musick-nav-btn"
          style={{ minHeight: '38px', padding: '7px 10px', fontSize: '13px', gap: '10px' }}
        >
          {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
          <span>{theme === 'dark' ? 'Tema Terang' : 'Tema Gelap'}</span>
        </button>
        <p style={{ margin: 0, padding: '0 8px', fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
          Tanpa iklan, tanpa akun, data lokal.
        </p>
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
