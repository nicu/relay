import type { KeyboardEvent } from 'react';
import type { Issue } from '../../shared/data/models';
import { viewCommandForKeyPress } from '../../shared/keymap';
import { issuesPaletteSelection, paletteIssue } from '../../shared/palette';
import type { IssuesViewProps } from '../view-models/issuesView';
import { openIssues } from './openIssues';
import { useIssueListKeys } from './useIssueListKeys';
import { useIssueSelection } from './useIssueSelection';
import { usePaletteContext } from './usePaletteContext';
import { usePlatform } from './usePlatform';

/**
 * A view of issues' selection and keys: its selection kept with the issue
 * cursor (under `viewId`), every issue list's keys and row menu
 * (`useIssueListKeys`) after the view's own (`ownKeys`, `rowMenu`), Enter
 * opening each issue's page, and ⌘K's selection: the selected issues, else
 * the page's own (`pagePalette`).
 */
export function useIssueViewKeys({
  viewId,
  issues,
  ownKeys,
  rowMenu,
  peek,
  pagePalette = null,
}: Pick<
  IssuesViewProps,
  'viewId' | 'ownKeys' | 'rowMenu' | 'peek' | 'pagePalette'
> & {
  /** What the view holds, for ⌘K's selection. */
  issues: readonly Issue[];
}) {
  const { platform, keymap } = usePlatform();
  const { selection, onSelectionChange, open } = useIssueSelection(viewId);
  // X, Space, ⌘↵, ⌘C and the row menu, as on every issue list.
  const issueKeys = useIssueListKeys({
    selection,
    onSelectionChange,
    open,
    ...(peek ? { peek } : {}),
  });

  // The command palette offers issue commands for the selected issues.
  usePaletteContext(
    issuesPaletteSelection(
      issues.filter((issue) => selection.has(issue.key)).map(paletteIssue),
    ) ?? pagePalette,
  );

  return {
    selection,
    onSelectionChange,
    /** Enter / double-click: each issue's page, in a tab. */
    onActivate: (keys: string[]) => openIssues(keys),
    /** On the region the list sits in: its empty space deselects. */
    onRegionMouseDown: issueKeys.onRegionMouseDown,
    // The view's own keys and row menu entries before the lists'.
    onKeyDown: (event: KeyboardEvent, focused: string | undefined) => {
      const own =
        ownKeys && viewCommandForKeyPress(event, platform, ownKeys.ids, keymap);
      if (own) {
        event.preventDefault();
        ownKeys.run(own, focused, [...selection]);
        return true;
      }
      return issueKeys.onKeyDown(event, focused);
    },
    onIssueMenu: (key: string, at: { x: number; y: number } | undefined) =>
      issueKeys.onIssueMenu(key, at, rowMenu?.(key)),
  };
}
