import React, { useEffect, useState, useRef } from 'react';
import { ID_STRINGS } from '../../shared/i18n/id';
import { ConfirmModal } from '../components/ConfirmModal';
import { RestorePreviewModal, type RestoreSummary } from '../components/RestorePreviewModal';
import { useToast } from '../contexts/ToastContext';
import logoImg from '../assets/logo.png';

export const SettingsPage: React.FC = () => {
  const { showToast } = useToast();
  const [audioQuality, setAudioQuality] = useState<'economy' | 'high'>('economy');
  const [activeSourceName, setActiveSourceName] = useState<string>('Memuat...');
  const [keepPlayingOnScreenOff, setKeepPlayingOnScreenOff] = useState<boolean>(true);
  const [appInfo, setAppInfo] = useState<{ version: string; commitHash: string; userDataPath?: string }>({
    version: '0.2.9',
    commitHash: 'm2-3-fix',
  });

  const [clearStatus, setClearStatus] = useState<string | null>(null);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);

  // Fitur M2.3: Cadangkan & Pulihkan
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

    // Batasan format: hanya terima .json. Tolak berkas .db mentah atau .bak saat impor via UI
    if (!file.name.toLowerCase().endsWith('.json')) {
      const msg = 'Hanya berkas format .json yang didukung. Berkas .db mentah atau .bak ditolak.';
      setBackupStatus({ message: msg, type: 'error' });
      showToast(msg, 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // Batas aman ukuran 1 MB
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
            window.musicApi.getAppInfo ? window.musicApi.getAppInfo() : Promise.resolve({ version: '0.2.8', commitHash: 'm2-3-fix' }),
            window.musicApi.dbGetSetting ? window.musicApi.dbGetSetting('keepPlayingOnScreenOff') : Promise.resolve(null),
          ]);
          const match = sources.find((s) => s.id === activeId);
          setActiveSourceName(match ? `${match.name} (${activeId})` : (activeId || 'YouTube Music'));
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
    <div style={{ padding: '36px 32px 64px', maxWidth: '800px', margin: '0 auto' }}>
      <header style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '24px', fontWeight: 700, margin: '0 0 8px 0', color: '#ffffff' }}>
          {ID_STRINGS.settings.title}
        </h2>
      </header>

      {/* Kualitas Audio */}
      <section style={{ backgroundColor: '#181818', borderRadius: '8px', padding: '24px', marginBottom: '24px', border: '1px solid #282828' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#ffffff', margin: '0 0 16px 0' }}>
          {ID_STRINGS.settings.audioQuality}
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', cursor: 'pointer' }}>
            <input
              type="radio"
              name="quality"
              value="economy"
              checked={audioQuality === 'economy'}
              onChange={() => setAudioQuality('economy')}
              style={{ marginTop: '3px', accentColor: '#1db954' }}
            />
            <div>
              <div style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>
                Standard / Hemat (WebM Opus ~128 kbps) - Aktif
              </div>
              <div style={{ fontSize: '12px', color: '#888888', marginTop: '2px' }}>
                Kualitas terbaik yang disediakan YouTube tanpa login. Estimasi pemakaian kuota: {( (128 * 3600) / (8 * 1024) ).toFixed(1)} MB/jam.
              </div>
            </div>
          </label>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', opacity: 0.5, cursor: 'not-allowed' }}>
            <input
              type="radio"
              name="quality"
              value="high"
              disabled
              checked={false}
              style={{ marginTop: '3px' }}
            />
            <div>
              <div style={{ fontSize: '14px', fontWeight: 500, color: '#888888' }}>
                Tinggi (256 kbps AAC) - Tidak Tersedia
              </div>
              <div style={{ fontSize: '12px', color: '#666666', marginTop: '2px' }}>
                Format 256 kbps memerlukan akun YouTube Music Premium. Sumber gratis membatasi aliran maksimal pada ~128 kbps (itag 251 Opus).
              </div>
            </div>
          </label>
        </div>
      </section>

      {/* Pemutaran & Daya */}
      <section style={{ backgroundColor: '#181818', borderRadius: '8px', padding: '24px', marginBottom: '24px', border: '1px solid #282828' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#ffffff', margin: '0 0 16px 0' }}>
          {ID_STRINGS.settings.playbackAndPower}
        </h3>

        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', cursor: 'pointer' }}>
          <input
            id="checkbox-screen-off-playback"
            type="checkbox"
            checked={keepPlayingOnScreenOff}
            onChange={handleToggleScreenOff}
            style={{ marginTop: '3px', accentColor: '#1db954', width: '16px', height: '16px', cursor: 'pointer' }}
          />
          <div>
            <div style={{ fontSize: '14px', fontWeight: 500, color: '#ffffff' }}>
              {ID_STRINGS.settings.keepPlayingOnScreenOff}
            </div>
            <div style={{ fontSize: '12px', color: '#888888', marginTop: '4px', lineHeight: '1.5' }}>
              {ID_STRINGS.settings.keepPlayingOnScreenOffDesc}
            </div>
          </div>
        </label>
      </section>

      {/* ===================================================================== */}
      {/* Fitur M2.3: Cadangkan & Pulihkan Perpustakaan */}
      {/* ===================================================================== */}
      <section
        id="section-backup-restore"
        style={{
          backgroundColor: '#181818',
          borderRadius: '8px',
          padding: '24px',
          marginBottom: '24px',
          border: '1px solid #282828',
        }}
      >
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#ffffff', margin: '0 0 8px 0' }}>
          Cadangkan & Pulihkan Perpustakaan
        </h3>
        <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#888888', lineHeight: '1.5' }}>
          Ekspor seluruh playlist dan lagu disukai ke berkas JSON berversi (v1) untuk disimpan atau dipindahkan ke perangkat lain.
        </p>

        {/* Opsi Sertakan Riwayat */}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            marginBottom: '18px',
            cursor: 'pointer',
          }}
        >
          <input
            id="checkbox-include-history"
            type="checkbox"
            checked={includeHistory}
            onChange={(e) => setIncludeHistory(e.target.checked)}
            style={{ accentColor: '#1db954', width: '15px', height: '15px', cursor: 'pointer' }}
          />
          <span style={{ fontSize: '13px', color: '#cccccc' }}>
            Sertakan riwayat pemutaran & riwayat pencarian dalam berkas cadangan
          </span>
        </label>

        {/* Tombol Ekspor & Impor */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <button
            id="btn-export-backup"
            onClick={handleExportBackup}
            style={{
              padding: '10px 20px',
              backgroundColor: '#242424',
              color: '#ffffff',
              border: '1px solid #3e3e3e',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              transition: 'background-color 0.15s, border-color 0.15s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#2c2c2c';
              e.currentTarget.style.borderColor = '#666666';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#242424';
              e.currentTarget.style.borderColor = '#3e3e3e';
            }}
          >
            <span>📤</span> Ekspor Cadangan (.json)
          </button>

          <button
            id="btn-import-backup"
            onClick={() => fileInputRef.current?.click()}
            style={{
              padding: '10px 20px',
              backgroundColor: '#242424',
              color: '#ffffff',
              border: '1px solid #3e3e3e',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              transition: 'background-color 0.15s, border-color 0.15s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#2c2c2c';
              e.currentTarget.style.borderColor = '#666666';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#242424';
              e.currentTarget.style.borderColor = '#3e3e3e';
            }}
          >
            <span>📥</span> Pulihkan dari Cadangan (.json)
          </button>

          {/* Hidden input file untuk memilih .json */}
          <input
            id="input-file-backup"
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />
        </div>

        {/* Pesan status feedback */}
        {backupStatus && (
          <div
            id="backup-status-msg"
            style={{
              marginTop: '14px',
              padding: '10px 14px',
              borderRadius: '6px',
              fontSize: '12px',
              backgroundColor: backupStatus.type === 'success' ? '#122617' : '#331616',
              border: backupStatus.type === 'success' ? '1px solid #1db954' : '1px solid #e22134',
              color: backupStatus.type === 'success' ? '#1db954' : '#ff7a8a',
            }}
          >
            {backupStatus.type === 'success' ? '✓ ' : '✕ '}
            {backupStatus.message}
          </div>
        )}

        <div style={{ marginTop: '12px', fontSize: '11px', color: '#666666' }}>
          * Format yang didukung: JSON standar Musick (v1, maks. 1 MB). Berkas .db atau .bak ditolak demi keamanan data.
        </div>
      </section>

      {/* Privasi dan Lisensi */}
      <section style={{ backgroundColor: '#181818', borderRadius: '8px', padding: '24px', border: '1px solid #282828' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#ffffff', margin: '0 0 12px 0' }}>
          {ID_STRINGS.settings.privacyTitle}
        </h3>
        <p style={{ margin: 0, fontSize: '13px', color: '#b3b3b3', lineHeight: '1.6' }}>
          {ID_STRINGS.settings.privacyText}
        </p>

        {/* Tombol Hapus Riwayat Permanen */}
        <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #282828' }}>
          <button
            id="btn-clear-history"
            onClick={handleClearHistory}
            style={{
              padding: '8px 16px',
              backgroundColor: '#3d1d1d',
              color: '#ff8a8a',
              border: '1px solid #5c2222',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'background-color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#5c2222')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#3d1d1d')}
          >
            🗑 Hapus Riwayat Putar & Cari
          </button>
          {clearStatus && (
            <span id="clear-status-msg" style={{ marginLeft: '12px', fontSize: '12px', color: '#1db954' }}>
              ✓ {clearStatus}
            </span>
          )}
        </div>

        <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #282828', fontSize: '12px', color: '#777777', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '4px' }}>
            <img src={logoImg} alt="Musick Logo" id="about-app-logo" style={{ width: '48px', height: '48px', borderRadius: '10px', objectFit: 'cover' }} />
            <div>
              <div style={{ fontSize: '16px', fontWeight: 600, color: '#ffffff' }}>Musick</div>
              <div style={{ fontSize: '12px', color: '#b3b3b3' }}>Aplikasi Pemutar Musik Windows Ringan dan Mandiri</div>
            </div>
          </div>
          <div id="app-version-info">Musick v{appInfo.version} ({appInfo.commitHash}) • Desktop Windows 64-bit • Dibangun dengan Electron + React</div>
          <div id="app-userdata-path" style={{ color: '#888888' }}>
            Lokasi data: {appInfo.userDataPath || 'Memuat...'}
          </div>
          <div id="active-source-badge" style={{ color: '#1db954', fontWeight: 500 }}>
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
