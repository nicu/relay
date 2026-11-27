import { useCommandHandler } from './useCommands';
import type { Navigation } from './useNavigation';
import { selectPlaybook } from './usePlaybooksCursor';

/**
 * The window's playbook handlers, like `useSkillCommands`: `automation.edit { kind: 'playbook', id }`
 * opens the Playbooks page on a playbook from anywhere (an undo, the run
 * dialog), and `nav.playbooks` the page. Called once by the window frame.
 */
export function usePlaybookCommands({
  navigation,
}: {
  navigation: Navigation;
}) {
  useCommandHandler('nav.playbooks', () => navigation.go('playbooks'));
  useCommandHandler(
    'automation.edit',
    ({ id }) => {
      navigation.go('playbooks');
      selectPlaybook(id);
    },
    true,
    false,
    'playbook',
  );
}
