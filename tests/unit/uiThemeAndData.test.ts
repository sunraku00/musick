import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseService } from '../../src/main/db/database';
import { normalizeTheme } from '../../src/renderer/contexts/ThemeContext';
import type { Track } from '../../src/shared/types';

const sampleTrack: Track = {
  id: 'ytmusic:abc12345678',
  source: 'ytmusic',
  sourceId: 'abc12345678',
  title: 'Separuh Nafas',
  artists: [{ id: 'ytmusic:art1', name: 'Dewa 19' }],
  durationSec: 224,
  isAvailable: true,
};

describe('UI Redesign TDD — Persistensi Tema & Integritas Data (Langkah C.1 & C.2)', () => {
  let tmpDir: string;
  let dbPath: string;
  let db: DatabaseService;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musick-theme-test-'));
    dbPath = path.join(tmpDir, 'musick.db');
    db = new DatabaseService(dbPath);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('normalizeTheme mengembalikan dark sebagai tema bawaan untuk null, undefined, atau string kosong', () => {
    expect(normalizeTheme(null)).toBe('dark');
    expect(normalizeTheme(undefined)).toBe('dark');
    expect(normalizeTheme('')).toBe('dark');
  });

  it('normalizeTheme mengembalikan light dan dark untuk nilai yang valid', () => {
    expect(normalizeTheme('light')).toBe('light');
    expect(normalizeTheme('dark')).toBe('dark');
  });

  it('normalizeTheme mengembalikan bawaan dark untuk nilai tidak valid (neon, system, angka, objek)', () => {
    expect(normalizeTheme('neon')).toBe('dark');
    expect(normalizeTheme('system')).toBe('dark');
    expect(normalizeTheme('LIGHT')).toBe('dark');
    expect(normalizeTheme(123)).toBe('dark');
    expect(normalizeTheme({})).toBe('dark');
  });

  it('DatabaseService mengembalikan null saat settings.theme belum pernah disimpan sehingga aplikasi memakai bawaan dark', () => {
    const raw = db.getSetting('theme');
    expect(raw).toBeNull();
    expect(normalizeTheme(raw)).toBe('dark');
  });

  it('DatabaseService menyimpan dan memuat settings.theme (light/dark) lintas buka-tutup koneksi tanpa migrasi skema baru', () => {
    db.setSetting('theme', 'light');
    expect(db.getSetting('theme')).toBe('light');

    db.close();
    const reopened = new DatabaseService(dbPath);
    try {
      expect(reopened.getSetting('theme')).toBe('light');
      reopened.setSetting('theme', 'dark');
      expect(reopened.getSetting('theme')).toBe('dark');
    } finally {
      reopened.close();
    }
  });

  it('clearAllHistory (Hapus Riwayat) menghapus riwayat putar dan pencarian tetapi TIDAK menghapus settings.theme', () => {
    db.setSetting('theme', 'light');
    db.addHistory(sampleTrack);
    db.addSearchHistory('dewa 19');

    expect(db.getHistory().length).toBe(1);
    expect(db.getSearchHistory().length).toBe(1);

    const cleared = db.clearAllHistory();
    expect(cleared.playbackCleared).toBe(1);
    expect(cleared.searchCleared).toBe(1);
    expect(db.getHistory().length).toBe(0);
    expect(db.getSearchHistory().length).toBe(0);

    // settings.theme wajib tetap utuh setelah Hapus Riwayat + VACUUM
    expect(db.getSetting('theme')).toBe('light');
  });

  it('exportLibraryBackup JSON v1 menjaga format versi 1 tetap kompatibel mundur', () => {
    db.setSetting('theme', 'light');
    db.toggleLikeTrack(sampleTrack);
    const pl = db.createPlaylist('Lari Pagi', 'Playlist olahraga');
    db.addTrackToPlaylist(pl.id, sampleTrack);

    const backup = db.exportLibraryBackup(false);
    expect(backup.format_version).toBe(1);
    expect(backup.playlists).toHaveLength(1);
    expect(backup.liked_tracks).toHaveLength(1);

    const validated = DatabaseService.validateBackupJson(JSON.stringify(backup));
    expect(validated.valid).toBe(true);
  });

  it('restoreLibraryBackup mode merge maupun replace pada cadangan lama tanpa tema aman dan tidak menimpa settings.theme', () => {
    db.setSetting('theme', 'light');

    const legacyBackupV1WithoutTheme = JSON.stringify({
      format_version: 1,
      exported_at: '2026-11-20T00:00:00.000Z',
      playlists: [
        {
          name: 'Cadangan Lama',
          description: 'Dari versi sebelum fitur tema',
          tracks: [sampleTrack],
        },
      ],
      liked_tracks: [sampleTrack],
    });

    const check = DatabaseService.validateBackupJson(legacyBackupV1WithoutTheme);
    expect(check.valid).toBe(true);

    db.restoreLibraryBackup(check.data, 'merge');
    expect(db.getSetting('theme')).toBe('light');
    expect(db.getPlaylists().some((p) => p.name === 'Cadangan Lama')).toBe(true);

    db.restoreLibraryBackup(check.data, 'replace');
    expect(db.getSetting('theme')).toBe('light');
    expect(db.getPlaylists()).toHaveLength(1);
  });
});
