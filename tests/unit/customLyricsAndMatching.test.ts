import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { parseClientLrcText } from '../../src/renderer/utils/lrcParser';
import { DatabaseService } from '../../src/main/db/database';

describe('Custom Lyrics, LRC Parser & Per-Track Sync Offset', () => {
  it('parseClientLrcText mem-parsing format .lrc bertimestamp dan mengabaikan tag metadata', () => {
    const raw = `
[ti:Dahlia]
[ar:Sadewok]
[00:10.50] Baris pertama
[00:14.00] Baris kedua
[00:18.250] Baris ketiga
`;
    const res = parseClientLrcText(raw);
    expect(res.available).toBe(true);
    expect(res.hasTimestamps).toBe(true);
    expect(res.lines).toEqual([
      { text: 'Baris pertama', startMs: 10500, endMs: 14000 },
      { text: 'Baris kedua', startMs: 14000, endMs: 18250 },
      { text: 'Baris ketiga', startMs: 18250, endMs: 22250 },
    ]);
  });

  it('parseClientLrcText mendukung teks lirik biasa tanpa timestamp', () => {
    const res = parseClientLrcText('Baris satu\nBaris dua');
    expect(res.available).toBe(true);
    expect(res.hasTimestamps).toBe(false);
    expect(res.lines).toEqual([]);
    expect(res.text).toBe('Baris satu\nBaris dua');
  });

  it('DatabaseService menyimpan, membaca, dan mereset lirik kustom serta offset per lagu', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musick-lyrics-db-'));
    const dbPath = path.join(tmpDir, 'musick.db');
    const db = new DatabaseService(dbPath);
    try {
      const sourceId = 'dahlia00001';
      expect(db.getTrackLyrics(sourceId)).toBeNull();

      // Simpan offset saja untuk lirik online
      db.saveLyricsOffset(sourceId, -1500);
      const offsetOnly = db.getTrackLyrics(sourceId);
      expect(offsetOnly?.hasCustom).toBe(false);
      expect(offsetOnly?.offsetMs).toBe(-1500);

      // Simpan lirik kustom (.lrc)
      const custom = parseClientLrcText('[00:05.00] Halo dunia', 'Lirik Kustom (Lokal)');
      db.saveCustomLyrics(sourceId, custom);
      const saved = db.getTrackLyrics(sourceId);
      expect(saved?.hasCustom).toBe(true);
      expect(saved?.offsetMs).toBe(-1500);
      expect(saved?.lyrics?.hasTimestamps).toBe(true);
      expect(saved?.lyrics?.lines[0]?.text).toBe('Halo dunia');

      // Reset ke otomatis tetap menjaga offset atau membersihkan custom flag
      db.deleteCustomLyrics(sourceId);
      const afterReset = db.getTrackLyrics(sourceId);
      expect(afterReset?.hasCustom).toBe(false);
      expect(afterReset?.lyrics).toBeNull();

      // Hasil AI Whisper lama otomatis dibersihkan agar tidak menampilkan teks acak
      const staleAi = parseClientLrcText('[00:05.00] otto ati kalah swanimpisi', 'AI Whisper (Lokal)');
      db.saveCustomLyrics(sourceId, staleAi);
      const cleared = db.getTrackLyrics(sourceId);
      expect(cleared?.hasCustom).toBe(false);
      expect(cleared?.lyrics).toBeNull();
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('bridge_rpc._is_lyrics_metadata_match menolak lirik artis lain yang kebetulan berjudul sama', () => {
    if (process.platform !== 'win32') return;
    const repoRoot = path.resolve(__dirname, '../..');
    const pythonExe = path.join(repoRoot, 'python-3.12.8-embed', 'python.exe');
    const pyCode = [
      'import json, sys',
      'sys.path.insert(0, "bridge")',
      'import bridge_rpc',
      'wrong = bridge_rpc._is_lyrics_metadata_match("DAHLIA", "X JAPAN", "Dahlia", "Sadewok", 300, 210)',
      'right = bridge_rpc._is_lyrics_metadata_match("Dahlia", "Sadewok", "Dahlia", "Sadewok", 210, 212)',
      'print(json.dumps({"wrong": wrong, "right": right}))',
    ].join('; ');
    const out = execFileSync(pythonExe, ['-c', pyCode], { cwd: repoRoot, encoding: 'utf-8', timeout: 5000 });
    const parsed = JSON.parse(out.trim());
    expect(parsed.wrong).toBe(false);
    expect(parsed.right).toBe(true);
  });
});
