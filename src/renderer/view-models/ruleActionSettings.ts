// A rule action's popover as data: its settings, in order, and the skills a
// rule can ask the Assistant to run and the playbooks it can run.

import { SCOPE_KINDS, type ScopeKind } from '../../shared/conversations';
import { targetLabel, type Skill } from '../../shared/skills';
import {
  actionScope,
  actionScopeKinds,
  generalSkillsOnly,
} from '../../shared/rules/edit';
import type { Action, WhenKind } from '../../shared/rules/model';
import { placeholderHint } from '../../shared/rules/text';
import type { SegmentedOption } from '../primitives';
import type { PickerGroupView } from './ruleCondition';

/** One line of an action's settings, drawn in order. */
export type ActionSettingView =
  | {
      part: 'field';
      testId: string;
      label: string;
      value: string;
      placeholder?: string;
      type?: 'number';
      onChange: (value: string) => void;
    }
  | {
      part: 'text';
      testId: string;
      variant: 'detailMuted' | 'status' | 'sideHeading';
      text: string;
    }
  | { part: 'placeholders'; text: string }
  | { part: 'statusPicker' }
  /** The action's list to pick from (a skill, a playbook); `none`: nothing to pick yet. */
  | { part: 'picker'; of: 'skills' | 'playbooks'; none: boolean }
  | {
      part: 'scope';
      options: SegmentedOption<ScopeKind>[];
      value: ScopeKind;
      onChange: (kind: ScopeKind) => void;
    }
  | {
      part: 'checkbox';
      testId: string;
      label: string;
      checked: boolean;
      onChange: (checked: boolean) => void;
    };

/** A Jira action waits in the review for the user's approval. */
const ASKS_FIRST: ActionSettingView = {
  part: 'text',
  testId: 'rule-action-settings-asks-first',
  variant: 'status',
  text: 'Asks first: waits in the review until you approve it.',
};

const note = (text: string): ActionSettingView => ({
  part: 'text',
  testId: 'rule-action-settings-note',
  variant: 'detailMuted',
  text,
});

/** The settings of one action, for its rule's When. */
export function actionSettings(
  action: Action,
  when: WhenKind,
  /** Its picker has nothing to offer (no skill, no playbook yet). */
  nothingToPick: boolean,
  /** `typing`: from a text field (saved after a pause). */
  onChange: (action: Action, typing?: boolean) => void,
): ActionSettingView[] {
  const hint: ActionSettingView = {
    part: 'placeholders',
    text: placeholderHint(when),
  };
  switch (action.do) {
    case 'needs_me':
      return [
        {
          part: 'field',
          testId: 'rule-action-settings-reason',
          label: 'Reason',
          value: action.reason,
          placeholder: 'Why it needs you',
          onChange: (reason) => onChange({ ...action, reason }, true),
        },
      ];
    case 'hide':
      return [
        note('Kept in the issue’s activity, never in the list or the badge.'),
      ];
    case 'clear':
      return [
        note(
          'The issue’s item leaves Inbox, as Done would; anything newer brings it back. Inbox from another rule wins.',
        ),
      ];
    case 'notify':
      return [
        {
          part: 'field',
          testId: 'rule-action-settings-title',
          label: 'Title',
          value: action.title,
          onChange: (title) => onChange({ ...action, title }, true),
        },
        {
          part: 'field',
          testId: 'rule-action-settings-body',
          label: 'Body',
          value: action.body ?? '',
          placeholder: 'Optional',
          onChange: (body) =>
            onChange({ ...action, body: body || undefined }, true),
        },
        hint,
      ];
    case 'snooze':
      return [
        {
          part: 'field',
          testId: 'rule-action-settings-hours',
          label: 'Hours',
          type: 'number',
          value: String(action.hours),
          onChange: (text) => {
            const hours = Number(text);
            if (Number.isFinite(hours) && hours > 0) {
              onChange({ ...action, hours }, true);
            }
          },
        },
      ];
    case 'mark_read':
      return [note('Marks the issue’s item as read.')];
    case 'standup':
      return [
        note(
          'The day’s standup notes, made from your activity, as one Inbox item the next time replaces. Skipped on a day off and when there’s nothing to report.',
        ),
      ];
    case 'assistant': {
      const { scope } = action;
      const options = actionScopeOptions(when);
      return [
        {
          part: 'text',
          testId: 'rule-action-settings-skill-label',
          variant: 'sideHeading',
          text: 'Skill',
        },
        { part: 'picker', of: 'skills', none: nothingToPick },
        // Absent for a skill on one issue: it runs on each matched issue.
        ...(scope
          ? [
              {
                part: 'scope' as const,
                options,
                value: options.some((option) => option.value === scope.kind)
                  ? scope.kind
                  : options[0].value,
                onChange: (kind: ScopeKind) =>
                  onChange({ ...action, scope: actionScope(kind, scope) }),
              },
            ]
          : []),
        ...(scope?.kind === 'jql'
          ? [
              {
                part: 'field' as const,
                testId: 'rule-action-settings-jql',
                label: 'JQL',
                value: scope.jql,
                placeholder: 'project = PAY AND updated >= -7d',
                onChange: (jql: string) =>
                  onChange({ ...action, scope: { kind: 'jql', jql } }, true),
              },
            ]
          : []),
        {
          part: 'text',
          testId: 'rule-action-settings-note',
          variant: 'status',
          text: 'Drafts in the background; an Inbox item opens it. Nothing is posted until you do.',
        },
      ];
    }
    case 'transition':
      return [
        {
          part: 'text',
          testId: 'rule-action-settings-move-to-label',
          variant: 'sideHeading',
          text: 'Move to',
        },
        { part: 'statusPicker' },
        ASKS_FIRST,
      ];
    case 'comment':
      return [
        {
          part: 'field',
          testId: 'rule-action-settings-comment',
          label: 'Comment',
          value: action.text,
          onChange: (text) => onChange({ ...action, text }, true),
        },
        hint,
        ASKS_FIRST,
      ];
    case 'set_field':
      return [
        {
          part: 'field',
          testId: 'rule-action-settings-field',
          label: 'Field',
          value: action.field,
          placeholder: 'Field name',
          onChange: (field) => onChange({ ...action, field }, true),
        },
        {
          part: 'field',
          testId: 'rule-action-settings-value',
          label: 'Value',
          value: action.value,
          onChange: (value) => onChange({ ...action, value }, true),
        },
        ASKS_FIRST,
      ];
    case 'playbook':
      return [
        {
          part: 'text',
          testId: 'rule-action-settings-playbook-label',
          variant: 'sideHeading',
          text: 'Playbook',
        },
        { part: 'picker', of: 'playbooks', none: nothingToPick },
        ASKS_FIRST,
      ];
    case 'add_to_release':
      return [
        {
          part: 'checkbox',
          testId: 'rule-action-settings-next-unreleased',
          label: 'Next unreleased version',
          checked: action.version === 'next_unreleased',
          onChange: (next) =>
            onChange({ ...action, version: next ? 'next_unreleased' : '' }),
        },
        ...(action.version !== 'next_unreleased'
          ? [
              {
                part: 'field' as const,
                testId: 'rule-action-settings-version',
                label: 'Version',
                value: action.version,
                onChange: (version: string) =>
                  onChange({ ...action, version }, true),
              },
            ]
          : []),
        ASKS_FIRST,
      ];
  }
}

/** Where a general skill can look, for the Looks at switch. */
export const actionScopeOptions = (
  when: WhenKind,
): SegmentedOption<ScopeKind>[] =>
  actionScopeKinds(when).map((value) => ({
    value,
    label: value === 'issues' ? 'Matched issues' : SCOPE_KINDS[value],
  }));

/**
 * The skills to run: on each issue, then general. A day or summary rule has
 * no issue to run one on, so only general ones.
 */
/** The playbooks a rule can run, the picked one checked. */
export function playbookGroups(
  playbooks: readonly { id: string; name: string }[],
  picked: string,
): PickerGroupView[] {
  return [
    {
      options: playbooks.map((playbook) => ({
        id: playbook.id,
        label: playbook.name,
        checked: playbook.id === picked,
      })),
    },
  ];
}

export function skillGroups(
  skills: readonly Skill[],
  picked: string,
  when: WhenKind,
): PickerGroupView[] {
  const option = (skill: Skill) => ({
    id: skill.id,
    label: skill.name,
    meta: targetLabel(skill.target),
    checked: skill.id === picked,
  });
  return [
    ...(generalSkillsOnly(when)
      ? []
      : [
          {
            heading: 'On each issue',
            options: skills.filter((r) => r.scope === 'issue').map(option),
          },
        ]),
    {
      heading: 'General',
      options: skills.filter((r) => r.scope === 'general').map(option),
    },
  ];
}
