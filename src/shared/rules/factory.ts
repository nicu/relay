// New rules: a blank one, one from an inbox event ("Hide changes like
// this"), one for an issue ("Notify me when…"), mail's first Inbox rule,
// and each action kind's defaults. Used by the Rules page and Mail.

import type { InboxEvent } from '../data/inbox';
import {
  DEFAULT_OPTIONS,
  allowsAction,
  emptyValue,
  isGroup,
  NOTIFY_TITLES,
  ruleIssueKeys,
  whenOf,
  type Action,
  type ActionKind,
  type ConditionRow,
  type Conditions,
  type Rule,
  type StatusRef,
  type WhenKind,
} from './model';
import { coherentRule, NO_WHEN } from './normalize';
import { ACTION_LABELS } from './text';

/** A fresh rule id. */
export const newRuleId = () => `rule-${crypto.randomUUID()}`;

/** An empty rule that sends to Inbox, its "what happened" left to pick. */
export function blankRule(): Rule {
  return {
    id: newRuleId(),
    name: 'New rule',
    enabled: true,
    when: { kind: 'change' },
    // What happened starts unfinished: "every change" is picked on purpose.
    event: {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: [] }],
    },
    if: { match: 'all', conditions: [] },
    then: [{ do: 'needs_me', reason: '' }],
    options: { ...DEFAULT_OPTIONS },
  };
}

/**
 * "Hide changes like this" (docs/rules.md › Rule from an event): a Hide rule
 * pre-filled from one event. What happened says what kind of change it was
 * (and between which statuses, or in which field) and who made it; On issues
 * where keeps it to the issue's project. Stop other rules, at the top of the
 * list, keeps the rules below (Inbox wins over Hide) from showing it.
 */
export function ruleFromEvent(event: InboxEvent): Rule {
  const rows: ConditionRow[] = [];
  const change = (kind: string) =>
    rows.push({ field: 'change', op: 'is', value: [kind] });
  let what: string;
  switch (event.type) {
    case 'status':
      change('status');
      if (event.from) {
        rows.push({
          field: 'statusFrom',
          op: 'is',
          value: [{ id: event.fromId ?? '', name: event.from }],
        });
      }
      if (event.to) {
        rows.push({
          field: 'statusTo',
          op: 'is',
          value: [{ id: event.toId ?? '', name: event.to }],
        });
      }
      what = event.to ? `status changes to ${event.to}` : 'status changes';
      break;
    case 'field':
      change('field');
      if (event.field) {
        rows.push({ field: 'field', op: 'is', value: [event.field] });
      }
      what = event.field ? `${event.field} changes` : 'field changes';
      break;
    case 'comment':
      change('comment');
      what = 'comments';
      break;
    case 'mention':
      change('mention');
      what = 'mentions';
      break;
    case 'assigned':
      change('assigned');
      what = 'assignments to me';
      break;
    case 'created':
      change('created');
      what = 'issues created for me';
      break;
    case 'link':
      change('link');
      if (event.linkRelation) {
        rows.push({
          field: 'linkRelation',
          op: 'is',
          value: [event.linkRelation],
        });
      }
      what =
        event.linkRelation === 'is blocked by'
          ? 'blocker moves'
          : 'linked issue moves';
      break;
  }
  const actor = !event.self ? event.actor : undefined;
  if (actor) {
    rows.push({
      field: 'changedBy',
      op: 'is',
      value: [{ id: actor.id, name: actor.name }],
    });
  }
  const project = event.issueKey.slice(0, event.issueKey.lastIndexOf('-'));
  return {
    ...blankRule(),
    name: `Hide ${what}${actor ? ` by ${actor.name}` : ''}`,
    event: { match: 'all', conditions: rows },
    if: {
      match: 'all',
      conditions: project
        ? [{ field: 'project', op: 'is', value: [project] }]
        : [],
    },
    then: [{ do: 'hide' }],
    options: { ...DEFAULT_OPTIONS, stopOnMatch: true },
  };
}

/** The status names a rule's Status moved to rows pick, as words. */
const movedTo = (rule: Rule) =>
  rule.event.conditions
    .flatMap((c) =>
      !isGroup(c) && c.field === 'statusTo' && c.op === 'is'
        ? (c.value as StatusRef[]).map((s) => s.name)
        : [],
    )
    .join(', ');

const forIssueName = (key: string, to: string) =>
  `Notify me when ${key} moves${to ? ` to ${to}` : ''}`;
const forIssueReason = (to: string) => (to ? `Moved to ${to}` : 'Moved');

/**
 * "Notify me when…" (docs/rules.md › Rules for specific issues): on change,
 * a status change to a status left to pick, on this issue only; Inbox with
 * "Moved to …", and Notify.
 */
export function ruleForIssue(key: string): Rule {
  return {
    ...blankRule(),
    name: forIssueName(key, ''),
    event: {
      match: 'all',
      conditions: [
        { field: 'change', op: 'is', value: ['status'] },
        { field: 'statusTo', op: 'is', value: [] },
      ],
    },
    if: {
      match: 'all',
      conditions: [{ field: 'issue', op: 'is', value: [key] }],
    },
    then: [
      { do: 'needs_me', reason: forIssueReason('') },
      { do: 'notify', title: '{key} {title}', body: 'Moved to {status.to}' },
    ],
  };
}

/**
 * A "Notify me when…" draft after an edit: while its name and reason still
 * read as made, they follow the status picked.
 */
export function followIssueStatus(before: Rule, after: Rule): Rule {
  const from = movedTo(before);
  const to = movedTo(after);
  const key = ruleIssueKeys(after).join(', ');
  if (from === to || !key) return after;
  return {
    ...after,
    name:
      after.name === forIssueName(key, from)
        ? forIssueName(key, to)
        : after.name,
    then: after.then.map((action) =>
      action.do === 'needs_me' && action.reason === forIssueReason(from)
        ? { ...action, reason: forIssueReason(to) }
        : action,
    ),
  };
}

/** What mail's first Inbox rule says, for Inbox's "Here because". */
export const ASKS_YOU = 'Asks you';

/**
 * Mail's first Inbox rule (docs/plans/email.md › Rules and Inbox), added
 * when an account is first connected: a message that asks something of the
 * user brings its thread to Inbox. An ordinary rule: changed or deleted
 * like any other.
 */
export function mailInboxRule(): Rule {
  return {
    id: newRuleId(),
    name: 'Mail that asks me something',
    enabled: true,
    when: { kind: 'message' },
    event: { match: 'all', conditions: [] },
    if: {
      match: 'all',
      conditions: [{ field: 'actionRequired', op: 'is', value: ['yes'] }],
    },
    then: [{ do: 'needs_me', reason: ASKS_YOU }],
    options: { ...DEFAULT_OPTIONS },
  };
}

/**
 * A first intake rule to start from (Mail's empty page): read every message
 * under the watched labels. A draft the user narrows (a sender, a domain)
 * before creating it.
 */
export function mailIntakeRule(labels: string[]): Rule {
  return {
    id: newRuleId(),
    name: 'Read my mail',
    enabled: true,
    when: { kind: 'mail' },
    event: { match: 'all', conditions: [] },
    if: {
      match: 'any',
      conditions: labels.map((label) => ({
        field: 'mailFolder',
        op: 'is',
        value: [label],
      })),
    },
    then: [{ do: 'analyse' }],
    options: { ...DEFAULT_OPTIONS },
  };
}

/** A new action of this kind, with its defaults for the rule's When. */
export function defaultAction(
  kind: ActionKind,
  when: WhenKind = 'change',
): Action {
  switch (kind) {
    case 'needs_me':
      return { do: 'needs_me', reason: '' };
    case 'hide':
      return { do: 'hide' };
    case 'clear':
      return { do: 'clear' };
    case 'notify':
      return { do: 'notify', title: NOTIFY_TITLES[when] };
    case 'snooze':
      return { do: 'snooze', hours: 24 };
    case 'mark_read':
      return { do: 'mark_read' };
    case 'assistant':
      return { do: 'assistant', recipeId: '', recipeName: '' };
    case 'transition':
      return { do: 'transition', to: null };
    case 'comment':
      return { do: 'comment', text: '' };
    case 'set_field':
      return { do: 'set_field', field: '', value: '' };
    case 'add_to_release':
      return { do: 'add_to_release', version: 'next_unreleased' };
    case 'analyse':
      return { do: 'analyse' };
    case 'propose':
      return { do: 'propose', kind: 'createIssue' };
  }
}

const rowCount = (block: Conditions) =>
  block.conditions.reduce(
    (n, c) => n + (isGroup(c) ? c.conditions.length : 1),
    0,
  );

const rows = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`;

/**
 * The rule under another When (docs/rules.md › UI: Rules): only what that
 * kind allows is kept, a change rule starts What happened with an
 * unfinished row, a Notify title still as made follows the kind, and a
 * missing-When problem is solved. `drops` names what goes ("What happened
 * (2 rows)", "Hide"), for the editor to confirm first.
 */
export function switchWhen(
  rule: Rule,
  kind: WhenKind,
): { rule: Rule; drops: string[] } {
  const from = rule.when.kind;
  const { problem, ...rest } = rule;
  const next = coherentRule({
    ...rest,
    ...(problem && problem !== NO_WHEN ? { problem } : {}),
    when: whenOf(kind, rule.when),
    then: rule.then.map((action) =>
      action.do === 'notify' && action.title === NOTIFY_TITLES[from]
        ? { ...action, title: NOTIFY_TITLES[kind] }
        : action,
    ),
  });
  if (kind === 'change' && next.event.conditions.length === 0) {
    next.event = {
      match: 'all',
      conditions: [{ field: 'change', op: 'is', value: emptyValue('change') }],
    };
  }
  const drops: string[] = [];
  const lostEvent =
    rowCount(rule.event) - (kind === 'change' ? rowCount(next.event) : 0);
  if (from === 'change' && lostEvent > 0) {
    drops.push(`What happened (${rows(lostEvent)})`);
  }
  const lostIf = rowCount(rule.if) - rowCount(next.if);
  if (lostIf > 0) {
    drops.push(
      `${from === 'change' ? 'On issues where' : 'If'} (${rows(lostIf)})`,
    );
  }
  for (const action of rule.then) {
    if (!allowsAction(kind, action.do)) drops.push(ACTION_LABELS[action.do]);
  }
  if (rule.options.stopOnMatch && !next.options.stopOnMatch) {
    drops.push('Stop other rules');
  }
  return { rule: next, drops: [...new Set(drops)] };
}
