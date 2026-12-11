// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { AccessLevel } from '../../../shared/access';
import type { PluginManifest } from '../../../shared/plugins/manifest';
import { cleanFileName, createPluginBridge, opensInItsApp } from '../bridge';

vi.mock('electron', () => {
  throw new Error('The bridge needs no Electron.');
});

const manifest = (over: Partial<PluginManifest> = {}): PluginManifest => ({
  id: 'worklogs-csv',
  name: 'Export CSV',
  version: '1.0.0',
  description: 'Exports.',
  access: 'read',
  files: ['open', 'save'],
  commands: [{ name: 'export', title: 'Export', effect: 'read' }],
  contributions: [],
  settings: [],
  ...over,
});

function bridgeWith(
  access: AccessLevel,
  over: Partial<PluginManifest> = {},
  opened = '',
  askFirst = false,
) {
  const deps = {
    query: vi.fn(async () => [{ id: 'w1' }]),
    mutate: vi.fn(),
    toast: vi.fn(),
    openFile: vi.fn(async () => opened),
    saveFile: vi.fn(async () => '/Users/me/worklogs.csv'),
    run: vi.fn(async () => ({ moved: true })),
    allowJiraSearch: vi.fn(() => false),
    askBeforeChanges: vi.fn(() => askFirst),
    ask: vi.fn(() => 'req-1'),
    settings: vi.fn(async () => ({ 'issuer.name': 'Ana SRL', rate: 52 })),
    data: { get: vi.fn((): unknown => undefined), set: vi.fn() },
  };
  const bridge = createPluginBridge({
    manifest: manifest(over),
    access: () => access,
    ...deps,
  });
  return { bridge, ...deps };
}

describe('the plugin bridge', () => {
  it('runs a read command at Read, a Jira change only at Read & write', async () => {
    const reader = bridgeWith('read');
    await reader.bridge('run', ['people.search', { query: 'ana' }]);
    expect(reader.run).toHaveBeenCalledWith('people.search', { query: 'ana' });
    await expect(
      reader.bridge('run', ['issues.move', { key: 'ONE-1', to: 'done' }]),
    ).rejects.toThrow(/may only read/);

    const writer = bridgeWith('read-write', { access: 'read-write' });
    await expect(
      writer.bridge('run', ['issues.move', { key: 'ONE-1', to: 'done' }]),
    ).resolves.toEqual({ moved: true });
  });

  it('never runs settings, access, approvals or other plugins', async () => {
    const { bridge, run } = bridgeWith('read-write', { access: 'read-write' });
    for (const id of ['settings.set', 'plugins.setAccess', 'plugins.run'])
      await expect(bridge('run', [id, {}])).rejects.toThrow(/may not run/);
    await expect(bridge('run', ['nope.nothing', {}])).rejects.toThrow(
      /Unknown command/,
    );
    expect(run).not.toHaveBeenCalled();
  });

  it('searches Jira only with Allow Jira searches on', async () => {
    const { bridge, run, allowJiraSearch } = bridgeWith('read');
    await expect(
      bridge('run', ['issues.jqlSearch', { jql: 'project = ONE' }]),
    ).rejects.toThrow(/may not run/);
    allowJiraSearch.mockReturnValue(true);
    await bridge('run', ['issues.jqlSearch', { jql: 'project = ONE' }]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('lets a read plugin read', async () => {
    const { bridge, query } = bridgeWith('read');
    await expect(
      bridge('query', ['worklogs', { week: '2026-11-02' }]),
    ).resolves.toEqual([{ id: 'w1' }]);
    expect(query).toHaveBeenCalledWith('worklogs', { week: '2026-11-02' });
  });

  it('lets a read plugin read its settings and keep what’s its own', async () => {
    const { bridge, settings, data } = bridgeWith('read');
    await expect(bridge('settings', [])).resolves.toEqual({
      'issuer.name': 'Ana SRL',
      rate: 52,
    });
    expect(settings).toHaveBeenCalled();
    await expect(bridge('data.get', ['counter'])).resolves.toBeNull();
    await bridge('data.set', ['counter', { last: 3 }]);
    expect(data.set).toHaveBeenCalledWith('counter', { last: 3 });
    // Left out, a value deletes it.
    await bridge('data.set', ['counter']);
    expect(data.set).toHaveBeenLastCalledWith('counter', null);
    await expect(bridge('data.get', [''])).rejects.toThrow(/key of relay.data/);
    await expect(bridge('data.set', [{ key: 1 }, 1])).rejects.toThrow(
      /key of relay.data/,
    );
  });

  it('refuses its settings and what it keeps while it’s off', async () => {
    const { bridge, settings, data } = bridgeWith('off');
    await expect(bridge('settings', [])).rejects.toThrow(/off/);
    await expect(bridge('data.get', ['counter'])).rejects.toThrow(/off/);
    await expect(bridge('data.set', ['counter', 1])).rejects.toThrow(/off/);
    expect(settings).not.toHaveBeenCalled();
    expect(data.set).not.toHaveBeenCalled();
  });

  it('refuses everything while the plugin is off', async () => {
    const { bridge, query } = bridgeWith('off');
    await expect(
      bridge('query', ['worklogs', { week: '2026-11-02' }]),
    ).rejects.toThrow(/off in Settings/);
    await expect(bridge('toast', ['hi'])).rejects.toThrow(/off/);
    expect(query).not.toHaveBeenCalled();
  });

  it('refuses a write to a plugin that may only read', async () => {
    const { bridge, mutate } = bridgeWith('read', { access: 'read-write' });
    await expect(
      bridge('mutate', ['issueAssign', { key: 'ONE-1', accountId: 'x' }]),
    ).rejects.toThrow(/may only read/);
    expect(mutate).not.toHaveBeenCalled();
  });

  it('lets a read-write plugin write', async () => {
    const { bridge, mutate } = bridgeWith('read-write', {
      access: 'read-write',
    });
    await bridge('mutate', ['issueAssign', { key: 'ONE-1', accountId: 'x' }]);
    expect(mutate).toHaveBeenCalledWith('issueAssign', {
      key: 'ONE-1',
      accountId: 'x',
    });
  });

  it('with Ask before changes on, a Jira write waits in the review', async () => {
    const { bridge, mutate, run, ask } = bridgeWith(
      'read-write',
      { access: 'read-write' },
      '',
      true,
    );
    await expect(
      bridge('mutate', ['issueAssign', { key: 'ONE-1', accountId: 'x' }]),
    ).resolves.toMatchObject({ status: 'pending', requestId: 'req-1' });
    await expect(
      bridge('run', ['issues.move', { key: 'ONE-1', to: 'done' }]),
    ).resolves.toMatchObject({ status: 'pending' });
    expect(mutate).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(ask).toHaveBeenNthCalledWith(
      1,
      {
        mutation: 'issueAssign',
        params: { key: 'ONE-1', accountId: 'x' },
      },
      'issueAssign (ONE-1)',
    );
    expect(ask).toHaveBeenNthCalledWith(
      2,
      { command: 'issues.move', params: { key: 'ONE-1', to: 'done' } },
      'move issue (ONE-1)',
    );
  });

  it('a run a window started asks at once, and goes on once decided', async () => {
    const approved = bridgeWith(
      'read-write',
      { access: 'read-write' },
      '',
      true,
    );
    const decided = vi.fn(async () => ({
      approved: true as const,
      result: { state: 'moved' },
    }));
    const bridge = createPluginBridge({
      manifest: manifest({ access: 'read-write' }),
      access: () => 'read-write',
      ...approved,
      decided,
    });
    // Approved: the command's own answer, run by the review (not here).
    await expect(
      bridge('run', ['issues.move', { key: 'ONE-1', to: 'done' }]),
    ).resolves.toEqual({ state: 'moved' });
    expect(decided).toHaveBeenCalledWith('req-1');
    expect(approved.run).not.toHaveBeenCalled();

    // Turned down: said so, nothing run.
    decided.mockResolvedValueOnce({ approved: false } as never);
    await expect(
      bridge('run', ['issues.move', { key: 'ONE-1', to: 'done' }]),
    ).resolves.toMatchObject({ status: 'denied', requestId: 'req-1' });

    // Approved but it failed: the plugin hears why.
    decided.mockResolvedValueOnce({
      approved: true,
      error: 'Jira refused.',
    } as never);
    await expect(
      bridge('run', ['issues.move', { key: 'ONE-1', to: 'done' }]),
    ).rejects.toThrow('Jira refused.');
  });

  it('a run a window started asks once, as what the user started', async () => {
    const deps = bridgeWith('read-write', { access: 'read-write' }, '', true);
    const run = { what: 'move to Construction (ONE-1)', approved: false };
    const decided = vi.fn(async () => ({
      approved: true as const,
      result: { state: 'moved' },
    }));
    const bridge = createPluginBridge({
      manifest: manifest({ access: 'read-write' }),
      access: () => 'read-write',
      ...deps,
      decided,
      windowRun: () => run,
    });
    await bridge('run', ['issues.moveNow', { key: 'ONE-1', statusId: '3' }]);
    expect(deps.ask).toHaveBeenCalledWith(
      expect.anything(),
      'move to Construction (ONE-1)',
    );
    // Approved: the rest of the run asks no more.
    await expect(
      bridge('run', ['issues.moveNow', { key: 'ONE-1', statusId: '4' }]),
    ).resolves.toEqual({ moved: true });
    expect(deps.ask).toHaveBeenCalledOnce();
    expect(deps.run).toHaveBeenCalledWith('issues.moveNow', {
      key: 'ONE-1',
      statusId: '4',
    });
  });

  it('with Ask before changes on, a local write and a read still run at once', async () => {
    const { bridge, mutate, run, ask } = bridgeWith(
      'read-write',
      { access: 'read-write' },
      '',
      true,
    );
    await bridge('mutate', ['timerStart', { key: 'ONE-1' }]);
    await bridge('run', ['people.search', { query: 'ana' }]);
    expect(mutate).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledOnce();
    expect(ask).not.toHaveBeenCalled();
  });

  it('refuses a query no plugin may read, even with read-write', async () => {
    const { bridge, query } = bridgeWith('read-write', {
      access: 'read-write',
    });
    for (const name of ['mcpRequests', 'changeSets', 'ruleAsks', 'captures'])
      await expect(bridge('query', [name, {}])).rejects.toThrow(
        `may not read ${name}`,
      );
    expect(query).not.toHaveBeenCalled();
  });

  it('refuses a mutation no plugin may run: approvals, files, the app’s records', async () => {
    const { bridge, mutate } = bridgeWith('read-write', {
      access: 'read-write',
    });
    for (const name of [
      'mcpRequestApprove',
      'changeSetApply',
      'issueAttachmentAdd',
      'skillsImport',
      'captureDelete',
    ])
      await expect(bridge('mutate', [name, { id: 'r1' }])).rejects.toThrow(
        `may not run ${name}`,
      );
    expect(mutate).not.toHaveBeenCalled();
  });

  it('refuses unknown queries and mutations, and params that are no object', async () => {
    const { bridge } = bridgeWith('read-write', { access: 'read-write' });
    await expect(bridge('query', ['rawSql', {}])).rejects.toThrow(
      /Unknown query/,
    );
    await expect(bridge('mutate', ['dropAll', {}])).rejects.toThrow(
      /Unknown mutation/,
    );
    await expect(bridge('query', ['worklogs', ['x']])).rejects.toThrow(
      /must be an object/,
    );
  });

  it('opens a file only with the open grant, by a name and never a path', async () => {
    const { bridge, openFile } = bridgeWith('read');
    await expect(
      bridge('files.open', [{ name: '../../.ssh/id_rsa', contents: 'a,b' }]),
    ).resolves.toEqual({ opened: true });
    expect(openFile).toHaveBeenCalledWith({ name: 'id_rsa', contents: 'a,b' });

    const without = bridgeWith('read', { files: [] });
    await expect(
      without.bridge('files.open', [{ name: 'a.csv', contents: '' }]),
    ).rejects.toThrow(/doesn’t ask to/);
  });

  it('prints a page to a PDF named as one, and nothing else as anything', async () => {
    const { bridge, openFile } = bridgeWith('read');
    await bridge('files.open', [
      { name: 'invoice-2026-11.html', contents: '<p>x</p>', as: 'pdf' },
    ]);
    expect(openFile).toHaveBeenCalledWith({
      name: 'invoice-2026-11.pdf',
      contents: '<p>x</p>',
      as: 'pdf',
    });
    await expect(
      bridge('files.open', [{ name: 'a.exe', contents: '', as: 'exe' }]),
    ).rejects.toThrow(/`pdf` or none/);
  });

  it('offers to save a file nothing here opens', async () => {
    const { bridge, saveFile } = bridgeWith('read', {}, 'No app opens .csv');
    await expect(
      bridge('files.open', [{ name: 'a.csv', contents: 'x' }]),
    ).resolves.toEqual({ saved: '/Users/me/worklogs.csv' });
    expect(saveFile).toHaveBeenCalled();

    const openOnly = bridgeWith('read', { files: ['open'] }, 'No app');
    await expect(
      openOnly.bridge('files.open', [{ name: 'a.csv', contents: 'x' }]),
    ).rejects.toThrow('No app');
  });
});

describe('opensInItsApp', () => {
  it('opens only kinds that run nothing outside a browser', () => {
    for (const name of [
      'a.pdf',
      'a.CSV',
      'a.txt',
      'a.md',
      'a.json',
      'a.png',
      'a.html',
    ])
      expect(opensInItsApp(name), name).toBe(true);
    for (const name of [
      'a.bat',
      'a.cmd',
      'a.vbs',
      'a.js',
      'a.hta',
      'a.url',
      'a.command',
      'a.terminal',
      'a.webloc',
      'a.xhtml',
      'a.txt.exe',
      'a.pdf.',
      'pdf',
    ])
      expect(opensInItsApp(name), name).toBe(false);
  });
});

describe('cleanFileName', () => {
  it('keeps a name and drops folders and odd characters', () => {
    expect(cleanFileName('worklogs-2026-11.csv')).toBe('worklogs-2026-11.csv');
    expect(cleanFileName('a/b\\c.csv')).toBe('c.csv');
    expect(cleanFileName('..hidden')).toBe('hidden');
    expect(cleanFileName('a:b*c?.csv')).toBe('a-b-c-.csv');
    expect(cleanFileName('')).toBe('export.txt');
  });
});
