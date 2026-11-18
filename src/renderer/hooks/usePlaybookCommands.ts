import { useCommandHandler } from './useCommands';
import type { Navigation } from './useNavigation';
import { selectPlaybook } from './usePlaybooksCursor';

/**
 * The window's playbook handlers, like `useSkillCommands`: `playbooks.edit`
 * opens the Playbooks page on a playbook from anywhere (an undo, the run
 * dialog), and `nav.playbooks` the page. Called once by the window frame.
 */
export function usePlaybookCommands({
  navigation,
  showInspector,
}: {
  navigation: Navigation;
  showInspector: () => void;
}) {
  useCommandHandler('nav.playbooks', () => navigation.go('playbooks'));
  useCommandHandler('playbooks.edit', ({ id }) => {
    navigation.go('playbooks');
    selectPlaybook(id);
    showInspector();
  });
}
