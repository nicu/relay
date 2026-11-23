import {
  app,
  BrowserWindow,
  screen,
  type BrowserWindowConstructorOptions,
  type WebContents,
} from 'electron';
import type { WindowFrameInfo, WindowKind } from '../../shared/window-frame';
import type { Preferences } from '../../shared/settings';
import {
  resolveWindowFrame,
  windowFrameOptions,
  type Backgrounds,
  type FramePreview,
  type FrameStyle,
} from './frame';
import { appEntryUrl } from './app-url';
import { forwardWindowState } from './ipc';
import { restoredPlacement, type Placement } from './placement';

const KIND_OPTIONS: Record<WindowKind, BrowserWindowConstructorOptions> = {
  main: { width: 1360, height: 860, minWidth: 760, minHeight: 480 },
  setup: {
    width: 720,
    height: 480,
    useContentSize: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
  },
  // Over everything, everywhere, never in the Dock or taskbar; shown and
  // hidden by the spotlight feature.
  // As tall as its palette (`spotlight.resize`): the glass behind fits it.
  spotlight: {
    width: 680,
    height: 120,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
  },
};

/**
 * Opens, finds and closes the app's windows by kind. One window per kind; the
 * renderer learns its kind from the frame info and renders accordingly.
 */
export class WindowManager {
  private windows = new Map<WindowKind, BrowserWindow>();
  private kinds = new WeakMap<WebContents, WindowKind>();
  private frame: FrameStyle;
  private icon: string | undefined;

  constructor(
    private readonly options: {
      preloadPath: string;
      icon?: string;
      /** Another platform's frame from the start (demo mode's guide shots). */
      framePreview?: FramePreview;
      /** Linux's frame (preference `windowFrame`), read when a window is made. */
      windowFrame?: () => Preferences['windowFrame'] | undefined;
      /** The backgrounds picked, for a new window's first paint. */
      backgrounds?: () => Backgrounds | undefined;
      /** The window frame's colours picked, if any, for its first paint. */
      frames?: () => Partial<Backgrounds> | undefined;
      /** The right panel's tone, which sets the frame's step (`frameStep`). */
      panelTone?: () => Preferences['panelTone'] | undefined;
      /** Where the main window was when it closed, kept on this computer. */
      placement?: {
        get: () => Placement | undefined;
        set: (placement: Placement) => void;
      };
    },
  ) {
    this.icon = options.icon;
    this.frame = resolveWindowFrame(
      options.framePreview,
      options.windowFrame?.(),
    );
  }

  frameInfo(contents: WebContents): WindowFrameInfo {
    return { ...this.frame, kind: this.kinds.get(contents) ?? 'main' };
  }

  /** The frame the main window has (Linux's follows `windowFrame`). */
  get framePreview(): FramePreview {
    return this.frame.captions === 'frame'
      ? 'linux-native'
      : this.frame.platform;
  }

  get(kind: WindowKind) {
    const win = this.windows.get(kind);
    return win && !win.isDestroyed() ? win : undefined;
  }

  /** Focuses the window of this kind, creating it if needed. */
  open(kind: WindowKind) {
    const existing = this.get(kind);
    if (existing) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return existing;
    }
    return this.create(kind);
  }

  /** The window of this kind, created (and left hidden) if needed. */
  prepare(kind: WindowKind) {
    return this.get(kind) ?? this.create(kind);
  }

  close(kind: WindowKind) {
    this.get(kind)?.close();
  }

  /** Dev only: frame options are fixed at construction, so re-create in place. */
  previewFrame(preview: FramePreview) {
    this.frame = resolveWindowFrame(preview, this.options.windowFrame?.());
    for (const [kind, old] of this.windows) {
      if (old.isDestroyed()) continue;
      this.create(kind, old.getBounds());
      old.destroy();
    }
  }

  private create(kind: WindowKind, bounds?: Electron.Rectangle) {
    // The main window opens where it closed, while that still shows.
    const kept =
      kind === 'main' && !bounds
        ? restoredPlacement(
            this.options.placement?.get(),
            screen.getAllDisplays().map((display) => display.workArea),
          )
        : undefined;
    if (kept) {
      const { x, y, width, height } = kept;
      bounds = { x, y, width, height };
    }
    const win = new BrowserWindow({
      title: 'Relay',
      show: false,
      ...KIND_OPTIONS[kind],
      ...bounds,
      icon: this.icon,
      ...windowFrameOptions(
        this.frame,
        kind,
        this.options.backgrounds?.(),
        this.options.frames?.(),
        this.options.panelTone?.(),
      ),
      webPreferences: {
        preload: this.options.preloadPath,
        // Electron's defaults, said so a change of them never loosens a
        // window (docs/security.md): the page reaches main only through
        // the preload bridge.
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
        // Packaged builds have no devtools.
        devTools: !app.isPackaged,
      },
    });
    if (app.isPackaged) {
      win.webContents.on('devtools-opened', () =>
        win.webContents.closeDevTools(),
      );
    }
    this.kinds.set(win.webContents, kind);
    this.windows.set(kind, win);
    if (kept?.maximized) win.maximize();
    if (kept?.fullScreen) win.setFullScreen(true);
    if (kind === 'main' && this.options.placement) {
      const keep = this.options.placement.set;
      win.on('close', () =>
        keep({
          // Its size before it was maximized or made full screen.
          ...win.getNormalBounds(),
          maximized: win.isMaximized(),
          fullScreen: win.isFullScreen(),
        }),
      );
    }
    win.on('closed', () => {
      if (this.windows.get(kind) === win) this.windows.delete(kind);
    });
    // The spotlight stays hidden until its shortcut shows it.
    win.once('ready-to-show', () => {
      if (kind !== 'spotlight') win.show();
    });
    // A renderer that throws before devtools open leaves only a blank
    // window; its errors land in the terminal instead.
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error')
        console.error(
          `[${kind}] ${event.message} (${event.sourceId}:${event.lineNumber})`,
        );
    });
    win.webContents.on('render-process-gone', (_event, details) => {
      console.error(`[${kind}] renderer gone: ${details.reason}`);
    });
    forwardWindowState(win);

    void win.loadURL(appEntryUrl());
    return win;
  }
}
