// Fixed sentences for inbox events and checks. Deterministic, so the list
// reads the same with or without an assistant, online or offline.

import { formatDuration, parseIsoDate } from './calendar';
import type {
  InboxCheck,
  InboxEvent,
  InboxGroup,
  SnoozeCondition,
} from './data/inbox';

const longDay = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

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
      return 'mentioned you in a comment';
    case 'assigned':
      return event.self ? 'assigned this to yourself' : 'assigned this to you';
    case 'created':
      return event.self
        ? `created this ${type}`
        : `created this ${type} and assigned it to you`;
    case 'link':
      return `moved linked issue ${event.linkedKey ?? ''}: ${event.from ?? '?'} → ${event.to ?? '?'}`;
    case 'field':
      return `changed ${event.field ?? 'a field'}: ${event.from || '—'} → ${event.to || '—'}`;
  }
}

export function checkText(check: InboxCheck) {
  switch (check.rule) {
    case 'stale':
      return `No comments, status or field changes for ${check.days ?? 0} days`;
    case 'underLogged':
      return `${formatDuration(check.seconds ?? 0)} logged on ${
        check.day ? longDay.format(parseIsoDate(check.day)) : ''
      }`;
  }
}

/** A check's rule name, for items that arrive without `rule`. */
export const CHECK_RULES: Record<InboxCheck['rule'], string> = {
  stale: 'In progress with no update for 3 days',
  underLogged: 'Working day with under 6h logged',
};

export const GROUP_TITLES: Record<InboxGroup, string> = {
  ask: 'Asks first',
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
