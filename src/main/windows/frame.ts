import { nativeTheme, type BrowserWindowConstructorOptions } from 'electron';
import type {
  Platform,
  WindowFrameInfo,
  WindowKind,
} from '../../shared/window-frame';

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

// Mirrors --side / --text / --area from tokens.css so the very first frame
// (before the renderer reports its real colours) already matches the theme.
const FIRST_PAINT = {
  dark: { surface: '#232325', symbol: '#E8E8EA', background: '#29292B' },
  light: { surface: '#F1F1F3', symbol: '#1B1B1F', background: '#FBFBFC' },
};

function hostPlatform(): Platform {
  if (process.platform === 'darwin') return 'macos';
  if (process.platform === 'win32') return 'windows';
  return 'linux';
}

function parsePlatform(value: string | undefined): Platform | undefined {
  return value === 'macos' || value === 'windows' || value === 'linux'
    ? value
    : undefined;
}

/** A frame to preview: a platform, or Linux with the OS-drawn frame (KDE). */
export type FramePreview = Platform | 'linux-native';

function previewFromEnv(): FramePreview | undefined {
  const platform = parsePlatform(process.env.RELAY_PLATFORM);
  if (platform === 'linux' && process.env.RELAY_NATIVE_FRAME === '1') {
    return 'linux-native';
  }
  return platform;
}

/**
 * Resolves which platform frame to render. Without a preview it follows
 * RELAY_PLATFORM=macos|windows|linux (and RELAY_NATIVE_FRAME=1
 * for the Linux OS frame), falling back to the host platform.
 */
export function resolveWindowFrame(
  preview: FramePreview | undefined = previewFromEnv(),
): FrameStyle {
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

export function firstPaintColors() {
  return nativeTheme.shouldUseDarkColors ? FIRST_PAINT.dark : FIRST_PAINT.light;
}

export function windowFrameOptions(
  frame: FrameStyle,
  kind: WindowKind,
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
  const colors = firstPaintColors();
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
