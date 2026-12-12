import React, { createContext, useCallback, useContext, useState } from 'react';

export type PageId = 'home' | 'search' | 'settings' | 'artist' | 'album' | 'liked-songs' | 'playlist';

interface NavEntry {
  page: PageId;
  artistId: string | null;
  albumId: string | null;
  playlistId: number | null;
}

interface NavigationContextValue {
  currentPage: PageId;
  navigateTo: (page: PageId) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedArtistId: string | null;
  selectedAlbumId: string | null;
  selectedPlaylistId: number | null;
  navigateToArtist: (artistId: string) => void;
  navigateToAlbum: (albumId: string) => void;
  navigateToPlaylist: (playlistId: number) => void;
  canGoBack: boolean;
  canGoForward: boolean;
  goBack: () => void;
  goForward: () => void;
  playlistRefreshKey: number;
  triggerPlaylistRefresh: () => void;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

const INITIAL_ENTRY: NavEntry = {
  page: 'search',
  artistId: null,
  albumId: null,
  playlistId: null,
};

export const NavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [history, setHistory] = useState<NavEntry[]>([INITIAL_ENTRY]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [playlistRefreshKey, setPlaylistRefreshKey] = useState<number>(0);

  const current = history[historyIndex] ?? INITIAL_ENTRY;

  const pushEntry = useCallback(
    (entry: NavEntry) => {
      setHistory((prev) => {
        const head = prev.slice(0, historyIndex + 1);
        const last = head[head.length - 1];
        if (
          last &&
          last.page === entry.page &&
          last.artistId === entry.artistId &&
          last.albumId === entry.albumId &&
          last.playlistId === entry.playlistId
        ) {
          return prev;
        }
        const next = [...head, entry];
        setHistoryIndex(next.length - 1);
        return next;
      });
    },
    [historyIndex]
  );

  const navigateTo = useCallback(
    (page: PageId) => {
      pushEntry({ page, artistId: null, albumId: null, playlistId: null });
    },
    [pushEntry]
  );

  const navigateToArtist = useCallback(
    (artistId: string) => {
      pushEntry({ page: 'artist', artistId, albumId: null, playlistId: null });
    },
    [pushEntry]
  );

  const navigateToAlbum = useCallback(
    (albumId: string) => {
      pushEntry({ page: 'album', artistId: null, albumId, playlistId: null });
    },
    [pushEntry]
  );

  const navigateToPlaylist = useCallback(
    (playlistId: number) => {
      pushEntry({ page: 'playlist', artistId: null, albumId: null, playlistId });
    },
    [pushEntry]
  );

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  const goBack = useCallback(() => {
    setHistoryIndex((idx) => (idx > 0 ? idx - 1 : idx));
  }, []);

  const goForward = useCallback(() => {
    setHistoryIndex((idx) => (idx < history.length - 1 ? idx + 1 : idx));
  }, [history.length]);

  const triggerPlaylistRefresh = () => {
    setPlaylistRefreshKey((prev) => prev + 1);
  };

  return (
    <NavigationContext.Provider
      value={{
        currentPage: current.page,
        navigateTo,
        searchQuery,
        setSearchQuery,
        selectedArtistId: current.artistId,
        selectedAlbumId: current.albumId,
        selectedPlaylistId: current.playlistId,
        navigateToArtist,
        navigateToAlbum,
        navigateToPlaylist,
        canGoBack,
        canGoForward,
        goBack,
        goForward,
        playlistRefreshKey,
        triggerPlaylistRefresh,
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
};

export const useNavigation = (): NavigationContextValue => {
  const context = useContext(NavigationContext);
  if (!context) {
    throw new Error('useNavigation harus digunakan di dalam NavigationProvider');
  }
  return context;
};
