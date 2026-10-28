// The rules service: gathers subjects from local data, runs the engine,
// applies its effects (levels, matches, item state, asks, notifications) and
// logs the run. Every entry point (sync, the scheduler, MCP, the editor)
// calls it.

import { eventActor, eventText } from '../../shared/inbox-text';
import { addDays, DAY_MS, isoDate, startOfWeek } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { ProjectStatuses } from '../../shared/data/rules';
import {
  PREVIEW_DAYS,
  type RuleExample,
  type SaveImpact,
} from '../../shared/rules/check';
import { RULE_SCOPE } from '../../shared/data/queries';
import type { DevLog } from '../core/dev-log';
import { noChangeText, scopeText } from '../../shared/rules/text';
import {
  ASSIGNED_OR_REPORTED,
  builtInRule,
  BUILT_IN_RULES,
  SHIPPED_BEFORE,
} from '../../shared/rules/builtins';
import type { AssistantTurn } from '../../shared/assistant';
import {
  isDayRule,
  isEventRule,
  sameStatus,
  type Rule,
} from '../../shared/rules/model';
import type {
  RuleOutcome,
  RunResult,
  RunSource,
  RunTrigger,
} from '../../shared/rules/run';
import { keepWindow, type Preferences } from '../../shared/settings';
import { topics } from '../../shared/data/topics';
import { buildInbox, type BuiltInbox, type InboxInputs } from '../data/inbox';
import { transaction, type Database } from '../db/database';
import {
  emptyState,
  type InboxRepository,
  type StoredEvent,
} from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { NotificationRepository } from '../db/notifications';
import type { EventLevel, RuleAsk, RulesRepository } from '../db/rules';
import type { SyncStateRepository } from '../db/sync-state';
import type { WorklogRepository } from '../db/worklogs';
import {
  classifyEvents,
  runRules,
  type AssistantRequest,
  type Effect,
} from './engine';
import { evaluate, type Subject } from './evaluate';
import { ruleExamples } from './examples';
import {
  dayFacts,
  editedTestIssues,
  issueFacts,
  learnTemplate,
  workContext,
  type FactsContext,
  type IssueFacts,
  type TextFacts,
} from './facts';

/** Why a first sync doesn't draft: every stored change is new to the app then. */
const FIRST_SYNC = 'Not on a first sync: those changes aren’t new';
/** Working days back that day rules look at. */
const DAYS_BACK = 10;
/**
 * What `rules.check` reads about a draft in its place in the list
 * (docs/rules.md › Heads-up): its examples, and over the stored changes of
 * the last 30 days, how many it sends to Inbox and which other rules send
 * the changes it matches there.
 */
export interface RuleExamination {
  examples: RuleExample[];
  /** The draft's examples with its own Stop off: what the rules below it would do. */
  unstopped: RuleExample[];
  /** Changes or subjects it would have sent to Inbox in the last 30 days. */
  sentToInbox: number;
  /**
   * Other rules sending changes the draft matches to Inbox (the draft's own
   * Stop off), over the examples and the last 30 days; `above`: before it.
   */
  inboxAlso: { id: string; name: string; above: boolean }[];
  /** Issue keys of the stored and involved issues. */
  known: Set<string>;
}

/**
 * An ask id without the run time state-rule ask ids carry, so the same ask
 * from another run compares equal.
 */
const stableAskId = (id: string) => id.replace(/:\d{13}(?=(:\d+)?$)/, '');

/**
 * The run's asks not stored yet. An id already stored (even resolved) isn't
 * new, nor is one an open ask already makes (state-rule ask ids carry the run
 * time, so they're compared without it).
 */
function newAsks(all: RuleAsk[], fresh: RuleAsk[]): RuleAsk[] {
  const known = new Set(all.map((a) => a.id));
  const open = new Set(
    all.filter((a) => a.resolvedAt === null).map((a) => stableAskId(a.id)),
  );
  const added = new Map<string, RuleAsk>();
  for (const ask of fresh) {
    const key = stableAskId(ask.id);
    if (known.has(ask.id) || open.has(key) || added.has(key)) continue;
    added.set(key, ask);
  }
  return [...added.values()];
}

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
  /** Shows a batch of notifications (one per run at most). */
  notify: (batch: PendingNotification[]) => void;
  /**
   * What the analyzer read in these events' texts (comments and mentions
   * analysed at ingest), by event id.
   */
  textOf?: (eventIds: string[]) => Map<string, TextFacts>;
  /** Debug entries for the Logs page (development builds). */
  log?: DevLog;
  now?: () => number;
}

export type RulesService = ReturnType<typeof createRulesService>;

export function createRulesService(deps: RulesServiceDeps) {
  const now = deps.now ?? Date.now;
  const { rules: repo, inbox } = deps;
  /** Starts Ask the Assistant runs (features/rules: `assistant.runRecipe`). */
  let startDrafts: (requests: AssistantRequest[]) => void = () => undefined;
  /** Logs, hits and notifications kept locally (Settings → run history). */
  const keep = () => keepWindow(deps.preferences());
  /** The user's working days and hours, as rules count them. */
  const work = () => workContext(deps.preferences());

  /**
   * Built-ins can't be deleted: put back any that are missing, each after
   * the built-in it follows in the shipped list (a new one lands among its
   * kin), else at the end.
   */
  const ensureBuiltIns = () => {
    const list = repo.list();
    const have = new Set(list.map((rule) => rule.builtIn).filter(Boolean));
    if (BUILT_IN_RULES.every((rule) => have.has(rule.builtIn))) return;
    for (const [index, rule] of BUILT_IN_RULES.entries()) {
      if (have.has(rule.builtIn)) continue;
      const before = BUILT_IN_RULES.slice(0, index)
        .reverse()
        .map((r) => list.findIndex((saved) => saved.builtIn === r.builtIn))
        .find((at) => at >= 0);
      list.splice(before === undefined ? list.length : before + 1, 0, rule);
      have.add(rule.builtIn);
    }
    repo.replaceAll(list);
  };

  /**
   * Brings stored built-ins up to later defaults, each upgrade once (`done`
   * lists those applied; returns it updated). Only a rule whose conditions
   * are still as shipped changes; edited conditions are the user's. A
   * rename, its actions or turning it off don't count as edits here.
   */
  const upgradeBuiltIns = (done: string[]) => {
    const applied = new Set(done);
    const list = repo.list();
    let changed = false;
    // "Include issues I'm watching" became My role: status changes,
    // comments and linked moves count on assigned or reported issues.
    if (!applied.has('roles')) {
      for (const [i, rule] of list.entries()) {
        // As shipped then: Linked issue moved's own event, before Blocker moved.
        const shipped =
          SHIPPED_BEFORE.find((r) => r.builtIn === rule.builtIn) ??
          builtInRule(rule.builtIn ?? '');
        if (
          shipped &&
          ['status', 'comment', 'link'].includes(shipped.builtIn ?? '') &&
          JSON.stringify(rule.event) === JSON.stringify(shipped.event) &&
          rule.if.conditions.length === 0
        ) {
          list[i] = { ...rule, if: ASSIGNED_OR_REPORTED };
          changed = true;
        }
      }
      applied.add('roles');
    }
    // Blocker moved (was Linked issue moved), no update for 3 working days
    // and a workday under its hours (were 3 days and 6h): a built-in whose
    // conditions are still as shipped takes the new ones, and its name and
    // reason when those are too. Edited conditions are left alone.
    if (!applied.has('workdays')) {
      const same = (a: unknown, b: unknown) =>
        JSON.stringify(a) === JSON.stringify(b);
      for (const [i, rule] of list.entries()) {
        const old = SHIPPED_BEFORE.find((r) => r.builtIn === rule.builtIn);
        const shipped = builtInRule(rule.builtIn ?? '');
        if (!old || !shipped) continue;
        if (!same(rule.event, old.event) || !same(rule.if, old.if)) continue;
        const oldReason = old.then.find((a) => a.do === 'needs_me');
        const newReason = shipped.then.find((a) => a.do === 'needs_me');
        list[i] = {
          ...rule,
          name: rule.name === old.name ? shipped.name : rule.name,
          event: shipped.event,
          if: shipped.if,
          then: rule.then.map((action) =>
            action.do === 'needs_me' &&
            oldReason?.do === 'needs_me' &&
            newReason?.do === 'needs_me' &&
            action.reason === oldReason.reason
              ? { ...action, reason: newReason.reason }
              : action,
          ),
        };
        changed = true;
      }
      applied.add('workdays');
    }
    if (changed) repo.replaceAll(list);
    // The user's own change used to clear its item by itself; the
    // ownChange built-in does it now. Stored own events are decided again,
    // so items cleared that way stay cleared. Needs the account: retried at
    // the next launch without one.
    const me = deps.me();
    if (!applied.has('ownChange') && me) {
      const snap = snapshot();
      const own = snap.all.filter((e) => e.self);
      const decided = classifyEvents({
        rules: repo.list(),
        me,
        now: now(),
        work: work(),
        events: subjectsOf(own, snap.facts),
      });
      const current = repo.levels();
      const changes = [...decided]
        .filter(([id, d]) => current.get(id)?.level !== d.level)
        .map(([eventId, d]) => ({ eventId, ...d }));
      if (changes.length > 0) repo.setLevels(changes, now());
      applied.add('ownChange');
    }
    return [...applied];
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

  const involvedRaws = () => {
    const raws = new Map<string, unknown>();
    for (const view of RULE_SCOPE) {
      for (const row of deps.issues.listWithRaw(view))
        raws.set(row.issue.key, row.raw);
    }
    return [...raws.values()];
  };

  /** Every involved issue as facts, keyed by issue key. */
  const scope = (events: StoredEvent[]) => {
    const rows = new Map<string, { issue: Issue; raw: unknown }>();
    for (const view of RULE_SCOPE) {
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

  const subjectsOf = (events: StoredEvent[], facts: Snapshot['facts']) => {
    const known = events.filter((e) => facts.has(e.issueKey));
    const texts =
      deps.textOf?.(
        known
          .filter((e) => e.type === 'comment' || e.type === 'mention')
          .map((e) => e.id),
      ) ?? new Map<string, TextFacts>();
    return known.map((event) => {
      const text = texts.get(event.id);
      return {
        event,
        issue: facts.get(event.issueKey)!,
        ...(text ? { text } : {}),
      };
    });
  };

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
    const drafts: AssistantRequest[] = [];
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
      const asks: RuleAsk[] = [];
      for (const effect of effects) {
        switch (effect.kind) {
          case 'holds':
            repo.syncMatches(effect.ruleId, effect.subjects, at);
            break;
          case 'summary':
            repo.syncSummary(effect.ruleId, effect.slot, effect.keys, at);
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
            asks.push(effect.ask);
            break;
          case 'assistant':
            drafts.push(effect.request);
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
      // A state rule asks again when its match was lost (Clear data, an ask
      // kept without its check): an open ask for it stands.
      for (const ask of newAsks(repo.asks(), asks)) repo.addAsk(ask);
    });
    return { pending, drafts };
  };

  const run = (input: {
    trigger: RunTrigger;
    source: RunSource;
    dryRun: boolean;
    events?: StoredEvent[];
    issueKeys?: string[];
    only?: string[];
    snap?: Snapshot;
    /** Applies effects but shows no notifications (a re-sync after Clear data). */
    quiet?: boolean;
    /**
     * Events reaching Inbox notify (Notify for: Inbox items); not on a first
     * sync, where every waiting item is new to the app, not to the user.
     */
    notifyInbox?: boolean;
    /** Ask the Assistant is skipped with this reason (a first sync). */
    noDrafts?: string;
  }): RunResult | null => {
    const me = deps.me();
    if (!me) return null;
    const { facts } = input.snap ?? snapshot();
    const involved = new Set(
      RULE_SCOPE.flatMap((view) => deps.issues.list(view)).map((i) => i.key),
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
      work: work(),
      rules: repo.list(),
      only: input.only,
      events,
      issues,
      days: keys ? [] : days,
      holding: holding(),
      noDrafts: input.noDrafts,
    });
    deps.log?.debug(
      'rules',
      `${input.dryRun ? 'Dry run' : 'Run'} on ${input.trigger} from ${input.source}`,
      { ...result.summary, events: events.length, issues: issues.length },
    );
    if (input.dryRun) return result;
    // A run over part of the issues doesn't know what else still holds.
    const applied = keys
      ? effects.filter((e) => e.kind !== 'holds' && e.kind !== 'summary')
      : effects;
    const { pending, drafts } = apply(result, applied);
    // Queued once the run is stored; each lands in its conversation.
    if (drafts.length > 0) startDrafts(drafts);
    // Notify for Inbox items: a new event that reaches Inbox notifies, as
    // its Inbox row reads, unless a rule's Notify already does.
    if (input.notifyInbox && deps.preferences().notifyFor === 'inbox') {
      const notified = new Set(pending.map((n) => n.eventId));
      for (const effect of applied) {
        if (effect.kind !== 'level' || effect.level !== 'needs_me') continue;
        if (notified.has(effect.eventId)) continue;
        const subject = events.find((s) => s.event.id === effect.eventId);
        if (!subject) continue;
        const { event, issue } = subject;
        pending.push({
          title: `${issue.key} ${issue.summary}`,
          body: `${eventActor(event)} ${eventText(event, issue.issueType)}`,
          issueKey: issue.key,
          eventId: event.id,
          ruleId: effect.ruleIds[0] ?? '',
        });
      }
    }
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
      const { action } = ask;
      // A mail's proposal: done once its draft is published or discarded
      // (it's no longer stored under that key), its issue moved, or the
      // user commented after it.
      if (action.do === 'propose') {
        const stored = deps.issues.byKeys([ask.issueKey]).get(ask.issueKey);
        const done =
          action.kind === 'createIssue'
            ? !stored
            : action.kind === 'move'
              ? !!stored && !!action.to && sameStatus(stored.status, action.to)
              : action.kind === 'comment' &&
                changedLater(ask, (e) => !!e.self && e.type === 'comment');
        if (done) repo.resolveAsk(ask.id, now());
        continue;
      }
      const issue = facts.get(ask.issueKey);
      if (!issue) continue;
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
      work: work(),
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

  /**
   * Every stored change (the keep window, and every event of an item still
   * in Inbox) decided again with `rules` (absent: as saved), compared with
   * its stored level (docs/rules.md › Saving: stored changes): what a rule
   * now sends to Inbox comes in; what no rule sends there any more (turned
   * off, edited, deleted, or hidden or cleared by one) leaves. `impact` is
   * what that moves in Inbox; nothing moves until the user applies it. Done
   * and Not mine hold: an item's events up to its clearing never show
   * again, whatever their level.
   */
  const resortPlan = (
    rules: Rule[] = repo.list(),
  ): { changes: EventLevel[]; impact: SaveImpact } => {
    const me = deps.me();
    const none = { comesIn: 0, leaves: 0, comesInKeys: [], leavesKeys: [] };
    if (!me) return { changes: [], impact: none };
    const current = repo.levels();
    const { all, facts } = snapshot();
    const decided = classifyEvents({
      rules,
      me,
      now: now(),
      work: work(),
      events: subjectsOf(all, facts),
    });
    const changes = [...decided]
      .filter(([id, d]) => (current.get(id)?.level ?? 'hidden') !== d.level)
      .map(([eventId, d]) => ({ eventId, ...d }));
    if (changes.length === 0) return { changes, impact: none };
    const inputs = inboxInputs();
    const after = new Map(inputs.levels);
    for (const change of changes) after.set(change.eventId, change);
    const keysOf = (built: BuiltInbox) =>
      new Set(
        [...built.items, ...built.snoozed].flatMap((item) =>
          item.id.startsWith('issue:') && item.issue ? [item.issue.key] : [],
        ),
      );
    const before = keysOf(buildInbox(inputs));
    const later = keysOf(buildInbox({ ...inputs, levels: after }));
    const comesInKeys = [...later].filter((key) => !before.has(key));
    const leavesKeys = [...before].filter((key) => !later.has(key));
    return {
      changes,
      impact: {
        comesIn: comesInKeys.length,
        leaves: leavesKeys.length,
        comesInKeys,
        leavesKeys,
      },
    };
  };

  /** What Inbox is built from now (features/inbox `current`). */
  const inboxInputs = (): InboxInputs => {
    const events = inbox.events();
    const matches = repo.matches().filter((m) => m.active);
    const asks = repo.asks().filter((a) => a.resolvedAt === null);
    return {
      events,
      levels: repo.levels(),
      states: inbox.states(),
      issues: deps.issues.byKeys([
        ...events.map((e) => e.issueKey),
        ...matches.map((m) => m.subject),
        ...asks.map((a) => a.issueKey),
      ]),
      rules: repo.list(),
      matches,
      asks,
      logged: dayInputs().logged,
      work: work(),
      now: now(),
    };
  };

  /**
   * Every rule in list order with `draft` in its place: the saved rule it
   * `replaces`, else first (as a new rule is created). It runs as if on.
   */
  const withDraft = (draft: Rule, replaces?: string) => {
    const saved = repo.list();
    const unsaved: Rule = { ...draft, enabled: true };
    delete unsaved.problem;
    const index = replaces ? saved.findIndex((r) => r.id === replaces) : -1;
    const rules =
      index >= 0
        ? saved.map((r, i) => (i === index ? unsaved : r))
        : [unsaved, ...saved.filter((r) => r.id !== unsaved.id)];
    return { rules, draft: unsaved };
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

  /** The draft without its own Stop: what would run below it. */
  const unstop = (draft: Rule): Rule => ({
    ...draft,
    options: { ...draft.options, stopOnMatch: false },
  });

  /** Sends to Inbox in this outcome. */
  const sendsToInbox = (o: RuleOutcome) =>
    o.matched &&
    o.actions.some((a) => a.do === 'needs_me' && a.status !== 'skipped');

  /**
   * Over the last 30 days, with the draft's own Stop off: what it sends to
   * Inbox, and which other rules send the changes it matches there. A state,
   * day or summary rule counts the involved issues and workdays it holds
   * for now.
   */
  const recentOf = (
    draft: Rule,
    rules: Rule[],
    me: string,
    at: number,
    stored: ReturnType<typeof storedFacts>,
  ): Pick<RuleExamination, 'sentToInbox' | 'inboxAlso'> => {
    const { snap, days } = stored;
    const ctx = { me, now: at, work: work() };
    const inboxAlso = new Map<string, RuleExamination['inboxAlso'][number]>();
    if (!isEventRule(draft)) {
      if (!draft.then.some((a) => a.do === 'needs_me')) {
        return { sentToInbox: 0, inboxAlso: [] };
      }
      const involved = new Set(
        RULE_SCOPE.flatMap((view) => deps.issues.list(view)).map((i) => i.key),
      );
      const subjects: Subject[] = isDayRule(draft)
        ? days.map((day) => ({ kind: 'day', day }))
        : [...snap.facts.values()]
            .filter((issue) => involved.has(issue.key))
            .map((issue) => ({ kind: 'issue', issue }));
      return {
        sentToInbox: subjects.filter((s) => evaluate(draft, s, ctx).matched)
          .length,
        inboxAlso: [],
      };
    }
    const open = unstop(draft);
    const list = rules.map((r) => (r.id === draft.id ? open : r));
    const index = list.findIndex((r) => r.id === draft.id);
    const since = at - PREVIEW_DAYS * DAY_MS;
    const { result } = runRules({
      trigger: 'change',
      source: 'editor',
      dryRun: true,
      now: at,
      me,
      work: ctx.work,
      rules: list,
      events: subjectsOf(
        snap.all.filter((e) => e.at >= since),
        snap.facts,
      ),
      issues: [],
      days: [],
      holding: new Map(),
    });
    let sentToInbox = 0;
    for (const s of result.subjects) {
      const own = s.rules.find((o) => o.ruleId === draft.id);
      if (!own?.matched) continue;
      if (sendsToInbox(own)) sentToInbox += 1;
      for (const o of s.rules) {
        if (o.ruleId === draft.id || !sendsToInbox(o)) continue;
        inboxAlso.set(o.ruleId, {
          id: o.ruleId,
          name: o.ruleName,
          above: list.findIndex((r) => r.id === o.ruleId) < index,
        });
      }
    }
    return { sentToInbox, inboxAlso: [...inboxAlso.values()] };
  };

  /**
   * A rule's Assistant turn finished (store `assistant.turns`): its draft,
   * or its answer when the recipe writes a note, becomes an Inbox item that
   * opens the conversation, and notifies. A failed one says so. Returns
   * whether an item was added.
   */
  const reviewTurn = (turn: AssistantTurn): boolean => {
    if (turn.origin.kind === 'app') return false;
    if (turn.state !== 'done' && turn.state !== 'failed') return false;
    const { ruleId } = turn.origin;
    const id = `assistant:${turn.id}`;
    if (repo.asks().some((ask) => ask.id === id)) return false;
    const rule = repo.list().find((r) => r.id === ruleId);
    const action = rule?.then.find(
      (a) => a.do === 'assistant' && a.recipeId === turn.recipeId,
    );
    const recipeName =
      turn.recipeName ||
      (action?.do === 'assistant' ? action.recipeName : '') ||
      'Draft';
    const scope = action?.do === 'assistant' ? action.scope : undefined;
    const at = turn.endedAt ?? now();
    const failed = turn.state === 'failed';
    const note = !failed && !turn.drafts;
    repo.addAsk({
      id,
      ruleId,
      issueKey: turn.issueKey ?? '',
      action: {
        do: 'assistant',
        recipeId: turn.recipeId ?? '',
        recipeName,
        ...(scope ? { scope } : {}),
      },
      review: {
        conversationId: turn.conversationId,
        ...(turn.messageId ? { messageId: turn.messageId } : {}),
        ...(!turn.issueKey && scope ? { title: scopeText(scope) } : {}),
        ...(failed ? { error: turn.error ?? 'The Assistant failed' } : {}),
        ...(failed && turn.reason === 'no-change' ? { noChange: true } : {}),
        ...(note ? { note: true } : {}),
      },
      createdAt: at,
      resolvedAt: null,
    });
    // As Inbox items do (Notify for: Inbox items), or when the rule
    // notifies too (rules only): one when it's ready, not when it starts.
    const prefs = deps.preferences();
    const wants =
      prefs.notifyFor === 'inbox' ||
      (prefs.notifyFor === 'rules' &&
        !!rule?.then.some((a) => a.do === 'notify'));
    if (wants) {
      const issue = turn.issueKey
        ? deps.issues.byKeys([turn.issueKey]).get(turn.issueKey)
        : undefined;
      deps.notify([
        {
          title: issue
            ? `${issue.key} ${issue.summary}`
            : (turn.issueKey ??
              (scope ? `Assistant · ${scopeText(scope)}` : 'Assistant')),
          body: failed
            ? turn.reason === 'no-change'
              ? noChangeText(recipeName, turn.issueKey)
              : `${recipeName} failed: ${turn.error ?? 'the Assistant failed'}`
            : note
              ? `${recipeName} ready`
              : `${recipeName} ready to review`,
          issueKey: turn.issueKey,
          ruleId,
        },
      ]);
    }
    return true;
  };

  /** Review items whose draft was dealt with leave Inbox; returns whether any did. */
  const resolveReviews = () => {
    const settled = repo.settledReviews();
    for (const id of settled) repo.resolveAsk(id, now());
    return settled.length > 0;
  };

  return {
    ensureBuiltIns,
    upgradeBuiltIns,
    reviewTurn,
    resolveReviews,
    /** Who starts Ask the Assistant runs (features/rules). */
    onDrafts(start: (requests: AssistantRequest[]) => void) {
      startDrafts = start;
    },
    checkedWeeks,
    dayInputs,
    holding,
    run,
    backfill,
    resolveAsks,
    inboxInputs,

    /**
     * After a sync: new events through `change` rules, then state rules.
     * With "Run rules after sync" off, new events are only decided silently.
     */
    afterSync(
      newEvents: StoredEvent[],
      options: { quiet?: boolean; first?: boolean } = {},
    ) {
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
      // Only events still stored.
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
          notifyInbox: !options.first,
          noDrafts: options.first ? FIRST_SYNC : undefined,
        });
      }
      run({
        trigger: 'sync',
        source: 'sync',
        dryRun: false,
        snap,
        quiet: options.quiet,
        noDrafts: options.first ? FIRST_SYNC : undefined,
      });
      resolveAsks(snap);
      prune();
    },

    /** The testing instructions field and template in use now. */
    testInUse() {
      const field = deps.testField();
      return { field, template: templateOf(involvedRaws(), field) };
    },

    /**
     * State and day rules re-checked after an edit, without side effects:
     * what holds now shows in Inbox, and counts as already holding, so an
     * edit never notifies. Summary rules wait for their slot.
     */
    recheckState() {
      const me = deps.me();
      if (!me) return;
      const facts = scope(inbox.events());
      const { days } = dayInputs();
      // Applied, so `holds` comes back, but only `holds` is used.
      const { effects } = runRules({
        trigger: 'sync',
        source: 'editor',
        dryRun: false,
        now: now(),
        me,
        work: work(),
        rules: repo.list(),
        events: [],
        issues: [...facts.values()],
        days,
        holding: holding(),
      });
      // Rules turned off, deleted or no longer state or day rules hold for
      // nothing; a summary's item stays until its next slot.
      const summaries = new Set(
        repo
          .list()
          .filter((r) => r.enabled && r.when.kind === 'summary')
          .map((r) => r.id),
      );
      const ran = new Set<string>(summaries);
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

    /**
     * What `rules.check` reads about `draft` in its place in the list,
     * every other enabled rule as saved. A dry run: nothing is stored,
     * nothing notifies, the model never runs. Null when not connected.
     */
    examine(
      input: { draft: Rule; replaces?: string },
      statuses: ProjectStatuses[],
    ): RuleExamination | null {
      const me = deps.me();
      if (!me) return null;
      const at = now();
      const { rules, draft } = withDraft(input.draft, input.replaces);
      const stored = storedFacts(statuses);
      const context = {
        ...stored,
        me,
        now: at,
        work: work(),
        notifyFor: deps.preferences().notifyFor,
      };
      const examples = ruleExamples({
        ...context,
        draft,
        rules,
        draftId: draft.id,
      });
      const open = unstop(draft);
      const stopsItself = isEventRule(draft) && draft.options.stopOnMatch;
      const unstopped = stopsItself
        ? ruleExamples({
            ...context,
            draft: open,
            rules: rules.map((r) => (r.id === draft.id ? open : r)),
            draftId: draft.id,
          })
        : examples;
      const recent = recentOf(draft, rules, me, at, stored);
      // The examples it matches add to what the last 30 days showed.
      const index = rules.findIndex((r) => r.id === draft.id);
      const inboxAlso = new Map(recent.inboxAlso.map((r) => [r.id, r]));
      if (isEventRule(draft)) {
        for (const example of unstopped) {
          if (!example.matched) continue;
          for (const o of example.outcomes) {
            if (o.ruleId === draft.id || !sendsToInbox(o)) continue;
            if (inboxAlso.has(o.ruleId)) continue;
            inboxAlso.set(o.ruleId, {
              id: o.ruleId,
              name: o.ruleName,
              above: rules.findIndex((r) => r.id === o.ruleId) < index,
            });
          }
        }
      }
      return {
        examples,
        unstopped,
        sentToInbox: recent.sentToInbox,
        inboxAlso: [...inboxAlso.values()],
        known: new Set(stored.snap.facts.keys()),
      };
    },

    /** The level changes re-deciding stored changes would write, and what they move. */
    resortPlan,
    /** What saving `rules` (absent: as saved) would move in Inbox (`rules.saveImpact`). */
    saveImpact: (rules?: Rule[]): SaveImpact => resortPlan(rules).impact,
    /** Writes the new levels only: no notifications, drafts or side effects. */
    resort() {
      const { changes } = resortPlan();
      if (changes.length > 0) repo.setLevels(changes, now());
    },

    resetBuiltIn(rule: Rule): Rule | null {
      const original = rule.builtIn ? builtInRule(rule.builtIn) : undefined;
      return original ? { ...original, id: rule.id } : null;
    },
  };
}
