import { useCommandHandler } from './useCommands';
import type { Navigation } from './useNavigation';
import { selectSkill } from './useSkillsCursor';

/**
 * The window's skill handlers, like `useRuleCommands`: `automation.edit { kind: 'skill', id }` opens
 * Assistant › Skills on a skill from anywhere (an undo, a rule's picker).
 * Called once by the window frame.
 */
export function useSkillCommands({ navigation }: { navigation: Navigation }) {
  useCommandHandler(
    'automation.edit',
    ({ id }) => {
      navigation.go('skills');
      selectSkill(id);
    },
    true,
    false,
    'skill',
  );
}
