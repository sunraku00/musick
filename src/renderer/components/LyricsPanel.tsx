import React, { useEffect, useRef, useState } from 'react';
import type { LyricsLine, LyricsResult } from '../../shared/types';
import { usePlayer } from '../contexts/PlayerContext';
import { CloseIcon, LyricsIcon } from './Icons';

/** Kompensasi buffer audio & serangan vokal (ms) agar lirik tepat menempel pada suara penyanyi */
export const DEFAULT_VOCAL_LEAD_MS = 180;

export function findActiveLyricIndex(lines: readonly LyricsLine[], positionMs: number): number {
  if (!lines || lines.length === 0) return -1;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startMs <= positionMs) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function getActiveWordCount(
  text: string,
  startMs: number,
  endMs: number,
  positionMs: number
): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  if (positionMs <= startMs) return 1;
  // Batasi durasi nyanyi per frasa (~350 ms/kata) agar jeda instrumen panjang di akhir baris
  // tidak membuat sorotan kata merayap lambat di belakang vokal penyanyi.
  const rawGap = Math.max(400, endMs - startMs);
  const singDuration = Math.min(rawGap, Math.max(850, words.length * 350));
  if (positionMs >= startMs + singDuration) return words.length;
  const ratio = (positionMs - startMs) / singDuration;
  return Math.max(1, Math.min(words.length, Math.ceil(ratio * words.length)));
}

interface LyricsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  initialLyrics?: LyricsResult | null;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({ isOpen, onClose, initialLyrics = null }) => {
  const { state, seek } = usePlayer();
  const { currentTrack, positionSec, durationSec, status } = state;

  const [lyrics, setLyrics] = useState<LyricsResult | null>(initialLyrics);
  const [isLoading, setIsLoading] = useState(false);
  const [isAiGenerating, setIsAiGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [syncOffsetMs, setSyncOffsetMs] = useState(0);
  const [livePositionMs, setLivePositionMs] = useState<number>(positionSec * 1000);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  // Sinkronkan livePositionMs saat seek / pergantian lagu
  useEffect(() => {
    setLivePositionMs(positionSec * 1000);
  }, [positionSec, currentTrack?.id]);

  // Reset offset saat ganti lagu
  useEffect(() => {
    setSyncOffsetMs(0);
  }, [currentTrack?.id]);

  // Jam presisi tinggi 60 ms (~16 fps) HANYA saat panel lirik terbuka & audio sedang berputar
  // Menghilangkan keterlambatan 250-350 ms bawaan event HTML5 timeupdate.
  useEffect(() => {
    if (!isOpen || status !== 'playing' || typeof document === 'undefined') return;

    const tick = () => {
      const audioEl = document.querySelector('audio');
      if (audioEl && !audioEl.paused && Number.isFinite(audioEl.currentTime)) {
        setLivePositionMs(audioEl.currentTime * 1000);
      }
    };

    tick();
    const id = window.setInterval(tick, 60);
    return () => window.clearInterval(id);
  }, [isOpen, status, currentTrack?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !currentTrack) return;
    if (initialLyrics) {
      setLyrics(initialLyrics);
      return;
    }

    let cancelled = false;
    const sourceId = currentTrack.sourceId || currentTrack.id;
    const artistName = currentTrack.artists?.map((a) => a.name).join(', ') || '';
    const effectiveDur = Math.round(durationSec || currentTrack.durationSec || 0);
    setIsLoading(true);
    setIsAiGenerating(false);
    setLyrics(null);
    setErrorMsg(null);

    if (!window.musicApi?.getLyrics) {
      setIsLoading(false);
      setLyrics({ available: false, hasTimestamps: false, lines: [], text: '', source: null });
      return;
    }

    window.musicApi
      .getLyrics(sourceId, currentTrack.title, artistName, effectiveDur)
      .then(async (res) => {
        if (cancelled) return;
        if (res.available) {
          setLyrics(res);
          setIsLoading(false);
          return;
        }
        if (typeof window.musicApi?.generateAiLyrics === 'function') {
          setIsLoading(false);
          setIsAiGenerating(true);
          try {
            const aiRes = await window.musicApi.generateAiLyrics(sourceId);
            if (!cancelled) {
              setLyrics(aiRes);
              setIsAiGenerating(false);
            }
          } catch (aiErr: unknown) {
            if (!cancelled) {
              setIsAiGenerating(false);
              setErrorMsg(aiErr instanceof Error ? aiErr.message : 'Gagal membuat lirik dengan AI.');
            }
          }
          return;
        }
        setLyrics(res);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Gagal memuat lirik lagu.');
          setIsLoading(false);
          setIsAiGenerating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentTrack?.id, reloadNonce, initialLyrics]);

  const effectiveClockMs = livePositionMs + DEFAULT_VOCAL_LEAD_MS + syncOffsetMs;
  const activeIndex =
    lyrics?.available && lyrics.hasTimestamps ? findActiveLyricIndex(lyrics.lines, effectiveClockMs) : -1;

  useEffect(() => {
    if (activeIndex >= 0 && activeLineRef.current && typeof activeLineRef.current.scrollIntoView === 'function') {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex]);

  if (!isOpen) return null;

  const offsetSecLabel = `${syncOffsetMs >= 0 ? '+' : ''}${(syncOffsetMs / 1000).toFixed(1)}d`;

  return (
    <aside
      id="lyrics-panel"
      role="complementary"
      aria-label="Panel Lirik Lagu"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        width: '390px',
        maxWidth: '90vw',
        height: 'calc(100vh - 86px)',
        backgroundColor: 'var(--bg-surface)',
        borderLeft: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-panel)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 90,
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
          <span style={{ color: 'var(--accent-text)', display: 'inline-flex', flexShrink: 0 }}>
            <LyricsIcon size={17} />
          </span>
          <div style={{ minWidth: 0 }}>
            <h2 id="lyrics-panel-title" style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Lirik
            </h2>
            {currentTrack && (
              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {currentTrack.title}
              </div>
            )}
          </div>
        </div>

        {lyrics?.available && lyrics.hasTimestamps && (
          <div
            aria-label="Penyesuaian waktu lirik"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '2px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm)',
              padding: '2px 4px',
              flexShrink: 0,
            }}
          >
            <button
              id="btn-lyrics-offset-minus"
              type="button"
              onClick={() => setSyncOffsetMs((v) => v - 500)}
              title="Perlambat lirik 0,5 detik"
              aria-label="Perlambat lirik 0,5 detik"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-secondary)',
                fontSize: '11px',
                fontWeight: 700,
                padding: '2px 6px',
                cursor: 'pointer',
              }}
            >
              -0.5
            </button>
            <button
              id="btn-lyrics-offset-reset"
              type="button"
              onClick={() => setSyncOffsetMs(0)}
              title="Reset sinkronisasi waktu lirik"
              aria-label={`Sinkronisasi lirik ${offsetSecLabel}, klik untuk reset`}
              className="musick-tabular"
              style={{
                background: 'none',
                border: 'none',
                color: syncOffsetMs !== 0 ? 'var(--accent-text)' : 'var(--text-muted)',
                fontSize: '11px',
                fontWeight: 600,
                padding: '2px 4px',
                cursor: 'pointer',
              }}
            >
              {offsetSecLabel}
            </button>
            <button
              id="btn-lyrics-offset-plus"
              type="button"
              onClick={() => setSyncOffsetMs((v) => v + 500)}
              title="Percepat lirik 0,5 detik"
              aria-label="Percepat lirik 0,5 detik"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-secondary)',
                fontSize: '11px',
                fontWeight: 700,
                padding: '2px 6px',
                cursor: 'pointer',
              }}
            >
              +0.5
            </button>
          </div>
        )}

        <button
          id="btn-close-lyrics"
          type="button"
          onClick={onClose}
          aria-label="Tutup panel lirik"
          className="musick-icon-btn"
        >
          <CloseIcon size={16} />
        </button>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '22px 22px 40px' }}>
        {!currentTrack ? (
          <div id="lyrics-empty-track" style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--text-muted)', fontSize: '13px' }}>
            Putar lagu terlebih dahulu untuk melihat liriknya.
          </div>
        ) : isLoading ? (
          <div id="lyrics-loading" role="status" style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--text-secondary)', fontSize: '13px' }}>
            Memuat lirik lagu...
          </div>
        ) : isAiGenerating ? (
          <div id="lyrics-ai-generating" role="status" style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--text-secondary)', fontSize: '13px', lineHeight: 1.6 }}>
            <div style={{ fontWeight: 700, color: 'var(--accent)', marginBottom: '6px' }}>
              Membuat lirik dengan AI Whisper…
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Mentranskripsi vokal lagu secara lokal (±15–30 detik).
            </div>
          </div>
        ) : errorMsg ? (
          <div
            id="lyrics-error"
            role="alert"
            style={{
              backgroundColor: 'var(--danger-bg)',
              border: '1px solid var(--danger-border)',
              color: 'var(--danger)',
              padding: '14px 16px',
              borderRadius: 'var(--radius-md)',
              fontSize: '13px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="musick-btn-secondary"
              style={{ alignSelf: 'flex-start', minHeight: '34px', fontSize: '12px' }}
            >
              Coba Lagi
            </button>
          </div>
        ) : !lyrics || !lyrics.available ? (
          <div id="lyrics-unavailable" style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--text-muted)', fontSize: '13px', lineHeight: 1.5 }}>
            Lirik tidak tersedia untuk lagu ini.
          </div>
        ) : lyrics.hasTimestamps ? (
          <div id="lyrics-synced-list" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {lyrics.lines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPast = activeIndex >= 0 && idx < activeIndex;
              const words = (line.text || '...').split(/\s+/).filter(Boolean);
              const activeWords = isActive
                ? getActiveWordCount(line.text || '...', line.startMs, line.endMs, effectiveClockMs)
                : 0;
              return (
                <button
                  key={`${line.startMs}-${idx}`}
                  ref={isActive ? activeLineRef : null}
                  type="button"
                  onClick={() => seek(line.startMs / 1000)}
                  style={{
                    fontFamily: 'var(--font-display)',
                    textAlign: 'left',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 'var(--radius-sm)',
                    padding: '4px 2px',
                    color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                    opacity: isActive ? 1 : isPast ? 0.65 : 0.85,
                    fontSize: isActive ? '20px' : '16px',
                    fontWeight: isActive ? 700 : 500,
                    letterSpacing: '-0.01em',
                    lineHeight: 1.55,
                    cursor: 'pointer',
                    transition: 'font-size 0.14s ease, color 0.14s ease, opacity 0.14s ease',
                  }}
                >
                  {isActive
                    ? words.map((word, wIdx) => (
                        <span
                          key={wIdx}
                          style={{
                            color: wIdx < activeWords ? 'var(--text-primary)' : 'var(--text-muted)',
                            fontWeight: wIdx < activeWords ? 700 : 500,
                            transition: 'color 0.08s ease',
                          }}
                        >
                          {word}
                          {wIdx < words.length - 1 ? ' ' : ''}
                        </span>
                      ))
                    : line.text || '...'}
                </button>
              );
            })}
          </div>
        ) : (
          <div
            id="lyrics-static-text"
            style={{
              fontFamily: 'var(--font-display)',
              whiteSpace: 'pre-wrap',
              fontSize: '16.5px',
              fontWeight: 500,
              letterSpacing: '-0.005em',
              lineHeight: 1.85,
              color: 'var(--text-primary)',
            }}
          >
            {lyrics.text}
          </div>
        )}

        {lyrics?.available && lyrics.source && (
          <div
            id="lyrics-source-credit"
            style={{
              marginTop: '24px',
              paddingTop: '12px',
              borderTop: '1px solid var(--border-subtle)',
              fontSize: '11px',
              color: 'var(--text-muted)',
            }}
          >
            Sumber: {String(lyrics.source).replace(/^Source:\s*/i, '')}
          </div>
        )}
      </div>
    </aside>
  );
};
