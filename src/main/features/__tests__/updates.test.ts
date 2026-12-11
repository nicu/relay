// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { CommandBus } from '../../core/commands';
import { StoreHub } from '../../core/stores';
import { registerUpdates } from '../updates';
import { fakeErrors } from '../../../test/errors';
import { settle } from '../../../test/settle';

/** What the module reads of Electron: the build, and GitHub's answer. */
const electron = vi.hoisted(() => ({
  isPackaged: false,
  answer: (): Response => new Response(null, { status: 404 }),
}));
vi.mock('electron', () => ({
  app: {
    getVersion: () => '1.0.0',
    get isPackaged() {
      return electron.isPackaged;
    },
  },
  autoUpdater: { on: () => undefined },
  net: { fetch: async () => electron.answer() },
  webContents: { getAllWebContents: () => [] },
}));

// The update check (docs/updates.md) against GitHub's latest release: an
// answer it can't read ends the check in an error, never stuck at
// "checking", and the automatic check never rejects unheard.

afterEach(() => {
  vi.useRealTimers();
  electron.isPackaged = false;
});

/** GitHub answers 200 with this body. */
const answers = (body: string) => () =>
  new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

function setUp(
  settings: { get: (key: string) => unknown } = { get: () => null },
) {
  const stores = new StoreHub();
  stores.define('app.preferences', {
    ...DEFAULT_PREFERENCES,
    autoUpdate: true,
  });
  const commands = new CommandBus();
  const toasts: string[] = [];
  commands.handle('app.toast', ({ message }) => void toasts.push(message));
  const errors = fakeErrors();
  registerUpdates({
    commands,
    stores,
    appSettings: { ...settings, set: () => undefined },
    outbound: {},
    errors,
  } as never);
  return { stores, commands, errors, toasts };
}

describe('checking for updates', () => {
  it('ends in an error when GitHub answers 200 with something that isn’t JSON', async () => {
    electron.answer = answers('<html>Unicorn!</html>');
    const { stores, commands, errors } = setUp();

    await commands.run('updates.check', undefined, null);

    expect(stores.get('app.update')).toMatchObject({
      state: 'error',
      error: 'GitHub’s answer couldn’t be read.',
    });
    expect(errors.recorded).toEqual([
      expect.objectContaining({ command: 'updates.check' }),
    ]);
  });

  it('ends in an error when the latest release names no version', async () => {
    electron.answer = answers(
      JSON.stringify({ html_url: 'https://github.com' }),
    );
    const { stores, commands, errors } = setUp();

    await commands.run('updates.check', undefined, null);

    expect(stores.get('app.update')).toMatchObject({
      state: 'error',
      error: 'GitHub’s answer couldn’t be read.',
    });
    expect(errors.recorded[0]?.message).toContain('names no version');
  });

  it('ends the automatic check on an unreadable answer in an error, not at checking', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    electron.isPackaged = true;
    electron.answer = answers(JSON.stringify({ assets: [] }));
    const { stores, errors } = setUp();

    await vi.advanceTimersByTimeAsync(30_000);
    await settle();

    expect(stores.get('app.update').state).toBe('error');
    expect(errors.recorded).toHaveLength(1);
  });

  it('turns a check that throws on its own into an error, never an unhandled rejection', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    electron.isPackaged = true;
    electron.answer = answers(
      JSON.stringify({ tag_name: 'v9.0.0', html_url: '', assets: [] }),
    );
    // A newer version found by the timer reads what was announced last.
    const { stores, errors } = setUp({
      get: () => {
        throw new Error('settings unreadable');
      },
    });
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      await vi.advanceTimersByTimeAsync(30_000);
      await settle();
    } finally {
      process.off('unhandledRejection', unhandled);
    }

    expect(unhandled).not.toHaveBeenCalled();
    expect(stores.get('app.update')).toMatchObject({
      state: 'error',
      error: 'The update check failed.',
    });
    expect(errors.recorded).toEqual([
      expect.objectContaining({
        command: 'updates.check',
        message: 'settings unreadable',
      }),
    ]);
  });
});
