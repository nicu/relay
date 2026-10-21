// New rules: a blank one, one from an inbox event ("Hide changes like
// this"), one for an issue ("Notify me when…"), and each action kind's
// defaults. Used by the Rules page.

import type { InboxEvent } from '../data/inbox';
import {
  DEFAULT_OPTIONS,
  isGroup,
  ruleIssueKeys,
  type Action,
  type ActionKind,
  type ConditionRow,
  type Rule,
  type StatusRef,
} from './model';

/** A fresh rule id. */
export const newRuleId = () => `rule-${crypto.randomUUID()}`;

/** An empty rule that sends to Inbox, its "what happened" left to pick. */
export function blankRule(): Rule {
  return {
    id: newRuleId(),
    name: 'New rule',
    enabled: true,
    subject: 'issue',
    on: [{ type: 'change' }],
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
      what = 'linked issue moves';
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

/** A new action of this kind, with its defaults. */
export function defaultAction(kind: ActionKind): Action {
  switch (kind) {
    case 'needs_me':
      return { do: 'needs_me', reason: '' };
    case 'hide':
      return { do: 'hide' };
    case 'clear':
      return { do: 'clear' };
    case 'notify':
      return { do: 'notify', title: '{key} {title}' };
    case 'snooze':
      return { do: 'snooze', hours: 24 };
    case 'mark_read':
      return { do: 'mark_read' };
    case 'run_rule':
      return { do: 'run_rule', rule: '' };
    case 'stop':
      return { do: 'stop' };
    case 'assistant':
      return { do: 'assistant', recipeId: '', recipeName: '' };
    case 'transition':
      return { do: 'transition', to: null, askFirst: true };
    case 'comment':
      return { do: 'comment', text: '', askFirst: true };
    case 'set_field':
      return { do: 'set_field', field: '', value: '', askFirst: true };
    case 'add_to_release':
      return {
        do: 'add_to_release',
        version: 'next_unreleased',
        askFirst: true,
      };
  }
}
