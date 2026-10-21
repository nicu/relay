// The rules service: gathers subjects from local data, runs the engine,
// applies its effects (levels, matches, item state, asks, notifications) and
// logs the run. Every entry point (sync, schedule, ⌘K, the editor) calls it.

import { eventActor, eventText } from '../../shared/inbox-text';
import {
  addDays,
  DAY_MS,
  dayStart,
  isoDate,
  startOfWeek,
} from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { ProjectStatuses } from '../../shared/data/rules';
import {
  PREVIEW_DAYS,
  type RecentMatch,
  type RulePreview,
  type SaveImpact,
  type TestChange,
  type TestResult,
} from '../../shared/rules/check';
import { RULE_SCOPE } from '../../shared/data/queries';
import { noChangeText, scopeText } from '../../shared/rules/text';
import {
  ASSIGNED_OR_REPORTED,
  builtInRule,
  BUILT_IN_RULES,
} from '../../shared/rules/builtins';
import type { AssistantTurn } from '../../shared/assistant';
import {
  isEventRule,
  type Rule,
  type TriggerType,
} from '../../shared/rules/model';
import {
  stableAskId,
  type DryRunPreview,
  type PreviewItem,
} from '../../shared/rules/preview';
import type {
  RuleOutcome,
  RunResult,
  RunSource,
  SubjectResult,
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
import type {
  EventLevel,
  RuleAsk,
  RuleHit,
  RulesRepository,
} from '../db/rules';
import type { SyncStateRepository } from '../db/sync-state';
import type { WorklogRepository } from '../db/worklogs';
import {
  classifyEvents,
  runRules,
  type AssistantRequest,
  type Effect,
} from './engine';
import { endedByMatch, endedByState, doneWatched, endRules } from './ends';
import { evaluate, type Subject } from './evaluate';
import {
  changeText,
  ruleExamples,
  subjectText,
  testSubject,
  verdictOf,
} from './examples';
import {
  dayFacts,
  editedTestIssues,
  issueFacts,
  learnTemplate,
  type FactsContext,
  type IssueFacts,
} from './facts';
import {
  diffInboxes,
  newAsks,
  previewResult,
  previewScope,
  wouldBeLevels,
  wouldBeMatches,
} from './preview';

type Hit = Extract<Effect, { kind: 'hit' }>;
/** Why a first sync doesn't draft: every stored change is new to the app then. */
const FIRST_SYNC = 'Not on a first sync: those changes aren’t new';
/** Working days back that day rules look at. */
const DAYS_BACK = 10;
/** Rows the Preview's last 30 days lists; the total counts them all. */
const RECENT_ROWS = 50;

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
    'rulesRunAfterSync' | 'keepDays' | 'testTemplate' | 'notifyFor'
  >;
  /** Shows a batch of notifications (one per run at most). */
  notify: (batch: PendingNotification[]) => void;
  now?: () => number;
}

export type RulesService = ReturnType<typeof createRulesService>;

export function createRulesService(deps: RulesServiceDeps) {
  const now = deps.now ?? Date.now;
  const { rules: repo, inbox } = deps;
  /** Starts Ask the Assistant runs (features/rules: `assistant.runRecipe`). */
  let startDrafts: (requests: AssistantRequest[]) => void = () => undefined;
  /** Told when rules turned themselves off (features/rules: the list changed). */
  let rulesEnded: () => void = () => undefined;
  /** Logs, hits and notifications kept locally (Settings → run history). */
  const keep = () => keepWindow(deps.preferences());

  /** Built-ins can't be deleted: put back any that are missing. */
  const ensureBuiltIns = () => {
    const list = repo.list();
    const have = new Set(list.map((rule) => rule.builtIn).filter(Boolean));
    const missing = BUILT_IN_RULES.filter((rule) => !have.has(rule.builtIn));
    if (missing.length > 0) repo.replaceAll([...list, ...missing]);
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
        const shipped = builtInRule(rule.builtIn ?? '');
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

  /** Turns `ids` off as ended (docs/rules.md › Options, Ends). */
  const end = (ids: Set<string>) => {
    if (ids.size === 0) return false;
    repo.replaceAll(endRules(repo.list(), ids, now()));
    rulesEnded();
    return true;
  };

  /**
   * Rules due to end now: on their date, or once their issues are done.
   * Checked after sync, when issues change, on the scheduler's tick and at
   * launch. Returns whether any ended.
   */
  const checkEnds = () => {
    const list = repo.list();
    const issues = deps.issues.byKeys(doneWatched(list));
    return end(
      endedByState(
        list,
        isoDate(new Date(now())),
        (key) => issues.get(key)?.status.category,
      ),
    );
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
    trigger: TriggerType;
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
      rules: repo.list(),
      only: input.only,
      events,
      issues,
      days: keys ? [] : days,
      holding: holding(),
      noDrafts: input.noDrafts,
    });
    if (input.dryRun) return result;
    // A run over part of the issues doesn't know what else still holds.
    const applied = keys ? effects.filter((e) => e.kind !== 'holds') : effects;
    const { pending, drafts } = apply(result, applied);
    // Rules that end after their first match: this was it.
    end(endedByMatch(repo.list(), result));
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

  /**
   * The stored changes of the last PREVIEW_DAYS days decided again with
   * `rules` (absent: as saved), compared with their stored levels
   * (docs/rules.md › Saving: stored changes). A change may come in, or be
   * cleared or hidden by a rule that says so; one no rule decides any more
   * keeps its level, so nothing leaves Inbox just because it stops matching.
   * `impact` is what that moves in Inbox. Done and Not mine hold: an item's
   * events up to its clearing never show again, whatever their level.
   */
  const resortPlan = (
    rules: Rule[] = repo.list(),
  ): { changes: EventLevel[]; impact: SaveImpact } => {
    const me = deps.me();
    const none = { comesIn: 0, leaves: 0, comesInKeys: [], leavesKeys: [] };
    if (!me) return { changes: [], impact: none };
    const current = repo.levels();
    const { all, facts } = snapshot();
    const since = now() - PREVIEW_DAYS * DAY_MS;
    const decided = classifyEvents({
      rules,
      me,
      now: now(),
      events: subjectsOf(
        all.filter((e) => e.at >= since),
        facts,
      ),
    });
    const hides = new Set(
      rules
        .filter((rule) => rule.then.some((action) => action.do === 'hide'))
        .map((rule) => rule.id),
    );
    const changes = [...decided]
      .filter(([id, d]) => {
        if ((current.get(id)?.level ?? 'hidden') === d.level) return false;
        // Hidden only when a matching rule hides it: no match keeps it.
        return d.level !== 'hidden' || d.ruleIds.some((r) => hides.has(r));
      })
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
      now: now(),
    };
  };

  /**
   * A dry run over every stored event, involved issue and day, and the
   * inbox it would give next to today's (docs/rules.md → Dry run).
   */
  const previewPlan = (ruleIds?: string[], draft?: Rule) => {
    const me = deps.me();
    if (!me) return null;
    const at = now();
    // An unsaved rule runs alone: a new one first in the list, as it would
    // be created; unsaved edits to a saved rule in that rule's place.
    const saved = repo.list();
    const unsaved = { ...draft, enabled: true, problem: undefined } as Rule;
    const rules = draft
      ? saved.some((r) => r.id === draft.id)
        ? saved.map((r) => (r.id === draft.id ? unsaved : r))
        : [unsaved, ...saved]
      : saved;
    if (draft) ruleIds = [draft.id];
    const { run, running } = previewScope(rules, ruleIds);
    const { all, facts } = snapshot();
    const involved = new Set(
      RULE_SCOPE.flatMap((view) => deps.issues.list(view)).map((i) => i.key),
    );
    const issues = [...facts.values()].filter((i) => involved.has(i.key));
    const { days, logged } = dayInputs();
    const events = subjectsOf(all, facts);
    const engine = {
      trigger: 'demand' as const,
      source: 'dry-run' as const,
      dryRun: true,
      now: at,
      me,
    };
    // Every running rule in list order, as a sync runs them, so a stop
    // outside the run still blocks the run's rules; only the run's own
    // changes are kept below.
    const { result, effects } = runRules({
      ...engine,
      keepEffects: true,
      rules,
      events,
      issues,
      days,
      holding: holding(),
    });
    const levelsOf = (list: Effect[]) =>
      new Map(
        list.flatMap((e) =>
          e.kind === 'level' ? [[e.eventId, e] as const] : [],
        ),
      );
    // The same events without the run's rules: what those rules change.
    const without = ruleIds
      ? levelsOf(
          runRules({
            ...engine,
            rules: rules.filter((r) => !run.has(r.id)),
            events,
            issues: [],
            days: [],
            holding: new Map(),
          }).effects,
        )
      : null;

    const holds: { ruleId: string; subjects: string[] }[] = [];
    const fresh: RuleAsk[] = [];
    const drafts: AssistantRequest[] = [];
    const hitsByEvent = new Map<string, Hit[]>();
    const hitsBySubject = new Map<string, Hit[]>();
    const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
      const list = map.get(key);
      if (list) list.push(value);
      else map.set(key, [value]);
    };
    for (const effect of effects) {
      if (effect.kind === 'holds') holds.push(effect);
      else if (effect.kind === 'ask' && run.has(effect.ask.ruleId))
        fresh.push(effect.ask);
      else if (effect.kind === 'assistant' && run.has(effect.request.ruleId))
        drafts.push(effect.request);
      else if (effect.kind === 'hit' && run.has(effect.ruleId)) {
        if (effect.eventId) push(hitsByEvent, effect.eventId, effect);
        push(hitsBySubject, `${effect.ruleId}\u0000${effect.subject}`, effect);
      }
    }
    const stored = repo.levels();
    const active = repo.matches().filter((m) => m.active);
    const allAsks = repo.asks();
    const open = allAsks.filter((a) => a.resolvedAt === null);
    const levels = wouldBeLevels({
      events: all,
      stored,
      full: levelsOf(effects),
      without,
      run,
      running,
    });
    const matches = wouldBeMatches(active, holds, run, at);
    const added = newAsks(allAsks, fresh);
    const base = {
      events: all,
      states: inbox.states(),
      issues: deps.issues.byKeys([
        ...all.map((e) => e.issueKey),
        ...active.map((m) => m.subject),
        ...matches.map((m) => m.subject),
        ...open.map((a) => a.issueKey),
        ...added.map((a) => a.issueKey),
      ]),
      rules,
      logged,
      now: at,
    };
    const today = buildInbox({
      ...base,
      levels: stored,
      matches: active,
      asks: open,
    });
    const would = buildInbox({
      ...base,
      levels,
      matches,
      asks: [...open, ...added],
    });

    const byEvent = new Map<string, SubjectResult>();
    const bySubject = new Map<string, SubjectResult>();
    for (const s of result.subjects) {
      if (s.eventId) byEvent.set(s.eventId, s);
      else bySubject.set(s.subject, s);
    }
    const eventsByIssue = new Map<string, StoredEvent[]>();
    for (const event of all) push(eventsByIssue, event.issueKey, event);
    return {
      at,
      me,
      rules,
      run,
      result,
      facts,
      days,
      checked: issues.length + days.length,
      stored,
      levels,
      active,
      holds: new Map(holds.map((h) => [h.ruleId, new Set(h.subjects)])),
      added: new Map(added.map((a) => [a.id, a])),
      hitsByEvent,
      hitsBySubject,
      byEvent,
      bySubject,
      eventsById: new Map(all.map((e) => [e.id, e])),
      eventsByIssue,
      drafts,
      draftIssues: deps.issues.byKeys(
        drafts.flatMap((d) => (d.issueKey ? [d.issueKey] : [])),
      ),
      diff: diffInboxes(today, would),
    };
  };
  type PreviewPlan = NonNullable<ReturnType<typeof previewPlan>>;
  type Entry = PreviewPlan['diff'][number];

  /** The rule and subject of a `rule:<ruleId>:<subject>` item. */
  const ruleItem = (item: PreviewItem['item']) => {
    const ruleId = item.rule?.id;
    const prefix = `rule:${ruleId}:`;
    if (!ruleId || !item.id.startsWith(prefix)) return null;
    return { ruleId, subject: item.id.slice(prefix.length) };
  };

  /** Whether an ask came from this subject (its id carries the event). */
  const askFrom = (
    ask: RuleAsk,
    s: Pick<SubjectResult, 'subject' | 'eventId'>,
  ) => {
    if (s.subject !== ask.issueKey) return false;
    if (!s.eventId) return true;
    const rest = ask.id.slice(`ask:${ask.ruleId}:${s.eventId}`.length);
    return (
      ask.id.startsWith(`ask:${ask.ruleId}:${s.eventId}`) &&
      (rest === '' || rest.startsWith(':'))
    );
  };

  /** The id a preview item goes by: an ask's without its run time. */
  const previewId = (item: PreviewItem['item']) =>
    item.ask ? stableAskId(item.id) : item.id;

  /** The asks an item makes, when it's a new ask. */
  const askOf = (plan: PreviewPlan, entry: Entry) =>
    entry.item.ask ? plan.added.get(entry.item.id) : undefined;

  /** The run's subjects an ask came from (its issue, or one of its events). */
  const askSources = (plan: PreviewPlan, ask: RuleAsk) =>
    [
      plan.bySubject.get(ask.issueKey),
      ...(plan.eventsByIssue.get(ask.issueKey) ?? []).map((e) =>
        plan.byEvent.get(e.id),
      ),
    ].filter((s): s is SubjectResult => !!s && askFrom(ask, s));

  /**
   * The subjects behind items, in run order: an issue's events whole, a
   * check's or an ask's subject narrowed to its rule.
   */
  const subjectsBehind = (plan: PreviewPlan, entries: Entry[]) => {
    const wanted = new Map<SubjectResult, Set<string> | null>();
    const want = (s: SubjectResult | undefined, ruleId: string | null) => {
      if (!s) return;
      const before = wanted.get(s);
      if (before === null) return;
      if (ruleId === null) wanted.set(s, null);
      else wanted.set(s, new Set([...(before ?? []), ruleId]));
    };
    for (const entry of entries) {
      const { item } = entry;
      if (item.id.startsWith('issue:')) {
        for (const e of item.events) want(plan.byEvent.get(e.id), null);
        continue;
      }
      const ask = askOf(plan, entry);
      if (ask) {
        for (const s of askSources(plan, ask)) want(s, ask.ruleId);
        continue;
      }
      const target = ruleItem(item);
      if (target) want(plan.bySubject.get(target.subject), target.ruleId);
    }
    return plan.result.subjects.flatMap((s) => {
      if (!wanted.has(s)) return [];
      const rules = wanted.get(s);
      return [
        rules ? { ...s, rules: s.rules.filter((o) => rules.has(o.ruleId)) } : s,
      ];
    });
  };

  /**
   * What Ask the Assistant would draft: one item each, as its Inbox item
   * reads once the draft is ready, with the outcomes that asked for it
   * (copied before applying's marks: applying a preview never drafts).
   */
  const draftItems = (plan: PreviewPlan): PreviewItem[] => {
    // An event rule asks once per matching change: one item per issue.
    const seen = new Set<string>();
    return plan.drafts.flatMap((request): PreviewItem[] => {
      const issue = request.issueKey
        ? plan.draftIssues.get(request.issueKey)
        : undefined;
      const where = request.issueKey ?? `${request.recipeId}`;
      const id = `draft:${request.ruleId}:${where}`;
      if (seen.has(id)) return [];
      seen.add(id);
      const outcomes = plan.result.subjects
        .filter((s) => !request.issueKey || s.subject === request.issueKey)
        .flatMap((s) =>
          s.rules.filter(
            (o) =>
              o.ruleId === request.ruleId &&
              o.actions.some(
                (a) => a.do === 'assistant' && a.status !== 'skipped',
              ),
          ),
        );
      const item: PreviewItem = {
        item: {
          id,
          group: 'ask',
          ...(issue
            ? {
                issue: {
                  key: issue.key,
                  summary: issue.summary,
                  status: issue.status,
                  type: issue.type,
                  epic: issue.epic,
                },
              }
            : {}),
          events: [],
          ask: {
            id,
            text: `${request.recipeName || 'Draft'} ready to review`,
            review: {
              conversationId: '',
              ...(request.issueKey ? { issueKey: request.issueKey } : {}),
              ...(request.scope ? { title: scopeText(request.scope) } : {}),
            },
          },
          at: plan.at,
          unread: true,
          unreadFrom: 0,
          readThrough: 0,
        },
        change: 'drafts',
        outcomes: structuredClone(outcomes),
      };
      return [item];
    });
  };

  /** The preview as the modal shows it: changes, each with why. */
  const toPreview = (plan: PreviewPlan): DryRunPreview => {
    const { rules } = plan;
    const drafts = draftItems(plan);
    // Past events never notify again; applying never notifies, snoozes or
    // marks read. Marks the outcomes the items share.
    const result = previewResult(plan.result, subjectsBehind(plan, plan.diff));
    const rulesById = new Map(rules.map((r) => [r.id, r]));
    const daysById = new Map(plan.days.map((d) => [d.day, d]));
    const ctx = { me: plan.me, now: plan.at };
    /** A rule that matched before and doesn't now, with its trace. */
    const unmatched = (ruleId: string, subject: Subject): RuleOutcome[] => {
      const rule = rulesById.get(ruleId);
      if (!rule) return [];
      const { matched, trace } = evaluate(rule, subject, ctx);
      return [
        {
          ruleId,
          ruleName: rule.name,
          matched,
          conditions: trace,
          actions: [],
        },
      ];
    };

    const outcomesOf = (entry: Entry): RuleOutcome[] => {
      const { item, change } = entry;
      if (item.id.startsWith('issue:')) {
        return item.events.flatMap((e) => {
          const ran = plan.byEvent.get(e.id)?.rules ?? [];
          const before = plan.stored.get(e.id);
          const stored = plan.eventsById.get(e.id);
          const issue = plan.facts.get(e.issueKey);
          if (
            change !== 'leaves' ||
            before?.level !== 'needs_me' ||
            !stored ||
            !issue
          ) {
            return ran;
          }
          const subject: Subject = { kind: 'event', issue, event: stored };
          const lost = before.ruleIds.filter(
            (id) => plan.run.has(id) && !ran.some((o) => o.ruleId === id),
          );
          return [...ran, ...lost.flatMap((id) => unmatched(id, subject))];
        });
      }
      const ask = askOf(plan, entry);
      if (ask) {
        return askSources(plan, ask).flatMap((s) =>
          s.rules.filter((o) => o.ruleId === ask.ruleId),
        );
      }
      const target = ruleItem(item);
      if (!target) return [];
      const ran = (plan.bySubject.get(target.subject)?.rules ?? []).filter(
        (o) => o.ruleId === target.ruleId,
      );
      if (ran.length > 0 || change !== 'leaves') return ran;
      const issue = plan.facts.get(target.subject);
      const day = daysById.get(target.subject);
      const subject: Subject | null = issue
        ? { kind: 'issue', issue }
        : day
          ? { kind: 'day', day }
          : null;
      return subject ? unmatched(target.ruleId, subject) : [];
    };

    return {
      at: plan.at,
      ruleIds: [...plan.run],
      checked: plan.checked,
      items: [
        ...plan.diff.map((entry) => ({
          item: { ...entry.item, id: previewId(entry.item) },
          change: entry.change,
          outcomes: outcomesOf(entry),
        })),
        ...drafts,
      ],
      ruleNames: Object.fromEntries(rules.map((r) => [r.id, r.name])),
      result,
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

  /**
   * The draft's catches over the last 30 days, each against Inbox today:
   * stored changes for an event rule; for a state or day rule, the issues
   * and workdays it holds for now. An item leaves only when a rule
   * explicitly hides or clears its change.
   */
  const recentOf = (
    draft: Rule,
    rules: Rule[],
    me: string,
    at: number,
    stored: ReturnType<typeof storedFacts>,
  ): RulePreview['recent'] => {
    const { snap, days } = stored;
    const ctx = { me, now: at };
    const found: RecentMatch[] = [];
    if (isEventRule(draft)) {
      const since = at - PREVIEW_DAYS * DAY_MS;
      const events = subjectsOf(
        snap.all.filter((e) => e.at >= since),
        snap.facts,
      );
      const { result, effects } = runRules({
        trigger: 'change',
        source: 'editor',
        dryRun: true,
        now: at,
        me,
        rules,
        events,
        issues: [],
        days: [],
        holding: new Map(),
      });
      const levels = repo.levels();
      const decided = new Map(
        effects.flatMap((e) => (e.kind === 'level' ? [[e.eventId, e]] : [])),
      );
      const byId = new Map(events.map((s) => [s.event.id, s]));
      for (const s of result.subjects) {
        if (!s.eventId || !s.rules.some((o) => o.ruleId === draft.id)) continue;
        const subject = byId.get(s.eventId);
        const now = decided.get(s.eventId);
        if (!subject || now?.kind !== 'level') continue;
        const before = levels.get(s.eventId)?.level ?? 'hidden';
        const explicit =
          now.level === 'clears' ||
          s.rules.some((o) =>
            o.actions.some((a) => a.do === 'hide' && a.status !== 'skipped'),
          );
        found.push({
          issueKey: subject.issue.key,
          issueTitle: subject.issue.summary,
          eventId: s.eventId,
          at: subject.event.at,
          text: changeText(subject.event, subject.issue),
          change:
            now.level === 'needs_me' && before !== 'needs_me'
              ? 'comes_in'
              : before === 'needs_me' && now.level !== 'needs_me' && explicit
                ? 'leaves'
                : 'same',
        });
      }
    } else {
      const holdingNow = holding().get(draft.id) ?? new Set<string>();
      const involved = new Set(
        RULE_SCOPE.flatMap((view) => deps.issues.list(view)).map((i) => i.key),
      );
      const subjects: Subject[] =
        draft.subject === 'day'
          ? days.map((day) => ({ kind: 'day', day }))
          : [...snap.facts.values()]
              .filter((issue) => involved.has(issue.key))
              .map((issue) => ({ kind: 'issue', issue }));
      for (const subject of subjects) {
        if (!evaluate(draft, subject, ctx).matched) continue;
        const day = subject.kind === 'day' ? subject.day.day : undefined;
        const text = subjectText(subject, draft, ctx);
        const key = day ?? text.issueKey ?? '';
        found.push({
          issueKey: key,
          issueTitle: text.issueTitle ?? key,
          at: day
            ? dayStart(day)
            : subject.kind === 'issue'
              ? subject.issue.updatedAt
              : at,
          text: text.text,
          change: holdingNow.has(key) ? 'same' : 'comes_in',
        });
      }
    }
    found.sort((a, b) => b.at - a.at);
    return { total: found.length, rows: found.slice(0, RECENT_ROWS) };
  };

  /** Makes the kept changes of a fresh preview; returns how many items changed. */
  const applyPlan = (plan: PreviewPlan, itemIds: string[]) => {
    const keep = new Set(itemIds);
    const kept = plan.diff.filter((e) => keep.has(previewId(e.item)));
    if (kept.length === 0) return 0;
    const at = plan.at;
    const sameIds = (a: string[], b: string[]) =>
      a.length === b.length && a.every((id) => b.includes(id));
    const levels: EventLevel[] = [];
    const hitKeys = new Set<string>();
    const hits: RuleHit[] = [];
    const hit = (h: Hit) => {
      const key = `${h.ruleId}\u0000${h.subject}\u0000${h.eventId ?? ''}`;
      if (hitKeys.has(key)) return;
      hitKeys.add(key);
      hits.push({
        ruleId: h.ruleId,
        subject: h.subject,
        eventId: h.eventId ?? null,
        at,
      });
    };
    const hitsOf = (ruleId: string, subject: string) =>
      plan.hitsBySubject.get(`${ruleId}\u0000${subject}`) ?? [];
    const subjects = new Map<string, Set<string>>();
    const subjectsOfRule = (ruleId: string) => {
      let set = subjects.get(ruleId);
      if (!set) {
        set = new Set(
          plan.active.filter((m) => m.ruleId === ruleId).map((m) => m.subject),
        );
        subjects.set(ruleId, set);
      }
      return set;
    };
    const asks: RuleAsk[] = [];

    for (const entry of kept) {
      const { item, change } = entry;
      if (item.id.startsWith('issue:')) {
        const key = item.id.slice('issue:'.length);
        for (const event of plan.eventsByIssue.get(key) ?? []) {
          const next = plan.levels.get(event.id);
          const before = plan.stored.get(event.id);
          if (!next) continue;
          if (
            before?.level === next.level &&
            sameIds(before.ruleIds, next.ruleIds)
          ) {
            continue;
          }
          levels.push(next);
          for (const h of plan.hitsByEvent.get(event.id) ?? []) {
            if (!before?.ruleIds.includes(h.ruleId)) hit(h);
          }
        }
        continue;
      }
      const ask = askOf(plan, entry);
      if (ask) {
        asks.push(ask);
        for (const h of hitsOf(ask.ruleId, ask.issueKey)) {
          if (askFrom(ask, { subject: h.subject, eventId: h.eventId })) hit(h);
        }
        // A state rule's ask is made when it starts to hold: start the match
        // too, or the next sync asks again.
        if (plan.holds.get(ask.ruleId)?.has(ask.issueKey)) {
          subjectsOfRule(ask.ruleId).add(ask.issueKey);
        }
        continue;
      }
      const target = ruleItem(item);
      if (!target) continue;
      const set = subjectsOfRule(target.ruleId);
      if (change === 'leaves') {
        set.delete(target.subject);
      } else {
        set.add(target.subject);
        for (const h of hitsOf(target.ruleId, target.subject)) {
          if (!h.eventId) hit(h);
        }
      }
    }

    // The log holds only what was kept, as applying treated it.
    const logged = previewResult(
      { ...plan.result, dryRun: false },
      subjectsBehind(plan, kept),
    );
    transaction(deps.db, () => {
      if (levels.length > 0) repo.setLevels(levels, at);
      for (const [ruleId, set] of subjects) {
        repo.syncMatches(ruleId, [...set], at);
      }
      for (const ask of asks) repo.addAsk(ask);
      const runId = repo.logRun(logged);
      if (hits.length > 0) repo.addHits(hits, runId);
    });
    return kept.length;
  };

  /**
   * A rule's Assistant turn finished (store `assistant.turns`): its draft
   * becomes an Inbox item that opens the conversation, and notifies. A
   * failed one says so. Returns whether an item was added.
   */
  const reviewTurn = (turn: AssistantTurn): boolean => {
    if (turn.origin.kind === 'app') return false;
    if (turn.state !== 'done' && turn.state !== 'failed') return false;
    if (turn.state === 'done' && !turn.drafts) return false;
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
    /** Who hears that rules ended (features/rules). */
    onEnded(listener: () => void) {
      rulesEnded = listener;
    },
    checkEnds,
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
      // A rule past its date doesn't run again.
      checkEnds();
      const snap = snapshot();
      const prune = () => {
        const before = now() - keep();
        repo.prune(before);
        deps.notifications.prune(before);
      };
      if (!deps.preferences().rulesRunAfterSync) {
        backfill(snap);
        resolveAsks(snap);
        checkEnds();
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
      // Issues the sync moved to Done end the rules made for them.
      checkEnds();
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

    /** Rules.preview: what a dry run would change in Inbox. Null when not connected. */
    /** `draft`: an unsaved rule (Rule from an event), previewed alone. */
    preview(ruleIds?: string[], draft?: Rule): DryRunPreview | null {
      const plan = previewPlan(ruleIds, draft);
      return plan ? toPreview(plan) : null;
    },

    /**
     * Rules.applyPreview: a fresh preview with the same rules, then only the
     * kept items' levels, matches and asks. Never notifies, snoozes or marks
     * read. Null when not connected.
     */
    applyPreview(ruleIds: string[] | undefined, itemIds: string[]) {
      const plan = previewPlan(ruleIds);
      return plan ? applyPlan(plan, itemIds) : null;
    },

    /**
     * Rules.previewRule: the editor's Preview of `draft` in its place in the
     * list, every other enabled rule as saved. A dry run: nothing is stored,
     * nothing notifies, the model never runs. Null when not connected.
     */
    previewRule(
      input: { draft: Rule; replaces?: string },
      statuses: ProjectStatuses[],
    ): RulePreview | null {
      const me = deps.me();
      if (!me) return null;
      const at = now();
      const { rules, draft } = withDraft(input.draft, input.replaces);
      const stored = storedFacts(statuses);
      const examples = ruleExamples({
        ...stored,
        draft,
        rules,
        draftId: draft.id,
        me,
        now: at,
        notifyFor: deps.preferences().notifyFor,
      });
      return {
        at,
        examples,
        recent: recentOf(draft, rules, me, at, stored),
      };
    },

    /**
     * Rules.testChange: one change against every rule (the draft in its
     * place, when given), as a dry run. Null when not connected.
     */
    testChange(
      input: { change: TestChange; draft?: Rule; replaces?: string },
      statuses: ProjectStatuses[],
    ): TestResult | null {
      const me = deps.me();
      if (!me) return null;
      const at = now();
      const placed = input.draft
        ? withDraft(input.draft, input.replaces)
        : { rules: repo.list(), draft: undefined };
      const { issues, events } = storedFacts(statuses);
      const subject = testSubject(input.change, {
        me,
        now: at,
        issues,
        events,
        statuses,
      });
      return verdictOf(subject, {
        rules: placed.rules,
        draftId: placed.draft?.id,
        me,
        now: at,
        notifyFor: deps.preferences().notifyFor,
      });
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
