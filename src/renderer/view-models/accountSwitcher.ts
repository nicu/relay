import { siteHost, type JiraConnection } from '../../shared/jira-connection';
import type { MenuEntry } from '../hooks/useContextMenu';

/** The sidebar header's account switcher: the window's Jira site. */
export interface AccountSwitcherView {
  /** The site's short name: `acme` for acme.atlassian.net; an address whole. */
  name: string;
  /** Its mark's letters: `AC`. */
  initials: string;
  /** The whole host, `acme.atlassian.net`; absent while not connected. */
  host?: string;
  /** Who is signed in there. */
  who?: string;
}

const NOT_CONNECTED: AccountSwitcherView = {
  name: 'Not connected',
  initials: '?',
};

export function accountSwitcherView(
  connection: JiraConnection,
): AccountSwitcherView {
  if (connection.status !== 'connected') return NOT_CONNECTED;
  const host = siteHost(connection.site.url, connection.site.name);
  // A site at an address (a test server) is named by it, without its port.
  const hostname = host.split(':')[0];
  const name = /^[\d.]+$|^localhost$/.test(hostname)
    ? hostname
    : hostname.split('.')[0] || connection.site.name;
  return {
    name,
    initials: initialsOf(name),
    host,
    who: connection.account.email ?? connection.account.name,
  };
}

/** `acme` → `AC`, `side-co` → `SC`. */
function initialsOf(name: string) {
  if (/^[\d.]+$/.test(name)) return name.slice(0, 2);
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters =
    words.length > 1
      ? words[0][0] + words[1][0]
      : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/** What the account menu's rows run. */
export interface AccountMenuActions {
  connect: () => void;
  openSettings: () => void;
  openAccountSettings: () => void;
  signOut: () => void;
}

/**
 * The account switcher's menu (docs/plans/shell-redesign.md › 7): who is
 * signed in, the account (checked), then Add Jira account…, Settings and
 * Account settings, then Sign out. One account for now: a second one
 * comes with multi-account (docs/plans/multi-account.md).
 */
export function accountMenu(
  view: AccountSwitcherView,
  actions: AccountMenuActions,
  accelerators: { settings?: string } = {},
): MenuEntry[] {
  if (!view.host) {
    return [
      { label: 'Connect to Jira…', run: actions.connect },
      { separator: true },
      {
        label: 'Settings',
        accelerator: accelerators.settings,
        run: actions.openSettings,
      },
    ];
  }
  return [
    ...(view.who ? [{ header: view.who }] : []),
    { label: view.host, checked: true, run: () => {} },
    { separator: true },
    {
      label: 'Add Jira account…',
      meta: 'Coming soon',
      enabled: false,
      run: () => {},
    },
    {
      label: 'Settings',
      accelerator: accelerators.settings,
      run: actions.openSettings,
    },
    { label: 'Account settings', run: actions.openAccountSettings },
    { separator: true },
    { label: `Sign out of ${view.name}`, run: actions.signOut },
  ];
}
