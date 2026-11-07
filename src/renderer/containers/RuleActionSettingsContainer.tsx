import { assistantActionFor, pickedStatus } from '../../shared/rules/edit';
import type { Action } from '../../shared/rules/model';
import { runCommand } from '../hooks/useCommands';
import type { RuleForm } from '../hooks/useRuleForm';
import { RuleActionSettingsPresenter } from '../presenters/RuleActionSettingsPresenter';
import { actionSettings, skillGroups } from '../view-models/ruleActionSettings';
import { statusGroups } from '../view-models/ruleStatuses';
import { PickerListContainer } from './PickerListContainer';
import { ValuePickerContainer } from './ValuePickerContainer';

/** One action's settings, with its status or skill picker. */
export function RuleActionSettingsContainer({
  form,
  action,
  index,
}: {
  form: RuleForm;
  action: Action;
  index: number;
}) {
  const { draft, latest, skills, popover, conditions, actions } = form;
  const { choices } = conditions.statuses;
  const when = draft.when.kind;
  const setAction = (next: Action, typing?: boolean) =>
    actions.set(index, next, typing);
  const groups =
    action.do === 'assistant' ? skillGroups(skills, action.skillId, when) : [];
  return (
    <RuleActionSettingsPresenter
      settings={actionSettings(
        action,
        when,
        groups.every((group) => group.options.length === 0),
        setAction,
      )}
      statusPicker={
        action.do === 'transition' && (
          <ValuePickerContainer
            label="Move to"
            groups={statusGroups(choices, action.to ? [action.to] : [])}
            empty="No statuses yet; they’re loading from Jira."
            onToggle={(key) => {
              const next = pickedStatus(choices, action.to, key);
              setAction({ ...action, to: next });
              popover.noteReplacement(next ? [next] : []);
            }}
          />
        )
      }
      skillPicker={
        action.do === 'assistant' && (
          <PickerListContainer
            label="Skill"
            groups={groups}
            onToggle={(id) => {
              const skill = skills.find((r) => r.id === id);
              if (!skill) return;
              setAction(
                assistantActionFor(skill, action.scope, latest().when.kind),
              );
            }}
          />
        )
      }
      onAddSkill={() => void runCommand('nav.skills', undefined)}
    />
  );
}
