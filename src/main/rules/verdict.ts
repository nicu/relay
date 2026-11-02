// A subject's verdict: what every rule in the list does with it, as a dry run
// with a draft in its place, and how a preview row names it. Pure.

import { checkText, eventActor, eventText } from '../../shared/inbox-text';
import type { Verdict } from '../../shared/rules/check';
import {
  CATEGORY_LABELS,
  DEFAULT_OPTIONS,
  FIELDS,
  isDayRule,
  isEventRule,
  isGroup,
  ruleBlocks,
  type Condition,
  type ConditionRow,
  type Rule,
} from '../../shared/rules/model';
import type { RuleOutcome } from '../../shared/rules/run';
import type { NotifyFor } from '../../shared/settings';
import type { StoredEvent } from '../db/inbox';
import { runRules } from './engine';
import { evaluate, rowLabel, type Subject } from './evaluate';
import type { DayFacts, IssueFacts, WorkContext } from './facts';

/** What every verdict needs: the list as it would run, and who's asking. */
export interface VerdictContext {
  /** Every rule in list order, the draft in its place. */
  rules: Rule[];
  /** The rule being edited or previewed, when there is one. */
  draftId?: string;
  me: string;
  now: number;
  work: WorkContext;
  notifyFor: NotifyFor;
}

/** A rule that runs over this kind of subject, as the engine would. */
function runsOn(rule: Rule, subject: Subject) {
  if (!rule.enabled || rule.problem) return false;
  if (subject.kind === 'event') return isEventRule(rule);
  if (subject.kind === 'day') return isDayRule(rule);
  return rule.when.kind === 'state' || rule.when.kind === 'summary';
}

/** Stops the rules below it: Stop other rules, on change rules. */
const stops = (rule: Rule) => isEventRule(rule) && rule.options.stopOnMatch;

/** One condition, labelled as the editor's row reads. */
export function conditionLabel(condition: Condition) {
  if (!isGroup(condition)) return rowLabel(condition);
  const joiner = condition.match === 'all' ? ' and ' : ' or ';
  return `${condition.match === 'all' ? 'All' : 'Any'} of (${condition.conditions.map(rowLabel).join(joiner)})`;
}

/** A one-condition rule over a state or a day: tests a condition alone. */
function probe(kind: 'state' | 'day', condition: Condition): Rule {
  return {
    id: '',
    name: '',
    enabled: true,
    when: { kind },
    event: { match: 'all', conditions: [] },
    if: { match: 'all', conditions: [condition] },
    then: [],
    options: DEFAULT_OPTIONS,
  };
}

export type Ctx = Pick<VerdictContext, 'me' | 'now' | 'work'>;

export function holds(condition: Condition, subject: Subject, ctx: Ctx) {
  const kind = subject.kind === 'day' ? 'day' : 'state';
  return evaluate(probe(kind, condition), subject, ctx);
}

/** The draft's first condition that fails, in block order. */
function firstFailing(draft: Rule, subject: Subject, ctx: VerdictContext) {
  for (const block of ruleBlocks(draft)) {
    for (const condition of draft[block].conditions) {
      if (!holds(condition, subject, ctx).matched) {
        return conditionLabel(condition);
      }
    }
  }
  return undefined;
}

/** A state as the conditions read it: "Status category: In progress · Assignee: me". */
function stateText(issue: IssueFacts, rows: ConditionRow[], ctx: Ctx) {
  const subject: Subject = { kind: 'issue', issue };
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (seen.has(row.field)) continue;
    const text =
      row.field === 'statusCategory'
        ? CATEGORY_LABELS[issue.status.category]
        : (holds(row, subject, ctx).trace[0]?.seen ?? '—');
    seen.set(row.field, `${FIELDS[row.field].label}: ${text}`);
  }
  return seen.size > 0 ? [...seen.values()].join(' · ') : issue.status.name;
}

function dayText(day: DayFacts) {
  const logged = checkText({
    rule: 'underLogged',
    day: day.day,
    seconds: day.loggedSeconds,
  });
  return day.workingDay ? logged : `${logged} · not a working day`;
}

/** How Inbox words a change: "Misi Reman changed status: A → B". */
export const changeText = (event: StoredEvent, issue: IssueFacts) =>
  `${eventActor(event)} ${eventText(event, issue.issueType)}`;

const rowsOf = (rule: Rule) =>
  rule.if.conditions.flatMap((c) => (isGroup(c) ? c.conditions : [c]));

/**
 * Every rule's verdict on one subject, as a dry run with the draft in its
 * place: the level, the rule that set it, Notify, what other rules did.
 */
export function verdictOf(subject: Subject, ctx: VerdictContext): Verdict {
  const { draftId, me, now } = ctx;
  // On one issue, a summary rule does what a state rule does: it matches
  // the issue or not, and its actions say what that issue adds.
  const rules = ctx.rules.map((r): Rule =>
    r.when.kind === 'summary' ? { ...r, when: { kind: 'state' } } : r,
  );
  const byId = new Map(rules.map((r) => [r.id, r]));
  const { result, effects } = runRules({
    trigger: subject.kind === 'event' ? 'change' : 'sync',
    source: 'editor',
    dryRun: true,
    keepEffects: true,
    now,
    me,
    work: ctx.work,
    rules,
    events:
      subject.kind === 'event'
        ? [{ event: subject.event, issue: subject.issue }]
        : [],
    issues: subject.kind === 'issue' ? [subject.issue] : [],
    days: subject.kind === 'day' ? [subject.day] : [],
    holding: new Map(),
  });
  const ran = result.subjects[0]?.rules ?? [];
  const last = ran.at(-1);
  const stopper =
    last && byId.get(last.ruleId) && stops(byId.get(last.ruleId)!)
      ? last
      : undefined;

  // Every rule that runs, in list order, until one stops the rest.
  const outcomes: RuleOutcome[] = [];
  for (const rule of rules) {
    if (!runsOn(rule, subject)) continue;
    const matched = ran.find((o) => o.ruleId === rule.id);
    if (matched) outcomes.push(matched);
    else {
      outcomes.push({
        ruleId: rule.id,
        ruleName: rule.name,
        matched: false,
        conditions: evaluate(rule, subject, ctx).trace,
        actions: [],
      });
    }
    if (stopper && rule.id === stopper.ruleId) break;
  }

  const levelEffect = effects.find((e) => e.kind === 'level');
  const level = levelEffect?.kind === 'level' ? levelEffect.level : undefined;
  const sendsToInbox = (o: RuleOutcome) =>
    o.actions.some((a) => a.do === 'needs_me' && a.status !== 'skipped');
  const inboxRules =
    levelEffect?.kind === 'level'
      ? levelEffect.level === 'needs_me'
        ? levelEffect.ruleIds
        : []
      : ran.filter(sendsToInbox).map((o) => o.ruleId);
  const levelRuleId =
    levelEffect?.kind === 'level'
      ? levelEffect.level === 'hidden'
        ? ran.find((o) => o.actions.some((a) => a.do === 'hide'))?.ruleId
        : levelEffect.ruleIds[0]
      : undefined;
  const levelRule = levelRuleId ? byId.get(levelRuleId) : undefined;

  const draft = draftId ? byId.get(draftId) : undefined;
  const matched = draft
    ? evaluate(draft, subject, ctx).matched
    : ran.length > 0;
  const name = (id: string) => `“${byId.get(id)?.name ?? id}”`;
  const notes: string[] = [];
  for (const id of inboxRules) {
    if (id === draftId) continue;
    notes.push(
      `${draft && matched ? 'Also reaches' : 'Reaches'} Inbox via ${name(id)}`,
    );
  }
  if (stopper && stopper.ruleId !== draftId) {
    const draftIndex = rules.findIndex((r) => r.id === draftId);
    const stopIndex = rules.findIndex((r) => r.id === stopper.ruleId);
    if (!draft) notes.push(`${name(stopper.ruleId)} stops the rules below`);
    else if (draftIndex > stopIndex) {
      notes.push(
        sendsToInbox(stopper)
          ? `${name(stopper.ruleId)} stops it first`
          : `Hidden first: ${name(stopper.ruleId)} stops it`,
      );
    }
  }

  const notifies =
    ctx.notifyFor !== 'off' &&
    (effects.some((e) => e.kind === 'notify') ||
      (ctx.notifyFor === 'inbox' &&
        subject.kind === 'event' &&
        level === 'needs_me'));

  const base = {
    matched,
    ...(draft && !matched
      ? { decidedBy: firstFailing(draft, subject, ctx) }
      : {}),
    ...(level ? { level } : {}),
    ...(levelRule
      ? { levelRule: { id: levelRule.id, name: levelRule.name } }
      : {}),
    notifies,
    notes,
    outcomes,
  };
  return { ...subjectText(subject, draft, ctx), ...base };
}

/**
 * A subject as a preview row names it: a change as Inbox words it, a state
 * by the fields the rule reads, a workday by its logged time.
 */
export function subjectText(
  subject: Subject,
  rule: Rule | undefined,
  ctx: Ctx,
): Pick<Verdict, 'text' | 'issueKey' | 'issueTitle' | 'day'> {
  switch (subject.kind) {
    case 'event':
      return {
        text: changeText(subject.event, subject.issue),
        issueKey: subject.issue.key,
        issueTitle: subject.issue.summary,
      };
    case 'issue':
      return {
        text: stateText(subject.issue, rule ? rowsOf(rule) : [], ctx),
        issueKey: subject.issue.key,
        issueTitle: subject.issue.summary,
      };
    case 'day':
      return { text: dayText(subject.day), day: subject.day.day };
  }
}
