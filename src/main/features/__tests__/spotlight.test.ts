// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { shortcutTakenMessage } from '../../../shared/spotlight';
import { platformOf } from '../../../shared/window-frame';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import type { Outbound } from '../../outbound/outbound';
import { registerSpotlight } from '../spotlight';

// What the spotlight reads of Electron: the screen it shows on, and app
// events; the command bus and stores reach for windows.
vi.mock('electron', () => ({
  app: { on: () => undefined, focus: () => undefined },
  screen: {
    getCursorScreenPoint: () => ({ x: 10, y: 10 }),
    getDisplayNearestPoint: () => ({
      workArea: { x: 0, y: 25, width: 1440, height: 875 },
    }),
  },
  BrowserWindow: { getFocusedWindow: () => null },
  webContents: { getAllWebContents: () => [] },
}));

/** A window as far as the spotlight drives it. */
function fakeWindow() {
  const state = { visible: false, focused: false, position: [0, 0], size: [0] };
  /** The window commands it was sent. */
  const shown: string[] = [];
  return {
    state,
    shown,
    webContents: {
      send: (_channel: string, id: string) => void shown.push(id),
    },
    on: () => undefined,
    setVisibleOnAllWorkspaces: () => undefined,
    setAlwaysOnTop: () => undefined,
    getSize: () => [640, 400],
    getContentSize: () => [640, 400],
    setContentSize: (_width: number, height: number) => {
      state.size = [height];
    },
    setPosition: (x: number, y: number) => {
      state.position = [x, y];
    },
    show: () => {
      state.visible = true;
    },
    focus: () => {
      state.focused = true;
    },
    hide: () => {
      state.visible = false;
      state.focused = false;
    },
    isVisible: () => state.visible,
    isFocused: () => state.focused,
  };
}

function setUp({ taken = false } = {}) {
  const commands = new CommandBus();
  const stores = new StoreHub();
  stores.define('app.preferences', DEFAULT_PREFERENCES);
  const toasts: string[] = [];
  commands.handle(
    'app.toast',
    async ({ message }) => void toasts.push(message),
  );
  const held = new Set<string>();
  const outbound = {
    registerShortcut: (accelerator: string) => {
      if (taken) return false;
      held.add(accelerator);
      return true;
    },
    unregisterShortcut: (accelerator: string) => void held.delete(accelerator),
    unregisterShortcuts: () => held.clear(),
  } as unknown as Outbound;
  const win = fakeWindow();
  const { shown } = win;
  let made = false;
  const windows = {
    prepare: () => {
      made = true;
      return win;
    },
    get: (name: string) => (name === 'spotlight' && made ? win : null),
  };
  registerSpotlight({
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
  return { commands, held, toasts, win, shown, setShortcut };
}

describe('the spotlight', () => {
  it('holds its shortcut, and follows the preference', () => {
    const { held, setShortcut } = setUp();
    expect([...held]).toEqual([DEFAULT_PREFERENCES.spotlightShortcut]);

    setShortcut('Control+Space');
    expect([...held]).toEqual(['Control+Space']);

    setShortcut('off');
    expect([...held]).toEqual([]);
  });

  it('says so when another app holds the shortcut', () => {
    const { held, toasts } = setUp({ taken: true });
    expect(held.size).toBe(0);
    expect(toasts).toEqual([
      shortcutTakenMessage('Alt+Space', platformOf(process.platform)),
    ]);
  });

  it('shows centred near the top, and the same toggle puts it away', async () => {
    const { commands, win, shown } = setUp();
    await commands.run('spotlight.toggle', undefined, null);
    expect(win.state).toMatchObject({ visible: true, position: [400, 218] });
    expect(shown).toEqual(['spotlight.shown']);

    await commands.run('spotlight.toggle', undefined, null);
    expect(win.state.visible).toBe(false);
  });

  it('takes the palette’s height, within bounds', async () => {
    const { commands, win } = setUp();
    await commands.run('spotlight.toggle', undefined, null);
    await commands.run('spotlight.resize', { height: 9000 }, null);
    expect(win.state.size).toEqual([640]);
    await commands.run('spotlight.resize', { height: 120.4 }, null);
    expect(win.state.size).toEqual([121]);
  });
});
