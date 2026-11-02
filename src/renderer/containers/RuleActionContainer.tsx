import { replacementText } from '../../shared/rules/edit';
import type { Action } from '../../shared/rules/model';
import { ACTION_LABELS, actionSummary } from '../../shared/rules/text';
import type { RuleForm } from '../hooks/useRuleForm';
import { RuleActionRowPresenter } from '../presenters/RuleActionRowPresenter';
import { RuleFormPopoverPresenter } from '../presenters/RuleFormPopoverPresenter';
import { ACTION_IDENTITY } from '../view-models/ruleActionKinds';
import { RuleActionSettingsContainer } from './RuleActionSettingsContainer';

/** One action row, its settings in the form's popover. */
export function RuleActionContainer({
  form,
  action,
  index,
}: {
  form: RuleForm;
  action: Action;
  index: number;
}) {
  const { popover, actions } = form;
  const open = popover.pop?.kind === 'action' && popover.pop.index === index;
  const identity = ACTION_IDENTITY[action.do];
  const label = ACTION_LABELS[action.do];
  return (
    <RuleActionRowPresenter
      icon={identity.icon}
      tone={identity.tone}
      label={label}
      summary={actionSummary(action)}
      open={open}
      onKind={(event) => actions.changeKind(index, action, event)}
      onOpen={(event) => popover.open({ kind: 'action', index }, event)}
      onRemove={() => actions.remove(index)}
      {...actions.dragProps(index)}
      popover={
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
            <RuleActionSettingsContainer
              form={form}
              action={action}
              index={index}
            />
          </RuleFormPopoverPresenter>
        )
      }
    />
  );
}
