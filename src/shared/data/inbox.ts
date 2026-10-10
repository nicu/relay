// The Needs me inbox: deterministic events from Jira plus rule-based checks.
// Nothing here is summarised or judged; every line is a fixed sentence filled
// with what happened (see inbox-text.ts). Assistants may add their own layer
// on top, but never change these items.

import type { IssueRef, IssueStatus } from './models';

/** What another person did on an issue you're involved in. */
export type InboxEventType =
  | 'status'
  | 'comment'
  | 'mention'
  | 'assigned'
  | 'created'
  | 'link';

export interface InboxActor {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface InboxEvent {
  id: string;
  issueKey: string;
  type: InboxEventType;
  actor?: InboxActor;
  /** Epoch ms. */
  at: number;
  /** Status names for `status` and `link`. */
  from?: string;
  to?: string;
  /** Plain-text comment body for `comment` and `mention`. */
  body?: string;
  /** The other issue, for `link`. */
  linkedKey?: string;
}

/** Rules that put an item in the inbox without anyone acting. */
export type CheckRule = 'stale' | 'underLogged' | 'noTestSteps';

export interface InboxCheck {
  rule: CheckRule;
  /** `stale`: whole days without any change. */
  days?: number;
  /** `underLogged`: the day (ISO) and what was logged on it. */
  day?: string;
  seconds?: number;
  /** `noTestSteps`: the status it is in. */
  status?: string;
}

/** List groups, in display order. */
export type InboxGroup = 'status' | 'comment' | 'assign' | 'link' | 'check';
export const INBOX_GROUPS: InboxGroup[] = [
  'status',
  'comment',
  'assign',
  'link',
  'check',
];

export interface InboxIssue {
  key: string;
  summary: string;
  status: IssueStatus;
  type: string;
  epic?: IssueRef;
}

/** Wait for a time, or for something the app can see happen. */
export type SnoozeCondition =
  | { kind: 'commentBy'; actor: InboxActor }
  | { kind: 'statusChange' }
  | { kind: 'anyChange' };

export interface Snooze {
  /** Epoch ms when the item comes back, if time-based. */
  until?: number;
  condition?: SnoozeCondition;
  at: number;
}

export interface InboxItem {
  /** `issue:ONE-12`, or a check: `check:stale:ONE-12`, `check:underLogged:2026-10-07`. */
  id: string;
  group: InboxGroup;
  issue?: InboxIssue;
  /** The event the row shows: the most significant, newest of its kind. */
  headline?: InboxEvent;
  /** Every event since you last acted on the issue, oldest first. */
  events: InboxEvent[];
  check?: InboxCheck;
  /** Time of the row's headline (or the check). */
  at: number;
  unread: boolean;
  /**
   * Index in `events` of the first unread event; `events.length` when all are
   * read. A check has no events and counts as one line: 0 unread, 1 read.
   */
  unreadFrom: number;
  /** Everything after this time counts as unread (0: all of it). */
  readThrough: number;
  snooze?: Snooze;
}

export interface ClearedItem {
  id: string;
  /** Issue key, or `Worklog` for day checks. */
  label: string;
  text: string;
  how: 'done' | 'dismissed';
  at: number;
}

export interface Inbox {
  items: InboxItem[];
  snoozed: InboxItem[];
  /** Cleared since local midnight, newest first. */
  clearedToday: ClearedItem[];
}

/** How the inbox list is grouped. Store `inbox.display`. */
export type InboxGrouping = 'type' | 'epic' | 'none';

export interface InboxDisplay {
  grouping: InboxGrouping;
}

export const BUILT_IN_INBOX_DISPLAY: InboxDisplay = { grouping: 'type' };

/** Coerces untrusted input (IPC params, stored JSON) into valid options. */
export function normalizeInboxDisplay(value: unknown): InboxDisplay {
  const grouping = (value as Partial<InboxDisplay> | undefined)?.grouping;
  return {
    grouping:
      grouping === 'type' || grouping === 'epic' || grouping === 'none'
        ? grouping
        : BUILT_IN_INBOX_DISPLAY.grouping,
  };
}
