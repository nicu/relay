// The rules engine: runs rules over subjects and returns a JSON result plus
// the effects to apply. Pure: storage, notifications and the inbox are the
// caller's (service.ts), so dry runs and applied runs share one path. What
// each action does is the table in actions.ts.

import { plural } from '../../shared/format';
import type { Rule } from '../../shared/rules/model';
import type {
  ConditionTrace,
  Level,
  RuleOutcome,
  RunResult,
  RunSource,
  RunTrigger,
  SubjectResult,
} from '../../shared/rules/run';
import type { StoredEvent } from '../db/inbox';
import {
  placeholders,
  runActions,
  runSummaryActions,
  subjectKey,
  type ActionRun,
  type Levels,
} from './actions';
import type { Effect } from './effects';
import { evaluate, type EvalContext, type Subject } from './evaluate';
import type { DayFacts, IssueFacts, WorkContext } from './facts';

export interface EngineInput {
  /** Which kinds run (`RunTrigger`): change, state and day, summary, or all. */
  trigger: RunTrigger;
  source: RunSource;
  dryRun: boolean;
  /**
   * A dry run that still returns every effect it would have (the preview):
   * the result reads as a dry run, the caller decides what to apply.
   */
  keepEffects?: boolean;
  now: number;
  /** The user's account id. */
  me: string;
  /** The user's working days and hours. */
  work: WorkContext;
  /** Every rule, in list order; disabled ones are skipped. */
  rules: Rule[];
  /** Only these rules run (the summaries due, or a check of some rules). */
  only?: string[];
  /** Event subjects (new events on `change`; stored ones on a check). */
  events: { event: StoredEvent; issue: IssueFacts }[];
  /** Issue subjects for state and summary rules. */
  issues: IssueFacts[];
  /** Day subjects for day rules. */
  days: DayFacts[];
  /** State rules: the subjects each one already held for before this run. */
  holding: Map<string, Set<string>>;
  /**
   * Why Ask the Assistant doesn't draft in this run (a first sync, where
   * every stored change is new to the app): it's skipped with this reason.
   */
  noDrafts?: string;
}

/** Each kind of rule a run of this trigger looks at. */
const RUNS: Record<RunTrigger, Rule['when']['kind'][]> = {
  change: ['change'],
  sync: ['state', 'day'],
  schedule: ['summary'],
  check: ['change', 'state', 'day', 'summary'],
};

/** One run in progress: what it was given and what it has found. */
interface Run extends ActionRun {
  input: EngineInput;
  ctx: EvalContext;
  /** The rules of a kind this run looks at, in list order. */
  rulesOf: (...kinds: Rule['when']['kind'][]) => Rule[];
  effects: Effect[];
  subjects: SubjectResult[];
  evaluated: number;
}

function startRun(input: EngineInput): Run {
  const { dryRun, now } = input;
  const kinds = new Set(RUNS[input.trigger]);
  const effects: Effect[] = [];
  const keep = !dryRun || !!input.keepEffects;
  const runs = (rule: Rule) =>
    rule.enabled &&
    !rule.problem &&
    kinds.has(rule.when.kind) &&
    (!input.only || input.only.includes(rule.id));
  return {
    input,
    dryRun,
    now,
    noDrafts: input.noDrafts,
    done: dryRun ? 'would_run' : 'done',
    emit: (effect) => {
      if (keep) effects.push(effect);
    },
    generalRuns: new Map(),
    ctx: { me: input.me, now, work: input.work },
    rulesOf: (...wanted) =>
      input.rules.filter(
        (rule) => runs(rule) && wanted.includes(rule.when.kind),
      ),
    effects,
    subjects: [],
    evaluated: 0,
  };
}

/** A rule's result before its actions. */
const outcomeOf = (
  rule: Rule,
  matched: boolean,
  conditions: ConditionTrace[],
): RuleOutcome => ({
  ruleId: rule.id,
  ruleName: rule.name,
  matched,
  conditions,
  actions: [],
});

/** Runs a matched rule's actions; returns whether later rules should stop. */
function act(
  run: Run,
  rule: Rule,
  subject: Subject,
  held: boolean,
  outcome: RuleOutcome,
  levels: Levels,
) {
  const key = subjectKey(subject);
  const eventId = subject.kind === 'event' ? subject.event.id : undefined;
  runActions(rule, outcome, held, {
    run,
    subject,
    key,
    issueKey: subject.kind === 'day' ? undefined : subject.issue.key,
    eventId,
    values: placeholders(subject, rule, run.input.work),
    levels,
  });
  if (!held) run.emit({ kind: 'hit', ruleId: rule.id, subject: key, eventId });
  return subject.kind === 'event' && rule.options.stopOnMatch;
}

/** Every applicable rule over one subject, in list order, until one stops. */
function overRules(
  run: Run,
  rules: Rule[],
  subject: Subject,
  held: (rule: Rule) => boolean,
  onMatch?: (rule: Rule) => void,
) {
  run.evaluated++;
  const levels: Levels = { needs: new Set(), clears: new Set() };
  const matched: RuleOutcome[] = [];
  for (const rule of rules) {
    const found = evaluate(rule, subject, run.ctx);
    if (!found.matched) continue;
    const outcome = outcomeOf(rule, true, found.trace);
    const stop = act(run, rule, subject, held(rule), outcome, levels);
    matched.push(outcome);
    onMatch?.(rule);
    if (stop) break;
  }
  return { levels, matched };
}

/** Inbox wins over clearing, clearing over hiding. */
function levelOf(levels: Levels, matched: RuleOutcome[]) {
  const level: Level =
    levels.needs.size > 0
      ? 'needs_me'
      : levels.clears.size > 0
        ? 'clears'
        : 'hidden';
  // Rules that set the level, else the ones that matched (who hid it).
  const ruleIds =
    level === 'needs_me'
      ? [...levels.needs]
      : level === 'clears'
        ? [...levels.clears]
        : matched.map((m) => m.ruleId);
  return { level, ruleIds };
}

/** Events: change rules. Each gets its level, even on a dry run (classifyEvents). */
function runEvents(run: Run) {
  const { input } = run;
  const rules = run.rulesOf('change');
  if (rules.length === 0 && input.trigger !== 'change') return;
  for (const { event, issue } of input.events) {
    const subject: Subject = { kind: 'event', issue, event };
    const { levels, matched } = overRules(run, rules, subject, () => false);
    const { level, ruleIds } = levelOf(levels, matched);
    run.effects.push({ kind: 'level', eventId: event.id, level, ruleIds });
    run.subjects.push({
      subject: issue.key,
      eventId: event.id,
      title: issue.summary,
      level,
      rules: matched,
    });
  }
}

/** State and day rules: each issue or workday as it is now. */
function runStates(run: Run) {
  const { input } = run;
  if (!RUNS[input.trigger].some((k) => k === 'state' || k === 'day')) return;
  const stateRules = run.rulesOf('state', 'day');
  const holds = new Map(stateRules.map((rule) => [rule.id, [] as string[]]));
  const groups: { rules: Rule[]; subjects: Subject[] }[] = [
    {
      rules: stateRules.filter((rule) => rule.when.kind === 'state'),
      subjects: input.issues.map((issue) => ({ kind: 'issue', issue })),
    },
    {
      rules: stateRules.filter((rule) => rule.when.kind === 'day'),
      subjects: input.days.map((day) => ({ kind: 'day', day })),
    },
  ];
  for (const { rules, subjects } of groups) {
    if (rules.length === 0) continue;
    for (const subject of subjects) {
      const key = subjectKey(subject);
      const { matched } = overRules(
        run,
        rules,
        subject,
        (rule) => input.holding.get(rule.id)?.has(key) ?? false,
        (rule) => holds.get(rule.id)?.push(key),
      );
      if (matched.length > 0) {
        run.subjects.push({
          subject: key,
          title: subject.kind === 'day' ? key : subject.issue.summary,
          rules: matched,
        });
      }
    }
  }
  for (const [ruleId, subjects] of holds) {
    run.emit({ kind: 'holds', ruleId, subjects });
  }
}

/** The issues a summary rule matches now, each with its trace. */
function summaryMatches(run: Run, rule: Rule, issues: IssueFacts[]) {
  const traces: ConditionTrace[] = [];
  const keys: string[] = [];
  for (const issue of issues) {
    const { matched, trace } = evaluate(
      rule,
      { kind: 'issue', issue },
      run.ctx,
    );
    if (!matched) continue;
    keys.push(issue.key);
    traces.push({
      label: issue.key,
      ok: true,
      seen: issue.summary,
      rows: trace,
    });
  }
  return { keys, traces };
}

/**
 * One summary rule's slot, over the issues matching now. Nothing when none
 * do, and every slot that has matches, not only the first. One with no If
 * rows is a plain timer: its actions run at every slot, on no issues (a
 * skill on My work, a reminder).
 */
function runSummary(run: Run, rule: Rule) {
  run.evaluated++;
  const timer = rule.if.conditions.length === 0;
  const issues = timer ? [] : run.input.issues;
  const { keys, traces } = summaryMatches(run, rule, issues);
  // The previous slot's item goes either way: the next slot replaces it.
  run.emit({
    kind: 'summary',
    ruleId: rule.id,
    slot: String(run.now),
    keys: rule.then.some((a) => a.do === 'needs_me') ? keys : [],
  });
  if (keys.length === 0 && !timer) return;
  const outcome = outcomeOf(rule, true, traces);
  const count = plural(keys.length, 'issue');
  runSummaryActions(rule, outcome, {
    run,
    work: run.input.work,
    keys,
    timer,
    count,
    values: { count: String(keys.length), keys: keys.join(', ') },
  });
  run.emit({ kind: 'hit', ruleId: rule.id, subject: keys.join(', ') });
  run.subjects.push({
    subject: timer ? rule.name : keys.join(', '),
    title: timer ? rule.name : `${rule.name} · ${count}`,
    rules: [outcome],
  });
}

function resultOf(run: Run): RunResult {
  const { trigger, source, dryRun, now } = run.input;
  const outcomes = run.subjects.flatMap((s) => s.rules);
  const actions = outcomes.flatMap((o) => o.actions);
  return {
    at: now,
    trigger,
    source,
    dryRun,
    subjects: run.subjects,
    summary: {
      subjects: run.evaluated,
      matched: outcomes.length,
      actions: actions.filter((a) => a.status !== 'skipped').length,
      skipped: actions.filter((a) => a.status === 'skipped').length,
    },
  };
}

export function runRules(input: EngineInput): {
  result: RunResult;
  effects: Effect[];
} {
  const run = startRun(input);
  runEvents(run);
  runStates(run);
  for (const rule of run.rulesOf('summary')) runSummary(run, rule);
  return { result: resultOf(run), effects: run.effects };
}

/** Levels for events under the current rules, without side effects (re-sort, backfill). */
export function classifyEvents(
  input: Pick<EngineInput, 'rules' | 'events' | 'me' | 'now' | 'work'>,
): Map<string, { level: Level; ruleIds: string[] }> {
  const { effects } = runRules({
    ...input,
    trigger: 'change',
    source: 'resort',
    dryRun: true,
    issues: [],
    days: [],
    holding: new Map(),
  });
  const levels = new Map<string, { level: Level; ruleIds: string[] }>();
  for (const effect of effects) {
    if (effect.kind === 'level') {
      levels.set(effect.eventId, {
        level: effect.level,
        ruleIds: effect.ruleIds,
      });
    }
  }
  return levels;
}
