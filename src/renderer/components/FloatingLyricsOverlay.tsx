import React, { useEffect, useState } from 'react';
import type { FloatingLyricsPayload } from '../../shared/types';
import { MusicNoteIcon } from './Icons';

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
  const bg = isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(22, 21, 19, 0.90)';
  const border = isLight ? 'rgba(22, 22, 20, 0.14)' : 'rgba(255, 255, 255, 0.12)';
  const primaryColor = isLight ? '#161614' : '#f5f5f0';
  const mutedColor = isLight ? 'rgba(22, 22, 20, 0.45)' : 'rgba(245, 245, 240, 0.48)';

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
        padding: '0 12px',
        pointerEvents: 'none',
        userSelect: 'none',
        background: 'transparent',
        fontFamily: 'var(--font-display)',
      }}
    >
      <div
        id="floating-lyrics-pill"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          width: 'fit-content',
          maxWidth: 'calc(100vw - 24px)',
          padding: '5px 14px 6px 8px',
          borderRadius: '0 0 14px 14px',
          backgroundColor: bg,
          borderLeft: `1px solid ${border}`,
          borderRight: `1px solid ${border}`,
          borderBottom: `1px solid ${border}`,
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
        }}
      >
        {data.coverUrl ? (
          <img
            id="floating-lyrics-cover"
            src={data.coverUrl}
            alt={data.title}
            width={20}
            height={20}
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '5px',
              objectFit: 'cover',
              flexShrink: 0,
            }}
          />
        ) : (
          <span
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '5px',
              backgroundColor: 'rgba(200, 255, 0, 0.16)',
              color: isLight ? '#3d5500' : '#c8ff00',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <MusicNoteIcon size={12} />
          </span>
        )}

        <div
          id="floating-lyrics-line"
          style={{
            fontSize: '13px',
            fontWeight: 600,
            lineHeight: 1.35,
            color: primaryColor,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {words.length > 0 && activeCount > 0
            ? words.map((word, idx) => (
                <span
                  key={idx}
                  style={{
                    color: idx < activeCount ? primaryColor : mutedColor,
                    fontWeight: idx < activeCount ? 600 : 500,
                  }}
                >
                  {word}
                  {idx < words.length - 1 ? ' ' : ''}
                </span>
              ))
            : data.currentLine}
        </div>
      </div>
    </div>
  );
};
