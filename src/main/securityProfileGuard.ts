import * as path from 'path';
import * as fs from 'fs';

export interface ProfileGuardOptions {
  hasRemoteDebuggingSwitch: boolean;
  argv: string[];
  env: Record<string, string | undefined>;
  appDataPath: string;
  targetUserDataPath?: string;
}

export interface ProfileGuardResult {
  allowed: boolean;
  reason?: string;
  realProfilePath: string;
  targetUserDataPath: string;
}

/**
 * Normalizes a path into a canonical, case-folded representation.
 * Resolves symlinks on the path itself or its nearest existing ancestor.
 */
export function canonicalizePath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    let current = resolved;
    const tailParts: string[] = [];
    while (current) {
      if (fs.existsSync(current)) {
        const real = fs.realpathSync.native ? fs.realpathSync.native(current) : fs.realpathSync(current);
        const joined = tailParts.length > 0 ? path.join(real, ...tailParts) : real;
        return joined.toLowerCase().replace(/[\\/]+$/, '');
      }
      const parent = path.dirname(current);
      if (parent === current) break;
      tailParts.unshift(path.basename(current));
      current = parent;
    }
  } catch {
    // Abaikan jika tidak dapat memanggil realpath, gunakan fallback resolved
  }
  return resolved.toLowerCase().replace(/[\\/]+$/, '');
}

function isSameOrInsideProfile(candidateCanonical: string, realProfileCanonical: string): boolean {
  return (
    candidateCanonical === realProfileCanonical ||
    candidateCanonical.startsWith(`${realProfileCanonical}\\`) ||
    candidateCanonical.startsWith(`${realProfileCanonical}/`)
  );
}

function extractCliUserDataDir(argv: string[]): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--user-data-dir=')) {
      return arg.slice('--user-data-dir='.length).replace(/^["']|["']$/g, '');
    }
    if (arg === '--user-data-dir' && i + 1 < argv.length) {
      return argv[i + 1].replace(/^["']|["']$/g, '');
    }
  }
  return undefined;
}

/**
 * Validates that remote debugging / CDP / test harness is NEVER executed
 * against the real user profile (%APPDATA%\Musick) or any subdirectory inside it.
 */
export function checkProfileSafety(options: ProfileGuardOptions): ProfileGuardResult {
  const rawRealProfile = path.join(options.appDataPath, 'Musick');
  const realProfilePath = canonicalizePath(rawRealProfile);

  const cliUserDataDir = extractCliUserDataDir(options.argv);
  const customUserData = options.env['MUSICK_USER_DATA'] || options.targetUserDataPath;
  const rawTargetUserData = customUserData ? customUserData : rawRealProfile;
  const targetUserDataPath = canonicalizePath(rawTargetUserData);

  const hasSwitch = options.hasRemoteDebuggingSwitch;
  const hasArgv = options.argv.some(
    (arg) =>
      arg.includes('--remote-debugging-port') ||
      arg.includes('--remote-debugging-pipe') ||
      arg.includes('--inspect')
  );
  const hasHarnessEnv = Boolean(options.env['MUSICK_TEST_HARNESS']);

  const isRemoteDebuggingActive = hasSwitch || hasArgv || hasHarnessEnv;

  if (isRemoteDebuggingActive) {
    if (!options.env['MUSICK_USER_DATA'] || isSameOrInsideProfile(targetUserDataPath, realProfilePath)) {
      return {
        allowed: false,
        reason: `Remote debugging / Test Harness DILARANG pada profil pengguna asli (${realProfilePath})! Wajib menggunakan variabel MUSICK_USER_DATA di folder sementara/terisolasi.`,
        realProfilePath,
        targetUserDataPath,
      };
    }

    if (cliUserDataDir) {
      const cliCanonical = canonicalizePath(cliUserDataDir);
      if (isSameOrInsideProfile(cliCanonical, realProfilePath)) {
        return {
          allowed: false,
          reason: `Argumen --user-data-dir DILARANG menunjuk ke profil pengguna asli (${realProfilePath})!`,
          realProfilePath,
          targetUserDataPath: cliCanonical,
        };
      }
    }
  }

  return {
    allowed: true,
    realProfilePath,
    targetUserDataPath,
  };
}
