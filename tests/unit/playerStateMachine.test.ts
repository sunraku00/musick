import { describe, it, expect, vi } from 'vitest';
import { PlayerStateMachine } from '../../src/shared/playerStateMachine';
import type { Track } from '../../src/shared/types';

const mockTracks: Track[] = [
  {
    id: 'mock:t1',
    source: 'mock',
    sourceId: 't1',
    title: 'Lagu Pertama',
    artists: [{ id: 'mock:a1', name: 'Artis Satu' }],
    durationSec: 180,
  },
  {
    id: 'mock:t2',
    source: 'mock',
    sourceId: 't2',
    title: 'Lagu Kedua',
    artists: [{ id: 'mock:a1', name: 'Artis Satu' }],
    durationSec: 200,
  },
  {
    id: 'mock:t3',
    source: 'mock',
    sourceId: 't3',
    title: 'Lagu Ketiga',
    artists: [{ id: 'mock:a2', name: 'Artis Dua' }],
    durationSec: 220,
  },
  {
    id: 'mock:t4',
    source: 'mock',
    sourceId: 't4',
    title: 'Lagu Keempat',
    artists: [{ id: 'mock:a2', name: 'Artis Dua' }],
    durationSec: 240,
  },
  {
    id: 'mock:t5',
    source: 'mock',
    sourceId: 't5',
    title: 'Lagu Kelima',
    artists: [{ id: 'mock:a3', name: 'Artis Tiga' }],
    durationSec: 260,
  },
  {
    id: 'mock:t6',
    source: 'mock',
    sourceId: 't6',
    title: 'Lagu Keenam',
    artists: [{ id: 'mock:a3', name: 'Artis Tiga' }],
    durationSec: 280,
  },
];

describe('PlayerStateMachine Unit Tests', () => {
  it('harus memuat antrean dan mulai pada track pertama dengan status loading', () => {
    const sm = new PlayerStateMachine();
    const events: any[] = [];
    sm.subscribe((e) => events.push(e));

    sm.setQueue(mockTracks, 0);

    const state = sm.getState();
    expect(state.queue.length).toBe(6);
    expect(state.currentIndex).toBe(0);
    expect(state.currentTrack?.title).toBe('Lagu Pertama');
    expect(state.status).toBe('loading');

    const needResolve = events.find((e) => e.type === 'NEED_RESOLVE');
    expect(needResolve).toBeDefined();
    expect(needResolve.track.id).toBe('mock:t1');
  });

  it('harus beralih ke playing saat stream resolved, dan toggle play/pause dengan benar', () => {
    const sm = new PlayerStateMachine();
    sm.setQueue(mockTracks, 0);
    sm.onStreamResolved();

    expect(sm.getState().status).toBe('playing');

    sm.pause();
    expect(sm.getState().status).toBe('paused');

    sm.play();
    expect(sm.getState().status).toBe('playing');

    sm.togglePlay();
    expect(sm.getState().status).toBe('paused');
  });

  it('tombol previous harus me-restart lagu jika currentTime > 3 detik', () => {
    const sm = new PlayerStateMachine();
    sm.setQueue(mockTracks, 1); // Lagu Kedua
    sm.onStreamResolved();
    sm.onTimeUpdate(10); // 10 detik

    sm.previous();

    const state = sm.getState();
    // Harus tetap di Lagu Kedua (indeks 1), tapi posisinya kembali ke 0
    expect(state.currentIndex).toBe(1);
    expect(state.positionSec).toBe(0);
  });

  it('tombol previous harus pindah ke lagu sebelumnya jika currentTime <= 3 detik', () => {
    const sm = new PlayerStateMachine();
    sm.setQueue(mockTracks, 1); // Lagu Kedua
    sm.onStreamResolved();
    sm.onTimeUpdate(2); // 2 detik

    sm.previous();

    const state = sm.getState();
    // Harus pindah ke Lagu Pertama (indeks 0)
    expect(state.currentIndex).toBe(0);
    expect(state.currentTrack?.title).toBe('Lagu Pertama');
  });

  it('seek melebihi durasi harus diperlakukan sebagai akhir lagu dan melompat ke track berikutnya', () => {
    const sm = new PlayerStateMachine();
    sm.setQueue(mockTracks, 0); // Lagu Pertama (durasi 180s)
    sm.onStreamResolved();

    sm.seek(190); // Melebihi 180s

    const state = sm.getState();
    expect(state.currentIndex).toBe(1); // Melompat ke Lagu Kedua
    expect(state.currentTrack?.title).toBe('Lagu Kedua');
  });

  it('setelah alamat kedaluwarsa atau error, ambil ulang stream dan lanjutkan dari posisi terakhir (bukan dari detik 0)', () => {
    const sm = new PlayerStateMachine();
    const events: any[] = [];
    sm.subscribe((e) => events.push(e));

    sm.setQueue(mockTracks, 0);
    sm.onStreamResolved();

    // Pemutaran berjalan hingga detik ke-45
    sm.onTimeUpdate(45, 180);
    expect(sm.getState().positionSec).toBe(45);

    // Terjadi error stream di tengah lagu (misal token expired)
    sm.handleStreamError('NETWORK', 'Alamat stream kedaluwarsa');

    // State machine harus memancarkan event NEED_RESOLVE dengan startPositionSec = 45 (bukan 0)
    const resolveEvents = events.filter((e) => e.type === 'NEED_RESOLVE');
    const lastResolve = resolveEvents[resolveEvents.length - 1];
    expect(lastResolve).toBeDefined();
    expect(lastResolve.track.id).toBe('mock:t1');
    expect(lastResolve.startPositionSec).toBe(45);
    expect(sm.getState().retryCount).toBe(1);
    expect(sm.getState().status).toBe('loading');
  });

  it('transisi alami: harus melakukan retry 1x pada lagu yang sama sebelum melompat ke track berikutnya', () => {
    const sm = new PlayerStateMachine();
    const events: any[] = [];
    sm.subscribe((e) => events.push(e));

    // Dimulai dari transisi alami (mis. lagu sebelumnya selesai)
    sm.setQueue(mockTracks, 0, 'natural_transition');
    sm.onStreamResolved();

    // Error 1: Harus coba lagi (retry 1)
    sm.handleStreamError('NETWORK', 'Stream timeout');
    expect(sm.getState().retryCount).toBe(1);
    expect(sm.getState().currentIndex).toBe(0);

    // Error 2: Retry habis. Harus melompat ke trek berikutnya (indeks 1)
    sm.handleStreamError('NETWORK', 'Stream timeout');
    expect(sm.getState().retryCount).toBe(0);
    expect(sm.getState().consecutiveSkips).toBe(1);
    expect(sm.getState().currentIndex).toBe(1);
    expect(sm.getState().currentTrack?.title).toBe('Lagu Kedua');

    // Memastikan ada event TOAST pemberitahuan ke pengguna
    const toastEvent = events.find((e) => e.type === 'TOAST');
    expect(toastEvent).toBeDefined();
    expect(toastEvent.message).toContain('Melewati "Lagu Pertama": tidak tersedia');
  });

  it('harus berhenti total (infinite loop guard) setelah 5 lompatan berturut-turut yang gagal pada transisi alami', () => {
    const sm = new PlayerStateMachine();
    sm.setQueue(mockTracks, 0, 'natural_transition');
    sm.onStreamResolved();

    // Simulasi 5 track berturut-turut gagal
    for (let trackIdx = 0; trackIdx < 5; trackIdx++) {
      // 1x retry
      sm.handleStreamError('NETWORK', 'Stream expired');
      // Gagal ke-2 -> pemicu skip
      sm.handleStreamError('NETWORK', 'Stream expired');
    }

    const state = sm.getState();
    expect(state.consecutiveSkips).toBe(5);
    expect(state.status).toBe('error');
    expect(state.error?.code).toBe('LOOP_GUARD');
    expect(state.error?.message).toContain('5 trek berturut-turut');
  });

  it('harus mereset consecutiveSkips menjadi 0 ketika lagu berhasil diputar lebih dari 5 detik', () => {
    const sm = new PlayerStateMachine();
    sm.setQueue(mockTracks, 0, 'natural_transition');
    sm.onStreamResolved();

    // Lagu 1 gagal dan memicu 1x skip ke Lagu 2
    sm.handleStreamError('NETWORK', 'err');
    sm.handleStreamError('NETWORK', 'err');

    expect(sm.getState().consecutiveSkips).toBe(1);
    expect(sm.getState().currentIndex).toBe(1);

    // Lagu 2 berhasil diputar dan berjalan stabil selama 6 detik
    sm.onStreamResolved();
    sm.onTimeUpdate(6, 200);

    expect(sm.getState().consecutiveSkips).toBe(0);
  });

  describe('Fitur M2.2: Repeat (off, all, one)', () => {
    it('harus berganti mode repeat: off -> all -> one -> off', () => {
      const sm = new PlayerStateMachine();
      expect(sm.getState().repeatMode).toBe('off');

      sm.cycleRepeatMode();
      expect(sm.getState().repeatMode).toBe('all');

      sm.cycleRepeatMode();
      expect(sm.getState().repeatMode).toBe('one');

      sm.cycleRepeatMode();
      expect(sm.getState().repeatMode).toBe('off');
    });

    it('repeat all: harus melompat kembali ke track pertama setelah track terakhir selesai', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks.slice(0, 2), 1); // Antrean 2 lagu, mulai di lagu ke-2 (terakhir)
      sm.setRepeatMode('all');
      sm.onStreamResolved();

      expect(sm.getState().currentIndex).toBe(1);

      // Lagu terakhir selesai -> panggil next() / handleTrackEnded()
      sm.handleTrackEnded();

      expect(sm.getState().currentIndex).toBe(0);
      expect(sm.getState().currentTrack?.title).toBe('Lagu Pertama');
      expect(sm.getState().status).toBe('loading');
    });

    it('repeat one: harus memutar ulang lagu yang sama dari detik 0 saat lagu selesai', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 1);
      sm.setRepeatMode('one');
      sm.onStreamResolved();

      sm.handleTrackEnded();

      expect(sm.getState().currentIndex).toBe(1);
      expect(sm.getState().currentTrack?.title).toBe('Lagu Kedua');
      expect(sm.getState().status).toBe('loading');
    });

    it('repeat one tidak boleh membuat infinite loop saat stream rusak (harus skip dan patuhi loop guard)', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 0, 'natural_transition');
      sm.setRepeatMode('one');
      sm.onStreamResolved();

      // Coba 2x error pada lagu 1 (1 retry + fail -> skip)
      sm.handleStreamError('NETWORK', 'gagal');
      sm.handleStreamError('NETWORK', 'gagal');

      // Walau repeat one, lagu rusak harus dilewati ke lagu berikutnya (indeks 1)
      expect(sm.getState().currentIndex).toBe(1);
      expect(sm.getState().consecutiveSkips).toBe(1);
    });
  });

  describe('Fitur M2.2: Shuffle (Acak)', () => {
    it('menyalakan acak tidak boleh mengacak atau menghentikan lagu yang sedang diputar', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 2); // Mulai di 'Lagu Ketiga'
      sm.onStreamResolved();

      const currentBefore = sm.getState().currentTrack;
      expect(currentBefore?.title).toBe('Lagu Ketiga');

      sm.toggleShuffle();

      const stateAfter = sm.getState();
      expect(stateAfter.isShuffled).toBe(true);
      expect(stateAfter.currentTrack?.id).toBe(currentBefore?.id);
      expect(stateAfter.currentTrack?.title).toBe('Lagu Ketiga');
    });

    it('mematikan acak harus mengembalikan urutan antrean ke posisi awal (original_position)', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 1); // Lagu Kedua
      sm.onStreamResolved();

      sm.toggleShuffle();
      expect(sm.getState().isShuffled).toBe(true);

      // Matikan acak
      sm.toggleShuffle();
      expect(sm.getState().isShuffled).toBe(false);

      const restoredTitles = sm.getState().queue.map((t) => t.title);
      expect(restoredTitles).toEqual(mockTracks.map((t) => t.title));
      expect(sm.getState().currentTrack?.title).toBe('Lagu Kedua');
      expect(sm.getState().currentIndex).toBe(1);
    });
  });

  describe('Fitur M2.2: Manipulasi Antrean (Queue)', () => {
    it('playNext harus menyisipkan lagu tepat di setelah lagu yang sedang diputar', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks.slice(0, 3), 0); // t1, t2, t3. current=0 (t1)

      const newTrack: Track = {
        id: 'mock:new',
        source: 'mock',
        sourceId: 'new',
        title: 'Lagu Sisipan',
        artists: [{ id: 'mock:a', name: 'Artis' }],
      };

      sm.playNext(newTrack);

      const queue = sm.getState().queue;
      expect(queue.length).toBe(4);
      expect(queue[0].title).toBe('Lagu Pertama');
      expect(queue[1].title).toBe('Lagu Sisipan');
      expect(queue[2].title).toBe('Lagu Kedua');
      expect(sm.getState().currentIndex).toBe(0);
    });

    it('addToQueue harus menambahkan lagu ke ujung antrean', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks.slice(0, 2), 0);

      const endTrack: Track = {
        id: 'mock:end',
        source: 'mock',
        sourceId: 'end',
        title: 'Lagu Ujung',
        artists: [{ id: 'mock:a', name: 'Artis' }],
      };

      sm.addToQueue(endTrack);

      const queue = sm.getState().queue;
      expect(queue.length).toBe(3);
      expect(queue[2].title).toBe('Lagu Ujung');
    });

    it('removeFromQueue harus menghapus lagu pada indeks tertentu dan menyesuaikan currentIndex', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks.slice(0, 4), 2); // t1, t2, t3, t4. current=2 (t3)

      // Hapus t1 (indeks 0, sebelum current)
      sm.removeFromQueue(0);

      expect(sm.getState().queue.length).toBe(3);
      expect(sm.getState().currentIndex).toBe(1); // Geser ke kiri karena indeks 0 dihapus
      expect(sm.getState().currentTrack?.title).toBe('Lagu Ketiga');
    });

    it('reorderQueue harus memindahkan lagu dan mempertahankan lagu yang sedang diputar', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks.slice(0, 4), 1); // t1, t2, t3, t4. current=1 (t2)

      // Geser t4 (indeks 3) ke posisi 0
      sm.reorderQueue(3, 0);

      const titles = sm.getState().queue.map((t) => t.title);
      expect(titles).toEqual(['Lagu Keempat', 'Lagu Pertama', 'Lagu Kedua', 'Lagu Ketiga']);
      expect(sm.getState().currentTrack?.title).toBe('Lagu Kedua');
      expect(sm.getState().currentIndex).toBe(2); // t2 sekarang di indeks 2
    });
  });

  describe('Fitur B5: Ketahanan Pergantian Lagu, Token & Reset Posisi', () => {
    it('pemilihan lagu eksplisit (playIndex) menaikkan playRequestId, mereset positionSec ke 0, dan memancarkan startPositionSec=0', () => {
      const sm = new PlayerStateMachine();
      const events: any[] = [];
      sm.subscribe((e) => events.push(e));

      sm.setQueue(mockTracks, 0);
      sm.onStreamResolved();
      sm.onTimeUpdate(75, 180); // Lagu A diputar sampai detik ke-75

      expect(sm.getState().positionSec).toBe(75);
      const tokenA = sm.getState().playRequestId;

      // Pengguna mengklik Lagu B (indeks 1)
      sm.playIndex(1);

      const stateB = sm.getState();
      expect(stateB.currentIndex).toBe(1);
      expect(stateB.positionSec).toBe(0); // Posisi WAJIB reset ke 0
      expect(stateB.status).toBe('loading');
      expect(stateB.playRequestId).toBeGreaterThan(tokenA); // Token WAJIB naik

      const needResolveEvents = events.filter((e) => e.type === 'NEED_RESOLVE');
      const lastResolve = needResolveEvents[needResolveEvents.length - 1];
      expect(lastResolve.track.id).toBe('mock:t2');
      expect(lastResolve.startPositionSec).toBe(0); // startPositionSec WAJIB 0
      expect(lastResolve.playRequestId).toBe(stateB.playRequestId);
    });

    it('onTimeUpdate diabaikan saat status loading sehingga tidak menimpa posisi lagu baru dengan audio lama', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 0);
      sm.onStreamResolved();
      sm.onTimeUpdate(60, 180);

      // Klik lagu B
      sm.playIndex(1);
      expect(sm.getState().status).toBe('loading');
      expect(sm.getState().positionSec).toBe(0);

      // Simulasi residual audio event dari lagu A yang masih terlambat terpanggil
      sm.onTimeUpdate(62, 180);

      // Posisi tetap harus 0, tidak boleh tertimpa menjadi 62!
      expect(sm.getState().positionSec).toBe(0);
    });

    it('onStreamResolved dengan playRequestId usang tidak boleh mengubah status ke playing (diabaikan)', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 0);
      const token1 = sm.getState().playRequestId;

      // Pengguna cepat mengklik lagu kedua sebelum lagu 1 selesai di-resolve
      sm.playIndex(1);
      const token2 = sm.getState().playRequestId;
      expect(token2).toBeGreaterThan(token1);

      // Stream untuk lagu 1 selesai terlambat
      sm.onStreamResolved(token1);

      // Status harus tetap loading (menunggu stream token2), bukan playing lagu 1!
      expect(sm.getState().status).toBe('loading');

      // Ketika stream token2 selesai
      sm.onStreamResolved(token2);
      expect(sm.getState().status).toBe('playing');
    });

    it('pause() saat status loading mengubah status ke paused dan tidak otomatis play saat resolve selesai', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 0);
      expect(sm.getState().status).toBe('loading');

      // Pengguna menekan jeda saat masih loading
      sm.pause();
      expect(sm.getState().status).toBe('paused');

      // Stream selesai di-resolve
      sm.onStreamResolved(sm.getState().playRequestId);

      // Status harus tetap paused
      expect(sm.getState().status).toBe('paused');
    });

    it('handleStreamError pada lagu yang sama mempertahankan startPositionSec dan playRequestId', () => {
      const sm = new PlayerStateMachine();
      const events: any[] = [];
      sm.subscribe((e) => events.push(e));

      sm.setQueue(mockTracks, 0);
      sm.onStreamResolved();
      sm.onTimeUpdate(40, 180);

      const tokenBefore = sm.getState().playRequestId;

      // Terjadi error stream di detik 40
      sm.handleStreamError('NETWORK', 'Alamat stream kedaluwarsa');

      const needResolveEvents = events.filter((e) => e.type === 'NEED_RESOLVE');
      const lastResolve = needResolveEvents[needResolveEvents.length - 1];

      // Pada pemulihan stream LAGU YANG SAMA, startPositionSec dan playRequestId dipertahankan
      expect(lastResolve.startPositionSec).toBe(40);
      expect(lastResolve.playRequestId).toBe(tokenBefore);
      expect(lastResolve.track.id).toBe('mock:t1');
    });

    it('REGRESI 0.2.8: restoreState tidak memicu NEED_RESOLVE dan menyaring trek tiruan/tidak valid', () => {
      const sm = new PlayerStateMachine();
      const events: any[] = [];
      sm.subscribe((e) => events.push(e));

      const mixedQueue: Track[] = [
        {
          id: 'ytmusic:track-prop-32', // Mock track ID
          source: 'ytmusic',
          sourceId: 'track-prop-32',
          title: 'Prop Track 32',
          artists: [{ id: 'mock:a1', name: 'Artis 32' }],
          durationSec: 180,
        },
        {
          id: 'ytmusic:dQw4w9WgXcQ', // Valid 11-char ID
          source: 'ytmusic',
          sourceId: 'dQw4w9WgXcQ',
          title: 'Real Song',
          artists: [{ id: 'yt:1', name: 'Real Artist' }],
          durationSec: 212,
        },
      ];

      sm.restoreState({
        queue: mixedQueue,
        currentIndex: 0,
        positionSec: 15,
      });

      const state = sm.getState();
      expect(state.status).toBe('paused');
      // Trek mock harus tersaring, hanya menyisakan trek valid
      expect(state.queue.length).toBe(1);
      expect(state.currentTrack?.title).toBe('Real Song');
      expect(state.positionSec).toBe(15);

      // Pemulihan antrean TIDAK PERNAH memicu resolve
      const needResolve = events.find((e) => e.type === 'NEED_RESOLVE');
      expect(needResolve).toBeUndefined();
    });

    it('REGRESI 0.2.8: trek tidak valid tidak memicu consecutiveSkips dan tidak memicu siklus 5 gagal', () => {
      const sm = new PlayerStateMachine();
      const invalidTracks: Track[] = Array.from({ length: 6 }, (_, i) => ({
        id: `ytmusic:invalid_mock_${i}`,
        source: 'ytmusic',
        sourceId: `invalid_mock_${i}`,
        title: `Mock ${i}`,
        artists: [],
        durationSec: 100,
      }));

      // Lewati setQueue filter dengan direct bypass untuk menguji ketahanan handleStreamError
      (sm as any).queue = invalidTracks;
      (sm as any).currentIndex = 0;
      (sm as any).status = 'loading';

      // Panggil handleStreamError beruntun 5 kali untuk trek tidak valid
      for (let i = 0; i < 5; i++) {
        sm.handleStreamError('NETWORK', 'Test error');
      }

      // consecutiveSkips tidak boleh naik dan status tidak boleh error ("5 trek berturut-turut gagal dimuat")
      expect((sm as any).consecutiveSkips).toBe(0);
      expect(sm.getState().status).not.toBe('error');
    });

    it('REGRESI TASK B/E (1): trek yang diklik pengguna gagal -> TIDAK ADA lompatan ke trek lain dan menampilkan error dengan opsi Coba lagi', () => {
      const sm = new PlayerStateMachine();
      const events: any[] = [];
      sm.subscribe((e) => events.push(e));

      // Pengguna mengklik trek 0 dalam antrean berisi 3 lagu
      sm.setQueue(mockTracks.slice(0, 3), 0, 'user_click');
      sm.onStreamResolved();

      // Error 1: Retry 1
      sm.handleStreamError('NETWORK', 'Timeout');
      expect(sm.getState().retryCount).toBe(1);
      expect(sm.getState().currentIndex).toBe(0);

      // Error 2: Retry gagal -> TIDAK BOLEH MELOMPAT KE INDEKS 1!
      sm.handleStreamError('NETWORK', 'Timeout');
      expect(sm.getState().retryCount).toBe(0);
      expect(sm.getState().currentIndex).toBe(0); // Tetap di track 0!
      expect(sm.getState().status).toBe('error');
      expect(sm.getState().error?.code).toBe('NETWORK');
      expect(sm.getState().currentTrack?.title).toBe('Lagu Pertama');
    });

    it('REGRESI TASK C/E (2): kegagalan bridge belum siap (BRIDGE_NOT_READY) tidak menaikkan consecutiveSkips dan tidak memicu error loop guard', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 0, 'natural_transition');

      // Bridge belum siap
      sm.handleStreamError('BRIDGE_NOT_READY', 'Mesin musik sedang disiapkan');

      expect(sm.getState().consecutiveSkips).toBe(0);
      expect(sm.getState().status).toBe('paused');
      expect(sm.getState().currentIndex).toBe(0);
    });

    it('REGRESI TASK B/E (3): lompat saat transisi alami tetap berfungsi dan memberi tahu pengguna via toast', () => {
      const sm = new PlayerStateMachine();
      const events: any[] = [];
      sm.subscribe((e) => events.push(e));

      // Dimulai dari transisi alami
      sm.setQueue(mockTracks, 0, 'natural_transition');
      sm.onStreamResolved();

      // Error 1 (retry 1)
      sm.handleStreamError('UNAVAILABLE', 'Lagu tidak ditemukan');
      // Error 2 (retry habis -> lompat)
      sm.handleStreamError('UNAVAILABLE', 'Lagu tidak ditemukan');

      expect(sm.getState().currentIndex).toBe(1);
      expect(sm.getState().consecutiveSkips).toBe(1);

      const toast = events.find((e) => e.type === 'TOAST' && e.message.includes('Melewati'));
      expect(toast).toBeDefined();
      expect(toast.message).toBe('Melewati "Lagu Pertama": tidak tersedia');
    });
  });

  describe('Fitur v0.2.10: Deduplikasi Antrean & Siklus Fisher-Yates Tanpa Pengembalian', () => {
    it('setQueue otomatis mendeduplikasi trek dengan ID atau judul+artis identik', () => {
      const sm = new PlayerStateMachine();
      const duplicateList: Track[] = [
        mockTracks[0], // t1
        mockTracks[1], // t2
        { ...mockTracks[0] }, // Duplikat persis t1
        {
          id: 'mock:t1_alt',
          source: 'mock',
          sourceId: 't1_alt',
          title: 'Lagu Pertama', // Judul & artis identik
          artists: [{ id: 'mock:a1', name: 'Artis Satu' }],
          durationSec: 180,
        },
        mockTracks[2], // t3
      ];

      sm.setQueue(duplicateList, 0, 'user_click', { deduplicate: true });

      const state = sm.getState();
      // Dari 5 entri, hanya 3 trek unik (t1, t2, t3) yang masuk karena deduplikasi diaktifkan
      expect(state.queue.length).toBe(3);
      const titles = state.queue.map((t) => t.title);
      expect(titles).toEqual(['Lagu Pertama', 'Lagu Kedua', 'Lagu Ketiga']);
      expect(state.currentIndex).toBe(0);
      expect(state.currentTrack?.title).toBe('Lagu Pertama');
    });

    it('setQueue tanpa opsi deduplicate (mis. Playlist, Lagu Disukai) mempertahankan seluruh lagu ganda sesuai DB/keinginan pengguna', () => {
      const sm = new PlayerStateMachine();
      const duplicateList: Track[] = [
        mockTracks[0], // t1
        mockTracks[1], // t2
        mockTracks[0], // t1 lagi (duplikat sah di playlist)
        {
          id: 'mock:t1_dup',
          source: 'mock',
          sourceId: 't1_dup',
          title: 'Lagu Pertama',
          artists: [{ id: 'mock:a1', name: 'Artis Satu' }],
          durationSec: 180,
        },
        mockTracks[2], // t3
      ];

      // Panggilan default dari Playlist atau Lagu Disukai: deduplicate bernilai false/undefined
      sm.setQueue(duplicateList, 2);

      const state = sm.getState();
      // Seluruh 5 entri WAJIB dipertahankan, tidak ada yang dibuang diam-diam
      expect(state.queue.length).toBe(5);
      expect(state.currentIndex).toBe(2);
      expect(state.currentTrack?.id).toBe(mockTracks[0].id);
      expect(state.queue.map((t) => t.title)).toEqual([
        'Lagu Pertama',
        'Lagu Kedua',
        'Lagu Pertama',
        'Lagu Pertama',
        'Lagu Ketiga',
      ]);
    });

    it('setQueue dengan opsi deduplicate mempertahankan versi penanda khusus (Live, Remix, Acoustic) sebagai entri terpisah', () => {
      const sm = new PlayerStateMachine();
      const mixedVersions: Track[] = [
        {
          id: 'mock:v1',
          source: 'mock',
          sourceId: 'v1',
          title: 'Dan',
          artists: [{ id: 'mock:so7', name: 'Sheila On 7' }],
          durationSec: 280,
        },
        {
          id: 'mock:v2',
          source: 'mock',
          sourceId: 'v2',
          title: 'Dan (Live in Concert)',
          artists: [{ id: 'mock:so7', name: 'Sheila On 7' }],
          durationSec: 320,
        },
        {
          id: 'mock:v3',
          source: 'mock',
          sourceId: 'v3',
          title: 'Dan (Acoustic Version)',
          artists: [{ id: 'mock:so7', name: 'Sheila On 7' }],
          durationSec: 290,
        },
        {
          id: 'mock:v4',
          source: 'mock',
          sourceId: 'v4',
          title: 'Dan', // Duplikat studio persis
          artists: [{ id: 'mock:so7', name: 'Sheila On 7' }],
          durationSec: 280,
        },
      ];

      sm.setQueue(mixedVersions, 0, 'user_click', { deduplicate: true });

      const state = sm.getState();
      // v1 (studio), v2 (live), v3 (acoustic) dipertahankan; v4 (duplikat studio) dibuang
      expect(state.queue.length).toBe(3);
      expect(state.queue.map((t) => t.title)).toEqual([
        'Dan',
        'Dan (Live in Concert)',
        'Dan (Acoustic Version)',
      ]);
    });

    it('toggleShuffle(false) memulihkan urutan asli antrean dan menjaga lagu yang sedang aktif pada indeks yang tepat', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 1); // Putar t2
      expect(sm.getState().currentIndex).toBe(1);

      sm.setShuffle(true);
      expect(sm.getState().isShuffled).toBe(true);
      // Saat shuffle menyala, lagu yang sedang diputar ditaruh di indeks 0
      expect(sm.getState().currentIndex).toBe(0);
      expect(sm.getState().currentTrack?.id).toBe(mockTracks[1].id);

      // Matikan shuffle: urutan asli dipulihkan
      sm.setShuffle(false);
      expect(sm.getState().isShuffled).toBe(false);
      expect(sm.getState().queue.map((t) => t.id)).toEqual(mockTracks.map((t) => t.id));
      // Indeks dikembalikan ke posisi t2 dalam urutan asli (indeks 1)
      expect(sm.getState().currentIndex).toBe(1);
      expect(sm.getState().currentTrack?.id).toBe(mockTracks[1].id);
    });

    it('setQueue mempertahankan status acak jika sebelumnya isShuffled bernilai true', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 0);
      sm.setShuffle(true);
      expect(sm.getState().isShuffled).toBe(true);

      // Pengguna mengklik Lagu Ketiga (indeks 2) dari hasil pencarian baru
      sm.setQueue(mockTracks, 2);

      const state = sm.getState();
      // Status acak WAJIB tetap true, tidak boleh di-reset ke false
      expect(state.isShuffled).toBe(true);
      // Lagu yang diklik menjadi lagu pertama (indeks 0)
      expect(state.currentIndex).toBe(0);
      expect(state.currentTrack?.title).toBe('Lagu Ketiga');
      // Total panjang antrean tetap 6
      expect(state.queue.length).toBe(6);
    });

    it('next() pada akhir antrean dengan repeatMode=all dan isShuffled=true menghasilkan permutasi baru tanpa pengulangan langsung', () => {
      const sm = new PlayerStateMachine();
      sm.setQueue(mockTracks, 0);
      sm.setRepeatMode('all');
      sm.setShuffle(true);

      // Lompat ke lagu terakhir dalam siklus acak
      const lastIndex = sm.getState().queue.length - 1;
      (sm as any).currentIndex = lastIndex;
      const lastTrack = sm.getState().queue[lastIndex];

      // Panggil next() untuk menyelesaikan siklus
      sm.next('natural_transition');

      const newState = sm.getState();
      // Indeks kembali ke 0 untuk siklus baru
      expect(newState.currentIndex).toBe(0);
      expect(newState.queue.length).toBe(mockTracks.length);
      // Lagu pertama siklus baru TIDAK BOLEH sama dengan lagu terakhir siklus lama
      expect(newState.currentTrack?.id).not.toBe(lastTrack.id);
    });
  });
});
