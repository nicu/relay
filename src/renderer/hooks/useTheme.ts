import { hexToOklch } from '../../shared/background';
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import type { ThemePreference } from '../../shared/window-frame';
import { useStore } from './useStore';

export type Theme = Exclude<ThemePreference, 'system'>;

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function subscribe(onChange: () => void) {
  darkQuery.addEventListener('change', onChange);
  return () => darkQuery.removeEventListener('change', onChange);
}

/** The theme shown: the preference, System as Light or Dark. */
export function useResolvedTheme() {
  // App-wide: every window follows the same preference (command app.setTheme).
  const preference = useStore('app.theme');
  const systemDark = useSyncExternalStore(subscribe, () => darkQuery.matches);
  const theme: Theme =
    preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
  return { theme, preference };
}

// The window's native chrome (Windows' caption buttons, the background
// while resizing): the theme's, or a tint over it while something dark
// fills the window (the attachment viewer).
let shownPreference: ThemePreference = 'system';
let tints = 0;

// Electron parses only hex, rgb() and hsl(), while the tokens are relative
// oklch(): a probe resolves the var() and calc(), a pixel turns it into hex.
const probe = document.createElement('i');
const pixel = document
  .createElement('canvas')
  .getContext('2d', { willReadFrequently: true });
function tokenHex(name: string) {
  probe.style.color = `var(${name})`;
  document.documentElement.append(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  if (!pixel) return resolved;
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = resolved;
  pixel.fillRect(0, 0, 1, 1);
  const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** A custom frame's caption ink (its text: dark on light, light on dark). */
let frameInk: string | null = null;

/** Text on a colour, as tokens.css's frame text: dark on light, light on dark. */
function inkOn(hex: string) {
  return hexToOklch(hex).l > 0.62 ? '#1b1b1f' : '#e8e8ea';
}

function applyChrome() {
  window.relay.window.setChrome({
    themeSource: shownPreference,
    // The title bar's row sits on --desk: Windows' buttons take its colour.
    surface: tints > 0 ? tokenHex('--viewer-caption') : tokenHex('--frame'),
    symbol:
      tints > 0 ? tokenHex('--viewer-ink') : (frameInk ?? tokenHex('--text')),
    background: tokenHex('--frame'),
  });
}

/**
 * Resolves the theme, applies it to <html> with what colours it (the
 * colour, each mode's background, Clay: tokens.css derives every colour
 * from them) and tints the native chrome to match.
 */
export function useTheme() {
  const { theme, preference } = useResolvedTheme();
  // Can be undefined while the window's first store read is refused.
  const {
    seed,
    darkBackground,
    lightBackground,
    contrast,
    customFrame,
    frameBackground,
    frameAccent,
    frameContrast,
    clay,
  } = useStore('app.preferences') ?? DEFAULT_PREFERENCES;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.setProperty('--seed', seed);
    root.style.setProperty('--bg-dark', darkBackground);
    root.style.setProperty('--bg-light', lightBackground);
    root.style.setProperty('--contrast', String(contrast));
    // A custom frame: its colours (tokens.css, Surface's `frame`).
    root.dataset.frame = customFrame ? 'custom' : 'auto';
    root.style.setProperty('--frame-bg', frameBackground);
    root.style.setProperty('--frame-accent', frameAccent);
    root.style.setProperty('--frame-contrast', String(frameContrast));
    frameInk = customFrame ? inkOn(frameBackground) : null;
    root.dataset.clay = clay ? 'on' : 'off';
    shownPreference = preference;
    applyChrome();
  }, [
    theme,
    preference,
    seed,
    darkBackground,
    lightBackground,
    contrast,
    customFrame,
    frameBackground,
    frameAccent,
    frameContrast,
    clay,
  ]);

  return { theme, preference };
}

/**
 * While mounted, the native chrome takes the dark viewer's colours, so
 * Windows' caption buttons don't stand light over it; back after.
 */
export function useViewerChrome() {
  useEffect(() => {
    tints++;
    applyChrome();
    return () => {
      tints--;
      applyChrome();
    };
  }, []);
}
