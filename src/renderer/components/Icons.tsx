import React from 'react';

interface IconProps {
  size?: number;
  filled?: boolean;
  className?: string;
}

const baseProps = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
});

export const HomeIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <path d="M3 10.5L12 3l9 7.5" />
    <path d="M5.5 9.5V20h13V9.5" />
  </svg>
);

export const SearchIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.8-3.8" />
  </svg>
);

export const SettingsIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

export const HeartIcon: React.FC<IconProps> = ({ size = 16, filled = false }) => (
  <svg
    {...baseProps(size)}
    fill={filled ? 'currentColor' : 'none'}
  >
    <path d="M12 20.4l-1.3-1.2C5.6 14.6 2.5 11.8 2.5 8.2 2.5 5.4 4.7 3.3 7.5 3.3c1.6 0 3.2.8 4.5 2.1 1.3-1.3 2.9-2.1 4.5-2.1 2.8 0 5 2.1 5 4.9 0 3.6-3.1 6.4-8.2 11L12 20.4z" />
  </svg>
);

export const PlayIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 5.2v13.6L19 12 7 5.2z" />
  </svg>
);

export const PauseIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="5" width="4.2" height="14" rx="1" />
    <rect x="13.8" y="5" width="4.2" height="14" rx="1" />
  </svg>
);

export const PrevIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="5" y="6" width="2.2" height="12" rx="1" />
    <path d="M18.5 6.2L9.2 12l9.3 5.8V6.2z" />
  </svg>
);

export const NextIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="16.8" y="6" width="2.2" height="12" rx="1" />
    <path d="M5.5 6.2L14.8 12l-9.3 5.8V6.2z" />
  </svg>
);

export const ShuffleIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M16 3h5v5" />
    <path d="M4 20L21 3" />
    <path d="M21 16v5h-5" />
    <path d="M15 15l6 6" />
    <path d="M4 4l5 5" />
  </svg>
);

export const RepeatIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M17 2l4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="M7 22l-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </svg>
);

export const QueueIcon: React.FC<IconProps> = ({ size = 17 }) => (
  <svg {...baseProps(size)}>
    <path d="M4 6h16M4 11h12M4 16h8" />
    <path d="M16 15l4 2.5-4 2.5v-5z" fill="currentColor" stroke="none" />
  </svg>
);

export const VolumeIcon: React.FC<IconProps & { muted?: boolean; low?: boolean }> = ({
  size = 17,
  muted = false,
  low = false,
}) => (
  <svg {...baseProps(size)}>
    <path d="M11 5L6 9H3v6h3l5 4V5z" />
    {muted ? (
      <path d="M22 9l-6 6M16 9l6 6" />
    ) : low ? (
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    ) : (
      <>
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M18.5 5.5a9 9 0 0 1 0 13" />
      </>
    )}
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
);

export const MusicNoteIcon: React.FC<IconProps> = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </svg>
);

export const SunIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

export const MoonIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" />
  </svg>
);

export const PlaylistIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M4 7h12M4 12h12M4 17h8" />
    <circle cx="17.5" cy="17.5" r="2.5" />
    <path d="M20 17.5V10" />
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </svg>
);

export const ArrowLeftIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)}>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);

export const PlayNextIcon: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...baseProps(size)}>
    <path d="M4 6h10M4 11h10M4 16h6" />
    <path d="M14 14l5 3-5 3v-6z" fill="currentColor" stroke="none" />
  </svg>
);

export const ChevronUpIcon: React.FC<IconProps> = ({ size = 14 }) => (
  <svg {...baseProps(size)}>
    <path d="M6 15l6-6 6 6" />
  </svg>
);

export const ChevronDownIcon: React.FC<IconProps> = ({ size = 14 }) => (
  <svg {...baseProps(size)}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);

export const ArtistIcon: React.FC<IconProps> = ({ size = 24 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="8.5" r="4" />
    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
  </svg>
);

export const AlbumIcon: React.FC<IconProps> = ({ size = 24 }) => (
  <svg {...baseProps(size)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.5" />
  </svg>
);

export const AlertIcon: React.FC<IconProps> = ({ size = 17 }) => (
  <svg {...baseProps(size)}>
    <path d="M12 3.5L2.8 19.5h18.4L12 3.5z" />
    <path d="M12 10v4.2" />
    <circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" />
  </svg>
);

export const LyricsIcon: React.FC<IconProps> = ({ size = 17 }) => (
  <svg {...baseProps(size)}>
    <path d="M4 6h16M4 11h11M4 16h8" />
    <circle cx="17.5" cy="16.5" r="2.5" />
    <path d="M20 16.5V10" />
  </svg>
);

export const GripVerticalIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)} stroke="none" fill="currentColor">
    <circle cx="9" cy="6" r="1.4" />
    <circle cx="15" cy="6" r="1.4" />
    <circle cx="9" cy="12" r="1.4" />
    <circle cx="15" cy="12" r="1.4" />
    <circle cx="9" cy="18" r="1.4" />
    <circle cx="15" cy="18" r="1.4" />
  </svg>
);

export const MoreVerticalIcon: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...baseProps(size)} stroke="none" fill="currentColor">
    <circle cx="12" cy="5.5" r="1.5" />
    <circle cx="12" cy="12" r="1.5" />
    <circle cx="12" cy="18.5" r="1.5" />
  </svg>
);
