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
          <div id="lyrics-synced-list" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {lyrics.lines.map((line, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={`${line.startMs}-${idx}`}
                  ref={isActive ? activeLineRef : null}
                  type="button"
                  onClick={() => seek(line.startMs / 1000)}
                  style={{
                    textAlign: 'left',
                    background: isActive ? 'var(--accent-soft)' : 'transparent',
                    border: 'none',
                    borderRadius: 'var(--radius-sm)',
                    padding: '8px 10px',
                    color: isActive ? 'var(--accent-text)' : 'var(--text-secondary)',
                    fontSize: isActive ? '15px' : '14px',
                    fontWeight: isActive ? 700 : 500,
                    lineHeight: 1.5,
                    cursor: 'pointer',
                    transition: 'background-color 0.14s ease, color 0.14s ease',
                  }}
                >
                  {line.text || '...'}
                </button>
              );
            })}
          </div>
        ) : (
          <div
            id="lyrics-static-text"
            style={{
              whiteSpace: 'pre-wrap',
              fontSize: '14px',
              lineHeight: 1.75,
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
