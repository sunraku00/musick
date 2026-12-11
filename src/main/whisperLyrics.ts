import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LyricsLine, LyricsResult } from '../shared/types';
import type { SourceManager } from './ipcHandlers';

const __dirnameLocal = path.dirname(fileURLToPath(import.meta.url));

const FFMPEG_TIMEOUT_MS = 60_000;
const WHISPER_TIMEOUT_MS = 120_000;
const MAX_CACHE_ENTRIES = 25;

export interface WhisperBinPaths {
  readonly baseDir: string;
  readonly whisperCli: string;
  readonly modelPath: string;
  readonly ffmpeg: string;
}

export function resolveWhisperBinPaths(): WhisperBinPaths {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'whisper-bin') : '',
    path.resolve(__dirnameLocal, '../../whisper-bin'),
    path.resolve(process.cwd(), 'whisper-bin'),
  ].filter(Boolean);

  for (const dir of candidates) {
    const whisperCli = path.join(dir, 'whisper-cli.exe');
    const modelPath = path.join(dir, 'ggml-tiny.bin');
    const ffmpeg = path.join(dir, 'ffmpeg.exe');
    if (fs.existsSync(whisperCli) && fs.existsSync(modelPath) && fs.existsSync(ffmpeg)) {
      return { baseDir: dir, whisperCli, modelPath, ffmpeg };
    }
  }

  const fallbackDir = candidates[0] || path.resolve(process.cwd(), 'whisper-bin');
  return {
    baseDir: fallbackDir,
    whisperCli: path.join(fallbackDir, 'whisper-cli.exe'),
    modelPath: path.join(fallbackDir, 'ggml-tiny.bin'),
    ffmpeg: path.join(fallbackDir, 'ffmpeg.exe'),
  };
}

export function parseWhisperTimestampMs(ts: string): number {
  const m = String(ts || '').trim().match(/^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/);
  if (!m) return 0;
  const hours = Number(m[1]);
  const mins = Number(m[2]);
  const secs = Number(m[3]);
  const ms = Number(m[4]);
  return ((hours * 60 + mins) * 60 + secs) * 1000 + ms;
}

const HALLUCINATION_PATTERNS: readonly RegExp[] = [
  /^[([].*[)\]]$/,
  /^(?:music|musik|applause|laughter|silence|blank_audio|singing|instrumental|instrumen)$/i,
  /^[♪♫\s.,!?-]+$/,
  /^(?:terima kasih sudah menonton|thanks for watching|subscribe|subtitles by)/i,
];

export function cleanWhisperSegmentText(raw: string): string {
  const stripped = String(raw || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:music|musik|applause|laughter|singing|instrumental)[^)]*\)/gi, ' ')
    .replace(/[♪♫]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped || stripped.length < 2) return '';
  for (const pat of HALLUCINATION_PATTERNS) {
    if (pat.test(stripped)) return '';
  }
  return stripped;
}

export function parseWhisperJsonOutput(jsonContent: string): LyricsLine[] {
  const parsed = JSON.parse(jsonContent) as {
    transcription?: Array<{
      offsets?: { from?: number; to?: number };
      timestamps?: { from?: string; to?: string };
      text?: string;
    }>;
  };
  const segments = Array.isArray(parsed?.transcription) ? parsed.transcription : [];
  const lines: LyricsLine[] = [];

  for (const seg of segments) {
    const text = cleanWhisperSegmentText(seg?.text || '');
    if (!text) continue;

    let startMs = typeof seg?.offsets?.from === 'number' ? seg.offsets.from : -1;
    let endMs = typeof seg?.offsets?.to === 'number' ? seg.offsets.to : -1;
    if (startMs < 0 && seg?.timestamps?.from) {
      startMs = parseWhisperTimestampMs(seg.timestamps.from);
    }
    if (endMs < 0 && seg?.timestamps?.to) {
      endMs = parseWhisperTimestampMs(seg.timestamps.to);
    }
    if (startMs < 0) startMs = 0;
    if (endMs <= startMs) endMs = startMs + 2500;

    // Hindari duplikat persis berurutan akibat loop halusinasi Whisper
    const prev = lines[lines.length - 1];
    if (prev && prev.text.toLowerCase() === text.toLowerCase() && startMs - prev.endMs < 1500) {
      continue;
    }

    lines.push({ text, startMs, endMs });
  }

  return lines;
}

function runProcessWithTimeout(
  exe: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  onSpawn: (child: ChildProcess) => void,
  signal: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Dibatalkan'));
      return;
    }

    const child = spawn(exe, args, {
      cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    onSpawn(child);

    let stderrTail = '';
    child.stderr?.on('data', (chunk) => {
      stderrTail = (stderrTail + String(chunk)).slice(-600);
    });

    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve();
    };

    const killChild = () => {
      try {
        if (child.pid && !child.killed) {
          child.kill('SIGKILL');
        }
      } catch {
        // abaikan jika proses sudah keluar
      }
    };

    const onAbort = () => {
      killChild();
      finish(new Error('Transkripsi AI dibatalkan karena berganti lagu.'));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      killChild();
      finish(new Error(`Proses ${path.basename(exe)} melebihi batas waktu (${Math.round(timeoutMs / 1000)} dtk).`));
    }, timeoutMs);

    child.on('error', (err) => finish(err));
    child.on('exit', (code) => {
      if (code === 0) {
        finish();
      } else {
        finish(new Error(`${path.basename(exe)} keluar dengan kode ${code}: ${stderrTail.trim()}`));
      }
    });
  });
}

export class WhisperLyricsService {
  private readonly sourceManager: SourceManager;
  private readonly cache = new Map<string, LyricsResult>();
  private activeController: AbortController | null = null;
  private activeSourceId: string | null = null;

  constructor(sourceManager: SourceManager) {
    this.sourceManager = sourceManager;
  }

  cancelCurrent(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
      this.activeSourceId = null;
    }
  }

  async generateLyrics(sourceId: string): Promise<LyricsResult> {
    const cleanId = String(sourceId || '').trim();
    if (!cleanId) {
      return { available: false, hasTimestamps: false, lines: [], text: '', source: null };
    }

    const cached = this.cache.get(cleanId);
    if (cached) return cached;

    const bins = resolveWhisperBinPaths();
    if (!fs.existsSync(bins.whisperCli) || !fs.existsSync(bins.modelPath) || !fs.existsSync(bins.ffmpeg)) {
      throw new Error('Komponen AI Whisper belum tersedia di folder whisper-bin.');
    }

    // Batalkan transkripsi lagu sebelumnya jika ada
    if (this.activeController && this.activeSourceId !== cleanId) {
      this.activeController.abort();
    }

    const controller = new AbortController();
    this.activeController = controller;
    this.activeSourceId = cleanId;

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musick-whisper-'));
    const wavPath = path.join(tempDir, 'audio.wav');
    const outPrefix = path.join(tempDir, 'lyrics');
    const jsonOutPath = `${outPrefix}.json`;

    try {
      let streamInfo = await this.sourceManager.getActiveSource().resolveStream(cleanId);
      if (controller.signal.aborted) {
        throw new Error('Transkripsi AI dibatalkan.');
      }

      try {
        await runProcessWithTimeout(
          bins.ffmpeg,
          ['-y', '-loglevel', 'error', '-i', streamInfo.url, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath],
          tempDir,
          FFMPEG_TIMEOUT_MS,
          () => {},
          controller.signal
        );
      } catch (ffErr) {
        if (controller.signal.aborted) throw ffErr;
        // Coba sekali lagi dengan URL stream segar jika URL cache kedaluwarsa
        streamInfo = await this.sourceManager.getActiveSource().resolveStream(cleanId, { bypassCache: true });
        await runProcessWithTimeout(
          bins.ffmpeg,
          ['-y', '-loglevel', 'error', '-i', streamInfo.url, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath],
          tempDir,
          FFMPEG_TIMEOUT_MS,
          () => {},
          controller.signal
        );
      }

      await runProcessWithTimeout(
        bins.whisperCli,
        [
          '-m', bins.modelPath,
          '-f', wavPath,
          '-l', 'auto',
          '-ml', '52',
          '-sow',
          '-sns',
          '-t', '4',
          '-oj',
          '-of', outPrefix,
          '-np',
        ],
        bins.baseDir,
        WHISPER_TIMEOUT_MS,
        () => {},
        controller.signal
      );

      if (!fs.existsSync(jsonOutPath)) {
        return { available: false, hasTimestamps: false, lines: [], text: '', source: null };
      }

      const jsonRaw = fs.readFileSync(jsonOutPath, 'utf-8');
      const lines = parseWhisperJsonOutput(jsonRaw);
      if (lines.length === 0) {
        return { available: false, hasTimestamps: false, lines: [], text: '', source: null };
      }

      const result: LyricsResult = {
        available: true,
        hasTimestamps: true,
        lines,
        text: lines.map((l) => l.text).join('\n'),
        source: 'AI Whisper (Lokal)',
      };

      if (this.cache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = this.cache.keys().next().value;
        if (firstKey !== undefined) this.cache.delete(firstKey);
      }
      this.cache.set(cleanId, result);
      return result;
    } finally {
      if (this.activeController === controller) {
        this.activeController = null;
        this.activeSourceId = null;
      }
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // abaikan error pembersihan file sementara
      }
    }
  }
}
