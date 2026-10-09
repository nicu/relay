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

export interface WindowFrameInfo {
  platform: Platform;
  captions: CaptionMode;
}

export interface WindowState {
  maximized: boolean;
  fullscreen: boolean;
  focused: boolean;
}

export type ThemePreference = 'system' | 'graphite' | 'paper';

export interface ChromeColors {
  themeSource: 'system' | 'dark' | 'light';
  /** Title bar surface; used to tint the Windows caption overlay. */
  surface: string;
  /** Caption glyph colour. */
  symbol: string;
  /** Window background shown before first paint and while resizing. */
  background: string;
}

export type AppCommand =
  | 'toggle-sidebar'
  | 'toggle-inspector'
  | 'focus-search'
  | 'go-back'
  | 'go-forward'
  | 'theme:system'
  | 'theme:graphite'
  | 'theme:paper';

export const IPC = {
  frameInfo: 'window:frame-info',
  getState: 'window:get-state',
  state: 'window:state',
  minimize: 'window:minimize',
  toggleMaximize: 'window:toggle-maximize',
  close: 'window:close',
  showMenu: 'window:show-menu',
  setChrome: 'window:set-chrome',
  command: 'app:command',
} as const;

export interface AppBridge {
  frame: WindowFrameInfo;
  window: {
    getState(): Promise<WindowState>;
    onState(listener: (state: WindowState) => void): () => void;
    minimize(): void;
    toggleMaximize(): void;
    close(): void;
    showMenu(x: number, y: number): void;
    setChrome(colors: ChromeColors): void;
  };
  onCommand(listener: (command: AppCommand) => void): () => void;
}
