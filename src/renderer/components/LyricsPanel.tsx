import React, { useEffect, useRef, useState } from 'react';
import type { LyricsLine, LyricsResult } from '../../shared/types';
import { usePlayer } from '../contexts/PlayerContext';
import { CloseIcon, LyricsIcon } from './Icons';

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
  const duration = Math.max(400, endMs - startMs);
  if (positionMs >= startMs + duration) return words.length;
  const ratio = (positionMs - startMs) / duration;
  return Math.max(1, Math.min(words.length, Math.ceil(ratio * words.length)));
}

interface LyricsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  initialLyrics?: LyricsResult | null;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({ isOpen, onClose, initialLyrics = null }) => {
  const { state, seek } = usePlayer();
  const { currentTrack, positionSec } = state;

  const [lyrics, setLyrics] = useState<LyricsResult | null>(initialLyrics);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);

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
    setIsLoading(true);
    setErrorMsg(null);

    if (!window.musicApi?.getLyrics) {
      setIsLoading(false);
      setLyrics({ available: false, hasTimestamps: false, lines: [], text: '', source: null });
      return;
    }

    window.musicApi
      .getLyrics(sourceId, currentTrack.title, artistName)
      .then((res) => {
        if (!cancelled) {
          setLyrics(res);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Gagal memuat lirik lagu.');
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentTrack?.id, reloadNonce, initialLyrics]);

  const activeIndex =
    lyrics?.available && lyrics.hasTimestamps ? findActiveLyricIndex(lyrics.lines, positionSec * 1000) : -1;

  useEffect(() => {
    if (activeIndex >= 0 && activeLineRef.current && typeof activeLineRef.current.scrollIntoView === 'function') {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex]);

  if (!isOpen) return null;

  return (
    <aside
      id="lyrics-panel"
      role="complementary"
      aria-label="Panel Lirik Lagu"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        width: '380px',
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
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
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
      <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
        {!currentTrack ? (
          <div id="lyrics-empty-track" style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--text-muted)', fontSize: '13px' }}>
            Putar lagu terlebih dahulu untuk melihat liriknya.
          </div>
        ) : isLoading ? (
          <div id="lyrics-loading" role="status" style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--text-secondary)', fontSize: '13px' }}>
            Memuat lirik lagu...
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
          <div id="lyrics-synced-list" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {lyrics.lines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const words = (line.text || '...').split(/\s+/).filter(Boolean);
              const activeWords = isActive
                ? getActiveWordCount(line.text || '...', line.startMs, line.endMs, positionSec * 1000)
                : 0;
              return (
                <button
                  key={`${line.startMs}-${idx}`}
                  ref={isActive ? activeLineRef : null}
                  type="button"
                  onClick={() => seek(line.startMs / 1000)}
                  style={{
                    textAlign: 'left',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 'var(--radius-sm)',
                    padding: '4px 2px',
                    color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                    fontSize: isActive ? '19px' : '16px',
                    fontWeight: isActive ? 700 : 500,
                    lineHeight: 1.5,
                    cursor: 'pointer',
                    transition: 'font-size 0.16s ease, color 0.16s ease',
                  }}
                >
                  {isActive
                    ? words.map((word, wIdx) => (
                        <span
                          key={wIdx}
                          style={{
                            color: wIdx < activeWords ? 'var(--text-primary)' : 'var(--text-muted)',
                            fontWeight: wIdx < activeWords ? 700 : 500,
                            transition: 'color 0.12s ease',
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
              whiteSpace: 'pre-wrap',
              fontSize: '16px',
              fontWeight: 500,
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
            Sumber: {lyrics.source}
          </div>
        )}
      </div>
    </aside>
  );
};
