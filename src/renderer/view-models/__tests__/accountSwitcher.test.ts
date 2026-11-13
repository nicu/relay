import { describe, expect, it, vi } from 'vitest';
import type { JiraConnection } from '../../../shared/jira-connection';
import { accountMenu, accountSwitcherView } from '../accountSwitcher';

const connected = (url: string, email?: string) =>
  ({
    status: 'connected',
    account: { id: '1', name: 'Ana Pop', email },
    site: { name: 'Acme', url },
    via: 'oauth',
  }) as JiraConnection;

const actions = () => ({
  connect: vi.fn(),
  openSettings: vi.fn(),
  openAccountSettings: vi.fn(),
  signOut: vi.fn(),
  switchTo: vi.fn(),
  add: vi.fn(),
});

const labels = (entries: ReturnType<typeof accountMenu>) =>
  entries.map((entry) =>
    'label' in entry ? entry.label : 'header' in entry ? entry.header : '—',
  );

describe('accountSwitcherView', () => {
  it('names the site by its host’s first word, its mark by its letters', () => {
    expect(
      accountSwitcherView(connected('https://side-co.atlassian.net', 'a@x')),
    ).toEqual({
      name: 'side-co',
      initials: 'SC',
      host: 'side-co.atlassian.net',
      who: 'a@x',
    });
    expect(
      accountSwitcherView(connected('https://acme.atlassian.net')),
    ).toMatchObject({ initials: 'AC', who: 'Ana Pop' });
  });

  it('names a site at an address by the address', () => {
    expect(
      accountSwitcherView(connected('http://127.0.0.1:62647')),
    ).toMatchObject({
      name: '127.0.0.1',
      initials: '12',
      host: '127.0.0.1:62647',
    });
  });

  it('says so while not connected', () => {
    expect(accountSwitcherView({ status: 'start', browser: true })).toEqual({
      name: 'Not connected',
      initials: '?',
    });
  });
});

describe('accountMenu', () => {
  it('lists the one account, then adding one, settings and signing out', () => {
    const run = actions();
    const view = accountSwitcherView(
      connected('https://acme.atlassian.net', 'ana@acme.example'),
    );
    const menu = accountMenu(view, run, { settings: 'CmdOrCtrl+,' });
    expect(labels(menu)).toEqual([
      'ana@acme.example',
      'acme.atlassian.net',
      '—',
      'Add Jira account…',
      'Settings',
      'Account settings',
      '—',
      'Sign out of acme',
    ]);
    expect(menu[1]).toMatchObject({ checked: true });
    const signOut = menu.at(-1);
    if (signOut && 'run' in signOut) signOut.run();
    expect(run.signOut).toHaveBeenCalled();
  });

  it('offers connecting while not connected', () => {
    const run = actions();
    const menu = accountMenu(
      accountSwitcherView({ status: 'start', browser: true }),
      run,
    );
    expect(labels(menu)).toEqual(['Connect to Jira…', '—', 'Settings']);
  });
});

describe('accountMenu with several accounts', () => {
  const accounts = [
    {
      key: 'acme',
      name: 'Acme',
      host: 'acme.atlassian.net',
      signedIn: true,
      shown: true,
    },
    {
      key: 'side',
      name: 'Side Co',
      host: 'side-co.atlassian.net',
      signedIn: true,
      shown: false,
    },
    {
      key: 'old',
      name: 'Legacy',
      host: 'legacy.atlassian.net',
      signedIn: false,
      shown: false,
    },
  ];

  it('lists every account, the shown one checked, a signed-out one with its data kept', () => {
    const run = actions();
    const menu = accountMenu(
      accountSwitcherView(
        connected('https://acme.atlassian.net', 'ana@acme.example'),
      ),
      run,
      { nth: ['Alt+Shift+CmdOrCtrl+1', 'Alt+Shift+CmdOrCtrl+2'] },
      accounts,
    );
    expect(labels(menu)).toEqual([
      'ana@acme.example',
      'acme',
      'side-co',
      'legacy',
      '—',
      'Add Jira account…',
      'Settings',
      'Account settings',
      '—',
      'Sign out of acme',
    ]);
    expect(menu[1]).toMatchObject({
      checked: true,
      meta: 'acme.atlassian.net',
    });
    expect(menu[2]).toMatchObject({
      checked: false,
      accelerator: 'Alt+Shift+CmdOrCtrl+2',
    });
    expect(menu[3]).toMatchObject({ meta: 'Signed out · data kept' });
    expect(menu[3]).not.toHaveProperty('accelerator', expect.anything());

    const pick = (index: number) => {
      const entry = menu[index];
      if ('run' in entry) entry.run();
    };
    pick(2);
    pick(1);
    pick(5);
    expect(run.switchTo).toHaveBeenCalledTimes(1);
    expect(run.switchTo).toHaveBeenCalledWith('side');
    expect(run.add).toHaveBeenCalled();
  });

  it('offers the other accounts while this one isn’t signed in', () => {
    const menu = accountMenu(
      accountSwitcherView({ status: 'start', browser: true }),
      actions(),
      {},
      [
        ...accounts.map((a) => ({ ...a, shown: false })),
        {
          key: 'new',
          name: 'new',
          host: 'new',
          signedIn: false,
          shown: true,
        },
      ],
    );
    expect(labels(menu)).toEqual([
      'acme',
      'side-co',
      'legacy',
      '—',
      'Add Jira account…',
      '—',
      'Settings',
    ]);
  });
});
