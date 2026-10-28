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

interface RuleActionSettingsPresenterProps {
  action: Action;
  /** `typing`: from a text field (saved after a pause). */
  onChange: (action: Action, typing?: boolean) => void;
  /** The placeholders the rule's When fills, as a hint: "{key} {title}". */
  placeholders: string;
  /** Move to, and Propose's Move: the status picker. */
  statusPicker?: ReactNode;
  /** Propose: what it proposes (a `PickerListContainer`). */
  proposePicker?: ReactNode;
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
  placeholders,
  statusPicker,
  proposePicker,
  recipePicker,
  noRecipes,
  scopes,
  onScopeChange,
  onAddRecipe,
}: RuleActionSettingsPresenterProps) {
  // Until Relay changes Jira, a Jira action waits in Inbox for the user.
  const asksFirst = (
    <Text variant="status">
      Asks first: an Inbox item until you make the change in Jira.
    </Text>
  );
  const hint = (
    <span className={styles.hint}>
      <Text variant="status">Placeholders: {placeholders}</Text>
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
          {asksFirst}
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
          {asksFirst}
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
          {asksFirst}
        </>
      );
    case 'propose': {
      const proposes = (
        <Text variant="status">
          Asks first: waits in Inbox until you approve, edit or dismiss it. Its
          text is the mail’s own: the subject, its main ideas quoted, who wrote
          it.
        </Text>
      );
      return (
        <>
          <Text variant="sideHeading">Propose</Text>
          {proposePicker}
          {action.kind === 'createIssue' && (
            <>
              <Field
                label="Project"
                value={action.project ?? ''}
                placeholder="From its references"
                onChange={(project) =>
                  onChange(
                    { ...action, project: project.toUpperCase() || undefined },
                    true,
                  )
                }
              />
              <Field
                label="Type"
                value={action.issueType ?? ''}
                placeholder="Task, or the project’s first"
                onChange={(issueType) =>
                  onChange(
                    { ...action, issueType: issueType || undefined },
                    true,
                  )
                }
              />
              <Field
                label="Epic"
                value={action.epic ?? ''}
                placeholder="From its references"
                onChange={(epic) =>
                  onChange(
                    { ...action, epic: epic.toUpperCase() || undefined },
                    true,
                  )
                }
              />
              <Text variant="detailMuted">
                Made as a draft linked to the thread: Approve publishes it.
              </Text>
            </>
          )}
          {action.kind === 'comment' && (
            <Text variant="detailMuted">
              On the issue the message names, or the thread’s confirmed link.
            </Text>
          )}
          {action.kind === 'link' && (
            <Text variant="detailMuted">
              Links the thread to its first suggested issue.
            </Text>
          )}
          {action.kind === 'move' && (
            <>
              <Text variant="sideHeading">Move the linked issue to</Text>
              {statusPicker}
            </>
          )}
          {action.kind === 'setField' && (
            <>
              <Field
                label="Field"
                value={action.field ?? ''}
                placeholder="Labels, Due date, Story points…"
                onChange={(field) => onChange({ ...action, field }, true)}
              />
              <Field
                label="Value"
                value={action.value ?? ''}
                onChange={(value) => onChange({ ...action, value }, true)}
              />
            </>
          )}
          {proposes}
        </>
      );
    }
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
          {asksFirst}
        </>
      );
  }
}
