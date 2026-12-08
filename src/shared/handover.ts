// Handover before the user's own day off (the evidence mocks' board 5): on
// the last working day before one or more days off, which of the user's open
// issues others wait on, and why, from stored facts only (links, mentions,
// assignments, releases, Jira's Development panel); and a comment for
// each, prefilled from them, with a gap for what's left. Nothing is read from
// wording. Relay knows only the user's own days off, never a colleague's.
// Pure: the same input gives the same handover, wherever it's asked
// (My work, MCP's `handover`, the rules).

import {
  addDays,
  isDayOff,
  isWorkingDay,
  parseIsoDate,
  type WorkCalendar,
} from './calendar';
import type { Issue, IssueSummary, Person } from './data/models';
import type { Evidence } from './evidence';
import { formatDay, listed, plural } from './format';
import { isDraftIssueKey } from './new-issue';
import { statusKind } from './workflow';

/** The days the user is away: the first and last day off, and the day back. */
export interface Absence {
  /** The first day off after the last working day (ISO date). */
  start: string;
  /** The last day off before the day back. */
  end: string;
  /** The next working day. */
  back: string;
}

/** With no day off coming, a release due within this many days is a reason. */
const RELEASE_SOON_DAYS = 7;

/** How far ahead a day back is looked for: a long leave still ends. */
const LOOK_AHEAD_DAYS = 62;

/**
 * The absence that starts after `date` when `date` is the last working day
 * before one or more days off (Settings › Region's working days, the days
 * off and the calendar feed's); null otherwise. A weekend alone isn't one:
 * Friday before a Monday off is (off Mon, back Tue), Friday before a
 * plain weekend isn't.
 */
export function handoverAbsence(
  date: string,
  calendar: WorkCalendar,
): Absence | null {
  if (!isWorkingDay(date, calendar)) return null;
  let start: string | null = null;
  let end: string | null = null;
  let day = addDays(date, 1);
  for (
    let step = 0;
    step < LOOK_AHEAD_DAYS && !isWorkingDay(day, calendar);
    step++, day = addDays(day, 1)
  ) {
    if (!isDayOff(day, calendar.daysOff)) continue;
    start ??= day;
    end = day;
  }
  return start && end ? { start, end, back: day } : null;
}

/** Whether `date` is the last working day before a day off (the rule condition). */
export const isDayBeforeDayOff = (date: string, calendar: WorkCalendar) =>
  handoverAbsence(date, calendar) !== null;

/** How far back a mention still means someone waits. */
export const MENTION_DAYS = 14;

/** Why someone waits on an issue. */
export type HandoverReasonKind = 'blocks' | 'review' | 'mention' | 'release';

/** Strongest first: a person stuck beats a date. */
const REASON_ORDER: readonly HandoverReasonKind[] = [
  'blocks',
  'review',
  'mention',
  'release',
];

export type HandoverPerson = Pick<Person, 'id' | 'name'>;

export interface HandoverReason {
  kind: HandoverReasonKind;
  /** What a row says: `Blocks NW-226 (Tom Reyes)`. */
  label: string;
  /** Who waits, when it's a person (a release is no one). */
  person?: HandoverPerson;
  evidence: Evidence;
}

/** What Jira's Development panel and fix versions say of an issue's code. */
export interface HandoverCode {
  /** Its branch, as Jira's Development panel names it. */
  branch?: string;
  /** Whether its work is on the default branch; unknown: absent. */
  merged?: boolean;
  /** The releases it's in, with their dates. */
  releases?: { name: string; date: string | null; released: boolean }[];
}

/** One of the user's open issues, with who waits on it and its comment. */
export interface HandoverIssue extends Pick<
  IssueSummary,
  'key' | 'summary' | 'status' | 'type'
> {
  /** Empty: only the user waits on it. */
  reasons: HandoverReason[];
  /** What blocks it and isn't done, by key: for whoever picks it up. */
  blockedBy?: string[];
  /** Its branch, merge and releases, when known. */
  code?: HandoverCode;
  /** The comment, prefilled from the facts above, ending in a gap for what's left. */
  draft: string;
  /** Whom it could be handed to: the first person waiting. */
  reassignTo?: HandoverPerson;
}

export interface Handover {
  date: string;
  /** Null when `date` is no last working day before a day off. */
  absence: Absence | null;
  /** The user's open issues others wait on, strongest reason first. */
  waiting: HandoverIssue[];
  /** The rest of the user's open issues. */
  onlyYou: HandoverIssue[];
  /** Everyone waiting, each once, in the order they first wait. */
  people: HandoverPerson[];
}

/** A stored event on one of the user's issues, as the handover reads it. */
export interface HandoverEvent {
  issueKey: string;
  /**
   * `mention`: a verified @mention of the user; `comment`: a comment (the
   * user's own say when they last replied); `assigned`: the issue given to
   * the user.
   */
  kind: 'mention' | 'comment' | 'assigned';
  at: number;
  by?: HandoverPerson;
}

export interface HandoverInput {
  date: string;
  calendar: WorkCalendar;
  /** The user's account id. */
  me: string | null;
  /** The user's issues (My work): the open ones count. */
  issues: readonly Issue[];
  /** The issues theirs block, as stored. */
  blocked: readonly Issue[];
  events: readonly HandoverEvent[];
  /** By issue key. */
  code?: ReadonlyMap<string, HandoverCode>;
}

const day = (iso: string) => formatDay(parseIsoDate(iso));
/** `Fri 20 Nov`, or `Fri 20 Nov to Tue 24 Nov`. */
export function absenceSpan(absence: Absence) {
  return absence.start === absence.end
    ? day(absence.start)
    : `${day(absence.start)} to ${day(absence.end)}`;
}

const isOpenIssue = (issue: Issue) =>
  issue.status.category !== 'done' && !isDraftIssueKey(issue.key);

/** Why others wait on one issue: each a stored fact, none from wording. */
function reasonsFor(
  issue: Issue,
  input: HandoverInput,
  blocked: ReadonlyMap<string, Issue>,
  absence: Absence | null,
): HandoverReason[] {
  const { me } = input;
  const reasons: HandoverReason[] = [];
  const events = input.events.filter((event) => event.issueKey === issue.key);
  const isOther = (person?: HandoverPerson): person is HandoverPerson =>
    !!person && person.id !== me;

  // It blocks an open issue someone else holds.
  for (const key of issue.blocks ?? []) {
    const other = blocked.get(key);
    const holder = other?.assignee;
    if (!other || other.status.category === 'done' || !isOther(holder))
      continue;
    const person = { id: holder.id, name: holder.name };
    reasons.push({
      kind: 'blocks',
      label: `Blocks ${key} (${person.name})`,
      person,
      evidence: {
        text: `${issue.key} blocks ${key}, ${person.name}’s, still open`,
        keys: [issue.key, key],
        people: [person.name],
      },
    });
  }

  // The user was assigned it for review by someone else.
  if (statusKind(issue.status) === 'inReview') {
    const assigned = events
      .filter((event) => event.kind === 'assigned')
      .sort((a, b) => b.at - a.at)[0];
    if (assigned && isOther(assigned.by)) {
      const person = assigned.by;
      reasons.push({
        kind: 'review',
        label: `${person.name} asked your review`,
        person,
        evidence: {
          text: `${person.name} assigned it to you on ${formatDay(assigned.at)}; it’s ${issue.status.name}`,
          keys: [issue.key],
          people: [person.name],
        },
      });
    }
  }

  // Someone mentioned the user since the user last commented, in the last
  // `MENTION_DAYS`: an older one nobody chased isn't waiting any more.
  const mentionsFrom = parseIsoDate(
    addDays(input.date, -MENTION_DAYS),
  ).getTime();
  const lastReply = Math.max(
    -Infinity,
    ...events
      .filter((event) => event.kind === 'comment' && event.by?.id === me)
      .map((event) => event.at),
  );
  const latest = new Map<string, HandoverEvent & { by: HandoverPerson }>();
  for (const event of events) {
    if (event.kind !== 'mention' || event.at <= lastReply) continue;
    if (event.at < mentionsFrom) continue;
    if (!isOther(event.by)) continue;
    const seen = latest.get(event.by.id);
    if (!seen || seen.at < event.at)
      latest.set(event.by.id, { ...event, by: event.by });
  }
  for (const mention of [...latest.values()].sort((a, b) => a.at - b.at)) {
    const person = mention.by;
    if (reasons.some((reason) => reason.person?.id === person.id)) continue;
    reasons.push({
      kind: 'mention',
      label: `${person.name} mentioned you`,
      person,
      evidence: {
        text: `${person.name} mentioned you on ${formatDay(mention.at)}${
          Number.isFinite(lastReply)
            ? ', after your last comment'
            : '; you haven’t commented since'
        }`,
        keys: [issue.key],
        people: [person.name],
      },
    });
  }

  // A release it's in falls due while the user is away; with no day off
  // coming, within the next week (`RELEASE_SOON_DAYS`).
  const until = absence?.back ?? addDays(input.date, RELEASE_SOON_DAYS + 1);
  for (const release of input.code?.get(issue.key)?.releases ?? []) {
    if (release.released || !release.date) continue;
    if (release.date <= input.date || release.date >= until) continue;
    reasons.push({
      kind: 'release',
      label: `In ${release.name}, due ${day(release.date)}`,
      evidence: {
        text: `It’s in ${release.name}, due ${day(release.date)}${
          absence ? ', while you’re off' : ''
        }`,
        keys: [issue.key],
      },
    });
  }
  return reasons.sort(
    (a, b) => REASON_ORDER.indexOf(a.kind) - REASON_ORDER.indexOf(b.kind),
  );
}

/** What a reason says in the comment's Waiting line. */
function waitingText(reason: HandoverReason): string {
  switch (reason.kind) {
    case 'blocks':
      return `${reason.person!.name} (${reason.evidence.keys?.[1]} is blocked by this)`;
    case 'review':
      return `${reason.person!.name} (asked for the review)`;
    case 'mention':
      return `${reason.person!.name} (mentioned me)`;
    case 'release':
      return reason.label.replace(/^In /, '');
  }
}

/**
 * The comment for one issue: when the user is off, its branch and whether
 * it's merged, who waits, and a gap for what's left. Only what's known is said.
 */
export function handoverDraft(
  absence: Absence | null,
  reasons: readonly HandoverReason[],
  code: HandoverCode | undefined,
  blockedBy: readonly string[] = [],
): string {
  const lines: string[] = [];
  if (absence) {
    lines.push(`Off ${absenceSpan(absence)}, back ${day(absence.back)}.`);
  }
  const merged =
    code?.merged === true
      ? 'merged'
      : code?.merged === false
        ? 'not merged yet'
        : null;
  if (code?.branch) {
    lines.push(`Branch \`${code.branch}\`${merged ? `, ${merged}` : ''}.`);
  } else if (merged) {
    lines.push(`Its commits are ${merged}.`);
  }
  if (blockedBy.length > 0) {
    lines.push(`Blocked by ${listed([...blockedBy])}.`);
  }
  if (reasons.length > 0) {
    lines.push(`Waiting: ${listed(reasons.map(waitingText))}.`);
  }
  lines.push('Left: ');
  return lines.join(' ');
}

/** The handover for `date`: who waits on which of the user's open issues, and why. */
export function planHandover(input: HandoverInput): Handover {
  const absence = handoverAbsence(input.date, input.calendar);
  const blocked = new Map(input.blocked.map((issue) => [issue.key, issue]));
  const mine = input.issues.filter(
    (issue) =>
      isOpenIssue(issue) &&
      (input.me === null || !issue.assigneeId || issue.assigneeId === input.me),
  );
  const shaped = mine.map((issue, order): HandoverIssue & { order: number } => {
    const reasons = reasonsFor(issue, input, blocked, absence);
    const code = input.code?.get(issue.key);
    const person = reasons.find((reason) => reason.person)?.person;
    return {
      order,
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      type: issue.type,
      reasons,
      ...(issue.blockedBy?.length ? { blockedBy: issue.blockedBy } : {}),
      ...(code ? { code } : {}),
      draft: handoverDraft(absence, reasons, code, issue.blockedBy),
      ...(person ? { reassignTo: person } : {}),
    };
  });
  const rank = (item: HandoverIssue) =>
    REASON_ORDER.indexOf(item.reasons[0].kind);
  const strip = ({
    order: _order,
    ...item
  }: HandoverIssue & { order: number }) => item;
  const waiting = shaped
    .filter((item) => item.reasons.length > 0)
    .sort((a, b) => rank(a) - rank(b) || a.order - b.order);
  const people = new Map<string, HandoverPerson>();
  for (const item of waiting)
    for (const reason of item.reasons)
      if (reason.person && !people.has(reason.person.id))
        people.set(reason.person.id, reason.person);
  return {
    date: input.date,
    absence,
    waiting: waiting.map(strip),
    onlyYou: shaped.filter((item) => item.reasons.length === 0).map(strip),
    people: [...people.values()],
  };
}

/**
 * My work's notice: `You're off tomorrow (Fri 20 Nov). 3 people are waiting
 * on you.` Null when the user isn't off after `handover.date`.
 */
export function handoverNotice(handover: Handover): string | null {
  const { absence } = handover;
  if (!absence) return null;
  return `${offWhen(absence, handover.date)} ${whoWaits(handover)}`;
}

/** `You’re off tomorrow (Fri 20 Nov).`, else `You’re off from …`. */
const offWhen = (absence: Absence, date: string) =>
  absence.start === addDays(date, 1)
    ? `You’re off tomorrow (${absenceSpan(absence)}).`
    : `You’re off from ${absenceSpan(absence)}.`;

/**
 * My work's notice on the last working day before a day off (`You’re off
 * tomorrow (Fri 20 Nov).`), from the calendar alone: no issue is read for
 * it. Null on any other day; the handover itself is there any day.
 */
export function dayOffNotice(
  date: string,
  calendar: WorkCalendar,
): string | null {
  const absence = handoverAbsence(date, calendar);
  return absence ? offWhen(absence, date) : null;
}

/**
 * My work's notice when an open issue of yours blocks someone else's:
 * `NW-204 blocks NW-212.`, else `2 of your issues block others: NW-204,
 * NW-118.` Null when none does.
 */
export function blockingNotice(
  open: readonly { key: string; blocks?: readonly string[] }[],
): string | null {
  const blocking = open.filter((issue) => (issue.blocks?.length ?? 0) > 0);
  if (blocking.length === 0) return null;
  if (blocking.length === 1) {
    const [issue] = blocking;
    return `${issue.key} blocks ${(issue.blocks ?? []).join(', ')}.`;
  }
  return `${blocking.length} of your issues block others: ${blocking
    .map((issue) => issue.key)
    .join(', ')}.`;
}

/** Who waits, as the notice says it. */
function whoWaits(handover: Handover) {
  const people = handover.people.length;
  const issues = handover.waiting.length;
  if (people > 0)
    return `${plural(people, 'person is', 'people are')} waiting on you.`;
  if (issues > 0)
    return `${issues} of your issues ${issues === 1 ? 'is' : 'are'} due while you’re off.`;
  return 'Nobody is waiting on you.';
}

/** A row's pill: its strongest reason, and how many more. */
export function handoverTagLabel(item: HandoverIssue): string | null {
  const [first, ...rest] = item.reasons;
  if (!first) return null;
  return rest.length > 0 ? `${first.label} +${rest.length}` : first.label;
}

/** One comment to post: the issue and its text. */
export interface HandoverComment {
  key: string;
  body: string;
}

/**
 * Every comment as one message (Copy as one message), each under its
 * issue's key and summary.
 */
export function handoverMessage(
  comments: readonly HandoverComment[],
  summaries: ReadonlyMap<string, string> = new Map(),
): string {
  return comments
    .map(({ key, body }) => {
      const summary = summaries.get(key);
      return `**${key}${summary ? ` ${summary}` : ''}**\n${body.trim()}`;
    })
    .join('\n\n');
}

/** The comments a handover posts by default: the waiting issues' drafts. */
export const defaultHandoverComments = (
  handover: Handover,
): HandoverComment[] =>
  handover.waiting.map((item) => ({ key: item.key, body: item.draft }));
