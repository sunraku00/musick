import React, { useState } from 'react';
import { usePlayer } from '../contexts/PlayerContext';
import { useLibrary } from '../contexts/LibraryContext';
import { ID_STRINGS } from '../../shared/i18n/id';
import { AddToPlaylistModal } from './PlaylistModal';

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

const ShuffleIcon: React.FC<{ size?: number; color?: string }> = ({ size = 18, color = 'currentColor' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ display: 'block' }}
  >
    <polyline points="16 3 21 3 21 8" />
    <line x1="4" y1="20" x2="21" y2="3" />
    <polyline points="21 16 21 21 16 21" />
    <line x1="15" y1="15" x2="21" y2="21" />
    <line x1="4" y1="4" x2="9" y2="9" />
  </svg>
);

const RepeatIcon: React.FC<{ size?: number; color?: string; mode: 'off' | 'all' | 'one' }> = ({
  size = 18,
  color = 'currentColor',
  mode,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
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
        fill={color}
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
  const progressPercent = effectiveDuration > 0 ? (positionSec / effectiveDuration) * 100 : 0;

  return (
    <footer
      style={{
        height: '84px',
        backgroundColor: '#181818',
        borderTop: '1px solid #282828',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 20px',
        userSelect: 'none',
        zIndex: 100,
      }}
    >
      {/* Kiri: Info Lagu & Tombol Like/Playlist */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', width: '320px', minWidth: '180px' }}>
        {currentTrack?.coverUrl ? (
          <img
            src={currentTrack.coverUrl}
            alt={currentTrack.title}
            loading="lazy"
            decoding="async"
            width={52}
            height={52}
            style={{ width: '52px', height: '52px', borderRadius: '4px', objectFit: 'cover' }}
          />
        ) : (
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '4px',
              backgroundColor: '#282828',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#777777',
              fontSize: '20px',
            }}
          >
            🎵
          </div>
        )}

        <div style={{ overflow: 'hidden', flex: 1 }}>
          <div
            style={{
              color: '#ffffff',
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
              <span id="playerbar-loading-badge" style={{ fontSize: '11px', color: '#1db954', fontWeight: 500, flexShrink: 0 }}>
                ⏳ Memuat...
              </span>
            )}
          </div>
          <div
            style={{
              color: '#b3b3b3',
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
            <div id="playerbar-error-badge" style={{ color: '#ff6b6b', fontSize: '11px', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>{error.message}</span>
              <button
                id="btn-retry-playback"
                onClick={retryPlay}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#1db954',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  padding: 0,
                }}
              >
                Coba lagi
              </button>
            </div>
          )}
        </div>

        {currentTrack && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              id="btn-player-like"
              title={isCurrentTrackLiked ? 'Hapus dari Lagu Disukai' : 'Suka lagu ini'}
              onClick={handleToggleLike}
              style={{
                background: 'none',
                border: 'none',
                color: isCurrentTrackLiked ? '#e2264d' : '#888888',
                fontSize: '16px',
                cursor: 'pointer',
                padding: '4px',
                transition: 'transform 0.1s, color 0.15s',
              }}
            >
              {isCurrentTrackLiked ? '❤️' : '🤍'}
            </button>

            <button
              id="btn-add-to-playlist"
              className="btn-add-to-playlist"
              title="Tambah ke Playlist"
              onClick={() => setIsPlaylistModalOpen(true)}
              style={{
                background: 'none',
                border: 'none',
                color: '#888888',
                fontSize: '15px',
                cursor: 'pointer',
                padding: '4px',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#ffffff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#888888')}
            >
              ➕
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
          width: '45%',
          maxWidth: '560px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {/* Tombol Acak (Shuffle) */}
          <button
            id="btn-shuffle"
            onClick={toggleShuffle}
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
              background: state.isShuffled ? 'rgba(29, 185, 84, 0.15)' : 'transparent',
              border: 'none',
              color: state.isShuffled ? '#1db954' : '#a0a0a0',
              cursor: 'pointer',
              padding: '6px 8px',
              borderRadius: '6px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2px',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              if (!state.isShuffled) e.currentTarget.style.color = '#ffffff';
              else e.currentTarget.style.backgroundColor = 'rgba(29, 185, 84, 0.25)';
            }}
            onMouseLeave={(e) => {
              if (!state.isShuffled) e.currentTarget.style.color = '#a0a0a0';
              else e.currentTarget.style.backgroundColor = 'rgba(29, 185, 84, 0.15)';
            }}
          >
            <ShuffleIcon color={state.isShuffled ? '#1db954' : undefined} />
            <span
              style={{
                width: '4px',
                height: '4px',
                borderRadius: '50%',
                backgroundColor: '#1db954',
                opacity: state.isShuffled ? 1 : 0,
                transition: 'opacity 0.15s ease',
              }}
            />
          </button>

          {/* Tombol Sebelumnya */}
          <button
            id="btn-previous"
            onClick={previous}
            disabled={!currentTrack}
            aria-label={ID_STRINGS.player.previous}
            style={{
              background: 'none',
              border: 'none',
              color: currentTrack ? '#b3b3b3' : '#555555',
              fontSize: '18px',
              cursor: currentTrack ? 'pointer' : 'default',
              padding: '6px',
              transition: 'color 0.15s',
            }}
            onMouseEnter={(e) => {
              if (currentTrack) e.currentTarget.style.color = '#ffffff';
            }}
            onMouseLeave={(e) => {
              if (currentTrack) e.currentTarget.style.color = '#b3b3b3';
            }}
          >
            ⏮
          </button>

          {/* Tombol Putar / Jeda / Batal Memuat */}
          <button
            id="btn-play-pause"
            onClick={() => {
              if (status === 'loading') {
                pause(); // Batalkan pemuatan
              } else {
                togglePlay();
              }
            }}
            disabled={!currentTrack && state.queue.length === 0}
            aria-label={status === 'loading' ? 'Batalkan pemuatan' : isPlaying ? ID_STRINGS.player.pause : ID_STRINGS.player.play}
            title={status === 'loading' ? 'Klik untuk membatalkan pemuatan' : isPlaying ? 'Jeda' : 'Putar'}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              backgroundColor: '#ffffff',
              border: 'none',
              color: '#000000',
              fontSize: '16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: currentTrack || state.queue.length > 0 ? 'pointer' : 'default',
              transition: 'transform 0.1s, background-color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.06)')}
            onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
          >
            {status === 'loading' ? '⏳' : isPlaying ? '⏸' : '▶'}
          </button>

          {/* Tombol Berikutnya */}
          <button
            id="btn-next"
            onClick={next}
            disabled={!currentTrack}
            aria-label={ID_STRINGS.player.next}
            style={{
              background: 'none',
              border: 'none',
              color: currentTrack ? '#b3b3b3' : '#555555',
              fontSize: '18px',
              cursor: currentTrack ? 'pointer' : 'default',
              padding: '6px',
              transition: 'color 0.15s',
            }}
            onMouseEnter={(e) => {
              if (currentTrack) e.currentTarget.style.color = '#ffffff';
            }}
            onMouseLeave={(e) => {
              if (currentTrack) e.currentTarget.style.color = '#b3b3b3';
            }}
          >
            ⏭
          </button>

          {/* Tombol Ulang (Repeat) */}
          <button
            id="btn-repeat"
            onClick={cycleRepeatMode}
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
              background: state.repeatMode !== 'off' ? 'rgba(29, 185, 84, 0.15)' : 'transparent',
              border: 'none',
              color: state.repeatMode !== 'off' ? '#1db954' : '#a0a0a0',
              cursor: 'pointer',
              padding: '6px 8px',
              borderRadius: '6px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2px',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              if (state.repeatMode === 'off') e.currentTarget.style.color = '#ffffff';
              else e.currentTarget.style.backgroundColor = 'rgba(29, 185, 84, 0.25)';
            }}
            onMouseLeave={(e) => {
              if (state.repeatMode === 'off') e.currentTarget.style.color = '#a0a0a0';
              else e.currentTarget.style.backgroundColor = 'rgba(29, 185, 84, 0.15)';
            }}
          >
            <RepeatIcon mode={state.repeatMode} color={state.repeatMode !== 'off' ? '#1db954' : undefined} />
            <span
              style={{
                width: '4px',
                height: '4px',
                borderRadius: '50%',
                backgroundColor: '#1db954',
                opacity: state.repeatMode !== 'off' ? 1 : 0,
                transition: 'opacity 0.15s ease',
              }}
            />
          </button>
        </div>

        {/* Track Bar (Scrubber) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }}>
          <span style={{ fontSize: '11px', color: '#b3b3b3', width: '38px', textAlign: 'right' }}>
            {formatTime(positionSec)}
          </span>

          <input
            type="range"
            min={0}
            max={effectiveDuration || 100}
            value={positionSec}
            onChange={(e) => seek(Number(e.target.value))}
            disabled={!currentTrack}
            style={{
              flex: 1,
              height: '4px',
              appearance: 'none',
              backgroundColor: '#4d4d4d',
              borderRadius: '2px',
              outline: 'none',
              cursor: currentTrack ? 'pointer' : 'default',
              accentColor: '#1db954',
            }}
          />

          <span style={{ fontSize: '11px', color: '#b3b3b3', width: '38px' }}>
            {formatTime(effectiveDuration)}
          </span>
        </div>
      </div>

      {/* Kanan: Kontrol Volume */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '180px', justifyContent: 'flex-end' }}>
        <button
          onClick={toggleMute}
          style={{
            background: 'none',
            border: 'none',
            color: '#b3b3b3',
            fontSize: '16px',
            cursor: 'pointer',
            padding: '4px',
          }}
          title={isMuted ? 'Nyalakan Suara (M)' : 'Bisukan Suara (M)'}
        >
          {isMuted || volume === 0 ? '🔇' : volume < 0.5 ? '🔉' : '🔊'}
        </button>

        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={isMuted ? 0 : volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          style={{
            width: '90px',
            height: '4px',
            appearance: 'none',
            backgroundColor: '#4d4d4d',
            borderRadius: '2px',
            outline: 'none',
            cursor: 'pointer',
            accentColor: '#1db954',
          }}
        />

        {/* Tombol Toggle Panel Antrean */}
        <button
          id="btn-toggle-queue"
          onClick={toggleQueueOpen}
          aria-label="Antrean Pemutaran"
          title="Buka/Tutup Antrean Pemutaran"
          style={{
            background: 'none',
            border: 'none',
            color: isQueueOpen ? '#1db954' : '#b3b3b3',
            fontSize: '16px',
            cursor: 'pointer',
            padding: '6px',
            marginLeft: '4px',
            transition: 'color 0.15s, transform 0.1s',
          }}
          onMouseEnter={(e) => {
            if (!isQueueOpen) e.currentTarget.style.color = '#ffffff';
          }}
          onMouseLeave={(e) => {
            if (!isQueueOpen) e.currentTarget.style.color = '#b3b3b3';
          }}
        >
          📑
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
