import type {
  ProjectNavItem,
  SidebarRow,
} from '../presenters/SidebarRowPresenter';
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useNavMenu } from './useNavMenu';
import { useTabs } from './useTabs';

/** A sidebar row's menu: a page's, a tab's, a group's or a project's. */
export function useSidebarRowMenu(projects: ProjectNavItem[]) {
  const { tabMenu, groupMenu } = useTabs();
  const navMenu = useNavMenu();
  const openMenu = useContextMenu();

  return (row: SidebarRow, at?: { x: number; y: number }) => {
    if (row.kind === 'nav') void navMenu(row.item.id, row.item.label, at);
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
