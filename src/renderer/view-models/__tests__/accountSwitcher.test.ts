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
    // A second account comes with multi-account.
    expect(menu[3]).toMatchObject({ enabled: false });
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
