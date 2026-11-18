import type {
  ProjectNavItem,
  SidebarRow,
} from '../presenters/SidebarRowPresenter';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useNavMenu } from './useNavMenu';

/** A row's Collapse All and Expand All (its icon actions), as menu rows. */
const foldEntries = (row: SidebarRow): MenuEntry[] =>
  ('actions' in row ? (row.actions ?? []) : [])
    .filter((action) => action.icon)
    .map((action) => ({ label: action.label, run: action.onClick }));

/**
 * A sidebar row's menu: a page's, a project's, a running timer's, or a
 * section heading's. Each that folds has Collapse All and Expand All.
 */
export function useSidebarRowMenu(projects: ProjectNavItem[]) {
  const navMenu = useNavMenu();
  const openMenu = useContextMenu();

  return (row: SidebarRow, at?: { x: number; y: number }) => {
    if (row.kind === 'nav') void navMenu(row.item.id, row.item.label, at);
    const folds = foldEntries(row);
    if (row.kind === 'heading' && folds.length > 0) void openMenu(folds, at);
    if (row.kind === 'timer') {
      const key = row.issueKey;
      void openMenu(
        [
          { header: `${key} · ${row.elapsed} today` },
          ...(row.suggested
            ? [
                {
                  label: row.suggested.label,
                  meta: row.suggested.reason,
                  run: () =>
                    void runCommand('timer.stop', {
                      ids: [row.suggested?.id ?? ''],
                      at: row.suggested?.at,
                    }),
                },
                { separator: true as const },
              ]
            : []),
          {
            label: 'Show in Timesheet',
            run: () => void runCommand('timer.show', { key }),
          },
          { label: 'Open', run: () => void runCommand('issue.open', { key }) },
          row.running
            ? {
                label: 'Stop Timer',
                run: () => void runCommand('timer.stop', { key }),
              }
            : {
                label: 'Start Timer',
                run: () =>
                  void runCommand('timer.start', { key, from: 'sidebar' }),
              },
          ...(row.running && row.others
            ? [
                {
                  label: 'Stop Other Timers',
                  run: () =>
                    void runCommand('timer.switch', { key, from: 'sidebar' }),
                },
              ]
            : []),
          ...(row.running
            ? []
            : [
                {
                  label: 'Remove from Timers',
                  run: () => void runCommand('timer.hide', { key }),
                },
              ]),
        ],
        at,
      );
      return;
    }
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
