import { useCommandHandler } from './useCommands';
import type { useNavigation } from './useNavigation';
import { selectSkill } from './useSkillsCursor';

/**
 * The window's skill handlers, like `useRuleCommands`: `skills.edit` opens
 * Assistant › Skills on a skill from anywhere (an undo, a rule's picker).
 * Called once by the window frame.
 */
export function useSkillCommands({
  navigation,
  showInspector,
}: {
  navigation: ReturnType<typeof useNavigation>;
  showInspector: () => void;
}) {
  useCommandHandler('skills.edit', ({ id }) => {
    navigation.go('skills');
    selectSkill(id);
    showInspector();
  });
}
