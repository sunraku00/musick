import React, { useEffect, useState } from 'react';
import { useNavigation } from '../contexts/NavigationContext';
import { useTheme } from '../contexts/ThemeContext';
import { ID_STRINGS } from '../../shared/i18n/id';
import logoImg from '../assets/logo.png';
import {
  CloseIcon,
  HomeIcon,
  MoonIcon,
  SearchIcon,
  SettingsIcon,
  SunIcon,
} from './Icons';

export const TopNav: React.FC = () => {
  const {
    currentPage,
    navigateTo,
    searchQuery,
    setSearchQuery,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
  } = useNavigation();
  const { theme, toggleTheme } = useTheme();
  const [appVersion, setAppVersion] = useState('0.2.29');

  useEffect(() => {
    if (window.musicApi?.getAppInfo) {
      window.musicApi
        .getAppInfo()
        .then((info) => {
          if (info?.version) setAppVersion(info.version);
        })
        .catch(() => {});
    }
  }, []);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (currentPage !== 'search') {
      navigateTo('search');
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentPage !== 'search') {
      navigateTo('search');
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
  };

  return (
    <header className="global-nav" aria-label="Bilah Navigasi Atas">
      <div className="nav-left">
        <button
          type="button"
          className="brand-btn"
          onClick={() => navigateTo('home')}
          aria-label="Musick Beranda"
          title={`Musick v${appVersion}`}
        >
          <img src={logoImg} alt="Logo Musick" className="brand-logo-img" />
          <span className="brand-title-wrap">
            <span className="brand-name">{ID_STRINGS.app.title}</span>
            <span className="brand-version musick-tabular">v{appVersion}</span>
          </span>
        </button>

        <div className="history-btns" aria-label="Riwayat navigasi">
          <button
            type="button"
            id="nav-back-btn"
            className="icon-circle-btn"
            onClick={goBack}
            disabled={!canGoBack}
            aria-label="Kembali"
            title="Kembali"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M11.03.47a.75.75 0 0 1 0 1.06L4.56 8l6.47 6.47a.75.75 0 1 1-1.06 1.06L2.44 8 9.97.47a.75.75 0 0 1 1.06 0z" />
            </svg>
          </button>
          <button
            type="button"
            id="nav-forward-btn"
            className="icon-circle-btn"
            onClick={goForward}
            disabled={!canGoForward}
            aria-label="Maju"
            title="Maju"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M4.97.47a.75.75 0 0 0 0 1.06L11.44 8l-6.47 6.47a.75.75 0 1 0 1.06 1.06L13.56 8 6.03.47a.75.75 0 0 0-1.06 0z" />
            </svg>
          </button>
        </div>
      </div>

      <div className="nav-center">
        <button
          type="button"
          id="nav-home"
          className={`home-circle-btn${currentPage === 'home' ? ' is-active' : ''}`}
          onClick={() => navigateTo('home')}
          aria-label={ID_STRINGS.nav.home}
          aria-current={currentPage === 'home' ? 'page' : undefined}
          title={ID_STRINGS.nav.home}
        >
          <HomeIcon size={20} />
        </button>

        <form className="global-search-form" role="search" onSubmit={handleSearchSubmit} noValidate>
          <div className={`global-search-wrap${currentPage === 'search' ? ' is-search-page' : ''}`}>
            <span className="global-search-icon" aria-hidden="true">
              <SearchIcon size={18} />
            </span>
            <input
              id="global-search-input"
              className="global-search-input"
              type="search"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Mau putar apa hari ini?"
              aria-label="Cari lagu, artis, atau album"
              spellCheck={false}
              autoComplete="off"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                id="global-search-clear"
                className="global-search-clear"
                onClick={handleClearSearch}
                aria-label="Hapus pencarian"
                title="Hapus pencarian"
              >
                <CloseIcon size={14} />
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="nav-right">
        <button
          type="button"
          id="btn-toggle-theme"
          className="nav-pill-btn"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Beralih ke tema terang' : 'Beralih ke tema gelap'}
          title={theme === 'dark' ? 'Tema Terang' : 'Tema Gelap'}
        >
          {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
          <span className="nav-pill-label">{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
        </button>

        <button
          type="button"
          id="nav-settings"
          className={`icon-circle-btn${currentPage === 'settings' ? ' is-active' : ''}`}
          onClick={() => navigateTo('settings')}
          aria-label={ID_STRINGS.nav.settings}
          aria-current={currentPage === 'settings' ? 'page' : undefined}
          title={ID_STRINGS.nav.settings}
        >
          <SettingsIcon size={18} />
        </button>
      </div>
    </header>
  );
};
