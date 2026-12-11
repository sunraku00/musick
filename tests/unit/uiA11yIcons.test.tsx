import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import * as Icons from '../../src/renderer/components/Icons';
import { ConfirmModal } from '../../src/renderer/components/ConfirmModal';
import { RestorePreviewModal } from '../../src/renderer/components/RestorePreviewModal';
import { VirtualizedTrackList } from '../../src/renderer/components/VirtualizedTrackList';
import { PlayerBar } from '../../src/renderer/components/PlayerBar';
import type { Track } from '../../src/shared/types';

const mockTrack: Track = {
  id: 'ytmusic:k1BfsO0mxWQ',
  source: 'ytmusic',
  sourceId: 'k1BfsO0mxWQ',
  title: 'Kangen',
  artists: [{ id: 'ytmusic:art1', name: 'Dewa 19' }],
  durationSec: 320,
  isAvailable: true,
};

vi.mock('../../src/renderer/contexts/LibraryContext', () => ({
  useLibrary: () => ({
    isLiked: (id: string) => id === 'ytmusic:k1BfsO0mxWQ',
    toggleLike: vi.fn(),
    playlists: [],
    likedCount: 3,
    isLoading: false,
  }),
}));

let mockRepeatMode: 'off' | 'all' | 'one' = 'off';
let mockIsShuffled = false;

vi.mock('../../src/renderer/contexts/PlayerContext', () => ({
  usePlayer: () => ({
    state: {
      status: 'paused',
      currentTrack: mockTrack,
      queue: [mockTrack],
      currentIndex: 0,
      positionSec: 42,
      durationSec: 320,
      volume: 0.8,
      isMuted: false,
      isShuffled: mockIsShuffled,
      repeatMode: mockRepeatMode,
      error: null,
    },
    togglePlayPause: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
    seek: vi.fn(),
    setVolume: vi.fn(),
    toggleMute: vi.fn(),
    toggleShuffle: vi.fn(),
    cycleRepeatMode: vi.fn(),
    playNext: vi.fn(),
    addToQueue: vi.fn(),
    isQueueOpen: false,
    toggleQueue: vi.fn(),
  }),
}));

describe('UI Redesign TDD — Aksesibilitas Ikon & aria-label (Langkah C.1)', () => {
  it('seluruh 26 komponen SVG di Icons.tsx memiliki aria-hidden="true" dan viewBox="0 0 24 24"', () => {
    const iconEntries = Object.entries(Icons).filter(([, Comp]) => typeof Comp === 'function');
    expect(iconEntries.length).toBeGreaterThanOrEqual(26);

    for (const [name, Comp] of iconEntries) {
      const html = renderToStaticMarkup(React.createElement(Comp as React.FC<{ size?: number }>, { size: 18 }));
      expect(html, `${name} harus merender <svg>`).toContain('<svg');
      expect(html, `${name} wajib memiliki aria-hidden="true"`).toContain('aria-hidden="true"');
      expect(html, `${name} wajib memiliki viewBox="0 0 24 24"`).toContain('viewBox="0 0 24 24"');
    }
  });

  it('HeartIcon mendukung varian filled maupun outline dengan tetap aria-hidden="true"', () => {
    const outlineHtml = renderToStaticMarkup(<Icons.HeartIcon filled={false} />);
    const filledHtml = renderToStaticMarkup(<Icons.HeartIcon filled={true} />);
    expect(outlineHtml).toContain('fill="none"');
    expect(filledHtml).toContain('fill="currentColor"');
    expect(filledHtml).toContain('aria-hidden="true"');
  });

  it('VirtualizedTrackList merender aria-label spesifik judul lagu pada keempat tombol aksi ikon', () => {
    const html = renderToStaticMarkup(
      <VirtualizedTrackList
        tracks={[mockTrack]}
        currentTrackId={null}
        onTrackClick={() => {}}
        onAddToPlaylist={() => {}}
      />
    );
    expect(html).toContain('aria-label="Putar Kangen berikutnya"');
    expect(html).toContain('aria-label="Tambah Kangen ke antrean"');
    expect(html).toContain('aria-label="Tambah Kangen ke playlist"');
    expect(html).toContain('aria-label="Hapus Kangen dari Lagu Disukai"');
  });

  it('ConfirmModal (Hapus Playlist) merender dialog aksesibel dengan aria-modal dan tombol Batal/Hapus', () => {
    const html = renderToStaticMarkup(
      <ConfirmModal
        isOpen={true}
        title="Hapus Playlist"
        message='Yakin ingin menghapus playlist "Lari"?'
        confirmText="Hapus"
        cancelText="Batal"
        isDestructive={true}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="confirm-modal-title"');
    expect(html).toContain('>Batal</button>');
    expect(html).toContain('>Hapus</button>');
  });

  it('RestorePreviewModal merender dialog aksesibel dan opsi radio merge/replace', () => {
    const html = renderToStaticMarkup(
      <RestorePreviewModal
        isOpen={true}
        summary={{
          playlistCount: 2,
          likedTrackCount: 5,
          totalTrackCount: 15,
          hasHistory: true,
          unavailableTrackCount: 0,
        }}
        mode="merge"
        onModeChange={() => {}}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('id="radio-mode-merge"');
    expect(html).toContain('id="radio-mode-replace"');
  });

  it('PlayerBar memberikan aria-label eksplisit pada setiap kontrol ikon dan memperbarui label acak/ulang sesuai state', () => {
    mockIsShuffled = false;
    mockRepeatMode = 'off';
    const offHtml = renderToStaticMarkup(<PlayerBar />);
    expect(offHtml).toContain('aria-label="Acak: Nonaktif. Klik untuk mengaktifkan"');
    expect(offHtml).toContain('aria-label="Ulang: Nonaktif. Klik untuk mengulang semua"');
    expect(offHtml).toContain('aria-label="Sebelumnya"');
    expect(offHtml).toContain('aria-label="Putar"');
    expect(offHtml).toContain('aria-label="Berikutnya"');
    expect(offHtml).toContain('aria-label="Bisukan suara"');
    expect(offHtml).toContain('aria-label="Antrean Pemutaran"');

    mockIsShuffled = true;
    mockRepeatMode = 'one';
    const activeHtml = renderToStaticMarkup(<PlayerBar />);
    expect(activeHtml).toContain('aria-label="Acak: Aktif. Klik untuk mematikan"');
    expect(activeHtml).toContain('aria-label="Ulang: Satu lagu. Klik untuk mematikan"');
  });
});
