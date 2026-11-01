import { assistantActionFor } from '../../shared/rules/edit';
import type { Action } from '../../shared/rules/model';
import { runCommand } from '../hooks/useCommands';
import type { RuleForm } from '../hooks/useRuleForm';
import { RuleActionSettingsPresenter } from '../presenters/RuleActionSettingsPresenter';
import { actionSettings, recipeGroups } from '../view/ruleActionShape';
import { isStatusKey, statusFromKey, statusGroups } from '../view/ruleStatuses';
import { PickerListContainer } from './PickerListContainer';
import { ValuePickerContainer } from './ValuePickerContainer';

/** One action's settings, with its status or recipe picker. */
export function RuleActionSettingsContainer({
  form,
  action,
  index,
}: {
  form: RuleForm;
  action: Action;
  index: number;
}) {
  const { draft, latest, recipes, popover, conditions, actions } = form;
  const { choices } = conditions.statuses;
  const when = draft.when.kind;
  const setAction = (next: Action, typing?: boolean) =>
    actions.set(index, next, typing);
  const groups =
    action.do === 'assistant'
      ? recipeGroups(recipes, action.recipeId, when)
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
              const to = statusFromKey(choices, key);
              const picked = action.to && isStatusKey(choices, action.to, key);
              const next = to && !picked ? to : null;
              setAction({ ...action, to: next });
              popover.noteReplacement(next ? [next] : []);
            }}
          />
        )
      }
      recipePicker={
        action.do === 'assistant' && (
          <PickerListContainer
            label="Recipe"
            groups={groups}
            onToggle={(id) => {
              const recipe = recipes.find((r) => r.id === id);
              if (!recipe) return;
              setAction(
                assistantActionFor(recipe, action.scope, latest().when.kind),
              );
            }}
          />
        )
      }
      onAddRecipe={() => void runCommand('nav.recipes', undefined)}
    />
  );
}
