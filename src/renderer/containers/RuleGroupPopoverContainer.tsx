import { withGroupRow } from '../../shared/rules/edit';
import type { ConditionBlock, ConditionGroup } from '../../shared/rules/model';
import type { RuleForm } from '../hooks/useRuleForm';
import { RuleFormPopoverPresenter } from '../presenters/RuleFormPopoverPresenter';
import { GhostButton } from '../primitives';
import { groupMatchLabel } from '../view-models/ruleForm';
import { RuleConditionContainer } from './RuleConditionContainer';

/** A group's rows in its popover, each value's picker inline, + Add. */
export function RuleGroupPopoverContainer({
  form,
  group,
  block,
  index,
}: {
  form: RuleForm;
  group: ConditionGroup;
  block: ConditionBlock;
  index: number;
}) {
  const { edit, popover } = form;
  return (
    <RuleFormPopoverPresenter
      anchor={popover.floatAt}
      label={groupMatchLabel(group.match)}
      popoverRef={popover.popRef}
    >
      {group.conditions.map((_, row) => (
        <RuleConditionContainer
          key={row}
          form={form}
          path={{ block, index, row }}
        />
      ))}
      <GhostButton
        icon="plus"
        label="Add condition"
        onClick={() => edit((rule) => withGroupRow(rule, block, index))}
      />
    </RuleFormPopoverPresenter>
  );
}
