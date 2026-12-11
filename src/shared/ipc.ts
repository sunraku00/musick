import type { Album, Artist, FloatingLyricsPayload, LyricsCandidate, LyricsResult, Playlist, PlaylistDetails, SavedTrackLyrics, SearchResult, SourceMeta, StreamInfo, Track } from './types';

export const IPC_CHANNELS = {
  SEARCH: 'music:search',
  GET_TRACK: 'music:get-track',
  GET_ARTIST: 'music:get-artist',
  GET_ALBUM: 'music:get-album',
  GET_LYRICS: 'music:get-lyrics',
  GENERATE_AI_LYRICS: 'music:generate-ai-lyrics',
  SEARCH_LYRICS: 'music:search-lyrics',
  GET_RELATED_TRACKS: 'music:get-related-tracks',
  DB_GET_CUSTOM_LYRICS: 'db:get-custom-lyrics',
  DB_SAVE_CUSTOM_LYRICS: 'db:save-custom-lyrics',
  DB_SAVE_LYRICS_OFFSET: 'db:save-lyrics-offset',
  DB_DELETE_CUSTOM_LYRICS: 'db:delete-custom-lyrics',
  RESOLVE_STREAM: 'music:resolve-stream',
  PREFETCH_STREAM: 'music:prefetch-stream',
  CLEAR_STREAM_CACHE: 'music:clear-stream-cache',
  GET_ACTIVE_SOURCE: 'music:get-active-source',
  SET_ACTIVE_SOURCE: 'music:set-active-source',
  LIST_SOURCES: 'music:list-sources',
  GET_APP_INFO: 'app:get-info',
  DB_GET_SETTING: 'db:get-setting',
  DB_SET_SETTING: 'db:set-setting',
  DB_SAVE_PLAYBACK: 'db:save-playback',
  DB_GET_PLAYBACK: 'db:get-playback',
  DB_SAVE_QUEUE: 'db:save-queue',
  DB_GET_QUEUE: 'db:get-queue',
  DB_ADD_HISTORY: 'db:add-history',
  DB_GET_HISTORY: 'db:get-history',
  DB_CLEAR_ALL_HISTORY: 'db:clear-all-history',
  POWER_SET_PLAYBACK_ACTIVE: 'power:set-playback-active',
  POWER_GET_BLOCKER_STATUS: 'power:get-blocker-status',
  DB_TOGGLE_LIKE_TRACK: 'db:toggle-like-track',
  DB_IS_TRACK_LIKED: 'db:is-track-liked',
  DB_GET_LIKED_TRACKS: 'db:get-liked-tracks',
  DB_CREATE_PLAYLIST: 'db:create-playlist',
  DB_GET_PLAYLISTS: 'db:get-playlists',
  DB_GET_PLAYLIST: 'db:get-playlist',
  DB_ADD_TRACK_TO_PLAYLIST: 'db:add-track-to-playlist',
  DB_REMOVE_TRACK_FROM_PLAYLIST: 'db:remove-track-from-playlist',
  DB_DELETE_PLAYLIST: 'db:delete-playlist',
  DB_RENAME_PLAYLIST: 'db:rename-playlist',
  DB_REORDER_PLAYLIST_TRACKS: 'db:reorder-playlist-tracks',
  DB_REORDER_QUEUE: 'db:reorder-queue',
  DB_CREATE_PLAYLIST_WITH_TRACK: 'db:create-playlist-with-track',
  BACKUP_EXPORT: 'backup:export',
  BACKUP_VALIDATE: 'backup:validate',
  BACKUP_RESTORE: 'backup:restore',
  LIBRARY_CHANGED: 'library:changed',
  OVERLAY_LYRICS_UPDATE: 'overlay:lyrics-update',
  OVERLAY_LYRICS_DATA: 'overlay:lyrics-data',
  WINDOW_MINIMIZED_CHANGED: 'app:window-minimized-changed',
} as const;

export type LibraryChangeEvent =
  | { type: 'like'; trackId: string; isLiked: boolean; track?: Track }
  | { type: 'playlist_created'; playlist: Playlist }
  | { type: 'playlist_renamed'; playlistId: number; name: string }
  | { type: 'playlist_deleted'; playlistId: number }
  | { type: 'playlist_tracks_changed'; playlistId: number; trackCount?: number }
  | { type: 'library_restored'; summary: any };

export interface PowerBlockerStatus {
  readonly active: boolean;
  readonly blockerId: number | null;
  readonly settingEnabled: boolean;
}

export interface ClearHistoryResult {
  readonly playbackCleared: number;
  readonly searchCleared: number;
}

export interface AppInfo {
  readonly version: string;
  readonly commitHash: string;
  readonly userDataPath?: string;
}

export interface SavedPlayback {
  readonly currentTrack: Track | null;
  readonly positionSec: number;
  readonly paused: boolean;
  readonly volume: number;
  readonly isMuted: boolean;
}

export interface MusicApi {
  readonly isTestHarness?: boolean;
  search(query: string, filter?: string): Promise<SearchResult>;
  getTrack(sourceId: string): Promise<Track>;
  getArtist(sourceId: string): Promise<Artist>;
  getAlbum(sourceId: string): Promise<Album>;
  getLyrics(sourceId: string, title?: string, artist?: string, durationSec?: number): Promise<LyricsResult>;
  generateAiLyrics?(sourceId: string): Promise<LyricsResult>;
  searchLyricsCandidates?(query: string): Promise<LyricsCandidate[]>;
  getRelatedTracks?(sourceId: string): Promise<Track[]>;
  dbGetCustomLyrics?(sourceId: string): Promise<SavedTrackLyrics | null>;
  dbSaveCustomLyrics?(sourceId: string, lyrics: LyricsResult, offsetMs?: number): Promise<void>;
  dbSaveLyricsOffset?(sourceId: string, offsetMs: number): Promise<void>;
  dbDeleteCustomLyrics?(sourceId: string): Promise<void>;
  resolveStream(sourceId: string, options?: { bypassCache?: boolean }): Promise<StreamInfo>;
  prefetchStream?(sourceId: string): Promise<StreamInfo | null>;
  clearStreamCache?(): Promise<boolean>;
  getActiveSource(): Promise<string>;
  setActiveSource(sourceId: string): Promise<void>;
  listSources(): Promise<SourceMeta[]>;
  getAppInfo(): Promise<AppInfo>;
  dbGetSetting(key: string): Promise<string | null>;
  dbSetSetting(key: string, value: string): Promise<void>;
  dbSavePlayback(state: SavedPlayback): Promise<void>;
  dbGetPlayback(): Promise<SavedPlayback | null>;
  dbSaveQueue(tracks: Track[]): Promise<void>;
  dbGetQueue(): Promise<Track[]>;
  dbAddHistory(track: Track): Promise<void>;
  dbGetHistory(limit?: number): Promise<Track[]>;
  dbClearAllHistory(): Promise<ClearHistoryResult>;
  setPowerSaveBlocker(isPlaying: boolean): Promise<void>;
  getPowerSaveBlockerStatus(): Promise<PowerBlockerStatus>;
  dbToggleLikeTrack(track: Track): Promise<boolean>;
  dbIsTrackLiked(trackId: string): Promise<boolean>;
  dbGetLikedTracks(): Promise<Track[]>;
  dbCreatePlaylist(name: string, description?: string): Promise<Playlist>;
  dbGetPlaylists(): Promise<Playlist[]>;
  dbGetPlaylist(playlistId: number): Promise<PlaylistDetails | null>;
  dbAddTrackToPlaylist(playlistId: number, track: Track): Promise<{ added: boolean; isDuplicate: boolean; playlistTrackId: number }>;
  dbRemoveTrackFromPlaylist(playlistTrackId: number, playlistId?: number): Promise<void>;
  dbDeletePlaylist(playlistId: number): Promise<void>;
  dbRenamePlaylist(playlistId: number, name: string): Promise<void>;
  dbReorderPlaylistTracks(playlistId: number, trackIdsInOrder: number[]): Promise<void>;
  dbReorderQueue(fromIndex: number, toIndex: number): Promise<void>;
  dbCreatePlaylistWithTrack(name: string, description: string | undefined, track: Track): Promise<{ playlist: Playlist; playlistTrackId: number }>;
  backupExport(includeHistory?: boolean, targetPath?: string): Promise<{ success: boolean; canceled?: boolean; filePath?: string; data?: any }>;
  backupValidate(rawJson: string): Promise<{ valid: boolean; error?: string; summary?: any; data?: any }>;
  backupRestore(backupData: any, mode: 'merge' | 'replace'): Promise<{ restoredPlaylists: number; restoredTracks: number }>;
  onLibraryChanged(callback: (event: LibraryChangeEvent) => void): () => void;
  onSuspend(callback: () => void): () => void;
  onResume(callback: () => void): () => void;
  updateFloatingLyrics?(payload: FloatingLyricsPayload): void;
  onFloatingLyricsData?(callback: (payload: FloatingLyricsPayload) => void): () => void;
  onWindowMinimizedChanged?(callback: (isMinimized: boolean) => void): () => void;
}

declare global {
  interface Window {
    musicApi?: MusicApi;
  }
}
