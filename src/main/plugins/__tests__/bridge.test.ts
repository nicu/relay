// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type {
  PluginAccess,
  PluginManifest,
} from '../../../shared/plugins/manifest';
import { cleanFileName, createPluginBridge } from '../bridge';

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
  commands: [{ name: 'export', title: 'Export' }],
  contributions: [],
  settings: [
    { key: 'label', label: 'Label', type: 'text', default: 'follow-up' },
    { key: 'token', label: 'Token', type: 'secret' },
  ],
  views: [],
  ...over,
});

function bridgeWith(
  access: PluginAccess,
  over: Partial<PluginManifest> = {},
  opened = '',
  allowed = true,
) {
  const deps = {
    allowWrite: vi.fn(async () => allowed),
    setting: vi.fn((key: string) => (key === 'label' ? 'follow-up' : null)),
    query: vi.fn(async () => [{ id: 'w1' }]),
    mutate: vi.fn(),
    toast: vi.fn(),
    progress: vi.fn(),
    openFile: vi.fn(async () => opened),
    saveFile: vi.fn(async () => '/Users/me/worklogs.csv'),
  };
  const bridge = createPluginBridge({
    manifest: manifest(over),
    access: () => access,
    ...deps,
  });
  return { bridge, ...deps };
}

describe('the plugin bridge', () => {
  it('lets a read plugin read', async () => {
    const { bridge, query } = bridgeWith('read');
    await expect(
      bridge('query', ['worklogs', { week: '2026-11-02' }]),
    ).resolves.toEqual([{ id: 'w1' }]);
    expect(query).toHaveBeenCalledWith('worklogs', { week: '2026-11-02' });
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

  it('asks before a write, and refuses one the user didn’t allow', async () => {
    const { bridge, mutate, allowWrite } = bridgeWith(
      'read-write',
      { access: 'read-write' },
      '',
      false,
    );
    await expect(
      bridge('mutate', ['issueAssign', { key: 'ONE-1', accountId: 'x' }]),
    ).rejects.toThrow(/didn’t allow Export CSV/);
    expect(allowWrite).toHaveBeenCalledWith('issueAssign', {
      key: 'ONE-1',
      accountId: 'x',
    });
    expect(mutate).not.toHaveBeenCalled();
  });

  it('reads only its own settings', async () => {
    const { bridge, setting } = bridgeWith('read');
    await expect(bridge('settings.get', ['label'])).resolves.toBe('follow-up');
    await expect(bridge('settings.get', ['token'])).resolves.toBeNull();
    await expect(bridge('settings.get', ['other'])).rejects.toThrow(
      /has no setting other/,
    );
    expect(setting).not.toHaveBeenCalledWith('other');
    await expect(
      bridgeWith('off').bridge('settings.get', ['label']),
    ).rejects.toThrow(/off/);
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

describe('cleanFileName', () => {
  it('keeps a name and drops folders and odd characters', () => {
    expect(cleanFileName('worklogs-2026-11.csv')).toBe('worklogs-2026-11.csv');
    expect(cleanFileName('a/b\\c.csv')).toBe('c.csv');
    expect(cleanFileName('..hidden')).toBe('hidden');
    expect(cleanFileName('a:b*c?.csv')).toBe('a-b-c-.csv');
    expect(cleanFileName('')).toBe('export.txt');
  });
});

describe('toasts and progress', () => {
  it('passes text, and an action naming one of its own commands', async () => {
    const { bridge, toast } = bridgeWith('read');
    await bridge('toast', ['Done']);
    expect(toast).toHaveBeenLastCalledWith({ message: 'Done' });
    await bridge('toast', [
      {
        message: 'Exported',
        action: { title: 'Again', command: 'export', params: { month: 11 } },
      },
    ]);
    expect(toast).toHaveBeenLastCalledWith({
      message: 'Exported',
      action: { title: 'Again', command: 'export', params: { month: 11 } },
    });
  });

  it('refuses an action that runs anything but its own commands', async () => {
    const { bridge, toast } = bridgeWith('read');
    await expect(
      bridge('toast', [
        { message: 'x', action: { title: 'Go', command: 'app.quit' } },
      ]),
    ).rejects.toThrow(/no command app.quit/);
    expect(toast).not.toHaveBeenCalled();
  });

  it('keeps progress to whole counts, done at most total', async () => {
    const { bridge, progress } = bridgeWith('read');
    await bridge('progress', [{ message: 'Labelling', done: 7.5, total: 5 }]);
    expect(progress).toHaveBeenLastCalledWith({
      message: 'Labelling',
      done: 5,
      total: 5,
    });
    await bridge('progress', ['Working']);
    expect(progress).toHaveBeenLastCalledWith({ message: 'Working' });
  });

  it('shows nothing while off', async () => {
    const { bridge, progress } = bridgeWith('off');
    await expect(bridge('progress', ['x'])).rejects.toThrow(/off/);
    expect(progress).not.toHaveBeenCalled();
  });
});
