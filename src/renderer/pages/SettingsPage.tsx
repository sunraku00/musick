import React, { useEffect, useState, useRef } from 'react';
import { ID_STRINGS } from '../../shared/i18n/id';
import { ConfirmModal } from '../components/ConfirmModal';
import { RestorePreviewModal, type RestoreSummary } from '../components/RestorePreviewModal';
import { useToast } from '../contexts/ToastContext';
import { useTheme } from '../contexts/ThemeContext';
import { MoonIcon, SunIcon, TrashIcon } from '../components/Icons';
import logoImg from '../assets/logo.png';

export const SettingsPage: React.FC = () => {
  const { showToast } = useToast();
  const { theme, setTheme } = useTheme();
  const [audioQuality, setAudioQuality] = useState<'economy' | 'high'>('economy');
  const [activeSourceName, setActiveSourceName] = useState<string>('Memuat...');
  const [keepPlayingOnScreenOff, setKeepPlayingOnScreenOff] = useState<boolean>(true);
  const [appInfo, setAppInfo] = useState<{ version: string; commitHash: string; userDataPath?: string }>({
    version: '0.2.16',
    commitHash: 'unknown',
  });

  const [clearStatus, setClearStatus] = useState<string | null>(null);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);

  const [includeHistory, setIncludeHistory] = useState<boolean>(false);
  const [backupStatus, setBackupStatus] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [restoreSummary, setRestoreSummary] = useState<RestoreSummary | null>(null);
  const [restoreData, setRestoreData] = useState<any | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleToggleScreenOff = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = e.target.checked;
    setKeepPlayingOnScreenOff(nextVal);
    if (window.musicApi) {
      try {
        await window.musicApi.dbSetSetting('keepPlayingOnScreenOff', nextVal ? 'true' : 'false');
      } catch (err) {
        console.warn('Gagal menyimpan pengaturan keepPlayingOnScreenOff:', err);
      }
    }
  };

  const handleClearHistory = () => {
    setIsClearModalOpen(true);
  };

  const handleConfirmClearHistory = async () => {
    setIsClearModalOpen(false);
    if (window.musicApi) {
      try {
        const res = await window.musicApi.dbClearAllHistory();
        setClearStatus(`Berhasil menghapus ${res.playbackCleared} riwayat putar dan ${res.searchCleared} riwayat cari.`);
        showToast('Riwayat berhasil dibersihkan', 'success');
        setTimeout(() => setClearStatus(null), 5000);
      } catch (err: any) {
        setClearStatus(`Gagal menghapus riwayat: ${err?.message || err}`);
        showToast('Gagal menghapus riwayat', 'error');
      }
    }
  };

  const handleExportBackup = async () => {
    if (!window.musicApi?.backupExport) return;
    try {
      setBackupStatus(null);
      const res = await window.musicApi.backupExport(includeHistory);
      if (res.canceled) return;
      if (res.success) {
        const msg = res.filePath
          ? `Cadangan berhasil disimpan ke ${res.filePath.split(/[\\/]/).pop()}`
          : 'Cadangan berhasil diekspor';
        setBackupStatus({ message: msg, type: 'success' });
        showToast(msg, 'success');
        setTimeout(() => setBackupStatus(null), 6000);
      } else {
        setBackupStatus({ message: 'Gagal mengekspor berkas cadangan', type: 'error' });
        showToast('Gagal mengekspor berkas cadangan', 'error');
      }
    } catch (err: any) {
      const msg = `Gagal mengekspor: ${err?.message || err}`;
      setBackupStatus({ message: msg, type: 'error' });
      showToast(msg, 'error');
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.json')) {
      const msg = 'Hanya berkas format .json yang didukung. Berkas .db mentah atau .bak ditolak.';
      setBackupStatus({ message: msg, type: 'error' });
      showToast(msg, 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 1024 * 1024) {
      const msg = 'Ukuran berkas cadangan melebihi batas 1 MB.';
      setBackupStatus({ message: msg, type: 'error' });
      showToast(msg, 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    try {
      const text = await file.text();
      if (!window.musicApi?.backupValidate) return;

      const valRes = await window.musicApi.backupValidate(text);
      if (!valRes.valid) {
        const msg = `Berkas cadangan tidak valid: ${valRes.error || 'Skema tidak cocok'}`;
        setBackupStatus({ message: msg, type: 'error' });
        showToast(msg, 'error');
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      setRestoreSummary(valRes.summary);
      setRestoreData(valRes.data);
      setRestoreMode('merge');
      setIsRestoreModalOpen(true);
      setBackupStatus(null);
    } catch (err: any) {
      const msg = `Gagal membaca berkas cadangan: ${err?.message || err}`;
      setBackupStatus({ message: msg, type: 'error' });
      showToast(msg, 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreData || !window.musicApi?.backupRestore) return;
    try {
      setIsRestoring(true);
      const res = await window.musicApi.backupRestore(restoreData, restoreMode);
      setIsRestoreModalOpen(false);
      const msg = `Berhasil memulihkan ${res.restoredPlaylists} playlist dan ${res.restoredTracks} trek (${restoreMode === 'replace' ? 'Mode Ganti' : 'Mode Gabung'}).`;
      setBackupStatus({ message: msg, type: 'success' });
      showToast(msg, 'success');
      setTimeout(() => setBackupStatus(null), 6000);
    } catch (err: any) {
      const msg = `Gagal memulihkan cadangan: ${err?.message || err}`;
      setBackupStatus({ message: msg, type: 'error' });
      showToast(msg, 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  useEffect(() => {
    const fetchInfo = async () => {
      try {
        if (window.musicApi) {
          const [activeId, sources, info, savedPowerSetting] = await Promise.all([
            window.musicApi.getActiveSource(),
            window.musicApi.listSources(),
            window.musicApi.getAppInfo ? window.musicApi.getAppInfo() : Promise.resolve({ version: '0.2.16', commitHash: 'unknown' }),
            window.musicApi.dbGetSetting ? window.musicApi.dbGetSetting('keepPlayingOnScreenOff') : Promise.resolve(null),
          ]);
          const match = sources.find((s) => s.id === activeId);
          setActiveSourceName(match ? `${match.name} (${activeId})` : activeId || 'YouTube Music');
          if (info) setAppInfo(info);
          if (savedPowerSetting !== null) {
            setKeepPlayingOnScreenOff(savedPowerSetting !== 'false');
          }
        }
      } catch {
        setActiveSourceName('YouTube Music (ytmusic)');
      }
    };
    fetchInfo();
  }, []);

  return (
    <div style={{ padding: '32px 28px 64px', maxWidth: '820px', margin: '0 auto' }}>
      <header style={{ marginBottom: '28px' }}>
        <h2
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '26px',
            fontWeight: 700,
            margin: 0,
            color: 'var(--text-primary)',
            letterSpacing: '-0.02em',
          }}
        >
          {ID_STRINGS.settings.title}
        </h2>
      </header>

      {/* Tampilan & Tema (R-21, R-34) */}
      <section className="musick-card" style={{ padding: '22px 24px', marginBottom: '20px' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 12px 0' }}>
          Tampilan &amp; Tema
        </h3>
        <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
          Pilih tema yang paling nyaman untuk mata Anda. Pilihan tersimpan otomatis di database lokal.
        </p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            id="btn-settings-theme-dark"
            type="button"
            onClick={() => setTheme('dark')}
            aria-pressed={theme === 'dark'}
            className={theme === 'dark' ? 'musick-btn-primary' : 'musick-btn-secondary'}
            style={{ minHeight: '40px' }}
          >
            <MoonIcon size={15} />
            <span>Tema Gelap</span>
          </button>
          <button
            id="btn-settings-theme-light"
            type="button"
            onClick={() => setTheme('light')}
            aria-pressed={theme === 'light'}
            className={theme === 'light' ? 'musick-btn-primary' : 'musick-btn-secondary'}
            style={{ minHeight: '40px' }}
          >
            <SunIcon size={15} />
            <span>Tema Terang</span>
          </button>
        </div>
      </section>

      {/* Kualitas Audio */}
      <section className="musick-card" style={{ padding: '22px 24px', marginBottom: '20px' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 14px 0' }}>
          {ID_STRINGS.settings.audioQuality}
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', cursor: 'pointer' }}>
            <input
              type="radio"
              name="quality"
              value="economy"
              checked={audioQuality === 'economy'}
              onChange={() => setAudioQuality('economy')}
              style={{ marginTop: '3px', accentColor: 'var(--accent-text)' }}
            />
            <div>
              <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>
                Standard / Hemat (WebM Opus ~128 kbps) - Aktif
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Kualitas terbaik yang disediakan YouTube tanpa login. Estimasi pemakaian kuota: {((128 * 3600) / (8 * 1024)).toFixed(1)} MB/jam.
              </div>
            </div>
          </label>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', opacity: 0.55, cursor: 'not-allowed' }}>
            <input type="radio" name="quality" value="high" disabled checked={false} style={{ marginTop: '3px' }} />
            <div>
              <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-secondary)' }}>
                Tinggi (256 kbps AAC) - Tidak Tersedia
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                Format 256 kbps memerlukan akun YouTube Music Premium. Sumber gratis membatasi aliran maksimal pada ~128 kbps (itag 251 Opus).
              </div>
            </div>
          </label>
        </div>
      </section>

      {/* Pemutaran & Daya */}
      <section className="musick-card" style={{ padding: '22px 24px', marginBottom: '20px' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 14px 0' }}>
          {ID_STRINGS.settings.playbackAndPower}
        </h3>

        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', cursor: 'pointer' }}>
          <input
            id="checkbox-screen-off-playback"
            type="checkbox"
            checked={keepPlayingOnScreenOff}
            onChange={handleToggleScreenOff}
            style={{ marginTop: '3px', accentColor: 'var(--accent-text)', width: '16px', height: '16px', cursor: 'pointer' }}
          />
          <div>
            <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>
              {ID_STRINGS.settings.keepPlayingOnScreenOff}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', lineHeight: 1.5 }}>
              {ID_STRINGS.settings.keepPlayingOnScreenOffDesc}
            </div>
          </div>
        </label>
      </section>

      {/* Cadangkan & Pulihkan */}
      <section id="section-backup-restore" className="musick-card" style={{ padding: '22px 24px', marginBottom: '20px' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 8px 0' }}>
          Cadangkan &amp; Pulihkan Perpustakaan
        </h3>
        <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Ekspor seluruh playlist dan lagu disukai ke berkas JSON berversi (v1) untuk disimpan atau dipindahkan ke perangkat lain.
        </p>

        <label style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', cursor: 'pointer' }}>
          <input
            id="checkbox-include-history"
            type="checkbox"
            checked={includeHistory}
            onChange={(e) => setIncludeHistory(e.target.checked)}
            style={{ accentColor: 'var(--accent-text)', width: '15px', height: '15px', cursor: 'pointer' }}
          />
          <span style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
            Sertakan riwayat pemutaran &amp; riwayat pencarian dalam berkas cadangan
          </span>
        </label>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button id="btn-export-backup" type="button" onClick={handleExportBackup} className="musick-btn-secondary">
            Ekspor Cadangan (.json)
          </button>

          <button
            id="btn-import-backup"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="musick-btn-secondary"
          >
            Pulihkan dari Cadangan (.json)
          </button>

          <input
            id="input-file-backup"
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />
        </div>

        {backupStatus && (
          <div
            id="backup-status-msg"
            style={{
              marginTop: '14px',
              padding: '10px 14px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '12px',
              backgroundColor: backupStatus.type === 'success' ? 'var(--accent-soft)' : 'var(--danger-bg)',
              border: backupStatus.type === 'success' ? '1px solid var(--accent-text)' : '1px solid var(--danger-border)',
              color: backupStatus.type === 'success' ? 'var(--accent-text)' : 'var(--danger)',
            }}
          >
            {backupStatus.message}
          </div>
        )}

        <div style={{ marginTop: '12px', fontSize: '12px', color: 'var(--text-muted)' }}>
          Format yang didukung: JSON standar Musick (v1, maks. 1 MB). Berkas .db atau .bak ditolak demi keamanan data.
        </div>
      </section>

      {/* Privasi & Tentang */}
      <section className="musick-card" style={{ padding: '22px 24px' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 10px 0' }}>
          {ID_STRINGS.settings.privacyTitle}
        </h3>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          {ID_STRINGS.settings.privacyText}
        </p>

        <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <button id="btn-clear-history" type="button" onClick={handleClearHistory} className="musick-btn-danger">
            <TrashIcon size={15} />
            <span>Hapus Riwayat Putar &amp; Cari</span>
          </button>
          {clearStatus && (
            <span id="clear-status-msg" style={{ fontSize: '12px', color: 'var(--accent-text)' }}>
              {clearStatus}
            </span>
          )}
        </div>

        <div
          style={{
            marginTop: '20px',
            paddingTop: '16px',
            borderTop: '1px solid var(--border-subtle)',
            fontSize: '12px',
            color: 'var(--text-secondary)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '4px' }}>
            <img
              src={logoImg}
              alt="Logo Musick"
              id="about-app-logo"
              style={{ width: '48px', height: '48px', borderRadius: '10px', objectFit: 'cover' }}
            />
            <div>
              <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>Musick</div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                Aplikasi Pemutar Musik Windows Ringan dan Mandiri
              </div>
            </div>
          </div>
          <div id="app-version-info">
            Musick v{appInfo.version} ({appInfo.commitHash}), Desktop Windows 64-bit, Electron + React
          </div>
          <div id="app-userdata-path" style={{ color: 'var(--text-muted)', wordBreak: 'break-all' }}>
            Lokasi data: {appInfo.userDataPath || 'Memuat...'}
          </div>
          <div id="active-source-badge" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
            Sumber musik aktif: {activeSourceName}
          </div>
        </div>
      </section>

      <ConfirmModal
        isOpen={isClearModalOpen}
        title="Hapus Riwayat"
        message="Apakah Anda yakin ingin menghapus seluruh riwayat putar dan riwayat cari secara permanen?"
        confirmText="Hapus Permanen"
        cancelText="Batal"
        isDestructive={true}
        confirmButtonId="btn-confirm-clear-history"
        cancelButtonId="btn-cancel-clear-history"
        onConfirm={handleConfirmClearHistory}
        onCancel={() => setIsClearModalOpen(false)}
      />

      <RestorePreviewModal
        isOpen={isRestoreModalOpen}
        summary={restoreSummary}
        mode={restoreMode}
        onModeChange={setRestoreMode}
        onConfirm={handleConfirmRestore}
        onCancel={() => setIsRestoreModalOpen(false)}
        isSubmitting={isRestoring}
      />
    </div>
  );
};
