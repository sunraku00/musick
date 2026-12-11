import React, { useEffect, useState } from 'react';
import type { FloatingLyricsPayload } from '../../shared/types';

export const FloatingLyricsOverlay: React.FC<{ initialPayload?: FloatingLyricsPayload | null }> = ({
  initialPayload = null,
}) => {
  const [data, setData] = useState<FloatingLyricsPayload | null>(initialPayload);

  useEffect(() => {
    if (!window.musicApi?.onFloatingLyricsData) return;
    return window.musicApi.onFloatingLyricsData((payload) => {
      setData(payload);
    });
  }, []);

  if (!data || !data.visible || !data.currentLine) {
    return null;
  }

  const isLight = data.theme === 'light';
  const bg = isLight ? 'rgba(255, 255, 255, 0.90)' : 'rgba(20, 20, 18, 0.88)';
  const border = isLight ? 'rgba(22, 22, 20, 0.14)' : 'rgba(255, 255, 255, 0.14)';
  const primaryColor = isLight ? '#161614' : '#f5f5f0';
  const mutedColor = isLight ? 'rgba(22, 22, 20, 0.48)' : 'rgba(245, 245, 240, 0.50)';
  const metaColor = isLight ? '#3d5500' : '#c8ff00';

  const words = data.currentLine.trim().split(/\s+/).filter(Boolean);
  const activeCount = Math.max(0, Math.min(words.length, data.activeWords));

  return (
    <div
      id="floating-lyrics-overlay"
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '4px 12px',
        pointerEvents: 'none',
        userSelect: 'none',
        background: 'transparent',
        fontFamily: 'var(--font-display)',
      }}
    >
      <div
        style={{
          maxWidth: '640px',
          width: 'fit-content',
          padding: '8px 20px 10px',
          borderRadius: '14px',
          backgroundColor: bg,
          border: `1px solid ${border}`,
          textAlign: 'center',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
        }}
      >
        <div
          id="floating-lyrics-meta"
          style={{
            fontSize: '11px',
            fontWeight: 600,
            color: metaColor,
            letterSpacing: '0.01em',
            marginBottom: '2px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '580px',
          }}
        >
          {data.title} · {data.artist}
        </div>

        <div
          id="floating-lyrics-line"
          style={{
            fontSize: '18px',
            fontWeight: 700,
            lineHeight: 1.35,
            color: primaryColor,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '600px',
          }}
        >
          {words.length > 0 && activeCount > 0
            ? words.map((word, idx) => (
                <span
                  key={idx}
                  style={{
                    color: idx < activeCount ? primaryColor : mutedColor,
                    fontWeight: idx < activeCount ? 700 : 500,
                  }}
                >
                  {word}
                  {idx < words.length - 1 ? ' ' : ''}
                </span>
              ))
            : data.currentLine}
        </div>

        {data.nextLine && (
          <div
            id="floating-lyrics-next"
            style={{
              fontSize: '12px',
              fontWeight: 500,
              color: mutedColor,
              marginTop: '2px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '580px',
            }}
          >
            {data.nextLine}
          </div>
        )}
      </div>
    </div>
  );
};
