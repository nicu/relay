import { replacementText, rowAt, type RowPath } from '../../shared/rules/edit';
import { FIELDS, OP_LABELS } from '../../shared/rules/model';
import type { RuleForm } from '../hooks/useRuleForm';
import { RuleConditionRowPresenter } from '../presenters/RuleConditionRowPresenter';
import { RuleFormPopoverPresenter } from '../presenters/RuleFormPopoverPresenter';
import { RuleConditionPickerContainer } from './RuleConditionPickerContainer';
import { TestingInstructionsContainer } from './TestingInstructionsContainer';

/**
 * One condition row. Top level, its picker floats in the form's popover;
 * inside a group, whose popover it's in, its picker opens under it.
 */
export function RuleConditionContainer({
  form,
  path,
}: {
  form: RuleForm;
  path: RowPath;
}) {
  const { latest, popover, conditions } = form;
  const { block, index, row: inGroup } = path;
  const row = rowAt(latest(), path);
  const label = FIELDS[row.field].label;
  const open =
    inGroup === undefined
      ? popover.pop?.kind === 'value' &&
        popover.pop.block === block &&
        popover.pop.index === index
      : popover.groupValue === inGroup;
  // Testing instructions has no value: its picker is where it looks.
  const picker =
    row.field === 'testInstructions' ? (
      <TestingInstructionsContainer />
    ) : (
      <RuleConditionPickerContainer form={form} path={path} />
    );
  return (
    <RuleConditionRowPresenter
      field={label}
      op={OP_LABELS[row.op]}
      value={conditions.valueView(path, open, (event) =>
        inGroup === undefined
          ? popover.open({ kind: 'value', block, index }, event)
          : popover.setGroupValue(open ? null : inGroup),
      )}
      onField={(event) => conditions.fieldMenu(path, event)}
      onOp={(event) => conditions.opMenu(path, event)}
      onRemove={() => conditions.setRow(path, null)}
      warnings={conditions.warningsFor(path)}
      below={inGroup !== undefined && open && picker}
      popover={
        inGroup === undefined &&
        open && (
          <RuleFormPopoverPresenter
            anchor={popover.floatAt}
            label={label}
            popoverRef={popover.popRef}
            replacement={
              popover.replacement && {
                text: replacementText(popover.replacement.count),
                checked: popover.replacement.checked,
                onChange: popover.setReplacementChecked,
              }
            }
          >
            {picker}
          </RuleFormPopoverPresenter>
        )
      }
    />
  );
}
