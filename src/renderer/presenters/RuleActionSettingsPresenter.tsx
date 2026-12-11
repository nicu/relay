import { Fragment, type ReactNode } from 'react';
import {
  Button,
  Checkbox,
  InlineInput,
  Segmented,
  Text,
  testPart,
} from '../primitives';
import type { ActionSettingView } from '../view-models/ruleActionSettings';
import styles from './RuleActionSettingsPresenter.module.css';

interface RuleActionSettingsPresenterProps {
  /** What to draw, in order (`actionSettings`). */
  settings: ActionSettingView[];
  /** Move to: the status picker. */
  statusPicker?: ReactNode;
  /** The list to pick from (a `PickerListContainer`): Ask the Assistant's skills, Run playbook's playbooks. */
  picker?: ReactNode;
  /** Nothing to pick yet: Add a skill… or Add a playbook… (its page). */
  onAdd?: () => void;
}

function Field({
  testId,
  label,
  value,
  placeholder,
  type,
  onChange,
}: {
  testId: string;
  label: string;
  value: string;
  placeholder?: string;
  type?: 'text' | 'number';
  onChange: (value: string) => void;
}) {
  return (
    <span className={styles.field}>
      <Text testId={testPart(testId, 'label')} variant="sideHeading">
        {label}
      </Text>
      <InlineInput
        testId={testId}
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
  settings,
  statusPicker,
  picker,
  onAdd,
}: RuleActionSettingsPresenterProps) {
  return (
    <>
      {settings.map((setting) => {
        switch (setting.part) {
          case 'field':
            return <Field key={setting.testId} {...setting} />;
          case 'text':
            return (
              <Text
                key={`text:${setting.testId}`}
                testId={setting.testId}
                variant={setting.variant}
              >
                {setting.text}
              </Text>
            );
          case 'placeholders':
            return (
              <span key="placeholders" className={styles.hint}>
                <Text
                  testId="rule-action-settings-placeholders"
                  variant="status"
                >
                  Placeholders: {setting.text}
                </Text>
              </span>
            );
          case 'statusPicker':
            return <Fragment key="statusPicker">{statusPicker}</Fragment>;
          case 'picker': {
            const one = setting.of === 'skills' ? 'skill' : 'playbook';
            return setting.none ? (
              <span key={`picker:${setting.of}`} className={styles.row}>
                <Text
                  testId={`rule-action-settings-no-${setting.of}`}
                  variant="detailMuted"
                >
                  No {setting.of} yet.
                </Text>
                {onAdd && (
                  <Button
                    testId={`rule-action-settings-add-${one}`}
                    variant="flat"
                    size="xs"
                    onClick={onAdd}
                  >
                    Add a {one}…
                  </Button>
                )}
              </span>
            ) : (
              <Fragment key={`picker:${setting.of}`}>{picker}</Fragment>
            );
          }
          case 'scope':
            return (
              <Segmented
                key="scope"
                testId="rule-action-settings-scope"
                fill
                label="Looks at"
                options={setting.options}
                value={setting.value}
                onChange={setting.onChange}
              />
            );
          case 'checkbox':
            return (
              <Checkbox
                key={`checkbox:${setting.testId}`}
                testId={setting.testId}
                checked={setting.checked}
                onChange={setting.onChange}
              >
                {setting.label}
              </Checkbox>
            );
        }
      })}
    </>
  );
}
