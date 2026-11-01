// A rule action's popover as data: its settings, in order, and the recipes a
// rule can ask the Assistant to run.

import { SCOPE_KINDS, type ScopeKind } from '../../shared/conversations';
import { targetLabel, type Recipe } from '../../shared/recipes';
import {
  actionScope,
  actionScopeKinds,
  generalRecipesOnly,
} from '../../shared/rules/edit';
import {
  PLACEHOLDERS,
  type Action,
  type WhenKind,
} from '../../shared/rules/model';
import type { SegmentedOption } from '../primitives';
import type { PickerGroupView } from '../presenters/RuleValuePickerPresenter';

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
  | { part: 'recipes'; none: boolean }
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

/** Until Relay changes Jira, a Jira action waits in Inbox for the user. */
const ASKS_FIRST: ActionSettingView = {
  part: 'text',
  testId: 'rule-action-settings-asks-first',
  variant: 'status',
  text: 'Asks first: an Inbox item until you make the change in Jira.',
};

const note = (text: string): ActionSettingView => ({
  part: 'text',
  testId: 'rule-action-settings-note',
  variant: 'detailMuted',
  text,
});

/** The placeholders a rule's When fills, as a hint: "{key} {title}". */
export const placeholderHint = (when: WhenKind) =>
  PLACEHOLDERS[when].map((name) => `{${name}}`).join(' ');

/** The settings of one action, for its rule's When. */
export function actionSettings(
  action: Action,
  when: WhenKind,
  noRecipes: boolean,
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
    case 'assistant': {
      const { scope } = action;
      const options = actionScopeOptions(when);
      return [
        {
          part: 'text',
          testId: 'rule-action-settings-recipe-label',
          variant: 'sideHeading',
          text: 'Recipe',
        },
        { part: 'recipes', none: noRecipes },
        // Absent for a recipe on one issue: it runs on each matched issue.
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

/** Where a general recipe can look, for the Looks at switch. */
export const actionScopeOptions = (
  when: WhenKind,
): SegmentedOption<ScopeKind>[] =>
  actionScopeKinds(when).map((value) => ({
    value,
    label: value === 'issues' ? 'Matched issues' : SCOPE_KINDS[value],
  }));

/**
 * The recipes to run: on each issue, then general. A day or summary rule has
 * no issue to run one on, so only general ones.
 */
export function recipeGroups(
  recipes: readonly Recipe[],
  picked: string,
  when: WhenKind,
): PickerGroupView[] {
  const option = (recipe: Recipe) => ({
    id: recipe.id,
    label: recipe.name,
    meta: targetLabel(recipe.target),
    checked: recipe.id === picked,
  });
  return [
    ...(generalRecipesOnly(when)
      ? []
      : [
          {
            heading: 'On each issue',
            options: recipes.filter((r) => r.scope === 'issue').map(option),
          },
        ]),
    {
      heading: 'General',
      options: recipes.filter((r) => r.scope === 'general').map(option),
    },
  ];
}
