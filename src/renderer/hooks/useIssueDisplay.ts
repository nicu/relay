import { useCallback, useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import {
  displayFor,
  ISSUE_GROUPINGS,
  SHARED_GROUPINGS,
  ISSUE_ORDERINGS,
  sortIssues,
  type IssueDisplay,
  type IssueGrouping,
} from '../../shared/issue-display';
import {
  jiraStatusColumns,
  projectsStatuses,
  statusOrder,
  workflowColumns,
} from '../../shared/workflow';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton, type MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';
import { isEqual } from '../../shared/equal';

/**
 * An issue view's options (store `issues.display`, per view): the View
 * menu (grouping, ordering and its direction, a board's columns) and the sort
 * direction (⇧⌘O), each a command (`issues.toggleDisplayOptions`,
 * `issues.toggleSortDirection`) handled while the view is shown. `sort`
 * orders issues as the options say; Status follows the projects' workflows
 * as stored. `emptyStatuses` gives a board its empty columns (Empty Status
 * Columns, less those unchecked under Columns). `boardIssues`: the issues
 * whose projects' statuses the board can show, for Columns. `extra`: the view's own rows, last before Reset (My work's
 * Sync submenu). `groupings`: the ones the view offers (an epic's page has
 * no Epic or Parent: its issues share both); a grouping it doesn't offer
 * shows as its first. `preferred`: the grouping it shows while it has no
 * options of its own (Triage across several projects: Project); the first
 * change keeps it.
 */
/** Each ordering's two directions, as people say them. */
const DIRECTION_LABELS: Record<
  IssueDisplay['ordering'],
  Record<IssueDisplay['direction'], string>
> = {
  updated: { desc: 'Newest First', asc: 'Oldest First' },
  created: { desc: 'Newest First', asc: 'Oldest First' },
  status: { asc: 'Workflow Order', desc: 'Reverse Workflow Order' },
  key: { asc: 'Lowest Key First', desc: 'Highest Key First' },
};

export function useIssueDisplay(
  viewId: string,
  extra?: () => MenuEntry[],
  groupings: readonly IssueGrouping[] = SHARED_GROUPINGS,
  boardIssues?: () => readonly Pick<Issue, 'projectKey'>[],
  preferred?: IssueGrouping,
) {
  const displayState = useStore('issues.display');
  const own = viewId in displayState.views;
  const stored = displayFor(displayState, viewId);
  const grouping = !own && preferred ? preferred : stored.grouping;
  const display = {
    ...stored,
    grouping: groupings.includes(grouping) ? grouping : groupings[0],
  };
  // What the view shows besides the defaults, kept by its first change.
  const shown: Partial<IssueDisplay> =
    !own && display.grouping !== stored.grouping
      ? { grouping: display.grouping }
      : {};
  const offered = ISSUE_GROUPINGS.filter((g) => groupings.includes(g.value));
  const menu = useMenuButton();
  const { acceleratorFor } = usePlatform();
  const statuses = useProjectStatuses();
  const order = useMemo(
    () => statusOrder(statuses.data ?? []),
    [statuses.data],
  );

  const setDisplay = (change: Partial<IssueDisplay>) =>
    void runCommand('issues.setDisplay', {
      view: viewId,
      change: { ...shown, ...change },
    });

  useCommandHandler('issues.toggleSortDirection', () =>
    setDisplay({ direction: display.direction === 'asc' ? 'desc' : 'asc' }),
  );

  useCommandHandler('issues.toggleDisplayOptions', () => {
    // Each choice a submenu that names what's chosen (`Grouping  Status`).
    const chosen = <T>(
      options: readonly { value: T; label: string }[],
      value: T,
    ) => options.find((option) => option.value === value)?.label;
    void menu.show([
      {
        label: 'Grouping',
        meta: chosen(offered, display.grouping),
        submenu: () =>
          offered.map(({ value, label }) => ({
            label,
            checked: display.grouping === value,
            run: () => setDisplay({ grouping: value }),
          })),
        run: () => {},
      },
      {
        // The ordering, then its direction in the ordering's own words.
        label: 'Ordering',
        meta: chosen(ISSUE_ORDERINGS, display.ordering),
        submenu: () => [
          ...ISSUE_ORDERINGS.map(({ value, label }) => ({
            label,
            checked: display.ordering === value,
            run: () => setDisplay({ ordering: value }),
          })),
          { separator: true } as const,
          ...(['desc', 'asc'] as const).map((direction) => ({
            label: DIRECTION_LABELS[display.ordering][direction],
            checked: display.direction === direction,
            accelerator:
              display.direction === direction
                ? undefined
                : acceleratorFor('issues.toggleSortDirection'),
            run: () => setDisplay({ direction }),
          })),
        ],
        run: () => {},
      },
      {
        // A board's status columns: every status, so any can take a card.
        label: 'Empty Status Columns',
        checked: display.emptyColumns,
        run: () => setDisplay({ emptyColumns: !display.emptyColumns }),
      },
      ...(boardIssues
        ? [
            {
              // Which of them: each status of the board's projects, in
              // workflow order; one with issues shows whatever is checked.
              label: 'Columns',
              enabled: display.emptyColumns,
              submenu: () => {
                const columns = workflowColumns(
                  jiraStatusColumns(
                    [],
                    projectsStatuses(boardIssues(), statuses.data ?? []),
                  ),
                ).map(({ title, statuses: names }) => ({
                  title,
                  name: names?.[0] ?? '',
                }));
                return [
                  ...columns.map(({ title, name }) => ({
                    label: title,
                    checked: !display.hiddenStatuses.includes(name),
                    run: () =>
                      void runCommand('issues.setDisplay', {
                        view: viewId,
                        change: shown,
                        toggleStatus: name,
                      }),
                  })),
                  { separator: true } as const,
                  {
                    label: 'Show All',
                    enabled: columns.some(({ name }) =>
                      display.hiddenStatuses.includes(name),
                    ),
                    run: () => setDisplay({ hiddenStatuses: [] }),
                  },
                ];
              },
              run: () => {},
            },
          ]
        : []),
      { separator: true },
      ...(extra ? [...extra(), { separator: true } as const] : []),
      {
        label: 'Reset',
        enabled: viewId in displayState.views,
        run: () => void runCommand('issues.resetDisplay', { view: viewId }),
      },
      {
        label: 'Set as Default',
        enabled: !isEqual(display, displayState.defaults),
        run: async () => {
          if (shown.grouping) {
            await runCommand('issues.setDisplay', {
              view: viewId,
              change: shown,
            });
          }
          await runCommand('issues.setDefaultDisplay', { view: viewId });
        },
      },
    ]);
  });

  const { emptyColumns, hiddenStatuses } = display;
  const emptyStatuses = useCallback(
    (issues: readonly Pick<Issue, 'projectKey'>[]) =>
      emptyColumns
        ? projectsStatuses(issues, statuses.data ?? []).filter(
            (status) =>
              !hiddenStatuses.includes(status.name.trim().toLowerCase()),
          )
        : [],
    [emptyColumns, hiddenStatuses, statuses.data],
  );

  const { ordering, direction } = display;
  const sort = useCallback(
    <T extends Issue>(issues: readonly T[]) =>
      sortIssues(issues, { ordering, direction }, order),
    [ordering, direction, order],
  );

  return {
    display,
    /** Changes the view's options (the Calendar's range and events). */
    setDisplay,
    sort,
    /** A board's empty status columns, for `statusColumns`. */
    emptyStatuses,
    /** The View button: its menu's anchor and pressed state. */
    menuOpen: menu.open,
    menuButtonRef: menu.buttonRef,
    toggleMenu: () => void runCommand('issues.toggleDisplayOptions', undefined),
  };
}
