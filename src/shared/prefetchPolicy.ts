import type { PlayerState } from './playerStateMachine';
import type { Track } from './types';

export interface PrefetchDecision {
  shouldPrefetch: boolean;
  nextTrack?: Track;
  reason?: string;
}

/**
 * Kebijakan Pemicu Prefetch B3 (Guardrail & Edge Cases):
 * Menentukan secara deterministik apakah prefetch stream lagu berikutnya harus dipicu.
 */
export function evaluatePrefetchDecision(
  state: Pick<PlayerState, 'status' | 'currentTrack' | 'queue' | 'currentIndex' | 'repeatMode' | 'isShuffled' | 'positionSec'>,
  alreadyPrefetchedId: string | null
): PrefetchDecision {
  // 1. Guardrail Status: Hanya aktif saat 'playing'
  if (state.status !== 'playing') {
    return { shouldPrefetch: false, reason: 'Status bukan playing' };
  }

  // 2. Guardrail Track: Membutuhkan track aktif
  if (!state.currentTrack) {
    return { shouldPrefetch: false, reason: 'Tidak ada lagu aktif' };
  }

  // 3. Kasus Tepi: Antrean 1 lagu tidak memiliki lagu berikutnya
  if (state.queue.length <= 1) {
    return { shouldPrefetch: false, reason: 'Antrean berisi <= 1 lagu' };
  }

  // 4. Kasus Tepi: Repeat 'one' mengulang lagu yang sama, tidak perlu prefetch lagu baru
  if (state.repeatMode === 'one') {
    return { shouldPrefetch: false, reason: "Mode ulang satu lagu (repeat 'one')" };
  }

  // 5. Kasus Tepi: Lagu terakhir tanpa repeat (repeatMode === 'off')
  if (state.currentIndex >= state.queue.length - 1 && state.repeatMode === 'off') {
    return { shouldPrefetch: false, reason: 'Lagu terakhir dan repeat off' };
  }

  // 5b. Kasus Tepi: Lagu terakhir pada mode acak + ulang semua akan mengocok ulang antrean;
  // lewati prefetch agar tidak mengambil lagu yang salah sebelum permutasi siklus baru ditentukan.
  if (state.currentIndex >= state.queue.length - 1 && state.repeatMode === 'all' && state.isShuffled) {
    return {
      shouldPrefetch: false,
      reason: 'Lagu terakhir pada mode acak + ulang semua (siklus baru akan diacak ulang)',
    };
  }

  // 6. Tentukan lagu berikutnya
  const nextIndex = state.currentIndex + 1;
  let nextTrack: Track | undefined;

  if (nextIndex < state.queue.length) {
    // Pada mode acak (isShuffled), state.queue sudah berisi urutan yang diacak
    nextTrack = state.queue[nextIndex];
  } else if (state.repeatMode === 'all' && state.queue.length > 0 && !state.isShuffled) {
    nextTrack = state.queue[0];
  }

  if (!nextTrack) {
    return { shouldPrefetch: false, reason: 'Lagu berikutnya tidak terdefinisi' };
  }

  const nextVideoId = nextTrack.sourceId || (nextTrack.id.startsWith('ytmusic:') ? nextTrack.id.slice(8) : nextTrack.id);
  if (!nextVideoId) {
    return { shouldPrefetch: false, reason: 'ID video berikutnya tidak valid' };
  }

  if (alreadyPrefetchedId === nextVideoId) {
    return { shouldPrefetch: false, reason: 'Lagu berikutnya sudah pernah diprefetch' };
  }

  // 7. Pemicu Posisi: >= 50% durasi ATAU <= 60s tersisa (atau >= 15s jika durasi 0)
  const duration = state.currentTrack.durationSec || 0;
  const isPastHalfway = duration > 0 && state.positionSec >= duration * 0.5;
  const isWithinLast60s = duration > 0 && (duration - state.positionSec) <= 60;
  const isPast15sForUnknown = duration === 0 && state.positionSec >= 15;

  const triggerTimingMet = isPastHalfway || isWithinLast60s || isPast15sForUnknown;

  if (!triggerTimingMet) {
    return {
      shouldPrefetch: false,
      reason: `Waktu putar (${state.positionSec}s/${duration}s) belum mencapai ambang batas (>=50% atau <=60s)`,
    };
  }

  return {
    shouldPrefetch: true,
    nextTrack,
    reason: 'Kondisi prefetch terpenuhi',
  };
}
