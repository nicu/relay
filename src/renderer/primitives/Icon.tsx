import type { ReactNode } from 'react';

interface Glyph {
  viewBox: string;
  stroke: number;
  body: ReactNode;
  /** Glyphs drawn for crisp 1px caption buttons use butt caps. */
  caps?: 'round' | 'butt';
}

const GLYPHS = {
  menu: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: <path d="M4 7h16M4 12h16M4 17h16" />,
  },
  'sidebar-left': {
    viewBox: '0 0 24 24',
    stroke: 1.7,
    body: (
      <>
        <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
        <path d="M9 4.5v15" />
      </>
    ),
  },
  'sidebar-right': {
    viewBox: '0 0 24 24',
    stroke: 1.7,
    body: (
      <>
        <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
        <path d="M15 4.5v15" />
      </>
    ),
  },
  back: { viewBox: '0 0 24 24', stroke: 2, body: <path d="m15 6-6 6 6 6" /> },
  forward: { viewBox: '0 0 24 24', stroke: 2, body: <path d="m9 6 6 6-6 6" /> },
  search: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </>
    ),
  },
  inbox: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M3 13h5l1.5 2.5h5L16 13h5" />
        <path d="M5.5 5h13L21 13v6H3v-6z" />
      </>
    ),
  },
  board: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="4" y="4" width="7" height="16" rx="1.5" />
        <rect x="14" y="4" width="6" height="9" rx="1.5" />
      </>
    ),
  },
  list: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M5 7h14M5 12h14M5 17h14" />,
  },
  sliders: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M4 8h9M17 8h3M4 16h3M11 16h9" />
        <circle cx="15" cy="8" r="2" />
        <circle cx="9" cy="16" r="2" />
      </>
    ),
  },
  chevron: {
    viewBox: '0 0 24 24',
    stroke: 2.4,
    body: <path d="m9 5 7 7-7 7" />,
  },
  sparkle: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M12 8l1.5 2.5L16 12l-2.5 1.5L12 16l-1.5-2.5L8 12l2.5-1.5z" />
    ),
  },
  outline: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: <path d="M4 5h10M8 12h12M8 19h12M4 5v14" />,
  },
  calendar: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M4 10h16M9 3v4M15 3v4" />
      </>
    ),
  },
  release: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M12 16V4" />
        <path d="m6 10 6-6 6 6" />
        <path d="M4 20h16" />
      </>
    ),
  },
  capture: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M4 5h16v11H9l-5 4z" />
        <path d="M12 8v5M9.5 10.5h5" />
      </>
    ),
  },
  'caption-minimize': {
    viewBox: '0 0 10 10',
    stroke: 1,
    caps: 'butt',
    body: <path d="M0 5.5h10" />,
  },
  'caption-maximize': {
    viewBox: '0 0 10 10',
    stroke: 1,
    caps: 'butt',
    body: <rect x="0.5" y="0.5" width="9" height="9" rx="1.5" />,
  },
  'caption-restore': {
    viewBox: '0 0 10 10',
    stroke: 1,
    caps: 'butt',
    body: (
      <>
        <rect x="0.5" y="2.5" width="7" height="7" rx="1.2" />
        <path d="M2.5 2.5V1.8A1.3 1.3 0 0 1 3.8.5h4.4A1.3 1.3 0 0 1 9.5 1.8v4.4a1.3 1.3 0 0 1-1.3 1.3h-.7" />
      </>
    ),
  },
  'caption-close': {
    viewBox: '0 0 10 10',
    stroke: 1,
    caps: 'butt',
    body: <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" />,
  },
  check: {
    viewBox: '0 0 24 24',
    stroke: 2.6,
    body: <path d="m5 12 5 5 9-10" />,
  },
  'round-minimize': {
    viewBox: '0 0 24 24',
    stroke: 2.4,
    body: <path d="M7 13h10" />,
  },
  'round-maximize': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <rect x="6" y="6" width="12" height="12" rx="2" />,
  },
  'round-restore': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <rect x="8" y="8" width="8" height="8" rx="1.5" />,
  },
  'round-close': {
    viewBox: '0 0 24 24',
    stroke: 2.4,
    body: <path d="m7 7 10 10M17 7 7 17" />,
  },
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof GLYPHS;
export type IconSize = 'xs' | 'sm' | 'search' | 'md' | 'lg';

interface IconProps {
  name: IconName;
  size?: IconSize;
}

export function Icon({ name, size = 'md' }: IconProps) {
  const glyph: Glyph = GLYPHS[name];
  const dimension = `var(--icon-${size})`;
  return (
    <svg
      viewBox={glyph.viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={glyph.stroke}
      strokeLinecap={glyph.caps ?? 'round'}
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ width: dimension, height: dimension, flex: 'none' }}
    >
      {glyph.body}
    </svg>
  );
}
