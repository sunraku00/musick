import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { PlayerStateMachine, isValidTrackForPlayback, type PlayerState, type RepeatMode } from '../../shared/playerStateMachine';
import { evaluatePrefetchDecision } from '../../shared/prefetchPolicy';
import { MusicSourceError } from '../../shared/errors';
import type { Track } from '../../shared/types';
import { ID_STRINGS } from '../../shared/i18n/id';
import { useToast } from './ToastContext';

interface PlayerContextValue {
  state: PlayerState;
  toastMessage: string | null;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  seek: (posSec: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  previous: () => void;
  next: () => void;
  setQueue: (tracks: readonly Track[], startIndex?: number, options?: { deduplicate?: boolean }) => void;
  replaceUpcomingQueue: (expectedTrackId: string, upcomingTracks: readonly Track[]) => void;
  playTrack: (track: Track, queueContext?: readonly Track[]) => void;
  retryPlay: () => void;
  showToast: (msg: string) => void;
  // Fitur M2.2:
  cycleRepeatMode: () => void;
  setRepeatMode: (mode: RepeatMode) => void;
  toggleShuffle: () => void;
  setShuffle: (enabled: boolean) => void;
  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => Promise<void>;
  isQueueOpen: boolean;
  setIsQueueOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isLyricsOpen: boolean;
  setIsLyricsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toggleQueueOpen: () => void;
  pendingDuplicateQueue: { track: Track; action: 'add' | 'next' } | null;
  confirmDuplicateQueue: () => void;
  cancelDuplicateQueue: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showToast: showGlobalToast } = useToast();
  const machineRef = useRef<PlayerStateMachine | null>(null);
  if (!machineRef.current) {
    machineRef.current = new PlayerStateMachine(0.8);
  }
  const machine = machineRef.current;

  const [state, setState] = useState<PlayerState>(machine.getState());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [isLyricsOpen, setIsLyricsOpen] = useState(false);
  const [pendingDuplicateQueue, setPendingDuplicateQueue] = useState<{ track: Track; action: 'add' | 'next' } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playingListenerRef = useRef<(() => void) | null>(null);
  const stalledTimerRef = useRef<NodeJS.Timeout | null>(null);
  const activePlayRequestIdRef = useRef<number>(0);
  const hasUserInteractedRef = useRef<boolean>(false);
  const prefetchedTrackIdRef = useRef<string | null>(null);
  const isPrefetchingRef = useRef<boolean>(false);

  // Inisialisasi audio element sekali
  useEffect(() => {
    const audio = new Audio();
    audio.id = 'musick-audio-engine';
    audio.preload = 'auto';
    audioRef.current = audio;
    document.body.appendChild(audio);

    const clearStalledTimer = () => {
      if (stalledTimerRef.current) {
        clearTimeout(stalledTimerRef.current);
        stalledTimerRef.current = null;
      }
    };

    const handleStalled = () => {
      clearStalledTimer();
      stalledTimerRef.current = setTimeout(() => {
        console.warn('[AudioEngine] Aliran audio macet (stalled > 6s). Mengambil ulang stream...');
        machine.handleStreamError('STALLED', 'Aliran audio terhenti cukup lama.');
      }, 6000);
    };

    audio.addEventListener('timeupdate', () => {
      if (machine.getState().status === 'playing') {
        machine.onTimeUpdate(audio.currentTime, audio.duration);
      }
    });

    audio.addEventListener('ended', () => {
      (window as any).__lastEndedTimestamp = performance.now();
      clearStalledTimer();
      machine.handleTrackEnded();
    });

    audio.addEventListener('playing', () => {
      clearStalledTimer();
    });

    audio.addEventListener('waiting', handleStalled);
    audio.addEventListener('stalled', handleStalled);

    audio.addEventListener('error', () => {
      // Abaikan jika tidak ada src valid, src kosong, atau status sedang loading (menunggu resolve stream baru)
      if (!audio.currentSrc || !audio.getAttribute('src') || machine.getState().status === 'loading') {
        return;
      }
      clearStalledTimer();
      const err = audio.error;
      const msg = err ? `MediaError code ${err.code}: ${err.message}` : 'Kesalahan pemutar audio';
      console.warn('[AudioEngine] Audio element error:', msg);
      machine.handleStreamError('MEDIA_ERR', msg);
    });

    // Registrasi handler Media Session API (Prinsip B)
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => machine.play());
      navigator.mediaSession.setActionHandler('pause', () => machine.pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => machine.previous());
      navigator.mediaSession.setActionHandler('nexttrack', () => machine.next());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime !== undefined && details.seekTime !== null) {
          machine.seek(details.seekTime);
        }
      });
    }

    // Inisialisasi status dari persistensi database lokal (node:sqlite)
    const initPersistence = async () => {
      try {
        if (window.musicApi) {
          const [savedQueue, savedPlayback, savedRepeat, savedShuffle] = await Promise.all([
            window.musicApi.dbGetQueue(),
            window.musicApi.dbGetPlayback(),
            window.musicApi.dbGetSetting('repeat_mode'),
            window.musicApi.dbGetSetting('shuffle'),
          ]);

          // Jangan pulihkan antrean jika pengguna sudah berinteraksi/memilih lagu lebih dulu (Latest-Wins)
          if (hasUserInteractedRef.current || machine.getState().status !== 'idle' || machine.getState().queue.length > 0) {
            console.log('[PlayerContext] Pemulihan antrean startup dilewati karena pengguna telah memilih lagu');
            return;
          }

          if (savedQueue && savedQueue.length > 0) {
            let targetIdx = 0;
            if (savedPlayback?.currentTrack) {
              const foundIdx = savedQueue.findIndex((t) => t.id === savedPlayback.currentTrack?.id);
              if (foundIdx >= 0) targetIdx = foundIdx;
            }

            machine.restoreState({
              queue: savedQueue,
              currentIndex: targetIdx,
              positionSec: savedPlayback?.positionSec || 0,
              volume: savedPlayback?.volume ?? 0.8,
              isMuted: savedPlayback?.isMuted ?? false,
              repeatMode: (savedRepeat as any) || 'off',
              isShuffled: savedShuffle === 'true',
            });
          } else if (savedPlayback) {
            if (typeof savedPlayback.volume === 'number') {
              machine.setVolume(savedPlayback.volume);
            }
          }
        }
      } catch (err) {
        console.warn('[PlayerContext] Gagal memuat persistensi database:', err);
      }
    };
    initPersistence();

    // Deteksi siklus tidur/bangun komputer (PRD F2)
    let cleanSuspend: (() => void) | undefined;
    let cleanResume: (() => void) | undefined;

    if (window.musicApi?.onSuspend) {
      cleanSuspend = window.musicApi.onSuspend(() => {
        console.log('[PlayerContext] Komputer tidur: menjeda audio dan menyimpan posisi...');
        machine.pause();
      });
    }

    if (window.musicApi?.onResume) {
      cleanResume = window.musicApi.onResume(() => {
        console.log('[PlayerContext] Komputer bangun: memulihkan status dalam keadaan jeda...');
        machine.pause();
        setToastMessage('Komputer bangun dari mode tidur. Pemutaran tetap dijeda.');
        setTimeout(() => setToastMessage(null), 4000);
      });
    }

    // Penanganan perangkat audio berganti / headphone dicabut (PRD F2)
    let handleDeviceChange: (() => void) | undefined;
    let knownAudioOutputs: string[] = [];
    if (typeof navigator !== 'undefined' && navigator.mediaDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          knownAudioOutputs = devices
            .filter((d) => d.kind === 'audiooutput')
            .map((d) => d.deviceId);
        })
        .catch(() => {});

      handleDeviceChange = async () => {
        try {
          const currentDevices = await navigator.mediaDevices.enumerateDevices();
          const currentOutputs = currentDevices
            .filter((d) => d.kind === 'audiooutput')
            .map((d) => d.deviceId);

          const outputLost = knownAudioOutputs.some((id) => !currentOutputs.includes(id));
          if (outputLost) {
            console.log('[PlayerContext] Perangkat audio aktif dicabut. Menjeda pemutaran demi privasi.');
            machine.pause();
            setToastMessage('Perangkat audio dicabut. Pemutaran dijeda otomatis.');
            setTimeout(() => setToastMessage(null), 4000);
          }
          knownAudioOutputs = currentOutputs;
        } catch (e) {
          console.warn('[PlayerContext] Gagal mengecek perubahan perangkat:', e);
        }
      };

      navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    }

    // Langganan event state dari state machine
    const unsubscribe = machine.subscribe(async (event) => {
      if (event.type === 'STATE_CHANGED') {
        setState(event.state);

        // Kontrol penangguhan sistem (prevent-app-suspension)
        if (window.musicApi?.setPowerSaveBlocker) {
          window.musicApi.setPowerSaveBlocker(event.state.status === 'playing').catch(() => {});
        }

        // Sinkronisasi audio element
        if (audioRef.current) {
          if (event.state.status === 'loading' || event.state.status === 'paused') {
            // Jeda seketika (<100 ms) saat berpindah atau memuat lagu baru
            if (!audioRef.current.paused) {
              audioRef.current.pause();
            }
          } else if (event.state.status === 'playing' && audioRef.current.paused) {
            audioRef.current.play().catch((e) => console.warn('Auto-play blocked or delayed:', e.message));
          }

          audioRef.current.volume = event.state.volume;
          audioRef.current.muted = event.state.isMuted;

          if (event.state.status === 'playing' && Math.abs(audioRef.current.currentTime - event.state.positionSec) > 1.5) {
            audioRef.current.currentTime = event.state.positionSec;
          }
        }

        // Perbarui metadata Windows Media Session (SMTC)
        if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
          const track = event.state.currentTrack;
          if (track) {
            const artistNames = track.artists && Array.isArray(track.artists)
              ? track.artists.map((a) => a.name).join(', ')
              : ((track as any).artist || ID_STRINGS.player.unknownArtist);
            navigator.mediaSession.metadata = new MediaMetadata({
              title: track.title,
              artist: artistNames || ID_STRINGS.player.unknownArtist,
              album: track.album?.title || '',
              artwork: track.coverUrl
                ? [
                    { src: track.coverUrl, sizes: '96x96', type: 'image/jpeg' },
                    { src: track.coverUrl, sizes: '256x256', type: 'image/jpeg' },
                    { src: track.coverUrl, sizes: '512x512', type: 'image/jpeg' },
                  ]
                : [],
            });
            console.log(`[PlaybackTrace] Action=BAR_METADATA, title=${track.title}, artist=${artistNames}`);
            navigator.mediaSession.playbackState = event.state.status === 'playing' ? 'playing' : 'paused';
          } else {
            navigator.mediaSession.metadata = null;
            navigator.mediaSession.playbackState = 'none';
          }
        }
      } else if (event.type === 'NEED_RESOLVE') {
        activePlayRequestIdRef.current = event.playRequestId;
        const videoId = event.track.sourceId || event.track.id;
        console.log(`[PlaybackTrace] Action=REQUEST_RESOLVE, playRequestId=${event.playRequestId}, videoId=${videoId}, title=${event.track.title}`);

        if (machine.currentSelectionType !== 'natural_transition') {
          (window as any).__lastEndedTimestamp = null;
        }

        // Bersihkan listener playing lama dan jeda audio tanpa memicu error 4 (Empty src)
        if (audioRef.current) {
          if (playingListenerRef.current) {
            audioRef.current.removeEventListener('playing', playingListenerRef.current);
            playingListenerRef.current = null;
          }
          audioRef.current.pause();
          if (event.startPositionSec === 0) {
            audioRef.current.removeAttribute('src');
            audioRef.current.load();
            audioRef.current.currentTime = 0;
          }
        }

        // Jangan kirim trek ber-ID tidak valid ke bridge
        if (!isValidTrackForPlayback(event.track)) {
          console.warn('[PlayerContext] Trek diabaikan karena bukan ID video YouTube yang valid:', event.track.id);
          machine.handleStreamError('UNAVAILABLE', 'ID lagu bukan format video YouTube yang valid');
          return;
        }

        let warmingTimer: NodeJS.Timeout | null = null;
        let timeoutHandle: NodeJS.Timeout | null = null;

        try {
          const api = window.musicApi;
          if (!api) throw new Error('API musicApi tidak tersedia');

          // Indikator start dingin: jika resolve butuh > 2.0 detik (bridge menyala)
          warmingTimer = setTimeout(() => {
            if (activePlayRequestIdRef.current === event.playRequestId && machine.getState().status === 'loading') {
              console.log('[PlayerContext] Menyiapkan mesin musik...');
              setToastMessage('Menyiapkan mesin musik...');
              showGlobalToast('Menyiapkan mesin musik...', 'info');
            }
          }, 2000);

          const tPlayStart = performance.now();
          const resolvePromise = api.resolveStream(
            videoId,
            event.isRetry ? { bypassCache: true } : undefined
          );
          const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutHandle = setTimeout(() => {
              reject(new MusicSourceError('TIMEOUT', 'Waktu penyelesaian stream audio melebihi batas (15 detik)'));
            }, 15000);
          });

          const stream = await Promise.race([resolvePromise, timeoutPromise]);
          const resolveDurationMs = performance.now() - tPlayStart;
          if (timeoutHandle) clearTimeout(timeoutHandle);
          if (warmingTimer) clearTimeout(warmingTimer);

          console.log(`[PlaybackTrace] Action=RESOLVE_RESPONSE, playRequestId=${event.playRequestId}, videoId=${videoId}, itag=${(stream as any).formatId || '251'}, vcodec=${(stream as any).vcodec || 'none'}, acodec=${(stream as any).acodec || 'opus'}, abr=${(stream as any).abr || 128}, streamUrl=${stream.url.slice(0, 60)}...`);

          // Latest-wins: jika pengguna sudah memilih lagu lain sebelum resolve ini selesai, buang!
          if (activePlayRequestIdRef.current !== event.playRequestId) {
            console.log(`[PlayerContext] Resolve lama #${event.playRequestId} dibuang karena ada permintaan baru #${activePlayRequestIdRef.current}`);
            return;
          }

          if (audioRef.current) {
            console.log(`[PlaybackTrace] Action=ATTACH_AUDIO, playRequestId=${event.playRequestId}, videoId=${videoId}`);
            const t0Attach = performance.now();
            audioRef.current.src = stream.url;
            audioRef.current.currentTime = event.startPositionSec || 0;
            const attachMs = performance.now() - t0Attach;

            // Jika pengguna menjeda saat pemuatan sedang berjalan, jangan putar audio
            if (machine.getState().status === 'paused') {
              console.log('[PlayerContext] Pemutaran tetap dijeda sesuai instruksi pengguna saat loading');
              return;
            }

            const tPlayAttempt = performance.now();
            audioRef.current.play().catch((e) => console.warn('Auto-play blocked or delayed:', e.message));
            machine.onStreamResolved(event.playRequestId);

            const onAudioPlaying = () => {
              audioRef.current?.removeEventListener('playing', onAudioPlaying);
              if (playingListenerRef.current === onAudioPlaying) {
                playingListenerRef.current = null;
              }
              if (activePlayRequestIdRef.current !== event.playRequestId) {
                return;
              }

              const soundStartMs = performance.now() - tPlayAttempt;
              const totalClickToSoundMs = performance.now() - tPlayStart;
              const endedTs = (window as any).__lastEndedTimestamp;
              const transitionLatencyMs = endedTs ? Math.round(performance.now() - endedTs) : undefined;
              if (endedTs) {
                (window as any).__lastTransitionLatencyMs = transitionLatencyMs;
                (window as any).__lastEndedTimestamp = null;
              }

              (window as any).__lastPlaybackTiming = {
                playRequestId: event.playRequestId,
                videoId,
                totalClickToSoundMs: Math.round(totalClickToSoundMs),
                resolveDurationMs: Math.round(resolveDurationMs),
                bridgeQueueWaitMs: Math.round((stream as any).bridgeQueueWaitMs || 0),
                extractMs: Math.round((stream as any).extractMs || 0),
                attachMs: Math.round(attachMs),
                soundStartMs: Math.round(soundStartMs),
                fromCache: Boolean((stream as any).fromCache),
                transitionLatencyMs,
              };
              console.log('[PlaybackTiming]', JSON.stringify((window as any).__lastPlaybackTiming));
            };
            playingListenerRef.current = onAudioPlaying;
            audioRef.current.addEventListener('playing', onAudioPlaying);
          }
        } catch (err: any) {
          if (timeoutHandle) clearTimeout(timeoutHandle);
          if (warmingTimer) clearTimeout(warmingTimer);

          if (activePlayRequestIdRef.current !== event.playRequestId) {
            return;
          }
          if (err?.code === 'SUPERSEDED' || err?.message?.includes('SUPERSEDED') || err?.message?.includes('digantikan')) {
            console.log(`[PlayerContext] Resolve #${event.playRequestId} dibatalkan karena digantikan (SUPERSEDED)`);
            return;
          }
          const code = err?.code || 'NETWORK';
          const msg = err?.message || 'Gagal menyelesaikan alamat stream audio';
          console.warn('[PlayerContext] Gagal resolve stream:', code, msg);
          machine.handleStreamError(code, msg);
        }
      } else if (event.type === 'TOAST') {
        setToastMessage(event.message);
        showGlobalToast(event.message, 'info');
        setTimeout(() => setToastMessage(null), 4000);
      }
    });

    return () => {
      clearStalledTimer();
      unsubscribe();
      if (cleanSuspend) cleanSuspend();
      if (cleanResume) cleanResume();
      if (window.musicApi?.setPowerSaveBlocker) {
        window.musicApi.setPowerSaveBlocker(false).catch(() => {});
      }
      if (handleDeviceChange && typeof navigator !== 'undefined' && navigator.mediaDevices) {
        navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      }
      if (audioRef.current) {
        if (playingListenerRef.current) {
          audioRef.current.removeEventListener('playing', playingListenerRef.current);
          playingListenerRef.current = null;
        }
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        if (audioRef.current.parentNode) {
          audioRef.current.parentNode.removeChild(audioRef.current);
        }
      }
    };
  }, [machine]);

  // Persistensi otomatis status pemutar ke SQLite
  useEffect(() => {
    if (window.musicApi) {
      window.musicApi.dbSavePlayback({
        currentTrack: state.currentTrack,
        positionSec: state.positionSec,
        paused: state.status !== 'playing',
        volume: state.volume,
        isMuted: state.isMuted,
      }).catch(() => {});
    }
  }, [state.currentTrack?.id, state.status, state.volume, state.isMuted]);

  useEffect(() => {
    if (window.musicApi && state.queue.length > 0) {
      window.musicApi.dbSaveQueue(state.queue).catch(() => {});
    }
  }, [state.queue]);

  useEffect(() => {
    if (state.currentTrack && state.status === 'playing' && window.musicApi) {
      window.musicApi.dbAddHistory(state.currentTrack).catch(() => {});
    }
  }, [state.currentTrack?.id, state.status]);

  // Optimasi B3: Prefetch stream lagu berikutnya di latar belakang saat lagu sedang berjalan
  useEffect(() => {
    if ((window as any).__disablePrefetchForBenchmark) {
      return;
    }

    const decision = evaluatePrefetchDecision(state, prefetchedTrackIdRef.current);

    if (decision.shouldPrefetch && decision.nextTrack && !isPrefetchingRef.current) {
      const nextTrack = decision.nextTrack;
      const nextVideoId = nextTrack.sourceId || (nextTrack.id.startsWith('ytmusic:') ? nextTrack.id.slice(8) : nextTrack.id);

      prefetchedTrackIdRef.current = nextVideoId;
      isPrefetchingRef.current = true;
      console.log(`[PlayerContext] [B3 Prefetch] Menyiapkan stream lagu berikutnya: '${nextTrack.title}' (${nextVideoId})`);

      const prefetchCall = window.musicApi?.prefetchStream
        ? window.musicApi.prefetchStream(nextVideoId)
        : window.musicApi?.resolveStream(nextVideoId);

      const t0Prefetch = performance.now();
      Promise.resolve(prefetchCall)
        .then((res) => {
          if (!res || !res.url) {
            console.warn('[PlayerContext] [B3 Prefetch] Prefetch dibatalkan atau gagal (tidak masuk cache):', nextVideoId);
            return;
          }
          const prefetchDurationMs = performance.now() - t0Prefetch;
          (window as any).__lastPrefetchStats = {
            videoId: nextVideoId,
            title: nextTrack.title,
            triggerSec: state.positionSec,
            prefetchDurationMs: Math.round(prefetchDurationMs),
          };
          console.log(`[PlayerContext] [B3 Prefetch] Stream lagu berikutnya siap di cache: ${nextVideoId} (${Math.round(prefetchDurationMs)}ms)`);
        })
        .catch((err) => {
          console.warn('[PlayerContext] [B3 Prefetch] Prefetch diabaikan/gagal:', err?.message || err);
        })
        .finally(() => {
          isPrefetchingRef.current = false;
        });
    }
  }, [state.status, state.positionSec, state.currentIndex, state.queue, state.repeatMode, state.isShuffled, state.currentTrack]);

  // Reset prefetchedTrackIdRef saat lagu berubah
  useEffect(() => {
    prefetchedTrackIdRef.current = null;
  }, [state.currentTrack?.id]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    showGlobalToast(msg, 'info');
    setTimeout(() => setToastMessage(null), 3000);
  }, [showGlobalToast]);

  const cycleRepeatMode = useCallback(() => {
    const nextMode = machine.cycleRepeatMode();
    window.musicApi?.dbSetSetting('repeat_mode', nextMode).catch(() => {});
    const label = nextMode === 'off' ? 'Ulang: Mati' : nextMode === 'all' ? 'Ulang: Semua Lagu' : 'Ulang: Satu Lagu';
    showToast(label);
  }, [machine, showToast]);

  const setRepeatMode = useCallback((mode: RepeatMode) => {
    machine.setRepeatMode(mode);
    window.musicApi?.dbSetSetting('repeat_mode', mode).catch(() => {});
  }, [machine]);

  const toggleShuffle = useCallback(() => {
    const nextShuffled = machine.toggleShuffle();
    window.musicApi?.dbSetSetting('shuffle', nextShuffled ? 'true' : 'false').catch(() => {});
    showToast(nextShuffled ? 'Acak Lagu: Aktif' : 'Acak Lagu: Nonaktif (Urutan Asal)');
  }, [machine, showToast]);

  const setShuffle = useCallback((enabled: boolean) => {
    machine.setShuffle(enabled);
    window.musicApi?.dbSetSetting('shuffle', enabled ? 'true' : 'false').catch(() => {});
  }, [machine]);

  const playNext = useCallback((track: Track, forceDuplicate = false) => {
    const key = track.sourceId || track.id;
    const isAlreadyIn = machine.getState().queue.some((t) => (t.sourceId || t.id) === key);

    if (isAlreadyIn && !forceDuplicate) {
      setPendingDuplicateQueue({ track, action: 'next' });
      return;
    }

    machine.playNext(track);
    showToast(forceDuplicate ? `"${track.title}" akan diputar berikutnya (duplikat)` : `"${track.title}" akan diputar berikutnya`);
  }, [machine, showToast]);

  const addToQueue = useCallback((track: Track, forceDuplicate = false) => {
    const key = track.sourceId || track.id;
    const isAlreadyIn = machine.getState().queue.some((t) => (t.sourceId || t.id) === key);

    if (isAlreadyIn && !forceDuplicate) {
      setPendingDuplicateQueue({ track, action: 'add' });
      return;
    }

    machine.addToQueue(track);
    showToast(forceDuplicate ? `"${track.title}" ditambahkan ke antrean (duplikat)` : `"${track.title}" ditambahkan ke antrean`);
  }, [machine, showToast]);

  const confirmDuplicateQueue = useCallback(() => {
    if (!pendingDuplicateQueue) return;
    const { track, action } = pendingDuplicateQueue;
    setPendingDuplicateQueue(null);
    if (action === 'add') {
      addToQueue(track, true);
    } else {
      playNext(track, true);
    }
  }, [pendingDuplicateQueue, addToQueue, playNext]);

  const cancelDuplicateQueue = useCallback(() => {
    setPendingDuplicateQueue(null);
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    machine.removeFromQueue(index);
    showToast('Lagu dihapus dari antrean');
  }, [machine, showToast]);

  const reorderQueue = useCallback(async (fromIndex: number, toIndex: number) => {
    machine.reorderQueue(fromIndex, toIndex);
    if (window.musicApi) {
      try {
        await window.musicApi.dbReorderQueue(fromIndex, toIndex);
      } catch (err) {
        console.error('[PlayerContext] Gagal menyimpan urutan antrean ke DB:', err);
      }
    }
  }, [machine]);

  const toggleQueueOpen = useCallback(() => {
    setIsQueueOpen((prev) => !prev);
  }, []);

  const value: PlayerContextValue = {
    state,
    toastMessage,
    play: () => {
      hasUserInteractedRef.current = true;
      machine.play();
    },
    pause: () => machine.pause(),
    togglePlay: () => {
      hasUserInteractedRef.current = true;
      machine.togglePlay();
    },
    seek: (pos: number) => machine.seek(pos),
    setVolume: (vol: number) => machine.setVolume(vol),
    toggleMute: () => machine.toggleMute(),
    previous: () => {
      hasUserInteractedRef.current = true;
      machine.previous();
    },
    next: () => {
      hasUserInteractedRef.current = true;
      machine.next();
    },
    setQueue: (tracks: readonly Track[], startIndex = 0, options?: { deduplicate?: boolean }) => {
      hasUserInteractedRef.current = true;
      const target = tracks[startIndex];
      if (target) {
        console.log(`[PlaybackTrace] Action=CLICKED, videoId=${target.sourceId || target.id}, title=${target.title}`);
      }
      machine.setQueue(tracks, startIndex, 'user_click', options);
    },
    replaceUpcomingQueue: (expectedTrackId: string, upcomingTracks: readonly Track[]) => {
      machine.replaceUpcomingQueue(expectedTrackId, upcomingTracks);
    },
    playTrack: (track: Track, queueContext?: readonly Track[]) => {
      hasUserInteractedRef.current = true;
      console.log(`[PlaybackTrace] Action=CLICKED, videoId=${track.sourceId || track.id}, title=${track.title}`);
      if (queueContext && queueContext.length > 0) {
        const idx = queueContext.findIndex((t) => t.id === track.id);
        machine.setQueue(queueContext, idx >= 0 ? idx : 0, 'user_click');
      } else {
        machine.setQueue([track], 0, 'user_click');
      }
    },
    retryPlay: () => {
      if (state.currentIndex >= 0 && state.currentIndex < state.queue.length) {
        machine.playIndex(state.currentIndex);
      } else {
        machine.play();
      }
    },
    showToast,
    cycleRepeatMode,
    setRepeatMode,
    toggleShuffle,
    setShuffle,
    playNext,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    isQueueOpen,
    setIsQueueOpen,
    isLyricsOpen,
    setIsLyricsOpen,
    toggleQueueOpen,
    pendingDuplicateQueue,
    confirmDuplicateQueue,
    cancelDuplicateQueue,
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && window.musicApi?.isTestHarness) {
      (window as any).__musickPlayerMachine = machine;
      (window as any).__playerContextForTest = value;
    }
  });

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
};

export const usePlayer = (): PlayerContextValue => {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer harus digunakan di dalam PlayerProvider');
  }
  return context;
};
