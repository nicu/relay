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

/**
 * The part after the actor's name: "changed status: In QA → Failed QA".
 * `issueType` names the issue in "created this bug…" (else "issue").
 */
export function eventText(event: InboxEvent, issueType?: string) {
  switch (event.type) {
    case 'status':
      return `changed status: ${event.from ?? '?'} → ${event.to ?? '?'}`;
    case 'comment':
      return 'commented';
    case 'mention':
      return 'mentioned you in a comment';
    case 'assigned':
      return 'assigned this to you';
    case 'created':
      return `created this ${issueType?.trim().toLowerCase() || 'issue'} and assigned it to you`;
    case 'link':
      return `moved linked issue ${event.linkedKey ?? ''}: ${event.from ?? '?'} → ${event.to ?? '?'}`;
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
    case 'noTestSteps':
      return `Test steps field is empty, status is ${check.status ?? ''}`;
  }
}

/** The rule's name, as shown on the detail panel ("Check: …"). */
export const CHECK_RULES: Record<InboxCheck['rule'], string> = {
  stale: 'In progress with no update for 3 days',
  underLogged: 'Working day with under 6h logged',
  noTestSteps: 'In review with no test steps',
};

export const GROUP_TITLES: Record<InboxGroup, string> = {
  status: 'Status changes',
  comment: 'Comments and mentions',
  assign: 'Assigned to you',
  link: 'Linked issues',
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
