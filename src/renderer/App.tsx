import React, { useEffect } from 'react';
import { NavigationProvider, useNavigation } from './contexts/NavigationContext';
import { PlayerProvider, usePlayer } from './contexts/PlayerContext';
import { LibraryProvider } from './contexts/LibraryContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { Sidebar } from './components/Sidebar';
import { PlayerBar } from './components/PlayerBar';
import { HomePage } from './pages/HomePage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { ArtistPage } from './pages/ArtistPage';
import { AlbumPage } from './pages/AlbumPage';
import { LikedSongsPage } from './pages/LikedSongsPage';
import { PlaylistPage } from './pages/PlaylistPage';
import { QueuePanel } from './components/QueuePanel';
import { LyricsPanel } from './components/LyricsPanel';
import { DuplicateQueueModal } from './components/DuplicateQueueModal';
import { ToastProvider, useToast } from './contexts/ToastContext';

const AppContent: React.FC = () => {
  const { currentPage } = useNavigation();
  const { state, togglePlay, seek, setVolume, toggleMute, isQueueOpen, setIsQueueOpen, isLyricsOpen, setIsLyricsOpen } = usePlayer();
  const { toastMessage, toastType } = useToast();

  // Aksesibilitas Keyboard Global (PRD F2)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;

      // 1. Abaikan pintasan jika pengguna sedang mengetik di input teks/textarea
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range'))
      ) {
        return;
      }

      // 2. Tombol (BUTTON): biarkan Space memicu klik native tombol tanpa aksi ganda
      if (target && target.tagName === 'BUTTON' && e.code === 'Space') {
        return;
      }

      // 3. Slider Volume/Posisi (INPUT type="range"): biarkan panah mengatur slider native
      if (target && target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range') {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
          return;
        }
      }

      // 4. Kontainer Daftar Bergulir (Scrollable list): biarkan panah atas/bawah menggulir daftar
      if (target && target.scrollHeight > target.clientHeight && ['ArrowUp', 'ArrowDown'].includes(e.code)) {
        const overflowY = window.getComputedStyle(target).overflowY;
        if (overflowY === 'auto' || overflowY === 'scroll') {
          return;
        }
      }

      // 5. Eksekusi pintasan pemutar global
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seek(Math.max(0, state.positionSec - 5));
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seek(Math.min(state.durationSec, state.positionSec + 5));
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        setVolume(Math.min(1, state.volume + 0.05));
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        setVolume(Math.max(0, state.volume - 0.05));
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [state, togglePlay, seek, setVolume, toggleMute]);

  return (
    <div className="musick-shell">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          id="toast-notification"
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: '18px',
            right: '18px',
            backgroundColor: toastType === 'error' ? 'var(--danger-bg)' : 'var(--accent)',
            color: toastType === 'error' ? 'var(--danger)' : 'var(--accent-ink)',
            border: toastType === 'error' ? '1px solid var(--danger-border)' : '1px solid transparent',
            fontWeight: 600,
            fontSize: '13px',
            padding: '10px 16px',
            borderRadius: 'var(--radius-sm)',
            boxShadow: 'var(--shadow-modal)',
            zIndex: 1000,
          }}
        >
          {toastMessage}
        </div>
      )}

      {/* Main Body (Sidebar + Content) */}
      <div className="musick-body">
        <Sidebar />

        <main className="musick-main">
          {currentPage === 'home' && <HomePage />}
          {currentPage === 'search' && <SearchPage />}
          {currentPage === 'settings' && <SettingsPage />}
          {currentPage === 'artist' && <ArtistPage />}
          {currentPage === 'album' && <AlbumPage />}
          {currentPage === 'liked-songs' && <LikedSongsPage />}
          {currentPage === 'playlist' && <PlaylistPage />}
        </main>
      </div>

      {/* Bottom Player Bar */}
      <PlayerBar />

      {/* Slide-out Queue Panel */}
      <QueuePanel isOpen={isQueueOpen} onClose={() => setIsQueueOpen(false)} />

      {/* Slide-out Lyrics Panel */}
      <LyricsPanel isOpen={isLyricsOpen} onClose={() => setIsLyricsOpen(false)} />

      {/* Modal Konfirmasi Duplikat Antrean */}
      <DuplicateQueueModal />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ToastProvider>
        <NavigationProvider>
          <LibraryProvider>
            <PlayerProvider>
              <AppContent />
            </PlayerProvider>
          </LibraryProvider>
        </NavigationProvider>
      </ToastProvider>
    </ThemeProvider>
  );
};
