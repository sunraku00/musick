import { contextBridge, ipcRenderer } from 'electron';
import { MusicSourceError, type MusicSourceErrorPayload } from '../shared/errors';
import { IPC_CHANNELS, type AppInfo, type ClearHistoryResult, type LibraryChangeEvent, type MusicApi, type PowerBlockerStatus, type SavedPlayback } from '../shared/ipc';
import type { Album, Artist, FloatingLyricsPayload, LyricsCandidate, LyricsResult, Playlist, PlaylistDetails, SavedTrackLyrics, SearchResult, SourceMeta, StreamInfo, Track } from '../shared/types';

interface IpcResult<T> {
  success: boolean;
  data?: T;
  error?: MusicSourceErrorPayload;
}

async function invokeIpc<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>;
  if (!result.success) {
    if (result.error) {
      throw MusicSourceError.fromJSON(result.error);
    }
    throw new MusicSourceError('NETWORK', 'Permintaan IPC gagal');
  }
  return result.data as T;
}

const isTestHarness = (() => {
  try {
    return Boolean(process.env.MUSICK_TEST_HARNESS);
  } catch {
    return false;
  }
})();

const api: MusicApi = {
  isTestHarness,
  search: (query: string, filter?: string): Promise<SearchResult> => {
    return invokeIpc<SearchResult>(IPC_CHANNELS.SEARCH, query, filter);
  },
  getTrack: (sourceId: string): Promise<Track> => {
    return invokeIpc<Track>(IPC_CHANNELS.GET_TRACK, sourceId);
  },
  getArtist: (sourceId: string): Promise<Artist> => {
    return invokeIpc<Artist>(IPC_CHANNELS.GET_ARTIST, sourceId);
  },
  getAlbum: (sourceId: string): Promise<Album> => {
    return invokeIpc<Album>(IPC_CHANNELS.GET_ALBUM, sourceId);
  },
  getLyrics: (sourceId: string, title?: string, artist?: string, durationSec?: number): Promise<LyricsResult> => {
    return invokeIpc<LyricsResult>(IPC_CHANNELS.GET_LYRICS, sourceId, title, artist, durationSec);
  },
  generateAiLyrics: (sourceId: string): Promise<LyricsResult> => {
    return invokeIpc<LyricsResult>(IPC_CHANNELS.GENERATE_AI_LYRICS, sourceId);
  },
  searchLyricsCandidates: (query: string): Promise<LyricsCandidate[]> => {
    return invokeIpc<LyricsCandidate[]>(IPC_CHANNELS.SEARCH_LYRICS, query);
  },
  getRelatedTracks: (sourceId: string): Promise<Track[]> => {
    return invokeIpc<Track[]>(IPC_CHANNELS.GET_RELATED_TRACKS, sourceId);
  },
  dbGetCustomLyrics: (sourceId: string): Promise<SavedTrackLyrics | null> => {
    return invokeIpc<SavedTrackLyrics | null>(IPC_CHANNELS.DB_GET_CUSTOM_LYRICS, sourceId);
  },
  dbSaveCustomLyrics: (sourceId: string, lyrics: LyricsResult, offsetMs?: number): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_SAVE_CUSTOM_LYRICS, sourceId, lyrics, offsetMs);
  },
  dbSaveLyricsOffset: (sourceId: string, offsetMs: number): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_SAVE_LYRICS_OFFSET, sourceId, offsetMs);
  },
  dbDeleteCustomLyrics: (sourceId: string): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_DELETE_CUSTOM_LYRICS, sourceId);
  },
  resolveStream: (sourceId: string, options?: { bypassCache?: boolean }): Promise<StreamInfo> => {
    return invokeIpc<StreamInfo>(IPC_CHANNELS.RESOLVE_STREAM, sourceId, options);
  },
  prefetchStream: (sourceId: string): Promise<StreamInfo | null> => {
    return invokeIpc<StreamInfo | null>(IPC_CHANNELS.PREFETCH_STREAM, sourceId);
  },
  clearStreamCache: (): Promise<boolean> => {
    return invokeIpc<boolean>(IPC_CHANNELS.CLEAR_STREAM_CACHE);
  },
  getActiveSource: (): Promise<string> => {
    return invokeIpc<string>(IPC_CHANNELS.GET_ACTIVE_SOURCE);
  },
  setActiveSource: (sourceId: string): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.SET_ACTIVE_SOURCE, sourceId);
  },
  listSources: (): Promise<SourceMeta[]> => {
    return invokeIpc<SourceMeta[]>(IPC_CHANNELS.LIST_SOURCES);
  },
  getAppInfo: (): Promise<AppInfo> => {
    return invokeIpc<AppInfo>(IPC_CHANNELS.GET_APP_INFO);
  },
  dbGetSetting: (key: string): Promise<string | null> => {
    return invokeIpc<string | null>(IPC_CHANNELS.DB_GET_SETTING, key);
  },
  dbSetSetting: (key: string, value: string): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_SET_SETTING, key, value);
  },
  dbSavePlayback: (state: SavedPlayback): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_SAVE_PLAYBACK, state);
  },
  dbGetPlayback: (): Promise<SavedPlayback | null> => {
    return invokeIpc<SavedPlayback | null>(IPC_CHANNELS.DB_GET_PLAYBACK);
  },
  dbSaveQueue: (tracks: Track[]): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_SAVE_QUEUE, tracks);
  },
  dbGetQueue: (): Promise<Track[]> => {
    return invokeIpc<Track[]>(IPC_CHANNELS.DB_GET_QUEUE);
  },
  dbAddHistory: (track: Track): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_ADD_HISTORY, track);
  },
  dbGetHistory: (limit?: number): Promise<Track[]> => {
    return invokeIpc<Track[]>(IPC_CHANNELS.DB_GET_HISTORY, limit);
  },
  dbClearAllHistory: (): Promise<ClearHistoryResult> => {
    return invokeIpc<ClearHistoryResult>(IPC_CHANNELS.DB_CLEAR_ALL_HISTORY);
  },
  setPowerSaveBlocker: (isPlaying: boolean): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.POWER_SET_PLAYBACK_ACTIVE, isPlaying);
  },
  getPowerSaveBlockerStatus: (): Promise<PowerBlockerStatus> => {
    return invokeIpc<PowerBlockerStatus>(IPC_CHANNELS.POWER_GET_BLOCKER_STATUS);
  },
  dbToggleLikeTrack: (track: Track): Promise<boolean> => {
    return invokeIpc<boolean>(IPC_CHANNELS.DB_TOGGLE_LIKE_TRACK, track);
  },
  dbIsTrackLiked: (trackId: string): Promise<boolean> => {
    return invokeIpc<boolean>(IPC_CHANNELS.DB_IS_TRACK_LIKED, trackId);
  },
  dbGetLikedTracks: (): Promise<Track[]> => {
    return invokeIpc<Track[]>(IPC_CHANNELS.DB_GET_LIKED_TRACKS);
  },
  dbCreatePlaylist: (name: string, description?: string): Promise<Playlist> => {
    return invokeIpc<Playlist>(IPC_CHANNELS.DB_CREATE_PLAYLIST, name, description);
  },
  dbGetPlaylists: (): Promise<Playlist[]> => {
    return invokeIpc<Playlist[]>(IPC_CHANNELS.DB_GET_PLAYLISTS);
  },
  dbGetPlaylist: (playlistId: number): Promise<PlaylistDetails | null> => {
    return invokeIpc<PlaylistDetails | null>(IPC_CHANNELS.DB_GET_PLAYLIST, playlistId);
  },
  dbAddTrackToPlaylist: (playlistId: number, track: Track): Promise<{ added: boolean; isDuplicate: boolean; playlistTrackId: number }> => {
    return invokeIpc<{ added: boolean; isDuplicate: boolean; playlistTrackId: number }>(IPC_CHANNELS.DB_ADD_TRACK_TO_PLAYLIST, playlistId, track);
  },
  dbRemoveTrackFromPlaylist: (playlistTrackId: number, playlistId?: number): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_REMOVE_TRACK_FROM_PLAYLIST, playlistTrackId, playlistId);
  },
  dbDeletePlaylist: (playlistId: number): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_DELETE_PLAYLIST, playlistId);
  },
  dbRenamePlaylist: (playlistId: number, name: string): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_RENAME_PLAYLIST, playlistId, name);
  },
  dbReorderPlaylistTracks: (playlistId: number, trackIdsInOrder: number[]): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_REORDER_PLAYLIST_TRACKS, playlistId, trackIdsInOrder);
  },
  dbReorderQueue: (fromIndex: number, toIndex: number): Promise<void> => {
    return invokeIpc<void>(IPC_CHANNELS.DB_REORDER_QUEUE, fromIndex, toIndex);
  },
  dbCreatePlaylistWithTrack: (name: string, description: string | undefined, track: Track): Promise<{ playlist: Playlist; playlistTrackId: number }> => {
    return invokeIpc<{ playlist: Playlist; playlistTrackId: number }>(IPC_CHANNELS.DB_CREATE_PLAYLIST_WITH_TRACK, name, description, track);
  },
  backupExport: (includeHistory = false, targetPath?: string): Promise<{ success: boolean; canceled?: boolean; filePath?: string; data?: any }> => {
    return invokeIpc<{ success: boolean; canceled?: boolean; filePath?: string; data?: any }>(IPC_CHANNELS.BACKUP_EXPORT, includeHistory, targetPath);
  },
  backupValidate: (rawJson: string): Promise<{ valid: boolean; error?: string; summary?: any; data?: any }> => {
    return invokeIpc<{ valid: boolean; error?: string; summary?: any; data?: any }>(IPC_CHANNELS.BACKUP_VALIDATE, rawJson);
  },
  backupRestore: (backupData: any, mode: 'merge' | 'replace'): Promise<{ restoredPlaylists: number; restoredTracks: number }> => {
    return invokeIpc<{ restoredPlaylists: number; restoredTracks: number }>(IPC_CHANNELS.BACKUP_RESTORE, backupData, mode);
  },
  onLibraryChanged: (callback: (event: LibraryChangeEvent) => void): (() => void) => {
    const handler = (_e: unknown, event: LibraryChangeEvent) => callback(event);
    ipcRenderer.on(IPC_CHANNELS.LIBRARY_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.LIBRARY_CHANGED, handler);
  },
  onSuspend: (callback: () => void): (() => void) => {
    const handler = () => callback();
    ipcRenderer.on('power:suspend', handler);
    return () => ipcRenderer.removeListener('power:suspend', handler);
  },
  onResume: (callback: () => void): (() => void) => {
    const handler = () => callback();
    ipcRenderer.on('power:resume', handler);
    return () => ipcRenderer.removeListener('power:resume', handler);
  },
  updateFloatingLyrics: (payload: FloatingLyricsPayload): void => {
    ipcRenderer.send(IPC_CHANNELS.OVERLAY_LYRICS_UPDATE, payload);
  },
  onFloatingLyricsData: (callback: (payload: FloatingLyricsPayload) => void): (() => void) => {
    const handler = (_e: unknown, payload: FloatingLyricsPayload) => callback(payload);
    ipcRenderer.on(IPC_CHANNELS.OVERLAY_LYRICS_DATA, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.OVERLAY_LYRICS_DATA, handler);
  },
  onWindowMinimizedChanged: (callback: (isMinimized: boolean) => void): (() => void) => {
    const handler = (_e: unknown, isMinimized: boolean) => callback(isMinimized);
    ipcRenderer.on(IPC_CHANNELS.WINDOW_MINIMIZED_CHANGED, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.WINDOW_MINIMIZED_CHANGED, handler);
  },
};

// Ekspos secara aman lewat contextBridge (contextIsolation: true)
contextBridge.exposeInMainWorld('musicApi', api);
