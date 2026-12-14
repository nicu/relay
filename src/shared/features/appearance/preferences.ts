// How the window looks (Settings › Appearance): the theme's colours, the
// window's frame and the interface's size. Each account has its own look,
// so accounts can be told apart at a glance; it was app-wide before.

import {
  backgroundsFromSurfaces,
  DEFAULT_BACKGROUND,
  DEFAULT_CONTRAST,
  normalizeHex,
} from '../../background';
import { bool, level, oneOf, preference } from '../../preferences';

/** The text sizes, base px: Smaller, Small, Default, Large, Larger. */
export const FONT_SIZES = [11, 12, 13, 14, 16] as const;
export type FontSize = (typeof FONT_SIZES)[number];

const SEED = '#5e6ad2';

/**
 * `surfaces` (neutral, warm or tinted; before backgrounds) reads as the
 * backgrounds that look like it, until they're saved in its place.
 */
const backgroundsBefore = (stored: Readonly<Record<string, unknown>>) =>
  backgroundsFromSurfaces(stored.surfaces, normalizeHex(stored.seed) ?? SEED);

export const APPEARANCE_PREFERENCES = {
  /**
   * The theme's colour (`#rrggbb`): the accent, and every colour derived
   * from it (tokens.css › Light and Dark).
   */
  seed: preference<string>({
    default: SEED,
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) => normalizeHex(value) ?? fallback,
  }),
  /**
   * Dark's background (`#rrggbb`): every surface of Dark steps lighter from
   * it, on its hue and chroma (tokens.css, shared/background.ts).
   */
  darkBackground: preference<string>({
    default: DEFAULT_BACKGROUND.dark,
    scope: 'account',
    onceAppWide: true,
    read: (value, { stored }) =>
      normalizeHex(value) ?? backgroundsBefore(stored).dark,
  }),
  /** Light's background (`#rrggbb`): the page; Light's surfaces step darker. */
  lightBackground: preference<string>({
    default: DEFAULT_BACKGROUND.light,
    scope: 'account',
    onceAppWide: true,
    read: (value, { stored }) =>
      normalizeHex(value) ?? backgroundsBefore(stored).light,
  }),
  /**
   * How far surfaces step from the background, and quieter text from it
   * (0 to 100; 50: Graphite's and Paper's own steps). tokens.css `--k`.
   */
  contrast: preference<number>({
    default: DEFAULT_CONTRAST,
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) => level(value, fallback),
  }),
  /**
   * The Custom theme's page (`#rrggbb`), as picked: surfaces step from it,
   * lighter on a dark one, darker on a light one, and text, icons, lines
   * and hovers follow it (tokens.css › Custom, `customMode`).
   */
  customBackground: preference<string>({
    default: '#1f2023',
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) => normalizeHex(value) ?? fallback,
  }),
  /** The side panel against the page: a step darker, the same, or lighter. */
  panelTone: preference<'darker' | 'same' | 'lighter'>({
    default: 'same',
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) =>
      oneOf(value, ['darker', 'same', 'lighter'] as const, fallback),
  }),
  /**
   * The Custom theme's window frame (the title row, the sidebar, the status
   * bar, around the page's card), as picked: its text and icons follow it,
   * its accent `frameAccent`, its steps `frameContrast`.
   */
  frameBackground: preference<string>({
    default: '#18181b',
    scope: 'account',
    onceAppWide: true,
    read: (value, { stored, fallback }) =>
      normalizeHex(value) ?? normalizeHex(stored.darkFrame) ?? fallback,
  }),
  frameAccent: preference<string>({
    default: SEED,
    scope: 'account',
    onceAppWide: true,
    read: (value, { stored, fallback }) =>
      normalizeHex(value) ?? normalizeHex(stored.seed) ?? fallback,
  }),
  frameContrast: preference<number>({
    default: DEFAULT_CONTRAST,
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) => level(value, fallback),
  }),
  /**
   * How opaque the window's frame is (0 to 100; 100: solid). Below it, the
   * system's frosted glass shows through the frame's tint (macOS vibrancy,
   * Windows 11 acrylic; `glassSupported`), the page's card staying solid
   * unless `glassPage`.
   */
  frameOpacity: preference<number>({
    default: 100,
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) => level(value, fallback),
  }),
  /**
   * The page (its list, the right panel) turns to glass too, by
   * `frameOpacity`; off: only the frame does. What stays put over scrolling
   * rows and what floats (dialogs) stays solid.
   */
  glassPage: preference<boolean>({
    default: false,
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) => bool(value, fallback),
  }),
  /** Clay's shape: soft raised surfaces, sunken fields, rounder corners. */
  clay: preference<boolean>({
    default: false,
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) => bool(value, fallback),
  }),
  // Linear's five steps: Smaller, Small, Default, Large, Larger.
  fontSize: preference<FontSize>({
    default: 13,
    scope: 'account',
    onceAppWide: true,
    read: (value, { fallback }) => oneOf(value, FONT_SIZES, fallback),
  }),
  sidebarEpics: preference<boolean>({
    default: true,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
  /**
   * Linux's window frame: `auto` (the app's own row with drawn buttons, the
   * system's frame under a tiling window manager), `app` or `system`.
   * Read when a window is made.
   */
  windowFrame: preference<'auto' | 'app' | 'system'>({
    default: 'auto',
    scope: 'app',
    read: (value, { fallback }) =>
      oneOf(value, ['auto', 'app', 'system'] as const, fallback),
  }),
};
