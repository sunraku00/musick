import React, { useEffect, useRef, useState } from 'react';
import { NavigationProvider, useNavigation } from './contexts/NavigationContext';
import { PlayerProvider, usePlayer } from './contexts/PlayerContext';
import { LibraryProvider } from './contexts/LibraryContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { TopNav } from './components/TopNav';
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
import { LyricsPanel, DEFAULT_VOCAL_LEAD_MS, findActiveLyricIndex, getActiveWordCount } from './components/LyricsPanel';
import { DuplicateQueueModal } from './components/DuplicateQueueModal';
import { ToastProvider, useToast } from './contexts/ToastContext';
import type { LyricsResult } from '../shared/types';

const AppContent: React.FC = () => {
  const { currentPage } = useNavigation();
  const { state, togglePlay, seek, setVolume, toggleMute, isQueueOpen, setIsQueueOpen, isLyricsOpen, setIsLyricsOpen } = usePlayer();
  const { toastMessage, toastType } = useToast();
  const { theme } = useTheme();
  const [isMinimized, setIsMinimized] = useState(false);
  const lyricsCacheRef = useRef<Map<string, LyricsResult>>(new Map());

  useEffect(() => {
    if (!window.musicApi?.onWindowMinimizedChanged) return;
    return window.musicApi.onWindowMinimizedChanged((minState) => {
      setIsMinimized(minState);
    });
  }, []);

  // Lirik melayang di atas layar saat aplikasi diminimalkan & lagu sedang berputar
  useEffect(() => {
    const updateApi = window.musicApi?.updateFloatingLyrics;
    if (!updateApi) return;

    const hideOverlay = () => {
      updateApi({
        visible: false,
        title: '',
        artist: '',
        coverUrl: '',
        currentLine: '',
        nextLine: '',
        activeWords: 0,
        totalWords: 0,
        theme,
      });
    };

    const track = state.currentTrack;
    if (!isMinimized || state.status !== 'playing' || !track) {
      hideOverlay();
      return;
    }

    let cancelled = false;
    let intervalId: number | null = null;
    const sourceId = track.sourceId || track.id;
    const artistName = track.artists?.map((a) => a.name).join(', ') || 'Artis';
    const durSec = Math.round(state.durationSec || track.durationSec || 0);

    const startSyncLoop = (lyricsRes: LyricsResult, savedOffsetMs = 0) => {
      if (cancelled) return;
      if (!lyricsRes.available || !lyricsRes.hasTimestamps || lyricsRes.lines.length === 0) {
        // Fallback: tampilkan baris pertama lirik statis atau info lagu jika tidak bertimestamp
        const firstNonEmpty =
          lyricsRes.available && lyricsRes.text
            ? lyricsRes.text.split(/\r?\n/).find((l) => l.trim().length > 0) || track.title
            : track.title;
        updateApi({
          visible: true,
          title: track.title,
          artist: artistName,
          coverUrl: track.coverUrl || '',
          currentLine: firstNonEmpty,
          nextLine: '',
          activeWords: 0,
          totalWords: 0,
          theme,
        });
        return;
      }

      const pushTick = () => {
        const audioEl = document.querySelector('audio');
        const posMs =
          audioEl && Number.isFinite(audioEl.currentTime)
            ? audioEl.currentTime * 1000
            : state.positionSec * 1000;
        const effectiveMs = posMs + DEFAULT_VOCAL_LEAD_MS + savedOffsetMs;
        const idx = findActiveLyricIndex(lyricsRes.lines, effectiveMs);
        const lineObj = idx >= 0 ? lyricsRes.lines[idx] : lyricsRes.lines[0];
        const nextObj = idx >= 0 && idx + 1 < lyricsRes.lines.length ? lyricsRes.lines[idx + 1] : null;
        const lineText = lineObj?.text || '...';
        const words = lineText.trim().split(/\s+/).filter(Boolean);
        const activeWords =
          idx >= 0 && lineObj
            ? getActiveWordCount(lineText, lineObj.startMs, lineObj.endMs, effectiveMs)
            : 0;

        updateApi({
          visible: true,
          title: track.title,
          artist: artistName,
          coverUrl: track.coverUrl || '',
          currentLine: lineText,
          nextLine: nextObj?.text || '',
          activeWords,
          totalWords: words.length,
          theme,
        });
      };

      pushTick();
      intervalId = window.setInterval(pushTick, 80);
    };

    const loadOverlayLyrics = async () => {
      let savedOffsetMs = 0;
      try {
        if (window.musicApi?.dbGetCustomLyrics) {
          const saved = await window.musicApi.dbGetCustomLyrics(sourceId).catch(() => null);
          if (cancelled) return;
          if (saved && typeof saved.offsetMs === 'number') {
            savedOffsetMs = saved.offsetMs;
          }
          if (saved?.hasCustom && saved.lyrics?.available) {
            startSyncLoop(saved.lyrics, savedOffsetMs);
            return;
          }
        }
      } catch {
        // lanjutkan ke cache / fetch online
      }

      const cached = lyricsCacheRef.current.get(track.id);
      if (cached) {
        startSyncLoop(cached, savedOffsetMs);
      } else if (window.musicApi?.getLyrics) {
        window.musicApi
          .getLyrics(sourceId, track.title, artistName, durSec)
          .then((res) => {
            if (!cancelled && res) {
              if (lyricsCacheRef.current.size >= 30) {
                const firstKey = lyricsCacheRef.current.keys().next().value;
                if (firstKey) lyricsCacheRef.current.delete(firstKey);
              }
              lyricsCacheRef.current.set(track.id, res);
              startSyncLoop(res, savedOffsetMs);
            }
          })
          .catch(() => {
            if (!cancelled) hideOverlay();
          });
      }
    };

    void loadOverlayLyrics();

    return () => {
      cancelled = true;
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [isMinimized, state.status, state.currentTrack?.id, theme]);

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

      {/* Top Global Navigation Bar */}
      <TopNav />

      {/* Main Body (Library Sidebar + Content Panel) */}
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
