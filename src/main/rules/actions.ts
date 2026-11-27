// What each action of a rule does, in one table: the single place to add an
// action kind. An entry reports its outcome with `say` and asks for changes
// with `emit`; nothing here touches storage. Pure.

import type { TurnOrigin } from '../../shared/assistant';
import type { WorkScope } from '../../shared/conversations';
import type { Action, ActionKind, Rule } from '../../shared/rules/model';
import type { ActionOutcome, RuleOutcome } from '../../shared/rules/run';
import {
  ACTION_LABELS,
  actionSummary,
  dayPlaceholders,
  fillPlaceholders,
  scopeText,
  type PlaceholderName,
} from '../../shared/rules/text';
import type { RuleAsk } from '../db/rules';
import type { AssistantRequest, Effect } from './effects';
import type { Subject } from './evaluate';
import type { WorkContext } from './facts';
import { isoDate, isWorkingDay, parseIsoDate } from '../../shared/calendar';
import { formatDay } from '../../shared/format';
import { releaseChange } from '../../shared/inbox-text';
import { releasePlaceholders } from '../../shared/release-schedule';
import { standupCounts } from '../../shared/standup';

/** What an event's matching rules decided: Inbox, and clearing. */
export interface Levels {
  needs: Set<string>;
  clears: Set<string>;
}

/** What every action in a run shares. */
export interface ActionRun {
  dryRun: boolean;
  now: number;
  /** Why Ask the Assistant doesn't draft in this run. */
  noDrafts?: string;
  /** What a finished action reports: done, or would run on a dry run. */
  done: ActionOutcome['status'];
  /** Asks for a change; a dry run only reports it. */
  emit: (effect: Effect) => void;
  /** General Assistant runs: one per rule, gathering the matched issues. */
  generalRuns: Map<string, AssistantRequest>;
}

type Say = (status: ActionOutcome['status'], reason?: string) => void;

/** One action of a rule on one subject. */
export interface SubjectAction {
  run: ActionRun;
  rule: Rule;
  subject: Subject;
  /** The action's place in the rule. */
  index: number;
  /** The subject: an issue key or a day. */
  key: string;
  issueKey?: string;
  eventId?: string;
  values: Partial<Record<PlaceholderName, string>>;
  levels: Levels;
  say: Say;
}

/** One action of a summary rule on its slot. */
export interface SummaryAction {
  run: ActionRun;
  rule: Rule;
  /** The issues matched; none on a timer. */
  keys: string[];
  /** No If rows: the actions run at every slot, on no issues. */
  timer: boolean;
  /** The user's working days, and their standup notes. */
  work: WorkContext;
  /** "2 issues". */
  count: string;
  values: Partial<Record<PlaceholderName, string>>;
  say: Say;
}

interface ActionSpec<A extends Action> {
  /** Decides the level. Anything else is a side effect: once, when it starts. */
  level?: boolean;
  onSubject: (action: A, at: SubjectAction) => void;
  /** Absent: skipped on a summary. */
  onSummary?: (action: A, at: SummaryAction) => void;
}

export const subjectKey = (subject: Subject) =>
  subject.kind === 'day' ? subject.day.day : subject.issue.key;

/** The inbox item a subject's side effects act on. */
const itemId = (subject: Subject, rule: Rule) =>
  subject.kind === 'event'
    ? `issue:${subject.issue.key}`
    : `rule:${rule.id}:${subjectKey(subject)}`;

/** What a rule's text placeholders read for this subject (model.ts › PLACEHOLDERS). */
export function placeholders(
  subject: Subject,
  rule: Rule,
  work: WorkContext,
  now: number,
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
  // An event's own release (a fix version it added), else the issue's soonest.
  const versions =
    subject.kind === 'event' && releaseChange(subject.event)
      ? [releaseChange(subject.event)!.name]
      : issue.fixVersions;
  const release = releasePlaceholders(
    versions,
    work.releases ?? [],
    now,
    work.calendar,
  );
  if (subject.kind === 'issue') {
    return {
      key: issue.key,
      title: issue.summary,
      status: issue.status.name,
      ...release,
    };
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
    ...release,
  };
}

const ASKED = (name: string) =>
  `Asked for ${name}; it waits for you in Inbox when ready`;

/** Why Ask the Assistant can't run; says so. */
function draftBlocked(
  action: Extract<Action, { do: 'assistant' }>,
  run: ActionRun,
  say: Say,
) {
  if (!action.skillId) say('skipped', 'Pick a skill');
  else if (run.noDrafts) say('skipped', run.noDrafts);
  else return false;
  return true;
}

/** A general skill: one run per rule, gathering the issues it matches. */
function generalRun(
  action: Extract<Action, { do: 'assistant' }>,
  scope: WorkScope,
  origin: TurnOrigin,
  at: SubjectAction,
) {
  const { run, rule, issueKey, say } = at;
  const name = `“${action.skillName}”`;
  // `issues` with no keys of its own: the issues this run matched.
  const gather = scope.kind === 'issues' && scope.keys.length === 0 && issueKey;
  const runKey = `${rule.id}\u0000${action.skillId}`;
  const queued = run.generalRuns.get(runKey);
  if (queued) {
    if (gather && queued.scope?.kind === 'issues') {
      if (!queued.scope.keys.includes(issueKey)) {
        queued.scope.keys.push(issueKey);
      }
    }
    say(run.done, `In the same ${name} run`);
    return;
  }
  const request: AssistantRequest = {
    ruleId: rule.id,
    skillId: action.skillId,
    skillName: action.skillName,
    scope: gather ? { kind: 'issues', keys: [issueKey] } : scope,
    origin,
  };
  run.generalRuns.set(runKey, request);
  run.emit({ kind: 'assistant', request });
  say(
    run.done,
    run.dryRun
      ? `Would ask for ${name} for ${scopeText(request.scope!)}`
      : ASKED(name),
  );
}

const ASSISTANT: ActionSpec<Extract<Action, { do: 'assistant' }>> = {
  onSubject(action, at) {
    const { run, rule, subject, key, issueKey, say } = at;
    if (draftBlocked(action, run, say)) return;
    // A day rule is a scheduled run (the Assistant page's "Scheduled"); a
    // change or a state is the rule's.
    const origin: TurnOrigin =
      subject.kind === 'day'
        ? { kind: 'schedule', ruleId: rule.id }
        : { kind: 'rule', ruleId: rule.id };
    const scope: WorkScope | undefined =
      action.scope ?? (subject.kind === 'day' ? { kind: 'myWork' } : undefined);
    if (scope) {
      generalRun(action, scope, origin, at);
      return;
    }
    const name = `“${action.skillName}”`;
    run.emit({
      kind: 'assistant',
      request: {
        ruleId: rule.id,
        skillId: action.skillId,
        skillName: action.skillName,
        issueKey,
        origin,
      },
    });
    say(run.done, run.dryRun ? `Would ask for ${name} on ${key}` : ASKED(name));
  },
  onSummary(action, { run, rule, keys, say }) {
    if (draftBlocked(action, run, say)) return;
    // One general run: its own scope, else the issues matched now.
    const scope: WorkScope =
      action.scope &&
      !(action.scope.kind === 'issues' && action.scope.keys.length === 0)
        ? action.scope
        : { kind: 'issues', keys };
    if (scope.kind === 'issues' && scope.keys.length === 0) {
      say('skipped', 'No issues matched');
      return;
    }
    run.emit({
      kind: 'assistant',
      request: {
        ruleId: rule.id,
        skillId: action.skillId,
        skillName: action.skillName,
        scope,
        origin: { kind: 'schedule', ruleId: rule.id },
      },
    });
    const name = `“${action.skillName}”`;
    say(
      run.done,
      run.dryRun
        ? `Would ask for ${name} for ${scopeText(scope)}`
        : ASKED(name),
    );
  },
};

/** Changes Jira: asks first, in the review, where Approve runs it. */
const JIRA: ActionSpec<Action> = {
  onSubject(action, at) {
    const { run, rule, index, key, issueKey, eventId, say } = at;
    if (!issueKey) {
      say('skipped', 'Not about an issue');
      return;
    }
    const ask: RuleAsk = {
      // One per action: the store ignores a second ask with the same id.
      id: `ask:${rule.id}:${eventId ?? `${key}:${run.now}`}${index > 0 ? `:${index}` : ''}`,
      ruleId: rule.id,
      issueKey,
      action,
      createdAt: run.now,
      resolvedAt: null,
    };
    run.emit({ kind: 'ask', ask });
    say(
      'asks_first',
      'Waits for you in the review; approving makes the change',
    );
  },
};

type ActionTable = {
  [K in ActionKind]: ActionSpec<Extract<Action, { do: K }>>;
};

const ACTIONS: ActionTable = {
  needs_me: {
    level: true,
    onSubject(_action, { run, rule, levels, say }) {
      levels.needs.add(rule.id);
      say(run.done);
    },
    onSummary(_action, { run, timer, say }) {
      if (timer) say('skipped', 'No issues matched');
      else say(run.done);
    },
  },
  hide: {
    level: true,
    onSubject: (_action, { run, say }) => say(run.done),
  },
  clear: {
    level: true,
    onSubject(_action, { run, rule, subject, levels, say }) {
      // Only an event clears an item; a state can't.
      if (subject.kind !== 'event') {
        say('skipped', 'Only on changes');
        return;
      }
      levels.clears.add(rule.id);
      say(run.done);
    },
  },
  notify: {
    onSubject(action, { run, rule, key, issueKey, eventId, values, say }) {
      run.emit({
        kind: 'notify',
        title:
          fillPlaceholders(action.title, values).trim() ||
          `${key} · ${rule.name}`,
        ...(action.body ? { body: fillPlaceholders(action.body, values) } : {}),
        issueKey,
        eventId,
        ruleId: rule.id,
      });
      say(run.done);
    },
    onSummary(action, { run, rule, timer, count, keys, values, say }) {
      run.emit({
        kind: 'notify',
        title:
          fillPlaceholders(action.title, values).trim() ||
          (timer ? rule.name : `${rule.name} · ${count}`),
        body: action.body
          ? fillPlaceholders(action.body, values)
          : keys.join(', '),
        ruleId: rule.id,
      });
      say(run.done);
    },
  },
  snooze: {
    onSubject(action, { run, rule, subject, say }) {
      run.emit({
        kind: 'snooze',
        itemId: itemId(subject, rule),
        until: run.now + action.hours * 3_600_000,
      });
      say(run.done);
    },
  },
  mark_read: {
    onSubject(_action, { run, rule, subject, say }) {
      run.emit({
        kind: 'markRead',
        itemId: itemId(subject, rule),
        through: subject.kind === 'event' ? subject.event.at : run.now,
      });
      say(run.done);
    },
  },
  assistant: ASSISTANT,
  standup: {
    // Summary rules only (`KIND_ACTIONS`).
    onSubject: (_action, { say }) => say('skipped', 'Only on a summary'),
    onSummary(_action, { run, rule, work, say }) {
      const date = isoDate(new Date(run.now));
      if (!isWorkingDay(date, work.calendar)) {
        say('skipped', 'Not a working day');
        return;
      }
      const standup = work.standup?.(date);
      if (!standup) {
        say('skipped', 'No standup to read here');
        return;
      }
      if (standup.empty) {
        say('skipped', `Nothing to report: ${standup.empty}`);
        return;
      }
      run.emit({ kind: 'standup', ruleId: rule.id, date });
      say(
        run.done,
        `Standup for ${formatDay(parseIsoDate(date))}: ${standupCounts(standup)}`,
      );
    },
  },
  transition: JIRA,
  comment: JIRA,
  set_field: JIRA,
  add_to_release: JIRA,
  playbook: JIRA,
};

const specOf = (action: Action) => ACTIONS[action.do] as ActionSpec<Action>;

/** Reports an action's outcome, as its label reads. */
const sayTo =
  (outcome: RuleOutcome, action: Action): Say =>
  (status, reason) =>
    outcome.actions.push({
      do: action.do,
      label: `${ACTION_LABELS[action.do]} · ${actionSummary(action)}`,
      status,
      ...(reason ? { reason } : {}),
    });

/** A matched rule's actions on one subject, in order. */
export function runActions(
  rule: Rule,
  outcome: RuleOutcome,
  /** The subject was already held before this run (state and day rules). */
  held: boolean,
  at: Omit<SubjectAction, 'rule' | 'index' | 'say'>,
) {
  for (const [index, action] of rule.then.entries()) {
    const say = sayTo(outcome, action);
    const spec = specOf(action);
    // Side effects of a state or day rule fire once, when it starts to hold.
    if (!spec.level && held) say('skipped', 'Already held before this run');
    else spec.onSubject(action, { ...at, rule, index, say });
  }
}

/** A summary rule's actions on its slot, in order. */
export function runSummaryActions(
  rule: Rule,
  outcome: RuleOutcome,
  at: Omit<SummaryAction, 'rule' | 'say'>,
) {
  for (const action of rule.then) {
    const say = sayTo(outcome, action);
    const spec = specOf(action);
    if (spec.onSummary) spec.onSummary(action, { ...at, rule, say });
    else say('skipped', 'Not on a summary');
  }
}
