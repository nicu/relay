import { useContextMenu } from './useContextMenu';
import { issueMenu, useIssueEntries } from './useIssueLinks';

/** The menu of an issue row in a rail: the issue's block. */
export function useIssueRowMenu() {
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  return (key: string, at?: { x: number; y: number }) =>
    void openMenu(issueMenu(key, entriesFor(key, { localKeys: false })), at);
}
