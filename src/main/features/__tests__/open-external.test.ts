// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createScope } from '../../account/scope';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import { createOutbound, type OutboundSystem } from '../../outbound/outbound';
import { registerAppFeature } from '../app';
import { testDatabase } from '../../../test/db';
import { createErrorLog } from '../../errors/log';

const answer = vi.hoisted(() => ({ response: 0 }));
const showMessageBox = vi.hoisted(() =>
  vi.fn(async () => ({ response: answer.response })),
);

vi.mock('electron', () => ({
  app: { on: () => undefined },
  BrowserWindow: { getFocusedWindow: () => null },
  clipboard: { writeText: () => undefined },
  dialog: { showMessageBox },
  webContents: { getAllWebContents: () => [] },
}));

/** `app.openExternal` on a demo app: what it opened, by its records. */
function setUp() {
  const commands = new CommandBus();
  const outbound = createOutbound({} as OutboundSystem, true);
  const stored = new Map<string, unknown>();
  const errors = createErrorLog(testDatabase());
  registerAppFeature({
    commands,
    stores: new StoreHub(),
    windows: {},
    settings: {
      get: (key: string) => stored.get(key),
      set: (key: string, value: unknown) => stored.set(key, value),
    },
    appSettings: {
      get: (key: string) => stored.get(key),
      set: (key: string, value: unknown) => stored.set(key, value),
    },
    outbound,
    errors,
    scope: createScope(),
  } as unknown as AppContext);
  const open = (url: string) => commands.run('app.openExternal', { url }, null);
  const opened = () => outbound.records().map((entry) => entry.target);
  return { open, opened, errors };
}

describe('Open in Browser', () => {
  beforeEach(() => {
    showMessageBox.mockClear();
    answer.response = 0;
  });

  it('opens a web link at once', async () => {
    const { open, opened } = setUp();
    await open('https://northwind.atlassian.net/browse/ONE-1');
    expect(opened()).toEqual(['https://northwind.atlassian.net/browse/ONE-1']);
    expect(showMessageBox).not.toHaveBeenCalled();
  });

  it('drops what isn’t a web or mail link, without asking, into the error log', async () => {
    const { open, opened, errors } = setUp();
    for (const url of [
      'javascript:void(0)',
      'file:///C:/Temp/notes.txt',
      '\\\\server\\share\\notes.txt',
      'ms-settings:display',
      'search-ms:query=x',
      'https://user:pass@example.com/',
    ])
      await open(url);
    expect(opened()).toEqual([]);
    expect(showMessageBox).not.toHaveBeenCalled();
    const logged = errors.repository.list({ source: 'outbound' }).entries;
    expect(logged).toHaveLength(6);
    // Without the user and password it carried.
    expect(JSON.stringify(logged)).not.toContain('pass');
    expect(logged.map((e) => e.details.url)).toContain('https://example.com/');
  });

  it('asks before a look-alike host, and opens only on Open', async () => {
    const { open, opened } = setUp();
    answer.response = 1;
    await open('https://\u0430pple.com/');
    expect(opened()).toEqual([]);
    expect(showMessageBox).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: expect.stringContaining('\u0430pple.com'),
      }),
    );
    answer.response = 0;
    await open('http://intranet.local/');
    expect(opened()).toEqual(['http://intranet.local/']);
  });
});
