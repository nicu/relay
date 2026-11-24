import { commandEntry } from '../view-models/commandEntry';
import type { ProjectNavItem, SidebarRow } from '../view-models/sidebar';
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
                commandEntry(
                  'timer.stop',
                  () =>
                    void runCommand('timer.stop', {
                      ids: [row.suggested?.id ?? ''],
                      at: row.suggested?.at,
                    }),
                  { label: row.suggested.label, meta: row.suggested.reason },
                ),
                { separator: true as const },
              ]
            : []),
          commandEntry(
            'timer.show',
            () => void runCommand('timer.show', { key }),
          ),
          commandEntry(
            'issue.open',
            () => void runCommand('issue.open', { key }),
          ),
          row.running
            ? commandEntry(
                'timer.stop',
                () => void runCommand('timer.stop', { key }),
              )
            : commandEntry(
                'timer.start',
                () => void runCommand('timer.start', { key, from: 'sidebar' }),
              ),
          ...(row.running && row.others
            ? [
                commandEntry(
                  'timer.switch',
                  () =>
                    void runCommand('timer.switch', { key, from: 'sidebar' }),
                ),
              ]
            : []),
          ...(row.running
            ? []
            : [
                commandEntry(
                  'timer.hide',
                  () => void runCommand('timer.hide', { key }),
                ),
              ]),
        ],
        at,
      );
      return;
    }
    if (row.kind !== 'project') return;
    const project = projects.find((p) => p.key === row.key);
    if (!project) return;
    void openMenu(
      [
        { header: `${project.name} · ${project.key}` },
        ...(folds.length > 0 ? [{ separator: true as const }, ...folds] : []),
      ],
      at,
    );
  };
}
