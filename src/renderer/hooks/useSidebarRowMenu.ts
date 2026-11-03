import { COMMANDS } from '../../shared/commands';
import type {
  ProjectNavItem,
  SidebarRow,
} from '../presenters/SidebarRowPresenter';
import { canRunCommand, runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useNavMenu } from './useNavMenu';
import { usePlatform } from './usePlatform';
import { useTabs } from './useTabs';

/**
 * A sidebar row's menu: a page's, a tab's, a group's, a project's, or the
 * Projects heading's (Collapse All, Expand All).
 */
export function useSidebarRowMenu(projects: ProjectNavItem[]) {
  const { tabMenu, groupMenu } = useTabs();
  const navMenu = useNavMenu();
  const openMenu = useContextMenu();
  const { acceleratorFor } = usePlatform();

  return (row: SidebarRow, at?: { x: number; y: number }) => {
    if (row.kind === 'nav') void navMenu(row.item.id, row.item.label, at);
    if (row.kind === 'heading' && row.id === 'epics') {
      const commands = ['sidebar.collapseAll', 'sidebar.expandAll'] as const;
      if (!commands.every(canRunCommand)) return;
      void openMenu(
        commands.map((command) => ({
          label: COMMANDS[command].title,
          accelerator: acceleratorFor(command),
          run: () => void runCommand(command, undefined),
        })),
        at,
      );
      return;
    }
    if (row.kind === 'issue') void tabMenu(row.key, at);
    if (row.kind === 'group') void groupMenu(row.id, at);
    if (row.kind !== 'project') return;
    const project = projects.find((p) => p.key === row.key);
    if (!project) return;
    const { key, followed } = project;
    const command = followed ? 'projects.unfollow' : 'projects.follow';
    void openMenu(
      [
        { header: `${project.name} · ${key}` },
        {
          label: followed ? 'Unfollow' : 'Follow',
          run: () => void runCommand(command, { key }),
        },
      ],
      at,
    );
  };
}
