import { nativeTheme, type BrowserWindowConstructorOptions } from 'electron';
import type {
  Platform,
  WindowFrameInfo,
  WindowKind,
} from '../../shared/window-frame';
import {
  backgroundRamp,
  DEFAULT_BACKGROUND,
  oklchToHex,
  type BackgroundMode,
} from '../../shared/background';

/** How a window is framed; the same for every window of the app. */
export type FrameStyle = Omit<WindowFrameInfo, 'kind'>;

const TITLE_BAR_HEIGHT: Record<WindowKind, Record<Platform, number>> = {
  main: { macos: 44, windows: 40, linux: 46 },
  // The setup dialog uses one compact bar everywhere.
  setup: { macos: 40, windows: 40, linux: 40 },
  // The spotlight has none.
  spotlight: { macos: 0, windows: 0, linux: 0 },
};

/** The title bar's bottom border (tokens.css --hairline). */
const TITLE_BAR_HAIRLINE = 1;

/** Each mode's background (preferences `darkBackground`, `lightBackground`). */
export type Backgrounds = Record<BackgroundMode, string>;

function hostPlatform(): Platform {
  if (process.platform === 'darwin') return 'macos';
  if (process.platform === 'win32') return 'windows';
  return 'linux';
}

/** A frame to preview: a platform, or Linux with the OS-drawn frame (KDE). */
export type FramePreview = Platform | 'linux-native';

/**
 * Resolves which platform frame to render: the host's, unless the Developer
 * menu previews another.
 */
export function resolveWindowFrame(preview?: FramePreview): FrameStyle {
  const host = hostPlatform();
  if (preview === 'linux-native') {
    return { platform: 'linux', captions: 'frame' };
  }
  const platform = preview ?? host;
  if (platform === host && platform !== 'linux') {
    return { platform, captions: 'overlay' };
  }
  return { platform, captions: 'drawn' };
}

/**
 * --side, --text and --area as tokens.css derives them from the mode's
 * background, so the very first frame (before the renderer reports its real
 * colours) already matches the theme, and resizing shows the page's colour.
 */
export function firstPaintColors(
  backgrounds: Backgrounds = DEFAULT_BACKGROUND,
) {
  const mode = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  const ramp = backgroundRamp(mode, backgrounds[mode]);
  return {
    surface: oklchToHex(ramp.side),
    symbol: oklchToHex(ramp.text),
    background: oklchToHex(ramp.area),
  };
}

export function windowFrameOptions(
  frame: FrameStyle,
  kind: WindowKind,
  backgrounds?: Backgrounds,
): BrowserWindowConstructorOptions {
  // The spotlight: no frame, and the system's frosted glass behind it where
  // there is one (macOS vibrancy, Windows 11 acrylic; by the real OS, not a
  // simulated frame); elsewhere see-through around its own opaque panel.
  if (kind === 'spotlight') {
    const clear = { frame: false, backgroundColor: '#00000000' };
    if (process.platform === 'darwin') {
      return { ...clear, vibrancy: 'popover', visualEffectState: 'active' };
    }
    if (process.platform === 'win32') {
      return { ...clear, backgroundMaterial: 'acrylic' };
    }
    return { ...clear, transparent: true };
  }
  const height = TITLE_BAR_HEIGHT[kind][frame.platform];
  const colors = firstPaintColors(backgrounds);
  const base: BrowserWindowConstructorOptions = {
    backgroundColor: colors.background,
  };

  if (frame.captions === 'frame') {
    return { ...base, autoHideMenuBar: true };
  }
  if (frame.captions === 'drawn') {
    return { ...base, frame: false };
  }
  if (frame.platform === 'macos') {
    const light = 12;
    return {
      ...base,
      titleBarStyle: 'hiddenInset',
      // Exposes the real traffic-light bounds to CSS as env(titlebar-area-x).
      titleBarOverlay: true,
      trafficLightPosition: { x: 14, y: (height - light) / 2 },
    };
  }
  return {
    ...base,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: colors.surface,
      symbolColor: colors.symbol,
      // The title bar's bottom hairline is inside its height: the caption
      // buttons stop above it, so it runs on under them.
      height: height - TITLE_BAR_HAIRLINE,
    },
  };
}
