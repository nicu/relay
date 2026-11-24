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
                  'timers.stop',
                  () =>
                    void runCommand('timers.stop', {
                      ids: [row.suggested?.id ?? ''],
                      at: row.suggested?.at,
                    }),
                  { label: row.suggested.label, meta: row.suggested.reason },
                ),
                { separator: true as const },
              ]
            : []),
          commandEntry(
            'timers.show',
            () => void runCommand('timers.show', { key }),
          ),
          commandEntry(
            'issues.open',
            () => void runCommand('issues.open', { key }),
          ),
          row.running
            ? commandEntry(
                'timers.stop',
                () => void runCommand('timers.stop', { key }),
              )
            : commandEntry(
                'timers.start',
                () => void runCommand('timers.start', { key, from: 'sidebar' }),
              ),
          ...(row.running && row.others
            ? [
                commandEntry(
                  'timers.switch',
                  () =>
                    void runCommand('timers.switch', { key, from: 'sidebar' }),
                ),
              ]
            : []),
          ...(row.running
            ? []
            : [
                commandEntry(
                  'timers.hide',
                  () => void runCommand('timers.hide', { key }),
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
