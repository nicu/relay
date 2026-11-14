// What rules see: issues, events and workdays reduced to plain facts. The
// only place that reads Jira payloads (`raw`) for rule conditions.

import {
  addDays,
  dayStart,
  isoDate,
  isWorkingDay,
  workingHoursPerDay,
  type WorkCalendar,
} from '../../shared/calendar';
import type { Issue, IssueStatus, Worklog } from '../../shared/data/models';
import type { Preferences } from '../../shared/settings';
import type { Standup } from '../../shared/standup';
import type { IssueEvidence as GitEvidence } from '../../shared/release-readiness';
import type { StoredEvent } from '../db/inbox';
import { adfText, isEmptyField } from '../../shared/adf';
import type { Blocker } from '../../shared/blocker-evidence';
import {
  bounceBack,
  isDoneName,
  type StatusMove,
} from '../../shared/bug-evidence';
import { isBlocksType } from '../../shared/issue-relations';
import type { IssueEvidence } from '../../shared/rules/evidence';

export interface IssueFacts {
  key: string;
  summary: string;
  projectKey: string;
  status: IssueStatus;
  issueType: string;
  epicKey?: string;
  epicSummary?: string;
  assigneeId?: string;
  reporterId?: string;
  watching: boolean;
  labels: string[];
  priority?: string;
  fixVersions: string[];
  components: string[];
  updatedAt: number;
  /** `unknown` when the site has no testing instructions field. */
  testInstructions: 'filled' | 'unfilled' | 'unknown';
  /**
   * What evidence conditions read (Bounce-back, Blocker done, Waiting on
   * another team): its stored status moves and its blockers. Absent: none
   * read (no condition holds on it).
   */
  evidence?: IssueEvidence;
  /**
   * The closed issues it may be a regression of (product knowledge's
   * evidence, `possibleRegressions`); none known when not read.
   */
  regressionOf?: string[];
  /** Whom it waits on and how quiet they've been (shared/waiting.ts). */
  waiting?: { name: string; quietDays: number };
  /** What git and the releases prove about it (release readiness); none: nothing. */
  git?: GitEvidence;
}

export interface DayFacts {
  /** ISO date. */
  day: string;
  loggedSeconds: number;
  /** A worked weekday that isn't a day off (Settings › Region). */
  workingDay: boolean;
  /** 1 = the last working day before today, 2 = the one before, ... (a non-working day shares the count of the next working day after it). */
  workingDaysAgo: number;
}

/**
 * The user's working week, as rules read it (Settings › Region): which days
 * are worked, and how many hours a working day is (working hours less the
 * break).
 */
export interface WorkContext {
  calendar: WorkCalendar;
  hoursPerDay: number;
  /** A day's standup notes, from what's stored (query `standup`): the standup action's. */
  standup?: (date: string) => Standup;
}

export const workContext = (
  prefs: Pick<
    Preferences,
    'workingDays' | 'daysOff' | 'workingHours' | 'breakMinutes'
  >,
): WorkContext => ({
  calendar: { workingDays: prefs.workingDays, daysOff: prefs.daysOff },
  hoursPerDay: workingHoursPerDay(prefs),
});

interface RawIssue {
  fields?: {
    reporter?: { accountId?: string } | null;
    labels?: string[];
    priority?: { name?: string } | null;
    fixVersions?: { name?: string }[];
    components?: { name?: string }[];
    watches?: { isWatching?: boolean };
    [field: string]: unknown;
  };
  changelog?: {
    total?: number;
    histories?: { items?: { fieldId?: string }[] }[];
  };
}

const names = (list: { name?: string }[] | undefined) =>
  (list ?? []).map((item) => item.name ?? '').filter(Boolean);

/**
 * The template text a testing instructions field starts with: the most
 * common value across issues, when at least three share it.
 */
export function learnTemplate(raws: unknown[], field: string | null) {
  if (!field) return null;
  const counts = new Map<string, number>();
  for (const raw of raws) {
    const value = (raw as RawIssue).fields?.[field];
    if (isEmptyField(value)) continue;
    const text = typeof value === 'string' ? value.trim() : adfText(value);
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  let best: string | null = null;
  let most = 2;
  for (const [text, count] of counts) {
    if (count > most) {
      best = text;
      most = count;
    }
  }
  return best;
}

export interface FactsContext {
  /** The testing instructions field id, if the site has one. */
  testField: string | null;
  /** Its learned template text. */
  template: string | null;
  /** Issue keys whose testing instructions field was edited (from stored events). */
  editedTests: Set<string>;
}

function testInstructions(
  key: string,
  raw: RawIssue,
  context: FactsContext,
): IssueFacts['testInstructions'] {
  const { testField, template } = context;
  if (!testField) return 'unknown';
  const value = raw.fields?.[testField];
  if (isEmptyField(value)) return 'unfilled';
  const text = typeof value === 'string' ? value.trim() : adfText(value);
  if (template && text === template) return 'unfilled';
  if (context.editedTests.has(key)) return 'filled';
  // Never edited since creation, if the changelog we have is complete.
  const changelog = raw.changelog;
  const histories = changelog?.histories;
  if (histories && (changelog?.total ?? 0) <= histories.length) {
    const edited = histories.some((h) =>
      (h.items ?? []).some((item) => item.fieldId === testField),
    );
    if (!edited) return 'unfilled';
  }
  return 'filled';
}

export function issueFacts(
  issue: Issue,
  raw: unknown,
  context: FactsContext,
): IssueFacts {
  const r = (raw ?? {}) as RawIssue;
  const fields = r.fields ?? {};
  return {
    key: issue.key,
    summary: issue.summary,
    projectKey: issue.projectKey,
    status: issue.status,
    issueType: issue.type,
    epicKey: issue.epic?.key,
    epicSummary: issue.epic?.summary,
    assigneeId: issue.assigneeId,
    reporterId: fields.reporter?.accountId,
    watching: fields.watches?.isWatching === true,
    labels: fields.labels ?? [],
    priority: fields.priority?.name,
    fixVersions: names(fields.fixVersions),
    components: names(fields.components),
    updatedAt: issue.updatedAt,
    testInstructions: testInstructions(issue.key, r, context),
  };
}

/** Issues whose testing instructions field shows up as edited in stored events. */
export function editedTestIssues(
  events: StoredEvent[],
  testField: string | null,
) {
  return new Set(
    testField
      ? events
          .filter((e) => e.type === 'field' && e.fieldId === testField)
          .map((e) => e.issueKey)
      : [],
  );
}

/**
 * The days before today whose worklogs are synced, newest first, up to
 * `count` working days back, by the user's calendar.
 */
export function dayFacts(input: {
  now: number;
  worklogs: Worklog[];
  syncedDays: Set<string>;
  count: number;
  calendar: WorkCalendar;
}): DayFacts[] {
  const days: DayFacts[] = [];
  let ago = 0;
  for (
    let day = addDays(isoDate(new Date(input.now)), -1), steps = 0;
    ago < input.count && steps < input.count * 7;
    day = addDays(day, -1), steps++
  ) {
    const working = isWorkingDay(day, input.calendar);
    if (working) ago++;
    if (!input.syncedDays.has(day)) continue;
    const from = dayStart(day);
    const to = dayStart(addDays(day, 1)); // 23 or 25 hours on DST days
    const loggedSeconds = input.worklogs
      .filter((w) => w.startedAt >= from && w.startedAt < to)
      .reduce((sum, w) => sum + w.seconds, 0);
    days.push({ day, loggedSeconds, workingDay: working, workingDaysAgo: ago });
  }
  return days;
}

interface RawLinks {
  fields?: {
    issuelinks?: {
      type?: { name?: string; inward?: string; outward?: string };
      inwardIssue?: {
        key?: string;
        fields?: { status?: { statusCategory?: { key?: string } } };
      };
    }[];
  };
}

/** How to read a status name, and what else is stored, for `issueEvidence`. */
export interface EvidenceContext {
  /** Status names to categories, as stored issues show them. */
  categories: ReadonlyMap<string, string>;
  /** Stored issues by key: a blocker's status as last read. */
  stored: ReadonlyMap<string, Issue>;
  /** How far back stored history reaches (Keep history for). */
  seenSince: number;
}

/**
 * Status names to categories, as these issues show them: what tells a
 * done status from one that isn't (`isDoneName`).
 */
export function statusCategories(issues: Iterable<Issue>) {
  const categories = new Map<string, string>();
  for (const issue of issues) {
    categories.set(issue.status.name.toLowerCase(), issue.status.category);
  }
  return categories;
}

/**
 * What evidence conditions read about an issue, from what's stored: its
 * status moves (its stored `status` events) and its blockers (its `is
 * blocked by` links in the payload, each one's status from its stored row
 * when there is one, and when it moved from the stored linked-issue moves).
 */
export function issueEvidence(
  issue: Issue,
  raw: unknown,
  events: readonly StoredEvent[],
  context: EvidenceContext,
): IssueEvidence {
  const isDone = (name: string | null | undefined) =>
    isDoneName(name, context.categories);
  const own = events.filter((event) => event.issueKey === issue.key);
  const moves: StatusMove[] = own
    .filter((event) => event.type === 'status')
    .map((event) => ({
      at: event.at,
      from: event.from ?? null,
      to: event.to ?? null,
    }));
  const blockers: Blocker[] = [];
  const seen = new Set<string>();
  for (const link of (raw as RawLinks | null)?.fields?.issuelinks ?? []) {
    const key = link.inwardIssue?.key;
    if (!key || !link.type || !isBlocksType(link.type) || seen.has(key)) {
      continue;
    }
    seen.add(key);
    const stored = context.stored.get(key);
    const category =
      stored?.status.category ??
      link.inwardIssue?.fields?.status?.statusCategory?.key;
    const linked = own
      .filter((event) => event.type === 'link' && event.linkedKey === key)
      .sort((a, b) => a.at - b.at);
    const doneMoves = linked.filter((event) => isDone(event.to));
    blockers.push({
      key,
      projectKey: key.slice(0, key.lastIndexOf('-')),
      done: category === 'done',
      ...(linked.length > 0 ? { movedAt: linked.at(-1)!.at } : {}),
      ...(doneMoves.length > 0 ? { doneAt: doneMoves.at(-1)!.at } : {}),
    });
  }
  return {
    bounce: bounceBack(issue.key, moves, isDone),
    blockers,
    seenSince: context.seenSince,
  };
}
