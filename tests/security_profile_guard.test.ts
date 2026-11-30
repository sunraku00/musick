import { describe, it, expect } from 'vitest';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { checkProfileSafety, canonicalizePath } from '../src/main/securityProfileGuard';

describe('Security Profile Guard & Test Automation Audit', () => {
  const fakeAppData = 'C:\\Users\\TestUser\\AppData\\Roaming';
  const realProfile = path.resolve(fakeAppData, 'Musick').toLowerCase();
  const isolatedProfile = path.resolve('C:\\Users\\TestUser\\AppData\\Local\\Temp\\musick_test').toLowerCase();

  describe('Pengujian Penolakan Guard (Item C)', () => {
    it('menolak start jika remote-debugging switch aktif tanpa MUSICK_USER_DATA', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: true,
        argv: ['Musick.exe', '--remote-debugging-port=9222'],
        env: {},
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('DILARANG');
    });

    it('menolak start jika MUSICK_TEST_HARNESS=1 aktif tanpa MUSICK_USER_DATA', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: false,
        argv: ['Musick.exe'],
        env: { MUSICK_TEST_HARNESS: '1' },
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('DILARANG');
    });

    it('menolak start jika MUSICK_TEST_HARNESS=1 aktif dengan MUSICK_USER_DATA menunjuk ke profil asli %APPDATA%\\Musick (exact match)', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: true,
        argv: ['Musick.exe', '--remote-debugging-port=9222'],
        env: {
          MUSICK_TEST_HARNESS: '1',
          MUSICK_USER_DATA: path.join(fakeAppData, 'Musick'),
        },
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('DILARANG');
    });

    it('menolak start dengan variasi huruf besar/kecil (case-insensitive)', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: true,
        argv: ['Musick.exe', '--remote-debugging-port=9222'],
        env: {
          MUSICK_TEST_HARNESS: '1',
          MUSICK_USER_DATA: 'c:\\users\\testuser\\appdata\\roaming\\musick',
        },
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('DILARANG');
    });

    it('menolak start dengan variasi forward slashes (/) dan mixed slashes', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: true,
        argv: ['Musick.exe', '--remote-debugging-port=9222'],
        env: {
          MUSICK_TEST_HARNESS: '1',
          MUSICK_USER_DATA: 'C:/Users/TestUser/AppData/Roaming/Musick',
        },
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('DILARANG');
    });

    it('menolak start dengan variasi trailing slashes (\\ atau / di akhir)', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: true,
        argv: ['Musick.exe', '--remote-debugging-port=9222'],
        env: {
          MUSICK_TEST_HARNESS: '1',
          MUSICK_USER_DATA: 'C:\\Users\\TestUser\\AppData\\Roaming\\Musick\\\\',
        },
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('DILARANG');
    });

    it('menolak start jika MUSICK_USER_DATA adalah symlink yang menunjuk ke direktori profil asli', () => {
      // Buat direktori sementara nyata dan symlink untuk menguji resolusi canonical
      const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'musick_symlink_test_'));
      const fakeRealProfileDir = path.join(tmpBase, 'RealAppData', 'Musick');
      fs.mkdirSync(fakeRealProfileDir, { recursive: true });

      const symlinkPath = path.join(tmpBase, 'SymlinkToProfile');
      try {
        fs.symlinkSync(fakeRealProfileDir, symlinkPath, 'junction');

        const res = checkProfileSafety({
          hasRemoteDebuggingSwitch: true,
          argv: ['Musick.exe', '--remote-debugging-port=9222'],
          env: {
            MUSICK_TEST_HARNESS: '1',
            MUSICK_USER_DATA: symlinkPath,
          },
          appDataPath: path.join(tmpBase, 'RealAppData'),
        });

        expect(res.allowed).toBe(false);
        expect(res.reason).toContain('DILARANG');
      } finally {
        try {
          fs.rmSync(tmpBase, { recursive: true, force: true });
        } catch {}
      }
    });

    it('mengizinkan start jika remote debugging aktif dengan MUSICK_USER_DATA terisolasi', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: true,
        argv: ['Musick.exe', '--remote-debugging-port=9222'],
        env: {
          MUSICK_TEST_HARNESS: '1',
          MUSICK_USER_DATA: isolatedProfile,
        },
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(true);
      expect(res.targetUserDataPath).toBe(isolatedProfile);
    });

    it('mengizinkan pengguna biasa (tanpa remote debugging dan tanpa test harness) berjalan di profil asli', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: false,
        argv: ['Musick.exe'],
        env: {},
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(true);
      expect(res.targetUserDataPath).toBe(realProfile);
    });

    it('menolak start jika --remote-debugging-pipe aktif tanpa MUSICK_USER_DATA', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: false,
        argv: ['Musick.exe', '--remote-debugging-pipe'],
        env: {},
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('DILARANG');
    });

    it('menolak start jika --user-data-dir menunjuk ke profil asli meskipun MUSICK_USER_DATA terisolasi', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: true,
        argv: ['Musick.exe', '--remote-debugging-port=9222', `--user-data-dir=${path.join(fakeAppData, 'Musick')}`],
        env: {
          MUSICK_TEST_HARNESS: '1',
          MUSICK_USER_DATA: isolatedProfile,
        },
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('--user-data-dir');
    });

    it('menolak start jika MUSICK_USER_DATA berada di dalam subfolder profil asli', () => {
      const res = checkProfileSafety({
        hasRemoteDebuggingSwitch: true,
        argv: ['Musick.exe', '--remote-debugging-port=9222'],
        env: {
          MUSICK_TEST_HARNESS: '1',
          MUSICK_USER_DATA: path.join(fakeAppData, 'Musick', 'subfolder_uji'),
        },
        appDataPath: fakeAppData,
      });
      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('DILARANG');
    });
  });

  describe('Pemeriksaan Audit Statis Skrip di scripts/ (Item B & D)', () => {
    it('semua skrip yang menjalankan Musick wajib mendefinisikan MUSICK_USER_DATA terisolasi', () => {
      const scriptsDir = path.resolve(__dirname, '../scripts');
      const files = fs.readdirSync(scriptsDir).filter((f) => f.endsWith('.py') || f.endsWith('.ts') || f.endsWith('.js'));
      const violations: string[] = [];

      for (const f of files) {
        const fullPath = path.join(scriptsDir, f);
        const content = fs.readFileSync(fullPath, 'utf-8');

        const launchesMusick =
          content.includes('Musick.exe') ||
          content.includes('TARGET_EXE') ||
          content.includes('EXE_PATH') ||
          content.includes('app_exe');
        const hasRemoteDebugging = content.includes('remote-debugging-port') || content.includes('MUSICK_TEST_HARNESS');

        if (launchesMusick || hasRemoteDebugging) {
          if (!content.includes('MUSICK_USER_DATA')) {
            violations.push(`${f}: meluncurkan Musick / CDP tetapi tidak mendefinisikan MUSICK_USER_DATA`);
          }
          if (content.includes('del env["MUSICK_USER_DATA"]') || content.includes("del env['MUSICK_USER_DATA']")) {
            violations.push(`${f}: menghapus MUSICK_USER_DATA untuk menunjuk ke profil default`);
          }
        }
      }

      expect(violations).toEqual([]);
    });

    it('tidak boleh ada skrip yang memanggil taskkill dengan /IM atau membunuh Musick.exe berdasarkan nama proses', () => {
      const scriptsDir = path.resolve(__dirname, '../scripts');
      const files = fs.readdirSync(scriptsDir).filter((f) => f.endsWith('.py') || f.endsWith('.ts') || f.endsWith('.js') || f.endsWith('.ps1'));
      const taskkillViolations: string[] = [];

      for (const f of files) {
        const fullPath = path.join(scriptsDir, f);
        const lines = fs.readFileSync(fullPath, 'utf-8').split('\n');

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          // Abaikan baris komentar
          if (line.startsWith('#') || line.startsWith('//') || line.startsWith('/*')) continue;

          // Periksa apakah ada eksekusi taskkill dengan /IM atau nama citra Musick.exe
          if (line.includes('taskkill') && (line.includes('/IM') || line.includes('/im') || line.includes('Musick.exe'))) {
            taskkillViolations.push(`${f}:${i + 1}: ${line}`);
          }
        }
      }

      expect(taskkillViolations).toEqual([]);
    });
  });
});
