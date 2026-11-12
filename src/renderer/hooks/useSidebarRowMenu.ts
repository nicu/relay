import type {
  ProjectNavItem,
  SidebarRow,
} from '../presenters/SidebarRowPresenter';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useNavMenu } from './useNavMenu';
import { useTabs } from './useTabs';

/** A row's Collapse All and Expand All (its icon actions), as menu rows. */
const foldEntries = (row: SidebarRow): MenuEntry[] =>
  ('actions' in row ? (row.actions ?? []) : [])
    .filter((action) => action.icon)
    .map((action) => ({ label: action.label, run: action.onClick }));

/**
 * A sidebar row's menu: a page's, a pinned tab's, a project's, or a section
 * heading's. Each that folds has Collapse All and Expand All.
 */
export function useSidebarRowMenu(projects: ProjectNavItem[]) {
  const { tabMenu } = useTabs();
  const navMenu = useNavMenu();
  const openMenu = useContextMenu();

  return (row: SidebarRow, at?: { x: number; y: number }) => {
    if (row.kind === 'nav') void navMenu(row.item.id, row.item.label, at);
    const folds = foldEntries(row);
    if (row.kind === 'heading' && folds.length > 0) void openMenu(folds, at);
    if (row.kind === 'issue' || row.kind === 'tab') void tabMenu(row.tabId, at);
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
        ...(folds.length > 0 ? [{ separator: true as const }, ...folds] : []),
      ],
      at,
    );
  };
}
