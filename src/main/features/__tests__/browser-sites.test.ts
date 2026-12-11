// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { createScope } from '../../account/scope';
import { CommandBus } from '../../core/commands';
import { StoreHub } from '../../core/stores';
import { registerBrowser } from '../browser';
import { fakeErrors } from '../../../test/errors';

// What the browser feature reads of Electron as it registers: the app's
// quit, and the captures' scheme.
vi.mock('electron', () => ({
  app: { on: () => undefined, removeListener: () => undefined },
  protocol: { handle: () => undefined, unhandle: () => undefined },
  webContents: { getAllWebContents: () => [] },
}));

// The sites AI assistants may act on without asking (`browserSites`,
// docs/plans/browser-bridge.md): forgetting one finds it however it's
// written, as allowing it stored it.

const made: (() => void)[] = [];
afterEach(() => {
  for (const undo of made.splice(0)) undo();
});

function setUp() {
  // Short: the bridge's socket lives in it, and a socket's path is short.
  const userData = mkdtempSync(path.join(tmpdir(), 'rb-'));
  const scope = createScope();
  made.push(() => {
    scope.close();
    rmSync(userData, { recursive: true, force: true });
  });
  const stores = new StoreHub();
  stores.define('app.preferences', DEFAULT_PREFERENCES);
  const commands = new CommandBus();
  // As Settings stores a preference.
  commands.handle('settings.set', ({ key, value }) =>
    stores.set('app.preferences', {
      ...stores.get('app.preferences'),
      [key]: value,
    }),
  );
  registerBrowser(
    {
      commands,
      stores,
      scope,
      errors: fakeErrors(),
      outbound: { trash: async () => undefined },
      captures: { store: { removed: () => [] } },
    } as never,
    { userData, host: { command: 'relay', args: [] } },
  );
  const sites = () => stores.get('app.preferences').browserSites;
  return { commands, sites };
}

describe('forgetting a site the assistants may act on', () => {
  it('forgets the site allowed, however its name is written', async () => {
    const { commands, sites } = setUp();
    await commands.run('browser.allowSite', { host: 'example.com' }, null);
    await commands.run('browser.allowSite', { host: 'jira.dev' }, null);
    expect(sites()).toEqual(['example.com', 'jira.dev']);

    await commands.run('browser.forgetSite', { host: 'WWW.Example.com' }, null);

    expect(sites()).toEqual(['jira.dev']);
  });
});
