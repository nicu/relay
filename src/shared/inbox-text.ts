// Fixed sentences for inbox events and checks. Deterministic, so the list
// reads the same with or without an assistant, online or offline.

import { changeSetLine, changeSetText } from './change-sets/text';
import { formatDuration, parseIsoDate } from './calendar';
import type {
  InboxCheck,
  InboxEvent,
  InboxGroup,
  InboxItem,
  SnoozeCondition,
} from './data/inbox';
import {
  formatClock,
  formatDay,
  plural,
  sentenceCase,
  type TimeFormat,
} from './format';

/** The Jira comment id of a comment event (`c:<id>`), else null. */
export function commentIdOf(event: { id: string }): string | null {
  return event.id.startsWith('c:') ? event.id.slice(2) : null;
}

/** Jira's time tracking fields, as the changelog names them; values in seconds. */
const TIME_FIELDS: Record<string, string> = {
  timespent: 'time spent',
  timeestimate: 'remaining estimate',
  timeoriginalestimate: 'original estimate',
};

/**
 * Changelog rows with nothing to say: a logged worklog's id (its "time
 * spent" row says what happened) and an estimate that didn't change. They're
 * dropped when fetched and not shown if already stored.
 */
export function isNoiseChange(event: {
  type: string;
  field?: string;
  from?: string;
  to?: string;
}) {
  if (event.type !== 'field') return false;
  if (event.field === 'WorklogId') return true;
  return (
    !!event.field &&
    event.field in TIME_FIELDS &&
    (event.from ?? '') === (event.to ?? '')
  );
}

/** "logged 1h · 19h 30m in total", "changed remaining estimate: 2h → 1h". */
function timeText(event: InboxEvent) {
  const label = TIME_FIELDS[event.field ?? ''];
  if (!label) return null;
  const from = Number(event.from || 0);
  const to = Number(event.to || 0);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  if (event.field === 'timespent') {
    const delta = to - from;
    const total = `${formatDuration(to)} in total`;
    return delta >= 0
      ? `logged ${formatDuration(delta)} · ${total}`
      : `removed ${formatDuration(-delta)} of logged time · ${total}`;
  }
  const value = (raw: string | undefined, seconds: number) =>
    raw ? formatDuration(seconds) : '—';
  return `changed ${label}: ${value(event.from, from)} → ${value(event.to, to)}`;
}

/** Who did it: "You" for your own changes. */
export function eventActor(event: InboxEvent) {
  if (event.self) return 'You';
  return event.actor?.name ?? 'Someone';
}

/**
 * The part after the actor's name: "changed status: In QA → Failed QA".
 * `issueType` names the issue in "created this bug…" (else "issue").
 */
export function eventText(event: InboxEvent, issueType?: string) {
  const type = issueType?.trim().toLowerCase() || 'issue';
  switch (event.type) {
    case 'status':
      return `changed status: ${event.from ?? '?'} → ${event.to ?? '?'}`;
    case 'comment':
      return 'commented';
    case 'mention':
      return event.field
        ? `mentioned you in ${event.field === 'description' ? 'the description' : event.field}`
        : 'mentioned you in a comment';
    case 'assigned':
      return event.self ? 'assigned this to yourself' : 'assigned this to you';
    case 'created':
      return event.self
        ? `created this ${type}`
        : `created this ${type} and assigned it to you`;
    case 'link':
      return `moved linked issue ${event.linkedKey ?? ''}: ${event.from ?? '?'} → ${event.to ?? '?'}`;
    case 'field':
      return (
        timeText(event) ??
        `changed ${event.field ?? 'a field'}: ${event.from || '—'} → ${event.to || '—'}`
      );
  }
}

/** Fields whose changelog values are prose (wiki text), whatever their length. */
const TEXT_FIELDS = new Set(['description', 'environment']);

/** Past this many characters, or over several lines, a value reads as prose. */
const PROSE_AFTER = 80;

/** A prose field's change, told as a diff rather than "a → b". */
export interface TextChange {
  /** "changed Description", "set Testing instructions", "cleared Environment". */
  text: string;
  how: 'set' | 'changed' | 'cleared';
  from: string;
  to: string;
}

/**
 * A `field` event whose values are text to read (a description, a long or
 * multi-line custom field), else null: those keep `eventText`'s sentence.
 */
export function textChangeOf(event: InboxEvent): TextChange | null {
  if (event.type !== 'field' || !event.field) return null;
  if (event.field in TIME_FIELDS) return null;
  const from = event.from ?? '';
  const to = event.to ?? '';
  const prose = (value: string) =>
    value.length > PROSE_AFTER || value.includes('\n');
  if (!TEXT_FIELDS.has(event.field) && !prose(from) && !prose(to)) {
    return null;
  }
  if (!from.trim() && !to.trim()) return null;
  const how = !from.trim() ? 'set' : !to.trim() ? 'cleared' : 'changed';
  const name = sentenceCase(event.field);
  return { text: `${how} ${name}`, how, from, to };
}

export function checkText(check: InboxCheck) {
  switch (check.rule) {
    case 'stale':
      return `No comments, status or field changes for ${plural(check.days ?? 0, 'working day')}`;
    case 'underLogged':
      return `${formatDuration(check.seconds ?? 0)} logged on ${
        check.day ? formatDay(parseIsoDate(check.day)) : ''
      }`;
    case 'summary': {
      const keys = check.keys ?? [];
      return `${plural(keys.length, 'issue')}: ${keys.join(', ')}`;
    }
    case 'standup':
      return 'Yesterday, today and blockers, from your activity';
  }
}

/** A check's rule name, for items that arrive without `rule`. */
export const CHECK_RULES: Record<InboxCheck['rule'], string> = {
  // Both no-update built-ins: In progress (`stale`) and To do (`quiet`).
  stale: 'No update for 3 working days in progress, or 60 to do',
  underLogged: 'Workday under its hours',
  summary: 'Summary',
  standup: 'Standup in Inbox',
};

export const GROUP_TITLES: Record<InboxGroup, string> = {
  ask: 'Asks first',
  capture: 'Captured',
  status: 'Status changes',
  comment: 'Comments and mentions',
  assign: 'Assigned to you',
  link: 'Linked issues',
  field: 'Field changes',
  check: 'Checks',
};

export function snoozeText(condition: SnoozeCondition) {
  switch (condition.kind) {
    case 'commentBy':
      return `Until ${condition.actor.name} comments`;
    case 'statusChange':
      return 'Until status changes';
    case 'anyChange':
      return 'Until anything changes';
  }
}

/** An MCP request's sentence: "Claude Code wants to turn off rule “Blocked”". */
export function requestText(request: NonNullable<InboxItem['request']>) {
  const { clientLabel, summary } = request;
  return `${clientLabel} wants to ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`;
}

/** A replaced rule as written in the warning: “Blocked” (built-in). */
export function replacedLabel(label: string) {
  if (label.startsWith('“')) return label;
  const builtIn = /^(.*) \(built-in\)$/.exec(label);
  return builtIn ? `“${builtIn[1]}” (built-in)` : `“${label}”`;
}

/** What an item's row says: the request, the ask, the headline event, the check, or the rule. */
export function itemText(item: InboxItem) {
  if (item.request) return requestText(item.request);
  if (item.capture) return captureLine(item.capture);
  if (item.changeSet) return changeSetLine(item.changeSet);
  if (item.ask) return item.ask.text;
  if (item.headline) return eventText(item.headline, item.issue?.type);
  if (item.check) return checkText(item.check);
  return item.rule ? item.rule.reason || item.rule.name : '';
}

/** A capture's row: who and what it starts with ("Ana Pop: Totals are off…"). */
export function captureLine(capture: NonNullable<InboxItem['capture']>) {
  return capture.who ? `${capture.who}: ${capture.excerpt}` : capture.excerpt;
}

/** A day rule's day: the check's, else the subject at the end of the id. */
export function itemDay(item: InboxItem) {
  if (item.check?.day) return item.check.day;
  const subject = item.id.slice(item.id.lastIndexOf(':') + 1);
  return /^\d{4}-\d{2}-\d{2}$/.test(subject) ? subject : undefined;
}

/**
 * What an item is about, as its row's title: the request's summary, the
 * issue's, a general draft's title, a summary rule's name, else a day rule's
 * day.
 */
export function itemTitle(item: InboxItem): string {
  const review = item.ask?.review;
  // A general conversation's draft: no issue, the Assistant's.
  const general = review && !item.issue ? review : undefined;
  const summary = item.check?.rule === 'summary' ? item.rule?.name : undefined;
  const day = itemDay(item);
  if (item.check?.rule === 'standup' && day)
    return `Standup for ${formatDay(parseIsoDate(day))}`;
  return (
    item.request?.summary ??
    item.capture?.title ??
    (item.changeSet && changeSetText(item.changeSet)) ??
    item.issue?.summary ??
    (general
      ? (general.title ?? general.issueKey ?? 'Assistant')
      : undefined) ??
    summary ??
    (day ? formatDay(parseIsoDate(day)) : '')
  );
}

/** A snoozed item's "Until …": its condition, else when it wakes. */
export function untilText(item: InboxItem, format: TimeFormat) {
  const snooze = item.snooze;
  if (!snooze) return '';
  if (snooze.condition) return snoozeText(snooze.condition);
  return snooze.until
    ? `Until ${formatClock(snooze.until, format, { weekday: true })}`
    : '';
}
