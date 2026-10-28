import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import type { ThemePreference } from '../../shared/window-frame';
import { useStore } from './useStore';

export type Theme = Exclude<ThemePreference, 'system'>;

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function subscribe(onChange: () => void) {
  darkQuery.addEventListener('change', onChange);
  return () => darkQuery.removeEventListener('change', onChange);
}

/** Whether a theme is a dark one (the native chrome's too). */
export const isDarkTheme = (theme: Theme) => theme === 'dark';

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

function applyChrome() {
  window.relay.window.setChrome({
    themeSource: shownPreference,
    surface: tints > 0 ? tokenHex('--viewer-caption') : tokenHex('--side'),
    symbol: tints > 0 ? tokenHex('--viewer-ink') : tokenHex('--text'),
    background: tokenHex('--area'),
  });
}

/** Resolves the theme, applies it to <html> and tints the native chrome to match. */
export function useTheme() {
  const { theme, preference } = useResolvedTheme();

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    shownPreference = preference;
    applyChrome();
  }, [theme, preference]);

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
