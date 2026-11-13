// Switching accounts while changes are still on their way to Jira
// (docs/plans/multi-account.md › Switching in place). Every change is saved
// in the account's database as it's made, so a switch never loses one: by
// default they wait there and go out the next time that account is shown.
// The user may instead wait until they've reached Jira.

import type { OutboxStatus } from './data/outbox';

/** What `accounts.switchTo` does with changes not in Jira yet. */
export type SwitchWaiting =
  /** Switch now; they're sent the next time this account is shown. */
  | 'queue'
  /** Send them first, then switch. */
  | 'send';

/** The `accounts.switching` store: a switch waiting on the user, or on Jira. */
export interface AccountSwitching {
  /** The account asked for (its key). */
  to: string;
  /** Its name, for the dialog. */
  toName: string;
  /** The shown account's name. */
  fromName: string;
  /** Changes still to reach Jira. */
  waiting: number;
  /** Sending them, the switch to follow. */
  sending: boolean;
  /** Why sending stopped short (offline, signed out, refused). */
  stuck?: string;
}

/**
 * Changes that can go to Jira now: an issue's changes go in order, so only
 * those before its first refused or conflicting one (which waits for the
 * user) count; a draft's never do.
 */
export function waitingToSend(status: OutboxStatus): number {
  const blocked = new Set<string>();
  let count = 0;
  for (const entry of status.entries) {
    if (blocked.has(entry.issueKey)) continue;
    if (entry.state === 'queued' || entry.state === 'pushing') count++;
    else blocked.add(entry.issueKey);
  }
  return count;
}

/**
 * Where sending stands: all sent; still going; or stuck, with why (what's
 * left can't go out now, so the user chooses again).
 */
export function sendingState(
  status: OutboxStatus,
  online: boolean,
): { state: 'sent' } | { state: 'sending' } | { state: 'stuck'; why: string } {
  const left = waitingToSend(status);
  if (left === 0) return { state: 'sent' };
  if (status.paused)
    return { state: 'stuck', why: 'Jira asks you to sign in again first.' };
  if (!online) return { state: 'stuck', why: 'You’re offline.' };
  return { state: 'sending' };
}

/** The dialog's words for `waiting` changes. */
export const waitingText = (waiting: number) =>
  waiting === 1 ? '1 change hasn’t' : `${waiting} changes haven’t`;
