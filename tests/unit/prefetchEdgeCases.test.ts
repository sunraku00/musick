import { describe, it, expect } from 'vitest';
import { evaluatePrefetchDecision } from '../../src/shared/prefetchPolicy';
import type { PlayerState } from '../../src/shared/playerStateMachine';
import type { Track } from '../../src/shared/types';

describe('B3 Prefetch Guardrails, Edge Cases & Protective Regression Tests', () => {
  const track1: Track = { id: 'ytmusic:track1', title: 'Lagu 1', artist: 'Artis A', durationSec: 200, sourceId: 'track1' };
  const track2: Track = { id: 'ytmusic:track2', title: 'Lagu 2', artist: 'Artis B', durationSec: 180, sourceId: 'track2' };
  const track3: Track = { id: 'ytmusic:track3', title: 'Lagu 3', artist: 'Artis C', durationSec: 240, sourceId: 'track3' };

  const baseState: Pick<PlayerState, 'status' | 'currentTrack' | 'queue' | 'currentIndex' | 'repeatMode' | 'isShuffled' | 'positionSec'> = {
    status: 'playing',
    currentTrack: track1,
    queue: [track1, track2, track3],
    currentIndex: 0,
    repeatMode: 'off',
    isShuffled: false,
    positionSec: 105, // 105s > 50% of 200s (100s) -> trigger timing met
  };

  it('Kasus Tepi 1: Antrean 1 lagu tidak boleh memicu prefetch (tidak ada lagu berikutnya)', () => {
    const state = { ...baseState, queue: [track1], currentIndex: 0 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(false);
    expect(decision.reason).toContain('<= 1 lagu');
  });

  it('Kasus Tepi 2: Lagu terakhir dalam antrean saat repeatMode off tidak boleh memicu prefetch', () => {
    const state = { ...baseState, currentIndex: 2, currentTrack: track3, positionSec: 130 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(false);
    expect(decision.reason).toContain('Lagu terakhir dan repeat off');
  });

  it("Kasus Tepi 3: Mode repeat 'one' tidak boleh memicu prefetch lagu berikutnya karena mengulang lagu saat ini", () => {
    const state = { ...baseState, repeatMode: 'one' as const };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(false);
    expect(decision.reason).toContain("repeat 'one'");
  });

  it('Kasus Tepi 4: Mode acak (isShuffled) mem-prefetch lagu berikutnya sesuai urutan antrean acak', () => {
    // Dalam mode acak, antrean di-shuffle
    const shuffledQueue = [track1, track3, track2];
    const state = { ...baseState, queue: shuffledQueue, isShuffled: true, currentIndex: 0 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(true);
    expect(decision.nextTrack?.id).toBe('ytmusic:track3'); // Lagu berikutnya dalam urutan acak
  });

  it('Kasus Tepi 5: Antrean kosong / dimodifikasi di tengah jalan tidak boleh memicu prefetch', () => {
    const state = { ...baseState, queue: [], currentIndex: 0 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(false);
  });

  it('Kasus Tepi 6: Trek berikutnya tidak memiliki ID valid tidak boleh memicu prefetch', () => {
    const invalidTrack: Track = { id: '', title: 'Corrupt', artist: 'Unknown' };
    const state = { ...baseState, queue: [track1, invalidTrack], currentIndex: 0 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(false);
    expect(decision.reason).toContain('tidak valid');
  });

  it('Kasus Tepi 7: Status Jeda (Pause > 30s) atau Idle tidak boleh memicu prefetch', () => {
    const pausedState = { ...baseState, status: 'paused' as const };
    const pausedDecision = evaluatePrefetchDecision(pausedState, null);
    expect(pausedDecision.shouldPrefetch).toBe(false);
    expect(pausedDecision.reason).toContain('bukan playing');

    const idleState = { ...baseState, status: 'idle' as const };
    const idleDecision = evaluatePrefetchDecision(idleState, null);
    expect(idleDecision.shouldPrefetch).toBe(false);
  });

  it('Kasus Tepi 8: Lagu berikutnya yang sudah pernah di-prefetch tidak memicu prefetch ganda', () => {
    const decision = evaluatePrefetchDecision(baseState, 'track2');
    expect(decision.shouldPrefetch).toBe(false);
    expect(decision.reason).toContain('sudah pernah diprefetch');
  });

  it('Uji Pelindung Regresi 1: Prefetch WAJIB dipicu saat mencapai 50% durasi lagu', () => {
    // 200s total, posisi 100s = 50%
    const state = { ...baseState, positionSec: 100 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(true);
    expect(decision.nextTrack?.id).toBe('ytmusic:track2');
  });

  it('Uji Pelindung Regresi 2: Prefetch WAJIB dipicu saat sisa durasi <= 60 detik meskipun belum 50%', () => {
    // Misal lagu 100s, posisi 45s (sisa 55s <= 60s)
    const shortTrack: Track = { id: 'ytmusic:short', title: 'Pendek', artist: 'A', durationSec: 100, sourceId: 'short' };
    const state = { ...baseState, currentTrack: shortTrack, positionSec: 45 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(true);
  });

  it('Uji Pelindung Regresi 3: Prefetch TIDAK boleh dipicu sebelum ambang batas tercapai', () => {
    // 200s total, posisi 30s (<50% dan sisa 170s > 60s)
    const state = { ...baseState, positionSec: 30 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(false);
    expect(decision.reason).toContain('belum mencapai ambang batas');
  });

  it('Uji Pelindung Regresi 4: Untuk lagu dengan durasi 0 (live / unknown), prefetch dipicu setelah 15 detik pemutaran', () => {
    const liveTrack: Track = { id: 'ytmusic:live', title: 'Live Stream', artist: 'A', durationSec: 0, sourceId: 'live' };
    const stateEarly = { ...baseState, currentTrack: liveTrack, positionSec: 10 };
    expect(evaluatePrefetchDecision(stateEarly, null).shouldPrefetch).toBe(false);

    const stateTrigger = { ...baseState, currentTrack: liveTrack, positionSec: 16 };
    expect(evaluatePrefetchDecision(stateTrigger, null).shouldPrefetch).toBe(true);
  });

  it('Uji Repeat All: Pada lagu terakhir dengan repeat all (tanpa acak), prefetch kembali ke trek pertama', () => {
    const state = { ...baseState, currentIndex: 2, currentTrack: track3, repeatMode: 'all' as const, isShuffled: false, positionSec: 150 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(true);
    expect(decision.nextTrack?.id).toBe('ytmusic:track1');
  });

  it('Uji Repeat All + Shuffle: Pada lagu terakhir dengan repeat all DAN acak aktif, prefetch dilewati karena siklus baru dikocok ulang', () => {
    const state = { ...baseState, currentIndex: 2, currentTrack: track3, repeatMode: 'all' as const, isShuffled: true, positionSec: 150 };
    const decision = evaluatePrefetchDecision(state, null);
    expect(decision.shouldPrefetch).toBe(false);
    expect(decision.reason).toContain('acak + ulang semua');
  });
});
