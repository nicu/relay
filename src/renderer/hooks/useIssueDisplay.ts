import { useCallback, useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import {
  displayFor,
  ISSUE_GROUPINGS,
  ISSUE_ORDERINGS,
  ISSUE_PROPERTIES,
  sortIssues,
  type IssueDisplay,
  type IssueGrouping,
} from '../../shared/issue-display';
import { statusOrder } from '../../shared/workflow';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton, type MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * An issue view's options (store `issues.display`, per view): the View
 * menu (grouping, ordering and its direction, what rows show) and the sort
 * direction (⇧⌘O), each a command (`issues.toggleDisplayOptions`,
 * `issues.toggleSortDirection`) handled while the view is shown. `sort`
 * orders issues as the options say; Status follows the projects' workflows
 * as stored. `extra`: the view's own rows, last before Reset (My work's
 * Sync submenu). `groupings`: the ones the view offers (an epic's page has
 * no Epic or Parent: its issues share both); a grouping it doesn't offer
 * shows as its first.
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
  groupings: readonly IssueGrouping[] = ISSUE_GROUPINGS.map((g) => g.value),
) {
  const displayState = useStore('issues.display');
  const stored = displayFor(displayState, viewId);
  const display = groupings.includes(stored.grouping)
    ? stored
    : { ...stored, grouping: groupings[0] };
  const offered = ISSUE_GROUPINGS.filter((g) => groupings.includes(g.value));
  const menu = useMenuButton();
  const { acceleratorFor } = usePlatform();
  const statuses = useProjectStatuses();
  const order = useMemo(
    () => statusOrder(statuses.data ?? []),
    [statuses.data],
  );

  const setDisplay = (change: Partial<IssueDisplay>) =>
    void runCommand('issues.setDisplay', { view: viewId, change });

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
        // Which extra parts each row or card shows.
        label: 'Show',
        submenu: () =>
          ISSUE_PROPERTIES.map(({ value, label }) => ({
            label,
            checked: display.properties.includes(value),
            run: () =>
              void runCommand('issues.setDisplay', {
                view: viewId,
                toggleProperty: value,
              }),
          })),
        run: () => {},
      },
      {
        // A board's status columns: every status, so any can take a card.
        label: 'Empty Status Columns',
        checked: display.emptyColumns,
        run: () => setDisplay({ emptyColumns: !display.emptyColumns }),
      },
      { separator: true },
      ...(extra ? [...extra(), { separator: true } as const] : []),
      {
        label: 'Reset',
        enabled: viewId in displayState.views,
        run: () => void runCommand('issues.resetDisplay', { view: viewId }),
      },
      {
        label: 'Set as Default',
        enabled:
          JSON.stringify(display) !== JSON.stringify(displayState.defaults),
        run: () =>
          void runCommand('issues.setDefaultDisplay', { view: viewId }),
      },
    ]);
  });

  const { ordering, direction } = display;
  const sort = useCallback(
    <T extends Issue>(issues: readonly T[]) =>
      sortIssues(issues, { ordering, direction }, order),
    [ordering, direction, order],
  );

  return {
    display,
    sort,
    /** The View button: its menu's anchor and pressed state. */
    menuOpen: menu.open,
    menuButtonRef: menu.buttonRef,
    toggleMenu: () => void runCommand('issues.toggleDisplayOptions', undefined),
  };
}
