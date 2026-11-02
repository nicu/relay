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
  /** Ask the Assistant: the recipes to pick from (a `PickerListContainer`). */
  recipePicker?: ReactNode;
  /** No recipe to offer: Add a recipe… (the Recipes page). */
  onAddRecipe?: () => void;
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
  recipePicker,
  onAddRecipe,
}: RuleActionSettingsPresenterProps) {
  return (
    <>
      {settings.map((setting, index) => {
        switch (setting.part) {
          case 'field':
            return <Field key={setting.testId} {...setting} />;
          case 'text':
            return (
              <Text
                key={index}
                testId={setting.testId}
                variant={setting.variant}
              >
                {setting.text}
              </Text>
            );
          case 'placeholders':
            return (
              <span key={index} className={styles.hint}>
                <Text
                  testId="rule-action-settings-placeholders"
                  variant="status"
                >
                  Placeholders: {setting.text}
                </Text>
              </span>
            );
          case 'statusPicker':
            return <Fragment key={index}>{statusPicker}</Fragment>;
          case 'recipes':
            return setting.none ? (
              <span key={index} className={styles.row}>
                <Text
                  testId="rule-action-settings-no-recipes"
                  variant="detailMuted"
                >
                  No recipes yet.
                </Text>
                {onAddRecipe && (
                  <Button
                    testId="rule-action-settings-add-recipe"
                    variant="flat"
                    size="xs"
                    onClick={onAddRecipe}
                  >
                    Add a recipe…
                  </Button>
                )}
              </span>
            ) : (
              <Fragment key={index}>{recipePicker}</Fragment>
            );
          case 'scope':
            return (
              <Segmented
                key={index}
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
                key={index}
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
