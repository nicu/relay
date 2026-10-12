// Renderer-side helpers for Flow → Rules: new rules, rules from an event,
// action defaults and the identity (icon, tone) of each action kind.

import type { InboxEvent } from '../../shared/data/inbox';
import {
  DEFAULT_OPTIONS,
  type Action,
  type ActionKind,
  type ConditionRow,
  type Rule,
} from '../../shared/rules/model';
import type { IconName, RuleActionTone } from '../primitives';

export const newRuleId = () => `rule-${crypto.randomUUID()}`;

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
 * list, keeps the rules below (Needs me wins over Hide) from showing it.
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

export function defaultAction(kind: ActionKind): Action {
  switch (kind) {
    case 'needs_me':
      return { do: 'needs_me', reason: '' };
    case 'hide':
      return { do: 'hide' };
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
    case 'agent':
      return { do: 'agent', prompt: '', output: 'suggestion' };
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

export const ACTION_IDENTITY: Record<
  ActionKind,
  { icon: IconName; tone: RuleActionTone }
> = {
  needs_me: { icon: 'inbox', tone: 'needs' },
  hide: { icon: 'circle-slash', tone: 'hide' },
  notify: { icon: 'bell', tone: 'notify' },
  snooze: { icon: 'snooze', tone: 'flow' },
  mark_read: { icon: 'dot-hollow', tone: 'flow' },
  run_rule: { icon: 'rule', tone: 'flow' },
  stop: { icon: 'stop', tone: 'flow' },
  agent: { icon: 'sparkle', tone: 'agent' },
  transition: { icon: 'status-change', tone: 'jira' },
  comment: { icon: 'comment', tone: 'jira' },
  set_field: { icon: 'status-change', tone: 'jira' },
  add_to_release: { icon: 'release', tone: 'jira' },
};

/** The `+ Add action` menu, grouped. */
export const ACTION_GROUPS: { title: string; kinds: ActionKind[] }[] = [
  { title: 'App', kinds: ['needs_me', 'hide', 'snooze', 'mark_read'] },
  { title: 'Notify', kinds: ['notify'] },
  {
    title: 'Jira',
    kinds: ['transition', 'comment', 'set_field', 'add_to_release'],
  },
  { title: 'Agent & flow', kinds: ['agent', 'run_rule', 'stop'] },
];
