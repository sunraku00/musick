import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import * as path from 'node:path';
import { BridgeManager } from '../../src/main/bridgeManager';

describe('Fullscreen / Game Detector (Overlay Auto-Hide)', () => {
  it('BridgeManager.isFullscreenAppActive() mengembalikan false saat bridge belum berjalan', async () => {
    const manager = new BridgeManager();
    expect(manager.isRunning()).toBe(false);
    const active = await manager.isFullscreenAppActive();
    expect(active).toBe(false);
  });

  it('bridge_rpc.handle_is_fullscreen() mengembalikan { isFullscreen: boolean, reason: string } tanpa error', () => {
    if (process.platform !== 'win32') return;
    const repoRoot = path.resolve(__dirname, '../..');
    const pythonExe = path.join(repoRoot, 'python-3.12.8-embed', 'python.exe');
    const stdout = execFileSync(
      pythonExe,
      [
        '-c',
        'import json, sys; sys.path.insert(0, "bridge"); import bridge_rpc; print(json.dumps(bridge_rpc.handle_is_fullscreen()))',
      ],
      { cwd: repoRoot, encoding: 'utf-8', timeout: 5000 }
    );
    const parsed = JSON.parse(stdout.trim());
    expect(typeof parsed.isFullscreen).toBe('boolean');
    expect(typeof parsed.reason).toBe('string');
  });
});
