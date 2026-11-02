import {
  emptyBlockText,
  freshRow,
  groupSummary,
  withConditions,
} from '../../shared/rules/edit';
import { isGroup, type ConditionBlock } from '../../shared/rules/model';
import type { RuleForm } from '../hooks/useRuleForm';
import { RuleEditorSectionPresenter } from '../presenters/RuleEditorSectionPresenter';
import { RuleGroupRowPresenter } from '../presenters/RuleGroupRowPresenter';
import { Segmented } from '../primitives';
import { groupMatchLabel, MATCH_OPTIONS } from '../view-models/ruleForm';
import { RuleConditionContainer } from './RuleConditionContainer';
import { RuleGroupPopoverContainer } from './RuleGroupPopoverContainer';

/** What happened, On issues where, or If: All / Any, its rows, + Add. */
export function RuleConditionBlockContainer({
  form,
  block,
  title,
}: {
  form: RuleForm;
  block: ConditionBlock;
  title: string;
}) {
  const { draft, edit, popover, conditions } = form;
  const { conditions: rows, match } = draft[block];
  return (
    <RuleEditorSectionPresenter
      title={title}
      accessory={
        <Segmented
          label="Match"
          options={MATCH_OPTIONS}
          value={match}
          onChange={(next) =>
            edit((rule) => ({
              ...rule,
              [block]: { ...rule[block], match: next },
            }))
          }
        />
      }
      addLabel="Add condition"
      onAdd={() =>
        edit((rule) =>
          withConditions(rule, block, [
            ...rule[block].conditions,
            freshRow(rule.when.kind, block),
          ]),
        )
      }
      empty={rows.length > 0 ? undefined : emptyBlockText(draft, block)}
    >
      {rows.map((condition, index) => {
        if (!isGroup(condition)) {
          return (
            <RuleConditionContainer
              key={index}
              form={form}
              path={{ block, index }}
            />
          );
        }
        const open =
          popover.pop?.kind === 'group' &&
          popover.pop.block === block &&
          popover.pop.index === index;
        return (
          <RuleGroupRowPresenter
            key={index}
            match={groupMatchLabel(condition.match)}
            summary={groupSummary(condition)}
            open={open}
            onMatch={(event) => conditions.groupMenu(block, index, event)}
            onOpen={(event) =>
              popover.open({ kind: 'group', block, index }, event)
            }
            onRemove={() => conditions.setRow({ block, index }, null)}
            popover={
              open && (
                <RuleGroupPopoverContainer
                  form={form}
                  group={condition}
                  block={block}
                  index={index}
                />
              )
            }
          />
        );
      })}
    </RuleEditorSectionPresenter>
  );
}
