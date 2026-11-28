// Accounts (docs/plans/multi-account.md): several Jira accounts signed
// in, the app showing one, switched in place.

import { z } from 'zod';
import { command, noInput, oneOf, typed } from '../../operations';
import type { SwitchWaiting } from '../../account-switch';

const WAITING: Record<SwitchWaiting, true> = { queue: true, send: true };

/** One the app doesn't know asks, as no `waiting` does. */
const waiting = oneOf(WAITING).optional().catch(undefined);

export const ACCOUNT_COMMANDS = {
  /**
   * Shows `account` (its key, `ownerKey`) in the app's window. With changes
   * not in Jira yet and no `waiting`, it doesn't switch: it asks (`asks`,
   * and the `accounts.switching` store the window's dialog shows). `queue`
   * switches now, the changes sent the next time this account is shown;
   * `send` sends them, then switches (shared/account-switch.ts). `n`
   * instead of `account`: the switcher's first to ninth signed-in account
   * (Switch to account 1…9, each bindable: `ACCOUNT_SLOTS`); the one shown
   * or none there does nothing.
   */
  'accounts.switchTo': command({
    host: 'main',
    title: 'Switch account',
    input: z.union([
      z.object({
        account: z.string(),
        /** Ignored beside `account`, as before. */
        n: z.undefined().optional().catch(undefined),
        waiting,
      }),
      z.object({
        n: z.number(),
        account: z.undefined().optional(),
        waiting,
      }),
    ]),
    output: typed<{ asks: { waiting: number } } | undefined>(),
  }),
  /** Leaves the shown account as it is: the switch asked about doesn't happen. */
  'accounts.cancelSwitch': command({
    host: 'main',
    title: 'Cancel switching account',
    input: noInput,
  }),
  /** Signs in to another Jira account, in the setup window; Cancel goes back. */
  'accounts.add': command({
    host: 'main',
    title: 'Add Jira account…',
    palette: {
      section: 'app',
      keywords: 'account workspace site sign in another switch',
    },
    input: noInput,
  }),
  /**
   * Closes the shown account and deletes its folder and registry entry (its
   * credentials are already gone: Remove all data), then shows another.
   */
  'accounts.removeShown': command({
    host: 'main',
    title: 'Remove account data',
    input: noInput,
  }),
};
