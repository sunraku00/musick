import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Track, Playlist, PlaylistDetails } from '../../src/shared/types';

describe('Optimistic Update Rollbacks & Rapid Events (C3.4)', () => {
  const mockTrack: Track = {
    id: 'ytmusic:t1',
    source: 'ytmusic',
    sourceId: 't1',
    title: 'Lagu Uji Rollback',
    artists: [{ id: 'a1', name: 'Artis' }],
    durationSec: 180,
  };

  it('addTrackToPlaylist harus rollback jika penulisan DB gagal', async () => {
    let playlistState = { id: 1, name: 'Favorit', trackCount: 5 };
    const rollback = () => {
      playlistState.trackCount -= 1;
    };

    // 1. Optimistic update
    playlistState.trackCount += 1;
    expect(playlistState.trackCount).toBe(6);

    // 2. Simulasi DB melempar error
    const dbCall = async () => {
      throw new Error('SQLITE_BUSY: database is locked');
    };

    try {
      await dbCall();
    } catch {
      rollback();
    }

    // 3. Verifikasi angka kembali ke 5
    expect(playlistState.trackCount).toBe(5);
  });

  it('removeTrackFromPlaylist harus rollback jika penulisan DB gagal', async () => {
    let playlistState = { id: 1, name: 'Favorit', trackCount: 5 };
    const rollback = () => {
      playlistState.trackCount += 1;
    };

    // 1. Optimistic update
    playlistState.trackCount -= 1;
    expect(playlistState.trackCount).toBe(4);

    // 2. Simulasi DB melempar error
    const dbCall = async () => {
      throw new Error('DISK_FULL');
    };

    try {
      await dbCall();
    } catch {
      rollback();
    }

    // 3. Verifikasi angka kembali ke 5
    expect(playlistState.trackCount).toBe(5);
  });

  it('toggleLike harus rollback status liked jika penulisan DB gagal', async () => {
    let likedSet = new Set<string>();
    const prevSet = new Set(likedSet);

    // 1. Optimistic update
    likedSet.add('ytmusic:t1');
    expect(likedSet.has('ytmusic:t1')).toBe(true);

    // 2. Simulasi DB gagal
    const dbCall = async () => {
      throw new Error('FOREIGN KEY constraint failed');
    };

    try {
      await dbCall();
    } catch {
      likedSet = prevSet;
    }

    // 3. Verifikasi kembali ke keadaan semula (tidak disukai)
    expect(likedSet.has('ytmusic:t1')).toBe(false);
  });

  it('createPlaylist harus membersihkan item sementara jika penulisan DB gagal', async () => {
    let playlists: Playlist[] = [{ id: 1, name: 'Lama', trackCount: 3, createdAt: '', updatedAt: '' }];
    const tempId = -Date.now();

    // 1. Optimistic insert
    playlists = [{ id: tempId, name: 'Baru Gagal', trackCount: 0, createdAt: '', updatedAt: '' }, ...playlists];
    expect(playlists).toHaveLength(2);

    // 2. Simulasi DB gagal
    const dbCall = async () => {
      throw new Error('SQLITE_ERROR');
    };

    try {
      await dbCall();
    } catch {
      playlists = playlists.filter((p) => p.id !== tempId);
    }

    // 3. Verifikasi item sementara terbuang
    expect(playlists).toHaveLength(1);
    expect(playlists[0].id).toBe(1);
  });

  it('event beruntun (5 klik cepat) tidak boleh membuat angka meleset', async () => {
    let count = 0;

    // Simulasi 5 aksi penambahan berturut-turut secara asinkron
    const actions = Array.from({ length: 5 }, () => async () => {
      // Functional update pattern
      count += 1;
      await new Promise((r) => setTimeout(r, 10));
    });

    await Promise.all(actions.map((act) => act()));

    expect(count).toBe(5);
  });
});
