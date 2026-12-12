import { app, BrowserWindow, ipcMain, protocol, net, powerMonitor, powerSaveBlocker, screen } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { bridgeManager } from './bridgeManager';
import { SourceManager, registerIpcHandlers } from './ipcHandlers';
import { setupSecurityPolicies } from './security';
import { DatabaseService } from './db/database';
import { checkProfileSafety } from './securityProfileGuard';
import { IPC_CHANNELS } from '../shared/ipc';
import type { FloatingLyricsPayload } from '../shared/types';

declare const __COMMIT_HASH__: string;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Keamanan Rilis: Blokir bendera remote-debugging di build rilis secara default.
// Hanya mode uji khusus dengan variabel MUSICK_TEST_HARNESS=1 yang dapat membuka CDP.
if (!process.env.MUSICK_TEST_HARNESS) {
  app.commandLine.removeSwitch('remote-debugging-port');
  app.commandLine.removeSwitch('remote-debugging-pipe');
}

// Registrasi skema app:// sebagai privileged sebelum app siap
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: false,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let lastOverlayPayload: FloatingLyricsPayload | null = null;
let isFullscreenBlocked = false;
let fullscreenPollTimer: NodeJS.Timeout | null = null;
let dbService: DatabaseService | null = null;
let activeBlockerId: number | null = null;
let lastIsPlaying = false;
const sourceManager = new SourceManager();

function updatePowerSaveBlocker(isPlaying?: boolean): { active: boolean; blockerId: number | null; settingEnabled: boolean } {
  if (typeof isPlaying === 'boolean') {
    lastIsPlaying = isPlaying;
  }
  const isEnabled = dbService ? dbService.getSetting('keepPlayingOnScreenOff') !== 'false' : true;

  if (lastIsPlaying && isEnabled) {
    if (activeBlockerId === null || !powerSaveBlocker.isStarted(activeBlockerId)) {
      activeBlockerId = powerSaveBlocker.start('prevent-app-suspension');
      console.log(`[PowerSaveBlocker] Mengaktifkan prevent-app-suspension (ID: ${activeBlockerId})`);
    }
  } else {
    if (activeBlockerId !== null && powerSaveBlocker.isStarted(activeBlockerId)) {
      powerSaveBlocker.stop(activeBlockerId);
      console.log(`[PowerSaveBlocker] Melepas prevent-app-suspension (ID: ${activeBlockerId})`);
      activeBlockerId = null;
    }
  }

  return {
    active: activeBlockerId !== null && powerSaveBlocker.isStarted(activeBlockerId),
    blockerId: activeBlockerId,
    settingEnabled: isEnabled,
  };
}

function getPowerSaveBlockerStatus(): { active: boolean; blockerId: number | null; settingEnabled: boolean } {
  const isEnabled = dbService ? dbService.getSetting('keepPlayingOnScreenOff') !== 'false' : true;
  return {
    active: activeBlockerId !== null && powerSaveBlocker.isStarted(activeBlockerId),
    blockerId: activeBlockerId,
    settingEnabled: isEnabled,
  };
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '../../build/icon.ico');
  const fallbackIcon = path.join(__dirname, '../renderer/assets/logo.png');
  const windowIcon = fs.existsSync(iconPath) ? iconPath : (fs.existsSync(fallbackIcon) ? fallbackIcon : undefined);

  mainWindow = new BrowserWindow({
    title: 'Musick',
    icon: windowIcon,
    width: 1024,
    height: 700,
    minWidth: 800,
    minHeight: 500,
    backgroundColor: '#121212',
    webPreferences: {
      // PRD Prinsip 5: Keamanan UI tanpa akses Node langsung
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: process.env.MUSICK_ENABLE_BACKGROUND_THROTTLING === '1' ? true : false, // Bawaan false: Mencegah Chromium membatasi timer saat layar mati
      preload: path.join(__dirname, '../preload/index.cjs'),
    },
  });

  // Terapkan kebijakan keamanan ketat
  setupSecurityPolicies(mainWindow);

  // Daftarkan handler IPC bertipe dengan layanan database SQLite dan pengelola blocker
  registerIpcHandlers(
    sourceManager,
    dbService || undefined,
    updatePowerSaveBlocker,
    getPowerSaveBlockerStatus
  );

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadURL('app://musick/index.html');
  }

  mainWindow.on('minimize', () => {
    startFullscreenMonitor();
    mainWindow?.webContents.send(IPC_CHANNELS.WINDOW_MINIMIZED_CHANGED, true);
  });

  const handleUnminimize = () => {
    stopFullscreenMonitor();
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.hide();
    }
    mainWindow?.webContents.send(IPC_CHANNELS.WINDOW_MINIMIZED_CHANGED, false);
  };

  mainWindow.on('restore', handleUnminimize);
  mainWindow.on('show', handleUnminimize);

  mainWindow.on('closed', () => {
    stopFullscreenMonitor();
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.destroy();
    }
    overlayWindow = null;
    mainWindow = null;
  });
}

function startFullscreenMonitor(): void {
  if (fullscreenPollTimer) return;
  const check = async () => {
    const blocked = await bridgeManager.isFullscreenAppActive();
    isFullscreenBlocked = blocked;
    if (blocked && overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
      overlayWindow.hide();
    }
  };
  void check();
  fullscreenPollTimer = setInterval(() => {
    void check();
  }, 1500);
}

function stopFullscreenMonitor(): void {
  if (fullscreenPollTimer) {
    clearInterval(fullscreenPollTimer);
    fullscreenPollTimer = null;
  }
  isFullscreenBlocked = false;
}

function getOverlayBounds() {
  const display = screen.getPrimaryDisplay();
  const area = display.workArea;
  const width = Math.min(820, Math.max(400, area.width - 40));
  const height = 44;
  const x = Math.round(area.x + (area.width - width) / 2);
  const y = area.y;
  return { x, y, width, height };
}

function ensureOverlayWindow(): BrowserWindow {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    return overlayWindow;
  }
  const bounds = getOverlayBounds();
  overlayWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, '../preload/index.cjs'),
    },
  });

  // Click-through total agar tidak pernah mengganggu pekerjaan/klik pengguna di aplikasi lain
  overlayWindow.setIgnoreMouseEvents(true);
  overlayWindow.setAlwaysOnTop(true, 'floating');
  setupSecurityPolicies(overlayWindow);

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    overlayWindow.loadURL(`${devServerUrl}?overlay=lyrics`);
  } else {
    overlayWindow.loadURL('app://musick/index.html?overlay=lyrics');
  }

  overlayWindow.webContents.once('did-finish-load', () => {
    if (lastOverlayPayload && overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send(IPC_CHANNELS.OVERLAY_LYRICS_DATA, lastOverlayPayload);
    }
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });

  return overlayWindow;
}

ipcMain.on(IPC_CHANNELS.OVERLAY_LYRICS_UPDATE, (_event, payload: FloatingLyricsPayload) => {
  lastOverlayPayload = payload;
  if (!payload?.visible || isFullscreenBlocked || !mainWindow || mainWindow.isDestroyed() || !mainWindow.isMinimized()) {
    if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
      overlayWindow.hide();
    }
    return;
  }

  const win = ensureOverlayWindow();
  const bounds = getOverlayBounds();
  win.setBounds(bounds);
  if (!win.isVisible()) {
    win.showInactive();
  }
  if (!win.webContents.isLoading()) {
    win.webContents.send(IPC_CHANNELS.OVERLAY_LYRICS_DATA, payload);
  }
});

// Single-instance lock sesuai PRD Bagian 11
app.setName('Musick');

// Verifikasi Keamanan Profil: Tolak remote debugging / CDP jika menunjuk ke profil asli pengguna
const safetyCheck = checkProfileSafety({
  hasRemoteDebuggingSwitch:
    app.commandLine.hasSwitch('remote-debugging-port') ||
    app.commandLine.hasSwitch('remote-debugging-pipe'),
  argv: process.argv,
  env: process.env as Record<string, string | undefined>,
  appDataPath: app.getPath('appData'),
});

if (!safetyCheck.allowed) {
  console.error('================================================================================');
  console.error(`[SECURITY FATAL] ${safetyCheck.reason}`);
  console.error(`Profil Asli Pengguna: ${safetyCheck.realProfilePath}`);
  console.error(`Target UserData     : ${safetyCheck.targetUserDataPath}`);
  console.error('Proses dihentikan demi menjaga integritas data pengguna.');
  console.error('================================================================================');
  app.exit(1);
  process.exit(1);
}

const customUserData = process.env.MUSICK_USER_DATA;
if (customUserData) {
  app.setPath('userData', path.resolve(customUserData));
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'Musick'));
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    // Inisialisasi Database SQLite di %APPDATA%\Musick\musick.db
    const dbPath = path.join(app.getPath('userData'), 'musick.db');
    try {
      dbService = new DatabaseService(dbPath);
    } catch (err) {
      console.error('[Database Init Error]:', err);
    }

    // Tulis status diagnostik rilis (uji asap / smoke test non-sensitif)
    try {
      const active = sourceManager.getActiveSource();
      const statusData = {
        version: app.getVersion(),
        commitHash: (typeof __COMMIT_HASH__ !== 'undefined' ? __COMMIT_HASH__ : process.env.COMMIT_HASH) || 'd3e530d',
        isPackaged: app.isPackaged,
        activeSourceId: active.id,
        activeSourceName: active.name,
        sources: sourceManager.listSources().map((s) => s.id),
        versions: process.versions,
        startedAt: new Date().toISOString(),
      };
      fs.writeFileSync(
        path.join(app.getPath('userData'), 'runtime-status.json'),
        JSON.stringify(statusData, null, 2),
        'utf-8'
      );
    } catch {
      // Abaikan jika tidak dapat menulis
    }

    // Integrasi powerMonitor untuk mendeteksi siklus tidur/bangun (Sleep/Wake)
    powerMonitor.on('suspend', () => {
      console.log('[PowerMonitor] Komputer memasuki mode tidur sistem (suspend)');
      // Saat tidur sistem sungguhan, pastikan blocker dilepas agar tidak menghambat penangguhan sistem
      if (activeBlockerId !== null && powerSaveBlocker.isStarted(activeBlockerId)) {
        powerSaveBlocker.stop(activeBlockerId);
        activeBlockerId = null;
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('power:suspend');
      }
    });

    powerMonitor.on('resume', () => {
      console.log('[PowerMonitor] Komputer terbangun dari mode tidur (resume)');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('power:resume');
      }
    });

    // Daftarkan protokol kustom app:// untuk isolasi aset lokal tanpa file://
    protocol.handle('app', (request) => {
      try {
        const parsedUrl = new URL(request.url);
        let reqPath = path.normalize(decodeURIComponent(parsedUrl.pathname));
        if (reqPath.startsWith('/') || reqPath.startsWith('\\')) {
          reqPath = reqPath.slice(1);
        }
        if (!reqPath || reqPath === '.') {
          reqPath = 'index.html';
        }
        const rendererDir = path.resolve(__dirname, '../renderer');
        const resolvedPath = path.resolve(rendererDir, reqPath);

        // Keamanan: cegah path traversal keluar dari folder renderer
        const decodedUrl = decodeURIComponent(request.url);
        if (decodedUrl.includes('..') || decodedUrl.includes('%2e%2e') || decodedUrl.includes('%2E%2E')) {
          console.warn(`[Security] Percobaan path traversal diblokir: ${request.url}`);
          return new Response('Access Denied', { status: 403 });
        }

        const rel = path.relative(rendererDir, resolvedPath);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
          console.warn(`[Security] Percobaan path traversal diblokir: ${request.url}`);
          return new Response('Access Denied', { status: 403 });
        }

        return net.fetch(pathToFileURL(resolvedPath).toString());
      } catch (err) {
        console.error('[Protocol app:// Error]:', err);
        return new Response('Internal Server Error', { status: 500 });
      }
    });

    // Bridge Python dimuat secara "malas" (lazy): saat ada permintaan pertama
    createWindow();
  });

  // Pembersihan pohon proses dan blocker saat aplikasi keluar
  const cleanUpAndQuit = () => {
    try {
      if (activeBlockerId !== null && powerSaveBlocker.isStarted(activeBlockerId)) {
        powerSaveBlocker.stop(activeBlockerId);
        activeBlockerId = null;
      }
      if (dbService) {
        dbService.close();
        dbService = null;
      }
    } catch {
      // Abaikan error penutupan DB
    }
    bridgeManager.kill();
  };

  app.on('before-quit', cleanUpAndQuit);
  app.on('will-quit', cleanUpAndQuit);
  process.on('exit', cleanUpAndQuit);
  process.on('SIGINT', () => {
    cleanUpAndQuit();
    process.exit(0);
  });

  app.on('window-all-closed', () => {
    cleanUpAndQuit();
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}
