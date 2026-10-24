import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import type { ThemePreference } from '../../shared/window-frame';
import { useStore } from './useStore';

export type Theme = Exclude<ThemePreference, 'system'>;

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function subscribe(onChange: () => void) {
  darkQuery.addEventListener('change', onChange);
  return () => darkQuery.removeEventListener('change', onChange);
}

const THEME_SOURCE = {
  system: 'system',
  graphite: 'dark',
  paper: 'light',
  clay: 'light',
  'clay-dark': 'dark',
  dynamic: 'light',
  'dynamic-dark': 'dark',
} as const;

/** Whether a theme is a dark one (the native chrome's too). */
export const isDarkTheme = (theme: Theme) => THEME_SOURCE[theme] === 'dark';

/** The theme shown: the preference, System as Graphite or Paper. */
export function useResolvedTheme() {
  // App-wide: every window follows the same preference (command app.setTheme).
  const preference = useStore('app.theme');
  const systemDark = useSyncExternalStore(subscribe, () => darkQuery.matches);
  const theme: Theme =
    preference === 'system' ? (systemDark ? 'graphite' : 'paper') : preference;
  return { theme, preference };
}

// The window's native chrome (Windows' caption buttons, the background
// while resizing): the theme's, or a tint over it while something dark
// fills the window (the attachment viewer).
let shownPreference: ThemePreference = 'system';
let tints = 0;
function applyChrome() {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  window.relay.window.setChrome({
    themeSource: THEME_SOURCE[shownPreference],
    surface: tints > 0 ? token('--viewer-caption') : token('--side'),
    symbol: tints > 0 ? token('--viewer-ink') : token('--text'),
    background: token('--area'),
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
