// Renderer-side helpers for Flow → Rules: new rules, action
// defaults and the identity (icon, tone) of each action kind.

import {
  DEFAULT_OPTIONS,
  type Action,
  type ActionKind,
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
