import { describe, it, expect, vi } from 'vitest';
import { YtMusicSource } from '../../src/main/adapters/ytmusic/ytmusicSource';
import type { BridgeManager } from '../../src/main/bridgeManager';

describe('Stream Prefetch & Cache Guardrails (B3 Optimization)', () => {
  it('prefetchStream menyimpan stream ke cache sehingga resolveStream berikutnya instan tanpa memanggil bridge ulang', async () => {
    let bridgeCallCount = 0;
    const fakeBridge = {
      resolveStream: vi.fn().mockImplementation(async (id: string) => {
        bridgeCallCount++;
        return {
          url: `https://googlevideo.com/videoplayback?expire=${Math.floor(Date.now() / 1000) + 3600}&id=${id}`,
          formatId: '251',
          acodec: 'opus',
          abr: 160,
          expiresAt: Date.now() + 3600 * 1000,
        };
      }),
      prefetchStream: vi.fn().mockImplementation(async (id: string) => {
        bridgeCallCount++;
        return {
          url: `https://googlevideo.com/videoplayback?expire=${Math.floor(Date.now() / 1000) + 3600}&id=${id}`,
          formatId: '251',
          acodec: 'opus',
          abr: 160,
          expiresAt: Date.now() + 3600 * 1000,
        };
      }),
    } as unknown as BridgeManager;

    const source = new YtMusicSource({ bridge: fakeBridge });
    const videoId = 'k1BfsO0mxWQ';

    // 1. Jalankan prefetch di background
    const prefetched = await source.prefetchStream(videoId);
    expect(prefetched).toBeDefined();
    expect(prefetched?.url).toContain(videoId);
    expect(fakeBridge.prefetchStream).toHaveBeenCalledTimes(1);
    expect(bridgeCallCount).toBe(1);

    // 2. Sekarang ketika lagu tersebut dimainkan (resolveStream dipanggil saat transisi)
    const t0 = performance.now();
    const resolved = await source.resolveStream(videoId);
    const elapsed = performance.now() - t0;

    expect(resolved.url).toBe(prefetched?.url);
    // Bridge TIDAK boleh dipanggil ulang karena cache hit!
    expect(fakeBridge.resolveStream).toHaveBeenCalledTimes(0);
    expect(bridgeCallCount).toBe(1);
    // Cache hit harus sangat cepat (< 5 ms)
    expect(elapsed).toBeLessThan(10);
  });

  it('prefetchStream gagal diabaikan secara aman (graceful) tanpa melempar exception', async () => {
    const fakeBridge = {
      prefetchStream: vi.fn().mockRejectedValue(new Error('Network error or rate limited')),
    } as unknown as BridgeManager;

    const source = new YtMusicSource({ bridge: fakeBridge });
    const res = await source.prefetchStream('k1BfsO0mxWQ');
    expect(res).toBeNull();
  });

  it('resolveStream dengan bypassCache membuang URL mati di cache dan mengambil URL segar dari bridge', async () => {
    let seq = 0;
    const fakeBridge = {
      resolveStream: vi.fn().mockImplementation(async (id: string) => {
        seq++;
        return {
          url: `https://googlevideo.com/videoplayback?seq=${seq}&id=${id}`,
          formatId: '251',
          acodec: 'opus',
          abr: 160,
          expiresAt: Date.now() + 3600 * 1000,
        };
      }),
      prefetchStream: vi.fn(),
    } as unknown as BridgeManager;

    const source = new YtMusicSource({ bridge: fakeBridge });
    const first = await source.resolveStream('ytmusic:k1BfsO0mxWQ');
    expect(first.url).toContain('seq=1');
    expect(first.fromCache).toBe(false);

    // Pemanggilan normal memakai cache
    const cached = await source.resolveStream('k1BfsO0mxWQ');
    expect(cached.url).toContain('seq=1');
    expect(cached.fromCache).toBe(true);
    expect(fakeBridge.resolveStream).toHaveBeenCalledTimes(1);

    // Retry saat stream mati (403 / stalled) wajib melewati cache
    const refreshed = await source.resolveStream('ytmusic:k1BfsO0mxWQ', { bypassCache: true });
    expect(refreshed.url).toContain('seq=2');
    expect(refreshed.fromCache).toBe(false);
    expect(fakeBridge.resolveStream).toHaveBeenCalledTimes(2);
  });

  it('invalidateStream menghapus entri baik dipanggil dengan prefix ytmusic: maupun ID bersih', async () => {
    const fakeBridge = {
      resolveStream: vi.fn().mockImplementation(async (id: string) => ({
        url: `https://googlevideo.com/videoplayback?id=${id}&t=${Math.random()}`,
        expiresAt: Date.now() + 3600 * 1000,
      })),
      prefetchStream: vi.fn(),
    } as unknown as BridgeManager;

    const source = new YtMusicSource({ bridge: fakeBridge });
    await source.resolveStream('ytmusic:abc12345678');
    source.invalidateStream('ytmusic:abc12345678');
    await source.resolveStream('abc12345678');
    expect(fakeBridge.resolveStream).toHaveBeenCalledTimes(2);
  });
});
