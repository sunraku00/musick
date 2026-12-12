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
  const bg = isLight ? 'rgba(246, 245, 240, 0.34)' : 'rgba(17, 17, 16, 0.28)';
  const border = isLight ? 'rgba(22, 22, 20, 0.12)' : 'rgba(255, 255, 255, 0.14)';
  const primaryColor = isLight ? '#161614' : '#f5f5f0';
  const mutedColor = isLight ? 'rgba(22, 22, 20, 0.62)' : 'rgba(245, 245, 240, 0.64)';
  const textShadow = isLight
    ? '0 1px 2px rgba(255, 255, 255, 0.95), 0 0 6px rgba(255, 255, 255, 0.78)'
    : '0 1px 3px rgba(0, 0, 0, 0.95), 0 0 8px rgba(0, 0, 0, 0.70)';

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
          backdropFilter: 'blur(8px)',
          borderLeft: `1px solid ${border}`,
          borderRight: `1px solid ${border}`,
          borderBottom: `1px solid ${border}`,
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.14)',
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
            fontSize: '13.5px',
            fontWeight: 700,
            lineHeight: 1.35,
            color: primaryColor,
            textShadow,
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
                    fontWeight: idx < activeCount ? 700 : 500,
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
