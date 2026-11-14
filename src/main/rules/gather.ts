// Gathers what rules look at from local data: issues as facts, stored
// events, workdays, what already holds, and what Inbox is built from. Reads
// only.

import {
  addDays,
  isoDate,
  startOfWeek,
  type WorkCalendar,
} from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import { RULE_SCOPE } from '../../shared/data/queries';
import type { ProjectStatuses } from '../../shared/data/rules';
import { topics } from '../../shared/data/topics';
import type { Preferences } from '../../shared/settings';
import type { Standup } from '../../shared/standup';
import type { IssueEvidence as GitEvidence } from '../../shared/release-readiness';
import type { InboxInputs } from '../data/inbox';
import type { InboxRepository, StoredEvent } from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { RulesRepository } from '../db/rules';
import type { SyncStateRepository } from '../db/sync-state';
import type { WorklogRepository } from '../db/worklogs';
import {
  dayFacts,
  editedTestIssues,
  issueEvidence,
  issueFacts,
  learnTemplate,
  statusCategories,
  workContext,
  type FactsContext,
  type IssueFacts,
} from './facts';
import { hasEvidenceRows, ruleEvidence } from '../../shared/rules/evidence';
import type { Rule } from '../../shared/rules/model';

const DAY = 86_400_000;

/** Stored events by issue key, each issue's in stored order. */
function eventsByIssue(events: readonly StoredEvent[]) {
  const map = new Map<string, StoredEvent[]>();
  for (const event of events) {
    const list = map.get(event.issueKey);
    if (list) list.push(event);
    else map.set(event.issueKey, [event]);
  }
  return map;
}

/** The keys of the issues an issue's payload says block it. */
function blockerKeys(raw: unknown): string[] {
  const links =
    (raw as { fields?: { issuelinks?: { inwardIssue?: { key?: string } }[] } })
      ?.fields?.issuelinks ?? [];
  return links.flatMap((link) =>
    link.inwardIssue?.key ? [link.inwardIssue.key] : [],
  );
}

/** Working days back that day rules look at. */
const DAYS_BACK = 10;

export interface GatherDeps {
  rules: RulesRepository;
  inbox: InboxRepository;
  issues: IssueRepository;
  worklogs: WorklogRepository;
  syncState: SyncStateRepository;
  /** The testing instructions field in use (chosen in Settings or found). */
  testField: () => string | null;
  /**
   * The rule settings, the testing instructions template override, and the
   * working days and hours rules count by.
   */
  preferences: () => Pick<
    Preferences,
    | 'rulesRunAfterSync'
    | 'keepDays'
    | 'testTemplate'
    | 'notifyFor'
    | 'workingDays'
    | 'daysOff'
    | 'workingHours'
    | 'breakMinutes'
  >;
  now: () => number;
  /** A day's standup notes (query `standup`), for the standup action. */
  standup?: (date: string) => Standup;
  /**
   * Each bug's possible regressions, by key (product knowledge's evidence,
   * kept fresh by the evidence feature): the Possible regression field's.
   */
  regressions?: () => ReadonlyMap<string, readonly string[]>;
  /**
   * Whom each of these issues waits on and how quiet they've been
   * (shared/waiting.ts): the Quiet reviewer condition and its reason.
   */
  waiting?: (keys: string[]) => Map<string, WaitingFact>;
  /**
   * What git and the releases prove about these issues, by key (release
   * readiness): the git rule conditions' facts.
   */
  gitEvidence?: (
    issues: readonly IssueFacts[],
    at: { now: number; calendar: WorkCalendar },
  ) => Map<string, GitEvidence>;
}

/** Whom an issue waits on, as rules read it. */
export interface WaitingFact {
  name: string;
  quietDays: number;
}

/** Stored events and the facts of every issue they or the involved set touch. */
export interface Snapshot {
  all: StoredEvent[];
  facts: Map<string, IssueFacts>;
}

export interface EventSubject {
  event: StoredEvent;
  issue: IssueFacts;
}

/** Events as subjects; one whose issue isn't stored has none. */
export const subjectsOf = (
  events: StoredEvent[],
  facts: Snapshot['facts'],
): EventSubject[] =>
  events
    .filter((e) => facts.has(e.issueKey))
    .map((event) => ({ event, issue: facts.get(event.issueKey)! }));

export type Gather = ReturnType<typeof createGather>;

export function createGather(deps: GatherDeps) {
  const { now, rules, inbox, issues } = deps;
  /** The user's working days and hours, as rules count them. */
  const work = () => ({
    ...workContext(deps.preferences()),
    ...(deps.standup ? { standup: deps.standup } : {}),
  });

  /** The weeks covering the days day rules look at. */
  const checkedWeeks = () => {
    const today = isoDate(new Date(now()));
    const weeks = new Set<string>();
    for (let back = 0; back <= DAYS_BACK * 2; back += 7) {
      weeks.add(startOfWeek(addDays(today, -back)));
    }
    return [...weeks];
  };

  const dayInputs = () => {
    const syncedDays = new Set<string>();
    const logs = checkedWeeks().flatMap((week) => {
      if (deps.syncState.get(topics.worklogs(week)).lastSyncedAt !== null) {
        for (let i = 0; i < 7; i++) syncedDays.add(addDays(week, i));
      }
      return deps.worklogs.week(week);
    });
    const days = dayFacts({
      now: now(),
      worklogs: logs,
      syncedDays,
      count: DAYS_BACK,
      calendar: work().calendar,
    });
    return {
      days,
      logged: new Map(days.map((d) => [d.day, d.loggedSeconds])),
    };
  };

  /** The template text set in Settings, or the one learned from issues. */
  const templateOf = (raws: unknown[], testField: string | null) =>
    testField
      ? (deps.preferences().testTemplate ?? learnTemplate(raws, testField))
      : null;

  const involvedRows = () =>
    new Map<string, { issue: Issue; raw: unknown }>(
      issues.listsWithRaw(RULE_SCOPE).map((row) => [row.issue.key, row]),
    );

  const involvedKeys = () => new Set(issues.listKeys(RULE_SCOPE));

  /** Every involved issue as facts, keyed by issue key. */
  const scope = (events: StoredEvent[]) => {
    const rows = involvedRows();
    const testField = deps.testField();
    const context: FactsContext = {
      testField,
      template: templateOf(
        [...rows.values()].map((r) => r.raw),
        testField,
      ),
      editedTests: editedTestIssues(events, testField),
    };
    const facts = new Map<string, IssueFacts>();
    const evidence = evidenceOf(rows, events);
    const regressions = deps.regressions?.();
    for (const [key, row] of rows) {
      const issue = {
        ...issueFacts(row.issue, row.raw, context),
        evidence: evidence(row),
      };
      if (regressions) issue.regressionOf = [...(regressions.get(key) ?? [])];
      facts.set(key, issue);
    }
    for (const [key, waiting] of deps.waiting?.([...rows.keys()]) ?? []) {
      const fact = facts.get(key);
      if (fact) fact.waiting = waiting;
    }
    return withEvidence(facts);
  };

  /** What git and the releases prove about each issue, where there is any. */
  const withEvidence = (facts: Map<string, IssueFacts>) => {
    if (!deps.gitEvidence || facts.size === 0) return facts;
    const at = { now: now(), calendar: work().calendar };
    for (const [key, git] of deps.gitEvidence([...facts.values()], at)) {
      const issue = facts.get(key);
      if (issue) facts.set(key, { ...issue, git });
    }
    return facts;
  };

  /**
   * What evidence conditions read for each of these issues: their stored
   * status moves, their blockers as stored, how far back history reaches.
   */
  const evidenceOf = (
    rows: Map<string, { issue: Issue; raw: unknown }>,
    events: readonly StoredEvent[],
  ) => {
    const byIssue = eventsByIssue(events);
    const blocking = [
      ...new Set([...rows.values()].flatMap((row) => blockerKeys(row.raw))),
    ];
    const stored = issues.byKeys(blocking);
    const context = {
      categories: statusCategories([
        ...[...rows.values()].map((row) => row.issue),
        ...stored.values(),
      ]),
      stored,
      seenSince: now() - deps.preferences().keepDays * DAY,
    };
    return (row: { issue: Issue; raw: unknown }) =>
      issueEvidence(
        row.issue,
        row.raw,
        byIssue.get(row.issue.key) ?? [],
        context,
      );
  };

  /** Built once per sync and shared by its steps. */
  const snapshot = (): Snapshot => {
    const all = inbox.events();
    const facts = scope(all);
    const missing = [
      ...new Set(all.map((e) => e.issueKey).filter((k) => !facts.has(k))),
    ];
    const bare: FactsContext = {
      testField: null,
      template: null,
      editedTests: new Set(),
    };
    const others = new Map<string, IssueFacts>();
    for (const [key, issue] of issues.byKeys(missing)) {
      others.set(key, issueFacts(issue, {}, bare));
    }
    for (const [key, issue] of withEvidence(others)) facts.set(key, issue);
    return { all, facts };
  };

  const holding = () => {
    const map = new Map<string, Set<string>>();
    for (const match of rules.activeMatches()) {
      const set = map.get(match.ruleId) ?? new Set<string>();
      set.add(match.subject);
      map.set(match.ruleId, set);
    }
    return map;
  };

  /**
   * The evidence line of each held state rule's issue (Bounce-back, Blocker
   * done, Waiting on another team), read for the issues those rules hold
   * on only.
   */
  const evidenceLines = (
    events: readonly StoredEvent[],
    held: { rule: Rule; key: string }[],
  ) => {
    const keys = [...new Set(held.map((one) => one.key))];
    if (keys.length === 0) return () => null;
    const rows = new Map(
      keys.flatMap((key) => {
        const row = issues.row(key);
        if (!row) return [];
        const issue = issues.byKeys([key]).get(key);
        return issue
          ? [[key, { issue, raw: JSON.parse(row.raw) }] as const]
          : [];
      }),
    );
    const evidence = evidenceOf(rows, events);
    const calendar = work().calendar;
    const found = new Map(
      held.flatMap(({ rule, key }) => {
        const row = rows.get(key);
        if (!row) return [];
        const line = ruleEvidence(
          rule,
          { projectKey: row.issue.projectKey, evidence: evidence(row) },
          now(),
          calendar,
        );
        return line ? [[`${rule.id}|${key}`, line] as const] : [];
      }),
    );
    return (ruleId: string, key: string) =>
      found.get(`${ruleId}|${key}`) ?? null;
  };

  /** What Inbox is built from now (features/inbox `current`). */
  const inboxInputs = (): InboxInputs => {
    const events = inbox.events();
    const matches = rules.activeMatches();
    const asks = rules.openAsks();
    const list = rules.list();
    const byId = new Map(list.map((rule) => [rule.id, rule]));
    const held = matches.flatMap((match) => {
      const rule = byId.get(match.ruleId);
      return match.active &&
        rule?.when.kind === 'state' &&
        hasEvidenceRows(rule)
        ? [{ rule, key: match.subject }]
        : [];
    });
    return {
      evidence: evidenceLines(events, held),
      events,
      levels: rules.levels(),
      states: inbox.states(),
      issues: issues.byKeys([
        ...events.map((e) => e.issueKey),
        ...matches.map((m) => m.subject),
        ...asks.map((a) => a.issueKey),
      ]),
      rules: list,
      matches,
      asks,
      logged: dayInputs().logged,
      work: work(),
      now: now(),
      waiting: deps.waiting?.(matches.map((m) => m.subject)),
    };
  };

  /** What examples and tests are made from: stored issues, people, days, statuses. */
  const storedFacts = (statuses: ProjectStatuses[]) => {
    const snap = snapshot();
    return {
      snap,
      issues: [...snap.facts.values()],
      events: snap.all,
      days: dayInputs().days,
      statuses,
    };
  };

  /** The testing instructions field and template in use now. */
  const testInUse = () => {
    const field = deps.testField();
    const raws = [...involvedRows().values()].map((row) => row.raw);
    return { field, template: templateOf(raws, field) };
  };

  return {
    work,
    checkedWeeks,
    dayInputs,
    involvedKeys,
    scope,
    snapshot,
    holding,
    inboxInputs,
    storedFacts,
    testInUse,
  };
}

export type StoredFacts = ReturnType<Gather['storedFacts']>;
