import {
  app,
  BrowserWindow,
  type BrowserWindowConstructorOptions,
  type WebContents,
} from 'electron';
import type { WindowFrameInfo, WindowKind } from '../../shared/window-frame';
import {
  resolveWindowFrame,
  windowFrameOptions,
  type FramePreview,
  type FrameStyle,
} from './frame';
import { appEntryUrl, hardenContents } from './app-url';
import { forwardWindowState } from './ipc';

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
};

/**
 * Opens, finds and closes the app's windows by kind. One window per kind; the
 * renderer learns its kind from the frame info and renders accordingly.
 */
export class WindowManager {
  private windows = new Map<WindowKind, BrowserWindow>();
  private kinds = new WeakMap<WebContents, WindowKind>();
  private frame: FrameStyle = resolveWindowFrame();

  constructor(
    private readonly options: {
      preloadPath: string;
      icon?: string;
      /** Where links leaving a window go (`app.openExternal`). */
      openLink: (url: string, from: BrowserWindow) => void;
    },
  ) {}

  frameInfo(contents: WebContents): WindowFrameInfo {
    return { ...this.frame, kind: this.kinds.get(contents) ?? 'main' };
  }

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

  close(kind: WindowKind) {
    this.get(kind)?.close();
  }

  /** Dev only: frame options are fixed at construction, so re-create in place. */
  previewFrame(preview: FramePreview) {
    this.frame = resolveWindowFrame(preview);
    for (const [kind, old] of this.windows) {
      if (old.isDestroyed()) continue;
      this.create(kind, old.getBounds());
      old.destroy();
    }
  }

  private create(kind: WindowKind, bounds?: Electron.Rectangle) {
    const win = new BrowserWindow({
      title: 'Relay',
      show: false,
      ...KIND_OPTIONS[kind],
      ...bounds,
      icon: this.options.icon,
      ...windowFrameOptions(this.frame, kind),
      webPreferences: {
        preload: this.options.preloadPath,
        // Packaged builds have no devtools.
        devTools: !app.isPackaged,
      },
    });
    hardenContents(win.webContents, (url) => this.options.openLink(url, win));
    if (app.isPackaged) {
      win.webContents.on('devtools-opened', () =>
        win.webContents.closeDevTools(),
      );
    }
    this.kinds.set(win.webContents, kind);
    this.windows.set(kind, win);
    win.on('closed', () => {
      if (this.windows.get(kind) === win) this.windows.delete(kind);
    });
    win.once('ready-to-show', () => win.show());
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
