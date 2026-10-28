// The rules engine: runs rules over subjects and returns a JSON result plus
// the effects to apply. Pure: storage, notifications and the inbox are the
// caller's (features/rules.ts), so dry runs and applied runs share one path.

import type { TurnOrigin } from '../../shared/assistant';
import type { WorkScope } from '../../shared/conversations';
import { plural } from '../../shared/format';
import { JIRA_ACTIONS, type Action, type Rule } from '../../shared/rules/model';
import type {
  ActionOutcome,
  ConditionTrace,
  Level,
  RuleOutcome,
  RunResult,
  RunSource,
  RunTrigger,
  SubjectResult,
} from '../../shared/rules/run';
import {
  ACTION_LABELS,
  actionSummary,
  dayPlaceholders,
  fillPlaceholders,
  scopeText,
  type PlaceholderName,
} from '../../shared/rules/text';
import type { StoredEvent } from '../db/inbox';
import type { RuleAsk } from '../db/rules';
import { evaluate, type EvalContext, type Subject } from './evaluate';
import type { DayFacts, IssueFacts, TextFacts, WorkContext } from './facts';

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
  /**
   * Event subjects (new events on `change`; stored ones on a check), with
   * what the analyzer read in a comment's or mention's text.
   */
  events: { event: StoredEvent; issue: IssueFacts; text?: TextFacts }[];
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

/** A recipe a rule asks the Assistant to run (docs/rules.md › Ask the Assistant). */
export interface AssistantRequest {
  ruleId: string;
  recipeId: string;
  recipeName: string;
  /** Each matched issue's own run. */
  issueKey?: string;
  /** A general run, once per rule and run. */
  scope?: WorkScope;
  origin: TurnOrigin;
}

export type Effect =
  | { kind: 'level'; eventId: string; level: Level; ruleIds: string[] }
  /** The complete set of subjects a state or day rule holds for now. */
  | { kind: 'holds'; ruleId: string; subjects: string[] }
  /**
   * A summary rule's slot: its Inbox item lists `keys` (none: no item),
   * replacing the previous slot's. `slot` is the run time.
   */
  | { kind: 'summary'; ruleId: string; slot: string; keys: string[] }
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
  | { kind: 'assistant'; request: AssistantRequest }
  | { kind: 'hit'; ruleId: string; subject: string; eventId?: string };

const subjectKey = (subject: Subject) =>
  subject.kind === 'day' ? subject.day.day : subject.issue.key;

/** The inbox item a subject's side effects act on. */
const itemId = (subject: Subject, rule: Rule) =>
  subject.kind === 'event'
    ? `issue:${subject.issue.key}`
    : `rule:${rule.id}:${subjectKey(subject)}`;

/** What a rule's text placeholders read for this subject (model.ts › PLACEHOLDERS). */
function placeholders(
  subject: Subject,
  rule: Rule,
  work: WorkContext,
): Partial<Record<PlaceholderName, string>> {
  if (subject.kind === 'day') {
    return dayPlaceholders(
      rule,
      subject.day.day,
      subject.day.loggedSeconds,
      work.hoursPerDay,
    );
  }
  const { issue } = subject;
  if (subject.kind === 'issue') {
    return { key: issue.key, title: issue.summary, status: issue.status.name };
  }
  const { event } = subject;
  return {
    key: issue.key,
    title: issue.summary,
    actor: event.actor?.name ?? '',
    'status.from': event.from ?? '',
    'status.to': event.to ?? issue.status.name,
    lastComment:
      event.type === 'comment' || event.type === 'mention'
        ? (event.body ?? '')
        : '',
  };
}

/** A notification's title when the action leaves it empty. */
const defaultTitle = (subject: Subject, rule: Rule) =>
  `${subjectKey(subject)} · ${rule.name}`;

/** What an event's matching rules decided: Inbox, and clearing. */
interface Levels {
  needs: Set<string>;
  clears: Set<string>;
}

interface SubjectRun {
  subject: Subject;
  /** For state and day rules: the subject was already held before this run. */
  held: boolean;
}

/** Each kind of rule a run of this trigger looks at. */
const RUNS: Record<RunTrigger, Rule['when']['kind'][]> = {
  change: ['change'],
  sync: ['state', 'day'],
  schedule: ['summary'],
  check: ['change', 'state', 'day', 'summary'],
};

export function runRules(input: EngineInput): {
  result: RunResult;
  effects: Effect[];
} {
  const { trigger, dryRun, now } = input;
  const kinds = new Set(RUNS[trigger]);
  const ctx: EvalContext = { me: input.me, now, work: input.work };
  const effects: Effect[] = [];
  const keep = !dryRun || !!input.keepEffects;
  /** Effects that change something; a dry run only reports them. */
  const apply = (effect: Effect) => {
    if (keep) effects.push(effect);
  };
  const subjects: SubjectResult[] = [];
  const runs = (rule: Rule) =>
    rule.enabled &&
    !rule.problem &&
    kinds.has(rule.when.kind) &&
    (!input.only || input.only.includes(rule.id));
  let evaluated = 0;

  const doneStatus = dryRun ? 'would_run' : 'done';
  /** General Assistant runs: one per rule, gathering the matched issues. */
  const generalRuns = new Map<string, AssistantRequest>();

  /** Runs a matched rule's actions; returns whether processing should stop. */
  const act = (
    rule: Rule,
    run: SubjectRun,
    outcome: RuleOutcome,
    levels: Levels,
  ): boolean => {
    const { subject } = run;
    const key = subjectKey(subject);
    const issueKey = subject.kind === 'day' ? undefined : subject.issue.key;
    const eventId = subject.kind === 'event' ? subject.event.id : undefined;
    const values = placeholders(subject, rule, input.work);
    const stop = subject.kind === 'event' && rule.options.stopOnMatch;

    for (const [index, action] of rule.then.entries()) {
      const out = (status: ActionOutcome['status'], reason?: string) =>
        outcome.actions.push({
          do: action.do,
          label: `${ACTION_LABELS[action.do]} · ${actionSummary(action)}`,
          status,
          ...(reason ? { reason } : {}),
        });
      // Side effects of a state or day rule fire once, when it starts to
      // hold.
      const sideEffect = !['needs_me', 'hide', 'clear'].includes(action.do);
      if (sideEffect && run.held) {
        out('skipped', 'Already held before this run');
        continue;
      }
      switch (action.do) {
        case 'needs_me':
          levels.needs.add(rule.id);
          out(doneStatus);
          break;
        case 'hide':
          out(doneStatus);
          break;
        case 'clear':
          // Only an event clears an item; a state can't.
          if (run.subject.kind !== 'event') {
            out('skipped', 'Only on changes');
            break;
          }
          levels.clears.add(rule.id);
          out(doneStatus);
          break;
        case 'notify':
          apply({
            kind: 'notify',
            title:
              fillPlaceholders(action.title, values).trim() ||
              defaultTitle(subject, rule),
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
        case 'assistant': {
          if (!action.recipeId) {
            out('skipped', 'Pick a recipe');
            break;
          }
          if (input.noDrafts) {
            out('skipped', input.noDrafts);
            break;
          }
          // A day rule is a scheduled run (the Assistant page's
          // "Scheduled"); a change or a state is the rule's.
          const origin: TurnOrigin =
            subject.kind === 'day'
              ? { kind: 'schedule', ruleId: rule.id }
              : { kind: 'rule', ruleId: rule.id };
          const scope: WorkScope | undefined =
            action.scope ??
            (subject.kind === 'day' ? { kind: 'myWork' } : undefined);
          const name = `“${action.recipeName}”`;
          if (!scope) {
            apply({
              kind: 'assistant',
              request: {
                ruleId: rule.id,
                recipeId: action.recipeId,
                recipeName: action.recipeName,
                issueKey,
                origin,
              },
            });
            out(
              doneStatus,
              dryRun
                ? `Would ask for ${name} on ${key}`
                : `Asked for ${name}; it waits for you in Inbox when ready`,
            );
            break;
          }
          // `issues` with no keys of its own: the issues this run matched.
          const gather =
            scope.kind === 'issues' && scope.keys.length === 0 && issueKey;
          const runKey = `${rule.id}\u0000${action.recipeId}`;
          const queued = generalRuns.get(runKey);
          if (queued) {
            if (gather && queued.scope?.kind === 'issues') {
              if (!queued.scope.keys.includes(issueKey)) {
                queued.scope.keys.push(issueKey);
              }
            }
            out(doneStatus, `In the same ${name} run`);
            break;
          }
          const request: AssistantRequest = {
            ruleId: rule.id,
            recipeId: action.recipeId,
            recipeName: action.recipeName,
            scope: gather ? { kind: 'issues', keys: [issueKey] } : scope,
            origin,
          };
          generalRuns.set(runKey, request);
          apply({ kind: 'assistant', request });
          out(
            doneStatus,
            dryRun
              ? `Would ask for ${name} for ${scopeText(request.scope!)}`
              : `Asked for ${name}; it waits for you in Inbox when ready`,
          );
          break;
        }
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
              'Waits for you in Inbox; Jira changes aren’t made by the app yet',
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
    levels: Levels,
  ): { matched: boolean; stop: boolean; outcome: RuleOutcome } => {
    const { matched, trace } = evaluate(rule, run.subject, ctx);
    const outcome: RuleOutcome = {
      ruleId: rule.id,
      ruleName: rule.name,
      matched,
      conditions: trace,
      actions: [],
    };
    const stop = matched ? act(rule, run, outcome, levels) : false;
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
    const levels: Levels = { needs: new Set(), clears: new Set() };
    const matched: RuleOutcome[] = [];
    for (const rule of rules) {
      const run = { subject, held: held(rule) };
      const result = runRule(rule, run, levels);
      if (result.matched) {
        matched.push(result.outcome);
        onMatch?.(rule);
      }
      if (result.stop) break;
    }
    return { levels, matched };
  };

  // Events: change rules.
  const eventRules = input.rules.filter(
    (rule) => runs(rule) && rule.when.kind === 'change',
  );
  if (eventRules.length > 0 || trigger === 'change') {
    for (const { event, issue, text } of input.events) {
      const subject: Subject = { kind: 'event', issue, event, text };
      const { levels, matched } = process(eventRules, subject, () => false);
      // Inbox wins over clearing, clearing over hiding.
      const level: Level =
        levels.needs.size > 0
          ? 'needs_me'
          : levels.clears.size > 0
            ? 'clears'
            : 'hidden';
      effects.push({
        kind: 'level',
        eventId: event.id,
        level,
        // Rules that set the level, else the ones that matched (who hid it).
        ruleIds:
          level === 'needs_me'
            ? [...levels.needs]
            : level === 'clears'
              ? [...levels.clears]
              : matched.map((m) => m.ruleId),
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

  // State and day rules: each issue or workday as it is now.
  if (kinds.has('state') || kinds.has('day')) {
    const stateRules = input.rules.filter(
      (rule) =>
        runs(rule) && (rule.when.kind === 'state' || rule.when.kind === 'day'),
    );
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
    for (const { rules, subjects: list } of groups) {
      if (rules.length === 0) continue;
      for (const subject of list) {
        const key = subjectKey(subject);
        const { matched } = process(
          rules,
          subject,
          (rule) => input.holding.get(rule.id)?.has(key) ?? false,
          (rule) => holds.get(rule.id)?.push(key),
        );
        if (matched.length > 0) {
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

  // Summary rules: once per rule, over the issues matching now. Nothing
  // when none do, and every slot that has matches, not only the first. One
  // with no If rows is a plain timer: its actions run at every slot, on no
  // issues (a recipe on My work, a reminder).
  for (const rule of input.rules) {
    if (!runs(rule) || rule.when.kind !== 'summary') continue;
    evaluated++;
    const timer = rule.if.conditions.length === 0;
    const traces: ConditionTrace[] = [];
    const matched: IssueFacts[] = [];
    for (const issue of timer ? [] : input.issues) {
      const { matched: hit, trace } = evaluate(
        rule,
        { kind: 'issue', issue },
        ctx,
      );
      if (!hit) continue;
      matched.push(issue);
      traces.push({
        label: issue.key,
        ok: true,
        seen: issue.summary,
        rows: trace,
      });
    }
    const keys = matched.map((issue) => issue.key);
    const slot = String(now);
    // The previous slot's item goes either way: the next slot replaces it.
    apply({
      kind: 'summary',
      ruleId: rule.id,
      slot,
      keys: rule.then.some((a) => a.do === 'needs_me') ? keys : [],
    });
    if (keys.length === 0 && !timer) continue;
    const outcome: RuleOutcome = {
      ruleId: rule.id,
      ruleName: rule.name,
      matched: true,
      conditions: traces,
      actions: [],
    };
    const values = { count: String(keys.length), keys: keys.join(', ') };
    const count = plural(keys.length, 'issue');
    for (const action of rule.then) {
      const out = (status: ActionOutcome['status'], reason?: string) =>
        outcome.actions.push({
          do: action.do,
          label: `${ACTION_LABELS[action.do]} · ${actionSummary(action)}`,
          status,
          ...(reason ? { reason } : {}),
        });
      switch (action.do) {
        case 'needs_me':
          if (timer) out('skipped', 'No issues matched');
          else out(doneStatus);
          break;
        case 'notify':
          apply({
            kind: 'notify',
            title:
              fillPlaceholders(action.title, values).trim() ||
              (timer ? rule.name : `${rule.name} · ${count}`),
            body: action.body
              ? fillPlaceholders(action.body, values)
              : values.keys,
            ruleId: rule.id,
          });
          out(doneStatus);
          break;
        case 'assistant': {
          if (!action.recipeId) {
            out('skipped', 'Pick a recipe');
            break;
          }
          if (input.noDrafts) {
            out('skipped', input.noDrafts);
            break;
          }
          // One general run: its own scope, else the issues matched now.
          const scope: WorkScope =
            action.scope &&
            !(action.scope.kind === 'issues' && action.scope.keys.length === 0)
              ? action.scope
              : { kind: 'issues', keys };
          if (scope.kind === 'issues' && scope.keys.length === 0) {
            out('skipped', 'No issues matched');
            break;
          }
          apply({
            kind: 'assistant',
            request: {
              ruleId: rule.id,
              recipeId: action.recipeId,
              recipeName: action.recipeName,
              scope,
              origin: { kind: 'schedule', ruleId: rule.id },
            },
          });
          out(
            doneStatus,
            dryRun
              ? `Would ask for “${action.recipeName}” for ${scopeText(scope)}`
              : `Asked for “${action.recipeName}”; it waits for you in Inbox when ready`,
          );
          break;
        }
        default:
          out('skipped', 'Not on a summary');
      }
    }
    if (keep) {
      effects.push({ kind: 'hit', ruleId: rule.id, subject: keys.join(', ') });
    }
    subjects.push({
      subject: timer ? rule.name : keys.join(', '),
      title: timer ? rule.name : `${rule.name} · ${count}`,
      rules: [outcome],
    });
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
