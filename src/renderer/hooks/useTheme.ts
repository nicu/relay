import {
  customMode,
  frameStep,
  hexToOklch,
  INK_FLIP_L,
} from '../../shared/background';
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import {
  glassSupported,
  type ThemePreference,
} from '../../shared/window-frame';
import { useStore } from './useStore';

export type Theme = Exclude<ThemePreference, 'system' | 'custom'>;

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function subscribe(onChange: () => void) {
  darkQuery.addEventListener('change', onChange);
  return () => darkQuery.removeEventListener('change', onChange);
}

/**
 * The theme shown: the preference, System as Light or Dark, Custom as the
 * one its page's colour reads as (`customMode`).
 */
export function useResolvedTheme() {
  // App-wide: every window follows the same preference (command app.setTheme).
  const preference = useStore('app.theme');
  const { customBackground } =
    useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const systemDark = useSyncExternalStore(subscribe, () => darkQuery.matches);
  const theme: Theme =
    preference === 'system'
      ? systemDark
        ? 'dark'
        : 'light'
      : preference === 'custom'
        ? customMode(customBackground)
        : preference;
  return { theme, preference };
}

// The window's native chrome (Windows' caption buttons, the background
// while resizing): the theme's, or a tint over it while something dark
// fills the window (the attachment viewer).
// Custom tells the system the mode its page reads as.
let shownSource: 'system' | Theme = 'system';
let tints = 0;
/** The frame is see-through over the system's glass (`frameOpacity`). */
let glass = false;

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

/**
 * Text on a colour, as tokens.css's frame text: dark on light, light on
 * dark. Over glass, on the colour at `opacity` over the glass's own tone
 * (tokens.css --frame-seen, --glass-under).
 */
function inkOn(hex: string, opacity: number, theme: Theme) {
  const glassL = theme === 'dark' ? 0.26 : 0.94;
  const l = hexToOklch(hex).l * opacity + glassL * (1 - opacity);
  return l >= INK_FLIP_L ? '#1b1b1f' : '#e8e8ea';
}

function applyChrome() {
  window.relay.window.setChrome({
    themeSource: shownSource,
    // The title bar's row is the frame: Windows' buttons take its colour.
    surface: tints > 0 ? tokenHex('--viewer-caption') : tokenHex('--frame'),
    symbol:
      tints > 0 ? tokenHex('--viewer-ink') : (frameInk ?? tokenHex('--text')),
    background: tokenHex('--frame'),
    // The dark viewer covers the window: no glass behind it then.
    glass: glass && tints === 0,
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
    customBackground,
    contrast,
    frameBackground,
    frameAccent,
    frameContrast,
    frameOpacity,
    glassPage,
    panelTone,
    clay,
  } = useStore('app.preferences') ?? DEFAULT_PREFERENCES;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.setProperty('--seed', seed);
    root.style.setProperty('--bg-dark', darkBackground);
    root.style.setProperty('--bg-light', lightBackground);
    // Custom: the page as picked (tokens.css › Custom), the frame its own.
    const custom = preference === 'custom';
    root.dataset.custom = custom ? 'on' : 'off';
    root.style.setProperty('--bg-custom', customBackground);
    root.style.setProperty('--contrast', String(contrast));
    root.style.setProperty('--frame-step', String(frameStep(panelTone)));
    // Custom's frame: its colours (tokens.css, Surface's `frame`).
    root.dataset.frame = custom ? 'custom' : 'auto';
    root.style.setProperty('--frame-bg', frameBackground);
    root.style.setProperty('--frame-accent', frameAccent);
    root.style.setProperty('--frame-contrast', String(frameContrast));
    // Below full opacity the frame turns to glass, where the host has it.
    glass = frameOpacity < 100 && glassSupported(window.relay.frame);
    frameInk = custom
      ? inkOn(frameBackground, glass ? frameOpacity / 100 : 1, theme)
      : null;
    root.dataset.glass = glass ? 'on' : 'off';
    root.style.setProperty('--frame-opacity', String(frameOpacity / 100));
    // The page too, by the same opacity (tokens.css --page-alpha).
    root.dataset.glassPage = glass && glassPage ? 'on' : 'off';
    root.dataset.clay = clay ? 'on' : 'off';
    shownSource = preference === 'system' ? 'system' : theme;
    applyChrome();
  }, [
    theme,
    preference,
    seed,
    darkBackground,
    lightBackground,
    customBackground,
    contrast,
    frameBackground,
    frameAccent,
    frameContrast,
    frameOpacity,
    glassPage,
    panelTone,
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
