// How rule actions look on the Rules page and in a rule's outcome: each kind's icon
// and tone, and the `+ Add action` menu's groups.

import type { ActionKind } from '../../shared/rules/model';
import type { IconName, RuleActionTone } from '../primitives';

export const ACTION_IDENTITY: Record<
  ActionKind,
  { icon: IconName; tone: RuleActionTone }
> = {
  needs_me: { icon: 'inbox', tone: 'needs' },
  hide: { icon: 'circle-slash', tone: 'hide' },
  clear: { icon: 'inbox-clear', tone: 'hide' },
  notify: { icon: 'bell', tone: 'notify' },
  snooze: { icon: 'snooze', tone: 'flow' },
  mark_read: { icon: 'dot-hollow', tone: 'flow' },
  assistant: { icon: 'sparkle', tone: 'agent' },
  transition: { icon: 'status-change', tone: 'jira' },
  comment: { icon: 'comment', tone: 'jira' },
  set_field: { icon: 'status-change', tone: 'jira' },
  add_to_release: { icon: 'release', tone: 'jira' },
  playbook: { icon: 'play', tone: 'jira' },
  standup: { icon: 'list', tone: 'needs' },
};

/** The `+ Add action` menu, grouped; each rule's When offers only its own. */
export const ACTION_GROUPS: { title: string; kinds: ActionKind[] }[] = [
  {
    title: 'App',
    kinds: ['needs_me', 'hide', 'clear', 'snooze', 'mark_read', 'standup'],
  },
  { title: 'Notify', kinds: ['notify', 'assistant'] },
  {
    title: 'Jira',
    kinds: ['transition', 'comment', 'set_field', 'add_to_release', 'playbook'],
  },
];
