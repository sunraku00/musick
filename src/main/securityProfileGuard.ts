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
 * Resolves symlinks if the directory or file exists.
 */
export function canonicalizePath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    if (fs.existsSync(resolved)) {
      const real = fs.realpathSync.native ? fs.realpathSync.native(resolved) : fs.realpathSync(resolved);
      return real.toLowerCase().replace(/[\\/]+$/, '');
    }
  } catch {
    // Abaikan jika tidak dapat memanggil realpath, gunakan fallback resolved
  }
  return resolved.toLowerCase().replace(/[\\/]+$/, '');
}

/**
 * Validates that remote debugging / CDP / test harness is NEVER executed
 * against the real user profile (%APPDATA%\Musick).
 *
 * Rules:
 * 1. If remote debugging is active (switch, argv, or MUSICK_TEST_HARNESS=1),
 *    MUSICK_USER_DATA MUST be explicitly provided.
 * 2. MUSICK_USER_DATA must NOT resolve or canonicalize to the real user profile (%APPDATA%\Musick),
 *    including case variations, trailing/mixed slashes, or symlinks.
 * 3. Normal user execution without debugging switches/harness is allowed on the real profile.
 */
export function checkProfileSafety(options: ProfileGuardOptions): ProfileGuardResult {
  const rawRealProfile = path.join(options.appDataPath, 'Musick');
  const realProfilePath = canonicalizePath(rawRealProfile);

  const customUserData = options.env['MUSICK_USER_DATA'] || options.targetUserDataPath;
  const rawTargetUserData = customUserData ? customUserData : rawRealProfile;
  const targetUserDataPath = canonicalizePath(rawTargetUserData);

  const hasSwitch = options.hasRemoteDebuggingSwitch;
  const hasArgv = options.argv.some(
    (arg) => arg.includes('--remote-debugging-port') || arg.includes('--inspect')
  );
  const hasHarnessEnv = Boolean(options.env['MUSICK_TEST_HARNESS']);

  // Remote debugging aktif jika ada switch, ada argv, atau ada MUSICK_TEST_HARNESS=1
  const isRemoteDebuggingActive = hasSwitch || hasArgv || hasHarnessEnv;

  if (isRemoteDebuggingActive) {
    // Jika tidak ada variabel MUSICK_USER_DATA eksplisit, atau menunjuk ke profil asli
    if (!options.env['MUSICK_USER_DATA'] || targetUserDataPath === realProfilePath) {
      return {
        allowed: false,
        reason: `Remote debugging / Test Harness DILARANG pada profil pengguna asli (${realProfilePath})! Wajib menggunakan variabel MUSICK_USER_DATA di folder sementara/terisolasi.`,
        realProfilePath,
        targetUserDataPath,
      };
    }
  }

  return {
    allowed: true,
    realProfilePath,
    targetUserDataPath,
  };
}
