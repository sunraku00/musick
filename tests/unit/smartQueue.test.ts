import { describe, it, expect } from 'vitest';
import { buildSmartMixQueue, normalizeBaseTitle } from '../../src/renderer/utils/smartQueue';
import { PlayerStateMachine } from '../../src/shared/playerStateMachine';
import type { Track } from '../../src/shared/types';

function makeTrack(id: string, title: string, artist = 'Artis'): Track {
  return {
    id: `ytmusic:${id}`,
    source: 'ytmusic',
    sourceId: id,
    title,
    artists: [{ id: 'a1', name: artist }],
    durationSec: 210,
    isAvailable: true,
  };
}

describe('Smart Mix Queue (Pencarian -> Campuran Acak)', () => {
  it('menyaring lagu lain yang berjudul dasar sama dengan lagu yang diklik (mis. hasil pencarian "Dahlia")', () => {
    const clicked = makeTrack('d1', 'Dahlia', 'Sadewok');
    const history = [
      makeTrack('d2', 'Dahlia (Official Video)', 'Artis Lain'),
      makeTrack('h1', 'Kangen', 'Dewa 19'),
      makeTrack('h2', 'Separuh Nafas', 'Dewa 19'),
    ];
    const liked = [
      makeTrack('l1', 'Monokrom', 'Tulus'),
    ];
    const related = [
      makeTrack('r1', 'Dahlia (Acoustic)', 'Cover'),
      makeTrack('r2', 'Dan', 'Sheila On 7'),
      makeTrack('r3', 'Kita', 'Sheila On 7'),
    ];

    const upcoming = buildSmartMixQueue({
      clickedTrack: clicked,
      historyTracks: history,
      likedTracks: liked,
      relatedTracks: related,
    });

    const titles = upcoming.map((t) => normalizeBaseTitle(t.title));
    expect(titles).not.toContain('dahlia');
    expect(upcoming.map((t) => t.sourceId)).not.toContain('d1');
    expect(upcoming.map((t) => t.sourceId)).toEqual(expect.arrayContaining(['h1', 'h2', 'l1', 'r2', 'r3']));
  });

  it('tidak menyertakan duplikat videoId maupun judul dasar yang sama antar-sumber', () => {
    const clicked = makeTrack('c1', 'About You', 'The 1975');
    const history = [makeTrack('x1', 'Fix You', 'Coldplay')];
    const liked = [makeTrack('x1', 'Fix You', 'Coldplay'), makeTrack('x2', 'Yellow', 'Coldplay')];
    const related = [makeTrack('x3', 'Yellow (Official Video)', 'Coldplay'), makeTrack('x4', 'Clocks', 'Coldplay')];

    const upcoming = buildSmartMixQueue({
      clickedTrack: clicked,
      historyTracks: history,
      likedTracks: liked,
      relatedTracks: related,
    });

    const ids = upcoming.map((t) => t.sourceId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('x1');
    expect(ids).toContain('x4');
    // Hanya salah satu versi Yellow yang boleh masuk
    const yellowCount = upcoming.filter((t) => normalizeBaseTitle(t.title) === 'yellow').length;
    expect(yellowCount).toBe(1);
  });

  it('PlayerStateMachine.replaceUpcomingQueue memperbarui antrean tanpa mengganti lagu aktif dan mengabaikan jika lagu sudah berganti', () => {
    const machine = new PlayerStateMachine();
    const t1 = makeTrack('track000001', 'Dahlia');
    const t2 = makeTrack('track000002', 'Kangen');
    const t3 = makeTrack('track000003', 'Monokrom');

    machine.setQueue([t1], 0);
    machine.replaceUpcomingQueue(t1.id, [t2, t3]);

    expect(machine.getState().currentTrack?.id).toBe(t1.id);
    expect(machine.getState().currentIndex).toBe(0);
    expect(machine.getState().queue.map((t) => t.id)).toEqual([t1.id, t2.id, t3.id]);

    // Jika lagu sudah berganti ke lagu lain, pembaruan lama harus diabaikan
    const other = makeTrack('other000004', 'Lagu Baru');
    machine.setQueue([other], 0);
    machine.replaceUpcomingQueue(t1.id, [t2, t3]);
    expect(machine.getState().queue.map((t) => t.id)).toEqual([other.id]);
  });
});
