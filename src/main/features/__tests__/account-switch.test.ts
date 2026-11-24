// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendingState, waitingToSend } from '../../../shared/account-switch';
import type { OutboxEntry, OutboxStatus } from '../../../shared/data/outbox';
import { openAccounts, ownerKey } from '../../accounts';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import { registerAccounts } from '../accounts';

const net = vi.hoisted(() => ({ online: true }));
vi.mock('electron', () => ({
  net: { isOnline: () => net.online },
  app: { exit: () => undefined, on: () => undefined },
  BrowserWindow: { getFocusedWindow: () => null },
  webContents: { getAllWebContents: () => [] },
}));

const made: string[] = [];
afterEach(() => {
  net.online = true;
  for (const dir of made.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const entry = (id: number, state: OutboxEntry['state']): OutboxEntry => ({
  id,
  issueKey: 'NW-1',
  kind: 'comment.add',
  target: `local:${id}`,
  label: 'Comment on NW-1',
  state,
  createdAt: 0,
});
const status = (...entries: OutboxEntry[]): OutboxStatus => ({
  entries,
  paused: false,
});

const northwind = ownerKey('https://northwind.atlassian.net', 'acc-1');
const acme = ownerKey('https://acme.atlassian.net', 'acc-1');

/** Two accounts, Northwind shown, its outbox holding `outbox`. */
function setUp(outbox: OutboxStatus) {
  const userData = mkdtempSync(path.join(tmpdir(), 'relay-switch-'));
  made.push(userData);
  const accounts = openAccounts(userData);
  for (const [key, url, name] of [
    [northwind, 'https://northwind.atlassian.net', 'Northwind'],
    [acme, 'https://acme.atlassian.net', 'Acme'],
  ]) {
    accounts.prepare(key);
    accounts.describe(key, { signedIn: true, site: { name, url } });
  }
  const commands = new CommandBus();
  const stores = new StoreHub();
  stores.define('outbox', outbox);
  const retried = vi.fn();
  commands.handle('outbox.sendNow', retried);
  const switched: (string | null)[] = [];
  registerAccounts({ commands, stores, accounts } as unknown as AppContext, {
    switchTo: (owner) => void switched.push(owner),
    add: () => undefined,
    removeShown: () => undefined,
  });
  return { commands, stores, switched, retried };
}

describe('what waits to reach Jira at a switch', () => {
  it('counts the queued and the one being sent, not refused or conflicting ones', () => {
    expect(
      waitingToSend(
        status(
          entry(1, 'queued'),
          entry(2, 'pushing'),
          entry(3, 'failed'),
          entry(4, 'conflict'),
        ),
      ),
    ).toBe(2);
  });

  it('leaves out what waits behind a refused change on the same issue', () => {
    const other = { ...entry(3, 'queued'), issueKey: 'NW-2' };
    expect(
      waitingToSend(status(entry(1, 'failed'), entry(2, 'queued'), other)),
    ).toBe(1);
  });

  it('is sent once none is left, and stuck offline or signed out', () => {
    expect(sendingState(status(entry(1, 'failed')), true)).toEqual({
      state: 'sent',
    });
    expect(sendingState(status(entry(1, 'queued')), false).state).toBe('stuck');
    expect(
      sendingState({ ...status(entry(1, 'queued')), paused: true }, true).state,
    ).toBe('stuck');
    expect(sendingState(status(entry(1, 'queued')), true).state).toBe(
      'sending',
    );
  });
});

describe('switching accounts with changes not in Jira yet', () => {
  it('switches at once when nothing waits', async () => {
    const { commands, switched } = setUp(status(entry(1, 'failed')));
    expect(
      await commands.run('accounts.switchTo', { account: acme }, null),
    ).toBeUndefined();
    expect(switched).toEqual([acme]);
  });

  it('Switch to account n: the switcher’s nth signed-in one, never the shown', async () => {
    const { commands, switched } = setUp(status());
    await commands.run('accounts.switchTo', { n: 9 }, null);
    expect(switched).toEqual([]);
    await commands.run('accounts.switchTo', { n: 2 }, null);
    await commands.run('accounts.switchTo', { n: 1 }, null);
    expect(switched.filter((owner) => owner === acme)).toHaveLength(1);
  });

  it('asks first, and switches nothing until answered', async () => {
    const { commands, stores, switched } = setUp(status(entry(1, 'queued')));
    expect(
      await commands.run('accounts.switchTo', { account: acme }, null),
    ).toEqual({ asks: { waiting: 1 } });
    expect(switched).toEqual([]);
    expect(stores.get('accounts.switching')).toMatchObject({
      to: acme,
      toName: 'Acme',
      fromName: 'Northwind',
      waiting: 1,
      sending: false,
    });

    await commands.run('accounts.cancelSwitch', undefined, null);
    expect(stores.get('accounts.switching')).toBeNull();
    expect(switched).toEqual([]);
  });

  it('Switch Now keeps them for next time and switches', async () => {
    const { commands, stores, switched } = setUp(status(entry(1, 'queued')));
    await commands.run('accounts.switchTo', { account: acme }, null);
    await commands.run(
      'accounts.switchTo',
      { account: acme, waiting: 'queue' },
      null,
    );
    expect(switched).toEqual([acme]);
    expect(stores.get('accounts.switching')).toBeNull();
  });

  it('Wait Until Sent sends them, then switches once none is left', async () => {
    const { commands, stores, switched, retried } = setUp(
      status(entry(1, 'queued'), entry(2, 'queued')),
    );
    await commands.run(
      'accounts.switchTo',
      { account: acme, waiting: 'send' },
      null,
    );
    expect(retried).toHaveBeenCalled();
    expect(stores.get('accounts.switching')).toMatchObject({
      sending: true,
      waiting: 2,
    });

    stores.set('outbox', status(entry(2, 'pushing')));
    expect(stores.get('accounts.switching')).toMatchObject({ waiting: 1 });
    expect(switched).toEqual([]);

    stores.set('outbox', status());
    expect(switched).toEqual([acme]);
    expect(stores.get('accounts.switching')).toBeNull();
  });

  it('asks again when sending can’t go on (offline)', async () => {
    net.online = false;
    const { commands, stores, switched } = setUp(status(entry(1, 'queued')));
    await commands.run(
      'accounts.switchTo',
      { account: acme, waiting: 'send' },
      null,
    );
    expect(switched).toEqual([]);
    expect(stores.get('accounts.switching')).toMatchObject({
      sending: false,
      stuck: 'You’re offline.',
    });
  });
});
