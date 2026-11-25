import { AUTOMATION_PAGES } from '../../shared/pages';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { SidebarAutomationPresenter } from '../presenters/SidebarAutomationPresenter';
import { commandEntry } from '../view-models/commandEntry';

/**
 * Automation in the sidebar's footer (docs/ui-structure.md › Sidebar): one
 * row for Rules, Skills and Playbooks, each a page of its own until they
 * are one.
 */
export function SidebarAutomationContainer({
  activeId,
  compact,
}: {
  activeId: string;
  compact: boolean;
}) {
  const openMenu = useContextMenu();
  return (
    <SidebarAutomationPresenter
      active={AUTOMATION_PAGES.includes(activeId)}
      compact={compact}
      onOpen={() =>
        void openMenu([
          { header: 'Automation' },
          commandEntry(
            'nav.rules',
            () => void runCommand('nav.rules', undefined),
            {
              label: 'Rules',
            },
          ),
          commandEntry(
            'nav.skills',
            () => void runCommand('nav.skills', undefined),
            { label: 'Skills' },
          ),
          commandEntry(
            'nav.playbooks',
            () => void runCommand('nav.playbooks', undefined),
            { label: 'Playbooks' },
          ),
        ])
      }
    />
  );
}
