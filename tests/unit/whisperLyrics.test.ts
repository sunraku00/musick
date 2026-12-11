import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  cleanWhisperSegmentText,
  parseWhisperJsonOutput,
  parseWhisperTimestampMs,
  resolveWhisperBinPaths,
} from '../../src/main/whisperLyrics';

describe('Whisper AI Lyrics Service', () => {
  it('resolveWhisperBinPaths menemukan whisper-cli.exe, ggml-tiny.bin, dan ffmpeg.exe', () => {
    const bins = resolveWhisperBinPaths();
    expect(fs.existsSync(bins.whisperCli)).toBe(true);
    expect(fs.existsSync(bins.modelPath)).toBe(true);
    expect(fs.existsSync(bins.ffmpeg)).toBe(true);
  });

  it('parseWhisperTimestampMs mengonversi format HH:MM:SS,mmm ke milidetik', () => {
    expect(parseWhisperTimestampMs('00:00:00,000')).toBe(0);
    expect(parseWhisperTimestampMs('00:01:23,450')).toBe(83450);
    expect(parseWhisperTimestampMs('01:02:03.250')).toBe(3723250);
  });

  it('cleanWhisperSegmentText menyaring tag non-vokal & halusinasi', () => {
    expect(cleanWhisperSegmentText('[Music]')).toBe('');
    expect(cleanWhisperSegmentText(' [BLANK_AUDIO] ')).toBe('');
    expect(cleanWhisperSegmentText('♪ ♫')).toBe('');
    expect(cleanWhisperSegmentText('Terima kasih sudah menonton')).toBe('');
    expect(cleanWhisperSegmentText(' ♪ Kau yang terindah (music) ')).toBe('Kau yang terindah');
  });

  it('parseWhisperJsonOutput mem-parsing segmen JSON Whisper dengan benar', () => {
    const sampleJson = JSON.stringify({
      transcription: [
        { offsets: { from: 0, to: 2000 }, text: ' [Music] ' },
        { offsets: { from: 2100, to: 5200 }, text: ' Ku berjalan sendiri di malam ini ' },
        { offsets: { from: 5300, to: 6000 }, text: ' Ku berjalan sendiri di malam ini ' },
        { timestamps: { from: '00:00:07,500', to: '00:00:11,000' }, text: ' Menunggu pagi tiba ' },
      ],
    });
    const lines = parseWhisperJsonOutput(sampleJson);
    expect(lines).toEqual([
      { text: 'Ku berjalan sendiri di malam ini', startMs: 2100, endMs: 5200 },
      { text: 'Menunggu pagi tiba', startMs: 7500, endMs: 11000 },
    ]);
  });

  it('ffmpeg.exe dan whisper-cli.exe dapat memproses audio WAV nyata dan menghasilkan JSON', () => {
    if (process.platform !== 'win32') return;
    const bins = resolveWhisperBinPaths();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musick-whisper-test-'));
    try {
      const wavPath = path.join(tmpDir, 'test.wav');
      const outPrefix = path.join(tmpDir, 'out');
      execFileSync(
        bins.ffmpeg,
        ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '1', '-c:a', 'pcm_s16le', wavPath],
        { windowsHide: true, timeout: 15000 }
      );
      expect(fs.existsSync(wavPath)).toBe(true);

      execFileSync(
        bins.whisperCli,
        ['-m', bins.modelPath, '-f', wavPath, '-l', 'auto', '-sns', '-t', '2', '-oj', '-of', outPrefix, '-np'],
        { cwd: bins.baseDir, windowsHide: true, timeout: 30000 }
      );
      expect(fs.existsSync(`${outPrefix}.json`)).toBe(true);
      const parsed = JSON.parse(fs.readFileSync(`${outPrefix}.json`, 'utf-8'));
      expect(Array.isArray(parsed.transcription)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
