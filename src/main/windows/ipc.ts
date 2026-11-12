import {
  BrowserWindow,
  ipcMain,
  Menu,
  nativeTheme,
  type WebContents,
} from 'electron';
import {
  IPC,
  type ChromeColors,
  type WindowFrameInfo,
  type WindowState,
} from '../../shared/window-frame';
import { isAppUrl } from './app-url';
import { applyGlass } from './frame';

function windowState(win: BrowserWindow): WindowState {
  return {
    maximized: win.isMaximized(),
    fullscreen: win.isFullScreen(),
    focused: win.isFocused(),
  };
}

/** The sender's window, or null for anything that isn't the app's own page. */
function senderWindow(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
) {
  if (!isAppUrl(event.senderFrame?.url)) return null;
  return BrowserWindow.fromWebContents(event.sender);
}

/**
 * Registers the window-chrome IPC handlers once for the whole app.
 * `frameOf` is read on every call because dev builds can switch frames.
 */
export function registerWindowIpc(
  frameOf: (contents: WebContents) => WindowFrameInfo,
) {
  ipcMain.on(IPC.frameInfo, (event) => {
    event.returnValue = frameOf(event.sender);
  });

  ipcMain.handle(IPC.getState, (event) => {
    const win = senderWindow(event);
    return win ? windowState(win) : null;
  });

  ipcMain.on(IPC.minimize, (event) => senderWindow(event)?.minimize());
  ipcMain.on(IPC.close, (event) => senderWindow(event)?.close());
  ipcMain.on(IPC.toggleMaximize, (event) => {
    const win = senderWindow(event);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });

  ipcMain.on(IPC.showMenu, (event, x: number, y: number) => {
    const win = senderWindow(event);
    if (!win) return;
    Menu.getApplicationMenu()?.popup({
      window: win,
      x: Math.round(x),
      y: Math.round(y),
    });
  });

  ipcMain.on(IPC.setChrome, (event, colors: ChromeColors) => {
    const win = senderWindow(event);
    if (!win) return;
    nativeTheme.themeSource = colors.themeSource;
    const frame = frameOf(event.sender);
    // The spotlight keeps a clear background: its glass shows through. A
    // main window clears its own for the glass behind a see-through frame.
    if (frame.kind !== 'spotlight') {
      if (frame.glass) {
        applyGlass(win, frame.platform, !!colors.glass, colors.background);
      } else {
        win.setBackgroundColor(colors.background);
      }
    }
    // The spotlight has no title bar, so no overlay to tint (Windows throws).
    if (
      frame.kind !== 'spotlight' &&
      frame.platform === 'windows' &&
      frame.captions === 'overlay'
    ) {
      win.setTitleBarOverlay({
        // Over glass the buttons sit on the frame's see-through tint.
        color: colors.glass ? '#00000000' : colors.surface,
        symbolColor: colors.symbol,
      });
    }
  });
}

/** Pushes maximize / fullscreen / focus changes to the window's renderer. */
export function forwardWindowState(win: BrowserWindow) {
  const send = () => {
    if (!win.isDestroyed()) win.webContents.send(IPC.state, windowState(win));
  };
  for (const event of [
    'maximize',
    'unmaximize',
    'enter-full-screen',
    'leave-full-screen',
    'focus',
    'blur',
  ] as const) {
    win.on(event as 'maximize', send);
  }
}
