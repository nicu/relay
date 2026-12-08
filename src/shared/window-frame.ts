// Contract between the main process, the preload bridge and the renderer for
// everything that concerns the window chrome.

export type Platform = 'macos' | 'windows' | 'linux';

/** The platform a Node `process.platform` is (main, utility processes). */
export const platformOf = (os: string): Platform =>
  os === 'darwin' ? 'macos' : os === 'win32' ? 'windows' : 'linux';

/** What shows a file where it's stored: Finder, Explorer, the file manager. */
export const fileManagerName = (platform: Platform) =>
  platform === 'macos'
    ? 'Finder'
    : platform === 'windows'
      ? 'Explorer'
      : 'file manager';

/**
 * A button or menu row that shows a file in its folder: "Show in Finder",
 * "Show in Explorer", "Show in file manager" (docs/copy.md › Platform text).
 */
export const revealLabel = (platform: Platform) =>
  `Show in ${fileManagerName(platform)}`;

/**
 * A button or menu row that opens a PDF in the system's app for it: "Open
 * in Preview" on macOS, where Preview is the one that comes with it.
 */
export const openPdfLabel = (platform: Platform) =>
  platform === 'macos' ? 'Open in Preview' : 'Open in PDF viewer';

/**
 * Who paints the minimize / maximize / close controls.
 * - `overlay`: the OS paints them on top of our title bar (macOS traffic
 *   lights, Windows titleBarOverlay); we only reserve the space.
 * - `drawn`: we paint them ourselves (GNOME header bar, or any platform
 *   simulated on a different host).
 * - `frame`: the OS draws a full native frame above our toolbar (KDE option).
 */
export type CaptionMode = 'overlay' | 'drawn' | 'frame';

/** Which window this renderer is: the main app, or the setup dialog. */
export type WindowKind = 'main' | 'setup';

/** Which end of the row drawn window buttons sit at (GNOME's button layout). */
export type CaptionsSide = 'start' | 'end';

export interface WindowFrameInfo {
  platform: Platform;
  captions: CaptionMode;
  /** Drawn buttons' end of the row; `end` everywhere but a left-handed GNOME. */
  captionsSide?: CaptionsSide;
  kind: WindowKind;
  /**
   * The host can put the system's frosted glass behind the window (macOS
   * vibrancy, Windows 11 22H2's acrylic): preference `frameOpacity` applies.
   */
  glass?: boolean;
  /**
   * The demo's clock (RELAY_DEMO_NOW): main's "now" as the window opened;
   * the window follows it (renderer/demoClock.ts). Absent: the real time.
   */
  demoNow?: number;
}

/** Whether this window's frame can turn to glass (its main windows only). */
export const glassSupported = (frame: WindowFrameInfo) =>
  frame.kind === 'main' && frame.glass === true;

/**
 * The side GNOME's `button-layout` (`appmenu:minimize,maximize,close`) puts
 * the close button on: before the colon is the start of the title bar.
 */
export function captionsSideOf(
  layout: string | null | undefined,
): CaptionsSide {
  const [start = ''] = (layout ?? '').replace(/['"\s]/g, '').split(':');
  return start.split(',').includes('close') ? 'start' : 'end';
}

/** Tiling window managers draw no title bar of ours: the system frame suits them. */
const TILING =
  /i3|sway|hyprland|bspwm|awesome|dwm|qtile|river|xmonad|niri|herbstluft/i;

/** Whether `XDG_CURRENT_DESKTOP` / `XDG_SESSION_DESKTOP` name a tiling window manager. */
export const isTilingDesktop = (desktop: string | undefined) =>
  !!desktop && TILING.test(desktop);

export interface WindowState {
  maximized: boolean;
  fullscreen: boolean;
  focused: boolean;
}

/** Light, Dark, or whichever the system shows (the default). */
/**
 * Light, Dark, the system's, or Custom: the page's and the frame's own
 * colours (preferences `customBackground`, `frameBackground`), each drawn
 * as picked, Light's or Dark's tones by how light the page is
 * (`customMode`).
 */
export type ThemePreference = 'system' | 'light' | 'dark' | 'custom';

export interface ChromeColors {
  themeSource: 'system' | 'dark' | 'light';
  /** Title bar surface; used to tint the Windows caption overlay. */
  surface: string;
  /** Caption glyph colour. */
  symbol: string;
  /** Window background shown before first paint and while resizing. */
  background: string;
  /**
   * The frame is see-through (preference `frameOpacity` below 100): the
   * window's background clears and the system's glass shows behind it.
   */
  glass?: boolean;
}

export const IPC = {
  frameInfo: 'window:frame-info',
  getState: 'window:get-state',
  state: 'window:state',
  minimize: 'window:minimize',
  toggleMaximize: 'window:toggle-maximize',
  showMenu: 'window:show-menu',
  setChrome: 'window:set-chrome',
} as const;
