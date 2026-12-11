import { describe, it, expect, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BridgeManager } from '../../src/main/bridgeManager';

const MOCK_CONCURRENT_BRIDGE = `
import json, sys, threading, time

lock = threading.Lock()
def write(d):
    with lock:
        sys.stdout.write(json.dumps(d) + '\\n')
        sys.stdout.flush()

def handle(req):
    req_id = req.get('id')
    method = req.get('method')
    params = req.get('params', {})
    if method == 'prefetch':
        time.sleep(1.0)
        write({'id': req_id, 'result': {'url': f"https://example.com/pref/{params.get('sourceId')}", 'expiresAt': int((time.time()+3600)*1000)}})
    elif method == 'resolve':
        time.sleep(0.03)
        write({'id': req_id, 'result': {'url': f"https://example.com/res/{params.get('sourceId')}", 'expiresAt': int((time.time()+3600)*1000)}})
    elif method == 'search':
        time.sleep(0.03)
        write({'id': req_id, 'result': {'query': params.get('query', ''), 'tracks': [], 'artists': [], 'albums': []}})
    else:
        write({'id': req_id, 'result': {'ok': True}})

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req = json.loads(line)
    if req.get('method') == 'prefetch':
        threading.Thread(target=handle, args=(req,), daemon=True).start()
    else:
        handle(req)
`;

describe('BridgeManager Non-Blocking Prefetch Concurrency (Langkah 1)', () => {
  let manager: BridgeManager | null = null;
  let tmpDir: string | null = null;

  afterEach(() => {
    if (manager) {
      manager.kill();
      manager = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('resolve dan search selesai tanpa tertahan oleh prefetch yang sedang berjalan (queueWait < 50ms)', async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musick_bridge_conc_'));
    const scriptPath = path.join(tmpDir, 'mock_bridge.py');
    fs.writeFileSync(scriptPath, MOCK_CONCURRENT_BRIDGE, 'utf-8');

    manager = new BridgeManager({ scriptPath, idleTimeoutMs: 60000 });
    // Warm up child process
    await manager.search('warmup');

    // Mulai prefetch lambat (1.0 detik) di latar belakang
    const prefetchPromise = manager.prefetchStream('pref1234567');
    await new Promise((r) => setTimeout(r, 80));

    // Saat prefetch sedang berjalan di Python, jalankan resolve (klik lagu baru) dan search
    const t0Resolve = performance.now();
    const res = await manager.resolveStream('clic1234567');
    const resolveElapsed = performance.now() - t0Resolve;

    const t0Search = performance.now();
    const srch = await manager.search('dewa 19');
    const searchElapsed = performance.now() - t0Search;

    expect(res.url).toContain('clic1234567');
    expect((res as any).bridgeQueueWaitMs).toBeLessThan(50);
    expect(resolveElapsed).toBeLessThan(500);

    expect(srch.query).toBe('dewa 19');
    expect((srch as any).bridgeQueueWaitMs).toBeLessThan(50);
    expect(searchElapsed).toBeLessThan(500);

    const prefRes = await prefetchPromise;
    expect(prefRes.url).toContain('pref1234567');
  });

  it('flag tunggal MUSICK_DISABLE_PREFETCH=1 menolak prefetchStream tanpa mengirim RPC', async () => {
    const prev = process.env.MUSICK_DISABLE_PREFETCH;
    process.env.MUSICK_DISABLE_PREFETCH = '1';
    try {
      manager = new BridgeManager({ idleTimeoutMs: 60000 });
      await expect(manager.prefetchStream('pref1234567')).rejects.toThrow(/MUSICK_DISABLE_PREFETCH/);
      expect(manager.isRunning()).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.MUSICK_DISABLE_PREFETCH;
      else process.env.MUSICK_DISABLE_PREFETCH = prev;
    }
  });

  it('throttle_request bersama di bridge_rpc.py menjaga jarak >= 240 ms antar-thread foreground dan prefetch', async () => {
    const { execFileSync } = await import('child_process');
    const pythonExe = path.resolve(__dirname, '../../python-3.12.8-embed/python.exe');
    const bridgeDir = path.resolve(__dirname, '../../bridge');
    const pyCode = `
import sys, threading, json
sys.path.insert(0, ${JSON.stringify(bridgeDir)})
import bridge_rpc
ts = []
lock = threading.Lock()
def worker():
    t = bridge_rpc.throttle_request()
    with lock:
        ts.append(t)
threads = [threading.Thread(target=worker) for _ in range(3)]
for th in threads: th.start()
for th in threads: th.join()
ts.sort()
print(json.dumps({"ts": ts, "diffs": [round(ts[i+1]-ts[i], 2) for i in range(len(ts)-1)]}))
`;
    const out = execFileSync(pythonExe, ['-c', pyCode], { encoding: 'utf-8', timeout: 15000 }).trim();
    const parsed = JSON.parse(out);
    expect(parsed.diffs).toHaveLength(2);
    for (const d of parsed.diffs) {
      expect(d).toBeGreaterThanOrEqual(235);
    }
  });
});
