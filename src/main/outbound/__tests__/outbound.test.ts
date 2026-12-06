// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { checkLink, type SafeLink } from '../links';
import { createOutbound, type OutboundSystem } from '../outbound';

vi.mock('electron', () => {
  throw new Error('Outbound needs no Electron.');
});

const fakeSystem = (): OutboundSystem => ({
  openExternal: vi.fn(async () => undefined),
  openPath: vi.fn(async () => ''),
  showItemInFolder: vi.fn(),
  appFor: vi.fn(() => ''),
  openAtLogin: vi.fn(() => true),
  setOpenAtLogin: vi.fn(),
  registerShortcut: vi.fn(() => false),
  unregisterShortcut: vi.fn(),
  unregisterShortcuts: vi.fn(),
  notify: vi.fn(),
  attention: vi.fn(),
  setBadge: vi.fn(),
  relaunch: vi.fn(),
  installUpdate: vi.fn(),
  download: vi.fn(async () => ({
    status: 200,
    body: (async function* () {})(),
  })),
  writeFiles: vi.fn(async () => undefined),
  setRegistryValues: vi.fn(async () => undefined),
  trash: vi.fn(async () => undefined),
});

const request = () => ({
  from: 0,
  allowRedirect: () => true,
  signal: new AbortController().signal,
});

const link = (url: string) =>
  checkLink(url, { schemes: ['claude:'] }) as SafeLink;

describe('what main hands the system', () => {
  it('goes to the system as asked, with nothing recorded', async () => {
    const system = fakeSystem();
    const outbound = createOutbound(system, false);
    await outbound.open(link('https://example.com/'));
    expect(system.openExternal).toHaveBeenCalledWith('https://example.com/');
    outbound.appFor(link('claude://code/new?q=x'));
    expect(system.appFor).toHaveBeenCalledWith('claude://code/new?q=x');
    expect(outbound.registerShortcut('Alt+Space', () => undefined)).toBe(false);
    expect(outbound.openAtLogin()).toBe(true);
    await outbound.download(
      'https://github.com/nicu/relay-releases/releases/download/v1.0.0/Relay.zip',
      request(),
    );
    expect(system.download).toHaveBeenCalledWith(
      'https://github.com/nicu/relay-releases/releases/download/v1.0.0/Relay.zip',
      expect.objectContaining({ from: 0 }),
    );
    expect(outbound.records()).toEqual([]);
  });
});

describe('demo mode', () => {
  it('hands the system nothing', async () => {
    const system = fakeSystem();
    const outbound = createOutbound(system, true);
    await outbound.open(link('https://example.com/'));
    await outbound.openPath('/logs');
    outbound.showItemInFolder('/data/relay.db');
    outbound.setOpenAtLogin(true);
    outbound.registerShortcut('Alt+Space', () => undefined);
    outbound.unregisterShortcut('Alt+Space');
    outbound.unregisterShortcuts();
    outbound.attention('until-focused');
    outbound.setBadge(2);
    outbound.relaunch();
    outbound.installUpdate();
    await outbound.writeFiles([
      { path: '/x/notes.md', content: 'x', mode: 0o644 },
    ]);
    outbound.notify({
      key: 'rules:1',
      title: 'ONE-1 moved',
      body: '',
      silent: true,
      onClick: () => undefined,
    });
    await outbound.download(
      'https://github.com/nicu/relay-releases/releases/download/v1.0.0/Relay.zip',
      request(),
    );
    for (const call of Object.values(system))
      expect(call).not.toHaveBeenCalled();
  });

  it('answers as if it happened, and records each', async () => {
    const outbound = createOutbound(fakeSystem(), true);
    await outbound.open(link('https://example.com/'));
    // An AI app is always there, so its link opens rather than copies.
    expect(outbound.appFor(link('claude://code/new?q=x'))).not.toBe('');
    expect(await outbound.openPath('/logs')).toBe('');
    outbound.showItemInFolder('/data/relay.db');
    expect(outbound.openAtLogin()).toBe(false);
    outbound.setOpenAtLogin(true);
    expect(outbound.openAtLogin()).toBe(true);
    expect(outbound.registerShortcut('Alt+Space', () => undefined)).toBe(true);
    outbound.notify({
      key: 'rules:1',
      title: 'ONE-1 moved',
      body: '',
      silent: true,
      onClick: () => undefined,
    });
    outbound.attention('once');
    // Only a change is recorded: Inbox sets it on every rebuild.
    outbound.setBadge(3);
    outbound.setBadge(3);
    outbound.setBadge(0);
    outbound.relaunch();
    outbound.installUpdate();
    await outbound.writeFiles([
      { path: '/x/notes.md', content: 'x', mode: 0o644 },
    ]);
    // Nothing fetched: the caller is told it was recorded.
    expect(
      await outbound.download(
        'https://github.com/nicu/relay-releases/releases/download/v1.0.0/Relay.zip',
        request(),
      ),
    ).toBeNull();
    expect(outbound.records()).toEqual([
      { kind: 'open', target: 'https://example.com/' },
      { kind: 'openPath', target: '/logs' },
      { kind: 'showItem', target: '/data/relay.db' },
      { kind: 'openAtLogin', target: 'on' },
      { kind: 'shortcut', target: 'Alt+Space' },
      { kind: 'notification', target: 'ONE-1 moved' },
      { kind: 'attention', target: 'once' },
      { kind: 'badge', target: '3' },
      { kind: 'badge', target: '0' },
      { kind: 'relaunch', target: '' },
      { kind: 'install', target: '' },
      { kind: 'writeFile', target: '/x/notes.md' },
      {
        kind: 'download',
        target:
          'https://github.com/nicu/relay-releases/releases/download/v1.0.0/Relay.zip',
      },
    ]);
  });

  it('still writes files inside the app’s own folder, and records them', async () => {
    const system = fakeSystem();
    const outbound = createOutbound(system, true, () => '/data');
    const own = { path: '/data/exports/csv/m.csv', content: 'a', mode: 0o644 };
    const away = { path: '/x/notes.md', content: 'x', mode: 0o644 };
    await outbound.writeFiles([own, away]);
    expect(system.writeFiles).toHaveBeenCalledWith([own]);
    expect(outbound.records()).toEqual([
      { kind: 'writeFile', target: own.path },
      { kind: 'writeFile', target: away.path },
    ]);
  });
});
