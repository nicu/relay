import { useLayoutEffect, useSyncExternalStore } from 'react';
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

/** Resolves the theme, applies it to <html> and tints the native chrome to match. */
export function useTheme() {
  const { theme, preference } = useResolvedTheme();

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const css = getComputedStyle(root);
    window.relay.window.setChrome({
      themeSource: THEME_SOURCE[preference],
      surface: css.getPropertyValue('--side').trim(),
      symbol: css.getPropertyValue('--text').trim(),
      background: css.getPropertyValue('--area').trim(),
    });
  }, [theme, preference]);

  return { theme, preference };
}
