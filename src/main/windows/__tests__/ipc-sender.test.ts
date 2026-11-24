// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('MAIN_WINDOW_VITE_DEV_SERVER_URL', '');
const window = { id: 1 };
vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => window },
  net: {},
  protocol: {},
}));

const { appSender, ipcSender } = await import('../ipc-sender');
const { hardenContents } = await import('../app-url');
const { leaveBehind } = await import('../left-behind');

const page = () => ({ once: () => undefined, isDestroyed: () => false });
const event = (url: string, sender = page()) =>
  ({ senderFrame: { url }, sender }) as never;

describe('who sent an IPC message', () => {
  it('hears only the app’s own pages', () => {
    expect(ipcSender(event('app://relay/index.html'))).toEqual({
      window,
      leftBehind: false,
    });
    expect(ipcSender(event('https://example.com/'))).toBeNull();
    expect(() => appSender(event('https://example.com/'))).toThrow(
      'IPC from an unknown sender was rejected.',
    );
  });

  it('tells a page an account switch left behind apart', () => {
    const sender = page();
    leaveBehind(sender);
    expect(appSender(event('app://relay/index.html', sender))).toMatchObject({
      leftBehind: true,
    });
  });
});

describe('a window’s frames', () => {
  it('keep to the app’s pages', () => {
    const handlers = new Map<string, (...args: never[]) => void>();
    const contents = {
      setWindowOpenHandler: () => undefined,
      on: (name: string, handler: (...args: never[]) => void) =>
        handlers.set(name, handler),
    };
    hardenContents(contents as never, () => undefined);
    const navigate = (url: string, isMainFrame: boolean) => {
      const preventDefault = vi.fn();
      handlers.get('will-frame-navigate')?.({
        url,
        isMainFrame,
        preventDefault,
      } as never);
      return preventDefault.mock.calls.length > 0;
    };
    expect(navigate('https://example.com/', false)).toBe(true);
    expect(navigate('app://relay/index.html', false)).toBe(false);
    // The main frame is will-navigate's, which opens the link outside.
    expect(navigate('https://example.com/', true)).toBe(false);
  });
});
