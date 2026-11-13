import { siteHost, type JiraConnection } from '../../shared/jira-connection';
import type { AccountView } from '../../shared/stores';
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
  const name = shortName(host, connection.site.name);
  return {
    name,
    initials: initialsOf(name),
    host,
    who: connection.account.email ?? connection.account.name,
  };
}

/**
 * A site's short name: its host's first word (`acme` for
 * acme.atlassian.net); a site at an address (a test server) is named by
 * it, without its port.
 */
function shortName(host: string, fallback: string) {
  const hostname = host.split(':')[0];
  return /^[\d.]+$|^localhost$/.test(hostname)
    ? hostname
    : hostname.split('.')[0] || fallback;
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
  /** Shows another account (its key), or signs in to a signed-out one. */
  switchTo: (account: string) => void;
  /** Signs in to another Jira account. */
  add: () => void;
}

/**
 * One row per account (docs/plans/multi-account.md › The switcher): its
 * short name, its host (a signed-out one says so: its data is kept), the
 * ⇧⌥⌘ digit of a signed-in one, a check on the one shown.
 */
function accountRows(
  accounts: readonly AccountView[],
  actions: AccountMenuActions,
  nth: readonly (string | undefined)[],
): MenuEntry[] {
  const signedIn = accounts.filter((account) => account.signedIn);
  return accounts.map((account) => {
    const index = signedIn.indexOf(account);
    return {
      label: shortName(account.host, account.name),
      meta: account.signedIn ? account.host : 'Signed out · data kept',
      checked: account.shown,
      accelerator: index >= 0 ? nth[index] : undefined,
      run: () => {
        if (!account.shown) actions.switchTo(account.key);
      },
    };
  });
}

/**
 * The account switcher's menu (docs/plans/shell-redesign.md › 7,
 * docs/plans/multi-account.md): who is signed in, every account (the one
 * shown checked), then Add Jira account…, Settings and Account settings,
 * then Sign out. Accounts the registry doesn't know yet (an older one):
 * the shown site alone.
 */
export function accountMenu(
  view: AccountSwitcherView,
  actions: AccountMenuActions,
  accelerators: {
    settings?: string;
    /** `accounts.switch1`…9's accelerators, in order. */
    nth?: readonly (string | undefined)[];
  } = {},
  accounts: readonly AccountView[] = [],
): MenuEntry[] {
  const rows = accountRows(accounts, actions, accelerators.nth ?? []);
  const add: MenuEntry = { label: 'Add Jira account…', run: actions.add };
  if (!view.host) {
    // Not signed in here: back to another account, or a first one.
    const others = rows.filter((_, index) => !accounts[index].shown);
    return [
      ...(others.length > 0 ? [...others, { separator: true as const }] : []),
      {
        label: others.length > 0 ? 'Add Jira account…' : 'Connect to Jira…',
        run: others.length > 0 ? actions.add : actions.connect,
      },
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
    ...(rows.length > 0
      ? rows
      : [{ label: view.host, checked: true, run: () => {} }]),
    { separator: true },
    add,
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
