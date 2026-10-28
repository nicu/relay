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
import type {
  ActionValue,
  Analysis,
  ToneValue,
  UrgencyValue,
  Vocabulary,
} from '../../shared/analysis';
import type { MailAddress } from '../../shared/mail';
import type { StoredEvent } from '../db/inbox';
import { adfText, isEmptyField } from '../../shared/adf';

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
}

/** A message's envelope as intake rules see it (docs/plans/email.md › Intake rules). */
export interface EnvelopeFacts {
  folder: string;
  from?: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  subject: string;
}

/** An envelope's facts: what intake rules may look at, and nothing more. */
export const envelopeFacts = (envelope: EnvelopeFacts): EnvelopeFacts => ({
  folder: envelope.folder,
  ...(envelope.from ? { from: envelope.from } : {}),
  to: envelope.to,
  cc: envelope.cc,
  subject: envelope.subject,
});

/**
 * What the analyzer read in a text, as rules see it (docs/plans/text-
 * analysis.md › Where it's used): values, never the words; the evidence
 * stays with the analysis, for _Why is this here?_.
 */
export interface TextFacts {
  actionRequired: ActionValue;
  urgency: UrgencyValue;
  tone: ToneValue;
  /** YYYY-MM-DD, local. */
  due?: string;
  /**
   * What it's about, tiers 1 and 2 (tier 3 is only a suggestion): issue
   * and epic keys, component, label and version names.
   */
  references: string[];
}

/** An analysis's facts; names looked up in the vocabulary it was made with. */
export function textFacts(
  analysis: Analysis,
  vocabulary?: Pick<Vocabulary, 'components' | 'labels' | 'versions'>,
): TextFacts {
  const names = new Map(
    [
      ...(vocabulary?.components ?? []),
      ...(vocabulary?.labels ?? []),
      ...(vocabulary?.versions ?? []),
    ].map((n) => [n.id, n.name]),
  );
  const references = analysis.references
    .filter((r) => r.tier < 3)
    .map((r) =>
      r.kind === 'issue' || r.kind === 'epic'
        ? r.id
        : (names.get(r.id) ?? r.id),
    );
  return {
    actionRequired: analysis.actionRequired.value,
    urgency: analysis.urgency.value,
    tone: analysis.tone.value,
    ...(analysis.due ? { due: analysis.due.day } : {}),
    references: [...new Set(references)],
  };
}

/** An analysed message as message rules see it: its envelope, its text, its thread. */
export interface MessageFacts {
  mail: EnvelopeFacts;
  text: TextFacts;
  /** Issues the thread is linked to (tier 1, or confirmed). */
  linkedIssues: string[];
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
