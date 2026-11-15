import { app, screen, type BrowserWindow } from 'electron';
import type { AppContext } from '../core/context';

/** How far down the screen the spotlight sits, as Spotlight and Raycast do. */
const FROM_TOP = 0.22;
/** A just-created main window's renderer needs a moment to take commands. */
const MOUNT_MS = 400;
/** The spotlight's height, whatever its palette asks. */
const MIN_HEIGHT = 60;
const MAX_HEIGHT = 640;
/**
 * Made this long after launch: a window costs main's thread a moment, and
 * launch is when the main window needs it.
 */
const PREPARE_AFTER_MS = 5_000;

/** Resolves once a window's page has loaded and its handlers mounted. */
export const ready = (win: BrowserWindow) =>
  new Promise<void>((resolve) => {
    const settle = () => setTimeout(resolve, MOUNT_MS);
    if (win.webContents.isLoading())
      win.webContents.once('did-finish-load', settle);
    else resolve();
  });

/**
 * The spotlight (docs/ui-structure.md › Windows): ⌘P's issue palette in a
 * window of its own over every app, shown by a global shortcut (preference
 * `spotlightShortcut`, ⌥Space by default) and hidden on Esc or when it
 * loses focus; a picked issue shows in the main window. Made ahead, hidden,
 * so it appears at once.
 */
export function registerSpotlight(context: AppContext) {
  const { commands, stores, windows, outbound } = context;

  let made: BrowserWindow | null = null;
  const spotlight = () => {
    const win = windows.prepare('spotlight');
    if (win !== made) {
      made = win;
      // A click into another app, or the Dock, puts it away.
      win.on('blur', () => win.hide());
      // On every space, over full-screen apps too; once, and without
      // macOS's process switch, which would hide the main window and the
      // Dock icon each time.
      win.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      });
      win.setAlwaysOnTop(true, 'pop-up-menu');
    }
    return win;
  };

  const show = () => {
    const win = spotlight();
    // On the screen the pointer is on, centred, near the top.
    const { x, y, width, height } = screen.getDisplayNearestPoint(
      screen.getCursorScreenPoint(),
    ).workArea;
    const [w] = win.getSize();
    win.setPosition(
      Math.round(x + (width - w) / 2),
      Math.round(y + height * FROM_TOP),
    );
    win.show();
    win.focus();
    void commands.run('spotlight.shown', undefined, win);
  };
  const hide = () => windows.get('spotlight')?.hide();

  commands.handle('spotlight.toggle', () => {
    const win = windows.get('spotlight');
    if (win?.isVisible() && win.isFocused()) hide();
    else show();
  });
  commands.handle('spotlight.hide', () => hide());
  // As tall as the palette, from the top: the glass behind fits it.
  commands.handle('spotlight.resize', ({ height }) => {
    const win = windows.get('spotlight');
    if (!win) return;
    const [width] = win.getContentSize();
    const fit = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(height)));
    win.setContentSize(width, fit);
  });
  commands.handle('spotlight.openIssue', async ({ key }) => {
    hide();
    const existed = !!windows.get('main');
    const main = windows.open('main');
    if (process.platform === 'darwin') app.focus({ steal: true });
    if (!existed) await ready(main);
    void commands.run('issue.open', { key }, main);
  });

  // The shortcut, kept in step with the preference; one another app holds
  // can't be had, and a toast says so.
  let held: string | null = null;
  const apply = () => {
    const wanted = stores.get('app.preferences').spotlightShortcut;
    const next = wanted === 'off' ? null : wanted;
    if (next === held) return;
    if (held) outbound.unregisterShortcut(held);
    held = null;
    if (!next) return;
    if (
      outbound.registerShortcut(
        next,
        () => void commands.run('spotlight.toggle', undefined),
      )
    ) {
      held = next;
      // Ready before it's first asked for, once launch is done.
      setTimeout(() => {
        if (held) spotlight();
      }, PREPARE_AFTER_MS);
    } else {
      void commands.run('app.toast', {
        message: `${next.replace('CommandOrControl', 'Cmd').replace('Alt', 'Option')} is taken by another app. Pick another in Settings › General › Search from anywhere.`,
      });
    }
  };
  apply();
  stores.subscribe((id) => {
    if (id === 'app.preferences') apply();
  });
  app.on('will-quit', () => outbound.unregisterShortcuts());
  // Where closing the last window quits (not macOS), the hidden spotlight
  // mustn't keep the app running: it goes with the last real window.
  app.on('browser-window-created', (_event, win) => {
    win.on('closed', () => {
      if (process.platform === 'darwin') return;
      if (windows.get('main') || windows.get('setup')) return;
      windows.get('spotlight')?.destroy();
    });
  });
}
