import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { DatabaseService } from '../../src/main/db/database';
import type { Track } from '../../src/shared/types';

describe('Backup & Restore Library (M2.3)', () => {
  let tempDir: string;
  let dbPath: string;
  let dbService: DatabaseService;

  const sampleTrackA: Track = {
    id: 'ytmusic:track-a',
    source: 'ytmusic',
    sourceId: 'track-a',
    title: 'Lagu A',
    artists: [{ id: 'artist-a', name: 'Artis A' }],
    album: { id: 'album-a', title: 'Album A' },
    durationSec: 180,
    isAvailable: true,
  };

  const sampleTrackB: Track = {
    id: 'ytmusic:track-b',
    source: 'ytmusic',
    sourceId: 'track-b',
    title: 'Lagu B',
    artists: [{ id: 'artist-b', name: 'Artis B' }],
    durationSec: 220,
    isAvailable: true,
  };

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musick-backup-test-'));
    dbPath = path.join(tempDir, 'musick_test.db');
    dbService = new DatabaseService(dbPath);
  });

  afterEach(() => {
    try {
      dbService.close();
    } catch {}
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe('Validasi Cadangan JSON (DatabaseService.validateBackupJson)', () => {
    it('1. Menolak berkas yang melebihi batas 1 MB', () => {
      // 1 MB = 1048576 byte. Buat string berukuran 1.1 MB
      const hugeData = 'a'.repeat(1024 * 1024 + 100);
      const res = DatabaseService.validateBackupJson(hugeData);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('1 MB');
    });

    it('2. Menolak berkas dengan JSON rusak atau sintaks invalid', () => {
      const brokenJson = '{ "format_version": 1, "playlists": [ { invalid json } ]';
      const res = DatabaseService.validateBackupJson(brokenJson);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('rusak atau tidak valid');
    });

    it('3. Menolak format_version selain 1 atau tidak ada', () => {
      const v2Json = JSON.stringify({ format_version: 2, playlists: [] });
      const resV2 = DatabaseService.validateBackupJson(v2Json);
      expect(resV2.valid).toBe(false);
      expect(resV2.error).toContain('Versi format');

      const noVersionJson = JSON.stringify({ playlists: [] });
      const resNoV = DatabaseService.validateBackupJson(noVersionJson);
      expect(resNoV.valid).toBe(false);
    });

    it('4. Membersihkan (sanitasi) karakter kontrol pada string', () => {
      const rawWithControl = JSON.stringify({
        format_version: 1,
        playlists: [
          {
            name: 'Playlist\x00\x08 Bersih\x1F',
            description: 'Deskripsi\x07 Kontrol',
            tracks: [
              {
                id: 'ytmusic:clean-1',
                title: 'Judul\x0B Lagu\x0C Bersih',
                artists: [{ id: 'a1', name: 'Artis\x0E A' }],
              },
            ],
          },
        ],
        liked_tracks: [],
      });

      const res = DatabaseService.validateBackupJson(rawWithControl);
      expect(res.valid).toBe(true);
      expect(res.data.playlists[0].name).toBe('Playlist Bersih');
      expect(res.data.playlists[0].description).toBe('Deskripsi Kontrol');
      expect(res.data.playlists[0].tracks[0].title).toBe('Judul Lagu Bersih');
      expect(res.data.playlists[0].tracks[0].artists[0].name).toBe('Artis A');
    });

    it('5. Menolak jika sebuah playlist memiliki lebih dari 2.000 trek', () => {
      const tooManyTracks: any[] = [];
      for (let i = 0; i < 2001; i++) {
        tooManyTracks.push({
          id: `ytmusic:track-${i}`,
          title: `Lagu ${i}`,
        });
      }

      const json = JSON.stringify({
        format_version: 1,
        playlists: [
          {
            name: 'Playlist Raksasa',
            tracks: tooManyTracks,
          },
        ],
        liked_tracks: [],
      });

      const res = DatabaseService.validateBackupJson(json);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('2.000 lagu');
    });

    it('6. Menandai lagu dari sumber tidak dikenal sebagai tidak tersedia (isAvailable = false)', () => {
      const json = JSON.stringify({
        format_version: 1,
        playlists: [
          {
            name: 'Playlist Campuran',
            tracks: [
              { id: 'spotify:track-1', source: 'spotify', title: 'Lagu Spotify' },
              { id: 'ytmusic:track-2', source: 'ytmusic', title: 'Lagu YouTube' },
            ],
          },
        ],
        liked_tracks: [],
      });

      const res = DatabaseService.validateBackupJson(json);
      expect(res.valid).toBe(true);
      expect(res.summary?.unavailableTrackCount).toBe(1);
      expect(res.data.playlists[0].tracks[0].isAvailable).toBe(false);
      expect(res.data.playlists[0].tracks[1].isAvailable).toBe(true);
    });
  });

  describe('Ekspor Cadangan (DatabaseService.exportLibraryBackup)', () => {
    it('7. Menghasilkan format JSON v1 yang memuat playlist, trek, dan lagu disukai', () => {
      // Siapkan data di database
      dbService.toggleLikeTrack(sampleTrackA);
      const pl = dbService.createPlaylist('Playlist Favorit', 'Deskripsi Uji');
      dbService.addTrackToPlaylist(pl.id, sampleTrackA);
      dbService.addTrackToPlaylist(pl.id, sampleTrackB);

      const backup = dbService.exportLibraryBackup(false);
      expect(backup.format_version).toBe(1);
      expect(backup.exported_at).toBeDefined();
      expect(backup.playlists.length).toBe(1);
      expect(backup.playlists[0].name).toBe('Playlist Favorit');
      expect(backup.playlists[0].tracks.length).toBe(2);
      expect(backup.liked_tracks.length).toBe(1);
      expect(backup.liked_tracks[0].id).toBe(sampleTrackA.id);
      expect(backup.history).toBeUndefined();
    });

    it('8. Memasukkan riwayat putar dan riwayat cari jika includeHistory = true', () => {
      dbService.addHistory(sampleTrackA);
      dbService.addSearchHistory('kueri pencarian');

      const backup = dbService.exportLibraryBackup(true);
      expect(backup.history).toBeDefined();
      expect(backup.history?.length).toBe(1);
      expect(backup.search_history).toBeDefined();
      expect(backup.search_history).toContain('kueri pencarian');
    });
  });

  describe('Pemulihan Cadangan (DatabaseService.restoreLibraryBackup)', () => {
    it('9. Mode Gabung (Merge): mempertahankan data yang ada dan menggabungkan data cadangan', () => {
      // Buat data awal
      const pl1 = dbService.createPlaylist('Playlist Lama');
      dbService.addTrackToPlaylist(pl1.id, sampleTrackA);

      const backupData = {
        playlists: [
          {
            name: 'Playlist Lama',
            description: 'Diperbarui',
            tracks: [sampleTrackA, sampleTrackB], // track A sudah ada di pl1, harus tidak terduplikasi
          },
          {
            name: 'Playlist Baru',
            description: 'Dari Cadangan',
            tracks: [sampleTrackB],
          },
        ],
        liked_tracks: [sampleTrackB],
      };

      const res = dbService.restoreLibraryBackup(backupData, 'merge');
      expect(res.restoredPlaylists).toBe(1); // Hanya Playlist Baru yang di-insert baru

      // Verifikasi playlist
      const playlists = dbService.getPlaylists();
      expect(playlists.length).toBe(2);

      const plLamaDetails = dbService.getPlaylist(pl1.id);
      expect(plLamaDetails?.tracks.length).toBe(2); // Lagu A dan Lagu B (tidak ada duplikat Lagu A)

      // Verifikasi liked tracks
      const liked = dbService.getLikedTracks();
      expect(liked.length).toBe(1);
      expect(liked[0].id).toBe(sampleTrackB.id);
    });

    it('10. Mode Ganti (Replace): menghapus perpustakaan lama dan menggantinya dengan cadangan', () => {
      // Buat data awal
      const plOld = dbService.createPlaylist('Playlist Akan Dihapus');
      dbService.addTrackToPlaylist(plOld.id, sampleTrackA);
      dbService.toggleLikeTrack(sampleTrackA);

      const backupData = {
        playlists: [
          {
            name: 'Playlist Bersih',
            description: 'Baru',
            tracks: [sampleTrackB],
          },
        ],
        liked_tracks: [sampleTrackB],
      };

      const res = dbService.restoreLibraryBackup(backupData, 'replace');
      expect(res.restoredPlaylists).toBe(1);

      const playlists = dbService.getPlaylists();
      expect(playlists.length).toBe(1);
      expect(playlists[0].name).toBe('Playlist Bersih');

      const liked = dbService.getLikedTracks();
      expect(liked.length).toBe(1);
      expect(liked[0].id).toBe(sampleTrackB.id);
    });

    it('11. Membuat berkas .pre-restore.bak sebelum pemulihan', () => {
      const backupData = {
        playlists: [{ name: 'Test', description: '', tracks: [] }],
        liked_tracks: [],
      };

      dbService.restoreLibraryBackup(backupData, 'replace');
      const expectedBakPath = `${dbPath}.pre-restore.bak`;
      expect(fs.existsSync(expectedBakPath)).toBe(true);
    });
  });
});
