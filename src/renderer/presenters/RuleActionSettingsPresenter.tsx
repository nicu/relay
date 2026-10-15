import type { ReactNode } from 'react';
import type { Action } from '../../shared/rules/model';
import {
  Checkbox,
  InlineInput,
  PickerItem,
  PickerList,
  Segmented,
  Text,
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
  /** Run rule: the other rules. */
  rules: { id: string; name: string }[];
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
  rules,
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
          The issue’s item leaves Needs me, as Done would; anything newer brings
          it back. Needs me from another rule wins.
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
      return (
        <PickerList label="Rule to run">
          {rules.map((rule) => (
            <PickerItem
              key={rule.id}
              checked={action.rule === rule.id}
              onToggle={() => onChange({ ...action, rule: rule.id })}
            >
              {rule.name}
            </PickerItem>
          ))}
        </PickerList>
      );
    case 'agent':
      return (
        <>
          <Field
            label="Prompt"
            value={action.prompt}
            placeholder="Draft a reply to {actor}"
            onChange={(prompt) => onChange({ ...action, prompt }, true)}
          />
          <Segmented
            variant="labels"
            fill
            label="Output"
            options={[
              { value: 'suggestion', label: 'Suggestion' },
              { value: 'draft_comment', label: 'Draft comment' },
            ]}
            value={action.output}
            onChange={(output) => onChange({ ...action, output })}
          />
          {hint}
          <Text variant="status">Skipped while no model is set up.</Text>
        </>
      );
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
