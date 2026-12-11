import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import * as fs from 'fs';
import { MusicSourceError, type MusicSourceErrorPayload } from '../shared/errors';
import { IPC_CHANNELS, type AppInfo, type LibraryChangeEvent, type SavedPlayback } from '../shared/ipc';
import type { MusicSource } from '../shared/source';
import type { LyricsResult, SourceMeta, Track } from '../shared/types';
import { MockSource } from './adapters/mock/mockSource';
import { YtMusicSource } from './adapters/ytmusic/ytmusicSource';
import { DatabaseService } from './db/database';
import { WhisperLyricsService } from './whisperLyrics';

declare const __COMMIT_HASH__: string;

export interface SourceManagerOptions {
  readonly isPackaged?: boolean;
  readonly defaultSource?: string;
  readonly envSource?: string;
}

export class SourceManager {
  private sources: Map<string, MusicSource> = new Map();
  private activeSourceId: string;
  private readonly isPackaged: boolean;

  constructor(options?: SourceManagerOptions) {
    let packaged = false;
    try {
      packaged = options?.isPackaged ?? (app ? app.isPackaged : process.env.NODE_ENV === 'production');
    } catch {
      packaged = options?.isPackaged ?? (process.env.NODE_ENV === 'production');
    }
    this.isPackaged = Boolean(packaged);

    const envSource = options?.envSource ?? process.env.MUSICK_SOURCE;

    // Sumber YouTube Music selalu terpasang sebagai sumber utama
    const ytmusic = new YtMusicSource();
    this.sources.set(ytmusic.id, ytmusic);

    // MockSource HANYA diizinkan jika sedang development (!isPackaged) ATAU jika env MUSICK_SOURCE=mock
    const allowMock = !this.isPackaged || envSource === 'mock';
    if (allowMock) {
      const mock = new MockSource();
      this.sources.set(mock.id, mock);
    }

    // Default sumber bawaan rilis HARUS ytmusic! Dilarang fallback diam-diam ke MockSource.
    if (envSource === 'mock' && allowMock) {
      this.activeSourceId = 'mock';
    } else if (options?.defaultSource && this.sources.has(options.defaultSource)) {
      this.activeSourceId = options.defaultSource;
    } else {
      this.activeSourceId = 'ytmusic';
    }
  }

  getActiveSource(): MusicSource {
    const source = this.sources.get(this.activeSourceId);
    if (!source) {
      throw new MusicSourceError('UNAVAILABLE', `Sumber '${this.activeSourceId}' tidak ditemukan`);
    }
    return source;
  }

  setActiveSource(id: string): void {
    if (this.isPackaged && id === 'mock' && process.env.MUSICK_SOURCE !== 'mock') {
      throw new MusicSourceError('UNAVAILABLE', 'Sumber Mock dinonaktifkan pada build rilis');
    }
    if (!this.sources.has(id)) {
      throw new MusicSourceError('UNAVAILABLE', `Sumber '${id}' tidak valid atau tidak terpasang`);
    }
    this.activeSourceId = id;
  }

  listSources(): SourceMeta[] {
    return Array.from(this.sources.values()).map((s) => ({
      id: s.id,
      name: s.name,
    }));
  }
}

export function registerIpcHandlers(
  sourceManager: SourceManager,
  dbService?: DatabaseService,
  updateBlocker?: (isPlaying: boolean) => { active: boolean; blockerId: number | null; settingEnabled: boolean },
  getBlockerStatus?: () => { active: boolean; blockerId: number | null; settingEnabled: boolean }
): void {
  const whisperLyrics = new WhisperLyricsService(sourceManager);

  // Helper pembungkus untuk serialisasi error IPC
  const handleIpc = <TArgs extends unknown[], TReturn>(
    channel: string,
    handler: (...args: TArgs) => Promise<TReturn>
  ) => {
    ipcMain.handle(channel, async (_event, ...args: unknown[]) => {
      try {
        return { success: true, data: await handler(...(args as TArgs)) };
      } catch (err: unknown) {
        if (err instanceof MusicSourceError) {
          return { success: false, error: err.toJSON() };
        }
        const fallback: MusicSourceErrorPayload = {
          name: 'MusicSourceError',
          code: 'NETWORK',
          message: err instanceof Error ? err.message : 'Terjadi kesalahan sistem',
          retryable: false,
        };
        return { success: false, error: fallback };
      }
    });
  };

  handleIpc(IPC_CHANNELS.SEARCH, async (query: string, filter?: string) => {
    return sourceManager.getActiveSource().search(query, filter);
  });

  handleIpc(IPC_CHANNELS.GET_TRACK, async (sourceId: string) => {
    return sourceManager.getActiveSource().getTrack(sourceId);
  });

  handleIpc(IPC_CHANNELS.GET_ARTIST, async (sourceId: string) => {
    return sourceManager.getActiveSource().getArtist(sourceId);
  });

  handleIpc(IPC_CHANNELS.GET_ALBUM, async (sourceId: string) => {
    return sourceManager.getActiveSource().getAlbum(sourceId);
  });

  handleIpc(IPC_CHANNELS.GET_LYRICS, async (sourceId: string, title?: string, artist?: string, durationSec?: number) => {
    const active = sourceManager.getActiveSource();
    if (active && 'getLyrics' in active && typeof (active as any).getLyrics === 'function') {
      return (active as any).getLyrics(sourceId, title, artist, durationSec);
    }
    return { available: false, hasTimestamps: false, lines: [], text: '', source: null };
  });

  handleIpc(IPC_CHANNELS.GENERATE_AI_LYRICS, async (sourceId: string) => {
    const res = await whisperLyrics.generateLyrics(sourceId);
    if (res.available) {
      dbService?.saveCustomLyrics(sourceId, res);
    }
    return res;
  });

  handleIpc(IPC_CHANNELS.SEARCH_LYRICS, async (query: string) => {
    const active = sourceManager.getActiveSource();
    if (active && 'searchLyricsCandidates' in active && typeof (active as any).searchLyricsCandidates === 'function') {
      return (active as any).searchLyricsCandidates(query);
    }
    return [];
  });

  handleIpc(IPC_CHANNELS.DB_GET_CUSTOM_LYRICS, async (sourceId: string) => {
    return dbService?.getTrackLyrics(sourceId) ?? null;
  });

  handleIpc(IPC_CHANNELS.DB_SAVE_CUSTOM_LYRICS, async (sourceId: string, lyrics: LyricsResult, offsetMs?: number) => {
    dbService?.saveCustomLyrics(sourceId, lyrics, offsetMs);
  });

  handleIpc(IPC_CHANNELS.DB_SAVE_LYRICS_OFFSET, async (sourceId: string, offsetMs: number) => {
    dbService?.saveLyricsOffset(sourceId, offsetMs);
  });

  handleIpc(IPC_CHANNELS.DB_DELETE_CUSTOM_LYRICS, async (sourceId: string) => {
    dbService?.deleteCustomLyrics(sourceId);
  });

  handleIpc(IPC_CHANNELS.GET_RELATED_TRACKS, async (sourceId: string) => {
    const active = sourceManager.getActiveSource();
    if (active && 'getRelatedTracks' in active && typeof (active as any).getRelatedTracks === 'function') {
      return (active as any).getRelatedTracks(sourceId);
    }
    return [];
  });

  handleIpc(IPC_CHANNELS.RESOLVE_STREAM, async (sourceId: string, options?: { bypassCache?: boolean }) => {
    return sourceManager.getActiveSource().resolveStream(sourceId, options);
  });

  handleIpc(IPC_CHANNELS.PREFETCH_STREAM, async (sourceId: string) => {
    if (process.env.MUSICK_DISABLE_PREFETCH === '1' || process.env.MUSICK_DISABLE_PREFETCH === 'true') {
      return null;
    }
    const active = sourceManager.getActiveSource();
    if (active && 'prefetchStream' in active && typeof (active as any).prefetchStream === 'function') {
      return (active as any).prefetchStream(sourceId);
    }
    return null;
  });

  handleIpc(IPC_CHANNELS.CLEAR_STREAM_CACHE, async () => {
    if (!process.env.MUSICK_TEST_HARNESS) {
      return false;
    }
    const active = sourceManager.getActiveSource();
    if (active && 'clearStreamCache' in active && typeof (active as any).clearStreamCache === 'function') {
      (active as any).clearStreamCache();
    }
    return true;
  });

  handleIpc(IPC_CHANNELS.GET_ACTIVE_SOURCE, async () => {
    return sourceManager.getActiveSource().id;
  });

  handleIpc(IPC_CHANNELS.SET_ACTIVE_SOURCE, async (sourceId: string) => {
    sourceManager.setActiveSource(sourceId);
  });

  handleIpc(IPC_CHANNELS.LIST_SOURCES, async () => {
    return sourceManager.listSources();
  });

  handleIpc(IPC_CHANNELS.GET_APP_INFO, async (): Promise<AppInfo> => {
    let ver = '0.2.16';
    try {
      ver = app.getVersion();
    } catch {
      ver = '0.2.16';
    }
    let dataPath = '';
    try {
      dataPath = app.getPath('userData');
    } catch {}
    return {
      version: ver,
      commitHash: (typeof __COMMIT_HASH__ !== 'undefined' ? __COMMIT_HASH__ : process.env.COMMIT_HASH) || 'unknown',
      userDataPath: dataPath,
    };
  });

  // Handler Persistensi Database SQLite (node:sqlite)
  handleIpc(IPC_CHANNELS.DB_GET_SETTING, async (key: string) => {
    return dbService ? dbService.getSetting(key) : null;
  });

  handleIpc(IPC_CHANNELS.DB_SET_SETTING, async (key: string, value: string) => {
    if (dbService) dbService.setSetting(key, value);
    if (key === 'keepPlayingOnScreenOff' && updateBlocker) {
      updateBlocker(undefined as any);
    }
  });

  handleIpc(IPC_CHANNELS.DB_SAVE_PLAYBACK, async (state: SavedPlayback) => {
    if (dbService) dbService.savePlaybackState(state);
  });

  handleIpc(IPC_CHANNELS.DB_GET_PLAYBACK, async () => {
    return dbService ? dbService.getPlaybackState() : null;
  });

  handleIpc(IPC_CHANNELS.DB_SAVE_QUEUE, async (tracks: Track[]) => {
    if (dbService) dbService.saveQueue(tracks);
  });

  handleIpc(IPC_CHANNELS.DB_GET_QUEUE, async () => {
    return dbService ? dbService.getQueue() : [];
  });

  handleIpc(IPC_CHANNELS.DB_ADD_HISTORY, async (track: Track) => {
    if (dbService) dbService.addHistory(track);
  });

  handleIpc(IPC_CHANNELS.DB_GET_HISTORY, async (limit?: number) => {
    return dbService ? dbService.getHistory(limit) : [];
  });

  handleIpc(IPC_CHANNELS.DB_CLEAR_ALL_HISTORY, async () => {
    return dbService ? dbService.clearAllHistory() : { playbackCleared: 0, searchCleared: 0 };
  });

  handleIpc(IPC_CHANNELS.POWER_SET_PLAYBACK_ACTIVE, async (isPlaying: boolean) => {
    if (updateBlocker) {
      updateBlocker(isPlaying);
    }
  });

  handleIpc(IPC_CHANNELS.POWER_GET_BLOCKER_STATUS, async () => {
    if (getBlockerStatus) {
      return getBlockerStatus();
    }
    return { active: false, blockerId: null, settingEnabled: true };
  });

  // Helper penyiaran event perubahan perpustakaan ke seluruh jendela renderer
  const broadcastLibrary = (event: LibraryChangeEvent) => {
    try {
      const windows = BrowserWindow.getAllWindows();
      for (const win of windows) {
        if (!win.isDestroyed()) {
          win.webContents.send(IPC_CHANNELS.LIBRARY_CHANGED, event);
        }
      }
    } catch (err) {
      console.warn('[IPC] Gagal menyiarkan library:changed:', err);
    }
  };

  // Handler Liked Songs & Playlist Core (M2.1)
  handleIpc(IPC_CHANNELS.DB_TOGGLE_LIKE_TRACK, async (track: Track) => {
    if (!dbService) return false;
    const isLiked = dbService.toggleLikeTrack(track);
    broadcastLibrary({ type: 'like', trackId: track.id, isLiked, track });
    return isLiked;
  });

  handleIpc(IPC_CHANNELS.DB_IS_TRACK_LIKED, async (trackId: string) => {
    return dbService ? dbService.isTrackLiked(trackId) : false;
  });

  handleIpc(IPC_CHANNELS.DB_GET_LIKED_TRACKS, async () => {
    return dbService ? dbService.getLikedTracks() : [];
  });

  handleIpc(IPC_CHANNELS.DB_CREATE_PLAYLIST, async (name: string, description?: string) => {
    if (!dbService) throw new Error('Database tidak tersedia');
    const playlist = dbService.createPlaylist(name, description);
    broadcastLibrary({ type: 'playlist_created', playlist });
    return playlist;
  });

  handleIpc(IPC_CHANNELS.DB_GET_PLAYLISTS, async () => {
    return dbService ? dbService.getPlaylists() : [];
  });

  handleIpc(IPC_CHANNELS.DB_GET_PLAYLIST, async (playlistId: number) => {
    return dbService ? dbService.getPlaylist(playlistId) : null;
  });

  handleIpc(IPC_CHANNELS.DB_RENAME_PLAYLIST, async (playlistId: number, name: string) => {
    if (!dbService) throw new Error('Database tidak tersedia');
    dbService.renamePlaylist(playlistId, name);
    broadcastLibrary({ type: 'playlist_renamed', playlistId, name });
  });

  handleIpc(IPC_CHANNELS.DB_ADD_TRACK_TO_PLAYLIST, async (playlistId: number, track: Track) => {
    if (!dbService) throw new Error('Database tidak tersedia');
    const result = dbService.addTrackToPlaylist(playlistId, track);
    const count = dbService.getPlaylistTrackCount(playlistId);
    broadcastLibrary({ type: 'playlist_tracks_changed', playlistId, trackCount: count });
    return result;
  });

  handleIpc(IPC_CHANNELS.DB_REMOVE_TRACK_FROM_PLAYLIST, async (playlistTrackId: number, playlistId?: number) => {
    if (!dbService) return;
    const resolvedPlId = dbService.removeTrackFromPlaylist(playlistTrackId) || playlistId || 0;
    const count = resolvedPlId > 0 ? dbService.getPlaylistTrackCount(resolvedPlId) : 0;
    broadcastLibrary({ type: 'playlist_tracks_changed', playlistId: resolvedPlId, trackCount: count });
  });

  handleIpc(IPC_CHANNELS.DB_REORDER_PLAYLIST_TRACKS, async (playlistId: number, trackIdsInOrder: number[]) => {
    if (!dbService) throw new Error('Database tidak tersedia');
    dbService.reorderPlaylistTracks(playlistId, trackIdsInOrder);
    broadcastLibrary({ type: 'playlist_tracks_changed', playlistId });
  });

  handleIpc(IPC_CHANNELS.DB_REORDER_QUEUE, async (fromIndex: number, toIndex: number) => {
    if (!dbService) throw new Error('Database tidak tersedia');
    dbService.reorderQueue(fromIndex, toIndex);
  });

  handleIpc(
    IPC_CHANNELS.DB_CREATE_PLAYLIST_WITH_TRACK,
    async (name: string, description: string | undefined, track: Track) => {
      if (!dbService) throw new Error('Database tidak tersedia');
      const res = dbService.createPlaylistWithTrack(name, description, track);
      broadcastLibrary({ type: 'playlist_created', playlist: res.playlist });
      broadcastLibrary({
        type: 'playlist_tracks_changed',
        playlistId: res.playlist.id,
        trackCount: 1,
      });
      return res;
    }
  );

  handleIpc(IPC_CHANNELS.DB_DELETE_PLAYLIST, async (playlistId: number) => {
    if (!dbService) return;
    dbService.deletePlaylist(playlistId);
    broadcastLibrary({ type: 'playlist_deleted', playlistId });
  });

  // Handler Cadangkan & Pulihkan (M2.3)
  handleIpc(IPC_CHANNELS.BACKUP_EXPORT, async (includeHistory = false, targetPath?: string) => {
    if (!dbService) throw new Error('Database tidak tersedia');
    const backup = dbService.exportLibraryBackup(Boolean(includeHistory));

    if (targetPath) {
      fs.writeFileSync(targetPath, JSON.stringify(backup, null, 2), 'utf-8');
      return { success: true, filePath: targetPath, data: backup };
    }

    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    if (win) {
      const dateStr = new Date().toISOString().slice(0, 10);
      const defaultName = `musick-cadangan-${dateStr}.json`;
      const saveRes = await dialog.showSaveDialog(win, {
        title: 'Ekspor Cadangan Perpustakaan',
        defaultPath: defaultName,
        filters: [{ name: 'Berkas JSON (*.json)', extensions: ['json'] }],
      });

      if (saveRes.canceled || !saveRes.filePath) {
        return { success: false, canceled: true };
      }

      fs.writeFileSync(saveRes.filePath, JSON.stringify(backup, null, 2), 'utf-8');
      return { success: true, filePath: saveRes.filePath, data: backup };
    }

    return { success: true, data: backup };
  });

  handleIpc(IPC_CHANNELS.BACKUP_VALIDATE, async (rawJson: string) => {
    return DatabaseService.validateBackupJson(rawJson);
  });

  handleIpc(IPC_CHANNELS.BACKUP_RESTORE, async (backupData: any, mode: 'merge' | 'replace') => {
    if (!dbService) throw new Error('Database tidak tersedia');
    const res = dbService.restoreLibraryBackup(backupData, mode || 'merge');
    broadcastLibrary({ type: 'library_restored', summary: res });
    return res;
  });
}
