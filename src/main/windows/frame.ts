import { runProcess } from '../outbound/process';
import { release } from 'node:os';
import {
  nativeTheme,
  type BrowserWindow,
  type BrowserWindowConstructorOptions,
} from 'electron';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import {
  captionsSideOf,
  isTilingDesktop,
  platformOf,
  type CaptionsSide,
  type Platform,
  type WindowFrameInfo,
  type WindowKind,
} from '../../shared/window-frame';
import {
  backgroundRamp,
  DEFAULT_BACKGROUND,
  frameStep,
  oklchToHex,
  type BackgroundMode,
} from '../../shared/background';

/** How a window is framed; the same for every window of the app. */
export type FrameStyle = Omit<WindowFrameInfo, 'kind'>;

const TITLE_BAR_HEIGHT: Record<WindowKind, Record<Platform, number>> = {
  // tokens.css --titlebar-h-macos, -windows, -linux: a dialog's row is
  // the main window's.
  main: { macos: 38, windows: 36, linux: 38 },
  setup: { macos: 38, windows: 36, linux: 38 },
  // The spotlight has none.
  spotlight: { macos: 0, windows: 0, linux: 0 },
};

/** Each mode's background (preferences `darkBackground`, `lightBackground`). */
export type Backgrounds = Record<BackgroundMode, string>;

const hostPlatform = (): Platform => platformOf(process.platform);

/**
 * The system's frosted glass behind a window: macOS's vibrancy, Windows 11
 * 22H2's acrylic (build 22621; `setBackgroundMaterial`). Not Linux, where a
 * window is see-through only if made so, nor a previewed frame.
 */
function hostHasGlass() {
  if (process.platform === 'darwin') return true;
  if (process.platform !== 'win32') return false;
  return Number(release().split('.')[2] ?? 0) >= 22621;
}

/** A frame to preview: a platform, or Linux with the OS-drawn frame (KDE). */
export type FramePreview = Platform | 'linux-native';

/** Which end GNOME puts the window buttons at, once read; the end before. */
let gnomeSide: CaptionsSide = 'end';

/**
 * Reads which end GNOME puts the window buttons at (its `button-layout`),
 * off main's thread, before the first window; the end when it can't be read
 * (another desktop, no gsettings). Linux only.
 */
export async function readDesktopCaptions() {
  if (process.platform !== 'linux') return;
  const { status, stdout } = await runProcess(
    'gsettings',
    ['get', 'org.gnome.desktop.wm.preferences', 'button-layout'],
    { timeout: 500 },
  );
  gnomeSide = status === 0 ? captionsSideOf(stdout) : 'end';
}

const gnomeCaptionsSide = () => gnomeSide;

/**
 * Resolves which platform frame to render: the host's, unless the Developer
 * menu previews another. On Linux, preference `windowFrame`: the app's own
 * row with drawn buttons, or the system's frame (the default under a tiling
 * window manager).
 */
export function resolveWindowFrame(
  preview?: FramePreview,
  windowFrame: Preferences['windowFrame'] = 'auto',
): FrameStyle {
  const host = hostPlatform();
  if (preview === 'linux-native') {
    return { platform: 'linux', captions: 'frame' };
  }
  const platform = preview ?? host;
  if (platform === host && platform !== 'linux') {
    return { platform, captions: 'overlay', glass: hostHasGlass() };
  }
  if (platform === 'linux' && host === 'linux' && !preview) {
    const desktop =
      process.env.XDG_CURRENT_DESKTOP ?? process.env.XDG_SESSION_DESKTOP;
    const system =
      windowFrame === 'system' ||
      (windowFrame === 'auto' && isTilingDesktop(desktop));
    if (system) return { platform, captions: 'frame' };
    return { platform, captions: 'drawn', captionsSide: gnomeCaptionsSide() };
  }
  return { platform, captions: 'drawn' };
}

/**
 * The frame (--side) and --text as tokens.css derives them from the mode's background,
 * so the very first frame (before the renderer reports its real colours)
 * already matches the theme: the title bar's row and the window around the
 * page's inset card sit on the desk, so resizing shows its colour too.
 */
export function firstPaintColors(
  backgrounds: Backgrounds = DEFAULT_BACKGROUND,
  frames?: Partial<Backgrounds>,
  panelTone: Preferences['panelTone'] = DEFAULT_PREFERENCES.panelTone,
) {
  const mode = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  const ramp = backgroundRamp(mode, backgrounds[mode]);
  // A custom frame's colour (`frameBackground`), else the sidebar's tone,
  // a step under it while the right panel is Darker (tokens.css --frame, at
  // the default contrast).
  const frame =
    frames?.[mode] ||
    oklchToHex({ ...ramp.side, l: ramp.side.l - frameStep(panelTone) });
  return {
    surface: frame,
    symbol: oklchToHex(ramp.text),
    background: frame,
  };
}

/**
 * Puts the system's glass behind a window, or takes it away (preference
 * `frameOpacity`, sent with the window's colours). The renderer then draws
 * the frame see-through over it.
 */
export function applyGlass(
  win: BrowserWindow,
  platform: Platform,
  glass: boolean,
  background: string,
) {
  if (platform === 'macos') {
    // `under-window`: the desktop behind, blurred and tinted by the system.
    win.setVibrancy(glass ? 'under-window' : null);
  } else if (platform === 'windows') {
    win.setBackgroundMaterial(glass ? 'acrylic' : 'none');
  }
  win.setBackgroundColor(glass ? '#00000000' : background);
}

export function windowFrameOptions(
  frame: FrameStyle,
  kind: WindowKind,
  backgrounds?: Backgrounds,
  frames?: Partial<Backgrounds>,
  panelTone?: Preferences['panelTone'],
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
  const colors = firstPaintColors(backgrounds, frames, panelTone);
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
      // x: tokens.css --traffic-x, which the row's reserve for them reads.
      trafficLightPosition: { x: 14, y: (height - light) / 2 },
    };
  }
  return {
    ...base,
    titleBarStyle: 'hidden',
    // The row's own height and the window's frame: the buttons sit in the
    // row, no line under it (the page below is an inset card).
    titleBarOverlay: {
      color: colors.surface,
      symbolColor: colors.symbol,
      height,
    },
  };
}
