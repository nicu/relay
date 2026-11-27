import { assistantActionFor, pickedStatus } from '../../shared/rules/edit';
import type { Action } from '../../shared/rules/model';
import { runCommand } from '../hooks/useCommands';
import type { RuleForm } from '../hooks/useRuleForm';
import { RuleActionSettingsPresenter } from '../presenters/RuleActionSettingsPresenter';
import {
  actionSettings,
  playbookGroups,
  skillGroups,
} from '../view-models/ruleActionSettings';
import { useStore } from '../hooks/useStore';
import { statusGroups } from '../view-models/ruleStatuses';
import { PickerListContainer } from './PickerListContainer';
import { ValuePickerContainer } from './ValuePickerContainer';

/** One action's settings, with its status, skill or playbook picker. */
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
  const playbooks = useStore('playbooks') ?? [];
  const groups =
    action.do === 'assistant'
      ? skillGroups(skills, action.skillId, when)
      : action.do === 'playbook'
        ? playbookGroups(playbooks, action.playbookId)
        : [];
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
      picker={
        action.do === 'assistant' ? (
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
        ) : action.do === 'playbook' ? (
          <PickerListContainer
            label="Playbook"
            groups={groups}
            onToggle={(id) => {
              const playbook = playbooks.find((one) => one.id === id);
              if (playbook)
                setAction({
                  do: 'playbook',
                  playbookId: playbook.id,
                  playbookName: playbook.name,
                });
            }}
          />
        ) : undefined
      }
      onAdd={() =>
        void runCommand(
          action.do === 'playbook' ? 'nav.playbooks' : 'nav.skills',
          undefined,
        )
      }
    />
  );
}
