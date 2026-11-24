import type { AccountContext } from '../account/context';
import { openAccount, type AppBase } from '../account/open';
import type { AppContext } from '../core/context';
import { errorRefs } from '../errors/log';
import { leaveBehind } from '../windows/left-behind';
import { errorMessage } from '../../shared/errors';
import { registerAccounts } from './accounts';

/**
 * The open account, and changing it in place (docs/plans/multi-account.md ›
 * Switching): the `accounts.*` commands close the account shown and open
 * the next, its windows reloading on it. One change at a time; an account
 * that can't open gives way to the one before, else to sign-in, so the app
 * is never left with none. `account` holds the one open (main.ts's live
 * context reads it).
 */
export function registerAccountSession(
  base: AppBase,
  context: AppContext,
  account: { get(): AccountContext; set(next: AccountContext): void },
) {
  const { windows } = base;
  const connectedNow = () =>
    base.stores.get('jira.connection').status === 'connected';

  // Adding an account: the one to go back to if its sign-in is closed.
  let returnTo: string | null = null;
  // The account asked for; if it can't open (a damaged database, a
  // feature failing to start), the one shown before, else an empty folder
  // to sign in on.
  const openFirst = (owners: (string | null)[]) => {
    let failure: unknown;
    for (const owner of owners) {
      try {
        base.accounts.show(owner);
        return { opened: openAccount(base), owner };
      } catch (error) {
        console.error('[accounts] could not open', owner, error);
        failure ??= error;
      }
    }
    throw failure;
  };
  const reopen = (owner: string | null, previous: string | null = null) => {
    const tried = [...new Set([owner, previous, null])];
    const { opened, owner: shown } = openFirst(tried);
    account.set(opened);
    if (shown !== owner) {
      opened.errors.record({
        source: 'auth',
        command: 'switch account',
        message: `That account couldn’t open, so Relay shows ${shown ? 'the one before' : 'sign-in'} instead.`,
        ref: errorRefs.accountOpen,
      });
    }
    // Every page starts again on the account now open: its stores, its
    // data, its tabs.
    for (const kind of ['main', 'setup', 'spotlight'] as const) {
      const shownWindow = windows.get(kind);
      if (shownWindow && !shownWindow.isDestroyed())
        shownWindow.webContents.reload();
    }
    if (connectedNow()) {
      returnTo = null;
      windows.open('main');
      windows.close('setup');
      return;
    }
    windows.open('setup');
    windows.close('main');
    // Closing an account's sign-in while adding it goes back.
    windows.get('setup')?.once('closed', () => {
      const back = returnTo;
      if (back && base.accounts.shown() === null) {
        returnTo = null;
        switchTo(back);
      }
    });
  };
  // Until they reload on the next account, the windows' pages act on
  // nothing (windows/left-behind.ts).
  const leaveWindowsBehind = () => {
    for (const kind of ['main', 'setup', 'spotlight'] as const) {
      const shownWindow = windows.get(kind);
      if (shownWindow && !shownWindow.isDestroyed())
        leaveBehind(shownWindow.webContents);
    }
  };
  // One change of account at a time: one asked while another runs waits
  // for it, and a failed one doesn't stop the next.
  let switching: Promise<void> = Promise.resolve();
  const queued = (run: () => Promise<void>) => {
    switching = switching.then(run).catch((error) => {
      console.error('[accounts] switch failed', error);
    });
    return switching;
  };
  const switchTo = (owner: string | null) =>
    queued(async () => {
      settleSwitch();
      // Asked twice (Switch Now while sending ends too): once is enough.
      if (owner !== null && owner === base.accounts.shown()) return;
      const previous = base.accounts.shown();
      leaveWindowsBehind();
      account.get().close();
      reopen(owner, previous);
    });
  // The switch asked about or sending, if any (features/accounts.ts).
  let settleSwitch = () => {};
  ({ settle: settleSwitch } = registerAccounts(context, {
    // Deferred: the command that asked runs in the account closing.
    switchTo: (owner) => setImmediate(() => switchTo(owner)),
    add: () =>
      setImmediate(() => {
        returnTo = base.accounts.shown() ?? returnTo;
        switchTo(null);
      }),
    // Remove all data: its folder goes once nothing holds it open.
    removeShown: () =>
      void queued(async () => {
        leaveWindowsBehind();
        account.get().close();
        let failure: unknown = null;
        try {
          base.accounts.removeCurrent();
        } catch (error) {
          // A file still held open: what's left stays, and an account
          // opens all the same.
          failure = error;
          console.error('[accounts] data not all removed', error);
        }
        const next = base.accounts.list().find((entry) => entry.signedIn);
        reopen(next?.key ?? null);
        if (failure)
          account.get().errors.record({
            source: 'auth',
            command: 'remove all data',
            message: `Some of that account’s data couldn’t be removed: ${errorMessage(failure)}`,
            ref: errorRefs.accountRemove,
          });
      }),
  }));
}
