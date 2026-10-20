import type { ReactNode } from 'react';
import type { ScopeKind } from '../../shared/conversations';
import type { Action } from '../../shared/rules/model';
import {
  Button,
  Checkbox,
  InlineInput,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';
import styles from './RuleActionSettingsPresenter.module.css';

const PLACEHOLDERS =
  'Placeholders: {key} {title} {actor} {status.from} {status.to} {lastComment}';

interface RuleActionSettingsPresenterProps {
  action: Action;
  /** `typing`: from a text field (saved after a pause). */
  onChange: (action: Action, typing?: boolean) => void;
  /** Move to: the status picker. */
  statusPicker?: ReactNode;
  /** Run rule: the other rules to pick from (a `PickerListContainer`). */
  rulePicker?: ReactNode;
  /** Ask the Assistant: the recipes to pick from (a `PickerListContainer`). */
  recipePicker?: ReactNode;
  /** No recipe to offer: says where they're made. */
  noRecipes?: boolean;
  /**
   * Ask the Assistant with a general recipe: where it looks. Absent for a
   * recipe on one issue (it runs on each matched issue).
   */
  scopes?: SegmentedOption<ScopeKind>[];
  onScopeChange?: (kind: ScopeKind) => void;
  /** No recipe to offer: Add a recipe… (the Recipes page). */
  onAddRecipe?: () => void;
}

function Field({
  label,
  value,
  placeholder,
  type,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  type?: 'text' | 'number';
  onChange: (value: string) => void;
}) {
  return (
    <span className={styles.field}>
      <Text variant="sideHeading">{label}</Text>
      <InlineInput
        label={label}
        value={value}
        type={type}
        placeholder={placeholder}
        onChange={onChange}
      />
    </span>
  );
}

/** One action's settings, in its popover. */
export function RuleActionSettingsPresenter({
  action,
  onChange,
  statusPicker,
  rulePicker,
  recipePicker,
  noRecipes,
  scopes,
  onScopeChange,
  onAddRecipe,
}: RuleActionSettingsPresenterProps) {
  const askFirst =
    'askFirst' in action ? (
      <Checkbox
        checked={action.askFirst}
        onChange={(askFirst) => onChange({ ...action, askFirst })}
      >
        Ask first (until Jira writes exist, it always does)
      </Checkbox>
    ) : null;
  const hint = (
    <span className={styles.hint}>
      <Text variant="status">{PLACEHOLDERS}</Text>
    </span>
  );

  switch (action.do) {
    case 'needs_me':
      return (
        <Field
          label="Reason"
          value={action.reason}
          placeholder="Why it needs you"
          onChange={(reason) => onChange({ ...action, reason }, true)}
        />
      );
    case 'hide':
      return (
        <Text variant="detailMuted">
          Kept in the issue’s activity, never in the list or the badge.
        </Text>
      );
    case 'clear':
      return (
        <Text variant="detailMuted">
          The issue’s item leaves Inbox, as Done would; anything newer brings it
          back. Inbox from another rule wins.
        </Text>
      );
    case 'notify':
      return (
        <>
          <Field
            label="Title"
            value={action.title}
            onChange={(title) => onChange({ ...action, title }, true)}
          />
          <Field
            label="Body"
            value={action.body ?? ''}
            placeholder="Optional"
            onChange={(body) =>
              onChange({ ...action, body: body || undefined }, true)
            }
          />
          {hint}
        </>
      );
    case 'snooze':
      return (
        <Field
          label="Hours"
          type="number"
          value={String(action.hours)}
          onChange={(text) => {
            const hours = Number(text);
            if (Number.isFinite(hours) && hours > 0) {
              onChange({ ...action, hours }, true);
            }
          }}
        />
      );
    case 'mark_read':
      return <Text variant="detailMuted">Marks the issue’s item as read.</Text>;
    case 'stop':
      return (
        <Text variant="detailMuted">
          The rules below this one don’t run for this issue or event.
        </Text>
      );
    case 'run_rule':
      return rulePicker;
    case 'assistant': {
      const scope = action.scope;
      const kind = scope?.kind;
      return (
        <>
          <Text variant="sideHeading">Recipe</Text>
          {noRecipes ? (
            <span className={styles.row}>
              <Text variant="detailMuted">No recipes yet.</Text>
              {onAddRecipe && (
                <Button variant="flat" size="xs" onClick={onAddRecipe}>
                  Add a recipe…
                </Button>
              )}
            </span>
          ) : (
            recipePicker
          )}
          {scopes && scopes.length > 0 && (
            <Segmented
              fill
              label="Looks at"
              options={scopes}
              value={
                scopes.some((option) => option.value === kind) && kind
                  ? kind
                  : scopes[0].value
              }
              onChange={(next) => onScopeChange?.(next)}
            />
          )}
          {scope?.kind === 'jql' && (
            <Field
              label="JQL"
              value={scope.jql}
              placeholder="project = PAY AND updated >= -7d"
              onChange={(jql) =>
                onChange({ ...action, scope: { kind: 'jql', jql } }, true)
              }
            />
          )}
          <Text variant="status">
            Drafts in the background; an Inbox item opens it. Nothing is posted
            until you do.
          </Text>
        </>
      );
    }
    case 'transition':
      return (
        <>
          <Text variant="sideHeading">Move to</Text>
          {statusPicker}
          {askFirst}
        </>
      );
    case 'comment':
      return (
        <>
          <Field
            label="Comment"
            value={action.text}
            onChange={(text) => onChange({ ...action, text }, true)}
          />
          {hint}
          {askFirst}
        </>
      );
    case 'set_field':
      return (
        <>
          <Field
            label="Field"
            value={action.field}
            placeholder="Field name"
            onChange={(field) => onChange({ ...action, field }, true)}
          />
          <Field
            label="Value"
            value={action.value}
            onChange={(value) => onChange({ ...action, value }, true)}
          />
          {askFirst}
        </>
      );
    case 'add_to_release':
      return (
        <>
          <Checkbox
            checked={action.version === 'next_unreleased'}
            onChange={(next) =>
              onChange({ ...action, version: next ? 'next_unreleased' : '' })
            }
          >
            Next unreleased version
          </Checkbox>
          {action.version !== 'next_unreleased' && (
            <Field
              label="Version"
              value={action.version}
              onChange={(version) => onChange({ ...action, version }, true)}
            />
          )}
          {askFirst}
        </>
      );
  }
}
