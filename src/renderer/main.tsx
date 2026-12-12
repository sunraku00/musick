import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { FloatingLyricsOverlay } from './components/FloatingLyricsOverlay';
import './index.css';

const isLyricsOverlay =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('overlay') === 'lyrics';

if (isLyricsOverlay) {
  document.documentElement.classList.add('musick-overlay-mode');
  document.documentElement.style.backgroundColor = 'transparent';
  document.body.style.backgroundColor = 'transparent';
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      {isLyricsOverlay ? <FloatingLyricsOverlay /> : <App />}
    </StrictMode>
  );
}
