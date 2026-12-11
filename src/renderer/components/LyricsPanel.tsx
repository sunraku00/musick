import React, { useEffect, useRef, useState } from 'react';
import type { LyricsCandidate, LyricsLine, LyricsResult } from '../../shared/types';
import { usePlayer } from '../contexts/PlayerContext';
import { parseClientLrcText } from '../utils/lrcParser';
import { CloseIcon, LyricsIcon, SearchIcon } from './Icons';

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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [syncOffsetMs, setSyncOffsetMs] = useState(0);
  const [livePositionMs, setLivePositionMs] = useState<number>(positionSec * 1000);
  const [isCustomActive, setIsCustomActive] = useState(false);
  const [isManageOpen, setIsManageOpen] = useState(false);
  const [manageTab, setManageTab] = useState<'search' | 'edit'>('search');
  const [lyricQuery, setLyricQuery] = useState('');
  const [lyricCandidates, setLyricCandidates] = useState<LyricsCandidate[]>([]);
  const [isSearchingLyrics, setIsSearchingLyrics] = useState(false);
  const [editorText, setEditorText] = useState('');
  const [isAlignPickMode, setIsAlignPickMode] = useState(false);
  const [isTapSyncOpen, setIsTapSyncOpen] = useState(false);
  const [tapLines, setTapLines] = useState<string[]>([]);
  const [tapTimesMs, setTapTimesMs] = useState<number[]>([]);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sinkronkan livePositionMs saat seek / pergantian lagu
  useEffect(() => {
    setLivePositionMs(positionSec * 1000);
  }, [positionSec, currentTrack?.id]);

  // Reset panel kelola & siapkan query default saat ganti lagu
  useEffect(() => {
    setSyncOffsetMs(0);
    setIsManageOpen(false);
    setIsAlignPickMode(false);
    setIsTapSyncOpen(false);
    setTapLines([]);
    setTapTimesMs([]);
    setLyricCandidates([]);
    if (currentTrack) {
      const artistName = currentTrack.artists?.map((a) => a.name).join(', ') || '';
      setLyricQuery(`${currentTrack.title} ${artistName}`.trim());
    }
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
    setLyrics(null);
    setIsCustomActive(false);
    setErrorMsg(null);

    const finishWithLyrics = (res: LyricsResult, customFlag: boolean) => {
      if (cancelled) return;
      setLyrics(res);
      setIsCustomActive(customFlag);
      setIsLoading(false);
      if (res.available && res.text) {
        setEditorText(
          res.hasTimestamps && res.lines.length > 0
            ? res.lines
                .map((l) => {
                  const totalSec = Math.max(0, l.startMs) / 1000;
                  const mm = Math.floor(totalSec / 60);
                  const ss = Math.floor(totalSec % 60);
                  const cs = Math.floor((l.startMs % 1000) / 10);
                  return `[${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}] ${l.text}`;
                })
                .join('\n')
            : res.text
        );
      } else {
        setEditorText('');
      }
    };

    const loadLyrics = async () => {
      try {
        if (window.musicApi?.dbGetCustomLyrics) {
          const saved = await window.musicApi.dbGetCustomLyrics(sourceId).catch(() => null);
          if (cancelled) return;
          if (saved && typeof saved.offsetMs === 'number') {
            setSyncOffsetMs(saved.offsetMs);
          }
          if (saved?.hasCustom && saved.lyrics?.available) {
            finishWithLyrics(saved.lyrics, true);
            return;
          }
        }

        if (!window.musicApi?.getLyrics) {
          finishWithLyrics({ available: false, hasTimestamps: false, lines: [], text: '', source: null }, false);
          return;
        }

        const res = await window.musicApi.getLyrics(sourceId, currentTrack.title, artistName, effectiveDur);
        finishWithLyrics(res, false);
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat lirik lagu.');
          setIsLoading(false);
        }
      }
    };

    void loadLyrics();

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
              onClick={() => {
                const next = syncOffsetMs - 500;
                setSyncOffsetMs(next);
                if (currentTrack) {
                  window.musicApi?.dbSaveLyricsOffset?.(currentTrack.sourceId || currentTrack.id, next).catch(() => {});
                }
              }}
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
              onClick={() => {
                setSyncOffsetMs(0);
                if (currentTrack) {
                  window.musicApi?.dbSaveLyricsOffset?.(currentTrack.sourceId || currentTrack.id, 0).catch(() => {});
                }
              }}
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
              onClick={() => {
                const next = syncOffsetMs + 500;
                setSyncOffsetMs(next);
                if (currentTrack) {
                  window.musicApi?.dbSaveLyricsOffset?.(currentTrack.sourceId || currentTrack.id, next).catch(() => {});
                }
              }}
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
            <button
              id="btn-lyrics-align-mode"
              type="button"
              onClick={() => setIsAlignPickMode((v) => !v)}
              title="Klik baris yang sedang dinyanyikan agar lirik langsung selaras dengan suara"
              aria-label="Mode pas-kan baris lirik ke suara"
              aria-pressed={isAlignPickMode}
              style={{
                background: isAlignPickMode ? 'var(--accent-soft)' : 'none',
                border: 'none',
                borderRadius: '4px',
                color: isAlignPickMode ? 'var(--accent-text)' : 'var(--text-secondary)',
                fontSize: '11px',
                fontWeight: 700,
                padding: '2px 6px',
                cursor: 'pointer',
              }}
            >
              Pas-kan
            </button>
          </div>
        )}

        {currentTrack && (
          <button
            id="btn-manage-lyrics"
            type="button"
            onClick={() => setIsManageOpen((v) => !v)}
            title="Cari atau edit lirik lagu ini"
            aria-label="Cari atau edit lirik lagu ini"
            className="nav-pill-btn"
            style={{
              height: '30px',
              padding: '0 10px',
              fontSize: '11.5px',
              borderColor: isManageOpen ? 'var(--accent-text)' : 'var(--border-subtle)',
              color: isManageOpen ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            <SearchIcon size={13} />
            <span>{isManageOpen ? 'Tutup' : 'Cari / Edit'}</span>
          </button>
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
        ) : isManageOpen ? (
          <div id="lyrics-manage-view" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className={`lib-chip${manageTab === 'search' ? ' is-active' : ''}`}
                onClick={() => setManageTab('search')}
              >
                Cari Lirik (LRCLIB)
              </button>
              <button
                type="button"
                className={`lib-chip${manageTab === 'edit' ? ' is-active' : ''}`}
                onClick={() => setManageTab('edit')}
              >
                Tempel / Impor .lrc
              </button>
              {isCustomActive && (
                <button
                  type="button"
                  className="lib-chip"
                  style={{ marginLeft: 'auto', color: 'var(--danger)' }}
                  onClick={() => {
                    const sourceId = currentTrack.sourceId || currentTrack.id;
                    window.musicApi?.dbDeleteCustomLyrics?.(sourceId).then(() => {
                      setIsManageOpen(false);
                      setReloadNonce((n) => n + 1);
                    }).catch(() => {});
                  }}
                >
                  Reset Otomatis
                </button>
              )}
            </div>

            {manageTab === 'search' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!lyricQuery.trim() || !window.musicApi?.searchLyricsCandidates) return;
                    setIsSearchingLyrics(true);
                    window.musicApi
                      .searchLyricsCandidates(lyricQuery.trim())
                      .then((cands) => setLyricCandidates(cands || []))
                      .catch(() => setLyricCandidates([]))
                      .finally(() => setIsSearchingLyrics(false));
                  }}
                  style={{ display: 'flex', gap: '8px' }}
                >
                  <input
                    type="text"
                    value={lyricQuery}
                    onChange={(e) => setLyricQuery(e.target.value)}
                    placeholder="Judul lagu & nama artis..."
                    aria-label="Cari lirik lagu"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: '8px 12px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border-strong)',
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-primary)',
                      fontSize: '13px',
                    }}
                  />
                  <button
                    type="submit"
                    className="musick-btn-primary"
                    style={{ minHeight: '36px', padding: '0 14px', fontSize: '12.5px' }}
                    disabled={isSearchingLyrics}
                  >
                    {isSearchingLyrics ? 'Mencari...' : 'Cari'}
                  </button>
                </form>

                {lyricCandidates.length === 0 && !isSearchingLyrics ? (
                  <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', padding: '12px 4px', lineHeight: 1.5 }}>
                    Ketik judul lagu atau artis lalu tekan <strong>Cari</strong> untuk memilih versi lirik yang paling cocok dengan suara lagu.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {lyricCandidates.map((cand, i) => (
                      <div
                        key={`${cand.id || i}-${cand.trackName}`}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-subtle)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {cand.trackName}
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {cand.artistName}
                            {cand.durationSec > 0 ? ` • ${Math.floor(cand.durationSec / 60)}:${String(cand.durationSec % 60).padStart(2, '0')}` : ''}
                            {cand.hasTimestamps ? ' • Tersinkron' : ' • Teks biasa'}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="musick-btn-secondary"
                          style={{ minHeight: '32px', padding: '0 12px', fontSize: '12px', flexShrink: 0 }}
                          onClick={() => {
                            const chosen: LyricsResult = {
                              available: true,
                              hasTimestamps: cand.hasTimestamps,
                              lines: cand.lines,
                              text: cand.text,
                              source: `${cand.source} (Dipilih)`,
                            };
                            const sourceId = currentTrack.sourceId || currentTrack.id;
                            window.musicApi?.dbSaveCustomLyrics?.(sourceId, chosen, syncOffsetMs).catch(() => {});
                            setLyrics(chosen);
                            setIsCustomActive(true);
                            setIsManageOpen(false);
                          }}
                        >
                          Pakai
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  Tempel lirik format <code>.lrc</code> (mis. <code>[00:12.50] Baris lirik</code>) agar tersinkron otomatis, atau tempel teks biasa.
                </div>
                <textarea
                  value={editorText}
                  onChange={(e) => setEditorText(e.target.value)}
                  rows={12}
                  placeholder={'[00:10.00] Contoh baris pertama\n[00:14.50] Contoh baris kedua'}
                  aria-label="Isi lirik kustom"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-strong)',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                    fontFamily: 'monospace',
                    fontSize: '12px',
                    lineHeight: 1.5,
                    resize: 'vertical',
                  }}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".lrc,.txt"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') setEditorText(reader.result);
                    };
                    reader.readAsText(file);
                    e.target.value = '';
                  }}
                />
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="musick-btn-secondary"
                    style={{ minHeight: '34px', fontSize: '12px' }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Muat File .lrc / .txt
                  </button>
                  <button
                    type="button"
                    className="musick-btn-primary"
                    style={{ minHeight: '34px', fontSize: '12.5px', padding: '0 16px' }}
                    onClick={() => {
                      const parsed = parseClientLrcText(editorText, 'Lirik Kustom (Lokal)');
                      if (!parsed.available) return;
                      const sourceId = currentTrack.sourceId || currentTrack.id;
                      window.musicApi?.dbSaveCustomLyrics?.(sourceId, parsed, syncOffsetMs).catch(() => {});
                      setLyrics(parsed);
                      setIsCustomActive(true);
                      setIsManageOpen(false);
                    }}
                  >
                    Simpan Lirik
                  </button>
                </div>
              </div>
            )}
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
          <div id="lyrics-unavailable" style={{ textAlign: 'center', padding: '32px 12px', color: 'var(--text-muted)', fontSize: '13px', lineHeight: 1.5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
            <span>Lirik tidak tersedia untuk lagu ini.</span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="musick-btn-secondary"
                style={{ minHeight: '34px', fontSize: '12px' }}
                onClick={() => {
                  setManageTab('search');
                  setIsManageOpen(true);
                }}
              >
                Cari Lirik Manual
              </button>
              <button
                type="button"
                className="musick-btn-secondary"
                style={{ minHeight: '34px', fontSize: '12px' }}
                onClick={() => {
                  setManageTab('edit');
                  setIsManageOpen(true);
                }}
              >
                Tempel / Impor .lrc
              </button>
            </div>
          </div>
        ) : isTapSyncOpen ? (
          <div id="lyrics-tap-sync-view" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Putar lagu, lalu tekan tombol <strong>Ketuk Baris Ini</strong> tepat saat penyanyi mulai menyanyikan baris di bawah:
            </div>
            <div
              style={{
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '6px' }} className="musick-tabular">
                Baris {Math.min(tapTimesMs.length + 1, tapLines.length)} dari {tapLines.length}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                {tapLines[tapTimesMs.length] || 'Semua baris sudah diberi waktu!'}
              </div>
              {tapLines[tapTimesMs.length + 1] && (
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '8px' }}>
                  Berikutnya: {tapLines[tapTimesMs.length + 1]}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="musick-btn-primary"
                style={{ flex: 1, minHeight: '42px', fontSize: '13px' }}
                disabled={tapTimesMs.length >= tapLines.length}
                onClick={() => {
                  const audioEl = document.querySelector('audio');
                  const nowMs = Math.round(
                    (audioEl && Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : positionSec) * 1000
                  );
                  setTapTimesMs((prev) => [...prev, nowMs]);
                }}
              >
                Ketuk Baris Ini
              </button>
              <button
                type="button"
                className="musick-btn-secondary"
                style={{ minHeight: '42px', fontSize: '12px' }}
                disabled={tapTimesMs.length === 0}
                onClick={() => setTapTimesMs((prev) => prev.slice(0, -1))}
              >
                Mundur 1
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', marginTop: '4px' }}>
              <button
                type="button"
                className="musick-btn-secondary"
                style={{ minHeight: '34px', fontSize: '12px' }}
                onClick={() => setIsTapSyncOpen(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="musick-btn-primary"
                style={{ minHeight: '34px', fontSize: '12.5px', padding: '0 16px' }}
                disabled={tapTimesMs.length === 0}
                onClick={() => {
                  const syncedLines: LyricsLine[] = tapTimesMs.map((startMs, i) => {
                    const nextStart = tapTimesMs[i + 1];
                    return {
                      text: tapLines[i],
                      startMs,
                      endMs: nextStart ? Math.max(startMs + 400, nextStart) : startMs + 4000,
                    };
                  });
                  const syncedResult: LyricsResult = {
                    available: true,
                    hasTimestamps: true,
                    lines: syncedLines,
                    text: syncedLines.map((l) => l.text).join('\n'),
                    source: `${lyrics?.source || 'Lokal'} (Disinkronkan)`,
                  };
                  const sourceId = currentTrack.sourceId || currentTrack.id;
                  window.musicApi?.dbSaveCustomLyrics?.(sourceId, syncedResult, 0).catch(() => {});
                  setSyncOffsetMs(0);
                  setLyrics(syncedResult);
                  setIsCustomActive(true);
                  setIsTapSyncOpen(false);
                }}
              >
                Simpan Sinkronisasi ({tapTimesMs.length} baris)
              </button>
            </div>
          </div>
        ) : lyrics.hasTimestamps ? (
          <div id="lyrics-synced-list" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {isAlignPickMode && (
              <div
                role="status"
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Klik baris lirik yang sedang dinyanyikan sekarang untuk menyelaraskan waktu secara instan.
              </div>
            )}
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
                  onClick={() => {
                    if (isAlignPickMode) {
                      const audioEl = document.querySelector('audio');
                      const nowMs = Math.round(
                        (audioEl && Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : positionSec) * 1000
                      );
                      const nextOffset = Math.round(line.startMs - nowMs - DEFAULT_VOCAL_LEAD_MS);
                      setSyncOffsetMs(nextOffset);
                      setIsAlignPickMode(false);
                      if (currentTrack) {
                        window.musicApi?.dbSaveLyricsOffset?.(currentTrack.sourceId || currentTrack.id, nextOffset).catch(() => {});
                      }
                      return;
                    }
                    seek(line.startMs / 1000);
                  }}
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                fontSize: '12px',
                color: 'var(--text-secondary)',
              }}
            >
              <span>Lirik ini belum punya penanda waktu.</span>
              <button
                id="btn-start-tap-sync"
                type="button"
                className="musick-btn-secondary"
                style={{ minHeight: '30px', padding: '0 10px', fontSize: '11.5px', flexShrink: 0 }}
                onClick={() => {
                  const linesList = lyrics.text
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter(Boolean);
                  setTapLines(linesList);
                  setTapTimesMs([]);
                  setIsTapSyncOpen(true);
                }}
              >
                Ketuk untuk Sinkronkan
              </button>
            </div>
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
