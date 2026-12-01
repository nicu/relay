// Standup notes from the user's activity (docs/plans/standup.md): what they
// did on the last working day, what they have going today, and what blocks
// them. No model: the timesheet drafts' reading of a day (weights, repeats
// fading, exclusions, carry-over), so a standup and the day's drafts agree.
// Pure and deterministic: the same date and data give the same notes.

import {
  ACTIVITY_NOUNS,
  type ActivityKind,
  type ActivitySignal,
} from './activity';
import { addDays, isoDate, parseIsoDate } from './calendar';
import type { Issue, IssueStatus } from './data/models';
import { formatDay, formatDuration, formatWeekday, plural } from './format';
import {
  CARRY_DAYS,
  carriableOn,
  carryTo,
  DEFAULT_DRAFT_RULES,
  draftKindLabel,
  evidenceKinds,
  isExcluded,
  type DraftEvidence,
  type DraftRules,
  type IssueDay,
} from './timesheet';
import { columnOf, EPIC_COLUMNS, statusKind } from './workflow';

/** What a standup reads of an issue. */
export type StandupIssue = Pick<
  Issue,
  | 'key'
  | 'summary'
  | 'status'
  | 'assigneeId'
  | 'updatedAt'
  | 'blockedBy'
  | 'blocks'
> &
  Partial<Pick<Issue, 'type'>>;

export interface StandupInput {
  /** The standup's day (YYYY-MM-DD). */
  date: string;
  isWorkingDay: (day: string) => boolean;
  /**
   * The user's signals from `CARRY_DAYS` before the previous working day
   * through `date`, this site's issues only.
   */
  signals: readonly ActivitySignal[];
  /** The issues the signals name, and the user's open ones. */
  issues: readonly StandupIssue[];
  /** The signed-in user's account id. */
  me: string | null;
  /** Weights, ignored fields and excluded issues (`DEFAULT_DRAFT_RULES`). */
  rules?: DraftRules;
}

/**
 * What a line's issue saw, as one thing (docs/plans/standup.md › One
 * activity): however many signals it took, they mean one of these.
 */
export type StandupActivity =
  | 'finished'
  | 'closed'
  | 'worked'
  | 'raised'
  | 'handedOff'
  | 'started'
  | 'discussed'
  | 'updated'
  | 'inProgress'
  | 'blocked';

/** Each activity in a few words: a row's label, the Copy text's lead. */
export const ACTIVITY_LABELS: Record<StandupActivity, string> = {
  finished: 'Finished',
  closed: 'Closed',
  worked: 'Worked on',
  raised: 'Raised',
  handedOff: 'Handed off',
  started: 'Started',
  discussed: 'Discussed',
  updated: 'Updated',
  inProgress: 'In progress',
  blocked: 'Blocked',
};

/**
 * A day's signals on an issue as one activity, the first that fits:
 * moved to Done (Finished with work on it, else Closed: won't do, no longer
 * valid, done elsewhere); commits or time logged (Worked on); created it
 * (Raised, a hand-off and edits with it); assigned it to someone else
 * (Handed off); status moves (Started when it now sits in plain In
 * progress, else Worked on); comments (Discussed); assigned to you
 * (Started); field changes alone (Updated).
 */
export function activityOf(
  evidence: readonly DraftEvidence[],
  done: boolean,
  status: IssueStatus | undefined,
): StandupActivity {
  const has = (kind: ActivityKind) => evidence.some((e) => e.kind === kind);
  const work = has('commit') || has('worklog');
  if (done) return work ? 'finished' : 'closed';
  if (work) return 'worked';
  if (has('created')) return 'raised';
  if (has('handoff')) return 'handedOff';
  if (has('status'))
    return status && statusKind(status) === 'inProgress' ? 'started' : 'worked';
  if (has('comment')) return 'discussed';
  if (has('assigned')) return 'started';
  return 'updated';
}

/** One issue in a section. */
export interface StandupLine {
  issueKey: string;
  /** What it saw, as one thing (`activityOf`). */
  activity: StandupActivity;
  summary: string;
  /** Its status, type and last update as stored, for drawing it as an issue row. */
  status?: IssueStatus;
  type?: string;
  updatedAt?: number;
  /** What happened, or where it stands: `2 commits on feature/PAY-12, 1 comment`. */
  said: string;
  /** Moved to Done on the day it's listed for. */
  done?: boolean;
  /** What it blocks that isn't done, by key: others wait on it. */
  blocks?: string[];
  /** Time logged on it that day. */
  seconds?: number;
  /** The signals behind it, oldest first (none for an issue only in progress). */
  evidence: DraftEvidence[];
}

export interface Standup {
  date: string;
  /** The last working day before `date` (within `CARRY_DAYS`). */
  previous: string | null;
  yesterday: StandupLine[];
  /** Yesterday's lines are an earlier day's, carried: `previous` had no signals. */
  carriedFrom?: string;
  today: StandupLine[];
  blockers: StandupLine[];
  /** Why there's nothing to say, when there isn't. */
  empty?: string;
}

/** A standup rule's match (`standup:2026-11-09`): the day its Inbox item is for. */
export const STANDUP_SUBJECT = 'standup:';

/** `4 yesterday, 3 today, 1 blocker`: how much a standup says. */
export function standupCounts(standup: Standup): string {
  const blockers = standup.blockers.length;
  return [
    `${standup.yesterday.length} done before`,
    `${standup.today.length} today`,
    `${plural(blockers, 'blocker')}`,
  ].join(', ');
}

/** The last working day before `date`, looking back at most `CARRY_DAYS`. */
export function previousWorkingDay(
  date: string,
  isWorkingDay: (day: string) => boolean,
): string | null {
  for (let back = 1; back <= CARRY_DAYS; back++) {
    const day = addDays(date, -back);
    if (isWorkingDay(day)) return day;
  }
  return null;
}

/** `2 commits`, `1 comment`. */
const countOf = (kind: ActivityKind, n: number) =>
  `${n} ${ACTIVITY_NOUNS[kind][n === 1 ? 0 : 1]}`;

/**
 * What a day's signals say, as a standup reads: where it moved (not when
 * Done says it), then commits, comments, created; worklogs are the line's
 * time. Hand-offs, assignments and field changes stay in its signals,
 * unless they're all there is.
 */
function saidOf(evidence: readonly DraftEvidence[], done: boolean) {
  const of = (kind: ActivityKind) => evidence.filter((e) => e.kind === kind);
  const parts: string[] = [];
  const moved = of('status')
    .sort((a, b) => a.at - b.at)
    .at(-1)
    ?.label.split(' → ')
    .at(-1);
  if (moved && !done) parts.push(`Moved to ${moved}`);
  for (const kind of ['commit', 'comment'] as const) {
    const n = of(kind).length;
    if (n > 0) parts.push(countOf(kind, n));
  }
  if (of('created').length > 0) parts.push('Created');
  if (parts.length > 0 || done) return parts.join(', ');
  return evidenceKinds(evidence.filter((e) => e.kind !== 'worklog'))
    .map(draftKindLabel)
    .join(', ');
}

const loggedIn = (evidence: readonly DraftEvidence[], day: string) =>
  evidence
    .filter((e) => e.kind === 'worklog' && isoDate(new Date(e.at)) === day)
    .reduce((sum, e) => sum + e.weight * 3600, 0);

/** The user's issue, not done. */
const openOf = (issue: StandupIssue | undefined, me: string | null) =>
  !!issue &&
  !!me &&
  issue.assigneeId === me &&
  issue.status.category !== 'done';

/** Why an open issue is blocked, or null: blocked by an open issue, or in a Blocked status. */
function blockedBy(issue: StandupIssue): string | null {
  if (issue.blockedBy?.length)
    return `Blocked by ${issue.blockedBy.join(', ')}`;
  if (columnOf(issue.status, EPIC_COLUMNS)?.id === 'blocked')
    return `In ${issue.status.name}`;
  return null;
}

/** The standup for `input.date`. */
export function planStandup(input: StandupInput): Standup {
  const rules = input.rules ?? DEFAULT_DRAFT_RULES;
  const byKey = new Map(input.issues.map((issue) => [issue.key, issue]));
  /** A line's issue: its key, and its summary, status and type as stored. */
  const named = (key: string) => {
    const issue = byKey.get(key);
    return {
      issueKey: key,
      summary: issue?.summary ?? '',
      ...(issue ? { status: issue.status, updatedAt: issue.updatedAt } : {}),
      ...(issue?.type ? { type: issue.type } : {}),
      // Not when it's done: it blocks nobody any more.
      ...(issue?.blocks?.length && issue.status.category !== 'done'
        ? { blocks: issue.blocks }
        : {}),
    };
  };
  const previous = previousWorkingDay(input.date, input.isWorkingDay);

  // Yesterday: the previous working day's issues, read as drafts read a day.
  const lineOf = (issue: IssueDay, day: string): StandupLine => {
    const evidence = [...issue.evidence].sort((a, b) => a.at - b.at);
    const done =
      byKey.get(issue.key)?.status.category === 'done' &&
      evidence.some((e) => e.kind === 'status');
    const seconds = Math.round(loggedIn(evidence, day));
    return {
      ...named(issue.key),
      activity: activityOf(evidence, done, byKey.get(issue.key)?.status),
      said: saidOf(evidence, done),
      ...(done ? { done } : {}),
      ...(seconds > 0 ? { seconds } : {}),
      evidence,
    };
  };
  const ranked = (issues: IssueDay[]) =>
    [...issues].sort((a, b) => b.weight - a.weight || a.first - b.first);
  const doneFirst = (lines: StandupLine[]) =>
    lines.filter((l) => l.done).concat(lines.filter((l) => !l.done));

  let yesterday: StandupLine[] = [];
  let carriedFrom: string | undefined;
  if (previous) {
    const own = carriableOn(previous, input.signals, rules);
    if (own.length > 0) {
      yesterday = doneFirst(ranked(own).map((i) => lineOf(i, previous)));
    } else {
      const history: { day: string; issues: IssueDay[] }[] = [];
      for (
        let day = addDays(previous, -CARRY_DAYS);
        day < previous;
        day = addDays(day, 1)
      ) {
        const issues = carriableOn(day, input.signals, rules);
        if (issues.length > 0) history.push({ day, issues });
      }
      const carried = carryTo(previous, history, (key) =>
        openOf(byKey.get(key), input.me),
      );
      if (carried.length > 0) {
        const from = isoDate(new Date(carried[0].evidence[0].at));
        carriedFrom = from;
        const days = history.find((h) => h.day === from)?.issues ?? [];
        const keys = new Set(carried.map((c) => c.key));
        yesterday = ranked(days.filter((i) => keys.has(i.key))).map((i) =>
          lineOf(i, from),
        );
      }
    }
  }

  // Blockers: the user's open issues waiting on something, oldest first.
  const mine = input.issues.filter((issue) => openOf(issue, input.me));
  const blockers = mine
    .flatMap((issue) => {
      const why = blockedBy(issue);
      return why ? [{ issue, why }] : [];
    })
    .sort((a, b) => a.issue.updatedAt - b.issue.updatedAt)
    .map(({ issue, why }) => ({
      ...named(issue.key),
      activity: 'blocked' as const,
      said: why,
      evidence: [],
    }));
  const blocked = new Set(blockers.map((b) => b.issueKey));

  // Today: what was carried on from yesterday, what moved today so far, then
  // the user's other issues in progress; done and blocked ones aren't.
  const touched = new Map(
    carriableOn(input.date, input.signals, rules).map((i) => [i.key, i]),
  );
  const order = [
    ...yesterday.map((l) => l.issueKey),
    ...[...touched.values()]
      .sort((a, b) => a.first - b.first)
      .map((i) => i.key),
    ...mine
      .filter((issue) => issue.status.category === 'indeterminate')
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((issue) => issue.key),
  ];
  const seen = new Set<string>();
  const today: StandupLine[] = [];
  for (const key of order) {
    if (seen.has(key)) continue;
    seen.add(key);
    const issue = byKey.get(key);
    if (blocked.has(key) || isExcluded(key, rules)) continue;
    if (!issue || issue.status.category === 'done') continue;
    const signals = touched.get(key);
    const ongoing = openOf(issue, input.me) && issue.status.category !== 'new';
    if (!signals && !ongoing) continue;
    // Not done, so a line of today's signals is never marked Done.
    today.push(
      signals
        ? lineOf(signals, input.date)
        : {
            ...named(key),
            activity: 'inProgress',
            said: issue.status.name,
            evidence: [],
          },
    );
  }

  const standup: Standup = {
    date: input.date,
    previous,
    yesterday,
    ...(carriedFrom ? { carriedFrom } : {}),
    today,
    blockers,
  };
  if (yesterday.length === 0 && today.length === 0 && blockers.length === 0)
    standup.empty = emptyReason(input, rules);
  return standup;
}

/** `No activity since Thu 25 Jun`, or in the last 14 days. */
function emptyReason(input: StandupInput, rules: DraftRules) {
  for (let back = 1; back <= CARRY_DAYS; back++) {
    const day = addDays(input.date, -back);
    if (carriableOn(day, input.signals, rules).length > 0)
      return `No activity since ${formatDay(parseIsoDate(day))}`;
  }
  return `No activity in the last ${CARRY_DAYS} days`;
}

/** Yesterday's heading: `Yesterday`, `Friday` after a weekend, `Thu 25 Jun` further back. */
export function yesterdayTitle(standup: Standup): string {
  const day = standup.carriedFrom ?? standup.previous;
  if (!day) return 'Yesterday';
  if (day === addDays(standup.date, -1)) return 'Yesterday';
  if (day >= addDays(standup.date, -6))
    return formatWeekday(parseIsoDate(day), { long: true });
  return formatDay(parseIsoDate(day));
}

/** A standup's sections, in the order they're read. */
export type StandupSection = 'yesterday' | 'today' | 'blockers';

export const SECTION_TITLES: Record<
  Exclude<StandupSection, 'yesterday'>,
  string
> = { today: 'Today', blockers: 'Blockers' };

/**
 * Where each issue shows when it's drawn once (a list or a board, filtered
 * and grouped): Blockers, else Yesterday, else Today, with that section's
 * line. The Copy text keeps every section's lines, an issue in two.
 */
export function standupPlaces(
  standup: Standup,
): Map<string, { section: StandupSection; line: StandupLine }> {
  const places = new Map<
    string,
    { section: StandupSection; line: StandupLine }
  >();
  for (const section of ['blockers', 'yesterday', 'today'] as const)
    for (const line of standup[section])
      if (!places.has(line.issueKey))
        places.set(line.issueKey, { section, line });
  return places;
}

/**
 * A line as text: `Worked on: PAY-12 Fix login · 2h`, `Blocked: PAY-3 Sync
 * (Blocked by PAY-40)`, `In progress: PAY-7 Export · blocks PAY-9`.
 */
export function standupLineText(line: StandupLine): string {
  const title = line.summary
    ? `${line.issueKey} ${line.summary}`
    : line.issueKey;
  // A blocker says by what; the rest only what happened.
  const why = line.activity === 'blocked' && line.said ? ` (${line.said})` : '';
  const time = line.seconds ? ` · ${formatDuration(line.seconds)}` : '';
  const blocks = line.blocks?.length
    ? ` · blocks ${line.blocks.join(', ')}`
    : '';
  return `${ACTIVITY_LABELS[line.activity]}: ${title}${why}${time}${blocks}`;
}

/** The standup as Markdown, for copying, MCP and plugins. */
export function standupMarkdown(standup: Standup): string {
  const section = (title: string, lines: StandupLine[]) =>
    [
      `**${title}**`,
      ...(lines.length > 0
        ? lines.map((line) => `- ${standupLineText(line)}`)
        : ['- None']),
    ].join('\n');
  if (standup.empty) return standup.empty;
  const carried = standup.carriedFrom
    ? ` (carried from ${formatDay(parseIsoDate(standup.carriedFrom))})`
    : '';
  return [
    section(`${yesterdayTitle(standup)}${carried}`, standup.yesterday),
    section('Today', standup.today),
    section('Blockers', standup.blockers),
  ].join('\n\n');
}

/**
 * What Standup's rail shows (docs/plans/screen-rework.md › Phase 1): the
 * signals of `issueKey`, the selected row, on the day its line is about
 * (the previous working day, or the day carried from, for a Yesterday
 * line; the standup's date for a Today one; a Blockers row's latest day
 * with signals, `latestDay`, none on or before the date: the date). With
 * no row selected, or one the standup doesn't hold, the whole day the
 * standup looks back at.
 */
export function standupRailFocus(
  standup: Standup,
  issueKey: string | null,
  latestDay: (issueKey: string, onOrBefore: string) => string | null,
): { day: string; issueKey: string | null } {
  const lookedBack = standup.carriedFrom ?? standup.previous ?? standup.date;
  const place = issueKey ? standupPlaces(standup).get(issueKey) : undefined;
  if (!issueKey || !place) return { day: lookedBack, issueKey: null };
  if (place.section === 'yesterday') return { day: lookedBack, issueKey };
  if (place.section === 'today') return { day: standup.date, issueKey };
  return {
    day: latestDay(issueKey, standup.date) ?? standup.date,
    issueKey,
  };
}
