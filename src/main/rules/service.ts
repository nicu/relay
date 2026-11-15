// The rules service: every entry point (sync, the scheduler, MCP, the editor)
// calls it. It wires the steps: gathering (gather.ts), running (runner.ts,
// over the pure engine.ts), deciding stored changes again (resort.ts),
// resolving (reviews.ts). Needs no window: what it needs comes in as
// arguments.

import type { ProjectStatuses } from '../../shared/data/rules';
import type { SaveImpact } from '../../shared/rules/check';
import { builtInRule } from '../../shared/rules/builtins';
import type { Rule } from '../../shared/rules/model';
import { keepWindow } from '../../shared/settings';
import type { Database } from '../db/database';
import type { StoredEvent } from '../db/inbox';
import type { NotificationRepository } from '../db/notifications';
import type { PendingNotification } from './effects';
import { examineDraft, type RuleExamination } from './examine';
import { createGather, type GatherDeps, type Snapshot } from './gather';
import { createResort } from './resort';
import { createReviews } from './reviews';
import { createRunner } from './runner';
import { upgradedList, withBuiltIns } from './upgrades';

export type { PendingNotification, RuleExamination };

/** Why a first sync doesn't draft: every stored change is new to the app then. */
const FIRST_SYNC = 'Not on a first sync: those changes aren’t new';

export interface RulesServiceDeps extends Omit<GatherDeps, 'now'> {
  db: Database;
  notifications: NotificationRepository;
  /** The user's account id, when connected. */
  me: () => string | null;
  /** Shows a batch of notifications (one per run at most). */
  notify: (batch: PendingNotification[]) => void;
  now?: () => number;
  /** Main's time on each run, by kind (the load log's `rules …`). */
  timed?: (name: string, ms: number) => void;
}

export type RulesService = ReturnType<typeof createRulesService>;

export function createRulesService(rawDeps: RulesServiceDeps) {
  const deps = { ...rawDeps, now: rawDeps.now ?? Date.now };
  const { now, rules: repo } = deps;
  const gather = createGather(deps);
  const { snapshot, work } = gather;
  const reviews = createReviews(deps);
  const runner = createRunner(deps, gather);
  const stored = createResort(deps, gather);
  const { run } = runner;
  const { backfill, resortPlan } = stored;

  const ensureBuiltIns = () => {
    const list = withBuiltIns(repo.list());
    if (list) repo.replaceAll(list);
  };

  /**
   * Brings stored built-ins up to later defaults, each upgrade once (`done`
   * lists those applied; returns it updated).
   */
  const upgradeBuiltIns = (done: string[]) => {
    const applied = new Set(done);
    const list = upgradedList(repo.list(), applied);
    if (list) repo.replaceAll(list);
    // The user's own change used to clear its item by itself; the
    // ownChange built-in does it now. Stored own events are decided again,
    // so items cleared that way stay cleared. Needs the account: retried at
    // the next launch without one.
    const me = deps.me();
    if (!applied.has('ownChange') && me) {
      stored.redecideOwn(me);
      applied.add('ownChange');
    }
    return [...applied];
  };

  const resolveAsks = (snap: Snapshot = snapshot()) =>
    reviews.resolveAsks(snap);

  /**
   * After a sync: new events through `change` rules, then state rules.
   * With "Run rules after sync" off, new events are only decided silently.
   */
  const afterSync = (
    newEvents: StoredEvent[],
    options: { quiet?: boolean; first?: boolean } = {},
  ) => {
    const snap = snapshot();
    const prune = () => {
      const before = now() - keepWindow(deps.preferences());
      repo.prune(before);
      deps.notifications.prune(before);
    };
    if (!deps.preferences().rulesRunAfterSync) {
      backfill(snap);
      resolveAsks(snap);
      prune();
      return;
    }
    // Only events still stored.
    const kept = new Set(snap.all.map((e) => e.id));
    const fresh = newEvents.filter((e) => kept.has(e.id));
    const freshIds = new Set(fresh.map((e) => e.id));
    // New events are decided by the change run below, with side effects;
    // anything else without a level is decided silently first.
    backfill({ ...snap, all: snap.all.filter((e) => !freshIds.has(e.id)) });
    const noDrafts = options.first ? FIRST_SYNC : undefined;
    if (fresh.length > 0) {
      run({
        trigger: 'change',
        source: 'change',
        dryRun: false,
        events: fresh,
        snap,
        quiet: options.quiet,
        notifyInbox: !options.first,
        noDrafts,
      });
    }
    run({
      trigger: 'sync',
      source: 'sync',
      dryRun: false,
      snap,
      quiet: options.quiet,
      noDrafts,
    });
    resolveAsks(snap);
    prune();
  };

  /**
   * What `rules.check` reads about `draft` in its place in the list. Null
   * when not connected.
   */
  const examine = (
    input: { draft: Rule; replaces?: string },
    statuses: ProjectStatuses[],
  ): RuleExamination | null => {
    const me = deps.me();
    if (!me) return null;
    return examineDraft({
      ...input,
      saved: repo.list(),
      stored: gather.storedFacts(statuses),
      involved: gather.involvedKeys,
      me,
      now: now(),
      work: work(),
      notifyFor: deps.preferences().notifyFor,
    });
  };

  /** `fn`, its time on main's thread reported to the load log. */
  function timedRun<A extends unknown[], R>(
    name: string,
    fn: (...args: A) => R,
  ): (...args: A) => R {
    const report = rawDeps.timed;
    if (!report) return fn;
    return (...args) => {
      const start = performance.now();
      try {
        return fn(...args);
      } finally {
        report(name, performance.now() - start);
      }
    };
  }

  return {
    ensureBuiltIns,
    upgradeBuiltIns,
    reviewTurn: reviews.reviewTurn,
    resolveReviews: reviews.resolveReviews,
    onDrafts: runner.onDrafts,
    checkedWeeks: gather.checkedWeeks,
    dayInputs: gather.dayInputs,
    holding: gather.holding,
    inboxInputs: gather.inboxInputs,
    testInUse: gather.testInUse,
    run: timedRun('rules', run),
    backfill,
    resolveAsks,
    afterSync: timedRun('rules after sync', afterSync),
    recheckState: timedRun('rules recheck', runner.recheckState),
    examine,
    /** The level changes re-deciding stored changes would write, and what they move. */
    resortPlan,
    /** What saving `rules` (absent: as saved) would move in Inbox (`rules.saveImpact`). */
    saveImpact: (rules?: Rule[]): SaveImpact => resortPlan(rules).impact,
    /** Writes the new levels only: no notifications, drafts or side effects. */
    resort: stored.resort,
    resetBuiltIn(rule: Rule): Rule | null {
      const original = rule.builtIn ? builtInRule(rule.builtIn) : undefined;
      return original ? { ...original, id: rule.id } : null;
    },
  };
}
