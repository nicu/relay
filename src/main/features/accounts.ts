import type { AccountEntry } from '../accounts';
import type { AppContext } from '../core/context';
import type { AccountView } from '../../shared/stores';

/** What the switcher shows of an account, from the registry. */
export function accountView(
  entry: AccountEntry,
  shown: string | null,
): AccountView {
  const url = entry.site?.url ?? entry.key.split(' ')[0];
  const host = url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return {
    key: entry.key,
    name: entry.site?.name || host,
    host,
    ...(entry.email ? { email: entry.email } : {}),
    signedIn: entry.signedIn,
    shown: entry.key === shown,
  };
}

/** The accounts ⇧⌥⌘1…9 reach: the signed-in ones, in the switcher's order. */
export const switchable = (views: readonly AccountView[]) =>
  views.filter((view) => view.signedIn);

const NTH = [
  'accounts.switch1',
  'accounts.switch2',
  'accounts.switch3',
  'accounts.switch4',
  'accounts.switch5',
  'accounts.switch6',
  'accounts.switch7',
  'accounts.switch8',
  'accounts.switch9',
] as const;

/**
 * Accounts (docs/plans/multi-account.md): the `accounts` store the switcher
 * draws, and the commands that switch the window to another account or add
 * one. Registered once, by the app: the switch itself closes the open
 * account and opens the next (`switchTo`, main.ts).
 */
export function registerAccounts(
  { commands, stores, accounts }: AppContext,
  session: {
    /** Closes the open account and shows `owner`'s; null: one being added. */
    switchTo(owner: string | null): void;
    /** Shows a new folder for signing in to another account; Cancel goes back. */
    add(): void;
    /** Closes the shown account, deletes its folder, and shows another. */
    removeShown(): void;
  },
) {
  const views = () =>
    accounts.list().map((entry) => accountView(entry, accounts.shown()));
  stores.define('accounts', views());
  accounts.onChange(() => stores.set('accounts', views()));

  commands.handle('accounts.switchTo', ({ account }) => {
    const known = accounts.list().find((entry) => entry.key === account);
    if (!known) throw new Error('No such account.');
    if (known.key === accounts.shown()) return;
    session.switchTo(known.key);
  });
  NTH.forEach((id, index) =>
    commands.handle(id, () => {
      const target = switchable(stores.get('accounts'))[index];
      if (target && !target.shown) session.switchTo(target.key);
    }),
  );
  commands.handle('accounts.add', () => session.add());
  commands.handle('accounts.removeShown', () => session.removeShown());
}
