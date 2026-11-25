// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { shortcutTakenMessage } from '../../../shared/global-shortcut';
import { platformOf } from '../../../shared/window-frame';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import type { Outbound } from '../../outbound/outbound';
import { registerSearchFromAnywhere } from '../search-from-anywhere';

// What it reads of Electron: app events, and focus; the command bus reaches
// for windows.
vi.mock('electron', () => ({
  app: { on: () => undefined, focus: () => undefined },
  BrowserWindow: { getFocusedWindow: () => null },
  webContents: { getAllWebContents: () => [] },
}));
vi.mock('../../windows/open-main', () => ({ ready: async () => undefined }));

/** The main window as far as the shortcut drives it. */
function fakeWindow() {
  const state = { visible: false, focused: false };
  /** The window commands it was sent. */
  const sent: string[] = [];
  return {
    state,
    sent,
    isDestroyed: () => false,
    webContents: {
      send: (_channel: string, id: string) => void sent.push(id),
    },
    show: () => {
      state.visible = true;
    },
    focus: () => {
      state.focused = true;
    },
  };
}

function setUp({ taken = false, mainOpen = true } = {}) {
  const commands = new CommandBus();
  const stores = new StoreHub();
  stores.define('app.preferences', DEFAULT_PREFERENCES);
  const toasts: string[] = [];
  commands.handle(
    'app.toast',
    async ({ message }) => void toasts.push(message),
  );
  const held = new Map<string, () => void>();
  const outbound = {
    registerShortcut: (accelerator: string, run: () => void) => {
      if (taken) return false;
      held.set(accelerator, run);
      return true;
    },
    unregisterShortcut: (accelerator: string) => void held.delete(accelerator),
    unregisterShortcuts: () => held.clear(),
  } as unknown as Outbound;
  const win = fakeWindow();
  let opened = mainOpen;
  const windows = {
    get: (kind: string) => (kind === 'main' && opened ? win : null),
    open: () => {
      opened = true;
      return win;
    },
  };
  registerSearchFromAnywhere({
    commands,
    stores,
    outbound,
    windows,
  } as unknown as AppContext);
  const setShortcut = (spotlightShortcut: string) =>
    stores.set('app.preferences', {
      ...stores.get('app.preferences'),
      spotlightShortcut,
    } as typeof DEFAULT_PREFERENCES);
  return { commands, held, toasts, win, setShortcut };
}

describe('search from anywhere', () => {
  it('holds its shortcut, and follows the preference', () => {
    const { held, setShortcut } = setUp();
    expect([...held.keys()]).toEqual([DEFAULT_PREFERENCES.spotlightShortcut]);

    setShortcut('Control+Space');
    expect([...held.keys()]).toEqual(['Control+Space']);

    setShortcut('off');
    expect([...held.keys()]).toEqual([]);
  });

  it('says so when another app holds the shortcut', () => {
    const { held, toasts } = setUp({ taken: true });
    expect(held.size).toBe(0);
    expect(toasts).toEqual([
      shortcutTakenMessage('Alt+Space', platformOf(process.platform)),
    ]);
  });

  it('brings the main window to the front with ⌘K open, one finder', async () => {
    const { held, win } = setUp({ mainOpen: false });
    held.get(DEFAULT_PREFERENCES.spotlightShortcut)?.();
    await vi.waitFor(() => expect(win.sent).toEqual(['view.focusSearch']));
    expect(win.state).toEqual({ visible: true, focused: true });
  });
});
