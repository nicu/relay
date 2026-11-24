import type { CalendarBy } from '../../shared/issue-calendar';
import { commandEntry } from '../view-models/commandEntry';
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
  boardColumnChoices,
  columnKey,
  projectsStatuses,
  shownBoardGroups,
  statusOrder,
  type IssueColumn,
} from '../../shared/workflow';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { runCommand, useCommandHandler } from './useCommands';
import { useLiveRows, useMenuButton, type MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';
import { isEqual } from '../../shared/equal';
import { statusLineChoices } from '../../shared/epic-timeline';

/**
 * An issue view's options (store `issues.display`, per view): the View
 * menu (grouping, ordering and its direction, a board's columns) and the sort
 * direction (⇧⌘O), each a command (`issues.toggleDisplayOptions`,
 * `issues.toggleSortDirection`) handled while the view is shown. `sort`
 * orders issues as the options say; Status follows the projects' workflows
 * as stored. `emptyStatuses` gives a board its empty columns (Empty Status
 * Columns); `boardGroups` leaves out the columns unchecked under Columns,
 * issues and all. `boardIssues`: the issues whose projects' statuses the
 * board can show, for Columns: each status, or each status group, as the
 * board is grouped. `extra`: the view's own rows, last before Reset (My
 * work's Sync submenu). `groupings`: the ones the view offers (an epic's page has
 * no Epic or Parent: its issues share both); a grouping it doesn't offer
 * shows as its first. `preferred`: the grouping it shows while it has no
 * options of its own (Triage across several projects: Project); the first
 * change keeps it. `burnupLine`: the view has a Timeline burn-up, so the
 * menu offers Burn-up line, a third line for a status of `boardIssues`'
 * projects (`IssueDisplay.burnupStatus`).
 */
/** Each ordering's two directions, as people say them. */
const DIRECTION_LABELS: Record<
  IssueDisplay['ordering'],
  Record<IssueDisplay['direction'], string>
> = {
  updated: { desc: 'Newest first', asc: 'Oldest first' },
  created: { desc: 'Newest first', asc: 'Oldest first' },
  status: { asc: 'Workflow order', desc: 'Reverse workflow order' },
  key: { asc: 'Lowest key first', desc: 'Highest key first' },
};

export function useIssueDisplay(
  viewId: string,
  extra?: () => MenuEntry[],
  groupings: readonly IssueGrouping[] = SHARED_GROUPINGS,
  boardIssues?: () => readonly Pick<Issue, 'projectKey'>[],
  preferred?: IssueGrouping,
  {
    burnupLine = false,
    calendarBy: preferredBy,
  }: {
    burnupLine?: boolean;
    /** What places its calendar's issues until one is chosen (the Releases page's Release). */
    calendarBy?: CalendarBy;
  } = {},
) {
  const displayState = useStore('issues.display');
  const own = viewId in displayState.views;
  const stored = displayFor(displayState, viewId);
  const grouping = !own && preferred ? preferred : stored.grouping;
  const display = {
    ...stored,
    grouping: groupings.includes(grouping) ? grouping : groupings[0],
    calendarBy: !own && preferredBy ? preferredBy : stored.calendarBy,
  };
  // What the view shows besides the defaults, kept by its first change.
  const shown: Partial<IssueDisplay> = {
    ...(!own && display.grouping !== stored.grouping
      ? { grouping: display.grouping }
      : {}),
    ...(!own && display.calendarBy !== stored.calendarBy
      ? { calendarBy: display.calendarBy }
      : {}),
  };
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

  // Its rows as the options now are: a box toggled in it (a column) keeps
  // the menu open and shows the change.
  const displayRows = useLiveRows((): MenuEntry[] => {
    // Each choice a submenu that names what's chosen (`Grouping  Status`).
    const chosen = <T>(
      options: readonly { value: T; label: string }[],
      value: T,
    ) => options.find((option) => option.value === value)?.label;
    // The board's columns as it's grouped: each status, or each group.
    const columns = boardIssues
      ? boardColumnChoices(
          display.grouping,
          projectsStatuses(boardIssues(), statuses.data ?? []),
        ).map((column) => ({ title: column.title, key: columnKey(column) }))
      : [];
    // The burn-up's third line: a status before done, of these projects.
    const lineChoices =
      burnupLine && boardIssues
        ? statusLineChoices(
            projectsStatuses(boardIssues(), statuses.data ?? []),
          )
        : [];
    const lineChosen = lineChoices.find(
      (choice) => choice.key === display.burnupStatus,
    );
    return [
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
        label: 'Empty status columns',
        checked: display.emptyColumns,
        run: () => setDisplay({ emptyColumns: !display.emptyColumns }),
      },
      ...(columns.length > 0
        ? [
            {
              // Which columns the board shows, in workflow order: an
              // unchecked one is left out, issues and all.
              label: 'Columns',
              submenu: () => [
                ...columns.map(({ title, key }) => {
                  const change = () =>
                    void runCommand('issues.setDisplay', {
                      view: viewId,
                      change: shown,
                      toggleStatus: key,
                    });
                  return {
                    label: title,
                    checked: !display.hiddenStatuses.includes(key),
                    toggle: change,
                    run: change,
                  };
                }),
                { separator: true } as const,
                {
                  label: 'Show all',
                  enabled: columns.some(({ key }) =>
                    display.hiddenStatuses.includes(key),
                  ),
                  run: () => setDisplay({ hiddenStatuses: [] }),
                },
              ],
              run: () => {},
            },
          ]
        : []),
      ...(burnupLine
        ? [
            {
              // A third line on the Timeline's burn-up: issues that reached
              // a status or one past it (read from Jira's changelogs only
              // while one is chosen).
              label: 'Burn-up line',
              meta: lineChosen?.name ?? 'None',
              submenu: () => [
                {
                  label: 'None',
                  checked: display.burnupStatus === null,
                  run: () => setDisplay({ burnupStatus: null }),
                },
                ...(lineChoices.length > 0
                  ? [{ separator: true } as const]
                  : []),
                ...lineChoices.map(({ key, name }) => ({
                  label: name,
                  checked: display.burnupStatus === key,
                  run: () => setDisplay({ burnupStatus: key }),
                })),
              ],
              run: () => {},
            },
          ]
        : []),
      { separator: true },
      ...(extra ? [...extra(), { separator: true } as const] : []),
      commandEntry(
        'issues.resetDisplay',
        () => void runCommand('issues.resetDisplay', { view: viewId }),
        { label: 'Reset', enabled: viewId in displayState.views },
      ),
      {
        label: 'Set as default',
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
    ];
  });
  useCommandHandler('issues.toggleDisplayOptions', () => {
    void menu.show(displayRows(), { live: displayRows });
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

  const boardGroups = useCallback(
    <G extends { id: string }>(
      groups: readonly G[],
      columns: readonly IssueColumn[] | undefined,
    ) => shownBoardGroups(groups, columns, hiddenStatuses),
    [hiddenStatuses],
  );

  return {
    display,
    /** Changes the view's options (the Calendar's range and events). */
    setDisplay,
    sort,
    /** A board's empty status columns, for `statusColumns`. */
    emptyStatuses,
    /** A board's groups, less the columns unchecked under Columns. */
    boardGroups,
    /** The View button: its menu's anchor and pressed state. */
    menuOpen: menu.open,
    menuButtonRef: menu.buttonRef,
    toggleMenu: () => void runCommand('issues.toggleDisplayOptions', undefined),
  };
}
