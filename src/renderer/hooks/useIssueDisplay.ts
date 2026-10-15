import { useCallback, useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import {
  displayFor,
  ISSUE_GROUPINGS,
  ISSUE_ORDERINGS,
  ISSUE_PROPERTIES,
  sortIssues,
  type IssueDisplay,
} from '../../shared/issue-display';
import { statusOrder } from '../../shared/workflow';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * An issue view's display options (store `issues.display`, per view): the
 * Display menu (grouping, ordering, sub-issues, properties) and the sort
 * direction, each a command (`issues.toggleDisplayOptions`,
 * `issues.toggleSortDirection`) handled while the view is shown. `sort`
 * orders issues as the options say; Status follows the projects' workflows
 * as stored.
 */
export function useIssueDisplay(viewId: string) {
  const displayState = useStore('issues.display');
  const display = displayFor(displayState, viewId);
  const menu = useMenuButton();
  const { shortcutFor } = usePlatform();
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
    void menu.show([
      { header: 'Grouping' },
      ...ISSUE_GROUPINGS.map(({ value, label }) => ({
        label,
        checked: display.grouping === value,
        run: () => setDisplay({ grouping: value }),
      })),
      { separator: true },
      { header: 'Ordering' },
      ...ISSUE_ORDERINGS.map(({ value, label }) => ({
        label,
        checked: display.ordering === value,
        run: () => setDisplay({ ordering: value }),
      })),
      { separator: true },
      {
        label: 'Show Sub-issues',
        checked: display.showSubIssues,
        run: () => setDisplay({ showSubIssues: !display.showSubIssues }),
      },
      { separator: true },
      { header: 'Display properties' },
      ...ISSUE_PROPERTIES.map(({ value, label }) => ({
        label,
        checked: display.properties.includes(value),
        run: () =>
          void runCommand('issues.setDisplay', {
            view: viewId,
            toggleProperty: value,
          }),
      })),
      { separator: true },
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
    /** The Display button: its menu's anchor and pressed state. */
    menuOpen: menu.open,
    menuButtonRef: menu.buttonRef,
    toggleMenu: () => void runCommand('issues.toggleDisplayOptions', undefined),
    /** The sort direction button. */
    orderingLabel:
      ISSUE_ORDERINGS.find((option) => option.value === ordering)?.label ??
      ordering,
    directionShortcut: shortcutFor('issues.toggleSortDirection'),
    toggleDirection: () =>
      void runCommand('issues.toggleSortDirection', undefined),
  };
}
