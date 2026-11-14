// Waiting on a quiet person (Inbox's Quiet reviewer): an issue waits on
// someone when it is in review with them (a review status, assigned to
// someone other than you), or when an open blocker of it is theirs. They
// are quiet when the record shows no Jira activity of theirs (comments,
// transitions, edits) and no commit for N working days. Activity only:
// nothing here knows whether a person is away, and nothing says so.
// Pure: rules, the Inbox panel and MCP read it the same way.

import { workingDaysBetween, type WorkCalendar } from './calendar';
import type { Person, StatusCategory } from './data/models';
import type { Evidence } from './evidence';
import { statusKind } from './workflow';
import type { PersonCommits } from './code-authors';

/** What the record holds of a person's last activity, epoch ms each. */
export interface PersonActivity {
  comment?: number;
  transition?: number;
  edit?: number;
  commit?: number;
}

/** An issue as waiting reads it. */
export interface WaitingIssue {
  key: string;
  summary: string;
  status: { name: string; category: StatusCategory };
  assignee?: Person;
  /** Open issues blocking it, by key. */
  blockedBy?: string[];
  /** Open issues it blocks, by key. */
  blocks?: string[];
  fixVersions?: string[];
}

/** One of its changes: when it moved, and to whom it was assigned. */
export interface WaitingEvent {
  type: string;
  at: number;
  /** A status change's new status name. */
  to?: string;
  /** An assignee change's new assignee. */
  toId?: string;
  field?: string;
}

export interface WaitingInput {
  issue: WaitingIssue;
  /** The user's account id. */
  me: string | null;
  /** Its blockers and what it blocks, as stored. */
  others: ReadonlyMap<string, WaitingIssue>;
  /** Its own changes, for when the review was asked. */
  events: readonly WaitingEvent[];
  /** Each person's last activity, by account id. */
  activity: (personId: string) => PersonActivity;
  calendar: WorkCalendar;
  now: number;
}

export interface WaitingOn {
  /** Whom it waits on. */
  person: Person;
  /** In review with them, or a blocker of it is theirs. */
  why: 'review' | 'blocker';
  /** The issue in review, or the blocker that's theirs. */
  issue: { key: string; summary: string };
  /** Open issues the issue in review blocks (Blocks what). */
  blocks: {
    key: string;
    summary: string;
    mine: boolean;
    fixVersions: string[];
  }[];
  /** When they were asked: it moved into review or to them, whichever is later. */
  askedAt?: number;
  last: PersonActivity;
  /** Whole working days since their last activity (else since asked). */
  quietDays: number;
  /** Who else committed to its code (filled by the panel's query). */
  others?: PersonCommits[];
  evidence: Evidence[];
}

const newest = (activity: PersonActivity) =>
  Math.max(
    0,
    ...[
      activity.comment,
      activity.transition,
      activity.edit,
      activity.commit,
    ].filter((at): at is number => at !== undefined),
  );

const isOpen = (issue: WaitingIssue | undefined): issue is WaitingIssue =>
  !!issue && issue.status.category !== 'done';

/** When the review was asked of `person`: the later of moving into review and assigning them. */
function askedAt(input: WaitingInput, person: string) {
  const status = input.issue.status.name;
  const times = input.events
    .filter(
      (event) =>
        (event.type === 'status' && event.to === status) ||
        ((event.type === 'assigned' ||
          (event.type === 'field' && event.field === 'assignee')) &&
          event.toId === person),
    )
    .map((event) => event.at);
  return times.length > 0 ? Math.max(...times) : undefined;
}

/** How quiet someone has been: whole working days since their last activity, else since `from`. */
export function quietDays(
  activity: PersonActivity,
  from: number | undefined,
  calendar: WorkCalendar,
  now: number,
): number | null {
  const since = newest(activity) || from;
  if (!since) return null;
  return Math.floor(workingDaysBetween(since, now, calendar));
}

/**
 * Whom an issue waits on, and how quiet they've been; null when it waits
 * on nobody the record knows, or on you.
 */
export function waitingOn(input: WaitingInput): WaitingOn | null {
  const { issue, me, others, calendar, now } = input;
  const assignee = issue.assignee;
  const inReview =
    issue.status.category !== 'done' &&
    statusKind({ id: '', ...issue.status }) === 'inReview' &&
    !!assignee &&
    assignee.id !== me;
  // In review with them: the issue itself; else its quietest blocker's owner.
  let found: {
    person: Person;
    why: WaitingOn['why'];
    on: WaitingIssue;
    askedAt?: number;
    quiet: number;
  } | null = null;
  if (inReview) {
    const asked = askedAt(input, assignee.id);
    const quiet = quietDays(input.activity(assignee.id), asked, calendar, now);
    if (quiet !== null)
      found = {
        person: assignee,
        why: 'review',
        on: issue,
        askedAt: asked,
        quiet,
      };
  } else {
    for (const key of issue.blockedBy ?? []) {
      const blocker = others.get(key);
      const owner = blocker?.assignee;
      if (!isOpen(blocker) || !owner || owner.id === me) continue;
      const quiet = quietDays(
        input.activity(owner.id),
        undefined,
        calendar,
        now,
      );
      if (quiet === null || (found && found.quiet >= quiet)) continue;
      found = { person: owner, why: 'blocker', on: blocker, quiet };
    }
  }
  if (!found) return null;
  const { person, why, on, quiet } = found;
  const last = input.activity(person.id);
  const blocks = (why === 'review' ? (issue.blocks ?? []) : [issue.key])
    .map((key) => (key === issue.key ? issue : others.get(key)))
    .filter(isOpen)
    .map((one) => ({
      key: one.key,
      summary: one.summary,
      mine: !!me && one.assignee?.id === me,
      fixVersions: one.fixVersions ?? [],
    }));
  const evidence: Evidence[] = [
    {
      text:
        why === 'review'
          ? `${on.key} is ${on.status.name}, assigned to ${person.name}.`
          : `${on.key}, which blocks ${issue.key}, is ${person.name}’s and not done.`,
      keys: [on.key],
      people: [person.id],
    },
    {
      text: lastActivityText(person, last),
      people: [person.id],
    },
  ];
  return {
    person,
    why,
    issue: { key: on.key, summary: on.summary },
    blocks,
    ...(found.askedAt !== undefined ? { askedAt: found.askedAt } : {}),
    last,
    quietDays: quiet,
    evidence,
  };
}

const shortDate = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

/** "Ana Pop’s last: Jira comment Mon 9 Nov · commit Fri 6 Nov". */
export function lastActivityText(person: Person, last: PersonActivity) {
  const parts = [
    last.comment !== undefined && `Jira comment ${shortDate(last.comment)}`,
    last.transition !== undefined && `transition ${shortDate(last.transition)}`,
    last.edit !== undefined && `edit ${shortDate(last.edit)}`,
    last.commit !== undefined && `commit ${shortDate(last.commit)}`,
  ].filter((part): part is string => !!part);
  return parts.length > 0
    ? `${person.name}’s last: ${parts.join(' · ')}.`
    : `Nothing of ${person.name}’s in the record.`;
}

export { shortDate as waitingDate };

/** The Inbox reason: "Waiting on Ana Pop, quiet for 4 working days". */
export const waitingReason = (
  waiting: Pick<WaitingOn, 'person' | 'quietDays'>,
) =>
  `Waiting on ${waiting.person.name}, quiet for ${waiting.quietDays} working ${
    waiting.quietDays === 1 ? 'day' : 'days'
  }`;

/** What Who else knows says beside a candidate: "12 commits to webhooks/sign.ts". */
export const knowsText = (one: PersonCommits) =>
  one.topFile
    ? `${one.commits} ${one.commits === 1 ? 'commit' : 'commits'}, most to ${one.topFile}`
    : `${one.commits} ${one.commits === 1 ? 'commit' : 'commits'}`;

/** The note under the facts: activity only. */
export const ACTIVITY_ONLY =
  'Activity only: Relay reads comments, transitions, edits and commits. It doesn’t know whether anyone is away.';
