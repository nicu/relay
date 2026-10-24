// Contract between the main process, the preload bridge and the renderer for
// everything that concerns the window chrome.

export type Platform = 'macos' | 'windows' | 'linux';

/**
 * Who paints the minimize / maximize / close controls.
 * - `overlay`: the OS paints them on top of our title bar (macOS traffic
 *   lights, Windows titleBarOverlay); we only reserve the space.
 * - `drawn`: we paint them ourselves (GNOME header bar, or any platform
 *   simulated on a different host).
 * - `frame`: the OS draws a full native frame above our toolbar (KDE option).
 */
export type CaptionMode = 'overlay' | 'drawn' | 'frame';

/**
 * Which window this renderer is: the main app, the setup dialog, or the
 * spotlight (the issue palette from anywhere, ⌥Space).
 */
export type WindowKind = 'main' | 'setup' | 'spotlight';

export interface WindowFrameInfo {
  platform: Platform;
  captions: CaptionMode;
  kind: WindowKind;
}

export interface WindowState {
  maximized: boolean;
  fullscreen: boolean;
  focused: boolean;
}

export type ThemePreference =
  | 'system'
  | 'graphite'
  | 'paper'
  | 'clay'
  | 'clay-dark'
  | 'dynamic'
  | 'dynamic-dark';

export interface ChromeColors {
  themeSource: 'system' | 'dark' | 'light';
  /** Title bar surface; used to tint the Windows caption overlay. */
  surface: string;
  /** Caption glyph colour. */
  symbol: string;
  /** Window background shown before first paint and while resizing. */
  background: string;
}

export const IPC = {
  frameInfo: 'window:frame-info',
  getState: 'window:get-state',
  state: 'window:state',
  minimize: 'window:minimize',
  toggleMaximize: 'window:toggle-maximize',
  close: 'window:close',
  showMenu: 'window:show-menu',
  setChrome: 'window:set-chrome',
} as const;
