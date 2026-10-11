// The rules engine: runs rules over subjects and returns a JSON result plus
// the effects to apply. Pure: storage, notifications and the inbox are the
// caller's (features/rules.ts), so dry runs and applied runs share one path.

import {
  JIRA_ACTIONS,
  firesOn,
  type Action,
  type Rule,
  type TriggerType,
} from '../../shared/rules/model';
import type {
  ActionOutcome,
  Level,
  RuleOutcome,
  RunResult,
  RunSource,
  SubjectResult,
} from '../../shared/rules/run';
import {
  ACTION_LABELS,
  actionSummary,
  fillPlaceholders,
} from '../../shared/rules/text';
import type { StoredEvent } from '../db/inbox';
import type { RuleAsk } from '../db/rules';
import {
  evaluate,
  isEventRule,
  type EvalContext,
  type Subject,
} from './evaluate';
import type { DayFacts, IssueFacts } from './facts';

export interface EngineInput {
  trigger: TriggerType;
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
  /** Every rule, in list order; disabled ones are skipped. */
  rules: Rule[];
  /** Only these rules run (a scheduled rule, "Run rule …"). */
  only?: string[];
  /** Event subjects (new events on `change`; stored ones on demand). */
  events: { event: StoredEvent; issue: IssueFacts }[];
  /** Issue subjects for state rules. */
  issues: IssueFacts[];
  /** Day subjects for day rules. */
  days: DayFacts[];
  /** State rules: the subjects each one already held for before this run. */
  holding: Map<string, Set<string>>;
  /**
   * Settings → "Ask before any rule changes Jira": true overrides each
   * action's `askFirst`. Not read yet, on purpose: every Jira action already
   * asks first (rules never change Jira on their own today), so the setting
   * has no effect until an action can run without asking.
   */
  askBeforeJira?: boolean;
}

export type Effect =
  | { kind: 'level'; eventId: string; level: Level; ruleIds: string[] }
  /** The complete set of subjects a state rule holds for now. */
  | { kind: 'holds'; ruleId: string; subjects: string[] }
  | {
      kind: 'notify';
      title: string;
      body?: string;
      issueKey?: string;
      eventId?: string;
      ruleId: string;
    }
  | { kind: 'snooze'; itemId: string; until: number }
  | { kind: 'markRead'; itemId: string; through: number }
  | { kind: 'ask'; ask: RuleAsk }
  | { kind: 'hit'; ruleId: string; subject: string; eventId?: string };

const MAX_DEPTH = 3;

const subjectKey = (subject: Subject) =>
  subject.kind === 'day' ? subject.day.day : subject.issue.key;

/** The inbox item a subject's side effects act on. */
const itemId = (subject: Subject, rule: Rule) =>
  subject.kind === 'event'
    ? `issue:${subject.issue.key}`
    : `rule:${rule.id}:${subjectKey(subject)}`;

function placeholders(subject: Subject) {
  if (subject.kind === 'day')
    return { key: subject.day.day, title: subject.day.day };
  const { issue } = subject;
  const event = subject.kind === 'event' ? subject.event : undefined;
  return {
    key: issue.key,
    title: issue.summary,
    actor: event?.actor?.name ?? '',
    'status.from': event?.from ?? '',
    'status.to': event?.to ?? issue.status.name,
    lastComment:
      event?.type === 'comment' || event?.type === 'mention'
        ? (event.body ?? '')
        : '',
  };
}

interface SubjectRun {
  subject: Subject;
  /** For state rules: the subject was already held before this run. */
  held: boolean;
}

export function runRules(input: EngineInput): {
  result: RunResult;
  effects: Effect[];
} {
  const { trigger, dryRun, now } = input;
  const ctx: EvalContext = { me: input.me, now };
  const effects: Effect[] = [];
  const keep = !dryRun || !!input.keepEffects;
  /** Effects that change something; a dry run only reports them. */
  const apply = (effect: Effect) => {
    if (keep) effects.push(effect);
  };
  const subjects: SubjectResult[] = [];
  const byId = new Map(input.rules.map((rule) => [rule.id, rule]));
  const runs = (rule: Rule) =>
    rule.enabled &&
    !rule.problem &&
    (!input.only || input.only.includes(rule.id));
  const firedOnce = new Set<string>();
  let evaluated = 0;

  const doneStatus = dryRun ? 'would_run' : 'done';

  /** Runs a matched rule's actions; returns whether processing should stop. */
  const act = (
    rule: Rule,
    run: SubjectRun,
    outcome: RuleOutcome,
    levels: Set<string>,
    depth: number,
  ): boolean => {
    const { subject } = run;
    const key = subjectKey(subject);
    const issueKey = subject.kind === 'day' ? undefined : subject.issue.key;
    const eventId = subject.kind === 'event' ? subject.event.id : undefined;
    const values = placeholders(subject);
    let stop = rule.options.stopOnMatch;
    const once = `${rule.id}:${issueKey ?? key}`;
    // Once per issue limits side effects; every event still gets its level.
    const repeat = rule.options.oncePerIssuePerEvent && firedOnce.has(once);
    firedOnce.add(once);

    for (const [index, action] of rule.then.entries()) {
      const out = (status: ActionOutcome['status'], reason?: string) =>
        outcome.actions.push({
          do: action.do,
          label: `${ACTION_LABELS[action.do]} · ${actionSummary(action)}`,
          status,
          ...(reason ? { reason } : {}),
        });
      // Side effects of a state rule fire once, when it starts to hold.
      // `run_rule` passes the skip on to the rule it runs, so levels still apply.
      const sideEffect = !['needs_me', 'hide', 'stop', 'run_rule'].includes(
        action.do,
      );
      if (sideEffect && (run.held || repeat)) {
        out(
          'skipped',
          run.held
            ? 'Already held before this run'
            : 'Already ran for this issue in this run',
        );
        continue;
      }
      switch (action.do) {
        case 'needs_me':
          levels.add(rule.id);
          out(doneStatus);
          break;
        case 'hide':
          out(doneStatus);
          break;
        case 'stop':
          stop = true;
          out(doneStatus);
          break;
        case 'notify':
          apply({
            kind: 'notify',
            title:
              fillPlaceholders(action.title, values) || `${key} · ${rule.name}`,
            ...(action.body
              ? { body: fillPlaceholders(action.body, values) }
              : {}),
            issueKey,
            eventId,
            ruleId: rule.id,
          });
          out(doneStatus);
          break;
        case 'snooze':
          apply({
            kind: 'snooze',
            itemId: itemId(subject, rule),
            until: now + action.hours * 3_600_000,
          });
          out(doneStatus);
          break;
        case 'mark_read':
          apply({
            kind: 'markRead',
            itemId: itemId(subject, rule),
            through: subject.kind === 'event' ? subject.event.at : now,
          });
          out(doneStatus);
          break;
        case 'run_rule': {
          const target = byId.get(action.rule);
          if (!target || target.id === rule.id || depth >= MAX_DEPTH) {
            out('skipped', target ? 'Would loop' : 'The rule no longer exists');
            break;
          }
          const nested = runRule(
            target,
            { ...run, held: run.held || repeat },
            levels,
            depth + 1,
          );
          out(
            doneStatus,
            nested.matched
              ? `Ran “${target.name}”`
              : `“${target.name}” didn’t match`,
          );
          if (nested.stop) stop = true;
          break;
        }
        case 'agent':
          out('skipped', 'No model is configured');
          break;
        default:
          if (JIRA_ACTIONS.includes(action.do)) {
            if (!issueKey) {
              out('skipped', 'Not about an issue');
              break;
            }
            const ask: RuleAsk = {
              // One per action: the store ignores a second ask with the same id.
              id: `ask:${rule.id}:${eventId ?? `${key}:${now}`}${index > 0 ? `:${index}` : ''}`,
              ruleId: rule.id,
              issueKey,
              action: action as Action,
              createdAt: now,
              resolvedAt: null,
            };
            apply({ kind: 'ask', ask });
            out(
              'asks_first',
              'Waits for you in Needs me; Jira changes aren’t made by the app yet',
            );
          }
      }
    }
    if (keep && !run.held) {
      effects.push({ kind: 'hit', ruleId: rule.id, subject: key, eventId });
    }
    return stop;
  };

  const runRule = (
    rule: Rule,
    run: SubjectRun,
    levels: Set<string>,
    depth: number,
  ): { matched: boolean; stop: boolean; outcome: RuleOutcome } => {
    const { matched, trace } = evaluate(rule, run.subject, ctx);
    const outcome: RuleOutcome = {
      ruleId: rule.id,
      ruleName: rule.name,
      matched,
      conditions: trace,
      actions: [],
    };
    const stop = matched ? act(rule, run, outcome, levels, depth) : false;
    return { matched, stop, outcome };
  };

  /** Every applicable rule over one subject, in list order, until one stops. */
  const process = (
    rules: Rule[],
    subject: Subject,
    held: (rule: Rule) => boolean,
    onMatch?: (rule: Rule) => void,
  ) => {
    evaluated++;
    const levels = new Set<string>();
    const matched: RuleOutcome[] = [];
    for (const rule of rules) {
      const run = { subject, held: held(rule) };
      const result = runRule(rule, run, levels, 0);
      if (result.matched) {
        matched.push(result.outcome);
        onMatch?.(rule);
      }
      if (result.stop) break;
    }
    return { levels, matched };
  };

  // Events: rules that look at changes.
  const eventRules = input.rules.filter(
    (rule) =>
      runs(rule) &&
      isEventRule(rule) &&
      (trigger === 'change' ? firesOn(rule, 'change') : trigger === 'demand'),
  );
  if (eventRules.length > 0 || trigger === 'change') {
    for (const { event, issue } of input.events) {
      const subject: Subject = { kind: 'event', issue, event };
      const { levels, matched } = process(eventRules, subject, () => false);
      const level: Level = levels.size > 0 ? 'needs_me' : 'hidden';
      effects.push({
        kind: 'level',
        eventId: event.id,
        level,
        // Rules that set Needs me, else the ones that matched (who hid it).
        ruleIds: levels.size > 0 ? [...levels] : matched.map((m) => m.ruleId),
      });
      subjects.push({
        subject: issue.key,
        eventId: event.id,
        title: issue.summary,
        level,
        rules: matched,
      });
    }
  }

  // State and day rules.
  if (trigger !== 'change') {
    const stateRules = input.rules.filter(
      (rule) =>
        runs(rule) &&
        !isEventRule(rule) &&
        (trigger === 'demand' || firesOn(rule, trigger)),
    );
    const holds = new Map(stateRules.map((rule) => [rule.id, [] as string[]]));
    const kinds: { rules: Rule[]; subjects: Subject[] }[] = [
      {
        rules: stateRules.filter((rule) => rule.subject === 'issue'),
        subjects: input.issues.map((issue) => ({ kind: 'issue', issue })),
      },
      {
        rules: stateRules.filter((rule) => rule.subject === 'day'),
        subjects: input.days.map((day) => ({ kind: 'day', day })),
      },
    ];
    for (const { rules, subjects: list } of kinds) {
      if (rules.length === 0) continue;
      for (const subject of list) {
        const key = subjectKey(subject);
        const { matched } = process(
          rules,
          subject,
          (rule) => input.holding.get(rule.id)?.has(key) ?? false,
          (rule) => holds.get(rule.id)?.push(key),
        );
        if (matched.length > 0 || trigger === 'demand') {
          subjects.push({
            subject: key,
            title: subject.kind === 'day' ? key : subject.issue.summary,
            rules: matched,
          });
        }
      }
    }
    for (const [ruleId, list] of holds) {
      apply({ kind: 'holds', ruleId, subjects: list });
    }
  }

  const outcomes = subjects.flatMap((s) => s.rules);
  const actions = outcomes.flatMap((o) => o.actions);
  return {
    result: {
      at: now,
      trigger,
      source: input.source,
      dryRun,
      subjects,
      summary: {
        subjects: evaluated,
        matched: outcomes.length,
        actions: actions.filter((a) => a.status !== 'skipped').length,
        skipped: actions.filter((a) => a.status === 'skipped').length,
      },
    },
    effects,
  };
}

/** Levels for events under the current rules, without side effects (re-sort, backfill). */
export function classifyEvents(
  input: Pick<EngineInput, 'rules' | 'events' | 'me' | 'now'>,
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
