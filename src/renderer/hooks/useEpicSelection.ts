import type { Issue } from '../../shared/data/models';
import { issuesPaletteSelection, paletteIssue } from '../../shared/palette';
import { openIssues } from './openIssues';
import { runCommand } from './useCommands';
import { epicCursorView, useIssueCursor } from './useIssueCursor';
import { useIssueListKeys } from './useIssueListKeys';
import { useIssueSelection } from './useIssueSelection';
import { usePaletteContext } from './usePaletteContext';

/**
 * What's selected among an epic's issues, shown in the right panel
 * (`EpicPanelContainer`): the list's and board's keys and menus, as on every
 * issue list, and ⌘K's selection. Peek shows the issue in this page's right
 * panel.
 */
export function useEpicSelection(
  epic: Pick<Issue, 'key' | 'type' | 'summary'>,
  issueKey: string,
  children: readonly Pick<Issue, 'key' | 'type' | 'summary'>[],
) {
  const { selection, onSelectionChange, open } = useIssueSelection(
    epicCursorView(issueKey),
  );
  const [, setIssueCursor] = useIssueCursor();
  const listKeys = useIssueListKeys({
    selection,
    onSelectionChange,
    open,
    peek: (key) => {
      void runCommand('tabs.visit', { key });
      setIssueCursor({ view: epicCursorView(issueKey), key });
      void runCommand('view.showInspector', undefined);
      void runCommand('panel.showIssue', undefined);
    },
  });
  // ⌘K's commands apply to the selected issues, else to the epic itself.
  usePaletteContext(
    issuesPaletteSelection(
      children.filter((child) => selection.has(child.key)).map(paletteIssue),
    ) ??
      issuesPaletteSelection([paletteIssue({ ...epic, key: issueKey })], {
        page: true,
      }),
  );
  return {
    hints: listKeys.hints,
    /** On the region the list or board sits in: its empty space deselects. */
    onRegionMouseDown: listKeys.onRegionMouseDown,
    /** What the list and the board both take. */
    list: {
      selection,
      onSelectionChange,
      // Enter / double-click: each issue's page, in a tab.
      onActivate: (keys: string[]) => openIssues(keys),
      onIssueMenu: listKeys.onIssueMenu,
      onKeyDown: listKeys.onKeyDown,
    },
  };
}
