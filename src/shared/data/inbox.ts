// The inbox: deterministic events from Jira plus rule-based checks.
// Nothing here is summarised or judged; every line is a fixed sentence filled
// with what happened (see inbox-text.ts). Assistants may add their own layer
// on top, but never change these items.

import type { MailAddress } from '../mail';
import type { ProposeKind } from '../rules/model';
import type { Level } from '../rules/run';
import type { IssueRef, IssueStatus } from './models';

/** What another person did on an issue you're involved in. */
export type InboxEventType =
  | 'status'
  | 'comment'
  | 'mention'
  | 'assigned'
  | 'created'
  | 'link'
  /** Any other field: `field` names it. */
  | 'field';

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
  /**
   * Status names for `status` and `link`, and their ids. For assignee
   * changes (`assigned`, and `field` with `field: 'assignee'`, including
   * changes away from the user): the previous and new assignee's names, and
   * their account ids (absent: nobody). `created` sets `toId` (the user).
   * A `mention` in a text field: the field's old and new text.
   */
  from?: string;
  to?: string;
  fromId?: string;
  toId?: string;
  /**
   * Plain text for `comment` and `mention`: the comment, or the mentioning
   * field's text.
   */
  body?: string;
  /** The other issue, for `link`. */
  linkedKey?: string;
  /**
   * For `link`: the link type's name ("Blocks") and the relation as this
   * issue reads it ("is blocked by": the linked issue blocks this one;
   * "blocks": this one blocks it). Absent on events stored before them.
   */
  linkType?: string;
  linkRelation?: string;
  /**
   * The field's name, and its id for custom fields, for `field`; for a
   * `mention` in the description or a rich-text field, that field (absent:
   * a comment).
   */
  field?: string;
  fieldId?: string;
  /** The user's own change. */
  self?: boolean;
  /** Where rules put it; absent until the rules have seen it. */
  level?: 'needs_me' | 'hidden';
  /** Hidden, and a rule made it clear its issue's item. */
  clears?: boolean;
  /** The rules that decided the level (empty: no rule matched). */
  ruleIds?: string[];
}

/** A stored decision as an event carries it: clearing reads as hidden. */
export function eventLevel(
  decided: { level: Level; ruleIds: string[] } | undefined,
): Pick<InboxEvent, 'level' | 'clears' | 'ruleIds'> {
  const ruleIds = decided?.ruleIds ?? [];
  if (decided?.level === 'needs_me') return { level: 'needs_me', ruleIds };
  return decided?.level === 'clears'
    ? { level: 'hidden', clears: true, ruleIds }
    : { level: 'hidden', ruleIds };
}

/** Rules that put an item in the inbox without anyone acting. */
/** A built-in check, or a summary rule's slot (`summary`). */
export type CheckRule = 'stale' | 'underLogged' | 'summary';

export interface InboxCheck {
  rule: CheckRule;
  /** `stale`: whole working days without any change. */
  days?: number;
  /** `underLogged`: the day (ISO) and what was logged on it. */
  day?: string;
  seconds?: number;
  /** `summary`: the issues the rule's slot matched. */
  keys?: string[];
}

/** List groups, in display order. */
export type InboxGroup =
  | 'ask'
  /** A mail thread a message rule sent to Inbox. */
  | 'mail'
  | 'status'
  | 'comment'
  | 'assign'
  | 'link'
  | 'field'
  | 'check';
export const INBOX_GROUPS: InboxGroup[] = [
  'ask',
  'mail',
  'status',
  'comment',
  'assign',
  'link',
  'field',
  'check',
];

/** The rule that put an item in Inbox. */
export interface InboxRule {
  id: string;
  name: string;
  reason: string;
}

/** A Jira change a rule wants to make, waiting for the user. */
export interface InboxAsk {
  id: string;
  /** "Move to Ready to test - UAT", "Comment “Passed dev testing…”". */
  text: string;
  /** Status the issue must reach for the ask to clear itself, for moves. */
  target?: string;
  /**
   * Ask the Assistant: a draft waiting in a conversation, "Test instructions
   * ready to review". Clears itself once the draft is posted, saved or
   * discarded; a note's answer ("Standup notes ready") only on Done.
   * Opening the item opens the conversation.
   */
  review?: InboxReview;
  /**
   * A message rule's proposal (docs/plans/email.md › Proposals): Approve
   * runs it as the user's own change, Edit opens its text or draft first,
   * Dismiss drops it (a draft is discarded).
   */
  proposal?: InboxProposal;
}

/** What a mail thread proposes, waiting for the user. */
export interface InboxProposal {
  kind: ProposeKind;
  threadId: string;
  subject: string;
  /** The issue it changes; Create issue: its draft (`D-…`). */
  key?: string;
  /** Comment: the comment (Markdown); Create issue: the draft's description. */
  text?: string;
  /** Link: what the thread would link to. */
  target?: { targetKind: string; targetId: string };
}

/** An Ask the Assistant item's conversation. */
export interface InboxReview {
  /** The conversation the draft is in. */
  conversationId: string;
  /** The issue's conversation; absent for a general one. */
  issueKey?: string;
  /** A general conversation's title for the row ("My work"). */
  title?: string;
  /** The run failed: why. */
  error?: string;
}

/**
 * A mail thread's item (`mail:<threadId>`, docs/plans/email.md › Rules and
 * Inbox): one per thread, from its latest message a rule sent to Inbox.
 * Done clears it; so does the user's reply. A later message a rule sends
 * there brings it back.
 */
export interface InboxMail {
  threadId: string;
  subject: string;
  /** Who wrote the message that brought it. */
  from?: MailAddress;
  /** That message. */
  messageId: string;
  /** The thread still asks the user something (its open action). */
  asks: boolean;
  /** The nearest due day, YYYY-MM-DD. */
  due?: string;
  /** Issue keys it is linked to or names, tier 1 first. */
  keys: string[];
  /**
   * Why is this here: the words that made it so, verbatim (the asking
   * sentence, the deadline phrase, the matched key).
   */
  evidence: string[];
}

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
  /**
   * `issue:ONE-12`; a state or day rule's `rule:<ruleId>:ONE-12` /
   * `rule:<ruleId>:2026-10-07`; a Jira ask `ask:<ruleId>:<event>`; an
   * Ask the Assistant draft `assistant:<turnId>`; or a mail thread
   * `mail:<threadId>`.
   */
  id: string;
  group: InboxGroup;
  issue?: InboxIssue;
  /** The event the row shows: the most significant, newest of its kind. */
  headline?: InboxEvent;
  /**
   * Every event since you last acted on the issue, oldest first, Inbox
   * and hidden ones alike (`level`).
   */
  events: InboxEvent[];
  check?: InboxCheck;
  /** The rule behind the item: the headline event's, or the state rule's. */
  rule?: InboxRule;
  /** Set on `ask:` items. */
  ask?: InboxAsk;
  /** Set on `mail:<threadId>` items. */
  mail?: InboxMail;
  /** Set on `request:<id>` items: an MCP client's write waiting for approval. */
  request?: {
    id: string;
    clientLabel: string;
    tool: string;
    summary: string;
    /** The tool's input as the client sent it, as JSON. */
    args?: unknown;
    /** `rules_import` / `rules_save`: names of the rules it would replace ("Blocked (built-in)"). */
    replaces?: string[];
  };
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
  /** The issue's type name, when it's an issue stored locally. */
  type?: string;
  text: string;
  how: 'done' | 'dismissed';
  at: number;
}

export interface Inbox {
  /** Rule names by id, for "Hidden by …" in an item's activity. */
  ruleNames: Record<string, string>;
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
