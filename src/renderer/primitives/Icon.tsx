import { createElement, useEffect, useState, type ReactNode } from 'react';
import {
  isLucideName,
  loadLucide,
  lucideNow,
  type LucideIconName,
  type LucideNode,
} from './lucide';

interface Glyph {
  viewBox: string;
  stroke: number;
  body: ReactNode;
  /** Glyphs drawn for crisp 1px caption buttons use butt caps. */
  caps?: 'round' | 'butt';
}

const GLYPHS = {
  // A change not in Jira yet: a dashed ring around an up-arrow.
  outbox: {
    viewBox: '0 0 24 24',
    stroke: 2.1,
    body: (
      <>
        <circle cx="12" cy="12" r="9" strokeDasharray="2.6 2.6" />
        <path d="M12 16.5V8M8.5 11.5 12 8l3.5 3.5" />
      </>
    ),
  },
  // Jira refused it.
  refused: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5M12 16.5h.01" />
      </>
    ),
  },
  offline: {
    viewBox: '0 0 24 24',
    stroke: 1.9,
    body: (
      <>
        <path d="m3 3 18 18" />
        <path d="M7.5 7.6A5.5 5.5 0 0 0 7 18.5h10.5M16.7 11.2A4 4 0 0 1 20.6 16" />
        <path d="M10.3 5.4A6 6 0 0 1 17.6 9.4" />
      </>
    ),
  },
  // Sending changes to Jira (spins in the title bar).
  syncing: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M20 11a8 8 0 0 0-14.3-4.6L4 8M4 13a8 8 0 0 0 14.3 4.6L20 16" />
        <path d="M4 4v4h4M20 20v-4h-4" />
      </>
    ),
  },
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
  // Gantt bars, staggered.
  timeline: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M4 7h9M8 12h10M12 17h8" />,
  },
  // Ordering: bars short to long (ascending) or long to short, with an arrow.
  'sort-asc': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M4 6h6M4 12h9M4 18h12M18 19V5m-3 3 3-3 3 3" />,
  },
  'sort-desc': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M4 6h12M4 12h9M4 18h6M18 5v14m-3-3 3 3 3-3" />,
  },
  'status-change': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M20 12a8 8 0 1 1-2.3-5.7" />
        <path d="M20 4v5h-5" />
      </>
    ),
  },
  comment: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M4 5h16v11H9l-5 4z" />
        <path d="M8 10h8" />
      </>
    ),
  },
  person: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
        <path d="M4 20a8 8 0 0 1 16 0" />
      </>
    ),
  },
  link: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
        <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
      </>
    ),
  },
  'circle-check-big': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M21.801 10A10 10 0 1 1 17 3.335" />
        <path d="m9 11 3 3L22 4" />
      </>
    ),
  },
  clock: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="12" cy="13" r="8" />
        <path d="M12 9v4l2.5 2M5 3 2 6M19 3l3 3" />
      </>
    ),
  },
  external: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    ),
  },
  rule: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M4 6h16M4 12h10M4 18h6" />,
  },
  system: {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
      </>
    ),
  },
  'my-work': {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5a4.5 4.5 0 0 1 0 9z" fill="currentColor" />
      </>
    ),
  },
  // Nobody's yet: My work's circle, dashed, with room to take it.
  triage: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <circle cx="12" cy="12" r="8.5" strokeDasharray="3.3 2.4" />
        <path d="M12 8.5v7M8.5 12h7" />
      </>
    ),
  },
  'inbox-clear': {
    viewBox: '0 0 24 24',
    stroke: 1.4,
    body: (
      <>
        <path d="M3 13h5l1.5 2.5h5L16 13h5" />
        <path d="M5.5 5h13L21 13v6H3v-6z" />
        <path d="m9.5 9 2 2 3.5-3.5" />
      </>
    ),
  },
  more: {
    viewBox: '0 0 24 24',
    stroke: 2.6,
    body: <path d="M6 12h.01M12 12h.01M18 12h.01" />,
  },
  filter: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: <path d="M4 5h16l-6 7.5V19l-4-2v-4.5z" />,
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
  /** A toolbar's overflow: the actions that didn't fit (»). */
  overflow: {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <path d="m6 6 6 6-6 6M13 6l6 6-6 6" />,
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
  recipe: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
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
  minus: {
    viewBox: '0 0 24 24',
    stroke: 2.6,
    body: <path d="M6 12h12" />,
  },
  lock: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </>
    ),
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
  /** Unread: a hollow dot (the item is unread; marks it read). */
  'dot-hollow': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <circle cx="12" cy="12" r="4.5" />,
  },
  /** A release still in progress (hollow) or all done (filled). */
  'diamond-hollow': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M12 3 21 12 12 21 3 12Z" />,
  },
  'diamond-filled': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M12 3 21 12 12 21 3 12Z" fill="currentColor" />,
  },
  /** Read: a filled dot (marks it unread). */
  'dot-filled': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <circle cx="12" cy="12" r="4.5" fill="currentColor" />,
  },
  snooze: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="12" cy="13" r="8" />
        <path d="M12 9v4l2.5 2" />
      </>
    ),
  },
  'check-circle': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
  },
  ban: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="M4.929 4.929 19.07 19.071" />
      </>
    ),
  },
  'circle-slash': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M6 18 18 6" />
      </>
    ),
  },
  /** Flow: two nodes joined by a path. */
  flow: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <circle cx="6" cy="6" r="2.5" />
        <circle cx="18" cy="18" r="2.5" />
        <path d="M8.5 6H14a3 3 0 0 1 3 3v6.5" />
      </>
    ),
  },
  bell: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
      </>
    ),
  },
  plus: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M12 5v14M5 12h14" />,
  },
  close: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M6 6l12 12M18 6 6 18" />,
  },
  /** Collapse all: two chevrons closing on a line (VS Code's). */
  'collapse-all': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <path d="m7 20 5-5 5 5M7 4l5 5 5-5" />,
  },
  /** Expand all: two chevrons opening from a line. */
  'expand-all': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <path d="m7 15 5 5 5-5M7 9l5-5 5 5" />,
  },
  'chevron-down': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <path d="m6 9 6 6 6-6" />,
  },
  grip: {
    viewBox: '0 0 24 24',
    stroke: 2.6,
    body: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />,
  },
  warning: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M12 4 2.5 20h19z" />
        <path d="M12 10v4M12 17h.01" />
      </>
    ),
  },
  stop: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <rect x="6" y="6" width="12" height="12" rx="2" />,
  },
  // Settings sections and the sidebar's Settings button.
  contrast: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
      </>
    ),
  },
  keyboard: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
      </>
    ),
  },
  sync: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" />,
  },
  plug: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: <path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0zM12 16v5" />,
  },
  database: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <ellipse cx="12" cy="6" rx="8" ry="3" />
        <path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
      </>
    ),
  },
  info: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v6M12 7.5h.01" />
      </>
    ),
  },
  gear: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
  },
  // Settings: a plain cog (eight square teeth), not the rounded gear.
  cog: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M10.3 3h3.4l.5 2.4 1.6.9 2.3-.8 1.7 2.9-1.8 1.6v1.9l1.8 1.6-1.7 2.9-2.3-.8-1.6.9-.5 2.4h-3.4l-.5-2.4-1.6-.9-2.3.8-1.7-2.9 1.8-1.6V11L4 9.4l1.7-2.9 2.3.8 1.6-.9z" />
        <circle cx="12" cy="12" r="2.6" />
      </>
    ),
  },
  // The Assistant's History: a clock with an arrow running back.
  history: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
        <path d="M3.5 4.5V9H8M12 7.5V12l3 2" />
      </>
    ),
  },
  // Move to sidebar: a window with its right panel drawn.
  dock: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="3.5" y="5" width="17" height="14" rx="2" />
        <path d="M14.5 5v14" />
      </>
    ),
  },
  // A pinned chat: a push pin.
  pin: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M9 4h6l-1 6 3 3H7l3-3-1-6Z" />
        <path d="M12 13v7" />
      </>
    ),
  },
  // The chat's places (docked, floating, its page): a panel with the chat
  // under its details, a window over the page, the whole area.
  'chat-dock': {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
        <path d="M3.5 13h17" />
      </>
    ),
  },
  // The chat as the side panel's tab: a pane of its own beside the details,
  // split the other way from docked's line.
  'chat-tab': {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
        <path d="M12 4.5v15" />
      </>
    ),
  },
  'chat-float': {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
        <rect x="12" y="11.5" width="6" height="5" rx="1" />
      </>
    ),
  },
  'chat-page': {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: <path d="M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4" />,
  },
  // Copy an answer's text: a sheet over another.
  copy: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="8" y="8" width="12" height="12" rx="2" />
        <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
      </>
    ),
  },
  // Regenerate an answer: two arrows turning round.
  regenerate: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M20 11a8 8 0 0 0-14.3-4.6L4 8M4 13a8 8 0 0 0 14.3 4.6L20 16" />
        <path d="M4 4v4h4M20 20v-4h-4" />
      </>
    ),
  },
  // A discarded draft, back with Restore: an arrow turning back.
  undo: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <path d="M9 14 4 9l5-5" />
        <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
      </>
    ),
  },
  play: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M7 5v14l11-7z" />,
  },
  'type-epic': {
    viewBox: '0 0 24 24',
    stroke: 1.9,
    body: <path d="M13.5 2.5 5 13.5h6.5l-1 8 8.5-11h-6.5z" />,
  },
  'type-bug': {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="7" y="7.5" width="10" height="12.5" rx="5" />
        <path d="M9 7.5a3 3 0 0 1 6 0M12 11v9M3.5 13H7M17 13h3.5M4.5 8.5 7.5 10M19.5 8.5 16.5 10M4.5 18.5l3-1.5M19.5 18.5l-3-1.5" />
      </>
    ),
  },
  'type-story': {
    viewBox: '0 0 24 24',
    stroke: 1.9,
    body: <path d="M6.5 3.5h11v17L12 16.5l-5.5 4z" />,
  },
  'type-task': {
    viewBox: '0 0 24 24',
    stroke: 1.9,
    body: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <path d="m8.5 12.2 2.4 2.4 4.6-5" />
      </>
    ),
  },
  'type-subtask': {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <>
        <rect x="3.5" y="3.5" width="10" height="10" rx="2" />
        <rect x="10.5" y="10.5" width="10" height="10" rx="2" />
      </>
    ),
  },
  'type-other': {
    viewBox: '0 0 24 24',
    stroke: 1.9,
    body: <rect x="4.5" y="4.5" width="15" height="15" rx="4" />,
  },
  star: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
    ),
  },
  'star-filled': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <path
        d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"
        fill="currentColor"
      />
    ),
  },
  branch: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="6" cy="6" r="2.2" />
        <circle cx="6" cy="18" r="2.2" />
        <circle cx="18" cy="8" r="2.2" />
        <path d="M6 8.2v7.6M18 10.2c0 4-6 3-11 6" />
      </>
    ),
  },
  // A linked repository (the chat's repository question).
  repo: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
        <path d="M5 17a3 3 0 0 1 3-3h11" />
      </>
    ),
  },
  'pull-request': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="6" cy="6" r="2.2" />
        <circle cx="6" cy="18" r="2.2" />
        <circle cx="18" cy="18" r="2.2" />
        <path d="M6 8.2v7.6M18 15.8V9a3 3 0 0 0-3-3h-4" />
        <path d="m13 3.5-2.5 2.5L13 8.5" />
      </>
    ),
  },
  commit: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: (
      <>
        <circle cx="12" cy="12" r="3.2" />
        <path d="M3 12h5.8M15.2 12H21" />
      </>
    ),
  },
  trash: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  },
  pencil: {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  },
  'arrow-up-right': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <path d="M7 17 17 7M9 7h8v8" />,
  },
  // Points in: something names this issue (Related by code).
  'arrow-down-left': {
    viewBox: '0 0 24 24',
    stroke: 2.2,
    body: <path d="M17 7 7 17M15 17H7V9" />,
  },
  // Both ways: two issues name each other.
  'arrow-left-right': {
    viewBox: '0 0 24 24',
    stroke: 2,
    body: <path d="m8 3-4 4 4 4M4 7h16M16 21l4-4-4-4M20 17H4" />,
  },
  paperclip: {
    viewBox: '0 0 24 24',
    stroke: 1.8,
    body: (
      <path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7" />
    ),
  },
  file: {
    viewBox: '0 0 24 24',
    stroke: 1.7,
    body: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5" />
      </>
    ),
  },
  image: {
    viewBox: '0 0 24 24',
    stroke: 1.7,
    body: (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
        <circle cx="9" cy="10" r="1.6" />
        <path d="m20.5 16-4.6-4.6a1.5 1.5 0 0 0-2.1 0L5 20" />
      </>
    ),
  },
  video: {
    viewBox: '0 0 24 24',
    stroke: 1.7,
    body: (
      <>
        <rect x="2.5" y="6" width="13.5" height="12" rx="2.5" />
        <path d="m16 10.5 5.5-3.2v9.4L16 13.5" />
      </>
    ),
  },
} satisfies Record<string, Glyph>;

/** One of the app's own glyphs, or one of Lucide's (`lucide:file-down`). */
export type IconName = keyof typeof GLYPHS | LucideIconName;
export type IconSize =
  | 'xs'
  | 'sm'
  | 'search'
  | 'header'
  | 'row'
  | 'md'
  | 'lg'
  | 'hero';

interface IconProps {
  name: IconName;
  size?: IconSize;
}

/** A Lucide icon's elements, once loaded; nothing until then or if unknown. */
function useLucide(name: LucideIconName | null) {
  const [node, setNode] = useState<LucideNode | null | undefined>(() =>
    name ? lucideNow(name) : null,
  );
  useEffect(() => {
    if (!name) return;
    let live = true;
    setNode(lucideNow(name));
    void loadLucide(name).then((loaded) => {
      if (live) setNode(loaded);
    });
    return () => {
      live = false;
    };
  }, [name]);
  return node;
}

/** Lucide's icons draw as the app's glyphs do: 24px grid, a 2px stroke. */
const lucideGlyph = (node: LucideNode | null | undefined): Glyph => ({
  viewBox: '0 0 24 24',
  stroke: 2,
  body: node?.map(([tag, attributes], index) =>
    createElement(tag, { ...attributes, key: index }),
  ),
});

export function Icon({ name, size = 'md' }: IconProps) {
  const lucide = isLucideName(name) ? name : null;
  const node = useLucide(lucide);
  const glyph: Glyph = lucide
    ? lucideGlyph(node)
    : GLYPHS[name as keyof typeof GLYPHS];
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
      style={{
        width: dimension,
        height: dimension,
        flex: 'none',
        // The control around it gets the hover, so its tooltip doesn't drop
        // when the pointer crosses the glyph.
        pointerEvents: 'none',
      }}
    >
      {glyph.body}
    </svg>
  );
}

// Assistant v2 (conversation UI): names stored as data (a recipe's icon).
/** Whether a stored name is a glyph here (a recipe's icon from a file). */
export function isIconName(name: string): name is IconName {
  return Object.prototype.hasOwnProperty.call(GLYPHS, name);
}
