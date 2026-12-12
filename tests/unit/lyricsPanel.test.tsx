import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import { LyricsPanel, findActiveLyricIndex, getActiveWordCount } from '../../src/renderer/components/LyricsPanel';
import { FloatingLyricsOverlay } from '../../src/renderer/components/FloatingLyricsOverlay';
import type { LyricsLine, Track } from '../../src/shared/types';

const mockTrack: Track = {
  id: 'ytmusic:vmS5PFTn6tE',
  source: 'ytmusic',
  sourceId: 'vmS5PFTn6tE',
  title: 'Tunggu Aku Di Jakarta',
  artists: [{ id: 'ytmusic:art1', name: 'Sheila On 7' }],
  durationSec: 270,
  isAvailable: true,
};

let mockPositionSec = 12;

vi.mock('../../src/renderer/contexts/PlayerContext', () => ({
  usePlayer: () => ({
    state: {
      status: 'playing',
      currentTrack: mockTrack,
      queue: [mockTrack],
      currentIndex: 0,
      positionSec: mockPositionSec,
      durationSec: 270,
      volume: 0.8,
      isMuted: false,
      isShuffled: false,
      repeatMode: 'off',
      error: null,
    },
    seek: vi.fn(),
  }),
}));

describe('Fitur Lirik (LyricsPanel & findActiveLyricIndex)', () => {
  it('findActiveLyricIndex memilih baris lirik aktif berdasarkan posisi waktu ms', () => {
    const lines: LyricsLine[] = [
      { text: 'Baris 1', startMs: 5000, endMs: 10000 },
      { text: 'Baris 2', startMs: 10000, endMs: 16000 },
      { text: 'Baris 3', startMs: 16000, endMs: 22000 },
    ];
    expect(findActiveLyricIndex(lines, 2000)).toBe(-1);
    expect(findActiveLyricIndex(lines, 5000)).toBe(0);
    expect(findActiveLyricIndex(lines, 12500)).toBe(1);
    expect(findActiveLyricIndex(lines, 30000)).toBe(2);
    expect(findActiveLyricIndex([], 5000)).toBe(-1);
  });

  it('getActiveWordCount menerangi kata sesuai tempo nyanyi alami dan tidak merayap lambat saat ada jeda instrumen panjang', () => {
    const text = 'I know a place';
    // Baris 4 kata tetapi jarak ke baris berikutnya 9,66 detik (ada jeda gitar ~8 detik)
    expect(getActiveWordCount(text, 44670, 54330, 44670)).toBe(1);
    expect(getActiveWordCount(text, 44670, 54330, 45370)).toBe(2);
    // Dalam 1,5 detik seluruh 4 kata sudah menyala penuh tanpa menunggu detik ke-54
    expect(getActiveWordCount(text, 44670, 54330, 46200)).toBe(4);
  });

  it('merender pesan tidak tersedia bila available === false', () => {
    const html = renderToStaticMarkup(
      <LyricsPanel
        isOpen={true}
        onClose={() => {}}
        initialLyrics={{ available: false, hasTimestamps: false, lines: [], text: '', source: null }}
      />
    );
    expect(html).toContain('id="lyrics-unavailable"');
    expect(html).toContain('Lirik tidak tersedia untuk lagu ini.');
  });

  it('merender teks lirik statis dan kredit sumber bila hasTimestamps === false', () => {
    const html = renderToStaticMarkup(
      <LyricsPanel
        isOpen={true}
        onClose={() => {}}
        initialLyrics={{
          available: true,
          hasTimestamps: false,
          lines: [],
          text: 'Aku di sini dan kau di sana',
          source: 'LyricFind',
        }}
      />
    );
    expect(html).toContain('id="lyrics-static-text"');
    expect(html).toContain('Aku di sini dan kau di sana');
    expect(html).toContain('Sumber: LyricFind');
  });

  it('merender daftar lirik bertimestamp dan menyorot baris aktif sesuai positionSec', () => {
    mockPositionSec = 12;
    const html = renderToStaticMarkup(
      <LyricsPanel
        isOpen={true}
        onClose={() => {}}
        initialLyrics={{
          available: true,
          hasTimestamps: true,
          lines: [
            { text: 'Baris pertama', startMs: 4000, endMs: 9000 },
            { text: 'Baris kedua aktif', startMs: 9000, endMs: 15000 },
          ],
          text: 'Baris pertama\nBaris kedua aktif',
          source: 'Musixmatch',
        }}
      />
    );
    expect(html).toContain('id="lyrics-synced-list"');
    expect(html).toContain('font-size:20px');
    expect(html).toContain('Baris </span>');
    expect(html).toContain('kedua </span>');
    expect(html).toContain('aktif</span>');
    expect(html).toContain('Sumber: Musixmatch');
  });

  it('FloatingLyricsOverlay tidak merender apa pun saat visible === false dan merender kapsul tipis notch-style saat visible === true', () => {
    const hiddenHtml = renderToStaticMarkup(
      <FloatingLyricsOverlay
        initialPayload={{
          visible: false,
          title: 'About You',
          artist: 'The 1975',
          coverUrl: 'https://example.com/cover.jpg',
          currentLine: 'I know a place',
          nextLine: '',
          activeWords: 2,
          totalWords: 4,
          theme: 'dark',
        }}
      />
    );
    expect(hiddenHtml).toBe('');

    const visibleHtml = renderToStaticMarkup(
      <FloatingLyricsOverlay
        initialPayload={{
          visible: true,
          title: 'About You',
          artist: 'The 1975',
          coverUrl: 'https://example.com/cover.jpg',
          currentLine: 'I know a place',
          nextLine: "It's somewhere I go",
          activeWords: 2,
          totalWords: 4,
          theme: 'dark',
        }}
      />
    );
    expect(visibleHtml).toContain('id="floating-lyrics-overlay"');
    expect(visibleHtml).toContain('id="floating-lyrics-pill"');
    expect(visibleHtml).toContain('id="floating-lyrics-cover"');
    expect(visibleHtml).toContain('border-radius:0 0 14px 14px');
    expect(visibleHtml).toContain('pointer-events:none');
    expect(visibleHtml).toContain('I </span>');
    expect(visibleHtml).toContain('know </span>');
  });
});
