import { net } from 'electron';
import {
  sendingState,
  waitingToSend,
  type SwitchWaiting,
} from '../../shared/account-switch';
import type { AccountEntry } from '../accounts';
import type { AppContext } from '../core/context';
import type { AccountView } from '../../shared/stores';
import { siteHost } from '../../shared/jira-connection';

/** What the switcher shows of an account, from the registry. */
export function accountView(
  entry: AccountEntry,
  shown: string | null,
): AccountView {
  const url = entry.site?.url ?? entry.key.split(' ')[0];
  const host = siteHost(url, url);
  return {
    key: entry.key,
    name: entry.site?.name || host,
    host,
    ...(entry.email ? { email: entry.email } : {}),
    signedIn: entry.signedIn,
    shown: entry.key === shown,
  };
}

/** The accounts Switch to Account 1…9 reach: the signed-in ones, in the switcher's order. */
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

  // A switch asked about or sending (shared/account-switch.ts): the
  // window's dialog shows it; the outbox it watches is the shown account's.
  stores.define('accounts.switching', null);
  let watching: (() => void) | null = null;
  const settle = () => {
    watching?.();
    watching = null;
    stores.set('accounts.switching', null);
  };
  const go = (to: string) => {
    settle();
    session.switchTo(to);
  };
  const nameOf = (key: string | null) =>
    stores.get('accounts').find((view) => view.key === key)?.name ?? '';

  const switchTo = (
    account: string,
    waiting?: SwitchWaiting,
  ): { asks: { waiting: number } } | undefined => {
    const known = accounts.list().find((entry) => entry.key === account);
    if (!known) {
      // Removed meanwhile: whatever asked about it is moot.
      settle();
      throw new Error('No such account.');
    }
    if (known.key === accounts.shown()) {
      settle();
      return undefined;
    }
    const outbox = stores.get('outbox');
    const left = waitingToSend(outbox);
    // Every change is in the database already: queued, it goes out the
    // next time this account is shown.
    if (left === 0 || waiting === 'queue') {
      go(known.key);
      return undefined;
    }
    const asked = {
      to: known.key,
      toName: nameOf(known.key),
      fromName: nameOf(accounts.shown()),
      waiting: left,
    };
    if (waiting !== 'send') {
      settle();
      stores.set('accounts.switching', { ...asked, sending: false });
      return { asks: { waiting: left } };
    }
    // Send now (backed-off ones too), then switch once none is left.
    settle();
    stores.set('accounts.switching', { ...asked, sending: true });
    const check = () => {
      const now = stores.get('outbox');
      const state = sendingState(now, net.isOnline());
      if (state.state === 'sent') return go(known.key);
      stores.set('accounts.switching', {
        ...asked,
        waiting: waitingToSend(now),
        sending: state.state === 'sending',
        ...(state.state === 'stuck' ? { stuck: state.why } : {}),
      });
      if (state.state === 'stuck') {
        watching?.();
        watching = null;
      }
    };
    watching = stores.subscribe((id) => {
      if (id === 'outbox') check();
    });
    // Now, backed-off ones too; refused and conflicting ones wait for the user.
    void commands.run('outbox.sendNow', undefined);
    check();
    return undefined;
  };

  commands.handle('accounts.switchTo', ({ account, waiting }) =>
    switchTo(account, waiting),
  );
  commands.handle('accounts.cancelSwitch', settle);
  NTH.forEach((id, index) =>
    commands.handle(id, () => {
      const target = switchable(stores.get('accounts'))[index];
      if (target && !target.shown) switchTo(target.key);
    }),
  );
  commands.handle('accounts.add', () => {
    settle();
    session.add();
  });
  commands.handle('accounts.removeShown', () => {
    settle();
    session.removeShown();
  });
  // A switch made another way (signing in, a closed sign-in going back)
  // ends any asked about or sending.
  return { settle };
}
