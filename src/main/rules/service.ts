// The rules service: gathers subjects from local data, runs the engine,
// applies its effects (levels, matches, item state, asks, notifications) and
// logs the run. Every entry point (sync, schedule, ⌘K, the editor) calls it.

import { addDays, isoDate, startOfWeek } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { ResortPreview, RuleHitEntry } from '../../shared/data/rules';
import { builtInRule, BUILT_IN_RULES } from '../../shared/rules/builtins';
import type { Rule, TriggerType } from '../../shared/rules/model';
import type { RunResult, RunSource } from '../../shared/rules/run';
import type { Preferences } from '../../shared/settings';
import { topics } from '../../shared/data/topics';
import { transaction, type Database } from '../db/database';
import {
  emptyState,
  type InboxRepository,
  type StoredEvent,
} from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { NotificationRepository } from '../db/notifications';
import type { RuleAsk, RulesRepository } from '../db/rules';
import type { SyncStateRepository } from '../db/sync-state';
import type { WorklogRepository } from '../db/worklogs';
import { classifyEvents, runRules, type Effect } from './engine';
import {
  dayFacts,
  editedTestIssues,
  issueFacts,
  learnTemplate,
  type FactsContext,
  type IssueFacts,
} from './facts';

const DAY = 24 * 60 * 60 * 1000;
/** Working days back that day rules look at. */
const DAYS_BACK = 10;

/** A notification to show; the feature decides how (one, or a summary). */
export interface PendingNotification {
  title: string;
  body?: string;
  issueKey?: string;
  eventId?: string;
  ruleId: string;
}

export interface RulesServiceDeps {
  db: Database;
  rules: RulesRepository;
  inbox: InboxRepository;
  issues: IssueRepository;
  worklogs: WorklogRepository;
  syncState: SyncStateRepository;
  notifications: NotificationRepository;
  /** The user's account id, when connected. */
  me: () => string | null;
  /** The testing instructions field in use (chosen in Settings or found). */
  testField: () => string | null;
  /** The rule settings and the testing instructions template override. */
  preferences: () => Pick<
    Preferences,
    | 'rulesAskBeforeJira'
    | 'rulesRunAfterSync'
    | 'rulesHistoryDays'
    | 'testTemplate'
  >;
  /** Shows a batch of notifications (one per run at most). */
  notify: (batch: PendingNotification[]) => void;
  now?: () => number;
}

export type RulesService = ReturnType<typeof createRulesService>;

export function createRulesService(deps: RulesServiceDeps) {
  const now = deps.now ?? Date.now;
  const { rules: repo, inbox } = deps;
  /** Logs, hits and notifications kept locally (Settings → run history). */
  const keep = () => deps.preferences().rulesHistoryDays * DAY;

  /** Built-ins can't be deleted: put back any that are missing. */
  const ensureBuiltIns = () => {
    const list = repo.list();
    const have = new Set(list.map((rule) => rule.builtIn).filter(Boolean));
    const missing = BUILT_IN_RULES.filter((rule) => !have.has(rule.builtIn));
    if (missing.length > 0) repo.replaceAll([...list, ...missing]);
  };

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

  const involvedRaws = () => {
    const raws = new Map<string, unknown>();
    for (const view of ['involved', 'assigned'] as const) {
      for (const row of deps.issues.listWithRaw(view))
        raws.set(row.issue.key, row.raw);
    }
    return [...raws.values()];
  };

  /** Every involved issue as facts, keyed by issue key. */
  const scope = (events: StoredEvent[]) => {
    const rows = new Map<string, { issue: Issue; raw: unknown }>();
    for (const view of ['involved', 'assigned'] as const) {
      for (const row of deps.issues.listWithRaw(view))
        rows.set(row.issue.key, row);
    }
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
    for (const [key, row] of rows) {
      facts.set(key, issueFacts(row.issue, row.raw, context));
    }
    return facts;
  };

  /**
   * Stored events and the facts of every issue they or the involved set
   * touch; built once per sync and shared by its steps.
   */
  const snapshot = () => {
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
    for (const [key, issue] of deps.issues.byKeys(missing)) {
      facts.set(key, issueFacts(issue, {}, bare));
    }
    return { all, facts };
  };
  type Snapshot = ReturnType<typeof snapshot>;

  const subjectsOf = (events: StoredEvent[], facts: Snapshot['facts']) =>
    events
      .filter((e) => facts.has(e.issueKey))
      .map((event) => ({ event, issue: facts.get(event.issueKey)! }));

  const holding = () => {
    const map = new Map<string, Set<string>>();
    for (const match of repo.matches()) {
      if (!match.active) continue;
      const set = map.get(match.ruleId) ?? new Set<string>();
      set.add(match.subject);
      map.set(match.ruleId, set);
    }
    return map;
  };

  /** Writes a run's effects and log; returns the notifications it wants. */
  const apply = (result: RunResult, effects: Effect[]) => {
    const at = result.at;
    const pending: PendingNotification[] = [];
    transaction(deps.db, () => {
      const levels = effects.flatMap((e) =>
        e.kind === 'level'
          ? [{ eventId: e.eventId, level: e.level, ruleIds: e.ruleIds }]
          : [],
      );
      if (levels.length > 0) repo.setLevels(levels, at);
      const states = inbox.states();
      const runId = repo.logRun(result);
      const hits = [];
      for (const effect of effects) {
        switch (effect.kind) {
          case 'holds':
            repo.syncMatches(effect.ruleId, effect.subjects, at);
            break;
          case 'notify':
            pending.push({
              title: effect.title,
              body: effect.body,
              issueKey: effect.issueKey,
              eventId: effect.eventId,
              ruleId: effect.ruleId,
            });
            break;
          case 'snooze': {
            const state =
              states.get(effect.itemId) ?? emptyState(effect.itemId);
            state.snoozedAt = at;
            state.snoozeUntil = effect.until;
            state.snoozeCondition = null;
            inbox.saveState(state);
            break;
          }
          case 'markRead': {
            const state =
              states.get(effect.itemId) ?? emptyState(effect.itemId);
            state.readThrough = Math.max(
              state.readThrough ?? 0,
              effect.through,
            );
            inbox.saveState(state);
            break;
          }
          case 'ask':
            repo.addAsk(effect.ask);
            break;
          case 'hit':
            hits.push({
              ruleId: effect.ruleId,
              subject: effect.subject,
              eventId: effect.eventId ?? null,
              at,
            });
            break;
        }
      }
      if (hits.length > 0) repo.addHits(hits, runId);
    });
    return pending;
  };

  const run = (input: {
    trigger: TriggerType;
    source: RunSource;
    dryRun: boolean;
    events?: StoredEvent[];
    issueKeys?: string[];
    only?: string[];
    snap?: Snapshot;
    /** Applies effects but shows no notifications (a re-sync after Clear cache). */
    quiet?: boolean;
  }): RunResult | null => {
    const me = deps.me();
    if (!me) return null;
    const { facts } = input.snap ?? snapshot();
    const involved = new Set(
      [...deps.issues.list('involved'), ...deps.issues.list('assigned')].map(
        (i) => i.key,
      ),
    );
    const events = subjectsOf(input.events ?? [], facts);
    const keys = input.issueKeys ? new Set(input.issueKeys) : null;
    const issues = [...facts.values()].filter(
      (i) => involved.has(i.key) && (!keys || keys.has(i.key)),
    );
    const { days } = dayInputs();
    const { result, effects } = runRules({
      trigger: input.trigger,
      source: input.source,
      dryRun: input.dryRun,
      now: now(),
      me,
      rules: repo.list(),
      only: input.only,
      events,
      issues,
      days: keys ? [] : days,
      holding: holding(),
      askBeforeJira: deps.preferences().rulesAskBeforeJira,
    });
    if (input.dryRun) return result;
    // A run over part of the issues doesn't know what else still holds.
    const applied = keys ? effects.filter((e) => e.kind !== 'holds') : effects;
    const pending = apply(result, applied);
    if (pending.length > 0 && !input.quiet) deps.notify(pending);
    return result;
  };

  /** Asks clear themselves once the issue shows the change was made. */
  const resolveAsks = (snap: Snapshot = snapshot()) => {
    const open = repo.asks().filter((ask) => ask.resolvedAt === null);
    if (open.length === 0) return;
    const { all: events, facts } = snap;
    const changedLater = (ask: RuleAsk, test: (e: StoredEvent) => boolean) =>
      events.some(
        (e) => e.issueKey === ask.issueKey && e.at > ask.createdAt && test(e),
      );
    for (const ask of open) {
      const issue = facts.get(ask.issueKey);
      if (!issue) continue;
      const { action } = ask;
      const done =
        (action.do === 'transition' &&
          !!action.to &&
          (action.to.id
            ? issue.status.id === action.to.id
            : issue.status.name === action.to.name)) ||
        (action.do === 'add_to_release' &&
          changedLater(
            ask,
            (e) =>
              e.type === 'field' && /^fix ?versions?$/i.test(e.field ?? ''),
          )) ||
        (action.do === 'comment' &&
          changedLater(ask, (e) => !!e.self && e.type === 'comment'));
      if (done) repo.resolveAsk(ask.id, now());
    }
  };

  /** Events stored before rules existed (or missed): decided silently. */
  const backfill = (snap: Snapshot = snapshot()) => {
    const me = deps.me();
    if (!me) return;
    const levels = repo.levels();
    const unknown = snap.all.filter((e) => !levels.has(e.id));
    if (unknown.length === 0) return;
    const decided = classifyEvents({
      rules: repo.list(),
      me,
      now: now(),
      events: subjectsOf(unknown, snap.facts),
    });
    // Events whose issue isn't stored are hidden, so they aren't retried.
    repo.setLevels(
      unknown.map((e) => ({
        eventId: e.id,
        ...(decided.get(e.id) ?? { level: 'hidden' as const, ruleIds: [] }),
      })),
      now(),
    );
  };

  /** Re-deciding every stored event with the current rules, compared. */
  const resortPlan = () => {
    const me = deps.me();
    const current = repo.levels();
    if (!me)
      return {
        changes: [],
        preview: { intoNeedsMe: 0, outOfNeedsMe: 0, events: 0 },
      };
    const { all, facts } = snapshot();
    const decided = classifyEvents({
      rules: repo.list(),
      me,
      now: now(),
      events: subjectsOf(all, facts),
    });
    const changes = [...decided]
      .filter(([id, d]) => (current.get(id)?.level ?? 'hidden') !== d.level)
      .map(([eventId, d]) => ({ eventId, ...d }));
    const needsBefore = new Set<string>();
    const needsAfter = new Set<string>();
    for (const event of all) {
      if (current.get(event.id)?.level === 'needs_me')
        needsBefore.add(event.issueKey);
      const after =
        decided.get(event.id)?.level ?? current.get(event.id)?.level;
      if (after === 'needs_me') needsAfter.add(event.issueKey);
    }
    const preview: ResortPreview = {
      intoNeedsMe: [...needsAfter].filter((k) => !needsBefore.has(k)).length,
      outOfNeedsMe: [...needsBefore].filter((k) => !needsAfter.has(k)).length,
      events: changes.length,
    };
    return { changes, preview };
  };

  return {
    ensureBuiltIns,
    checkedWeeks,
    dayInputs,
    holding,
    run,
    backfill,
    resolveAsks,

    /**
     * After a sync: new events through `change` rules, then state rules.
     * With "Run rules after sync" off, new events are only decided silently.
     */
    afterSync(newEvents: StoredEvent[], options: { quiet?: boolean } = {}) {
      const snap = snapshot();
      const prune = () => {
        const before = now() - keep();
        repo.prune(before);
        deps.notifications.prune(before);
      };
      if (!deps.preferences().rulesRunAfterSync) {
        backfill(snap);
        resolveAsks(snap);
        prune();
        return;
      }
      // Only events still stored (a long gap may have pruned some).
      const stored = new Set(snap.all.map((e) => e.id));
      const fresh = newEvents.filter((e) => stored.has(e.id));
      const freshIds = new Set(fresh.map((e) => e.id));
      // New events are decided by the change run below, with side effects;
      // anything else without a level is decided silently first.
      backfill({ ...snap, all: snap.all.filter((e) => !freshIds.has(e.id)) });
      if (fresh.length > 0) {
        run({
          trigger: 'change',
          source: 'change',
          dryRun: false,
          events: fresh,
          snap,
          quiet: options.quiet,
        });
      }
      run({
        trigger: 'sync',
        source: 'sync',
        dryRun: false,
        snap,
        quiet: options.quiet,
      });
      resolveAsks(snap);
      prune();
    },

    /** The testing instructions field and template in use now. */
    testInUse() {
      const field = deps.testField();
      return { field, template: templateOf(involvedRaws(), field) };
    },

    /** State rules re-checked after an edit, without side effects. */
    recheckState() {
      const me = deps.me();
      if (!me) return;
      const facts = scope(inbox.events());
      const { days } = dayInputs();
      // Every state rule, whatever its triggers (`demand` runs them all).
      // Applied, so `holds` comes back, but only `holds` is used: an edit
      // never notifies.
      const { effects } = runRules({
        trigger: 'demand',
        source: 'editor',
        dryRun: false,
        now: now(),
        me,
        rules: repo.list(),
        events: [],
        issues: [...facts.values()],
        days,
        holding: holding(),
        askBeforeJira: deps.preferences().rulesAskBeforeJira,
      });
      // Rules turned off or deleted hold for nothing.
      const ran = new Set<string>();
      for (const effect of effects) {
        if (effect.kind !== 'holds') continue;
        ran.add(effect.ruleId);
        repo.syncMatches(effect.ruleId, effect.subjects, now());
      }
      for (const match of repo.matches()) {
        if (match.active && !ran.has(match.ruleId)) {
          repo.syncMatches(match.ruleId, [], now());
        }
      }
    },

    resortPreview: () => resortPlan().preview,
    resort() {
      const { changes } = resortPlan();
      if (changes.length > 0) repo.setLevels(changes, now());
    },

    hits(ruleId: string): RuleHitEntry[] {
      const hits = repo.hits(ruleId, now() - keep());
      const issues = deps.issues.byKeys(hits.map((h) => h.subject));
      return hits.map((hit) => ({
        subject: hit.subject,
        title: issues.get(hit.subject)?.summary ?? hit.subject,
        at: hit.at,
      }));
    },

    resetBuiltIn(rule: Rule): Rule | null {
      const original = rule.builtIn ? builtInRule(rule.builtIn) : undefined;
      return original ? { ...original, id: rule.id } : null;
    },
  };
}
