import { rowAt, type RowPath } from '../../shared/rules/edit';
import type { StatusRef } from '../../shared/rules/model';
import { usePlatform } from '../hooks/usePlatform';
import type { RuleForm } from '../hooks/useRuleForm';
import { conditionPicker } from '../view-models/ruleCondition';
import { ValuePickerContainer } from './ValuePickerContainer';

/** A condition's value picker, whatever its field's kind offers. */
export function RuleConditionPickerContainer({
  form,
  path,
}: {
  form: RuleForm;
  path: RowPath;
}) {
  const { latest, rules, popover, conditions } = form;
  const { pickerText, setPickerText } = popover;
  const { platform } = usePlatform();
  const picker = conditionPicker(rowAt(latest(), path), {
    choices: conditions.statuses.choices,
    loading: conditions.statuses.loading,
    rules,
    platform,
  });
  const { add, removeChip, placeholder } = picker;
  return (
    <ValuePickerContainer
      label={picker.label}
      groups={picker.groups}
      empty={picker.empty}
      chips={picker.chips}
      input={
        add && placeholder !== undefined
          ? {
              value: pickerText,
              placeholder,
              onChange: setPickerText,
              onSubmit: () => {
                const { clear, value } = add(pickerText);
                if (clear) setPickerText('');
                if (value !== undefined) conditions.setValue(path, value);
              },
            }
          : undefined
      }
      onRemoveChip={
        removeChip && ((id) => conditions.setValue(path, removeChip(id)))
      }
      onToggle={(id) => {
        const value = picker.toggle(id);
        conditions.setValue(path, value);
        if (picker.statuses && path.row === undefined) {
          popover.noteReplacement(value as StatusRef[]);
        }
      }}
    />
  );
}
