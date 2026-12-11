import React, { useState } from 'react';
import { usePlayer } from '../contexts/PlayerContext';
import { useLibrary } from '../contexts/LibraryContext';
import { ID_STRINGS } from '../../shared/i18n/id';
import { AddToPlaylistModal } from './PlaylistModal';
import {
  HeartIcon,
  LyricsIcon,
  MusicNoteIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  PrevIcon,
  QueueIcon,
  ShuffleIcon,
  VolumeIcon,
} from './Icons';

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

const RepeatModeIcon: React.FC<{ size?: number; mode: 'off' | 'all' | 'one' }> = ({
  size = 17,
  mode,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ display: 'block', overflow: 'visible' }}
  >
    <polyline points="17 1 21 5 17 9" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <polyline points="7 23 3 19 7 15" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    {mode === 'one' && (
      <text
        x="12"
        y="14.5"
        fill="currentColor"
        stroke="none"
        fontSize="10"
        fontWeight="800"
        fontFamily="sans-serif"
        textAnchor="middle"
      >
        1
      </text>
    )}
  </svg>
);

export const PlayerBar: React.FC = () => {
  const {
    state,
    togglePlay,
    pause,
    seek,
    setVolume,
    toggleMute,
    previous,
    next,
    retryPlay,
    showToast,
    cycleRepeatMode,
    toggleShuffle,
    toggleQueueOpen,
    isQueueOpen,
    isLyricsOpen,
    setIsLyricsOpen,
  } = usePlayer();
  const { isLiked: checkLiked, toggleLike } = useLibrary();
  const { currentTrack, status, positionSec, durationSec, volume, isMuted, error } = state;

  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);

  const isCurrentTrackLiked = currentTrack ? checkLiked(currentTrack.id) : false;

  const handleToggleLike = async () => {
    if (!currentTrack) return;
    try {
      const nowLiked = await toggleLike(currentTrack);
      showToast(nowLiked ? 'Disimpan ke Lagu yang Disukai' : 'Dihapus dari Lagu yang Disukai');
    } catch (err) {
      console.error('Gagal toggle like:', err);
    }
  };

  const isPlaying = status === 'playing';
  const effectiveDuration = durationSec || currentTrack?.durationSec || 0;

  return (
    <footer className="musick-player-bar" aria-label="Kontrol Pemutar Musik">
      {/* Kiri: Info Lagu & Aksi Cepat */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: '1 1 260px', maxWidth: '340px', minWidth: '160px' }}>
        {currentTrack?.coverUrl ? (
          <img
            src={currentTrack.coverUrl}
            alt={currentTrack.title}
            loading="lazy"
            decoding="async"
            width={52}
            height={52}
            style={{ width: '52px', height: '52px', borderRadius: 'var(--radius-sm)', objectFit: 'cover', flexShrink: 0 }}
          />
        ) : (
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              flexShrink: 0,
            }}
          >
            <MusicNoteIcon size={20} />
          </div>
        )}

        <div style={{ overflow: 'hidden', flex: 1, minWidth: 0 }}>
          <div
            style={{
              color: 'var(--text-primary)',
              fontSize: '13px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
            title={currentTrack?.title}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentTrack?.title || ID_STRINGS.player.unknownTitle}
            </span>
            {status === 'loading' && (
              <span
                id="playerbar-loading-badge"
                style={{ fontSize: '11px', color: 'var(--accent-text)', fontWeight: 600, flexShrink: 0 }}
              >
                Memuat...
              </span>
            )}
          </div>
          <div
            style={{
              color: 'var(--text-secondary)',
              fontSize: '12px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              marginTop: '2px',
            }}
            title={currentTrack?.artists?.map((a) => a.name).join(', ')}
          >
            {currentTrack?.artists?.map((a) => a.name).join(', ') || ID_STRINGS.player.unknownArtist}
          </div>
          {status === 'error' && error && (
            <div
              id="playerbar-error-badge"
              style={{
                color: 'var(--danger)',
                fontSize: '11px',
                marginTop: '2px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {error.message}
              </span>
              <button
                id="btn-retry-playback"
                type="button"
                onClick={retryPlay}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--accent-text)',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  padding: 0,
                  flexShrink: 0,
                }}
              >
                Coba lagi
              </button>
            </div>
          )}
        </div>

        {currentTrack && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            <button
              id="btn-player-like"
              type="button"
              className="musick-icon-btn"
              title={isCurrentTrackLiked ? 'Hapus dari Lagu Disukai' : 'Suka lagu ini'}
              aria-label={isCurrentTrackLiked ? 'Hapus dari Lagu Disukai' : 'Suka lagu ini'}
              aria-pressed={isCurrentTrackLiked}
              onClick={handleToggleLike}
              style={{ color: isCurrentTrackLiked ? 'var(--liked)' : 'var(--text-secondary)' }}
            >
              <HeartIcon size={17} filled={isCurrentTrackLiked} />
            </button>

            <button
              id="btn-add-to-playlist"
              type="button"
              className="btn-add-to-playlist musick-icon-btn"
              title="Tambah ke Playlist"
              aria-label="Tambah ke Playlist"
              onClick={() => setIsPlaylistModalOpen(true)}
            >
              <PlusIcon size={17} />
            </button>
          </div>
        )}
      </div>

      {/* Tengah: Kontrol Pemutar & Slider Posisi */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '6px',
          flex: '1 1 320px',
          maxWidth: '520px',
          minWidth: '220px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {/* Tombol Acak (Shuffle) */}
          <button
            id="btn-shuffle"
            type="button"
            onClick={toggleShuffle}
            aria-pressed={state.isShuffled}
            aria-label={
              state.isShuffled
                ? 'Acak: Aktif. Klik untuk mematikan'
                : 'Acak: Nonaktif. Klik untuk mengaktifkan'
            }
            title={
              state.isShuffled
                ? 'Acak: Aktif. Klik untuk mematikan (kembali ke urutan asal)'
                : 'Acak: Nonaktif. Klik untuk mengaktifkan acak lagu'
            }
            style={{
              background: state.isShuffled ? 'var(--accent-soft)' : 'transparent',
              border: state.isShuffled ? '1px solid var(--accent-text)' : '1px solid transparent',
              color: state.isShuffled ? 'var(--accent-text)' : 'var(--text-secondary)',
              cursor: 'pointer',
              minWidth: '38px',
              minHeight: '36px',
              padding: '5px 8px',
              borderRadius: 'var(--radius-sm)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              transition: 'background-color 0.14s ease, color 0.14s ease',
            }}
          >
            <ShuffleIcon size={16} />
            <span
              style={{
                width: '4px',
                height: '4px',
                borderRadius: '50%',
                backgroundColor: 'var(--accent-text)',
                opacity: state.isShuffled ? 1 : 0,
              }}
            />
          </button>

          {/* Tombol Sebelumnya */}
          <button
            id="btn-previous"
            type="button"
            className="musick-icon-btn"
            onClick={previous}
            disabled={!currentTrack}
            aria-label={ID_STRINGS.player.previous}
            title={ID_STRINGS.player.previous}
          >
            <PrevIcon size={18} />
          </button>

          {/* Tombol Putar / Jeda (Focal Point Utama) */}
          <button
            id="btn-play-pause"
            type="button"
            onClick={() => {
              if (status === 'loading') {
                pause();
              } else {
                togglePlay();
              }
            }}
            disabled={!currentTrack && state.queue.length === 0}
            aria-label={
              status === 'loading'
                ? 'Batalkan pemuatan'
                : isPlaying
                ? ID_STRINGS.player.pause
                : ID_STRINGS.player.play
            }
            title={status === 'loading' ? 'Klik untuk membatalkan pemuatan' : isPlaying ? 'Jeda' : 'Putar'}
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              backgroundColor: 'var(--accent)',
              border: 'none',
              color: 'var(--accent-ink)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: currentTrack || state.queue.length > 0 ? 'pointer' : 'not-allowed',
              opacity: currentTrack || state.queue.length > 0 ? 1 : 0.4,
              transition: 'background-color 0.14s ease, transform 0.12s ease',
            }}
          >
            {status === 'loading' ? (
              <span style={{ fontSize: '12px', fontWeight: 700 }}>...</span>
            ) : isPlaying ? (
              <PauseIcon size={18} />
            ) : (
              <PlayIcon size={18} />
            )}
          </button>

          {/* Tombol Berikutnya */}
          <button
            id="btn-next"
            type="button"
            className="musick-icon-btn"
            onClick={next}
            disabled={!currentTrack}
            aria-label={ID_STRINGS.player.next}
            title={ID_STRINGS.player.next}
          >
            <NextIcon size={18} />
          </button>

          {/* Tombol Ulang (Repeat) */}
          <button
            id="btn-repeat"
            type="button"
            onClick={cycleRepeatMode}
            aria-pressed={state.repeatMode !== 'off'}
            aria-label={
              state.repeatMode === 'off'
                ? 'Ulang: Nonaktif. Klik untuk mengulang semua'
                : state.repeatMode === 'all'
                ? 'Ulang: Semua lagu. Klik untuk mengulang satu lagu'
                : 'Ulang: Satu lagu. Klik untuk mematikan'
            }
            title={
              state.repeatMode === 'off'
                ? 'Ulang: Nonaktif. Klik untuk mengulang semua lagu'
                : state.repeatMode === 'all'
                ? 'Ulang: Semua lagu aktif. Klik untuk mengulang satu lagu'
                : 'Ulang: Satu lagu aktif. Klik untuk mematikan ulang'
            }
            style={{
              background: state.repeatMode !== 'off' ? 'var(--accent-soft)' : 'transparent',
              border: state.repeatMode !== 'off' ? '1px solid var(--accent-text)' : '1px solid transparent',
              color: state.repeatMode !== 'off' ? 'var(--accent-text)' : 'var(--text-secondary)',
              cursor: 'pointer',
              minWidth: '38px',
              minHeight: '36px',
              padding: '5px 8px',
              borderRadius: 'var(--radius-sm)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              transition: 'background-color 0.14s ease, color 0.14s ease',
            }}
          >
            <RepeatModeIcon mode={state.repeatMode} />
            <span
              style={{
                width: '4px',
                height: '4px',
                borderRadius: '50%',
                backgroundColor: 'var(--accent-text)',
                opacity: state.repeatMode !== 'off' ? 1 : 0,
              }}
            />
          </button>
        </div>

        {/* Bilah Posisi Lagu */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%' }}>
          <span className="musick-tabular" style={{ fontSize: '11px', color: 'var(--text-muted)', width: '38px', textAlign: 'right' }}>
            {formatTime(positionSec)}
          </span>

          <input
            type="range"
            className="musick-range"
            aria-label="Posisi lagu"
            min={0}
            max={effectiveDuration || 100}
            value={positionSec}
            onChange={(e) => seek(Number(e.target.value))}
            disabled={!currentTrack}
            style={{
              flex: 1,
              accentColor: 'var(--accent-text)',
              cursor: currentTrack ? 'pointer' : 'default',
            }}
          />

          <span className="musick-tabular" style={{ fontSize: '11px', color: 'var(--text-muted)', width: '38px' }}>
            {formatTime(effectiveDuration)}
          </span>
        </div>
      </div>

      {/* Kanan: Volume & Panel Antrean */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '0 1 190px', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="musick-icon-btn"
          onClick={toggleMute}
          aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
          title={isMuted ? 'Nyalakan Suara (M)' : 'Bisukan Suara (M)'}
        >
          <VolumeIcon size={17} muted={isMuted || volume === 0} low={volume > 0 && volume < 0.5} />
        </button>

        <input
          type="range"
          className="musick-range"
          aria-label="Volume suara"
          min={0}
          max={1}
          step={0.01}
          value={isMuted ? 0 : volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          style={{ width: '88px', accentColor: 'var(--accent-text)' }}
        />

        <button
          id="btn-toggle-lyrics"
          type="button"
          className="musick-icon-btn"
          onClick={() => {
            const next = !isLyricsOpen;
            setIsLyricsOpen(next);
            if (next && isQueueOpen) toggleQueueOpen();
          }}
          aria-label="Lirik Lagu"
          aria-expanded={isLyricsOpen}
          title="Buka/Tutup Lirik Lagu"
          style={{
            color: isLyricsOpen ? 'var(--accent-text)' : 'var(--text-secondary)',
            backgroundColor: isLyricsOpen ? 'var(--accent-soft)' : 'transparent',
          }}
        >
          <LyricsIcon size={18} />
        </button>

        <button
          id="btn-toggle-queue"
          type="button"
          className="musick-icon-btn"
          onClick={() => {
            if (!isQueueOpen && isLyricsOpen) setIsLyricsOpen(false);
            toggleQueueOpen();
          }}
          aria-label="Antrean Pemutaran"
          aria-expanded={isQueueOpen}
          title="Buka/Tutup Antrean Pemutaran"
          style={{
            color: isQueueOpen ? 'var(--accent-text)' : 'var(--text-secondary)',
            backgroundColor: isQueueOpen ? 'var(--accent-soft)' : 'transparent',
          }}
        >
          <QueueIcon size={18} />
        </button>
      </div>

      {isPlaylistModalOpen && currentTrack && (
        <AddToPlaylistModal
          track={currentTrack}
          isOpen={true}
          onClose={() => setIsPlaylistModalOpen(false)}
          onSuccess={(pName, isDup) => {
            showToast(isDup ? `Lagu ditambahkan ke ${pName} (duplikat)` : `Lagu ditambahkan ke ${pName}`);
          }}
        />
      )}
    </footer>
  );
};
